import { describe, expect, it } from 'vitest';
import { idempotencyHeadersSchema } from '../src';

describe('idempotencyHeadersSchema', () => {
  it('accepts a UUID or no key, stripping every other header', () => {
    const key = '5a1d2c34-1e5f-4a67-8b90-0c1d2e3f4a5b';
    expect(idempotencyHeadersSchema.parse({ 'idempotency-key': key, host: 'x' })).toEqual({
      'idempotency-key': key,
    });
    expect(idempotencyHeadersSchema.parse({ host: 'x' })).toEqual({});
  });

  it('refuses a value that is not a UUID, such as a repeated header (invalid input)', () => {
    for (const value of ['', 'abc', 'a, b']) {
      expect(idempotencyHeadersSchema.safeParse({ 'idempotency-key': value }).success).toBe(false);
    }
  });
});
