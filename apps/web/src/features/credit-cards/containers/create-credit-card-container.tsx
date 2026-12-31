'use client';

import {
  CARD_NAME_MAX_LENGTH,
  CARD_REMINDER_DAYS_DEFAULT,
  cardNameSchema,
  type AccountResponse,
  type CreateCreditCardRequest,
} from '@pesly/shared';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { nameErrorMessage } from '@/features/accounts/account-form-errors';
import { loadAll } from '@/features/movements/use-movement-form-data';
import { useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { useApiClient } from '@/lib/api-client-provider';
import { CreditCardForm, type CreditCardFormValues } from '../components/credit-card-form';
import { buildPlastic } from '../card-plastic';
import { parseReminderDays } from '../card-reminder-request';
import { buildDebitAccountsRequest, debitCandidates } from '../debit-accounts-request';
import { parseDay, type CardFormErrors } from '../credit-card-form-errors';

/** The API's largest page; the loader keeps asking until `total` is reached. */
const PAGE_SIZE = 100;

type FieldErrors = NonNullable<CardFormErrors['fields']>;

/** The request to send, or why there is none, field by field. */
function validate(
  values: CreditCardFormValues,
  locale: Locale,
):
  | { request: CreateCreditCardRequest; errors?: undefined }
  | { request?: undefined; errors: CardFormErrors } {
  const fields: FieldErrors = {};
  const name = cardNameSchema.safeParse(values.name);
  if (!name.success) fields.name = nameErrorMessage(values.name, CARD_NAME_MAX_LENGTH);
  const closingDay = parseDay(values.closingDay);
  if (closingDay === null) fields.closingDay = 'creditCards.errors.dayInvalid';
  const dueDay = parseDay(values.dueDay);
  if (dueDay === null) fields.dueDay = 'creditCards.errors.dayInvalid';
  // An empty field is the default: the form starts there and clearing it is not an error here.
  const reminderDays =
    values.reminderDays.trim() === ''
      ? CARD_REMINDER_DAYS_DEFAULT
      : parseReminderDays(values.reminderDays);
  if (reminderDays === null) fields.reminderDays = 'creditCards.errors.reminderDaysInvalid';
  const plastic = buildPlastic(values.plastic, locale);
  if (
    !name.success ||
    closingDay === null ||
    dueDay === null ||
    reminderDays === null ||
    plastic.errors !== undefined
  ) {
    return {
      errors: {
        ...(Object.keys(fields).length > 0 ? { fields } : {}),
        ...(plastic.errors === undefined ? {} : { plastic: plastic.errors }),
      },
    };
  }
  // An empty optional field is not sent: a new card has nothing to clear.
  const { lastFour, network, creditLimit } = plastic.body;
  return {
    request: {
      name: name.data,
      closingDay,
      dueDay,
      reminderDays,
      ...(lastFour === null ? {} : { lastFour }),
      ...(network === null ? {} : { network }),
      ...(creditLimit === null ? {} : { creditLimit }),
    },
  };
}

export function CreateCreditCardContainer() {
  const api = useApiClient();
  const router = useRouter();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<CardFormErrors>({});
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);

  useEffect(() => {
    let active = true;
    void loadAll((offset) =>
      api.listAccounts({ archived: false, limit: PAGE_SIZE, ...(offset > 0 ? { offset } : {}) }),
    ).then((result) => {
      // Without the accounts the card can be created all the same; the debit is set on its page.
      if (active && result.ok) setAccounts(result.data);
    });
    return () => {
      active = false;
    };
  }, [api]);

  const debitOptions = (currency: 'ARS' | 'USD') =>
    debitCandidates(accounts, currency, { arsAccountId: '', usdAccountId: '' }).map((account) => ({
      id: account.id,
      label: account.name,
    }));

  async function create(values: CreditCardFormValues) {
    const { request, errors: found } = validate(values, locale);
    if (request === undefined) {
      setErrors(found);
      return;
    }
    setPending(true);
    setErrors({});
    const result = await api.createCreditCard(request);
    if (result.ok) {
      if (values.debitArs !== '' || values.debitUsd !== '') {
        const debit = await api.setCardDebitAccounts(
          result.data.id,
          buildDebitAccountsRequest({ ars: values.debitArs, usd: values.debitUsd }),
        );
        // The card exists already: a second submit would only collide with its name.
        if (!debit.ok) {
          router.push(`/cards/${result.data.id}?debit=failed`);
          return;
        }
      }
      router.push('/cards');
      return;
    }
    setPending(false);
    if (result.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
    } else if (result.code === 'ACCOUNT_NAME_TAKEN') {
      setErrors({ fields: { name: 'creditCards.errors.nameTaken' } });
    } else {
      // Network and unexpected failures: the form stays mounted, so the typed values stay.
      setErrors({ form: result.messageKey });
    }
  }

  return (
    <CreditCardForm
      pending={pending}
      errors={errors}
      debitOptions={{ ARS: debitOptions('ARS'), USD: debitOptions('USD') }}
      onSubmit={(values) => {
        void create(values);
      }}
    />
  );
}
