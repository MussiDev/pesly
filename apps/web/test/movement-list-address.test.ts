import { describe, expect, it } from 'vitest';
import { listAddressFor } from '../src/features/movements/movement-period';

const ZONE = 'America/Argentina/Buenos_Aires';
const NOW = new Date('2026-12-25T15:00:00.000Z');

describe('listAddressFor', () => {
  it('is the plain list for a movement of the current month', () => {
    expect(listAddressFor('2026-12-03T12:00:00.000Z', ZONE, NOW)).toBe('/movements');
  });

  it('names the month of an older movement, up to its last day', () => {
    expect(listAddressFor('2026-02-10T12:00:00.000Z', ZONE, NOW)).toBe(
      '/movements?from=2026-02-01&to=2026-02-28',
    );
  });

  it("decides the month in the person's zone, not in UTC", () => {
    // 1 December in UTC is still 30 November in Buenos Aires.
    expect(listAddressFor('2026-12-01T01:00:00.000Z', ZONE, NOW)).toBe(
      '/movements?from=2026-11-01&to=2026-11-30',
    );
  });
});
