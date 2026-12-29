import {
  lineNeedsCategory,
  STATEMENT_IMPORT_MAX_LINES,
  suggestCategory,
  type CardCategoryRule,
  type CategorySuggestion,
  type CheckStatementImportRequest,
  type CreateStatementImportRequest,
  type StatementImportLine,
  type SuggestableCategory,
} from '@pesly/shared';
import type { ParsedStatement, ParsedStatementLine, StatementCurrency } from './statement-types';

/** The same statement moved whole years, for a file whose year had to be assumed. */
export function shiftStatementYears(statement: ParsedStatement, years: number): ParsedStatement {
  const shift = (date: string) => {
    const moved = `${String(Number(date.slice(0, 4)) + years)}${date.slice(4)}`;
    // 29 February only exists in a leap year.
    return new Date(`${moved}T00:00:00Z`).toISOString().startsWith(moved)
      ? moved
      : moved.replace('-02-29', '-02-28');
  };
  return {
    ...statement,
    closingDate: shift(statement.closingDate),
    dueDate: shift(statement.dueDate),
    lines: statement.lines.map((line) => ({ ...line, date: shift(line.date) })),
  };
}

/** The lines the import would upload: purchases and refunds always, fees when asked, payments never. */
export function selectedLines(
  statement: ParsedStatement,
  includeFees: boolean,
): ParsedStatementLine[] {
  return statement.lines.filter(
    (line) => line.kind !== 'payment' && (line.kind !== 'fee' || includeFees),
  );
}

export interface Reconciliation {
  currency: StatementCurrency;
  /** Sum of the selected lines, minor units. */
  sum: bigint;
  /** The file's "Total a pagar", or `null` when the file has none in this currency. */
  total: bigint | null;
  matches: boolean;
}

/** Compares the selected lines with the statement total per currency; a difference only warns. */
export function reconcile(statement: ParsedStatement, includeFees: boolean): Reconciliation[] {
  const lines = selectedLines(statement, includeFees);
  return (['ARS', 'USD'] as const).flatMap((currency) => {
    const sum = lines
      .filter((line) => line.currency === currency)
      .reduce((total, line) => total + BigInt(line.amount), 0n);
    const raw = statement.totals[currency];
    const total = raw === null ? null : BigInt(raw);
    if (total === null && sum === 0n) return [];
    return [{ currency, sum, total, matches: total !== null && total === sum }];
  });
}

export function tooManyLines(statement: ParsedStatement, includeFees: boolean): boolean {
  return selectedLines(statement, includeFees).length > STATEMENT_IMPORT_MAX_LINES;
}

/** The category chosen for each line, by its index in `statement.lines`; absent means "general". */
export type LineCategories = ReadonlyMap<number, string>;

/** The suggestion of each line of the statement, by index (FEAT-016); lines with none are absent. */
export function suggestLineCategories(
  statement: ParsedStatement,
  rules: readonly CardCategoryRule[],
  categories: readonly SuggestableCategory[],
): Map<number, CategorySuggestion> {
  const byMerchant = new Map(rules.map((rule) => [rule.merchantKey, rule.categoryId]));
  const suggestions = new Map<number, CategorySuggestion>();
  statement.lines.forEach((line, index) => {
    if (line.kind === 'refund') return;
    const suggestion = suggestCategory(
      { description: line.description, kind: line.kind },
      byMerchant,
      categories,
    );
    if (suggestion !== null) suggestions.set(index, suggestion);
  });
  return suggestions;
}

/** The expense or purchase already on the card each line is, by the line's index. */
export type LineMatches = ReadonlyMap<number, string>;

/** Whether a selected line that needs a category has none, so the general category is needed. */
export function needsGeneralCategory(
  statement: ParsedStatement,
  includeFees: boolean,
  lineCategories: LineCategories,
  matches: LineMatches = new Map(),
): boolean {
  const selected = new Set(selectedLines(statement, includeFees));
  return statement.lines.some(
    (line, index) =>
      selected.has(line) &&
      lineNeedsCategory({ kind: line.kind, matchId: matches.get(index) }) &&
      !lineCategories.has(index),
  );
}

/**
 * The request for the selected lines: each line with its own category when it has one, and the
 * general category (when chosen) for the rest. A line recognised as something already on the card
 * travels with its match and no category: importing it creates nothing.
 */
export function buildStatementImportRequest(
  statement: ParsedStatement,
  options: {
    includeFees: boolean;
    categoryId: string;
    lineCategories?: LineCategories;
    matches?: LineMatches;
  },
): CreateStatementImportRequest {
  const selected = new Set(selectedLines(statement, options.includeFees));
  return {
    closingDate: statement.closingDate,
    dueDate: statement.dueDate,
    ...(options.categoryId === '' ? {} : { categoryId: options.categoryId }),
    lines: statement.lines.flatMap((line, index): StatementImportLine[] => {
      if (!selected.has(line)) return [];
      const base = toRequestLine(line);
      const matchId = options.matches?.get(index);
      if (matchId !== undefined) return [{ ...base, matchId }];
      const categoryId = options.lineCategories?.get(index);
      return [
        categoryId === undefined || !lineNeedsCategory(base) ? base : { ...base, categoryId },
      ];
    }),
  };
}

function toRequestLine(line: ParsedStatementLine): StatementImportLine {
  return {
    date: line.date,
    description: line.description,
    voucher: line.voucher,
    currency: line.currency,
    amount: line.kind === 'refund' ? line.amount.replace(/^-/, '') : line.amount,
    installmentNumber: line.installmentNumber,
    installmentCount: line.installmentCount,
    kind: line.kind === 'payment' ? 'purchase' : line.kind,
  };
}

/** The question "is any of this already on the card?", with the index of each line asked about. */
export function buildCheckRequest(statement: ParsedStatement): {
  indexes: number[];
  request: CheckStatementImportRequest;
} {
  const selected = new Set(selectedLines(statement, true));
  const indexes = statement.lines.flatMap((line, index) => (selected.has(line) ? [index] : []));
  return {
    indexes,
    request: { closingDate: statement.closingDate, lines: [...selected].map(toRequestLine) },
  };
}
