import { describe, expect, it } from 'vitest';
import {
  DATA_EXPORT_DEFAULT_MONTHS,
  dataExportFileName,
  dataExportQuerySchema,
  dataExportResponseSchema,
  dataExportStart,
} from '../src';

describe('dataExportQuerySchema', () => {
  it('defaults to 3 months', () => {
    expect(dataExportQuerySchema.parse({})).toEqual({ months: DATA_EXPORT_DEFAULT_MONTHS });
  });

  it.each(['1', '3', '6', '12'])('accepts %s months as a number', (months) => {
    expect(dataExportQuerySchema.parse({ months })).toEqual({ months: Number(months) });
  });

  it.each(['0', '2', '24', '-3', 'abc', ''])('rejects %j months (AC-09)', (months) => {
    expect(dataExportQuerySchema.safeParse({ months }).success).toBe(false);
  });

  it('rejects unknown query fields', () => {
    expect(dataExportQuerySchema.safeParse({ months: '3', all: 'true' }).success).toBe(false);
  });
});

describe('dataExportStart', () => {
  it('starts the given whole months before the current month (AC-02)', () => {
    expect(dataExportStart('2026-12-19', 3)).toBe('2026-09-01');
  });

  it('crosses the year', () => {
    expect(dataExportStart('2027-02-28', 3)).toBe('2026-11-01');
    expect(dataExportStart('2027-01-01', 12)).toBe('2026-01-01');
  });
});

describe('dataExportFileName', () => {
  it('carries the date (AC-05)', () => {
    expect(dataExportFileName('2026-12-19')).toBe('pesly-export-2026-12-19.json');
  });
});

describe('dataExportResponseSchema', () => {
  const base = {
    format: 'pesly-export',
    version: 1,
    generatedAt: '2026-12-19T15:00:00.000Z',
    timeZone: 'America/Argentina/Buenos_Aires',
    from: '2026-09-01',
    to: '2026-12-19',
    months: 3,
    units: {
      amounts: 'minor units (cents) as integer strings',
      rates: 'ARS per USD scaled by 10,000 as integer strings',
    },
    profile: {
      displayName: null,
      language: 'es',
      timeZone: 'America/Argentina/Buenos_Aires',
      displayCurrency: 'ARS',
      defaultRateType: 'mep',
    },
    accounts: [],
    categories: [],
    movements: [],
    creditCards: [],
    statements: [],
    installmentPurchases: [],
    groupExpenses: [],
    recurringPayments: [],
    budgets: [],
  };

  it('accepts an empty export', () => {
    expect(dataExportResponseSchema.safeParse(base).success).toBe(true);
  });

  it('rejects an amount that is not an integer string (AC-04)', () => {
    const movement = {
      id: '00000000-0000-4000-8000-000000000001',
      type: 'expense',
      occurredAt: '2026-12-05T15:00:00.000Z',
      accountId: '00000000-0000-4000-8000-000000000002',
      currency: 'ARS',
      categoryId: null,
      amount: '1234.56',
      destinationAccountId: null,
      destinationAmount: null,
      rate: null,
      rateType: null,
      note: null,
      tags: [],
      groupExpensePayment: false,
    };
    expect(dataExportResponseSchema.safeParse({ ...base, movements: [movement] }).success).toBe(
      false,
    );
    expect(
      dataExportResponseSchema.safeParse({
        ...base,
        movements: [{ ...movement, amount: '123456' }],
      }).success,
    ).toBe(true);
  });

  it('rejects another format', () => {
    expect(dataExportResponseSchema.safeParse({ ...base, format: 'csv' }).success).toBe(false);
  });
});
