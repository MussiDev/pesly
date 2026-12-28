import type { ParsedStatement, ParsedStatementLine, StatementCurrency } from './statement-types';

export interface BalanceDifference {
  currency: StatementCurrency;
  /** Previous balance plus every line, minus the statement balance, in minor units. */
  difference: bigint;
}

export interface ReviewProblems {
  ok: boolean;
  /** `closingDate`, `dueDate`, `previousBalance` or `total`: still to be filled in. */
  missing: ('closingDate' | 'dueDate' | 'previousBalance' | 'total')[];
  incompleteLines: number[];
  differences: BalanceDifference[];
}

export function isCompleteLine(line: ParsedStatementLine): boolean {
  const { installmentNumber: number, installmentCount: count } = line;
  return (
    line.date !== '' &&
    line.description.trim() !== '' &&
    line.amount !== '' &&
    line.amount !== '0' &&
    (count === null
      ? number === null
      : number !== null && number >= 1 && number <= count && count >= 2)
  );
}

/**
 * Whether a statement read from an image can be imported: everything is filled in and what was
 * owed, plus every line (payments and fees included), is the balance of the statement. A row that
 * was not read, or read wrong, shows up as a difference.
 */
export function reviewProblems(statement: ParsedStatement): ReviewProblems {
  const missing: ReviewProblems['missing'] = [];
  if (statement.closingDate === '') missing.push('closingDate');
  if (statement.dueDate === '') missing.push('dueDate');
  const differences: BalanceDifference[] = [];
  for (const currency of ['ARS', 'USD'] as const) {
    const lines = statement.lines.filter((line) => line.currency === currency);
    const previous = statement.previousBalance?.[currency] ?? '';
    const total = statement.totals[currency];
    // A card with nothing in dollars may not print them at all.
    const unused = currency === 'USD' && lines.length === 0 && total === null;
    if (unused && (previous === '' || previous === '0')) continue;
    if (previous === '' && !missing.includes('previousBalance')) missing.push('previousBalance');
    if (total === null && !missing.includes('total')) missing.push('total');
    if (previous === '' || total === null) continue;
    const sum = lines.reduce((acc, line) => acc + BigInt(line.amount || '0'), BigInt(previous));
    if (sum !== BigInt(total)) differences.push({ currency, difference: sum - BigInt(total) });
  }
  const incompleteLines = statement.lines.flatMap((line, index) =>
    isCompleteLine(line) ? [] : [index],
  );
  return {
    ok: missing.length === 0 && differences.length === 0 && incompleteLines.length === 0,
    missing,
    incompleteLines,
    differences,
  };
}
