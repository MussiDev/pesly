import type { AccessScope } from '../../../shared/access';
import type { ExportData, ExportWindow } from '../../domain/export-data';

/** Reads one user's data for an export; every statement is scoped to `scope` (NFR-01). */
export interface DataExportReader {
  timeZoneOf(scope: AccessScope): Promise<string>;
  read(scope: AccessScope, window: ExportWindow): Promise<ExportData>;
}
