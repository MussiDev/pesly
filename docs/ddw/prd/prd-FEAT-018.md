# PRD FEAT-018: Export my data of the last months

| Field | Value |
|-------|-------|
| Ticket | FEAT-018 |
| Tracker | none |
| Date | 2026-12-19 |
| PRD loops | 0 |
| Loops since last human decision | 0 |

## Context and Problem

The user wants to understand why they spent so much this month and where to cut, by comparing it
with earlier months, and to hand their data to an assistant or a spreadsheet for that analysis.
Pesly has no way to take the data out: the reports show totals by category but not the movements
behind several months side by side, and the parent PRDs left exports out of scope (PRD 09).

The user asked for an export in the settings that downloads all their information of the last three
months in one file.

## Goals

- From the settings, download in one tap one file with everything that explains the user's spending
  of the last months.
- The file is complete and self-describing enough to be analysed outside Pesly without the app.

## Functional Requirements

- FR-01: A "Export data" page in the settings offers the period (the last 1, 3, 6 or 12 months,
  3 by default) and a button that downloads the file.
- FR-02: The period covers the current month so far plus the given number of whole months before
  it, in the user's time zone.
- FR-03: The file is JSON and holds: the export's metadata (format, version, generation instant,
  time zone, period); the profile preferences (display name, language, time zone, display currency,
  default rate type); every account (archived ones included); every category; the movements of the
  period with their tags; the credit cards; the statements and the installment purchases with an
  installment in the period; the group expenses of the period the user has a share in or paid, with
  their share; the recurring payments; and the budgets in their current version.
- FR-04: Amounts are integer strings in minor units with their currency, rates are integer strings
  scaled by 10,000, as everywhere in the API; the file says so in its metadata.
- FR-05: Movements, accounts and categories carry their ids, and every item that points to one
  carries the id, so the file can be joined without the app.
- FR-06: The file name carries the export date: `pesly-export-YYYY-MM-DD.json`.
- FR-07: When the export fails or the device is offline, the page says so and the button can be
  tried again.

## Non-Functional Requirements

- NFR-01: Only the requesting user's data: every read is scoped by owner or by the user's own
  group memberships; another member's share of a group expense is never in the file.
- NFR-02: No secret ever leaves: no password hash, session, token, two-factor data, email outbox or
  push subscription.
- NFR-03: The export is read-only and does not call any external service.
- NFR-04: Logs carry ids and counts only, never an amount, a name or a note.
- NFR-05: No new runtime dependency and no migration.

## Acceptance Criteria

- AC-01 (FR-01): WHEN the user opens Settings, THE menu SHALL list "Export data", and its page SHALL
  offer 1, 3, 6 and 12 months with 3 selected.
- AC-02 (FR-02): WHEN the user exports 3 months on 2026-12-19 in Buenos Aires, THE file SHALL hold the
  movements from 2026-09-01 00:00 Buenos Aires time on, and none before.
- AC-03 (FR-03): WHEN the user exports, THE file SHALL hold their accounts, categories, movements with
  tags, cards, statements, installment purchases, group expenses with their share, recurring payments
  and budgets.
- AC-04 (FR-04): WHEN an expense of ARS 1.234,56 is exported, THE file SHALL show `"amount": "123456"`
  with the account's currency.
- AC-05 (FR-06): WHEN the user taps "Download" on 2026-12-19, THE browser SHALL save
  `pesly-export-2026-12-19.json`.
- AC-06 (FR-07): IF the request fails, THEN THE page SHALL show an error and keep the button enabled.
- AC-07 (NFR-01): WHEN another user has movements, THE export SHALL not hold any of them, nor the
  shares of the other members of a group.
- AC-08 (NFR-02): WHEN the user exports, THE file SHALL not hold their email, password hash or any
  token.
- AC-09: IF the months value is not one of 1, 3, 6 or 12, THEN THE API SHALL answer 400.

## Out of Scope

- CSV, Excel or PDF formats; exporting reports as charts.
- Investments, goals and their history; notices; group settlements.
- Importing an export back into Pesly; scheduled or emailed exports.
- The full account history (more than 12 months).
