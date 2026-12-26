import { formatMoney } from '@pesly/shared';
import { useCallback, useSyncExternalStore } from 'react';

export const HIDDEN_AMOUNTS_KEY = 'pesly-hide-amounts';

/** What a hidden amount reads as. Always the same length: the size of the figure is hidden too. */
export const HIDDEN_AMOUNT = '••••••';

const listeners = new Set<() => void>();
/** Used when the browser blocks storage: the choice then lasts for this visit only. */
let fallback = false;

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDDEN_AMOUNTS_KEY) === '1';
  } catch {
    return fallback;
  }
}

function subscribe(listener: () => void): () => void {
  // Another tab changed the choice: `key` is null when its storage was cleared.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === HIDDEN_AMOUNTS_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function setAmountsHidden(hidden: boolean): void {
  fallback = hidden;
  try {
    if (hidden) window.localStorage.setItem(HIDDEN_AMOUNTS_KEY, '1');
    else window.localStorage.removeItem(HIDDEN_AMOUNTS_KEY);
  } catch {
    // Blocked storage: `fallback` keeps the choice for this visit.
  }
  for (const listener of listeners) listener();
}

/** Whether the person chose to hide the amounts on this device. */
export function useAmountsHidden(): boolean {
  return useSyncExternalStore(subscribe, readHidden, () => false);
}

/** Any currency code is accepted: a movement of an account not loaded has none. */
export type MoneyFormatter = (value: bigint, currency: string, locale: string) => string;

/**
 * `formatMoney` for the screens that show money: it answers dots while the amounts are hidden. Forms
 * and confirmations keep the plain `formatMoney`, because nobody can check a hidden amount.
 */
export function useMoneyFormatter(): MoneyFormatter {
  const hidden = useAmountsHidden();
  return useCallback<MoneyFormatter>(
    (value, currency, locale) => (hidden ? HIDDEN_AMOUNT : formatMoney(value, currency, locale)),
    [hidden],
  );
}
