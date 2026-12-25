import { z } from 'zod';
import { REFERENCE_STORE } from './database';
import type { LocalStore } from './stores';

/** The screens whose last answers are kept to be read without a connection. */
export type ScreenCopyKey = 'screen:dashboard' | 'screen:accounts' | 'screen:cards';

export interface ScreenCopy<T> {
  data: T;
  /** When the server gave these answers (ISO), so a screen can say how old its figures are. */
  savedAt: string;
}

export async function saveScreenCopy(
  store: LocalStore,
  key: ScreenCopyKey,
  data: unknown,
  now: Date = new Date(),
): Promise<void> {
  await store.put(REFERENCE_STORE, key, { data, savedAt: now.toISOString() });
}

/** The saved answers, or `null` when there are none or they no longer fit the contract. */
export async function loadScreenCopy<T>(
  store: LocalStore,
  key: ScreenCopyKey,
  schema: z.ZodType<T>,
): Promise<ScreenCopy<T> | null> {
  const parsed = z
    .object({ data: schema, savedAt: z.iso.datetime() })
    .safeParse(await store.get(REFERENCE_STORE, key));
  return parsed.success ? parsed.data : null;
}
