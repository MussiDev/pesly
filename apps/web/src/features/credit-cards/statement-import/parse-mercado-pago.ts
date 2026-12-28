import { lineText, type PdfLine } from './pdf-lines';
import {
  StatementParseError,
  type ParsedStatement,
  type ParsedStatementLine,
  type StatementContext,
  type StatementCurrency,
  type StatementLineKind,
} from './statement-types';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** `27/nov` in the movement tables. */
const ROW_DATE = /^(\d{1,2})\/(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)$/i;
/** `$ 12.000,00`, `US$ 0,00`, `-$ 100,00`, `$ -100,00`. */
const MONEY = /(-\s?)?(US\$|\$)\s?(-\s?)?(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(-?)/g;
const INSTALLMENT = /\s(\d{1,3}) de (\d{1,3})$/;
const OPERATION = /\s(\d{4,})$/;

type Section = 'previous' | 'purchases' | 'fees' | 'advances' | 'adjustments';

/** The section titles, each alone on its line (the summary repeats some next to an amount). */
const SECTIONS: readonly (readonly [RegExp, Section])[] = [
  [/^Composici[óo]n del saldo del per[íi]odo anterior$/i, 'previous'],
  [/^Consumos$/i, 'purchases'],
  [/^(Impuestos e intereses|Financiaciones)$/i, 'fees'],
  [/^Pagos anticipados$/i, 'advances'],
  [/^Ajustes y devoluciones$/i, 'adjustments'],
];

export function isMercadoPagoStatement(lines: readonly PdfLine[]): boolean {
  const texts = lines.map(lineText);
  return (
    texts.some((text) => /MercadoLibre\s+S\.?R\.?L/i.test(text)) &&
    texts.some((text) => /^DETALLE DE MOVIMIENTOS$/i.test(text)) &&
    texts.some((text) => /Cierre actual/i.test(text))
  );
}

interface Money {
  minor: bigint;
  currency: StatementCurrency;
}

function moneyOf(text: string): Money[] {
  return [...text.matchAll(MONEY)].map((match) => {
    const [, before, sign, between, whole = '', cents = '', after] = match;
    const value = BigInt(`${whole.replaceAll('.', '')}${cents}`);
    const negative = before !== undefined || between !== undefined || after === '-';
    return { minor: negative ? -value : value, currency: sign === '$' ? 'ARS' : 'USD' };
  });
}

const pad = (value: number) => String(value).padStart(2, '0');

function isoDate(year: number, month: number, day: number): string {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new StatementParseError('invalidRow');
  }
  return `${String(year)}-${pad(month)}-${pad(day)}`;
}

function monthNumber(name: string): number {
  const short = name.slice(0, 3).toLowerCase();
  return (short === 'set' ? 8 : MONTHS.indexOf(short)) + 1;
}

/**
 * The statement prints no year. The file name Mercado Pago gives it (`...-2026-11.pdf`) names it;
 * without that, it is the latest closing that is not in the future.
 */
function closingYear(month: number, day: number, context: StatementContext): number {
  const named = /(20\d{2})-(\d{2})(?!\d)/.exec(context.fileName);
  if (named !== null && Number(named[2]) === month) return Number(named[1]);
  const year = Number(context.today.slice(0, 4));
  return `${pad(month)}-${pad(day)}` > context.today.slice(5) ? year - 1 : year;
}

function sectionRow(
  text: string,
  section: Section,
  closingDate: string,
  dateWord: RegExpExecArray,
): ParsedStatementLine {
  const [, day = '', monthName = ''] = dateWord;
  const month = monthNumber(monthName);
  const rest = text.slice(dateWord[0].length).trim();
  const amounts = moneyOf(rest).filter((money) => money.minor !== 0n);
  const [amount, ...others] = amounts;
  if (amount === undefined || others.length > 0) throw new StatementParseError('invalidRow');

  let description = rest.replace(MONEY, '').replace(/\s+/g, ' ').trim();
  const operation = OPERATION.exec(description);
  if (operation !== null) description = description.slice(0, operation.index);
  const installment = INSTALLMENT.exec(description);
  if (installment !== null) description = description.slice(0, installment.index);
  if (description === '') throw new StatementParseError('invalidRow');
  const number = Number(installment?.[1] ?? 0);
  const count = Number(installment?.[2] ?? 0);
  if (installment !== null && (number < 1 || number > count)) {
    throw new StatementParseError('invalidRow');
  }

  // The month alone repeats every year: an installment keeps the date of its purchase, so the
  // year is the one that puts it closest to as many months back as installments were paid.
  const closingMonth = Number(closingDate.slice(5, 7));
  const sameYear = (closingMonth - month + 12) % 12;
  const paid = Math.max(0, number - 1);
  const monthsBack = sameYear + 12 * Math.max(0, Math.round((paid - sameYear) / 12));
  const year = Math.floor(
    (Number(closingDate.slice(0, 4)) * 12 + closingMonth - 1 - monthsBack) / 12,
  );

  const kind: StatementLineKind =
    section === 'previous' || section === 'advances'
      ? 'payment'
      : amount.minor < 0n
        ? 'refund'
        : section === 'fees'
          ? 'fee'
          : 'purchase';
  const installments = installment !== null && count >= 2 && kind === 'purchase';
  return {
    date: isoDate(year, month, Number(day)),
    description,
    voucher: operation?.[1] ?? null,
    installmentNumber: installments ? number : null,
    installmentCount: installments ? count : null,
    currency: amount.currency,
    amount: amount.minor.toString(),
    kind,
  };
}

/**
 * Reads a Mercado Pago card statement (text layer). Every section must add up to its own
 * `Subtotal`, and an amount on a line that is not understood is an error, so no row can be lost
 * without saying so. The card number is not printed, so there is no card ending.
 */
export function parseMercadoPagoLines(
  lines: readonly PdfLine[],
  context: StatementContext,
): ParsedStatement {
  const texts = lines.map(lineText);
  const current = texts
    .map((text) =>
      /Cierre actual\s+(\d{1,2}) de (\p{L}+)\s+Vencimiento actual\s+(\d{1,2}) de (\p{L}+)/iu.exec(
        text,
      ),
    )
    .find((match) => match !== null);
  const start = texts.findIndex((text) => /^DETALLE DE MOVIMIENTOS$/i.test(text));
  if (!current || start < 0) throw new StatementParseError('unrecognized');
  const [, closingDay = '', closingName = '', dueDay = '', dueName = ''] = current;
  const month = monthNumber(closingName);
  const dueMonth = monthNumber(dueName);
  if (month === 0 || dueMonth === 0) throw new StatementParseError('unrecognized');
  const year = closingYear(month, Number(closingDay), context);
  const closingDate = isoDate(year, month, Number(closingDay));
  const dueDate = isoDate(dueMonth < month ? year + 1 : year, dueMonth, Number(dueDay));

  let section: Section | undefined;
  let sums: Record<StatementCurrency, bigint> = { ARS: 0n, USD: 0n };
  let totals: ParsedStatement['totals'] | undefined;
  const previous: Record<StatementCurrency, bigint> = { ARS: 0n, USD: 0n };
  const parsed: ParsedStatementLine[] = [];

  for (const text of texts.slice(start + 1)) {
    const title = SECTIONS.find(([pattern]) => pattern.test(text));
    if (title !== undefined) {
      section = title[1];
      sums = { ARS: 0n, USD: 0n };
      continue;
    }
    if (/^Total a pagar\s+(US)?\$/i.test(text)) {
      totals = { ARS: null, USD: null };
      for (const money of moneyOf(text)) totals[money.currency] = money.minor.toString();
      break;
    }
    if (/^Subtotal\b/i.test(text)) {
      for (const money of moneyOf(text)) {
        if (money.minor !== sums[money.currency]) throw new StatementParseError('invalidRow');
      }
      continue;
    }
    const [first = ''] = text.split(' ');
    const dateWord = ROW_DATE.exec(first);
    if (dateWord === null) {
      if (moneyOf(text).length > 0) throw new StatementParseError('invalidRow');
      continue;
    }
    if (section === undefined) throw new StatementParseError('invalidRow');
    if (/Total a pagar del per[íi]odo anterior/i.test(text)) {
      for (const money of moneyOf(text)) {
        previous[money.currency] += money.minor;
        sums[money.currency] += money.minor;
      }
      continue;
    }
    const row = sectionRow(text, section, closingDate, dateWord);
    sums[row.currency] += BigInt(row.amount);
    parsed.push(row);
  }

  if (totals === undefined) throw new StatementParseError('unrecognized');
  if (!parsed.some((row) => row.kind !== 'payment')) throw new StatementParseError('noLines');
  return {
    closingDate,
    dueDate,
    cardEnding: null,
    totals,
    previousBalance: { ARS: previous.ARS.toString(), USD: previous.USD.toString() },
    yearAssumed: true,
    lines: parsed,
  };
}
