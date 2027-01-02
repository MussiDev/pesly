'use client';

import {
  installmentNumberSchema,
  type AutomaticCategoryChange,
  type ExpenseOptionsResponse,
  type GroupResponse,
} from '@pesly/shared';
import { Users } from 'lucide-react';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { formatCalendarDate } from '@/features/credit-cards/format-dates';
import { groupCategoryLabel } from '@/features/groups/components/group-categories-list';
import {
  GroupsLoadStateView,
  type GroupsLoadState,
} from '@/features/groups/components/groups-load-state';
import { Link, useRouter } from '@/i18n/navigation';
import type { ApiFailure } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { formatDateTime, formatMoney } from '@/lib/format-amount';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { readLastSendGroup, writeLastSendGroup } from './last-group';
import { AUTOMATIC_CATEGORY, defaultSendSplit, pickStartingGroup } from './send-defaults';
import {
  buildSendBody,
  descriptionFromNote,
  type SendFieldErrors,
  type SendFormValues,
} from './send-request';
import { SendToGroupForm } from './send-to-group-form';
import { compareGroupCategories } from '@/features/categories/category-display';

const FALLBACK_TIME_ZONE = 'America/Argentina/Buenos_Aires';
const movementIdSchema = z.uuid();
const installmentSourceSchema = z.object({
  cardId: z.uuid(),
  purchaseId: z.uuid(),
  number: z.coerce.number().pipe(installmentNumberSchema),
});

/** One installment of a card purchase, which has no movement of its own. */
export type InstallmentSource = z.infer<typeof installmentSourceSchema>;

/** Leaves room for the installment in the longest description a group accepts. */
const TITLE_MAX_LENGTH = 150;

interface Loaded {
  amount: bigint;
  currency: 'ARS' | 'USD';
  /** What is sent, in one line under the title. */
  summary: string;
  /** What the person starts from; empty when there is nothing to start from. */
  description: string;
  paidWithCard: boolean;
  /** Where the person goes after sending; the group when absent. */
  backTo?: string;
  groups: GroupResponse[];
}

type Source = Omit<Loaded, 'groups'> | { failure: ApiFailure } | 'notFound' | 'alreadySent';

type Screen =
  | GroupsLoadState
  | { kind: 'notFound' }
  | { kind: 'alreadySent' }
  | { kind: 'ready'; data: Loaded };

type OptionsState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'failed'; error: ErrorMessageKey }
  | { kind: 'ready'; groupId: string; options: ExpenseOptionsResponse };

/**
 * The route's query is checked before any request: a movement (`id`), or an installment (`card`,
 * `purchase` and `number`). Anything else is not found.
 */
export function SendToGroupRouteContainer() {
  const query = useSearchParams();
  const installment = installmentSourceSchema.safeParse({
    cardId: query.get('card'),
    purchaseId: query.get('purchase'),
    number: query.get('number'),
  });
  if (installment.success) {
    const { purchaseId, number } = installment.data;
    return (
      <SendToGroupContainer
        key={`${purchaseId}:${String(number)}`}
        installment={installment.data}
      />
    );
  }
  const id = movementIdSchema.safeParse(query.get('id'));
  if (!id.success) return <NoticeCard messageKey="notFound" />;
  return <SendToGroupContainer key={id.data} movementId={id.data} />;
}

function NoticeCard({ messageKey }: { messageKey: 'offline' | 'notFound' | 'alreadySent' }) {
  const t = useTranslations('movements.sendToGroup');
  const tMovements = useTranslations('movements');
  return (
    <Card>
      <CardContent className="grid gap-4 pt-6">
        <p role="alert">{t(messageKey)}</p>
        <Link href="/movements" className={buttonVariants({ variant: 'ghost' })}>
          {tMovements('form.back')}
        </Link>
      </CardContent>
    </Card>
  );
}

type SendToGroupContainerProps = (
  | { movementId: string; installment?: undefined }
  | { installment: InstallmentSource; movementId?: undefined }
) & {
  /** The user's IANA time zone; the one of the profile when absent. */
  timeZone?: string;
};

/**
 * Sends a movement or one installment to a group: what is sent and the groups to load, the options
 * of the chosen group, one request to send. Online only.
 */
export function SendToGroupContainer({
  movementId,
  installment,
  timeZone: timeZoneProp,
}: SendToGroupContainerProps) {
  const api = useApiClient();
  const router = useRouter();
  const locale = useLocale();
  const language = locale === 'en' ? 'en' : 'es';
  const t = useTranslations('movements.sendToGroup');
  const tForm = useTranslations('groups.expenses.form');
  const online = useOnlineStatus();
  const userZone = useTimeZone();
  const timeZone = timeZoneProp ?? userZone ?? FALLBACK_TIME_ZONE;
  const [screen, setScreen] = useState<Screen>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [groupId, setGroupId] = useState<string>();
  const [optionsState, setOptionsState] = useState<OptionsState>({ kind: 'idle' });
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SendFieldErrors>({});
  const [issue, setIssue] = useState<ApiFailure>();
  const [notice, setNotice] = useState<{ groupId: string; change: AutomaticCategoryChange }>();

  const { cardId, purchaseId, number } = installment ?? {};

  const loadSource = useCallback(async (): Promise<Source> => {
    if (movementId !== undefined) {
      const movement = await api.getMovement(movementId);
      if (!movement.ok) return { failure: movement };
      if (movement.data.groupExpense !== null) return 'alreadySent';
      // The movement answer carries no currency: it is the account's.
      const account = await api.getAccount(movement.data.accountId);
      if (!account.ok) return { failure: account };
      const amount = BigInt(movement.data.amount);
      return {
        amount,
        currency: account.data.currency,
        summary: t('summary', {
          amount: formatMoney(amount, account.data.currency, language),
          date: formatDateTime(movement.data.occurredAt, timeZone, language),
        }),
        description: descriptionFromNote(movement.data.note),
        paidWithCard: account.data.type === 'credit_card',
      };
    }
    if (cardId === undefined) return 'notFound';
    const purchases = await api.listInstallmentPurchases(cardId);
    if (!purchases.ok) return { failure: purchases };
    const purchase = purchases.data.items.find((item) => item.id === purchaseId);
    const sent = purchase?.installments.find((item) => item.number === number);
    if (purchase === undefined || sent === undefined) return 'notFound';
    if (sent.groupPart) return 'alreadySent';
    const amount = BigInt(sent.amount);
    const title = Array.from(descriptionFromNote(purchase.note) || t('installmentUntitled'))
      .slice(0, TITLE_MAX_LENGTH)
      .join('');
    const named = { title, number: sent.number, count: purchase.installmentCount };
    return {
      amount,
      currency: purchase.currency,
      summary: t('installmentSummary', {
        ...named,
        amount: formatMoney(amount, purchase.currency, language),
        date: formatCalendarDate(purchase.purchasedOn, language),
      }),
      description: t('installmentDescription', named),
      paidWithCard: true,
      backTo: `/cards/${cardId}?statement=${sent.period}`,
    };
  }, [api, movementId, cardId, purchaseId, number, t, language, timeZone]);

  useEffect(() => {
    if (!online) return;
    let active = true;
    const isActive = () => active;
    const fail = (failure: ApiFailure) => {
      if (failure.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else if (failure.code === 'NOT_FOUND') setScreen({ kind: 'notFound' });
      else setScreen({ kind: 'failed', error: failure.messageKey });
    };
    void (async () => {
      const [source, groups] = await Promise.all([loadSource(), api.listGroups()]);
      if (!isActive()) return;
      if (typeof source === 'string') {
        setScreen({ kind: source });
        return;
      }
      if ('failure' in source) {
        fail(source.failure);
        return;
      }
      if (!groups.ok) {
        fail(groups);
        return;
      }
      setScreen({ kind: 'ready', data: { ...source, groups: groups.data } });
      setGroupId(
        (current) =>
          current ??
          pickStartingGroup(groups.data, readLastSendGroup(readSessionPointer()?.userId)),
      );
    })();
    return () => {
      active = false;
    };
  }, [api, router, loadSource, online, attempt]);

  useEffect(() => {
    if (!online || groupId === undefined) return;
    let active = true;
    const isActive = () => active;
    setOptionsState({ kind: 'loading' });
    void (async () => {
      const options = await api.getExpenseOptions(groupId);
      if (!isActive()) return;
      if (options.ok) setOptionsState({ kind: 'ready', groupId, options: options.data });
      else if (options.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else setOptionsState({ kind: 'failed', error: options.messageKey });
    })();
    return () => {
      active = false;
    };
  }, [api, router, groupId, online, optionsAttempt]);

  if (!online) return <NoticeCard messageKey="offline" />;
  if (screen.kind === 'notFound') return <NoticeCard messageKey="notFound" />;
  if (screen.kind === 'alreadySent') return <NoticeCard messageKey="alreadySent" />;
  if (screen.kind === 'loading' || screen.kind === 'failed') {
    return (
      <GroupsLoadStateView
        state={screen}
        onRetry={() => {
          setScreen({ kind: 'loading' });
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  if (notice) {
    return (
      <Card>
        <CardContent className="grid gap-4 pt-6">
          <p role="status">
            {notice.change === 'created' ? t('categoryCreated') : t('categoryRestored')}
          </p>
          <Link
            href={`/groups/${encodeURIComponent(notice.groupId)}/expenses`}
            className={buttonVariants()}
          >
            {t('viewExpenses')}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { data } = screen;
  if (data.groups.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title={t('noGroups')}
        action={
          <Link href="/groups" className={buttonVariants()}>
            {t('goToGroups')}
          </Link>
        }
      />
    );
  }

  if (optionsState.kind === 'failed') {
    return (
      <GroupsLoadStateView
        state={optionsState}
        onRetry={() => {
          setOptionsAttempt((current) => current + 1);
        }}
      />
    );
  }

  const loaded =
    optionsState.kind === 'ready' && optionsState.groupId === groupId ? optionsState.options : null;
  const members = loaded?.members.map((member) => ({
    id: member.id,
    name: member.displayName ?? tForm('unnamedMember'),
  }));

  async function submit(values: SendFormValues) {
    if (pending || groupId === undefined || loaded === null) return;
    const result = buildSendBody(values, {
      amount: data.amount,
      memberIds: loaded.members.map((member) => member.id),
      categories: loaded.categories,
      locale,
    });
    if (result.request === undefined) {
      setIssue(undefined);
      setFieldErrors(result.fields);
      return;
    }
    setFieldErrors({});
    setIssue(undefined);
    setPending(true);
    const sent =
      movementId === undefined
        ? await api.sendInstallmentToGroup(groupId, {
            purchaseId: installment.purchaseId,
            number: installment.number,
            ...result.request,
          })
        : await api.sendMovementToGroup(groupId, { movementId, ...result.request });
    setPending(false);
    if (sent.ok) {
      writeLastSendGroup(readSessionPointer()?.userId, groupId);
      if (sent.data.autoCategory === null) {
        router.push(data.backTo ?? `/groups/${encodeURIComponent(groupId)}/expenses`);
      } else setNotice({ groupId, change: sent.data.autoCategory });
    } else if (sent.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else if (sent.code === 'NOT_FOUND') setScreen({ kind: 'notFound' });
    else setIssue(sent);
  }

  return (
    <div className="grid gap-6">
      <PageHeader title={t('title')} description={data.summary} />
      <SendToGroupForm
        key={`${groupId ?? 'none'}:${loaded === null ? 'loading' : 'ready'}`}
        amount={data.amount}
        currency={data.currency}
        paidWithCard={data.paidWithCard}
        groups={data.groups.map((group) => ({ id: group.id, name: group.name }))}
        groupId={groupId}
        onChooseGroup={(id) => {
          setFieldErrors({});
          setIssue(undefined);
          setGroupId(id);
        }}
        options={
          loaded === null || members === undefined
            ? null
            : {
                members,
                categories: loaded.categories
                  .filter((category) => category.archivedAt === null)
                  .sort(compareGroupCategories)
                  .map((category) => ({
                    id: category.id,
                    label: groupCategoryLabel(category, language),
                    icon: category.icon,
                    color: category.color,
                  })),
              }
        }
        initialValues={{
          category: AUTOMATIC_CATEGORY,
          // Without a usable note the person gets an editable default, so 3 taps still suffice.
          description: data.description || t('defaultDescription'),
          split: defaultSendSplit({
            selfMemberId: loaded?.selfMemberId ?? '',
            members: loaded?.members ?? [],
          }),
        }}
        fieldErrors={fieldErrors}
        issue={issue}
        pending={pending}
        onSubmit={(values) => {
          void submit(values);
        }}
      />
    </div>
  );
}
