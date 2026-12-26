import {
  DolarapiRateProvider,
  FakeRateProvider,
  createRatesSyncJob,
  type RateProvider,
} from './exchange-rates';
import { createAutomaticDebitJob, createStatementReminderJob } from './credit-cards/jobs';
import { createEmailTransport, createEmailWorker } from './identity';
import {
  CoingeckoPriceProvider,
  FakePriceProvider,
  createInvestmentsJobs,
  type PriceProvider,
} from './investments/jobs';
import { createAutomaticDebitRecorder } from './movements/infrastructure/credit-cards/drizzle-automatic-debit-recorder';
import { createCardPayments } from './movements/infrastructure/credit-cards/drizzle-card-payments';
import { createCardPurchases } from './movements/infrastructure/credit-cards/drizzle-card-purchases';
import {
  createNoticePublisher,
  createStatementReminderPublisher,
  renderBudgetAlertText,
} from './notices';
import { createBudgetAlertListener } from './budgets';
import { BestEffortExpenseSavedHook } from './movements/application/best-effort-expense-saved';
import { createRecurringExpenseRecorder } from './movements/infrastructure/recurring/drizzle-recurring-expense-recorder';
import { createPushJob, createPushProvider } from './push/jobs';
import { createRecurringJobs } from './recurring/jobs';
import type { WorkerEnv } from './shared/config/env';
import type { Database } from './shared/db/client';
import type { Logger } from './shared/logging/logger';

export interface BackgroundJobsOptions {
  db: Database;
  env: WorkerEnv;
  logger: Logger;
}

export interface BackgroundJobs {
  /** Resolves once every pass in progress has finished; the pool must stay open until then. */
  stop: () => Promise<void>;
}

/**
 * Starts every background job: delivers the PostgreSQL outbox through the transport named by
 * EMAIL_PROVIDER, refreshes the exchange rates through the provider named by RATE_PROVIDER and the
 * crypto prices through the one named by PRICE_PROVIDER, takes the daily portfolio snapshots,
 * records the recurring payments that are due, the automatic debits of credit card statements and
 * the statement due-date reminders, and delivers the pushes. Any number of processes may run them;
 * row locks keep them from sending an email twice and the refresh claims keep each provider to one
 * call per hour.
 */
export function startBackgroundJobs({ db, env, logger }: BackgroundJobsOptions): BackgroundJobs {
  const worker = createEmailWorker({
    db,
    env,
    logger,
    transport: createEmailTransport(env, logger),
  });

  const rateProvider: RateProvider =
    env.RATE_PROVIDER === 'fake'
      ? new FakeRateProvider()
      : new DolarapiRateProvider({ baseUrl: env.DOLARAPI_BASE_URL });
  const ratesJob = createRatesSyncJob({ db, provider: rateProvider, logger });

  const priceProvider: PriceProvider =
    env.PRICE_PROVIDER === 'fake'
      ? new FakePriceProvider()
      : new CoingeckoPriceProvider({
          baseUrl: env.COINGECKO_BASE_URL,
          apiKey: env.COINGECKO_API_KEY,
        });
  const investmentsJobs = createInvestmentsJobs({ db, provider: priceProvider, logger });
  if (env.PRICE_PROVIDER === 'coingecko' && !env.COINGECKO_API_KEY) {
    logger.info('crypto prices run without COINGECKO_API_KEY, on the public rate limit');
  }

  // Automatic recurring recordings also evaluate budget alerts (DISC-001-06d), best effort.
  const expenseSaved = new BestEffortExpenseSavedHook(
    createBudgetAlertListener(db, { renderText: renderBudgetAlertText }),
    (failure) => {
      logger.error(failure, 'budget alert evaluation failed');
    },
  );

  const recurringJobs = createRecurringJobs({
    db,
    logger,
    recorder: createRecurringExpenseRecorder(db, logger, { expenseSaved }),
    notices: createNoticePublisher(db),
    intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS,
  });

  const cardPayments = createCardPayments(db);
  const cardPurchases = createCardPurchases(db);

  const automaticDebitJob = createAutomaticDebitJob({
    db,
    logger,
    recorder: createAutomaticDebitRecorder(db),
    cardPayments,
    purchases: cardPurchases,
    intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS,
  });

  const statementReminderJob = createStatementReminderJob({
    db,
    logger,
    publisher: createStatementReminderPublisher(db),
    cardPayments,
    purchases: cardPurchases,
    intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS,
  });

  const pushJob = createPushJob({
    db,
    logger,
    provider: createPushProvider(env),
    intervalSeconds: env.PUSH_JOB_INTERVAL_SECONDS,
  });

  worker.start();
  logger.info({ provider: env.EMAIL_PROVIDER }, 'email worker started');
  ratesJob.start();
  logger.info({ provider: env.RATE_PROVIDER }, 'rates sync started');
  investmentsJobs.start();
  logger.info({ provider: env.PRICE_PROVIDER }, 'price sync started');
  logger.info('snapshot job started');
  recurringJobs.start();
  logger.info(
    { intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS },
    'recurring payments job started',
  );
  automaticDebitJob.start();
  logger.info(
    { intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS },
    'automatic debit job started',
  );
  statementReminderJob.start();
  logger.info(
    { intervalSeconds: env.RECURRING_JOB_INTERVAL_SECONDS },
    'statement reminder job started',
  );
  pushJob.start();
  logger.info(
    { provider: env.PUSH_PROVIDER, intervalSeconds: env.PUSH_JOB_INTERVAL_SECONDS },
    'push job started',
  );

  return {
    stop: async () => {
      await Promise.all([
        worker.stop(),
        ratesJob.stop(),
        investmentsJobs.stop(),
        recurringJobs.stop(),
        automaticDebitJob.stop(),
        statementReminderJob.stop(),
        pushJob.stop(),
      ]);
    },
  };
}
