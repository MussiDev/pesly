import { expect } from 'vitest';

/**
 * The SQLSTATE of a delete refused by an ON DELETE RESTRICT key: 23001 from PostgreSQL 18 on,
 * 23503 before it, which a developer's older local server may still be.
 */
export const RESTRICT_VIOLATION: unknown = expect.stringMatching(/^23(001|503)$/);
