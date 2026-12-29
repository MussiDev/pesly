/** Why a Balanz file cannot be read; the reason picks the translated message. */
export const BALANZ_PARSE_REASONS = [
  'notExcel',
  'tooLarge',
  'wrongSheet',
  'missingColumns',
  'badRow',
  'tooManyRows',
  'empty',
  'unreadable',
  'pdfUnreadable',
  'pdfProtected',
  'pdfTooLarge',
  'pdfNoText',
  'notStatement',
  'notDollars',
  'noRate',
  'unknownSection',
  'badLine',
  'collateral',
  'incomplete',
  'notReconciled',
] as const;

export type BalanzParseReason = (typeof BALANZ_PARSE_REASONS)[number];

/**
 * `detail` is only column names or a row number, never a cell value: the file holds the user's
 * financial data and an error can end up in a log.
 */
export class BalanzParseError extends Error {
  constructor(
    readonly reason: BalanzParseReason,
    readonly detail?: string,
  ) {
    super(reason);
    this.name = 'BalanzParseError';
  }
}

export const BALANZ_SHEET = 'Mis Instrumentos';
