import { createAccountRoutes, seedDefaultAccount } from './accounts';
import { createApp } from './app';
import { createBudgetAlertListener, createBudgetRoutes } from './budgets';
import { createCategoryRoutes, seedDefaultCategories } from './categories';
import {
  createCardAccountLinks,
  createCardInstallmentDebts,
  createCreditCardRoutes,
  createInstallmentCategoryUsage,
  eraseUserCreditCards,
} from './credit-cards';
import { createDashboardRoutes } from './dashboard';
// Deep import on purpose: the exchange-rates barrel would load the providers and the sync job into the API process (NFR-03, R-08).
import { createExchangeRateRoutes } from './exchange-rates/infrastructure/http/exchange-rate-routes';
import { createGoalRoutes, eraseUserGoals } from './goals';
import { createGroupRoutes, eraseUserGroups, lockUserGroups } from './groups';
import { createInvestmentsRoutes } from './investments';
import {
  BestEffortExpenseSavedHook,
  createAccountMovements,
  createBalanceAdjuster,
  createCardPayments,
  createCardCreditRecorder,
  createCardExpenses,
  createCardPurchases,
  createCategoryUsage,
  createExpenseCategoryGuard,
  createExpenseRecorder,
  createInstallmentWriteLimit,
  createMovementRoutes,
  createRecurringExpenseRecorder,
  createStatementPaymentRecorder,
  createTagRoutes,
  eraseUserMovements,
} from './movements';
import { createNoticesRoutes, renderBudgetAlertText, renderGroupNoticeText } from './notices';
import { createPushRoutes } from './push';
import { createRecurringRoutes, eraseUserRecurring } from './recurring';
import { createReportRoutes } from './reports';
import { createDataExportRoutes } from './data-export';
import { parseEnv, parseWorkerEnv } from './shared/config/env';
import { createDatabase } from './shared/db/client';
import { createLogger } from './shared/logging/logger';
import { createShutdown } from './shared/process/graceful-shutdown';

const env = parseEnv(process.env);
// Parsed before listening, so a missing worker setting stops the deploy instead of the jobs.
const workerEnv = env.EMBEDDED_WORKER ? parseWorkerEnv(process.env) : undefined;
const logger = createLogger({ level: env.LOG_LEVEL });
const { db, pool } = createDatabase(env.DATABASE_URL);
// A category is in use while a movement or an installment purchase points at it.
const movementCategoryUsage = createCategoryUsage(db);
const installmentCategoryUsage = createInstallmentCategoryUsage(db);
const categoryUsage = {
  isUsed: async (categoryId: string): Promise<boolean> =>
    (await movementCategoryUsage.isUsed(categoryId)) ||
    (await installmentCategoryUsage.isUsed(categoryId)),
};
// Budget alerts after a saved expense (DISC-001-06d): best effort, a failure is logged without data.
const expenseSaved = new BestEffortExpenseSavedHook(
  createBudgetAlertListener(db, { renderText: renderBudgetAlertText }),
  (failure) => {
    logger.error(failure, 'budget alert evaluation failed');
  },
);
const app = createApp({
  env,
  logger,
  // The composition root is the only place that knows these modules: new accounts get their default
  // categories and cash account in the transaction that creates them, and erasing a user deletes their movements
  // then their cards, and first their recurring payments and goals, because their keys to accounts and categories restrict.
  // Group memberships become "Former member" ghosts: the key from members to users restricts.
  identity: {
    db,
    onUserCreated: [seedDefaultCategories, seedDefaultAccount],
    beforeUserLocked: [lockUserGroups],
    beforeUserErased: [
      eraseUserRecurring,
      eraseUserGoals,
      eraseUserGroups,
      eraseUserMovements,
      eraseUserCreditCards,
    ],
  },
  routerFactories: [
    createAccountRoutes({
      db,
      logger,
      movements: createAccountMovements(db),
      links: createCardAccountLinks(db),
      balanceAdjuster: createBalanceAdjuster(db),
      installments: createCardInstallmentDebts(db),
    }),
    createBudgetRoutes({ db, logger }),
    createCategoryRoutes({ db, logger, usage: categoryUsage }),
    createCreditCardRoutes({
      db,
      logger,
      activity: createAccountMovements(db),
      expenses: createExpenseRecorder(db, logger, { expenseSaved }),
      purchases: createCardPurchases(db),
      cardExpenses: createCardExpenses(db),
      credits: createCardCreditRecorder(db),
      cardPayments: createCardPayments(db),
      paymentRecorder: createStatementPaymentRecorder(db, logger),
      categories: createExpenseCategoryGuard(db),
      writeLimit: createInstallmentWriteLimit(db, logger),
    }),
    createDashboardRoutes({ db, logger }),
    createDataExportRoutes({ db, logger }),
    createExchangeRateRoutes({ db }),
    createGoalRoutes({ db, logger, movements: createAccountMovements(db) }),
    createGroupRoutes({ db, logger, renderNoticeText: renderGroupNoticeText }),
    createInvestmentsRoutes({ db, logger }),
    createMovementRoutes({ db, logger, expenseSaved }),
    createNoticesRoutes({ db, logger }),
    createPushRoutes({ db, logger, publicKey: env.VAPID_PUBLIC_KEY }),
    createRecurringRoutes({
      db,
      logger,
      expenses: createRecurringExpenseRecorder(db, logger, { expenseSaved }),
    }),
    createReportRoutes({ db, logger }),
    createTagRoutes({ db }),
  ],
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'api listening');
});

// Loaded only when enabled, so an API without the jobs never loads their providers.
const jobs = workerEnv
  ? (await import('./background-jobs')).startBackgroundJobs({ db, env: workerEnv, logger })
  : undefined;

const shutdown = createShutdown({
  name: 'api',
  logger,
  close: async () => {
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
      jobs?.stop(),
    ]);
    await pool.end();
  },
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
