import {
  IMPORT_MAX_HOLDINGS,
  QUANTITY_SCALE,
  importHoldingSchema,
  parseScaledDecimal,
  RATE_MAX_SCALED,
  type ImportHolding,
  type InstrumentType,
} from '@pesly/shared';
import { lineText, type PdfLine } from '../../credit-cards/statement-import/pdf-lines';
import { BalanzParseError } from './balanz-types';

/**
 * The Balanz "Resumen de cuenta" PDF. Page 1 declares a whole-dollar total per asset type, the cash
 * balances and the exchange rates; page 2 lists the holdings of each type. Every line has to be
 * understood and every amount has to add up, or nothing is read.
 */

/** The asset types a section can be; any other title rejects the file. */
const SECTIONS = new Map<string, InstrumentType>([
  ['cedears', 'cedear'],
  ['acciones', 'stock'],
  ['bonos', 'bond'],
  ['titulos publicos', 'bond'],
  ['obligaciones negociables', 'bond'],
  ['corporativos', 'bond'],
  ['letras', 'bond'],
  ['fondos', 'mutual_fund'],
]);

const TITLE = 'posicion consolidada por concertacion';
const PAGE_CHROME = [
  /^balanz$/,
  /^f u l l i n v e s t m e n t h o u s e$/,
  new RegExp(`^${TITLE}$`),
  /^balanz capital \|/,
];
const ACCOUNT_LINE =
  /^(informacion de cuenta( \| tenencias)?|(cuenta|n° comitente|n° cuotapartista) .*)$/;
/** Blocks with no holdings, skipped up to the page footer: the chart, the disclaimer, the users. */
const SKIPPED_BLOCKS = [
  /^evolucion de cartera$/,
  /^la informacion detallada en este resumen/,
  /^informacion de titulares y autorizados$/,
];
const FOOTER = /^balanz capital \|/;

const STATEMENT_DATE = /fecha resumen (\d{2})\/(\d{2})\/(\d{4})/;
const TOTAL = /^total usd ([\d.]+(?:,\d{2})?)$/;
const SUMMARY_HEADER = 'instrumentos monedas';
const INSTRUMENT_TOTAL = /^(.+?) usd (-?[\d.]+(?:,\d{2})?)$/;
const CASH = /^(pesos \$|dolares usd|us dollar \(cable\) usd) (-?[\d.]+(?:,\d{2})?)$/;
const RATES =
  /^tipo de cambio para esa fecha: mep \$ ([\d.]+,\d{2})(?: \| us dollar \$ ([\d.]+,\d{2}))?$/;
const DETAIL_HEADING = 'distribucion por tipo de activos';
const DOLLAR_NOTE = '(la valuacion de los activos se realiza al valor del dolar mep)';
const COLUMNS = 'especie descripcion cantidad garantia precio valor actual';
const HOLDING =
  /^(\S+) (.+) ([\d.]+,\d{2}) ([\d.,]+) u\$s ([\d.]+,\d{2}) u\$s ([\d.]+(?:,\d{2})?)$/i;
const NO_COLLATERAL = /^0(?:[.,]0+)?$/;

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** `-1.234,56` to minor units, with string arithmetic only; null when it is not such a number. */
function toCents(text: string): bigint | null {
  const negative = text.startsWith('-');
  const plain = text.replace(/^-/, '').replaceAll('.', '').replace(',', '.');
  const value = parseScaledDecimal(plain, 100n);
  if (value === null) return null;
  return negative ? -value : value;
}

const abs = (value: bigint) => (value < 0n ? -value : value);
const divideRounded = (value: bigint, by: bigint) => {
  const quotient = (abs(value) * 2n + by) / (by * 2n);
  return value < 0n ? -quotient : quotient;
};

/** Half a whole dollar, in cents: how far a printed whole amount can be from the real one. */
const HALF_DOLLAR = 50n;

export interface BalanzStatement {
  holdings: ImportHolding[];
  /** The statement's MEP rate, ARS per USD scaled by 10,000, as integer text. */
  mepRate: string;
}

interface Row {
  holding: ImportHolding;
  value: bigint;
}

interface Summary {
  total: bigint | null;
  sections: Map<string, bigint>;
  cash: Map<string, bigint>;
  mep: bigint | null;
  cable: bigint | null;
}

/**
 * The quantity has 2 decimals, the price is printed rounded to cents (up to half a cent per unit)
 * and the value to whole dollars (up to half a dollar).
 */
function rowAddsUp(quantity: bigint, price: bigint, value: bigint): boolean {
  const difference = abs(quantity * price - value * QUANTITY_SCALE);
  return difference * 2n <= quantity + 2n * HALF_DOLLAR * QUANTITY_SCALE;
}

function parseRow(match: RegExpExecArray, type: InstrumentType, pricedOn: string, at: string): Row {
  const [, ticker = '', name = '', quantityText = '', collateral = '', priceText = ''] = match;
  if (!NO_COLLATERAL.test(collateral)) throw new BalanzParseError('collateral', at);
  const quantity = parseScaledDecimal(
    quantityText.replaceAll('.', '').replace(',', '.'),
    QUANTITY_SCALE,
  );
  const price = toCents(priceText);
  const value = toCents(match[6] ?? '');
  if (quantity === null || price === null || value === null) {
    throw new BalanzParseError('badLine', at);
  }
  if (!rowAddsUp(quantity, price, value)) throw new BalanzParseError('notReconciled');
  const parsed = importHoldingSchema.safeParse({
    ticker,
    instrumentName: name,
    instrumentType: type,
    valuationCurrency: 'USD',
    quantity: quantity.toString(),
    totalCost: null,
    unitPrice: price.toString(),
    pricedOn,
  });
  if (!parsed.success) throw new BalanzParseError('badLine', at);
  return { holding: parsed.data, value };
}

/**
 * Sections against their declared total (each row and the total are rounded to whole dollars), and
 * the grand total against the declared sections plus the cash converted to MEP dollars.
 */
function reconcile(summary: Summary, sections: ReadonlyMap<string, Row[]>): void {
  const { total, mep, cable } = summary;
  if (mep === null || mep <= 0n) throw new BalanzParseError('noRate');
  if (total === null) throw new BalanzParseError('incomplete');
  // A declared type without rows, or rows of an undeclared type, means something is missing.
  if (
    summary.sections.size !== sections.size ||
    [...summary.sections.keys()].some((name) => !sections.has(name))
  ) {
    throw new BalanzParseError('incomplete');
  }

  let expected = 0n;
  for (const [name, declared] of summary.sections) {
    const rows = sections.get(name) ?? [];
    const sum = rows.reduce((acc, row) => acc + row.value, 0n);
    if (abs(sum - declared) > HALF_DOLLAR * BigInt(rows.length + 1)) {
      throw new BalanzParseError('notReconciled');
    }
    expected += declared;
  }

  for (const [currency, amount] of summary.cash) {
    if (currency.startsWith('pesos')) expected += divideRounded(amount * 100n, mep);
    else if (currency.startsWith('dolares')) expected += amount;
    else if (amount !== 0n) {
      if (cable === null) throw new BalanzParseError('incomplete');
      expected += divideRounded(amount * cable, mep);
    }
  }
  // One rounding per section and one for the total, plus a cent per converted cash balance.
  const tolerance = HALF_DOLLAR * BigInt(summary.sections.size + 1) + BigInt(summary.cash.size);
  if (abs(expected - total) > tolerance) throw new BalanzParseError('notReconciled');
}

/**
 * Reads the statement's lines into holdings valued in MEP dollars, priced at the statement date and
 * without a cost. Cash balances are only used to check the total. Errors carry a line number at
 * most, never content of the file.
 */
export function parseBalanzStatement(lines: readonly PdfLine[]): BalanzStatement {
  if (lines.length === 0) throw new BalanzParseError('pdfNoText');
  const texts = lines.map((line) => normalize(lineText(line)));
  if (!texts.includes(TITLE) || !texts.some((text) => FOOTER.test(text))) {
    throw new BalanzParseError('notStatement');
  }
  if (!texts.includes(DOLLAR_NOTE)) throw new BalanzParseError('notDollars');

  const date = texts.map((text) => STATEMENT_DATE.exec(text)).find((match) => match !== null);
  if (!date) throw new BalanzParseError('incomplete');
  const pricedOn = `${date[3] ?? ''}-${date[2] ?? ''}-${date[1] ?? ''}`;

  const summary: Summary = {
    total: null,
    sections: new Map(),
    cash: new Map(),
    mep: null,
    cable: null,
  };
  const sections = new Map<string, Row[]>();
  let part: 'account' | 'summary' | 'detail' = 'account';
  let section: string | null = null;
  let skipping = false;
  // Words right of this belong to the cash table, which shares its lines with the asset types.
  let cashColumn = 0;

  const amountOf = (text: string, at: string): bigint => {
    const value = toCents(text);
    if (value === null) throw new BalanzParseError('badLine', at);
    return value;
  };
  const declare = (map: Map<string, bigint>, key: string, text: string, at: string) => {
    if (map.has(key)) throw new BalanzParseError('badLine', at);
    map.set(key, amountOf(text, at));
  };

  lines.forEach((line, index) => {
    const text = texts[index] ?? '';
    const at = String(index + 1);
    const bad = () => new BalanzParseError('badLine', at);

    if (skipping) {
      if (FOOTER.test(text)) skipping = false;
      // A holding or a section inside a skipped block would be silently lost.
      else if (text.includes('u$s') || SECTIONS.has(text) || text === COLUMNS) throw bad();
      return;
    }
    if (PAGE_CHROME.some((pattern) => pattern.test(text))) return;
    if (SKIPPED_BLOCKS.some((pattern) => pattern.test(text))) {
      skipping = true;
      return;
    }
    if (ACCOUNT_LINE.test(text)) return;
    if (text === DETAIL_HEADING) {
      part = 'detail';
      return;
    }

    if (part !== 'detail') {
      const total = TOTAL.exec(text);
      if (total) {
        if (summary.total !== null) throw bad();
        summary.total = amountOf(total[1] ?? '', at);
        return;
      }
      if (text === SUMMARY_HEADER) {
        part = 'summary';
        cashColumn = (line.find((word) => normalize(word.text) === 'monedas')?.x ?? 0) - 5;
        return;
      }
      const rates = RATES.exec(text);
      if (rates) {
        summary.mep = amountOf(rates[1] ?? '', at);
        summary.cable = rates[2] === undefined ? null : amountOf(rates[2], at);
        return;
      }
      // The rate line is there but its MEP cannot be read: no other rate is ever used.
      if (text.startsWith('tipo de cambio')) throw new BalanzParseError('noRate');
      if (part !== 'summary' || summary.mep !== null) throw bad();
      const left = normalize(lineText(line.filter((word) => word.x < cashColumn)));
      const right = normalize(lineText(line.filter((word) => word.x >= cashColumn)));
      if (left !== '') {
        const match = INSTRUMENT_TOTAL.exec(left);
        if (!match) throw bad();
        if (!SECTIONS.has(match[1] ?? '')) throw new BalanzParseError('unknownSection', at);
        declare(summary.sections, match[1] ?? '', match[2] ?? '', at);
      }
      if (right !== '') {
        const match = CASH.exec(right);
        if (!match) throw bad();
        declare(summary.cash, match[1] ?? '', match[2] ?? '', at);
      }
      return;
    }

    if (text === DOLLAR_NOTE) return;
    if (SECTIONS.has(text)) {
      section = text;
      if (!sections.has(text)) sections.set(text, []);
      return;
    }
    if (text === COLUMNS && section !== null) return;
    const match = HOLDING.exec(lineText(line).replace(/\s+/g, ' ').trim());
    // A line with no amounts in the list of holdings is most likely the title of another type.
    if (!match) {
      if (!text.includes('u$s')) throw new BalanzParseError('unknownSection', at);
      throw bad();
    }
    const type = section === null ? undefined : SECTIONS.get(section);
    if (section === null || type === undefined) throw bad();
    sections.get(section)?.push(parseRow(match, type, pricedOn, at));
  });

  const holdings = [...sections.values()].flat().map((row) => row.holding);
  if (holdings.length > IMPORT_MAX_HOLDINGS) throw new BalanzParseError('tooManyRows');
  reconcile(summary, sections);
  if (holdings.length === 0) throw new BalanzParseError('empty');
  // From cents to the scale of rates (10,000).
  const mepRate = (summary.mep ?? 0n) * 100n;
  if (mepRate > RATE_MAX_SCALED) throw new BalanzParseError('noRate');
  return { holdings, mepRate: mepRate.toString() };
}
