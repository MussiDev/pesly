import type { RouterFactory } from '../app';
import type { Database } from '../shared/db/client';
import type { Logger } from '../shared/logging/logger';
import { ExportMyData } from './application/export-my-data';
import type { Clock } from './application/ports/clock';
import { SystemClock } from './infrastructure/clock/system-clock';
import { DrizzleDataExportReader } from './infrastructure/db/drizzle-data-export-reader';
import { createDataExportRouter } from './infrastructure/http/data-export-routes';

export type { Clock as DataExportClock } from './application/ports/clock';

export interface DataExportRoutesOptions {
  db: Database;
  logger: Logger;
  /** Tests pin "today" with it. */
  clock?: Clock;
}

export function createDataExportRoutes({
  db,
  logger,
  clock,
}: DataExportRoutesOptions): RouterFactory {
  const exportMyData = new ExportMyData(
    new DrizzleDataExportReader(db),
    clock ?? new SystemClock(),
  );
  return createDataExportRouter({ logger, exportMyData });
}
