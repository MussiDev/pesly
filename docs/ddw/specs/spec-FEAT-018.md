# Spec FEAT-018: Export my data of the last months

| Field | Value |
|-------|-------|
| Ticket | FEAT-018 |
| PRD | docs/ddw/prd/prd-FEAT-018.md |
| Tier | FEATURE |
| Date | 2026-12-19 |
| Spec loops | 0 |
| Loops since last human decision | 0 |

## Summary

No migration and no new dependency.

- `packages/shared/src/data-export/data-export.ts`: `dataExportQuerySchema` (`months` is one of
  1, 3, 6, 12, default 3), `dataExportResponseSchema`, `dataExportStart` (first day of the month
  `months` months before today's, through `addMonths`) and `dataExportFileName`.
- `apps/api/src/data-export/` (hexagonal, read-only):
  - `domain/export-window.ts`: today in the user's zone, the start day and its instant
    (`startOfLocalDay`), and `firstPeriod`, the statement period one month before the start (its
    due date can fall in the window).
  - `application/export-my-data.ts`: `ExportMyData` reads the zone, builds the window and calls the
    `DataExportReader` port.
  - `infrastructure/db/drizzle-data-export-reader.ts`: one statement per section, each filtered with
    `scopedTo(scope, { owner })`; group expenses are reached only through the caller's own
    `group_members` row and read only the caller's own share; the profile reads an explicit column
    list (no email, hash or credential column). Movements from the start instant; statements and
    installment purchases from `firstPeriod` (a purchase brings its whole schedule); budgets in the
    version in force today (`distinct on` the budget, latest `effective_from` up to today).
  - `infrastructure/db/foreign-relations.ts`: the only file importing other modules' tables.
  - `infrastructure/http/`: `GET /data-export` behind `requireSession` and `requireVerifiedEmail`,
    validated with the shared schemas; `Cache-Control: no-store`; the audit line carries the user
    id, the months and the movement count only. The presenter lists every field explicitly and
    turns `bigint` into integer strings.
  - Wired in `server.ts` next to the dashboard.
- `apps/web`:
  - `lib/api-client.ts`: `getDataExport(months)`.
  - `features/data-export/`: `DataExportSettings` (presentational: `SegmentedField` for the period,
    the privacy note, the result alerts, the button) and `DataExportSettingsContainer` (calls the
    API, saves the JSON with `lib/download-file.ts`, named after the API's `to`, today in the user's
    zone; 401 goes to sign-in; offline disables the button).
  - `app/[locale]/(app)/settings/export/page.tsx`; `SETTINGS_ITEMS` gains "Export data"
    (`app.nav.dataExport`, also in `app.topBar.parents`); the `dataExport` namespace in both
    catalogs.

## Decisions

- D1: JSON, not CSV: the file nests installments and keeps ids for joins (FR-05); a spreadsheet
  is out of scope.
- D2: Raw records, not report totals: the file is for analysis outside the app, which may count
  differently; `groupExpensePayment` marks the payer movements whose share counts instead.
- D3: Card purchases made before the start but due in the window are not in `movements`; their
  statements are, so the reader can tell (the window is by purchase instant, AC-02).

## Tests

`packages/shared/test/data-export.test.ts` (query, start, file name, response), 
`apps/api/test/data-export/data-export-routes.test.ts` (every section, the zone boundary, months,
isolation from another user and another member's share, no secrets, no note in the logs, 400 for
bad months, 401 and 403), `apps/web/test/data-export-settings.test.tsx` (menu entry, period
options, states, download name and content, failure, sign-in redirect, offline).
