import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const branch = { id: 'f1', name: 'Salem Branch', location: 'Salem', ownerName: 'Owner', contactNum: '9000000001', status: 'ACTIVE', isHQ: false };
const own = { id: 'u1', fullName: 'Branch Admin', email: 'branch@test.local', role: 'FRANCHISE_ADMIN', franchiseId: 'f1', is_active: true };
const stray = { id: 'u2', fullName: 'Stray Login', email: 'stray@test.local', role: 'FRANCHISE_ADMIN', franchiseId: null, is_active: true };
const employee = { id: 'u3', fullName: 'Cook', email: 'cook@test.local', role: 'FRANCHISE_ADMIN', franchiseId: null, is_active: false };

const mocks = vi.hoisted(() => ({
  users: { getAll: vi.fn(), getByFranchise: vi.fn(), create: vi.fn(), update: vi.fn(), resetPassword: vi.fn() },
  franchises: { getAll: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() },
}));
const router = { push: vi.fn(), replace: vi.fn() };
const params = new URLSearchParams();
const auth = { user: { id: 'sa', role: 'SUPER_ADMIN' } };
vi.mock('@/lib/api', () => ({ franchiseApi: mocks.franchises, userGovernanceApi: mocks.users, default: { get: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => params }));
vi.mock('@/components/franchise/FranchisePhoto', () => ({ default: () => null }));
vi.mock('@/components/franchise/FranchiseDocuments', () => ({ default: () => null }));
vi.mock('@/components/franchise/FranchisePhotoUpload', () => ({ default: () => null, photoPayload: vi.fn() }));

import FranchisePage from '../page';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.franchises.getAll.mockResolvedValue({ data: [branch] });
  mocks.users.getByFranchise.mockResolvedValue({ data: [own] });
  mocks.users.getAll.mockResolvedValue({ data: [own, stray, employee] });
  mocks.users.create.mockResolvedValue({ data: {} });
  mocks.users.update.mockResolvedValue({ data: {} });
});

async function openAdministrators() {
  const user = userEvent.setup();
  render(<FranchisePage />);
  await screen.findAllByText('Salem Branch');
  await user.click(screen.getAllByTitle(/edit/i)[0]);
  await user.click(await screen.findByRole('button', { name: 'Administrators' }));
  await screen.findByText('Branch Admin');
  return user;
}

it('creates a branch login tied to the open franchise, with the address exactly as typed', async () => {
  const user = await openAdministrators();
  expect(mocks.users.getByFranchise).toHaveBeenCalledWith('f1');
  await user.click(screen.getByRole('button', { name: '+ New Admin' }));
  const save = screen.getByRole('button', { name: 'Create Admin' });
  await user.type(screen.getByPlaceholderText('e.g. John Doe'), 'Second Admin');
  await user.type(screen.getByPlaceholderText('e.g. branch@example.com'), 'second');
  await user.type(screen.getByPlaceholderText('Min. 8 characters'), 'short');
  expect(save).toBeDisabled(); // "second" used to become second@gmail.com
  await user.type(screen.getByPlaceholderText('e.g. branch@example.com'), '@test.local');
  await user.type(screen.getByPlaceholderText('Min. 8 characters'), 'Passw0rd');
  expect(save).toBeEnabled();
  await user.click(save);
  await waitFor(() => expect(mocks.users.create).toHaveBeenCalledWith({
    fullName: 'Second Admin', email: 'second@test.local', password: 'shortPassw0rd', role: 'FRANCHISE_ADMIN', franchiseId: 'f1',
  }));
});

it('edits a login with only real account fields', async () => {
  const user = await openAdministrators();
  await user.click(screen.getByTitle('Edit Admin'));
  const name = screen.getByPlaceholderText('e.g. John Doe');
  await user.clear(name);
  await user.type(name, 'Renamed');
  await user.click(screen.getByRole('button', { name: 'Update Admin' }));
  await waitFor(() => expect(mocks.users.update).toHaveBeenCalledWith('u1', { fullName: 'Renamed', email: 'branch@test.local' }));
});

it('blocks a login and links a stray one, leaving disabled employee accounts out', async () => {
  const user = await openAdministrators();
  await user.click(screen.getByTitle('Block Login'));
  await waitFor(() => expect(mocks.users.update).toHaveBeenCalledWith('u1', { is_active: false }));
  expect(screen.queryByText('Cook')).not.toBeInTheDocument();
  const row = (await screen.findByText('Stray Login')).closest('div')!.parentElement!;
  await user.click(await within(row).findByRole('button', { name: 'Link to Salem Branch' }));
  await waitFor(() => expect(mocks.users.update).toHaveBeenCalledWith('u2', { franchiseId: 'f1' }));
});

it('says when the logins could not be loaded instead of showing an empty list', async () => {
  mocks.users.getByFranchise.mockRejectedValue({ response: { data: { error: 'Server down' } } });
  const user = userEvent.setup();
  render(<FranchisePage />);
  await screen.findAllByText('Salem Branch');
  await user.click(screen.getAllByTitle(/edit/i)[0]);
  await user.click(await screen.findByRole('button', { name: 'Administrators' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
  expect(screen.queryByText('No branch admins configured yet.')).not.toBeInTheDocument();
});
