'use client';

import type {
  CardCategoryRule,
  CategoryLanguage,
  CategoryResponse,
  CategorySuggestion,
  CheckedStatementLine,
  StatementImportResponse,
} from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { categoryLabel } from '@/features/categories/category-display';
import { loadAll } from '@/features/movements/use-movement-form-data';
import { Link, useRouter } from '@/i18n/navigation';
import type { ApiFailure } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import {
  CreditCardsLoadStateView,
  type CreditCardsLoadState,
} from '../components/credit-cards-load-state';
import {
  StatementImportView,
  type StatementImportAlert,
} from '../components/statement-import-view';
import {
  buildCheckRequest,
  buildStatementImportRequest,
  shiftStatementYears,
  needsGeneralCategory,
  suggestLineCategories,
  tooManyLines,
} from '../statement-import/import-request';
import { statementParser } from '../statement-import/statement-parser';
import {
  StatementParseError,
  type ParsedStatement,
  type StatementParser,
} from '../statement-import/statement-types';

/** The API's largest page; the loader keeps asking until `total` is reached. */
const PAGE_SIZE = 100;

type PageState =
  | CreditCardsLoadState
  | { kind: 'notFound' }
  | { kind: 'ready'; categories: CategoryResponse[]; rules: CardCategoryRule[] };

function failureAlert(failure: ApiFailure): StatementImportAlert {
  if (failure.code === 'NETWORK') return { path: 'creditCards.import.connectionNeeded' };
  if (failure.code === 'RATE_LIMITED') {
    return failure.retryAfterSeconds === undefined
      ? { path: 'movements.errors.rateLimitedGeneric' }
      : { path: 'movements.errors.rateLimited', seconds: failure.retryAfterSeconds };
  }
  return { path: `errors.${failure.messageKey satisfies ErrorMessageKey}` };
}

/**
 * The statement import screen: parses the chosen file on the device, previews its lines and sends
 * them in one request. Online only, like the other card writes. The parser is chosen by the file
 * type; a test can pass its own in the `StatementParser` shape.
 */
export function StatementImportContainer({
  cardId,
  parser = statementParser,
}: {
  cardId: string;
  parser?: StatementParser;
}) {
  const api = useApiClient();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('creditCards.import');
  const language: CategoryLanguage = locale === 'en' ? 'en' : 'es';
  const [state, setState] = useState<PageState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<number | undefined>();
  const [draft, setDraft] = useState<ParsedStatement | undefined>();
  /** The reading in course: choosing another file, cancelling or leaving stops it. */
  const reading = useRef<AbortController | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [passwordFile, setPasswordFile] = useState<{ file: File; wrong: boolean } | undefined>();
  const [statement, setStatement] = useState<ParsedStatement | undefined>();
  /** The closing year the parser assumed, the middle of the years offered. */
  const [assumedYear, setAssumedYear] = useState(0);
  const [includeFees, setIncludeFees] = useState(true);
  const [categoryId, setCategoryId] = useState('');
  const [lineCategories, setLineCategories] = useState<ReadonlyMap<number, string>>(new Map());
  const [suggestions, setSuggestions] = useState<ReadonlyMap<number, CategorySuggestion>>(
    new Map(),
  );
  /** What the card already has of the file, by line index; `failed` when it could not be asked. */
  const [checked, setChecked] = useState<ReadonlyMap<number, CheckedStatementLine>>(new Map());
  const [checkFailed, setCheckFailed] = useState(false);
  /** The possible duplicates the person said are a different purchase. */
  const [distinct, setDistinct] = useState<ReadonlySet<number>>(new Set());
  const [categoryError, setCategoryError] = useState(false);
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<StatementImportAlert | undefined>();
  const [result, setResult] = useState<StatementImportResponse | undefined>();

  useEffect(
    () => () => {
      reading.current?.abort();
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.getCreditCard(cardId),
      loadAll((offset) =>
        api.listCategories({
          kind: 'expense',
          archived: false,
          limit: PAGE_SIZE,
          ...(offset > 0 ? { offset } : {}),
        }),
      ),
      api.listCardCategoryRules(),
    ]).then(([card, categories, rules]) => {
      if (!active) return;
      if (card.ok && categories.ok) {
        // The learned rules only improve the suggestions: without them the dictionary still works.
        setState({
          kind: 'ready',
          categories: categories.data,
          rules: rules.ok ? rules.data.rules : [],
        });
        return;
      }
      const failure = [card, categories].find((item): item is ApiFailure => !item.ok);
      if (failure === undefined) return;
      if (failure.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else if (failure.code === 'NOT_FOUND') setState({ kind: 'notFound' });
      else setState({ kind: 'failed', error: failure.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, router, cardId, attempt]);

  const openCategories =
    state.kind === 'ready'
      ? state.categories.filter((item) => item.kind === 'expense' && !item.archived)
      : [];

  /** A possible duplicate is taken as the same purchase until the person says otherwise. */
  const matches = new Map(
    [...checked].flatMap(([index, line]): [number, string][] =>
      line.match === null || distinct.has(index) ? [] : [[index, line.match.id]],
    ),
  );

  async function check(parsed: ParsedStatement) {
    if (tooManyLines(parsed, true)) return;
    const { indexes, request } = buildCheckRequest(parsed);
    const outcome = await api.checkStatementImport(cardId, request);
    if (!outcome.ok) {
      setCheckFailed(true);
      return;
    }
    setChecked(
      new Map(
        indexes.flatMap((index, position): [number, CheckedStatementLine][] => {
          const line = outcome.data.lines[position];
          return line === undefined ? [] : [[index, line]];
        }),
      ),
    );
  }

  function showStatement(parsed: ParsedStatement) {
    const rules = state.kind === 'ready' ? state.rules : [];
    const suggested = suggestLineCategories(
      parsed,
      rules,
      openCategories.map((item) => ({
        id: item.id,
        key: item.key,
        label: categoryLabel(item, language),
      })),
    );
    setSuggestions(suggested);
    setLineCategories(
      new Map([...suggested].map(([index, suggestion]) => [index, suggestion.categoryId])),
    );
    setStatement(parsed);
  }

  /** Asked before the preview, so it never changes under the person's hands. */
  async function preview(parsed: ParsedStatement) {
    await check(parsed);
    setAssumedYear(Number(parsed.closingDate.slice(0, 4)));
    showStatement(parsed);
  }

  function clearReading() {
    setStatement(undefined);
    setSuggestions(new Map());
    setLineCategories(new Map());
    setChecked(new Map());
    setCheckFailed(false);
    setDistinct(new Set());
  }

  /** The password is handed to the parser for this one attempt and kept nowhere. */
  async function chooseFile(file: File | undefined, password?: string) {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    clearReading();
    setDraft(undefined);
    setProgress(undefined);
    setFileError(undefined);
    setAlert(undefined);
    setPasswordFile(undefined);
    if (file === undefined) return;
    setParsing(true);
    try {
      const parsed = await parser.parse(file, {
        signal: controller.signal,
        onProgress: (ratio) => {
          if (!controller.signal.aborted) setProgress(ratio);
        },
        ...(password === undefined ? {} : { password }),
      });
      if (controller.signal.aborted) return;
      // What was recognised in a picture is checked by the person before anything else.
      if (parsed.source === 'image') setDraft(parsed);
      else await preview(parsed);
    } catch (error) {
      // A cancelled reading says nothing, and a replaced one must not touch the newer one.
      if (controller.signal.aborted) return;
      // Any unexpected failure reads as an unreadable file: the person can only pick another one.
      const code = error instanceof StatementParseError ? error.code : 'unreadable';
      if (code === 'passwordRequired' || code === 'wrongPassword') {
        setPasswordFile({ file, wrong: code === 'wrongPassword' });
      } else {
        setFileError(`creditCards.import.errors.${code}`);
      }
    } finally {
      if (reading.current === controller) {
        setParsing(false);
        setProgress(undefined);
      }
    }
  }

  /** Moves the statement to another year and asks again what the card already has of it. */
  async function changeYear(parsed: ParsedStatement, year: number) {
    const moved = shiftStatementYears(parsed, year - Number(parsed.closingDate.slice(0, 4)));
    setStatement(moved);
    setChecked(new Map());
    setCheckFailed(false);
    setDistinct(new Set());
    await check(moved);
  }

  async function submit(parsed: ParsedStatement) {
    if (pending) return;
    if (categoryId === '' && needsGeneralCategory(parsed, includeFees, lineCategories, matches)) {
      setCategoryError(true);
      return;
    }
    setCategoryError(false);
    setPending(true);
    setAlert(undefined);
    const outcome = await api.createStatementImport(
      cardId,
      buildStatementImportRequest(parsed, { includeFees, categoryId, lineCategories, matches }),
    );
    setPending(false);
    if (outcome.ok) setResult(outcome.data);
    else if (outcome.code === 'UNAUTHENTICATED') router.replace('/sign-in');
    else if (outcome.code === 'NOT_FOUND') setState({ kind: 'notFound' });
    // The preview stays mounted, so the chosen file and category are kept for a retry.
    else setAlert(failureAlert(outcome));
  }

  if (state.kind === 'notFound') {
    return (
      <EmptyState
        title={t('notFound')}
        action={
          <Link href="/cards" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            {t('back')}
          </Link>
        }
      />
    );
  }
  if (state.kind !== 'ready') {
    return (
      <CreditCardsLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  return (
    <StatementImportView
      cardId={cardId}
      accept={parser.accept}
      categories={openCategories.map((item) => ({
        id: item.id,
        label: categoryLabel(item, language),
      }))}
      lineCategories={lineCategories}
      suggestions={suggestions}
      checked={checked}
      checkFailed={checkFailed}
      distinct={distinct}
      onDuplicate={(index, same) => {
        setDistinct((current) => {
          const next = new Set(current);
          if (same) next.delete(index);
          else next.add(index);
          return next;
        });
        setCategoryError(false);
      }}
      yearOptions={[1, 0, -1, -2, -3].map((offset) => assumedYear + offset)}
      onYear={(year) => {
        if (statement) void changeYear(statement, year);
      }}
      onLineCategory={(index, id) => {
        setLineCategories((current) => {
          const next = new Map(current);
          if (id === '') next.delete(index);
          else next.set(index, id);
          return next;
        });
        setCategoryError(false);
      }}
      fileError={fileError}
      parsing={parsing}
      progress={progress}
      onCancelReading={() => {
        reading.current?.abort();
        setParsing(false);
        setProgress(undefined);
      }}
      draft={draft}
      onConfirmDraft={(confirmed) => {
        setDraft(undefined);
        void preview(confirmed);
      }}
      onDiscardDraft={() => {
        setDraft(undefined);
      }}
      onCorrectReading={() => {
        if (!statement) return;
        clearReading();
        setDraft(statement);
      }}
      statement={statement}
      includeFees={includeFees}
      categoryId={categoryId}
      categoryError={categoryError}
      pending={pending}
      tooMany={statement !== undefined && tooManyLines(statement, includeFees)}
      alert={alert}
      result={result}
      passwordPrompt={passwordFile === undefined ? undefined : { wrong: passwordFile.wrong }}
      onPassword={(password) => {
        if (passwordFile) void chooseFile(passwordFile.file, password);
      }}
      onPasswordCancel={() => {
        setPasswordFile(undefined);
      }}
      onFile={(file) => {
        void chooseFile(file);
      }}
      onIncludeFees={setIncludeFees}
      onCategory={(id) => {
        setCategoryId(id);
        setCategoryError(false);
      }}
      onImport={() => {
        if (statement) void submit(statement);
      }}
    />
  );
}
