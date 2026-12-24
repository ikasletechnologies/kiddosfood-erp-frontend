# Kiddos Foods ERP functional audit · 24 December 2026

> See [local fix verification](fix-verification.md) for later changes. This report records the original audit.

**First priority** — reconcile dispatched goods and HQ receipts before relying on transit totals or opening balances. The failures below used synthetic records. No production loss amount or affected document count has been established.

The starting revisions were frontend bb7fdf6 and backend 2448590 with local changes including HQ receipts, branch filters and account notices. Tests used the working copies. Next.js calls Express via src/lib/api. Prisma manages PostgreSQL. Tests used new disposable PostgreSQL 17 containers, synthetic fixtures and local components. No application fixes or live database changes were made. No signed requirements were supplied. Conservation of stock, once-only posting and reconciliation are inferred controls.

## Stock and cash findings

**T1 · Critical · Reproduced at service level.** With 10 pieces in branch A, the logistics dispatch of 4 left 6 on hand and one shipment. Cancelling via the franchise status service left only 6 across both branches and zero shipments in transit. Re-shipping the cancelled document left 2 on hand and one shipment of 4. Four pieces still lacked a destination. The movement history remains available for investigation.

The current Transfer screen uses the guarded logistics routes (frontend src/lib/api/franchise.api.ts lines 42–50). A separate registered PATCH /api/franchise/transfers/:id uses backend src/modules/franchise/logistics.service.ts lines 41–121. It changes cancellation status without a compensating movement and allows shipment from any state except SHIPPED. It reads status before the transaction. The logistics report only selects SHIPPED (src/modules/logistics/logistics.service.ts lines 389–394). No current UI caller of the alternate PATCH was identified. Check historical clients and audit logs before attributing live shortages to this path.

**M1 · High · Reproduced.** A ₹500 order received two ₹100 branch payments. Branch cash fell from ₹1,000 to ₹800. HQ bank rose from ₹100 to ₹300. Both HQ Day Book and Bank Statement reported opening ₹300, incoming ₹0 and closing ₹300. Expected ₹100 + ₹200 = ₹300. The closing figure alone masks the missing receipt. Backend src/modules/franchise/franchise-order.service.ts lines 1109–1127 updates the balance and records the HQ account in reversalOfPaymentId on the branch payment. The reports use accountId (src/modules/finance/finance.service.ts lines 3745–3754 and 6570–6595). Record a linked receiving entry with its confirmation timestamp and reverse both legs exactly once. Reconcile existing entries before any backfill. Never credit the balance again for an already received payment.

**M2 · High · Reproduced at service level, business rule needs confirmation.** In the same run the HQ confirmation supplied ₹100 and posted ₹200. The service sums all unapproved payments for the order. Decide whether confirmation is always for the whole pending group. Show the pending total and reject a changed amount before posting. For repeated ₹100 requests the branch also paid twice while balance remained due. Two intentional instalments are valid. A network retry needs a distinct request identifier.

**M3 · High · Code review.** A previously confirmed ₹100 followed by ₹50 pending can display ₹150 to confirm while only ₹50 posts. The order total paid includes previous confirmations and invoice receipts. The modal adds that cumulative value to the preview (frontend src/app/franchise-orders/page.tsx lines 694–714 and 1933–2057, backend franchise-order.service.ts lines 688–693). Also, hqReceived can be true on partially paid orders. Opening this modal skips loading accounts at line 657 even when the branch still owes money. Test a fresh login with a partial balance and a second confirmation.

**T2 · High · Code review, policy needs confirmation.** Receive on /franchise/transfers sends only an ID. Backend completeTransfer credits all shipped units (logistics.service.ts lines 276–357). If 8 of 10 arrive, full receipt would overstate usable stock by 2. Keep the shipment open for investigation until a verified receipt, return or loss can account for every unit. Define who approves shortages, damage and write-offs.

**T3 · Medium · Code review.** /franchise/transfers silently replaces failed reads with an empty list and derives the transit count from that list even if the separate transit call succeeds (page.tsx lines 59–65, 185 and 449). Show a load error and retain the last known result. The page also offers Dispatch and Receive based on status alone (lines 583–600). The server correctly restricts the sending and receiving sides.

## Reconciliation and ownership

1. Inventory and Dispatch should compare each document, product, lot and unit. Issued quantity must equal destination receipts plus returns to source, approved losses and open transit. Flag cancelled documents with net issues, repeated issues, missing movement references, and closed documents with unresolved quantities. Check physical proof of delivery before adjusting stock.
2. Check all three streams separately. Dispatch Transit Stock reads delivery challans (sales.service.ts line 4376). Branch transfers use StockTransfer. Franchise orders deduct on DISPATCHED and credit on DELIVERED (franchise-order.service.ts lines 960–1016). Link related challans to the actual stock issue to prevent double counting. HQ receipt copies are read-only.
3. Accounts should pair branch outflows with HQ confirmations by document and payment. Separate pending, confirmed and reversed amounts. Reconcile each cash, bank and UPI account against its opening, movements, physical count or statement. Investigate missing confirmation dates and unmatched bank credits manually.
4. First unify transfer transitions under a row lock. Reject invalid status changes and require explicit return or loss handling after dispatch. Then repair receipt reporting and confirmation amounts. Test retries, simultaneous requests and rollback before deployment. Historical corrections require separate review and approval.

## Module coverage guide

| Area | Screens and workflow | Further checks |
|---|---|---|
|Dashboard|Home and alerts, collections|Compare HQ totals against receipts by date|
|Procurement|PO, GRN, returns, vendor payments|Match rejected quantities and advances|
|Formulation|Recipes and ingredients|Check yield and unit conversions|
|Production|Batches and packaging|Trace inputs, scrap and finished lots|
|Inventory|Stock, reservations and expiry|Check T1–T3 against physical count|
|POS|Bills, history and settlement|Match cash drawer to refunds and split tenders|
|Partners|Customers and shared dealer screens|Confirm owner and opening dues|
|Sale|Invoices, collections, returns|Compare invoice receipts to M3|
|Dispatch|Challans, delivery and transit|Reconcile all issue streams|
|Franchise|Orders, requests, transfers and accounts|Retest T1–T3 and M1–M3|
|Warehouse|Central stock and bins|Tie lot receipts to warehouse balances|
|Accounts|Banking, payments and day book|Check M1 across dates and reversals|
|Reports|Statements, stock and tax|Trace totals to source movements|
|System|Login, settings, audit and auxiliary HR|Review role access and event retention|

The CSV inventories count 143 Next.js page files, 586 literal route or middleware registrations and 123 declared Prisma models. Page groupings are hints. Inline controls exclude nested components. Router paths are relative to their mount and role hints exclude inherited middleware. Schema declarations do not establish deployed constraints. These inventories do not certify every control, role, integration or live transaction.

## POS cash drawer

**P2 · High · Reproduced in closeDay and checked in print code.** Two synthetic branches each had ₹1,000 cash collected with zero opening float. One paid a ₹200 cash refund, the other paid ₹200 by UPI. Both saved ₹1,000 cashTotal, ₹200 refunds and ₹800 net collection. The cash account fixtures reflected ₹800 and ₹1,000 respectively. The print template labels ₹1,000 as Cash Drawer / System Cash for both. The all-mode net collection is correct. Using gross cash as the drawer target could make the first cashier appear ₹200 short. This test supplied payment rows and corresponding balances directly and exercised closing only.

Backend src/modules/pos/pos.service.ts lines 1113–1189 aggregates refunds without the mode. Frontend src/app/pos/settlement/page.tsx lines 361 and 480 asks for a physical check and prints gross cash. Show opening float plus cash receipts less cash refunds and other drawer payouts, adjusted for transfers. Record counted cash, variance and approval. Until then reconcile the drawer against cash-only movements.

**P1 · Medium · Code review.** In pos.service.ts lines 796–806 the customer SALE debit always says CASH, including credit or UPI purchases. Check consumers before changing this required field. The settlement uses Payment rows, so this classification alone does not prove a balance error.

## Execution results

- Vitest passed 571 of 571 on Node 26 with --no-experimental-webstorage. The default run had 31 failures including unavailable storage and a submit timing assertion.
- Backend Phase 1 passed 338 of 343 in a shared disposable database. All 12 migrations applied. A preliminary standalone unit invocation failed the JWT file without test setup. The configured suite passed that file.
- **Q1** All five shared-suite failures were online shipping cases. OnlineOrderService.ship requires explicit selection with multiple eligible banks. Test calls omit accountId. The isolated online suite passed 15 of 15. The UI already requires a bank selection (src/app/sales/online-orders/page.tsx lines 312–320). Fix fixture isolation and keep the explicit bank control. A fully green combined rerun is outstanding.
- Playwright in Chrome passed 14 of 15 initially. The login setup timed out at 30 seconds and passed on retry with a 90-second limit. Coverage is mocked navigation and login, with no live backend in the browser.
- test_scenarios.csv includes retries as separate rows. The targeted service checks are additional to the baseline suites. A passing suite does not establish production balances or cover every partial delivery, physical shortage or role.
