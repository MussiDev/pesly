# Spec FEAT-019: Import Balanz holdings from the account summary PDF

| Field | Value |
|-------|-------|
| Ticket | FEAT-019 |
| PRD | docs/ddw/prd/prd-DISC-001-07c.md (FR-08 to FR-12) |
| Tier | FEATURE |
| Date | 2026-12-28 |

## Summary

No migration and no new dependency. The same dialog takes `.xlsx` and `.pdf`; the PDF is read in
the browser from its text layer with the pdf.js reader of the card statements (no OCR, no upload).

- `balanz-import/parse-balanz-statement.ts` (pure): page 1 gives the statement date, the
  whole-dollar total per asset type, the cash balances and the MEP (and cable) rates; page 2 the
  rows of each type (ticker, description, quantity, collateral, price, value in `u$s`).
  `parse-balanz-pdf.ts` wraps it for a `File` (5 MB at most).
- Known types: Cedears, Acciones, Bonos, Títulos Públicos, Obligaciones Negociables,
  Corporativos, Letras, Fondos. Anything else, any line not understood, units held as
  collateral, or a text without the "valued at the MEP dollar" note rejects the whole file.
- `statementOutcome` (shared) decides, per holding, currency, price and cost. The import request
  carries `statement: { mepRate, erasedCosts }` (only valid when every row is in USD without a
  cost) and the API applies the same function, under the portfolio lock, to the holdings as they
  are at confirm time. If it would erase a cost the preview did not list, the import is rejected
  (`body.statement`), and the web app reloads the portfolio and asks for a new confirmation.
- The preview shows the resulting currency (no selector), what happens to each cost, the
  approximate peso price with the rate used, a warning when a cost will be erased, and that cash
  is not imported.

## Decisions

- D1 (owner, 2026-12-28): a new holding is USD without a cost. With the same quantity, a
  holding keeps its stored cost and currency; a peso one gets the statement's price converted at
  the statement's MEP rate, rounded half up (`convertMinorUnits`), labelled as approximate. With
  another quantity it is taken in USD without a cost, and the preview says why. No readable MEP
  rate blocks the import; no other quote is ever used.
- D2: Reconciliation tolerances, all integer arithmetic. The quantity has 2 decimals, the price is
  printed rounded to cents and values and totals to whole dollars, so:
  - row: `|quantity × price − value| ≤ quantity × 0.005 + 0.50`;
  - section: `|Σ rows − declared| ≤ (rows + 1) × 0.50`;
  - total: `|sections + cash in MEP dollars − declared| ≤ (sections + 1) × 0.50` plus one cent per
    cash balance.
- D3: Completeness is proven by the summary: every declared type has its rows, both sides have the
  same types and every amount adds up. Otherwise nothing is read, so nothing can be removed.
- D4: The unit price is the statement's, rounded to cents. For low-priced funds the value computed
  by the app can differ from the statement by up to half a cent per unit; a converted peso price
  carries that difference multiplied by the MEP rate.

## Limits

The layout was built from one statement, with two asset types on one page each. Other types,
multi-line descriptions or other page breaks are rejected, never partially read.

## Tests

`apps/web/test/balanz-statement-parser.test.ts`, `import-holdings-dialog.test.tsx`,
`investments-container-import.test.tsx`, the shared import plan and contract tests,
`apps/api/test/investments/import-holdings-routes.test.ts` and `e2e/investments-import.spec.ts`
(390 px and desktop). All use the synthetic statement of `apps/web/test/fixtures/`.
