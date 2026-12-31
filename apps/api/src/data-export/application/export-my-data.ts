import type { AccessScope } from '../../shared/access';
import type { ExportData, ExportWindow } from '../domain/export-data';
import { windowOfPeriod, type ExportPeriod } from '../domain/export-window';
import type { Clock } from './ports/clock';
import type { DataExportReader } from './ports/data-export-reader';

export interface ExportResult {
  generatedAt: Date;
  window: ExportWindow;
  data: ExportData;
}

/** FEAT-018: everything of the user's that explains their spending of the last months. */
export class ExportMyData {
  constructor(
    private readonly reader: DataExportReader,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, period: ExportPeriod): Promise<ExportResult> {
    const generatedAt = this.clock.now();
    const timeZone = await this.reader.timeZoneOf(scope);
    const window = windowOfPeriod(generatedAt, timeZone, period);
    const data = await this.reader.read(scope, window);
    return { generatedAt, window, data };
  }
}
