import { readSessionPointer } from '@/lib/local-store/session-pointer';

interface ExchangeDraft {
  from: 'ARS' | 'USD';
  amount: string;
  destinationAmount: string;
}
let draft: { userId: string; expires: number; values: ExchangeDraft } | undefined;

// Local navigation only. Keep monetary amounts out of history, logs and storage.
export function setExchangeDraft(values: ExchangeDraft) {
  const userId = readSessionPointer()?.userId;
  draft = userId ? { userId, expires: Date.now() + 30_000, values } : undefined;
}
export function readExchangeDraft() {
  if (draft && draft.expires > Date.now() && readSessionPointer()?.userId === draft.userId)
    return draft.values;
  return undefined;
}
export function clearExchangeDraft() {
  draft = undefined;
}
