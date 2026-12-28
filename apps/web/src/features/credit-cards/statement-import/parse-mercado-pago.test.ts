import { describe, expect, it } from 'vitest';
import { isMacroVisaStatement } from './parse-macro-visa';
import { isSantanderVisaStatement } from './parse-santander-visa';
import { parsePdfStatementLines } from './parse-statement-pdf';
import { MERCADO_PAGO_ROWS, mercadoPagoLines } from './mercado-pago-fixture';
import { macroVisaLines } from './macro-visa-fixture';
import { isMercadoPagoStatement } from './parse-mercado-pago';
import { itemRows, SANTANDER_ROWS } from './santander-visa-fixture';

const context = { fileName: 'resumen.pdf', today: '2026-04-10' };

describe('Mercado Pago statement', () => {
  it('reads dates, totals, previous balance and every movement', () => {
    const statement = parsePdfStatementLines(mercadoPagoLines(), context);
    expect(statement).toMatchObject({
      closingDate: '2026-03-27',
      dueDate: '2026-04-02',
      cardEnding: null,
      yearAssumed: true,
      totals: { ARS: '1151250', USD: '500' },
      previousBalance: { ARS: '100000', USD: '0' },
    });
    expect(statement.lines.map((l) => [l.date, l.kind, l.currency, l.amount, l.voucher])).toEqual([
      ['2026-03-02', 'payment', 'ARS', '-100000', null],
      ['2026-03-05', 'purchase', 'ARS', '1000000', '100001'],
      ['2026-03-12', 'purchase', 'ARS', '200000', '100002'],
      ['2026-03-20', 'purchase', 'USD', '500', '100003'],
      ['2026-03-27', 'fee', 'ARS', '1250', null],
      ['2026-03-22', 'refund', 'ARS', '-50000', null],
    ]);
    expect(statement.lines[1]).toMatchObject({
      description: 'MERPAGO*TIENDAINVENTADA',
      installmentNumber: 2,
      installmentCount: 6,
    });
  });

  it('takes the year from the file name when it names the closing month', () => {
    const statement = parsePdfStatementLines(mercadoPagoLines(), {
      fileName: 'resumen-tarjeta-mercado-pago-2024-03.pdf',
      today: '2026-04-10',
    });
    expect(statement.closingDate).toBe('2024-03-27');
  });

  it('assumes the last past closing, and dates a December purchase in the year before', () => {
    const rows = MERCADO_PAGO_ROWS.map((row) =>
      row.map(([text, x, end]) => {
        const moved = text
          .replace('27 de marzo', '5 de enero')
          .replace('2 de abril', '12 de enero');
        return [moved.replace('05/mar', '28/dic'), x, end] as const;
      }),
    );
    const statement = parsePdfStatementLines(itemRows(rows), context);
    expect(statement.closingDate).toBe('2026-01-05');
    expect(statement.dueDate).toBe('2026-01-12');
    expect(statement.lines[1]?.date).toBe('2025-12-28');
  });

  it('refuses a section whose rows do not add up to its subtotal', () => {
    const rows = MERCADO_PAGO_ROWS.filter((row) => row[0]?.[0] !== '12/mar');
    expect(() => parsePdfStatementLines(itemRows(rows), context)).toThrow(
      expect.objectContaining({ code: 'invalidRow' }),
    );
  });

  it('refuses an amount on a row it does not understand instead of dropping it', () => {
    const rows = [...MERCADO_PAGO_ROWS];
    rows.splice(13, 0, [
      ['Cargo sin fecha', 82, 181],
      ['$ 1,00', 446, 473],
    ]);
    expect(() => parsePdfStatementLines(itemRows(rows), context)).toThrow(
      expect.objectContaining({ code: 'invalidRow' }),
    );
  });

  it('is not confused with the Santander and Macro layouts, in either direction', () => {
    expect(isMercadoPagoStatement(itemRows(SANTANDER_ROWS))).toBe(false);
    expect(isMercadoPagoStatement(macroVisaLines())).toBe(false);
    expect(isSantanderVisaStatement(mercadoPagoLines())).toBe(false);
    expect(isMacroVisaStatement(mercadoPagoLines())).toBe(false);
  });
});
