import { lineText, type PdfLine } from './pdf-lines';
import {
  StatementParseError,
  creditKind,
  type ParsedStatement,
  type ParsedStatementLine,
  type StatementCurrency,
} from './statement-types';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTH = '(Ene|Feb|Mar|Abr|May|Jun|Jul|Ago|Sep|Set|Oct|Nov|Dic)\\p{L}*';
/** `11 Mayo 26`; the day is loose so a misread one still marks the line as a movement. */
const ROW_DATE = new RegExp(
  `^\\W*(\\d{1,2}|\\S{1,3}(?=\\s))\\s*${MONTH}\\s+(\\S{2,3})(?=\\s|$)`,
  'iu',
);
const HEADER_DATE = `(\\S{1,3})\\s+${MONTH}\\s+(\\S{2,3})`;
const CLOSING = new RegExp(`ERRE\\s+${HEADER_DATE}`, 'iu');
const DUE = new RegExp(`VENCIMIENTO\\s+${HEADER_DATE}`, 'iu');
const TABLE_HEADER = /Fecha\W+Comprobante\W+Referencia/i;
const TABLE_END = /Cuotas\s+a\s+vencer|Para\s+consultas|Saldo\s+Actual|DEBITAREMOS/i;
/** `1.234,56`, `1234,56`, `1.000,00-`; OCR may read the decimal comma as a point. */
const AMOUNT_WORD = /^\$?(\d{1,3}(?:\.\d{3})+|\d+)[.,](\d{2})(-?)$/;
const INSTALLMENT_WORD = /^C[.,]?(\S{1,3})\/(\S{1,3})$/i;
const VOUCHER = /^\d{5,}$/;
const FEE = /IMPUESTO|\bIVA\b|IIBB|PERCEP|DB\.?\s*RG|COMISION|INTERES|SELLOS|SEGURO/i;

export function isMacroResumenStatement(lines: readonly PdfLine[]): boolean {
  const texts = lines.map(lineText);
  return (
    texts.some((text) => TABLE_HEADER.test(text)) &&
    texts.some((text) => /VENCIMIENTO/i.test(text) && /ERRE/i.test(text))
  );
}

interface Amount {
  minor: bigint;
  xEnd: number;
}

/** OCR sometimes puts a space after the decimal separator: `1.000, 00`. */
function joinDecimals(line: PdfLine): PdfLine {
  return line.reduce<PdfLine>((words, word) => {
    const last = words.at(-1);
    if (last && /\d[.,]$/.test(last.text) && /^\d{2}-?$/.test(word.text)) {
      words[words.length - 1] = { ...last, text: last.text + word.text, xEnd: word.xEnd };
    } else words.push(word);
    return words;
  }, []);
}

function amountOf(word: { text: string; xEnd: number }): Amount | null {
  const match = AMOUNT_WORD.exec(word.text);
  if (!match) return null;
  const [, whole = '', cents = '', minus] = match;
  const value = BigInt(`${whole.replaceAll('.', '')}${cents}`);
  return { minor: minus === '-' ? -value : value, xEnd: word.xEnd };
}

const amountsOf = (line: PdfLine) =>
  line.flatMap((word): Amount[] => {
    const amount = amountOf(word);
    return amount === null ? [] : [amount];
  });

/** `''` when the parts are not a real day: the person fills it in. */
function isoDate(day = '', month = '', year = ''): string {
  if (!/^\d{1,2}$/.test(day) || !/^\d{2}$/.test(year)) return '';
  const short = month.slice(0, 3).toLowerCase();
  const number = (short === 'set' ? 8 : MONTHS.indexOf(short)) + 1;
  const text = `20${year}-${String(number).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const check = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().startsWith(text) ? text : '';
}

function headerDate(texts: readonly string[], pattern: RegExp): string {
  const match = texts.map((text) => pattern.exec(text)).find((found) => found !== null);
  return match ? isoDate(match[1], match[2], match[3]) : '';
}

interface Row {
  line: ParsedStatementLine;
  /** Something of the line could not be read, so its text is shown to the person too. */
  doubtful: boolean;
}

interface Columns {
  balanceMiddle: number | undefined;
  rowsMiddle: number | undefined;
}

function parseRow(words: PdfLine, date: RegExpExecArray | null, columns: Columns): Row {
  // The date takes the words it spans; a row without a readable date keeps them all.
  let spanned = 0;
  for (let length = 0; date !== null && length < date[0].length; spanned += 1) {
    length += (words[spanned]?.text.length ?? date[0].length) + 1;
  }
  const rest = words.slice(spanned);
  let voucher: string | null = null;
  let number: number | null = null;
  let count: number | null = null;
  let doubtful = false;
  const amounts: Amount[] = [];
  const description: string[] = [];
  for (const word of rest) {
    const amount = amountOf(word);
    const installment = INSTALLMENT_WORD.exec(word.text);
    if (amount !== null) {
      if (amount.minor !== 0n) amounts.push(amount);
    } else if (installment !== null) {
      const [n, total] = [Number(installment[1]), Number(installment[2])];
      if (n >= 1 && n <= total) {
        if (total >= 2) [number, count] = [n, total];
      } else doubtful = true;
    } else if (voucher === null && description.length === 0 && VOUCHER.test(word.text)) {
      voucher = word.text;
    } else if (!/^(\*|\$|U\$S)$/i.test(word.text)) {
      description.push(word.text);
    }
  }
  const [amount] = amounts.length === 1 ? amounts : [];
  const text = description.join(' ');
  const negative = amount !== undefined && amount.minor < 0n;
  const kind = negative
    ? creditKind(text)
    : voucher === null && FEE.test(text)
      ? 'fee'
      : 'purchase';
  const installments = kind === 'purchase';
  // Payments line up with the previous balance; everything else with the card total.
  const middle =
    (kind === 'payment' ? columns.balanceMiddle : columns.rowsMiddle) ?? Number.POSITIVE_INFINITY;
  return {
    doubtful,
    line: {
      date: date ? isoDate(date[1], date[2], date[3]) : '',
      description: text,
      voucher,
      installmentNumber: installments ? number : null,
      installmentCount: installments ? count : null,
      currency: amount !== undefined && amount.xEnd > middle ? 'USD' : 'ARS',
      amount: amount?.minor.toString() ?? '',
      kind,
    },
  };
}

/**
 * Reads Banco Macro's "resumen de cuenta" layout, the one its image-only PDF draws. The words
 * usually come from text recognition, so nothing is assumed: what cannot be read stays empty, and
 * a line that is not understood is listed, for the person to complete on the review screen.
 */
export function parseMacroResumenLines(lines: readonly PdfLine[]): ParsedStatement {
  const joined = lines.map(joinDecimals);
  const texts = joined.map(lineText);
  const header = texts.findIndex((text) => TABLE_HEADER.test(text));
  if (header < 0) throw new StatementParseError('unrecognizedFormat');
  const rest = texts.slice(header + 1);
  const end = rest.findIndex((text) => TABLE_END.test(text));
  const table = joined.slice(header + 1, end < 0 ? undefined : header + 1 + end);

  // The layout draws two pairs of columns: the previous balance and the payments sit to the left
  // of the consumption rows. Each pair is told apart by its own row that prints both amounts.
  const middleOf = (marker: RegExp) => {
    const amounts = table
      .filter((line) => marker.test(lineText(line)))
      .map(amountsOf)
      .find((found) => found.length === 2);
    return amounts && ((amounts[0]?.xEnd ?? 0) + (amounts[1]?.xEnd ?? 0)) / 2;
  };
  const balanceMiddle = middleOf(/SALDO\s+ANTERIOR/i);
  const rowsMiddle = middleOf(/Total\s+Consumos/i);

  let cardEnding: string | null = null;
  const previousBalance: Record<StatementCurrency, string> = { ARS: '', USD: '' };
  const parsed: ParsedStatementLine[] = [];
  const unreadLines: string[] = [];
  for (const line of table) {
    const text = lineText(line);
    if (/SALDO\s+ANTERIOR/i.test(text)) {
      // Its amounts come in column order: pesos, then dollars.
      const [pesos, dollars] = amountsOf(line);
      previousBalance.ARS = pesos?.minor.toString() ?? '';
      previousBalance.USD = dollars?.minor.toString() ?? '';
    } else if (/Total\s+Consumos/i.test(text)) {
      cardEnding ??= /TARJETA\s+(\d{4})(?!\d)/i.exec(text)?.[1] ?? null;
    } else {
      const date = ROW_DATE.exec(text);
      if (date !== null || amountsOf(line).length > 0) {
        const row = parseRow(line, date, { balanceMiddle, rowsMiddle });
        parsed.push(row.line);
        if (row.doubtful) unreadLines.push(text);
      } else if (/[\p{L}\d]{2}/u.test(text)) unreadLines.push(text);
    }
  }
  if (parsed.length === 0) throw new StatementParseError('noLines');

  const totals: ParsedStatement['totals'] = { ARS: null, USD: null };
  const balance = joined.find((line) => /Saldo\s+Actual/i.test(lineText(line)));
  // The same line carries the interest rates, so only what follows the label counts.
  const label = balance?.findIndex((word) => /^Actual$/i.test(word.text)) ?? -1;
  const [pesos, dollars] = balance && label >= 0 ? amountsOf(balance.slice(label + 1)) : [];
  totals.ARS = pesos?.minor.toString() ?? null;
  totals.USD = dollars?.minor.toString() ?? null;

  return {
    closingDate: headerDate(texts, CLOSING),
    dueDate: headerDate(texts, DUE),
    cardEnding,
    totals,
    previousBalance,
    unreadLines,
    lines: parsed,
  };
}
