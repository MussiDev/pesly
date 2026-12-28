'use client';

import { parseAmountInput, STATEMENT_IMPORT_DESCRIPTION_MAX_LENGTH } from '@pesly/shared';
import { CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { MovementField } from '@/features/movements/components/movement-field';
import type { Locale } from '@/i18n/routing';
import { formatAmount, formatMoney } from '@/lib/format-amount';
import { isCompleteLine, reviewProblems } from '../statement-import/review-statement';
import type {
  ParsedStatement,
  ParsedStatementLine,
  StatementCurrency,
  StatementLineKind,
} from '../statement-import/statement-types';

const KINDS: readonly StatementLineKind[] = ['purchase', 'fee', 'refund', 'payment'];
const CURRENCIES: readonly StatementCurrency[] = ['ARS', 'USD'];

/** Payments and refunds are negative; the person only types the figure. */
function signed(amount: string, kind: StatementLineKind): string {
  const digits = amount.replace(/^-/, '');
  const negative = kind === 'payment' || kind === 'refund';
  return digits === '' || digits === '0' || !negative ? digits : `-${digits}`;
}

/** An amount field that reports minor units, or `''` while the text is not an amount. */
function AmountField({
  label,
  value,
  invalid,
  allowNegative,
  onValue,
}: {
  label: string;
  value: string;
  invalid: boolean;
  allowNegative: boolean;
  onValue: (value: string) => void;
}) {
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const [initial] = useState(() => (value === '' ? '' : formatAmount(BigInt(value), locale)));
  return (
    <MovementField label={label} error={undefined}>
      {(control) => (
        <MoneyInput
          {...control}
          aria-invalid={invalid}
          allowNegative={allowNegative}
          defaultValue={initial}
          onChange={(event) => {
            onValue(parseAmountInput(event.currentTarget.value, locale)?.toString() ?? '');
          }}
        />
      )}
    </MovementField>
  );
}

function DateField({
  label,
  value,
  onValue,
}: {
  label: string;
  value: string;
  onValue: (value: string) => void;
}) {
  return (
    <MovementField label={label} error={undefined}>
      {(control) => (
        <Input
          {...control}
          type="date"
          aria-invalid={value === ''}
          value={value}
          onChange={(event) => {
            onValue(event.currentTarget.value);
          }}
        />
      )}
    </MovementField>
  );
}

function LineFields({
  number,
  line,
  onChange,
  onRemove,
}: {
  number: number;
  line: ParsedStatementLine;
  onChange: (line: ParsedStatementLine) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('creditCards.import');
  const installment = (value: string) => (value === '' ? null : Number(value));
  return (
    <fieldset
      className={`grid min-w-0 gap-3 rounded-xl border p-3 ${isCompleteLine(line) ? '' : 'border-destructive'}`}
    >
      <legend className="px-1 text-small font-medium">{t('review.line', { number })}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <DateField
          label={t('preview.date')}
          value={line.date}
          onValue={(date) => {
            onChange({ ...line, date });
          }}
        />
        <MovementField label={t('preview.descriptionColumn')} error={undefined}>
          {(control) => (
            <Input
              {...control}
              aria-invalid={line.description.trim() === ''}
              maxLength={STATEMENT_IMPORT_DESCRIPTION_MAX_LENGTH}
              value={line.description}
              onChange={(event) => {
                onChange({ ...line, description: event.currentTarget.value });
              }}
            />
          )}
        </MovementField>
        <AmountField
          label={t('preview.amount')}
          value={line.amount.replace(/^-/, '')}
          invalid={line.amount === '' || line.amount === '0'}
          allowNegative={false}
          onValue={(amount) => {
            onChange({ ...line, amount: signed(amount, line.kind) });
          }}
        />
        <MovementField label={t('review.currency')} error={undefined}>
          {(control) => (
            <Select
              {...control}
              value={line.currency}
              onChange={(event) => {
                onChange({ ...line, currency: event.currentTarget.value as StatementCurrency });
              }}
            >
              {CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </Select>
          )}
        </MovementField>
        <MovementField label={t('review.kind')} error={undefined}>
          {(control) => (
            <Select
              {...control}
              value={line.kind}
              onChange={(event) => {
                const kind = event.currentTarget.value as StatementLineKind;
                onChange({
                  ...line,
                  kind,
                  amount: signed(line.amount, kind),
                  ...(kind === 'purchase'
                    ? {}
                    : { installmentNumber: null, installmentCount: null }),
                });
              }}
            >
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`review.kinds.${kind}`)}
                </option>
              ))}
            </Select>
          )}
        </MovementField>
        {line.kind === 'purchase' ? (
          <div className="grid grid-cols-2 gap-2">
            {(['installmentNumber', 'installmentCount'] as const).map((field) => (
              <MovementField key={field} label={t(`review.${field}`)} error={undefined}>
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    value={line[field] ?? ''}
                    onChange={(event) => {
                      onChange({ ...line, [field]: installment(event.currentTarget.value) });
                    }}
                  />
                )}
              </MovementField>
            ))}
          </div>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="justify-self-end"
        onClick={onRemove}
      >
        {t('review.remove')}
      </Button>
    </fieldset>
  );
}

/**
 * The step between reading a picture and the preview: every field is editable, against the image
 * that was read, and nothing goes on until the figures add up to the statement balance.
 */
export function StatementReview({
  initial,
  onConfirm,
  onDiscard,
}: {
  initial: ParsedStatement;
  onConfirm: (statement: ParsedStatement) => void;
  onDiscard: () => void;
}) {
  const t = useTranslations('creditCards.import.review');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const nextKey = useRef(initial.lines.length);
  const [header, setHeader] = useState(initial);
  const [rows, setRows] = useState(() => initial.lines.map((line, key) => ({ key, line })));
  const [acknowledged, setAcknowledged] = useState(false);

  const statement: ParsedStatement = { ...header, lines: rows.map((row) => row.line) };
  const problems = reviewProblems(statement);
  const unread = initial.unreadLines ?? [];
  const ready = problems.ok && rows.length > 0 && (unread.length === 0 || acknowledged);

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4">
        {initial.sourceImage ? (
          <details className="min-w-0">
            <summary className="min-h-11 cursor-pointer py-2 text-small font-medium">
              {t('image')}
            </summary>
            <div
              className="max-h-96 overflow-auto rounded-xl border bg-white"
              role="region"
              aria-label={t('imageAlt')}
              tabIndex={0}
            >
              <img src={initial.sourceImage} alt={t('imageAlt')} className="max-w-none" />
            </div>
          </details>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <DateField
            label={t('closing')}
            value={header.closingDate}
            onValue={(closingDate) => {
              setHeader({ ...header, closingDate });
            }}
          />
          <DateField
            label={t('due')}
            value={header.dueDate}
            onValue={(dueDate) => {
              setHeader({ ...header, dueDate });
            }}
          />
          {CURRENCIES.map((currency) => (
            <AmountField
              key={`previous${currency}`}
              label={t(`previous${currency}`)}
              value={header.previousBalance?.[currency] ?? ''}
              invalid={problems.missing.includes('previousBalance')}
              allowNegative
              onValue={(value) => {
                setHeader((current) => ({
                  ...current,
                  previousBalance: {
                    ...(current.previousBalance ?? { ARS: '', USD: '' }),
                    [currency]: value,
                  },
                }));
              }}
            />
          ))}
          {CURRENCIES.map((currency) => (
            <AmountField
              key={`total${currency}`}
              label={t(`total${currency}`)}
              value={header.totals[currency] ?? ''}
              invalid={problems.missing.includes('total')}
              allowNegative
              onValue={(value) => {
                setHeader((current) => ({
                  ...current,
                  totals: { ...current.totals, [currency]: value === '' ? null : value },
                }));
              }}
            />
          ))}
        </div>

        {rows.map((row, index) => (
          <LineFields
            key={row.key}
            number={index + 1}
            line={row.line}
            onChange={(line) => {
              setRows((current) =>
                current.map((item) => (item.key === row.key ? { key: row.key, line } : item)),
              );
            }}
            onRemove={() => {
              setRows((current) => current.filter((item) => item.key !== row.key));
            }}
          />
        ))}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            const key = nextKey.current++;
            setRows((current) => [
              ...current,
              {
                key,
                line: {
                  date: '',
                  description: '',
                  voucher: null,
                  installmentNumber: null,
                  installmentCount: null,
                  currency: 'ARS',
                  amount: '',
                  kind: 'purchase',
                },
              },
            ]);
          }}
        >
          {t('add')}
        </Button>

        {unread.length > 0 ? (
          <div className="grid gap-2 rounded-xl border p-3 text-small">
            <p>{t('unread')}</p>
            <ul className="grid gap-1 break-words font-mono">
              {unread.map((text, index) => (
                <li key={`${String(index)}-${text}`}>{text}</li>
              ))}
            </ul>
            <div className="flex items-center gap-3">
              <Checkbox
                id="unread-checked"
                checked={acknowledged}
                onChange={(event) => {
                  setAcknowledged(event.currentTarget.checked);
                }}
              />
              <Label htmlFor="unread-checked">{t('unreadChecked')}</Label>
            </div>
          </div>
        ) : null}

        {problems.missing.length > 0 || problems.incompleteLines.length > 0 ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>{t('missing')}</AlertDescription>
          </Alert>
        ) : null}
        {problems.differences.map(({ currency, difference }) => (
          <Alert key={currency} variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>
              {t('difference', {
                currency,
                amount: formatMoney(difference, currency, locale),
              })}
            </AlertDescription>
          </Alert>
        ))}
        {problems.ok ? (
          <p role="status" className="text-small">
            {t('reconciled')}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!ready}
            onClick={() => {
              onConfirm(statement);
            }}
          >
            {t('confirm')}
          </Button>
          <Button type="button" variant="ghost" onClick={onDiscard}>
            {t('discard')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
