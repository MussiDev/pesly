'use client';

import type {
  CategoryLanguage,
  ListRecurringPaymentsResponse,
  UpcomingItem,
  UpcomingResponse,
} from '@pesly/shared';
import { Repeat } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { CreateLink } from '@/components/ui/create-link';
import { Panel } from '@/components/ui/panel';
import { EmptyState } from '@/components/ui/empty-state';
import { useRouter } from '@/i18n/navigation';
import type { ApiFailure } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import type { ConfirmFormErrors } from '../components/confirm-occurrence-form';
import type { RecurringLookups } from '../components/recurring-lookups';
import {
  RecurringLoadStateView,
  type RecurringLoadState,
} from '../components/recurring-load-state';
import { RecurringHero } from '../components/recurring-hero';
import { RecurringFacts } from '../components/recurring-facts';
import { PaymentCalendar } from '../components/payment-calendar';
import { RecurringPaymentList } from '../components/recurring-payment-list';
import { UpcomingList } from '../components/upcoming-list';
import { failurePath } from '../recurring-failure';
import { buildConfirmRequest, type ConfirmFormValues } from '../recurring-request';
import { loadReferenceData, lookupsOf } from '../reference-data';

type ScreenState =
  | RecurringLoadState
  | {
      kind: 'ready';
      upcoming: UpcomingResponse['items'];
      payments: ListRecurringPaymentsResponse['items'];
      lookups: RecurringLookups;
    };

/** The recurring payments screen: what is due, with confirm and skip, and all the payments. */
export function UpcomingContainer() {
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations('recurring');
  const locale = useLocale();
  const language: CategoryLanguage = locale === 'en' ? 'en' : 'es';
  const [state, setState] = useState<ScreenState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [confirmingId, setConfirmingId] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [confirmErrors, setConfirmErrors] = useState<ConfirmFormErrors>({});
  const [notice, setNotice] = useState<string | undefined>();

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.getUpcomingRecurring(),
      api.listRecurringPayments(),
      loadReferenceData(api),
    ]).then(([upcoming, payments, reference]) => {
      if (!active) return;
      if (upcoming.ok && payments.ok && reference.ok) {
        setState({
          kind: 'ready',
          upcoming: upcoming.data.items,
          payments: payments.data.items,
          lookups: lookupsOf(reference.data, language),
        });
        return;
      }
      const failure = [upcoming, payments, reference].find(
        (result): result is ApiFailure => !result.ok,
      );
      if (failure === undefined) return;
      if (failure.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else setState({ kind: 'failed', error: failure.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, router, language, attempt]);

  /** Re-reads the two lists after a change; what is shown stays if the read fails. */
  async function refresh() {
    const [upcoming, payments] = await Promise.all([
      api.getUpcomingRecurring(),
      api.listRecurringPayments(),
    ]);
    if (upcoming.ok && payments.ok) {
      setState((current) =>
        current.kind === 'ready'
          ? { ...current, upcoming: upcoming.data.items, payments: payments.data.items }
          : current,
      );
    }
  }

  /** `true` when the failure was handled here; the rest is shown where the action happened. */
  async function handleShared(failure: ApiFailure): Promise<boolean> {
    if (failure.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
      return true;
    }
    if (failure.code === 'RECURRING_OCCURRENCE_NOT_PENDING') {
      // Someone resolved it first (another tab or device): show why and bring the list up to date.
      setConfirmingId(undefined);
      setConfirmErrors({});
      setNotice(failurePath(failure));
      await refresh();
      return true;
    }
    return false;
  }

  async function confirm(item: UpcomingItem, values: ConfirmFormValues) {
    if (item.occurrenceId === null || pending) return;
    const { request, fields } = buildConfirmRequest(values, locale);
    if (request === undefined) {
      setConfirmErrors({ fields });
      return;
    }
    setPending(true);
    setConfirmErrors({});
    setNotice(undefined);
    const result = await api.confirmOccurrence(item.occurrenceId, request);
    setPending(false);
    if (result.ok) {
      setConfirmingId(undefined);
      await refresh();
    } else if (!(await handleShared(result))) {
      // The form stays mounted, so what the user typed is still there for a retry.
      setConfirmErrors({ form: failurePath(result) });
    }
  }

  async function skip(item: UpcomingItem) {
    if (item.occurrenceId === null || pending) return;
    setPending(true);
    setNotice(undefined);
    setConfirmingId(undefined);
    const result = await api.skipOccurrence(item.occurrenceId);
    setPending(false);
    if (result.ok) await refresh();
    else if (!(await handleShared(result))) setNotice(failurePath(result));
  }

  if (state.kind !== 'ready') {
    return (
      <RecurringLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  if (state.upcoming.length === 0 && state.payments.length === 0) {
    return (
      <EmptyState
        icon={<Repeat aria-hidden="true" />}
        title={t('list.emptyTitle')}
        description={t('list.empty')}
        action={<CreateLink href="/recurring/new">{t('list.newPayment')}</CreateLink>}
      />
    );
  }

  const { lookups } = state;
  return (
    <div className="grid gap-6">
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 desk:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <RecurringHero items={state.upcoming} lookups={lookups} />
        <RecurringFacts payments={state.payments} lookups={lookups} />
      </div>
      {state.payments.length === 0 ? null : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <PaymentCalendar payments={state.payments} lookups={lookups} />
          <Panel title={t('nav.all')}>
            <RecurringPaymentList
              payments={state.payments}
              lookups={lookups}
              pending={pending}
              onToggle={(payment) => {
                if (pending) return;
                setPending(true);
                setNotice(undefined);
                void (
                  payment.status === 'active'
                    ? api.pauseRecurringPayment(payment.id)
                    : api.resumeRecurringPayment(payment.id)
                ).then(async (result) => {
                  if (result.ok) await refresh();
                  else if (!(await handleShared(result))) setNotice(failurePath(result));
                  setPending(false);
                });
              }}
            />
          </Panel>
        </div>
      )}
      <UpcomingList
        items={state.upcoming}
        lookups={lookups}
        confirmingId={confirmingId}
        pending={pending}
        confirmErrors={confirmErrors}
        notice={notice}
        onConfirmOpen={(item) => {
          setNotice(undefined);
          setConfirmErrors({});
          setConfirmingId(item.occurrenceId ?? undefined);
        }}
        onConfirmCancel={() => {
          setConfirmingId(undefined);
          setConfirmErrors({});
        }}
        onConfirmSubmit={(item, values) => {
          void confirm(item, values);
        }}
        onSkip={(item) => {
          void skip(item);
        }}
      />
    </div>
  );
}
