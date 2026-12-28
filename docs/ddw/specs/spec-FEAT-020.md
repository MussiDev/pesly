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

- `DashboardResponse.month.pendingCard`: `amounts: { ars, usd } | null` and `nextDueDate`;
  `unconvertedRefundCount` added to the month and to both flow reports.
- Category detail: `installmentCount` added.

## Compatibility for one release

The web app is published before the API, and open tabs or installed apps keep the previous web app.

- New web, previous API or saved copy: the new fields have defaults; `amounts` null hides "to pay".
- Previous web, new API: the API still sends `pendingCard.amount: "0"` and `unconvertedCount: 0`
  (that app hides its box), `dueDate: null` and `installment: null`.
- Remove in the next release every field marked "previous release" in `packages/shared`, the
  `cardPurchase` source, `installmentNumber` / `cardPurchase` messages and
  `apps/api/test/reports/previous-release-contracts.ts`.

## Supersedes

The due-month counting of DISC-001-10c (FR-05), FEAT-010, FEAT-011 and FEAT-015.

## Tests

`apps/api/test/reports/spending-parity.test.ts` checks one data set on every surface.
