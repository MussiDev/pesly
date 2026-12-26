import { startBackgroundJobs } from './background-jobs';
import { parseWorkerEnv } from './shared/config/env';
import { createDatabase } from './shared/db/client';
import { createLogger } from './shared/logging/logger';
import { createShutdown } from './shared/process/graceful-shutdown';

/**
 * Standalone worker process: runs the background jobs on their own, for local development, e2e and
 * any deployment that keeps them apart from the API. Production runs them inside the API process
 * instead (EMBEDDED_WORKER, see `server.ts`).
 */
const env = parseWorkerEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL });
const { db, pool } = createDatabase(env.DATABASE_URL);
const jobs = startBackgroundJobs({ db, env, logger });

const shutdown = createShutdown({
  name: 'email worker',
  logger,
  close: async () => {
    await jobs.stop();
    await pool.end();
  },
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  shutdown('SIGINT');
});
