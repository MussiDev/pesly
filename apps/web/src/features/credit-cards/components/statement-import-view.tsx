'use client';

import type {
  CategorySuggestion,
  CheckedStatementLine,
  StatementImportResponse,
} from '@pesly/shared';
import { CircleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { FormScreen } from '@/components/ui/form-screen';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { MovementField } from '@/features/movements/components/movement-field';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatMoney } from '@/lib/format-amount';
import { resolveMerchant } from '@/lib/logos/resolve-merchant';
import { formatCalendarDate } from '../format-dates';
import { reconcile, selectedLines } from '../statement-import/import-request';
import type { ParsedStatement, ParsedStatementLine } from '../statement-import/statement-types';
import { StatementReview } from './statement-review';

/** A full catalog path, plus the wait in seconds for the write limit message. */
export interface StatementImportAlert {
  path: string;
  seconds?: number;
}

export interface StatementImportCategoryOption {
  id: string;
  label: string;
}

export interface StatementImportViewProps {
  cardId: string;
  accept: string;
  categories: readonly StatementImportCategoryOption[];
  /** Catalog path of why the chosen file could not be read, if it could not. */
  fileError: string | undefined;
  parsing: boolean;
  /** How far the recognition of a picture is, from 0 to 1; `undefined` for other files. */
  progress: number | undefined;
  onCancelReading: () => void;
  /** A statement read from a picture, waiting for the person to check it. */
  draft: ParsedStatement | undefined;
  onConfirmDraft: (statement: ParsedStatement) => void;
  onDiscardDraft: () => void;
  onCorrectReading: () => void;
  statement: ParsedStatement | undefined;
  includeFees: boolean;
  categoryId: string;
  categoryError: boolean;
  /** The category chosen for each line, by its index in the statement; absent means "general". */
  lineCategories: ReadonlyMap<number, string>;
  /** What Pesly suggested for each line, by index, to say where a pre-filled category came from. */
  suggestions: ReadonlyMap<number, CategorySuggestion>;
  /** What the card already has of each line, by index. */
  checked: ReadonlyMap<number, CheckedStatementLine>;
  /** The card could not be asked for duplicates. */
  checkFailed: boolean;
  /** The possible duplicates kept as a different purchase. */
  distinct: ReadonlySet<number>;
  onDuplicate: (index: number, same: boolean) => void;
  /** The years offered when the file prints none. */
  yearOptions: readonly number[];
  onYear: (year: number) => void;
  onLineCategory: (index: number, categoryId: string) => void;
  pending: boolean;
  tooMany: boolean;
  alert: StatementImportAlert | undefined;
  result: StatementImportResponse | undefined;
  /** Set while an encrypted PDF waits for its password; `wrong` after a failed attempt. */
  passwordPrompt: { wrong: boolean } | undefined;
  onFile: (file: File | undefined) => void;
  onIncludeFees: (include: boolean) => void;
  onCategory: (categoryId: string) => void;
  onImport: () => void;
  onPassword: (password: string) => void;
  onPasswordCancel: () => void;
}

function statusKey(
  line: ParsedStatementLine,
  chosen: boolean,
  imported: boolean,
  same: boolean,
): string {
  if (chosen && imported) return 'imported';
  if (chosen && same) return 'same';
  if (chosen) return line.kind;
  return line.kind === 'fee' ? 'skippedFee' : 'ignored';
}

/** Presentational: the file picker, the preview of the parsed lines and the import summary. */
export function StatementImportView(props: StatementImportViewProps) {
  const t = useTranslations('creditCards.import');
  const { statement, result } = props;

  return (
    <div className="grid gap-6">
      <FormScreen title={t('title')} description={t('description')}>
        <div className="grid gap-4 rounded-card bg-card p-5 shadow-xs">
          <MovementField label={t('file.label')} hint={t('file.hint')} error={props.fileError}>
            {(control) => (
              <Input
                type="file"
                accept={props.accept}
                disabled={props.pending || result !== undefined}
                onChange={(event) => {
                  props.onFile(event.currentTarget.files?.[0]);
                }}
                {...control}
              />
            )}
          </MovementField>
          {props.passwordPrompt ? (
            <PasswordPrompt
              wrong={props.passwordPrompt.wrong}
              disabled={props.parsing}
              onSubmit={props.onPassword}
              onCancel={props.onPasswordCancel}
            />
          ) : null}
          {props.parsing && props.progress === undefined ? (
            <p role="status" className="text-small text-muted-foreground">
              {t('parsing')}
            </p>
          ) : null}
          {props.parsing && props.progress !== undefined ? (
            <div className="grid gap-2">
              <p role="status" className="text-small text-muted-foreground">
                {t('ocr.label')}
              </p>
              <progress
                className="h-2 w-full accent-primary"
                max={1}
                value={props.progress}
                aria-label={t('ocr.label')}
              />
              <Button type="button" variant="ghost" onClick={props.onCancelReading}>
                {t('ocr.cancel')}
              </Button>
            </div>
          ) : null}
        </div>
      </FormScreen>

      {props.draft && result === undefined ? (
        <StatementReview
          initial={props.draft}
          onConfirm={props.onConfirmDraft}
          onDiscard={props.onDiscardDraft}
        />
      ) : null}
      {statement && result === undefined ? <Preview {...props} statement={statement} /> : null}

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t('result.title')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p role="status">
              {t('result.summary', { created: result.created, skipped: result.skipped })}
            </p>
            <p className="text-small text-muted-foreground">
              {t('result.detail', {
                expenses: result.createdExpenses,
                purchases: result.createdInstallmentPurchases,
              })}
            </p>
            {result.linked + result.createdRefunds > 0 ? (
              <p className="text-small text-muted-foreground">
                {t('result.extra', { linked: result.linked, refunds: result.createdRefunds })}
              </p>
            ) : null}
            <Link
              href={`/cards/${props.cardId}`}
              className={buttonVariants({ variant: 'default' })}
            >
              {t('result.viewCard')}
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <Link href={`/cards/${props.cardId}`} className={buttonVariants({ variant: 'ghost' })}>
        {t('back')}
      </Link>
    </div>
  );
}

/**
 * Asks for the password of an encrypted PDF. The value lives only in the input until it is sent
 * and the field is cleared right after, so it is never kept in state.
 */
function PasswordPrompt({
  wrong,
  disabled,
  onSubmit,
  onCancel,
}: {
  wrong: boolean;
  disabled: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('creditCards.import.password');
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const value = new FormData(form).get('password');
        form.reset();
        if (typeof value === 'string' && value !== '') onSubmit(value);
      }}
    >
      <p className="text-small text-muted-foreground">{t('description')}</p>
      <MovementField
        label={t('label')}
        error={wrong ? 'creditCards.import.password.wrong' : undefined}
      >
        {(control) => (
          <Input
            type="password"
            name="password"
            autoComplete="off"
            required
            disabled={disabled}
            {...control}
          />
        )}
      </MovementField>
      <div className="flex gap-2">
        <Button type="submit" disabled={disabled}>
          {t('submit')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}

function Preview({
  statement,
  ...props
}: StatementImportViewProps & { statement: ParsedStatement }) {
  const t = useTranslations('creditCards.import');
  const tAll = useTranslations();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const chosen = new Set(selectedLines(statement, props.includeFees));
  const checks = reconcile(statement, props.includeFees);
  const differs = checks.some((check) => !check.matches);
  const isImported = (index: number) => props.checked.get(index)?.state === 'imported';
  const isSame = (index: number) =>
    (props.checked.get(index)?.match ?? null) !== null && !props.distinct.has(index);
  const pendingLines = statement.lines.filter(
    (line, index) => chosen.has(line) && !isImported(index),
  ).length;
  const duplicates = statement.lines.filter(
    (line, index) => chosen.has(line) && (props.checked.get(index)?.match ?? null) !== null,
  ).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t('preview.title')}</CardTitle>
        <CardDescription>
          {t('preview.dates', {
            closing: formatCalendarDate(statement.closingDate, locale),
            due: formatCalendarDate(statement.dueDate, locale),
          })}
          {statement.cardEnding
            ? ` · ${t('preview.ending', { digits: statement.cardEnding })}`
            : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {props.alert ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>
              {tAll(props.alert.path, { seconds: props.alert.seconds ?? 0 })}
            </AlertDescription>
          </Alert>
        ) : null}

        {statement.source === 'image' ? (
          <Alert>
            <CircleAlert aria-hidden />
            <AlertDescription>
              {t('review.readFromImage')}{' '}
              <Button type="button" variant="ghost" size="sm" onClick={props.onCorrectReading}>
                {t('review.correct')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {props.checkFailed ? (
          <Alert>
            <CircleAlert aria-hidden />
            <AlertDescription>{t('duplicates.unknown')}</AlertDescription>
          </Alert>
        ) : null}
        {duplicates > 0 ? (
          <Alert>
            <CircleAlert aria-hidden />
            <AlertDescription>{t('duplicates.found', { count: duplicates })}</AlertDescription>
          </Alert>
        ) : null}

        {statement.yearAssumed ? (
          <MovementField label={t('preview.year')} hint={t('preview.yearHint')} error={undefined}>
            {(control) => (
              <Select
                value={statement.closingDate.slice(0, 4)}
                disabled={props.pending}
                onChange={(event) => {
                  props.onYear(Number(event.currentTarget.value));
                }}
                {...control}
              >
                {props.yearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            )}
          </MovementField>
        ) : null}

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-small">
            <caption className="sr-only">{t('preview.caption')}</caption>
            <thead className="text-left text-muted-foreground">
              <tr>
                <th scope="col" className="p-2">
                  {t('preview.date')}
                </th>
                <th scope="col" className="p-2">
                  {t('preview.descriptionColumn')}
                </th>
                <th scope="col" className="p-2">
                  {t('preview.installments')}
                </th>
                <th scope="col" className="p-2 text-right">
                  {t('preview.amount')}
                </th>
                <th scope="col" className="p-2">
                  {t('preview.status')}
                </th>
                <th scope="col" className="p-2">
                  {t('category.column')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {statement.lines.map((line, index) => (
                <tr key={`${line.date}-${String(index)}`}>
                  <td className="p-2 whitespace-nowrap">{formatCalendarDate(line.date, locale)}</td>
                  <td className="p-2">
                    <LineDescription description={line.description} />
                    {chosen.has(line) ? (
                      <DuplicateChoice
                        description={line.description}
                        match={props.checked.get(index)?.match ?? null}
                        same={isSame(index)}
                        disabled={props.pending}
                        onChange={(same) => {
                          props.onDuplicate(index, same);
                        }}
                      />
                    ) : null}
                  </td>
                  <td className="p-2 whitespace-nowrap tabular-nums">
                    {line.installmentCount === null
                      ? ''
                      : t('preview.installmentOf', {
                          number: line.installmentNumber ?? 0,
                          count: line.installmentCount,
                        })}
                  </td>
                  <td className="p-2 text-right whitespace-nowrap tabular-nums">
                    {formatMoney(BigInt(line.amount), line.currency, locale)}
                  </td>
                  <td className="p-2">
                    <Badge variant={chosen.has(line) && !isImported(index) ? 'success' : 'outline'}>
                      {t(
                        `status.${statusKey(line, chosen.has(line), isImported(index), isSame(index))}`,
                      )}
                    </Badge>
                  </td>
                  <td className="min-w-48 p-2">
                    {chosen.has(line) && line.kind !== 'refund' && !isSame(index) ? (
                      <LineCategory
                        description={line.description}
                        value={props.lineCategories.get(index) ?? ''}
                        suggestion={props.suggestions.get(index)}
                        categories={props.categories}
                        disabled={props.pending}
                        onChange={(id) => {
                          props.onLineCategory(index, id);
                        }}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center gap-3">
          <Checkbox
            id="include-fees"
            checked={props.includeFees}
            onChange={(event) => {
              props.onIncludeFees(event.currentTarget.checked);
            }}
          />
          <Label htmlFor="include-fees">{t('includeFees')}</Label>
        </div>

        <div className="grid gap-2" aria-live="polite">
          {checks.map((check) => (
            <p key={check.currency} className="text-small tabular-nums">
              {check.total === null
                ? t('reconcile.noTotal', {
                    sum: formatMoney(check.sum, check.currency, locale),
                  })
                : t('reconcile.line', {
                    sum: formatMoney(check.sum, check.currency, locale),
                    total: formatMoney(check.total, check.currency, locale),
                  })}
            </p>
          ))}
          {differs ? (
            <Alert>
              <CircleAlert aria-hidden />
              <AlertDescription>{t('reconcile.differs')}</AlertDescription>
            </Alert>
          ) : null}
        </div>

        <p className="text-small text-muted-foreground">{t('category.hint')}</p>

        <MovementField
          label={t('category.label')}
          error={props.categoryError ? 'creditCards.import.category.required' : undefined}
        >
          {(control) => (
            <Select
              value={props.categoryId}
              onChange={(event) => {
                props.onCategory(event.currentTarget.value);
              }}
              {...control}
            >
              <option value="">{t('category.placeholder')}</option>
              {props.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </Select>
          )}
        </MovementField>

        {props.tooMany ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>{t('tooMany')}</AlertDescription>
          </Alert>
        ) : null}

        {chosen.size > 0 && pendingLines === 0 ? (
          <p role="status" className="text-small">
            {t('allImported')}
          </p>
        ) : null}

        <Button
          disabled={props.pending || props.tooMany || pendingLines === 0}
          onClick={props.onImport}
        >
          {props.pending ? t('importing') : t('submit', { count: pendingLines })}
        </Button>
      </CardContent>
    </Card>
  );
}

/** What a line may already be on the card, and the person's answer. */
function DuplicateChoice({
  description,
  match,
  same,
  disabled,
  onChange,
}: {
  description: string;
  match: CheckedStatementLine['match'];
  same: boolean;
  disabled: boolean;
  onChange: (same: boolean) => void;
}) {
  const t = useTranslations('creditCards.import.duplicates');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  if (match === null) return null;
  return (
    <div className="mt-2 grid min-w-48 gap-1">
      <span className="text-caption text-muted-foreground">
        {t('match', {
          date: formatCalendarDate(match.date, locale),
          note: match.note ?? t('noNote'),
        })}
      </span>
      <Select
        aria-label={t('choice', { description })}
        value={same ? 'same' : 'other'}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.currentTarget.value === 'same');
        }}
      >
        <option value="same">{t('same')}</option>
        <option value="other">{t('other')}</option>
      </Select>
    </div>
  );
}

/** A line's description, after the logo of the merchant it names when one is bundled (FEAT-017). */
function LineDescription({ description }: { description: string }) {
  const merchant = resolveMerchant(description);
  if (merchant === undefined) return <>{description}</>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" src={merchant.logo} fallback={merchant.name.charAt(0)} />
      <span className="min-w-0">{description}</span>
    </span>
  );
}

/** The category of one line: pre-filled with the suggestion, which it names while it is kept. */
function LineCategory({
  description,
  value,
  suggestion,
  categories,
  disabled,
  onChange,
}: {
  description: string;
  value: string;
  suggestion: CategorySuggestion | undefined;
  categories: readonly StatementImportCategoryOption[];
  disabled: boolean;
  onChange: (categoryId: string) => void;
}) {
  const t = useTranslations('creditCards.import.category');
  const kept = suggestion !== undefined && suggestion.categoryId === value;
  return (
    <div className="grid gap-1">
      <Select
        aria-label={t('lineLabel', { description })}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      >
        <option value="">{t('useDefault')}</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.label}
          </option>
        ))}
      </Select>
      {kept ? (
        <span className="text-caption text-muted-foreground">{t(suggestion.source)}</span>
      ) : null}
    </div>
  );
}
