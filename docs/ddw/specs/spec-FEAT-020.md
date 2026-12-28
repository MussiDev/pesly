# Spec FEAT-020: One definition of "spent" on every screen

| Field | Value |
|-------|-------|
| Ticket | FEAT-020 |
| PRD | docs/ddw/prd/prd-FEAT-020.md |
| Tier | FEATURE |
| Date | 2026-12-28 |
| Status | Pending owner approval (no DDW phase is approved) |

## Summary

No migration and no new dependency. The rule lives in the API's reports module
(`reports/infrastructure/db/spending-rule.ts`) and every consumer reads through it:

- Personal expenses: movements by date, without the payer movement of a group expense.
- Installment purchases: the sum of their remaining installment rows, dated `purchased_on`, so a
  cancelled installment lowers the figure.
- Group shares: the caller's share by expense date.
- Refunds: adjustments linked as card refunds, negative and uncategorized.

The budgets adapter applies the same conditions over its own category buckets. The movements
summary reads what the movement list does not hold through the `SpendingOutsideList` port.
"To pay" on home is the owed remainder of the statements due in the month (`pendingCardOf`).

## Contract changes

- `DashboardResponse.month`: `pendingCard` is `{ amounts: { ars, usd }, nextDueDate }`;
  `unconvertedRefundCount` added.
- Report responses: `unconvertedRefundCount` added.
- Category detail: the `cardPurchase` source and `dueDate` are removed; `installment` is `{ count }`.

## Supersedes

The due-month counting of DISC-001-10c (FR-05), FEAT-010, FEAT-011 and FEAT-015.

## Tests

`apps/api/test/reports/spending-parity.test.ts` checks one data set on every surface.
