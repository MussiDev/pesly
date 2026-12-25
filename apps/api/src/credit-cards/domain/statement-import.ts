import { MOVEMENT_NOTE_MAX_LENGTH, nextPeriod, previousPeriod } from '@pesly/shared';
import type { CreditCard, Statement } from './credit-card';
import { datesOfPeriod, type InstallmentPurchase } from './installment';

/** The fields of an imported line that tell one purchase from another. */
export interface ImportedLineIdentity {
  date: string;
  description: string;
  voucher: string | null;
  currency: 'ARS' | 'USD';
  amount: bigint;
  installmentNumber: number | null;
  installmentCount: number | null;
}

function normalizeText(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The key that makes an import idempotent (its SHA-256 is the stored fingerprint): the line's date, normalized description,
 * voucher, currency, amount and installment N/M, plus the occurrence index of identical lines in
 * the same file, so two equal purchases of one day stay two lines instead of collapsing.
 */
export function lineKey(line: ImportedLineIdentity, occurrence: number): string {
  const key = JSON.stringify([
    line.date,
    normalizeText(line.description),
    line.voucher === null ? '' : normalizeText(line.voucher),
    line.currency,
    String(line.amount),
    line.installmentNumber,
    line.installmentCount,
    occurrence,
  ]);
  return key;
}

/** Keys of the lines of one file, in order; identical lines get increasing occurrences. */
export function lineKeys(lines: readonly ImportedLineIdentity[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const base = lineKey(line, 0);
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return occurrence === 0 ? base : lineKey(line, occurrence);
  });
}

const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}]/gu;

/** A statement description as a movement note: no control characters, trimmed, within the limit. */
export function noteFromDescription(description: string): string | undefined {
  const clean = description
    .normalize('NFC')
    .replace(CONTROL_OR_FORMAT, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const note = Array.from(clean).slice(0, MOVEMENT_NOTE_MAX_LENGTH).join('').trim();
  return note === '' ? undefined : note;
}

/**
 * The period of installment 1 of a purchase whose installment `number` is on the statement of
 * `period`: `number - 1` months earlier.
 */
export function firstPeriodOfInstallment(period: string, number: number): string {
  let first = period;
  for (let step = 1; step < number; step += 1) first = previousPeriod(first);
  return first;
}

/**
 * Whether a stored purchase is the one an installment line of a later statement belongs to: the
 * statement of month N repeats every purchase still being paid as "cuota N de M", and that line
 * must not become a second purchase. Same day, currency, count and description, and installment
 * N on the imported period; the amount may differ by one minor unit because the bank puts the
 * rounding leftover on one installment.
 */
export function isSamePurchase(
  purchase: Pick<
    InstallmentPurchase,
    'purchasedOn' | 'currency' | 'installmentCount' | 'note' | 'installments'
  >,
  line: ImportedLineIdentity,
  period: string,
): boolean {
  if (line.installmentNumber === null || line.installmentCount === null) return false;
  if (purchase.purchasedOn !== line.date) return false;
  if (purchase.currency !== line.currency) return false;
  if (purchase.installmentCount !== line.installmentCount) return false;
  const note = noteFromDescription(line.description);
  if (purchase.note === null || note === undefined) return false;
  if (normalizeText(purchase.note) !== normalizeText(note)) return false;
  const installment = purchase.installments.find(
    (candidate) => candidate.number === line.installmentNumber,
  );
  if (installment === undefined || installment.period !== period) return false;
  const difference = installment.amount - line.amount;
  return difference >= -1n && difference <= 1n;
}

/** Days between two `YYYY-MM-DD` dates, without sign. */
function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

/** How far from its usual day a bank moves a closing, at most. */
const CLOSING_DRIFT_DAYS = 10;

/**
 * The cycle a file that closes on `closingDate` belongs to. It is the month it closes in, except
 * when the closing drifted over the edge of a month: a card that closes on the 30th and this time
 * closed on October 1 still closed its September statement.
 */
export function periodOfClosing(
  closingDate: string,
  statements: readonly Pick<Statement, 'period' | 'closingDate' | 'dueDate'>[],
  card: Pick<CreditCard, 'closingDay' | 'dueDay'>,
): string {
  const stored = statements.find((statement) => statement.closingDate === closingDate);
  if (stored) return stored.period;
  const month = closingDate.slice(0, 7);
  const drift = (period: string): number =>
    daysApart(closingDate, datesOfPeriod(period, statements, card).closingDate);
  let nearest = month;
  let distance = drift(month);
  for (const period of [previousPeriod(month), nextPeriod(month)]) {
    const candidate = drift(period);
    if (candidate <= CLOSING_DRIFT_DAYS && candidate < distance) {
      nearest = period;
      distance = candidate;
    }
  }
  return nearest;
}

/** Banks date a purchase up to a few days after the person noted it, or before. */
export const DUPLICATE_WINDOW_DAYS = 3;

export interface ExpenseCandidate {
  id: string;
  currency: 'ARS' | 'USD';
  amount: bigint;
  /** Calendar day in the user's time zone, `YYYY-MM-DD`. */
  day: string;
  note: string | null;
}

export interface LineMatch {
  id: string;
  date: string;
  note: string | null;
}

/**
 * What a line may already be: an expense of the same amount and currency within a few days or, for
 * an installment line, a purchase with the same count and total. The nearest day wins. The caller
 * takes the match out of the candidates, so each one explains one line.
 */
export function findDuplicate(
  line: ImportedLineIdentity,
  expenses: readonly ExpenseCandidate[],
  purchases: readonly Pick<
    InstallmentPurchase,
    'id' | 'purchasedOn' | 'currency' | 'installmentCount' | 'totalAmount' | 'note'
  >[],
): LineMatch | null {
  const { installmentCount } = line;
  const candidates: LineMatch[] =
    installmentCount === null
      ? expenses
          .filter((item) => item.currency === line.currency && item.amount === line.amount)
          .map((item) => ({ id: item.id, date: item.day, note: item.note }))
      : purchases
          .filter((item) => {
            // The bank's installment is rounded: the total typed by hand can differ by a unit each.
            const count = BigInt(installmentCount);
            const difference = item.totalAmount - line.amount * count;
            return (
              item.currency === line.currency &&
              item.installmentCount === installmentCount &&
              difference <= count &&
              difference >= -count
            );
          })
          .map((item) => ({ id: item.id, date: item.purchasedOn, note: item.note }));
  let best: LineMatch | null = null;
  for (const candidate of candidates) {
    const distance = daysApart(candidate.date, line.date);
    if (distance > DUPLICATE_WINDOW_DAYS) continue;
    if (best === null || distance < daysApart(best.date, line.date)) best = candidate;
  }
  return best;
}
