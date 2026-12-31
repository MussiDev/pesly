'use client';

import { CARD_NETWORKS } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { MovementField } from '@/features/movements/components/movement-field';
import type { CardPlasticErrors, CardPlasticValues } from '../card-plastic';

/** Network, last four digits and limit: the same three optional fields to create and to edit. */
export function CardPlasticFields({
  initial,
  errors,
  onChange,
}: {
  initial: CardPlasticValues;
  errors: CardPlasticErrors;
  onChange: (change: Partial<CardPlasticValues>) => void;
}) {
  const t = useTranslations('creditCards.plastic');
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <MovementField label={t('network')} error={undefined}>
        {(control) => (
          <Select
            defaultValue={initial.network}
            onChange={(event) => {
              onChange({ network: event.target.value });
            }}
            {...control}
          >
            <option value="">{t('noNetwork')}</option>
            {CARD_NETWORKS.map((network) => (
              <option key={network} value={network}>
                {t(`networks.${network}`)}
              </option>
            ))}
          </Select>
        )}
      </MovementField>
      <MovementField label={t('lastFour')} hint={t('lastFourHint')} error={errors.lastFour}>
        {(control) => (
          <Input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            defaultValue={initial.lastFour}
            onChange={(event) => {
              onChange({ lastFour: event.target.value });
            }}
            {...control}
          />
        )}
      </MovementField>
      <MovementField label={t('limit')} hint={t('limitHint')} error={errors.creditLimit}>
        {(control) => (
          <MoneyInput
            defaultValue={initial.creditLimit}
            onChange={(event) => {
              onChange({ creditLimit: event.target.value });
            }}
            {...control}
          />
        )}
      </MovementField>
    </div>
  );
}
