import type { NotificationPreferences } from '@pesly/shared';
import { sql } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { NotificationPreferencesRepository } from '../../application/manage-notification-preferences';
import { notificationPreferences } from './schema';

type Row = typeof notificationPreferences.$inferSelect;

function toPreferences(row: Row): NotificationPreferences {
  return {
    recurring: row.recurring,
    cards: row.cards,
    groups: row.groups,
    activeHours:
      row.activeFrom === null || row.activeTo === null
        ? null
        : { from: row.activeFrom, to: row.activeTo },
  };
}

export class DrizzleNotificationPreferencesRepository implements NotificationPreferencesRepository {
  constructor(private readonly db: Database) {}

  async find(scope: AccessScope): Promise<NotificationPreferences | null> {
    const [row] = await this.db
      .select()
      .from(notificationPreferences)
      .where(scopedTo(scope, { owner: notificationPreferences.userId }))
      .limit(1);
    return row ? toPreferences(row) : null;
  }

  async save(
    scope: AccessScope<'write'>,
    { activeHours, ...kinds }: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    const values = {
      ...kinds,
      activeFrom: activeHours?.from ?? null,
      activeTo: activeHours?.to ?? null,
      updatedAt: sql`now()`,
    };
    const [row] = await this.db
      .insert(notificationPreferences)
      .values({ userId: scope.userId, ...values })
      .onConflictDoUpdate({ target: notificationPreferences.userId, set: values })
      .returning();
    if (!row) throw new Error('Upsert into notification_preferences returned no row');
    return toPreferences(row);
  }
}
