# PRD FEAT-020: One definition of "spent" on every screen

| Field | Value |
|-------|-------|
| Ticket | FEAT-020 |
| Tracker | none |
| Date | 2026-12-28 |
| Status | Pending owner approval (record of decisions taken during the work; no DDW phase is approved) |

## Context and Problem

Home, reports, budgets and the movements list counted card purchases, installments, unpaid
statements and group expenses differently, so the same month showed different totals under the same
word.

## Decisions (owner)

- **1A** An installment purchase counts whole in "Spent", on the purchase date. Each monthly
  installment appears only in what is to pay.
- **2B** A card refund is subtracted, in an uncategorized line.
- **3A** This short PRD and its spec stay as the record.

## Requirements

- FR-01: "Spent" of a period is the same number on home, both reports, category detail, budgets and
  the movements summary, for the same period, currency and filters.
- FR-02: It is made of: expense movements on any account by their date (card purchases included,
  paid or not); installment purchases whole on their purchase date; the caller's share of group
  expenses, not the amount they paid for others; minus card refunds.
- FR-03: Transfers, currency exchanges, card payments and balance adjustments never count.
- FR-04: What is owed on the card statements due this month is shown apart on home, per currency,
  and never added to "Spent".
- FR-05: An amount with no rate to the display currency is left out and counted in a notice.
- FR-06: No stored data is rewritten.

## Effect on existing data

Figures are computed on read, so past months and existing budgets change at once:

- A card purchase moves from the month its statement is due to the month it was made.
- An installment purchase moves from one installment per due month to the whole total in the month
  of purchase. Purchases imported half-way through keep only their remaining installments, in the
  month of their recorded purchase date.
- Budgets can change status for past months; already published alerts stay.

## Out of Scope

- Net worth and card debt.
- Group totals (the group's total is not personal spending).
- Data export (raw data).

## Known limits

- With an account or tag filter, installment purchases and group shares are left out, because they
  belong to no account and carry no tags.
- Budget alerts are evaluated when an expense is saved, not when an installment purchase is
  recorded (this gap existed before).
