import { describe, expect, it } from 'vitest';
import { macroResumenLines, RESUMEN_DETAIL_ROWS } from './macro-resumen-fixture';
import { macroVisaLines } from './macro-visa-fixture';
import { itemRows, SANTANDER_ROWS } from './santander-visa-fixture';
import { mercadoPagoLines } from './mercado-pago-fixture';
import { isMacroResumenStatement } from './parse-macro-resumen';
import { isMacroVisaStatement } from './parse-macro-visa';
import { parsePdfStatementLines } from './parse-statement-pdf';
import { reviewProblems } from './review-statement';

const read = (detail?: readonly string[]) => parsePdfStatementLines(macroResumenLines(detail));

describe('Macro "resumen" layout', () => {
  it('reads dates, balances and every movement, and reconciles with the balance', () => {
    const statement = read();
    expect(statement).toMatchObject({
      closingDate: '2026-03-20',
      dueDate: '2026-04-03',
      cardEnding: '1234',
      previousBalance: { ARS: '150000', USD: '0' },
      totals: { ARS: '251250', USD: '725' },
      unreadLines: [],
    });
    expect(statement.lines.map((l) => [l.date, l.kind, l.currency, l.amount, l.voucher])).toEqual([
      ['2026-03-02', 'payment', 'ARS', '-150000', null],
      ['2026-01-11', 'purchase', 'ARS', '250000', '004321'],
      ['2026-03-14', 'purchase', 'USD', '725', '004322'],
      ['2026-03-20', 'fee', 'ARS', '1250', null],
    ]);
    expect(statement.lines[1]).toMatchObject({
      description: 'TIENDA INVENTADA',
      installmentNumber: 3,
      installmentCount: 6,
    });
    expect(reviewProblems(statement).ok).toBe(true);
  });

  it('leaves what it cannot read empty instead of guessing it', () => {
    const detail = RESUMEN_DETAIL_ROWS.map((text) =>
      text
        .replace('11 Enero', '81 Enero')
        .replace('2500,00', '25OO,OO')
        .replace('C.03/06', 'C.88/06'),
    );
    const statement = read(detail);
    expect(statement.lines[1]).toMatchObject({ date: '', amount: '', installmentCount: null });
    expect(statement.unreadLines).toHaveLength(1);
    expect(reviewProblems(statement)).toMatchObject({ ok: false, incompleteLines: [1] });
  });

  it('reads a day that recognition glued to its month', () => {
    const detail = RESUMEN_DETAIL_ROWS.map((text) => text.replace('14 Marzo ', '14Marzo  '));
    expect(read(detail).lines[2]).toMatchObject({
      date: '2026-03-14',
      description: 'SERVICIO DEL EXTERIOR',
      voucher: '004322',
    });
  });

  it('keeps a line it does not understand for the person to see', () => {
    const statement = read([...RESUMEN_DETAIL_ROWS, 'texto que no se entiende']);
    expect(statement.unreadLines).toEqual(['texto que no se entiende']);
  });

  it('keeps an amount with no readable date as a row to complete', () => {
    const statement = read([...RESUMEN_DETAIL_ROWS, '   CARGO SIN FECHA           9,99']);
    expect(statement.lines.at(-1)).toMatchObject({ date: '', amount: '999' });
  });

  it('reports the difference when the rows do not add up to the balance', () => {
    const statement = read(RESUMEN_DETAIL_ROWS.filter((text) => !text.includes('SELLOS')));
    expect(reviewProblems(statement)).toMatchObject({
      ok: false,
      differences: [{ currency: 'ARS', difference: -1250n }],
    });
  });

  it('counts an unpaid previous balance when reconciling', () => {
    const statement = read(RESUMEN_DETAIL_ROWS.filter((text) => !text.includes('SU PAGO')));
    expect(reviewProblems(statement).differences).toEqual([
      { currency: 'ARS', difference: 150000n },
    ]);
  });

  it('is not confused with the other layouts, in either direction', () => {
    expect(isMacroResumenStatement(macroVisaLines())).toBe(false);
    expect(isMacroResumenStatement(itemRows(SANTANDER_ROWS))).toBe(false);
    expect(isMacroResumenStatement(mercadoPagoLines())).toBe(false);
    expect(isMacroVisaStatement(macroResumenLines())).toBe(false);
  });
});
