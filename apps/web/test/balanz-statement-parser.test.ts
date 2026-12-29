import { describe, expect, it } from 'vitest';
import {
  BALANZ_PDF_MAX_BYTES,
  parseBalanzPdf,
} from '../src/features/investments/balanz-import/parse-balanz-pdf';
import { parseBalanzStatement } from '../src/features/investments/balanz-import/parse-balanz-statement';
import {
  COLUMN_HEADER,
  STATEMENT_PAGES,
  statementLines,
  statementPdf,
  statementRow,
  type StatementCell,
  type StatementPage,
} from './fixtures/balanz-statement';

type Row = readonly StatementCell[];

const textOf = (row: Row) => row.map(([text]) => text).join(' ');

/** The fixture with the first row containing `marker` replaced by `rows` (none removes it). */
function withRow(marker: string, ...rows: Row[]): StatementPage[] {
  const replaced: Row[] = [];
  const pages = STATEMENT_PAGES.map((page) =>
    page.flatMap((row) => {
      if (replaced.length > 0 || !textOf(row).includes(marker)) return [row];
      replaced.push(row);
      return rows;
    }),
  );
  if (replaced.length === 0) throw new Error(`no row with ${marker}`);
  return pages;
}

const fails = (pages: StatementPage[], reason: string) => {
  expect(() => parseBalanzStatement(statementLines(pages))).toThrow(
    expect.objectContaining({ reason }) as Error,
  );
};

const KO = (quantity = '12,00', price = '20,00', value = '240', collateral?: string) =>
  statementRow('KO', 'CEDEAR EMPRESA INVENTADA UNO', quantity, price, value, collateral);

describe('parseBalanzStatement', () => {
  it('reads every section, in USD, priced at the statement date and without a cost', () => {
    const { holdings, mepRate } = parseBalanzStatement(statementLines());
    expect(mepRate).toBe('10000000');

    expect(holdings.map((h) => [h.ticker, h.instrumentType, h.quantity, h.unitPrice])).toEqual([
      ['KO', 'cedear', '1200000000', '2000'],
      ['MELI', 'cedear', '700000000', '1000'],
      ['FICT1A', 'mutual_fund', '200000000000', '55'],
    ]);
    expect(holdings[0]).toMatchObject({
      instrumentName: 'CEDEAR EMPRESA INVENTADA UNO',
      valuationCurrency: 'USD',
      totalCost: null,
      pricedOn: '2026-03-15',
    });
  });

  it('accepts the rounding of the price and of the whole-dollar value, and nothing beyond it', () => {
    // 2.000 units at a price printed as 0,55 can be worth 1.090 to 1.110.
    const inside = withRow('FICT1A', statementRow('FICT1A', 'Fondo', '2.000,00', '0,55', '1.109'));
    const adjusted = inside.map((page) =>
      page.map((row) =>
        textOf(row).startsWith('Fondos USD')
          ? row.map(([text, x]): StatementCell => [text.replace('1.100', '1.109'), x])
          : textOf(row).startsWith('Total')
            ? row.map(([text, x]): StatementCell => [text.replace('1.755', '1.764'), x])
            : row,
      ),
    );
    expect(parseBalanzStatement(statementLines(adjusted)).holdings).toHaveLength(3);
    fails(
      withRow('FICT1A', statementRow('FICT1A', 'Fondo', '2.000,00', '0,55', '1.112')),
      'notReconciled',
    );
  });

  it('rejects a section whose rows do not add up to its total, such as a lost row', () => {
    fails(withRow('MELI'), 'notReconciled');
  });

  it('rejects a grand total that does not match the sections and the cash', () => {
    fails(
      withRow('Total USD', [
        ['Total', 23],
        ['USD 1.800', 457],
      ]),
      'notReconciled',
    );
  });

  it('rejects a declared type without its section', () => {
    fails(
      withRow(
        'Fondos USD',
        [
          ['Fondos', 23],
          ['USD 1.100', 231],
        ],
        [
          ['Acciones', 23],
          ['USD 5', 231],
        ],
      ),
      'incomplete',
    );
  });

  it('rejects a missing rate, total or date as incomplete', () => {
    fails(withRow('Total USD'), 'incomplete');
    const undated = STATEMENT_PAGES.map((page) =>
      page.filter((row) => !textOf(row).includes('Fecha resumen')),
    );
    fails(undated, 'incomplete');
  });

  it('blocks a statement without a readable MEP rate, never using another one', () => {
    fails(withRow('Tipo de cambio'), 'noRate');
    fails(withRow('Tipo de cambio', [['Tipo de cambio para esa fecha: MEP $ -', 23]]), 'noRate');
    fails(
      withRow('Tipo de cambio', [['Tipo de cambio para esa fecha: US Dollar $ 1.100,00', 23]]),
      'noRate',
    );
  });

  it('rejects sections and rows it does not understand, never skipping them', () => {
    fails(withRow('Fondos USD', [['Opciones USD 3', 23]]), 'unknownSection');
    fails(withRow('MELI', [['Cauciones', 23]]), 'unknownSection');
    fails(withRow('MELI', [['MELI algo u$s 1', 23]]), 'badLine');
    fails(withRow('Texto legal', statementRow('AAA', 'Oculta', '1,00', '1,00', '1')), 'badLine');
    fails(withRow('Texto legal', COLUMN_HEADER), 'badLine');
    fails(withRow('US Dollar (Cable)', [['Euros 3,00', 270]]), 'badLine');
  });

  it('rejects units held as collateral', () => {
    fails(withRow('KO', KO('12,00', '20,00', '240', '1.00')), 'collateral');
  });

  it('accepts a section that continues on a new page', () => {
    const split = withRow(
      'MELI',
      [['BALANZ CAPITAL | Calle Inventada 100 | CABA', 22]],
      [['BALANZ', 560]],
      [['Distribución por tipo de activos', 23]],
      [['Cedears', 23]],
      COLUMN_HEADER,
      statementRow('MELI', 'CEDEAR EMPRESA INVENTADA DOS', '7,00', '10,00', '70'),
    );
    expect(parseBalanzStatement(statementLines(split)).holdings).toHaveLength(3);
  });

  it('rejects a document that is not this statement or is not valued in MEP dollars', () => {
    fails([[[['Otro documento', 10]]]], 'notStatement');
    fails(withRow('dólar MEP', [['(Valuación en pesos)', 23]]), 'notDollars');
    fails([], 'pdfNoText');
  });
});

describe('parseBalanzPdf', () => {
  const pdfjs = () => import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfFile = (bytes: Uint8Array<ArrayBuffer>) => new File([bytes], 'resumen.pdf');

  it('reads a real text PDF of the statement', async () => {
    const { holdings } = await parseBalanzPdf(pdfFile(statementPdf()), await pdfjs());
    expect(holdings.map((h) => h.ticker)).toEqual(['KO', 'MELI', 'FICT1A']);
  });

  it('reports bytes that are not a PDF and files that are too large', async () => {
    const garbage = pdfFile(new TextEncoder().encode('not a pdf'));
    await expect(parseBalanzPdf(garbage, await pdfjs())).rejects.toMatchObject({
      reason: 'pdfUnreadable',
    });
    const large = pdfFile(new Uint8Array(BALANZ_PDF_MAX_BYTES + 1));
    await expect(parseBalanzPdf(large)).rejects.toMatchObject({ reason: 'pdfTooLarge' });
  });

  it('reports a password protected PDF', async () => {
    const error = Object.assign(new Error('x'), { name: 'PasswordException', code: 1 });
    const locked = {
      getDocument: () => ({ promise: Promise.reject(error) }),
    } as unknown as Parameters<typeof parseBalanzPdf>[1];
    await expect(parseBalanzPdf(pdfFile(statementPdf()), locked)).rejects.toMatchObject({
      reason: 'pdfProtected',
    });
  });
});
