# Local fix verification · 24 December 2026

Both repositories use branch `fix/erp-reconciliation`. The audit and bug register describe the original failures. The following changes are local and have not been deployed.

| Finding | Changed behavior | Evidence |
|---|---|---|
| T1 | Both transfer paths use the same locked dispatch and receipt logic. Only pending or approved shipments can be cancelled. | Cancel, retry, concurrent dispatch and receipt tests |
| T2 | Enter the amount accepted now on each line. The API takes cumulative quantities by transfer line ID. An outstanding balance stays shipped. Later receipts skip previously consumed lots. | 4 issued, 3 accepted, 1 in transit, duplicate and excessive receipt rejected, final 1 credited |
| T3 | Load failures retain existing rows with a warning and retry. Actions follow branch ownership. | Transfer page component test |
| M1 | New confirmations record a dated HQ inflow per branch payment. Cancel the branch payment to reverse both accounts. | Bank statement, Day Book and paired cancellation tests |
| M2 | A supplied confirmation amount must match the pending group. Branch payment retries reuse the same request key. | Mismatch and duplicate request tests |
| M3 | HQ preview uses unconfirmed branch payments only. Branch users can select accounts for the remaining balance. | Pending amount unit test |
| P1 | The checkout debit uses the actual receipt mode. Unpaid counter sales leave mode empty. | Customer ledger check |
| P2 | POS captures opening and counted cash. Expected cash equals opening plus cash received less cash refunds. Printed statements show the difference and flag unavailable history. | Cash versus UPI refund fixtures and drawer arithmetic test |
| Q1 | Online shipping tests select their own bank explicitly. | Combined backend suite |

## Release and reconciliation

- Migration `20261224150000_receipt_reconciliation` is prepared in the backend. Test it against a protected staging copy before release. Back up and verify restore before an approved production change. Regenerate Prisma and release both clients together. Old HTTP receipt requests without line quantities are rejected.
- The migration initializes historical completed lines to their shipped quantities, matching prior full-receipt behavior. Check physical discrepancies separately. Historical cancelled shipments, missing HQ entries and prior drawer balances were left untouched. Never credit a historical bank balance twice.
- Short or damaged goods remain in transit pending investigation. The code does not automatically write them off. Other cash deposits, pickups and payouts need separate reconciliation. Count variances are recorded without automatic account adjustments. Older clients can still close via the API without a count.
- Before rolling back, pause receipts and reconcile any partial transfers and paired payments. Older clients cannot safely resume these operations. Preserve the new fields and transactions until a tested rollback or forward correction is ready.

## Test scope

Local Vitest passed 573 of 573. The additional transfer page test passed with both new calculation tests in a separate run. The backend Phase 1 suite passed 346 of 346 against a disposable PostgreSQL 17 instance. The focused follow-up passed 59 of 59, including the UPI and unpaid credit case. Both TypeScript checks passed. Socket notifications were unavailable in the isolated checkout test. The browser smoke results in the original audit predate these changes.
