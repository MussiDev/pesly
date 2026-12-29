import { describe, expect, it } from 'vitest';
import { violatedForeignKeyOnDelete } from '../../src/shared/db/pg-errors';

const pgError = (code: string): Error =>
  Object.assign(new Error('refused'), { code, constraint: 'a_fk' });

describe('violatedForeignKeyOnDelete', () => {
  it.each(['23503', '23001'])('returns the constraint of a %s error, even when wrapped', (code) => {
    expect(violatedForeignKeyOnDelete(pgError(code))).toBe('a_fk');
    expect(violatedForeignKeyOnDelete(new Error('wrapped', { cause: pgError(code) }))).toBe('a_fk');
  });

  it('returns undefined for any other error (sad path)', () => {
    expect(violatedForeignKeyOnDelete(pgError('23505'))).toBeUndefined();
    expect(violatedForeignKeyOnDelete(new Error('boom'))).toBeUndefined();
    expect(violatedForeignKeyOnDelete(undefined)).toBeUndefined();
  });
});
