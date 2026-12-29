import { messageKeyOf, type ApiErrorKey } from '@/lib/api-client';
import { EDITED_ELSEWHERE } from '@/lib/local-store/queue';
import type { SyncFailure } from './sync-overlay';

/** The wordings that live in `movements.sync` rather than in the shared error messages. */
export type SyncMessageKey = 'deletedElsewhere' | 'editedElsewhere';

export const isSyncMessage = (key: string): key is SyncMessageKey =>
  key === 'deletedElsewhere' || key === 'editedElsewhere';

/**
 * What a failed change says: an edit answered "not found" was deleted on another device (the
 * wording D4 of the spec chose); any other code shows its existing error message, and an unknown
 * one the generic message. The code itself is never shown.
 */
export function failureMessageKey(failure: SyncFailure): ApiErrorKey | SyncMessageKey {
  // Set by the queue itself, not an API code: the person picks which version stays.
  if (failure.code === EDITED_ELSEWHERE) return 'editedElsewhere';
  if (failure.operation === 'update' && failure.code === 'NOT_FOUND') return 'deletedElsewhere';
  if (failure.code === 'NOT_FOUND') return 'unexpected';
  return messageKeyOf(failure.code);
}
