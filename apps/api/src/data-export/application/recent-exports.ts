import type { RecentDataExport, RecordDataExportRequest } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';

export interface RecentExportsRepository {
  /** Keeps only the newest `RECENT_DATA_EXPORTS_LIMIT` of the user. */
  add(scope: AccessScope<'write'>, taken: RecordDataExportRequest): Promise<void>;
  /** The newest first. */
  list(scope: AccessScope): Promise<RecentDataExport[]>;
}

/** What the user downloaded lately: the choices only, so the same export can be made again. */
export class RecentExports {
  constructor(private readonly exports: RecentExportsRepository) {}

  record(scope: AccessScope<'write'>, taken: RecordDataExportRequest): Promise<void> {
    return this.exports.add(scope, taken);
  }

  list(scope: AccessScope): Promise<RecentDataExport[]> {
    return this.exports.list(scope);
  }
}
