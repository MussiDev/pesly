import { DEFAULT_NOTIFICATION_PREFERENCES } from '@pesly/shared';
import { describe, expect, it } from 'vitest';
import { heldUntil, isPushWanted } from '../../src/push/domain/push-schedule';

const BA = 'America/Argentina/Buenos_Aires';
/** `hh:mm` of 2026-10-12 in Buenos Aires (UTC-3). */
const at = (time: string) => new Date(`2026-10-12T${time}:00-03:00`);

describe('isPushWanted', () => {
  it.each([
    ['recurring', ['reminder', 'recorded', 'not_recorded']],
    ['cards', ['card_statement_due']],
    ['groups', ['group_expense', 'group_settlement']],
  ] as const)('follows the %s choice', (key, kinds) => {
    for (const kind of kinds) {
      expect(isPushWanted(kind, DEFAULT_NOTIFICATION_PREFERENCES)).toBe(true);
      expect(isPushWanted(kind, { ...DEFAULT_NOTIFICATION_PREFERENCES, [key]: false })).toBe(false);
    }
  });

  it('never wants a budget alert', () => {
    expect(isPushWanted('budget_alert', DEFAULT_NOTIFICATION_PREFERENCES)).toBe(false);
  });
});

describe('heldUntil', () => {
  const day = { from: 9 * 60, to: 21 * 60 };
  const night = { from: 20 * 60, to: 2 * 60 };

  it('never holds without active hours', () => {
    expect(heldUntil(at('03:00'), BA, null)).toBeNull();
  });

  it('sends from the first minute of the window up to its end', () => {
    expect(heldUntil(at('09:00'), BA, day)).toBeNull();
    expect(heldUntil(at('20:59'), BA, day)).toBeNull();
  });

  it('holds until the next start, the same day or the next one', () => {
    expect(heldUntil(at('08:59'), BA, day)).toEqual(at('09:00'));
    expect(heldUntil(at('21:00'), BA, day)?.toISOString()).toBe('2026-10-13T12:00:00.000Z');
  });

  it('drops the seconds, so the push goes out when the window opens', () => {
    expect(heldUntil(new Date('2026-10-12T11:30:45.500Z'), BA, day)).toEqual(at('09:00'));
  });

  it('understands a window past midnight', () => {
    expect(heldUntil(at('23:30'), BA, night)).toBeNull();
    expect(heldUntil(at('01:59'), BA, night)).toBeNull();
    expect(heldUntil(at('02:00'), BA, night)).toEqual(at('20:00'));
  });
});
