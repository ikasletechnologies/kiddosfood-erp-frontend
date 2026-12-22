// Counter bill for an 80mm receipt printer. Printed from a hidden frame in the
// page, so a popup blocker can't stop it and only the bill is printed.
import { formatDate } from "@/lib/utils";

export interface ReceiptSeller {
  name?: string;
  address?: string;
  city?: string;
  pincode?: string;
  phone?: string;
  gstin?: string;
}

export interface PrintableReceipt {
  invoiceNum: string;
  partyType: string;
  party?: { name?: string; phone?: string; contactNum?: string; gstNumber?: string } | null;
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  gst: number;
  discount: number;
  deliveryCharge: number;
  total: number;
  paymentMode: string;
  /** Billed to a franchise's credit, no payment taken. */
  isCredit: boolean;
  paidNow: number;
  balanceDue: number;
  /** What the customer handed over; more than the total means change was given. */
  tendered: number;
  timestamp: Date | string;
  /** The bill was cancelled after it was made. */
  cancelled?: boolean;
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const row = (label: string, value: string, bold = false) =>
  `<div class="row${bold ? " bold" : ""}"><span>${label}</span><span>${value}</span></div>`;

/** Change to hand back for the money the customer gave. */
export const changeFor = (r: { tendered: number; total: number; isCredit: boolean }) =>
  r.isCredit ? 0 : Math.max(0, Number((r.tendered - r.total).toFixed(2)));

export function buildReceiptHtml(r: PrintableReceipt, seller: ReceiptSeller): string {
  const address = (seller.address || "").trim();
  const place = [seller.city, seller.pincode]
    .map(v => (v || "").trim())
    .filter(v => v && !address.toLowerCase().includes(v.toLowerCase()));
  const fullAddress = [address, ...place].filter(Boolean).join(", ");
  const phone = r.party?.phone || r.party?.contactNum;
  const roundOff = Number((r.total - (r.subtotal + r.gst + r.deliveryCharge - r.discount)).toFixed(2));
  const change = changeFor(r);
  const time = new Date(r.timestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.invoiceNum)}</title><style>
    @page{margin:0}
    *{margin:0;padding:0;box-sizing:border-box}
    body{width:80mm;padding:3mm 4mm 6mm;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.35;color:#000;background:#fff}
    h1{font-size:17px;text-align:center}
    .c{text-align:center}.line{border-top:1px dashed #000;margin:6px 0}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{font-size:11px;text-align:right;border-bottom:1px solid #000;padding:2px 0}
    td{text-align:right;vertical-align:top;padding:2px 0 2px 4px}
    th:first-child,td:first-child{text-align:left;padding-left:0;overflow-wrap:anywhere}
    .row{display:flex;justify-content:space-between;gap:8px;margin:2px 0}
    .bold{font-weight:bold;font-size:14px}
  </style></head><body>
    <h1>${esc(seller.name || "Counter Bill")}</h1>
    ${fullAddress ? `<div class="c">${esc(fullAddress)}</div>` : ""}
    ${seller.phone ? `<div class="c">Ph: ${esc(seller.phone)}</div>` : ""}
    ${seller.gstin ? `<div class="c">GSTIN: ${esc(seller.gstin)}</div>` : ""}
    ${r.cancelled ? `<div class="c bold">*** CANCELLED ***</div>` : ""}
    <div class="line"></div>
    ${row("Bill No", esc(r.invoiceNum))}
    ${row("Date", `${esc(formatDate(r.timestamp))} ${esc(time)}`)}
    ${row(r.partyType === "DEALER" ? "Dealer" : r.partyType === "FRANCHISE" ? "Franchise" : "Customer", esc(r.party?.name || "Walk-in Customer"))}
    ${phone ? row("Phone", esc(phone)) : ""}
    ${r.party?.gstNumber ? row("Customer GSTIN", esc(r.party.gstNumber)) : ""}
    <div class="line"></div>
    <table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>
      ${r.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td>${i.price.toFixed(2)}</td><td>${(i.price * i.quantity).toFixed(2)}</td></tr>`).join("")}
    </tbody></table>
    <div class="line"></div>
    ${row("Subtotal", money(r.subtotal))}
    ${r.discount > 0 ? row("Discount", `-${money(r.discount)}`) : ""}
    ${row("GST", money(r.gst))}
    ${r.deliveryCharge > 0 ? row("Delivery", money(r.deliveryCharge)) : ""}
    ${Math.abs(roundOff) > 0.001 ? row("Round Off", `${roundOff > 0 ? "+" : "-"}${money(Math.abs(roundOff))}`) : ""}
    <div class="line"></div>
    ${row("TOTAL", money(r.total), true)}
    ${r.isCredit
      ? `<div class="c bold">BILLED TO FRANCHISE CREDIT - NOT PAID</div>`
      : `${row(r.paidNow > 0 ? `Received (${esc(r.paymentMode)})` : "Received", money(change > 0 ? r.tendered : r.paidNow))}
         ${change > 0 ? row("Change Returned", money(change)) : ""}
         ${r.balanceDue > 0 && !r.cancelled ? row("BALANCE DUE", money(r.balanceDue), true) : ""}`}
    <div class="line"></div>
    <div class="c">Thank you! Visit again.</div>
  </body></html>`;
}

/** Opens the print dialog for `html`. False when the browser refused. */
export function printReceiptHtml(html: string): boolean {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.title = "Bill print";
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "80mm", height: "10px", border: "0" });
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    // One continuous 80mm page as long as the bill: no blank tail, no page break.
    const heightMm = Math.max(60, Math.ceil((doc.body.scrollHeight * 25.4) / 96) + 4);
    const page = doc.createElement("style");
    page.textContent = `@page{size:80mm ${heightMm}mm;margin:0}`;
    doc.head.appendChild(page);
    const win = frame.contentWindow!;
    const remove = () => setTimeout(() => frame.remove(), 500);
    win.addEventListener("afterprint", remove, { once: true });
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60_000); // browsers that never send afterprint
    return true;
  } catch {
    frame.remove();
    return false;
  }
}
