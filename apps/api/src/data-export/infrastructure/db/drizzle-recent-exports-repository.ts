import {
  DATA_EXPORT_SECTIONS,
  RECENT_DATA_EXPORTS_LIMIT,
  type RecentDataExport,
  type RecordDataExportRequest,
} from '@pesly/shared';
import { and, desc, notInArray } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { RecentExportsRepository } from '../../application/recent-exports';
import { dataExports } from './schema';

const NEWEST_FIRST = [desc(dataExports.createdAt), dataExports.id] as const;

export class DrizzleRecentExportsRepository implements RecentExportsRepository {
  constructor(private readonly db: Database) {}

  add(scope: AccessScope<'write'>, taken: RecordDataExportRequest): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.insert(dataExports).values({
        ownerId: scope.userId,
        fromDate: taken.from,
        toDate: taken.to,
        sections: taken.sections,
        format: taken.format,
      });
      const owned = scopedTo(scope, { owner: dataExports.ownerId });
      const kept = tx
        .select({ id: dataExports.id })
        .from(dataExports)
        .where(owned)
        .orderBy(...NEWEST_FIRST)
        .limit(RECENT_DATA_EXPORTS_LIMIT);
      await tx.delete(dataExports).where(and(owned, notInArray(dataExports.id, kept)));
    });
  }

  async list(scope: AccessScope): Promise<RecentDataExport[]> {
    const rows = await this.db
      .select()
      .from(dataExports)
      .where(scopedTo(scope, { owner: dataExports.ownerId }))
      .orderBy(...NEWEST_FIRST)
      .limit(RECENT_DATA_EXPORTS_LIMIT);
    return rows.map((row) => ({
      id: row.id,
      from: row.fromDate,
      to: row.toDate,
      sections: DATA_EXPORT_SECTIONS.filter((section) => row.sections.includes(section)),
      format: row.format,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
