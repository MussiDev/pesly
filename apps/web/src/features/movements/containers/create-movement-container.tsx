'use client';

import {
  formatMoney,
  type CategoryLanguage,
  type CreatableMovementType,
  type MovementResponse,
} from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { readExchangeDraft, clearExchangeDraft } from '../exchange-draft';
import { AccountsLoadStateView } from '@/features/accounts/components/accounts-load-state';
import { categoryLabel, compareCategories } from '@/features/categories/category-display';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { isOffline } from '@/lib/connectivity';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import {
  readQueuedChange,
  writeQueuedDelete,
  writeQueuedMovement,
} from '@/lib/local-store/device-copy';
import { queuedToMovement, type QueuedRequest } from '@/lib/local-store/queue';
import { readSessionPointer } from '@/lib/local-store/session-pointer';
import { notifyMovementQueued } from '@/lib/sync/sync-events';
import { useRequestIds } from '@/lib/use-request-ids';
import { MovementForm, type MovementFormValues } from '../components/movement-form';
import { NoAccountState } from '../components/no-account-state';
import { MovementSaved } from '../components/movement-saved';
import { formatRate } from '../format-rate';
import { impliedRatePreview, type ImpliedRatePreviewInput } from '../implied-rate-preview';
import { rankByUse, readCategoryUse, recordCategoryUse } from '../category-use';
import { readLastAccount, startingAccount, writeLastAccount } from '../last-account';
import { movementFailureErrors, type MovementFormErrors } from '../movement-form-errors';
import { buildMovementRequest } from '../movement-request';
import { listAddressFor } from '../movement-period';
import { useMovementFormData, type MovementFormData } from '../use-movement-form-data';
import { TagInputContainer } from './tag-input-container';

/** What the saved view shows: the movement itself and, when it has one worth showing, its rate. */
interface SavedMovement {
  movement: MovementResponse;
  details: string[];
  rate: string | undefined;
  implied: boolean;
  /** Kept on this device, to be sent when there is a connection: no rate was stored yet. */
  pending?: boolean;
}

export interface CreateMovementContainerProps {
  /** The type the form opens on, already validated by `parseInitialType`. */
  initialType?: CreatableMovementType;
}

export function CreateMovementContainer({ initialType }: CreateMovementContainerProps) {
  const api = useApiClient();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('movements.saved');
  const language: CategoryLanguage = locale === 'en' ? 'en' : 'es';
  const { state, retry } = useMovementFormData();
  const requestIds = useRequestIds();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<MovementFormErrors>({});
  const [saved, setSaved] = useState<SavedMovement | undefined>();
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);
  const [undoError, setUndoError] = useState<ErrorMessageKey | undefined>();
  // Bumped on every save: remounts the form so the next movement starts from a clean one.
  const [draft] = useState(() => (initialType === 'exchange' ? readExchangeDraft() : undefined));
  useEffect(() => {
    clearExchangeDraft();
  }, []);
  const [formKey, setFormKey] = useState(0);

  function announce(next: SavedMovement) {
    setUndone(false);
    setUndoError(undefined);
    setSaved(next);
  }

  /** The amount, then where it went and which account it moved. */
  function savedDetails(movement: MovementResponse, data: MovementFormData): string[] {
    const account = data.accounts.find((item) => item.id === movement.accountId);
    const destination = data.accounts.find((item) => item.id === movement.destinationAccountId);
    const category = data.categories.find((item) => item.id === movement.categoryId);
    return [
      ...(account === undefined
        ? []
        : [formatMoney(BigInt(movement.amount), account.currency, language)]),
      ...(category === undefined ? [] : [categoryLabel(category, language)]),
      ...(account === undefined
        ? []
        : [destination === undefined ? account.name : `${account.name} → ${destination.name}`]),
    ];
  }

  /** Takes the saved movement back: on the server when it got there, else in the device's queue. */
  async function undo(movement: MovementResponse) {
    if (undoing) return;
    setUndoing(true);
    setUndoError(undefined);
    const userId = readSessionPointer()?.userId;
    const queued = await readQueuedChange(userId, movement.id);
    const result =
      queued !== undefined || isOffline() ? undefined : await api.deleteMovement(movement.id);
    // Already gone (404) is what the person asked for.
    let done = result?.ok === true || (result?.ok === false && result.code === 'NOT_FOUND');
    if (result === undefined || (!result.ok && result.code === 'NETWORK')) {
      done = await writeQueuedDelete(userId, movement);
      if (done) notifyMovementQueued();
    }
    setUndoing(false);
    if (done) {
      setSaved(undefined);
      setUndone(true);
    } else if (result?.ok === false && result.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
    } else {
      setUndoError(
        result === undefined || result.ok || result.code === 'NETWORK'
          ? 'offlineSaveFailed'
          : result.messageKey,
      );
    }
  }

  /**
   * Keeps the movement on this device until it can be sent. `false` when it could not be stored (no
   * user known, no IndexedDB, no room): the person is told, and nothing is lost from the form.
   */
  async function keepOnDevice(request: QueuedRequest, data: MovementFormData): Promise<boolean> {
    const stored = await writeQueuedMovement(readSessionPointer()?.userId, request);
    if (!stored) return false;
    const movement = queuedToMovement({
      id: request.id,
      request,
      createdAt: new Date().toISOString(),
    });
    announce({
      movement,
      details: savedDetails(movement, data),
      rate: undefined,
      implied: false,
      pending: true,
    });
    setFormKey((current) => current + 1);
    setPending(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Online with a failed request, the queue is sent right away; offline the shell ignores it.
    notifyMovementQueued();
    return true;
  }

  async function create(values: MovementFormValues, data: MovementFormData) {
    if (pending) return;
    // The copy on screen came from the device, or there is no connection: what the person sees is
    // what gets frozen, and the save goes to the queue.
    const offline = data.offline || isOffline();
    const { request, fields } = buildMovementRequest(values, {
      accounts: data.accounts,
      categories: data.categories,
      timeZone: data.timeZone,
      locale,
      now: new Date(),
      defaultRate: data.defaultRate,
      offline,
    });
    if (request === undefined) {
      setErrors({ fields });
      return;
    }
    // The id is chosen before anything is sent or stored and follows what the person typed, so
    // repeating this save can never make a second movement. Not the built request: it changes when
    // the connection drops, since offline freezes the rate on screen.
    const typed = values.rateEdited ? values : { ...values, rate: '' };
    const withId = { ...request, id: requestIds.idFor(typed) };
    // The next movement starts on this account: most people pay from the same one again.
    writeLastAccount(readSessionPointer()?.userId, request.accountId);
    // The categories used most come first next time (Hick's law: fewer to scan).
    if ('categoryId' in request)
      recordCategoryUse(readSessionPointer()?.userId, request.categoryId);
    setPending(true);
    setErrors({});
    if (offline) {
      if (await keepOnDevice(withId, data)) requestIds.forget(typed);
      else {
        setPending(false);
        setErrors({ form: 'offlineSaveFailed' });
      }
      return;
    }
    const result = await api.createMovement(withId);
    if (result.ok) {
      requestIds.forget(typed);
      const { rate, rateSource } = result.data;
      const implied = rateSource === 'implied';
      // On a peso movement the stored rate only feeds the dollar reports: it would read as noise.
      const inUsd =
        data.accounts.find((item) => item.id === result.data.accountId)?.currency === 'USD';
      announce({
        movement: result.data,
        details: savedDetails(result.data, data),
        rate:
          rate === null || !(implied || inUsd)
            ? undefined
            : formatRate(BigInt(rate), locale, implied ? 4 : 2),
        implied,
      });
      setFormKey((current) => current + 1);
      setPending(false);
      // The notice sits above the form, which may have been scrolled well past it.
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // No answer at all: the movement is kept on the device and sent when the connection is back.
    if (result.code === 'NETWORK' && (await keepOnDevice(withId, data))) {
      // Queued under this id: the same content typed again is another movement.
      requestIds.forget(typed);
      return;
    }
    setPending(false);
    if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    // Every other failure keeps the form mounted, so what the user typed stays for a retry.
    else setErrors(movementFailureErrors(result));
  }

  if (state.kind !== 'ready') {
    return <AccountsLoadStateView state={state} onRetry={retry} />;
  }

  const { data } = state;
  const openAccounts = data.accounts.filter((item) => !item.archived);
  if (openAccounts.length === 0) return <NoAccountState type={initialType ?? 'expense'} />;
  return (
    <div className="grid gap-4">
      {saved === undefined ? null : (
        <MovementSaved
          details={saved.details}
          rate={saved.rate}
          implied={saved.implied}
          pending={saved.pending === true}
          editHref={`/movements/edit?id=${saved.movement.id}`}
          listHref={listAddressFor(saved.movement.occurredAt, data.timeZone, new Date())}
          undoing={undoing}
          undoError={undoError}
          onUndo={() => {
            void undo(saved.movement);
          }}
        />
      )}
      {undone ? (
        <p role="status" className="text-small text-muted-foreground">
          {t('undone')}
        </p>
      ) : null}
      <MovementForm
        key={formKey}
        {...(draft && formKey === 0
          ? {
              initialValues: {
                type: 'exchange',
                amount: draft.amount,
                destinationAmount: draft.destinationAmount,
                accountId:
                  openAccounts.find((a) => a.currency === draft.from && a.type !== 'credit_card')
                    ?.id ?? '',
                destinationAccountId:
                  openAccounts.find((a) => a.currency !== draft.from && a.type !== 'credit_card')
                    ?.id ?? '',
                occurredAt: data.defaultOccurredAt,
                rate: data.defaultRate,
                categoryId: '',
                note: '',
              },
            }
          : {})}
        initialType={initialType}
        accounts={openAccounts}
        defaultAccountId={startingAccount(
          openAccounts,
          readLastAccount(readSessionPointer()?.userId),
        )}
        categories={rankByUse(
          data.categories.filter((item) => !item.archived).sort(compareCategories),
          readCategoryUse(readSessionPointer()?.userId),
        ).map((item) => ({
          id: item.id,
          kind: item.kind,
          label: categoryLabel(item, language),
          parentId: item.parentId,
          icon: item.icon,
          color: item.color,
        }))}
        defaultOccurredAt={data.defaultOccurredAt}
        defaultRate={data.defaultRate}
        rateType={data.defaultRate === '' ? undefined : data.rateType}
        rateAgeHours={data.rateAgeHours}
        pending={pending}
        errors={errors}
        previewRate={(input: ImpliedRatePreviewInput) =>
          impliedRatePreview(input, data.accounts, locale)
        }
        renderTagField={({ value, onChange, error }) => (
          <TagInputContainer
            value={value}
            onChange={onChange}
            error={error}
            localTags={data.offline ? data.tags : undefined}
          />
        )}
        onSubmit={(values) => {
          void create(values, data);
        }}
      />
    </div>
  );
}
