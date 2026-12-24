import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ on: {} as Record<string, (p: any) => void>, toast: vi.fn(), user: { id: 'u', role: 'SUPER_ADMIN' } as any }));
vi.mock('socket.io-client', () => ({ io: () => ({ on: (e: string, f: any) => { mocks.on[e] = f; }, close: () => {} }) }));
vi.mock('react-hot-toast', () => ({ default: mocks.toast }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
import { NotificationProvider, useNotification } from '../NotificationContext';

let seen: any[] = [];
const Probe = () => { seen = useNotification().notifications; return null; };
const start = (user: any) => { mocks.user = user; render(<NotificationProvider><Probe /></NotificationProvider>); };
const say = (event: string, payload: any) => act(() => { mocks.on[event](payload); });
const order = (status: string, extra = {}) => ({ id: 'o1', orderNumber: 'FO-1', franchiseId: 'b1', franchise: { name: 'Salem' }, status, ...extra });
const HQ = { id: 'u', role: 'SUPER_ADMIN' }, BRANCH = { id: 'b', role: 'FRANCHISE_ADMIN', franchiseId: 'b1' };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  mocks.toast.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('tells HQ once when the franchise receives, and refreshes the lists', () => {
  const refresh = vi.fn();
  window.addEventListener('erp:refresh-franchise-orders', refresh);
  start(HQ);
  say('franchise-order-updated', order('APPROVED'));
  expect(seen).toHaveLength(0);
  say('franchise-order-updated', order('DELIVERED'));
  say('franchise-order-updated', order('DELIVERED'));
  expect(seen.map(n => n.title)).toEqual(['Stock Received at Salem']);
  expect(mocks.toast).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalledTimes(3);
  window.removeEventListener('erp:refresh-franchise-orders', refresh);
});

it('tells the franchise when HQ approves (once, though invoicing repeats it) and dispatches', () => {
  start(BRANCH);
  say('franchise-order-updated', order('APPROVED'));
  say('franchise-order-updated', { id: 'o1', orderNumber: 'FO-1', franchiseId: 'b1', status: 'APPROVED' });
  say('franchise-order-updated', order('DISPATCHED'));
  expect(seen.map(n => [n.title, n.link])).toEqual([['Stock Dispatched from HQ', '/purchases/inward'], ['Order Approved by HQ', '/franchise-orders?id=o1']]);
  expect(mocks.toast).toHaveBeenCalledTimes(2);
});

it('does not tell another franchise', () => {
  start({ ...BRANCH, franchiseId: 'b2' });
  say('franchise-order-updated', order('DISPATCHED'));
  say('franchise-challan-updated', { id: 'd1', challanNumber: 'DC-1', franchiseId: 'b1', status: 'IN_TRANSIT' });
  expect(seen).toHaveLength(0);
});

it('announces goods of a direct invoice to the franchise and their receipt to HQ', () => {
  const dc = { id: 'd1', challanNumber: 'DC-1', franchiseId: 'b1', franchise: { name: 'Salem' } };
  start(BRANCH);
  say('franchise-challan-updated', { ...dc, status: 'IN_TRANSIT' });
  expect(seen[0]).toMatchObject({ title: 'Stock Dispatched from HQ', link: '/purchases/inward' });
  cleanup();
  start(HQ);
  say('franchise-challan-updated', { ...dc, status: 'IN_TRANSIT' });
  say('franchise-challan-updated', { ...dc, status: 'CLOSED' });
  expect(seen.map(n => n.title)).toEqual(['Stock Received at Salem']);
});

it('shows one notice when HQ itself cancels', () => {
  start(HQ);
  act(() => { window.dispatchEvent(new CustomEvent('erp:notify-order-cancelled', { detail: { id: 'o1', orderNumber: 'FO-1', franchiseId: 'b1', franchiseName: 'Salem' } })); });
  say('franchise-order-updated', order('CANCELLED', { notes: 'Cancelled: Wrong product' }));
  expect(seen).toHaveLength(1);
});

it('tells HQ about a new product request, and not again as an order when HQ approves it', () => {
  const request = { id: 'r1', requestNumber: 'FPR-1', franchiseId: 'b1', franchise: { name: 'Salem' }, products: [{ productName: 'Idli Podi', requestedQuantity: 20, unit: 'PC' }] };
  start(HQ);
  say('product-request:created', request);
  say('new-franchise-order', order('PENDING', { fromRequest: true }));
  expect(seen.map(n => [n.title, n.message, n.link])).toEqual([['New Product Request from Salem', 'Idli Podi · 20 PC · FPR-1', '/franchise/requests?id=r1']]);
  cleanup();
  start({ ...BRANCH, franchiseId: 'b2' });
  say('product-request:created', request);
  expect(seen).toHaveLength(0);
});

it('names the products HQ rejected when the rest of the request is approved', () => {
  start(BRANCH);
  say('product-request:approved', { id: 'r1', requestNumber: 'FPR-1', franchiseId: 'b1', products: [{ productName: 'Ragi Mix', itemStatus: 'APPROVED' }, { productName: 'Kambu', itemStatus: 'REJECTED' }] });
  expect(seen[0]).toMatchObject({ title: 'Product Request Partly Approved by HQ', message: 'HQ approved FPR-1 without: Kambu.' });
});

it.each([
  "DELIVERED",
  "DELIVERY_FAILED",
  "RTO_INITIATED",
  "RTO_DELIVERED",
  "LOST",
  "DAMAGED",
  "NEEDS_CHECK",
  "FAILED",
])("tells HQ once for shipment %s", (status) => {
  start(HQ);
  const shipment = { id: "s", shipmentNumber: "SHP-1", status };
  say("shipment-updated", shipment);
  say("shipment-updated", shipment);
  expect(seen.map((n) => n.link)).toEqual(["/shipping/s"]);
});

it("only prompts the receiving branch to count incoming shipments", () => {
  start(BRANCH);
  const shipment = { id: "s", shipmentNumber: "SHP-1", receiverFranchiseId: "b1" };
  say("shipment-updated", { ...shipment, status: "OUT_FOR_DELIVERY" });
  say("shipment-updated", { ...shipment, status: "DELIVERED" });
  say("shipment-updated", { ...shipment, id: "other", receiverFranchiseId: "b2", status: "DELIVERED" });
  expect(seen).toHaveLength(2);
  for (const n of seen) expect(n.message).toContain("press Confirm Receipt after counting");
});

it("alerts HQ once per failed delivery attempt", () => {
  start(HQ);
  for (const ndrAttempts of [1, 1, 2, 2]) {
    say("shipment-updated", { id: "s", shipmentNumber: "SHP-1", status: "DELIVERY_FAILED", ndrAttempts });
  }
  expect(seen.map((n) => n.link)).toEqual(["/shipping/s", "/shipping/s"]);
});

it('tells HQ once that a branch paid, and tells that branch only when HQ has the money', () => {
  const pay = (step: string, extra = {}) => ({ id: 'p1', step, amount: 1500, number: 'FO-1', franchiseId: 'b1', franchise: { name: 'Salem' }, ...extra });
  start(HQ);
  say('franchise-payment', pay('PAID'));
  say('franchise-payment', pay('PAID'));
  say('franchise-payment', pay('ONLINE', { id: 'p2' }));
  say('franchise-payment', pay('RECEIVED'));
  expect(seen.map(n => [n.title, n.link])).toEqual([
    ['Online payment from Salem: ₹1,500.00', '/franchise-orders?search=FO-1'],
    ['Payment from Salem: ₹1,500.00', '/franchise-orders?search=FO-1'],
  ]);
  cleanup();
  start(BRANCH);
  say('franchise-payment', pay('PAID'));
  say('franchise-payment', pay('RECEIVED'));
  expect(seen.map(n => n.title)).toEqual(['HQ received ₹1,500.00']);
  cleanup();
  start({ ...BRANCH, id: 'c', franchiseId: 'b2' });
  say('franchise-payment', pay('RECEIVED'));
  expect(seen).toHaveLength(0);
});
