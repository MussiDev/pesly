'use client';

import type { SettlementResponse } from '@pesly/shared';
import { Landmark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { PaymentAccountPicker } from './payment-account-picker';
import type { OwnAccounts } from './use-own-accounts';

interface PaymentAccountContainerProps {
  settlement: SettlementResponse;
  /** "Bruno paid you $ 10": tells the buttons of two payments apart. */
  subject: string;
  accounts: OwnAccounts;
  /** The payment asks for its account, until it is chosen or put off. */
  asking: boolean;
  /** Says the question here; a list of payments says it once, above them. */
  explain?: boolean;
  onSaved: (settlement: SettlementResponse) => void;
  onDismiss: () => void;
}

/** Where a received payment entered: what was chosen, or the question, and the way to change it. */
export function PaymentAccountContainer({
  settlement,
  subject,
  accounts,
  asking,
  explain = false,
  onSaved,
  onDismiss,
}: PaymentAccountContainerProps) {
  const t = useTranslations('groups.receivedPayment');
  const api = useApiClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorMessageKey>();
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const current = settlement.receiverAccountId ?? null;

  // The form takes the focus with it when it closes: it goes back to the button that opened it.
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  function save(accountId: string | null) {
    setPending(true);
    setError(undefined);
    void api
      .setSettlementAccount(settlement.groupId, settlement.id, { accountId })
      .then((result) => {
        setPending(false);
        if (result.ok) {
          setOpen(false);
          onSaved(result.data);
        } else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
        else setError(result.messageKey);
      });
  }

  function openPicker() {
    accounts.load();
    setError(undefined);
    setOpen(true);
  }

  const items = accounts.state.kind === 'ready' ? accounts.state.items : undefined;
  if (open) {
    return (
      <PaymentAccountPicker
        options={items?.filter(
          (account) =>
            account.currency === settlement.currency &&
            account.type !== 'credit_card' &&
            !account.archived,
        )}
        optionsFailed={accounts.state.kind === 'failed'}
        currency={settlement.currency}
        current={current}
        pending={pending}
        error={error}
        onRetryOptions={accounts.load}
        onSave={save}
        onRemove={() => {
          save(null);
        }}
        onCancel={() => {
          setOpen(false);
        }}
      />
    );
  }

  const name = items?.find((account) => account.id === current)?.name;
  return (
    <div className="grid grid-cols-1 gap-2">
      {current !== null ? (
        <p className="flex items-start gap-1.5 text-small text-muted-foreground">
          <Landmark aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            {name === undefined ? t('enteredUnnamed') : t('entered', { account: name })}
          </span>
        </p>
      ) : asking && explain ? (
        <p className="text-small">{t('question')}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          ref={opener}
          size="sm"
          variant={asking ? 'default' : 'outline'}
          aria-label={`${t(current === null ? 'choose' : 'change')}: ${subject}`}
          onClick={openPicker}
        >
          {t(current === null ? 'choose' : 'change')}
        </Button>
        {asking ? (
          <Button
            size="sm"
            variant="outline"
            aria-label={`${t('notNow')}: ${subject}`}
            onClick={onDismiss}
          >
            {t('notNow')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
