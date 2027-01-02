'use client';

import type { InstallmentPurchaseResponse, StatementResponse } from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Remote } from '@/components/ui/remote';
import { Link } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { statementPurchases } from '../card-spending';
import { CardExpenseList } from '../components/card-expense-list';
import { formatPeriod } from '../format-dates';
import { loadExpenseCategories, loadGroupNames, queuedMovementIds } from '../load-card-reference';

interface StatementExpensesProps {
  cardId: string;
  statement: StatementResponse;
  purchases: readonly InstallmentPurchaseResponse[];
}

/** Everything billed on one statement, read when the person opens it: one request for all of it. */
export function StatementExpensesContainer({
  cardId,
  statement,
  purchases,
}: StatementExpensesProps) {
  const api = useApiClient();
  const online = useOnlineStatus();
  const locale = useLocale();
  const t = useTranslations('creditCards.expenses');

  const load = useCallback(async () => {
    const [expenses, categories, queued] = await Promise.all([
      api.listStatementExpenses(cardId, statement.id),
      loadExpenseCategories(api),
      queuedMovementIds(),
    ]);
    // The web can be published before the API: without the route, the installments still show.
    const missing = !expenses.ok && expenses.code === 'NOT_FOUND';
    if (categories === null || (!expenses.ok && !missing)) return null;
    const items = expenses.ok ? expenses.data.items : [];
    return {
      missing,
      categories,
      groupNames: await loadGroupNames(api, [
        ...items.map((item) => item.groupExpense),
        ...statement.installments.map((item) => item.groupPart ?? null),
      ]),
      expenses: statementPurchases(statement, items, purchases).map((expense) => ({
        ...expense,
        queued: queued.has(expense.id),
      })),
    };
  }, [api, cardId, statement, purchases]);

  return (
    <Remote load={load} eager>
      {({ missing, categories, groupNames, expenses }) => (
        <div className="grid gap-2">
          {missing ? (
            <p role="status" className="text-small text-muted-foreground">
              {t('unavailable')}{' '}
              <Link href="/movements" className={buttonVariants({ variant: 'link', size: 'sm' })}>
                {t('seeMovements')}
              </Link>
            </p>
          ) : null}
          {expenses.length > 0 ? (
            <CardExpenseList
              label={t('label', { period: formatPeriod(statement.period, locale) })}
              cardId={cardId}
              expenses={expenses}
              categories={categories}
              groupNames={groupNames}
              paid={{
                ARS: statement.payments?.ARS?.status === 'paid',
                USD: statement.payments?.USD?.status === 'paid',
              }}
              online={online}
            />
          ) : missing ? null : (
            <p className="text-small text-muted-foreground">{t('empty')}</p>
          )}
        </div>
      )}
    </Remote>
  );
}
