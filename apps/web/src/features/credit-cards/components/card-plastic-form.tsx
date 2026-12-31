'use client';

import type { CreditCardResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import { plasticValuesOf, type CardPlasticErrors, type CardPlasticValues } from '../card-plastic';
import { CardPlasticFields } from './card-plastic-fields';

/** What is written on the card, editable from its page; an emptied field is cleared. */
export function CardPlasticForm({
  card,
  pending,
  errors,
  saved,
  onSave,
}: {
  card: CreditCardResponse;
  pending: boolean;
  errors: CardPlasticErrors;
  saved: boolean;
  onSave: (values: CardPlasticValues) => void;
}) {
  const t = useTranslations('creditCards.plastic');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const [initial] = useState(() => plasticValuesOf(card, locale));
  const [values, setValues] = useState(initial);
  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4 px-4 pt-2 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(values);
      }}
    >
      <h2 className="text-heading">{t('title')}</h2>
      <CardPlasticFields
        initial={initial}
        errors={errors}
        onChange={(change) => {
          setValues((current) => ({ ...current, ...change }));
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {t('save')}
        </Button>
        {saved ? (
          <span role="status" className="text-small text-muted-foreground">
            {t('saved')}
          </span>
        ) : null}
      </div>
    </form>
  );
}
