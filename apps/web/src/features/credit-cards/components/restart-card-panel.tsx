'use client';

import type { CardContentsResponse, StatementResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { MovementField } from '@/features/movements/components/movement-field';
import type { Locale } from '@/i18n/routing';
import { formatMoney } from '@/lib/format-amount';
import { formatPeriod } from '../format-dates';

/** The whole card, in the picker of months. */
export const WHOLE_CARD = 'all';

export type RestartPreview =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; contents: CardContentsResponse };

interface RestartCardPanelProps {
  /** Newest first. */
  statements: readonly Pick<StatementResponse, 'period'>[];
  /** A statement month, or `WHOLE_CARD`. */
  from: string;
  preview: RestartPreview;
  pending: boolean;
  onFrom: (from: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** From which statement the card is loaded again, and exactly what goes, before it goes. */
export function RestartCardPanel({
  statements,
  from,
  preview,
  pending,
  onFrom,
  onConfirm,
  onCancel,
}: RestartCardPanelProps) {
  const t = useTranslations('creditCards.restart');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';

  return (
    <div className="grid gap-4 rounded-card border border-destructive/40 p-4">
      <h3 className="text-body font-semibold">{t('title')}</h3>
      <MovementField label={t('from')} error={undefined}>
        {(control) => (
          <Select
            value={from}
            disabled={pending}
            onChange={(event) => {
              onFrom(event.target.value);
            }}
            {...control}
          >
            {statements.map(({ period }) => (
              <option key={period} value={period}>
                {t('fromPeriod', { period: formatPeriod(period, locale) })}
              </option>
            ))}
            <option value={WHOLE_CARD}>{t('whole')}</option>
          </Select>
        )}
      </MovementField>
      <p className="text-small text-muted-foreground">
        {from === WHOLE_CARD
          ? t('wholeHint')
          : t('fromHint', { period: formatPeriod(from, locale) })}
      </p>
      <div aria-live="polite" className="grid gap-2 text-small">
        {preview.kind === 'loading' ? <p>{t('loading')}</p> : null}
        {preview.kind === 'failed' ? (
          <Alert variant="destructive">
            <AlertDescription>{t('failed')}</AlertDescription>
          </Alert>
        ) : null}
        {preview.kind === 'ready' ? <Contents contents={preview.contents} locale={locale} /> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          size="sm"
          disabled={pending || preview.kind !== 'ready'}
          onClick={onConfirm}
        >
          {pending ? t('pending') : t('submit')}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </div>
  );
}

function Contents({ contents, locale }: { contents: CardContentsResponse; locale: Locale }) {
  const t = useTranslations('creditCards.restart');
  const parts = (
    [
      ['expenses', contents.expenses],
      ['installmentPurchases', contents.installmentPurchases],
      ['payments', contents.payments],
      ['adjustments', contents.adjustments],
    ] as const
  ).filter(([, count]) => count > 0);
  return (
    <>
      {parts.length === 0 ? (
        <p>{t('nothing')}</p>
      ) : (
        <>
          <p className="font-medium">{t('deletes')}</p>
          <ul className="list-disc pl-5">
            {parts.map(([key, count]) => (
              <li key={key}>{t(key, { count })}</li>
            ))}
          </ul>
        </>
      )}
      {contents.accounts.map((account) => (
        <p key={account.accountId} className="tabular-nums">
          {t(BigInt(account.change) > 0n ? 'accountUp' : 'accountDown', {
            name: account.name,
            amount: formatMoney(BigInt(account.change.replace(/^-/, '')), account.currency, locale),
          })}
        </p>
      ))}
      {contents.keptGroupExpenses > 0 ? (
        <p className="text-muted-foreground">
          {t('keptGroupExpenses', { count: contents.keptGroupExpenses })}
        </p>
      ) : null}
    </>
  );
}
