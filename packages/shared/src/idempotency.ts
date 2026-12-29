import { z } from 'zod';

/**
 * The optional header of a creation that moves money: a UUID the client picks, which becomes the id
 * of the record, so sending it again answers what was stored. It travels as a header because the
 * bodies are strict and a previous API release would refuse an unknown field.
 */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

/** Express lowercases header names; every other header is stripped. */
export const idempotencyHeadersSchema = z.object({
  'idempotency-key': z.uuid().optional(),
});
