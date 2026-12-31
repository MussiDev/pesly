import { describe, expect, it } from 'vitest';
import { movementFilterShape, type RecurringPaymentResponse } from '@pesly/shared';
import { csv } from '../src/features/data-export/table';
import { scheduleFor } from '../src/features/recurring/components/payment-calendar';
import {
  filtersToListParams,
  parseFilters,
  serializeFilters,
} from '../src/features/movements/movement-filters-state';

describe('Fynix', () => {
  it('keeps literal search text through URL and request filters', () => {
    const filters = parseFilters(new URLSearchParams('q=+100%25+%26+caf%C3%A9+&type=income'));
    expect(filters).toEqual({ q: '100% & café', type: 'income' });
    expect(filtersToListParams(parseFilters(serializeFilters(filters)))).toEqual(filters);
  });
  it.each(['  ', 'x'.repeat(101)])('rejects malformed search terms', (q) => {
    expect(movementFilterShape.q.safeParse(q).success).toBe(false);
    expect(parseFilters(new URLSearchParams({ q }))).toEqual({});
  });
  it('escapes spreadsheet controls, quotes and commas without corrupting negative values', () => {
    expect(csv([['=2+2', '"A",B', '-275', '@sum', '+1']])).toBe(
      '\uFEFF"\'=2+2","\x22\x22A"",B","-275","\'@sum","\'+1"',
    );
  });
  it('clamps February and excludes paused and ended rules', () => {
    const payment: RecurringPaymentResponse = {
      id: 'a',
      name: 'a',
      amount: '55',
      accountId: 'a',
      categoryId: 'b',
      frequency: 'monthly',
      weekday: null,
      month: null,
      dayOfMonth: 31,
      startDate: '2024-01-31',
      endDate: null,
      mode: 'confirmation',
      reminderDays: 0,
      status: 'active',
      nextDueDate: null,
    };
    expect(
      scheduleFor(
        [payment, { ...payment, status: 'paused' }, { ...payment, endDate: '2024-02-01' }],
        '2024-02-01',
        '2024-02-29',
      ),
    ).toEqual([{ date: '2024-02-29', payment }]);
  });
});
