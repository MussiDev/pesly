'use client';

import {
  listCreditCardsResponseSchema,
  nextStatementDue,
  type CreditCardResponse,
  type NextStatementDue,
} from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { SavedCopyNotice } from '@/components/saved-copy-notice';
import { Select } from '@/components/ui/select';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { readScreenCopy, writeScreenCopy } from '@/lib/local-store/device-copy';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { CardLimit } from '../components/card-limit';
import { cardDebtsOf, CreditCardList } from '../components/credit-card-list';
import {
  CreditCardsLoadStateView,
  type CreditCardsLoadState,
} from '../components/credit-cards-load-state';

import { CardActivityContainer } from './card-activity-container';

type ListState =
  | CreditCardsLoadState
  | {
      kind: 'ready';
      cards: CreditCardResponse[];
      /** When the cards were read, if they come from the device because there is no connection. */
      savedAt?: string;
    };

export interface CreditCardsContainerProps {
  /**
   * The balance of each account by id, when the page already loaded the accounts. That part of the
   * page also says when its figures are a saved copy, so it is not said twice.
   */
  balances?: ReadonlyMap<string, string>;
  /** The installments of each card account, read with the balances. */
  pendingInstallments?: ReadonlyMap<string, string>;
}

/** Loads the signed-in user's cards (AC-01, AC-11). */
export function CreditCardsContainer({ balances, pendingInstallments }: CreditCardsContainerProps) {
  const online = useOnlineStatus();
  const api = useApiClient();
  const router = useRouter();
  const [state, setState] = useState<ListState>({ kind: 'loading' });
  const [request, setRequest] = useState(0);
  const t = useTranslations('creditCards.list');
  const [chosenId, setChosenId] = useState<string>();
  const [nextDue, setNextDue] = useState<ReadonlyMap<string, NextStatementDue>>(new Map());

  useEffect(() => {
    let active = true;
    // A function, not the variable: TypeScript would narrow `active` to `true` across the awaits.
    const isActive = () => active;
    void (async () => {
      const userId = readSessionPointer()?.userId;
      const result = await api.listCreditCards();
      if (!isActive()) return;
      if (result.ok) {
        setState({ kind: 'ready', cards: result.data.items });
        void writeScreenCopy(userId, 'screen:cards', result.data);
        return;
      }
      if (result.code === 'UNAUTHENTICATED') {
        router.replace('/sign-in');
        return;
      }
      const copy =
        result.code === 'NETWORK'
          ? await readScreenCopy(userId, 'screen:cards', listCreditCardsResponseSchema)
          : null;
      if (!isActive()) return;
      setState(
        copy === null
          ? { kind: 'failed', error: result.messageKey }
          : { kind: 'ready', cards: copy.data.items, savedAt: copy.savedAt },
      );
    })();
    return () => {
      active = false;
    };
  }, [api, router, request, online]);

  // Only where the figures show; offline the request fails and the rows keep the debt alone.
  const [figures, setFigures] = useState<{
    balances: Map<string, string>;
    installments: Map<string, string>;
  }>();
  useEffect(() => {
    if (balances !== undefined || !online || state.kind !== 'ready' || state.cards.length === 0)
      return;
    let active = true;
    void api.listAccounts({ limit: 100 }).then((result) => {
      if (active && result.ok)
        setFigures({
          balances: new Map(result.data.items.map((a) => [a.id, a.balance])),
          installments: new Map(Object.entries(result.data.pendingInstallments ?? {})),
        });
    });
    return () => {
      active = false;
    };
  }, [api, online, balances, state]);
  const showsFigures = balances !== undefined || figures !== undefined;
  const cards = state.kind === 'ready' && state.savedAt === undefined ? state.cards : undefined;
  useEffect(() => {
    if (!showsFigures || cards === undefined) return;
    let active = true;
    void Promise.all(cards.map((card) => api.listStatements(card.id))).then((results) => {
      if (!active) return;
      setNextDue(
        new Map(
          results.flatMap((result, index) => {
            const id = cards[index]?.id;
            const next = result.ok ? nextStatementDue(result.data.items) : null;
            return id === undefined || next === null ? [] : [[id, next] as const];
          }),
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [api, showsFigures, cards]);

  if (state.kind !== 'ready') {
    return (
      <CreditCardsLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setRequest((current) => current + 1);
        }}
      />
    );
  }
  const list = (
    <CreditCardList
      cards={state.cards}
      balances={balances ?? figures?.balances}
      pendingInstallments={pendingInstallments ?? figures?.installments}
      nextDue={nextDue}
    />
  );
  // Inside another page the list is one part of it; on its own page there is room for the activity.
  if (balances !== undefined) return list;
  if (state.savedAt !== undefined) {
    return (
      <div className="grid gap-4">
        <SavedCopyNotice savedAt={state.savedAt} />
        {list}
      </div>
    );
  }
  const shown = state.cards.find((card) => card.id === chosenId) ?? state.cards[0];
  if (shown === undefined) return list;
  const debt = cardDebtsOf(shown, figures?.balances, figures?.installments).find(
    (item) => item.currency === 'ARS',
  )?.debt;
  return (
    <div className="grid gap-4">
      {list}
      {state.cards.length > 1 ? (
        <label className="flex flex-wrap items-center gap-3 text-small">
          {t('activityOf')}
          <span className="min-w-0">
            <Select
              value={shown.id}
              onChange={(event) => {
                setChosenId(event.target.value);
              }}
            >
              {state.cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </Select>
          </span>
        </label>
      ) : null}
      <div className="grid items-start gap-4 desk:grid-cols-2">
        {debt === undefined ? null : <CardLimit creditLimit={shown.creditLimit} debt={debt} />}
        <CardActivityContainer key={shown.id} card={shown} />
      </div>
    </div>
  );
}
