import { sql } from 'drizzle-orm';
import { isIanaTimeZone, PUSH_MAX_ATTEMPTS as MAX_ATTEMPTS, type NoticeKind } from '@pesly/shared';
import type { Database } from '../../../shared/db/client';
import type {
  DueDelivery,
  PushDeliveryFinalStatus,
  PushDeliveryQueue,
} from '../../application/ports/push-delivery-queue';

export const LEASE_SECONDS = 120;
const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';
const FINAL_STATUSES: readonly string[] = ['sent', 'failed', 'skipped'];

interface ClaimedRow extends Record<string, unknown> {
  id: string;
  attempts: number;
  notice_id: string;
  kind: NoticeKind;
  text: string;
  due_date: string;
  read_at: Date | null;
  notice_created_at: Date | string;
  notice_owner_id: string;
  group_id: string | null;
  payment_id: string;
  language: 'es' | 'en';
  time_zone: string;
  recurring: boolean;
  cards: boolean;
  groups: boolean;
  active_from: number | null;
  active_to: number | null;
  subscription_id: string;
  subscription_owner_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export class DrizzlePushDeliveryQueue implements PushDeliveryQueue {
  constructor(private readonly db: Database) {}

  async claimDue(now: Date, limit: number): Promise<DueDelivery[]> {
    const at = now.toISOString();
    // A delivery whose fifth attempt never got marked is final: it must not be claimed a sixth time.
    await this.db.execute(sql`
      update push_deliveries
      set status = 'failed', lease_until = null, updated_at = ${at}::timestamptz
      where status = 'pending' and attempts >= ${MAX_ATTEMPTS}
        and lease_until is not null and lease_until <= ${at}::timestamptz`);

    const result = await this.db.execute<ClaimedRow>(sql`
      with due as (
        select id from push_deliveries
        where status = 'pending'
          and next_attempt_at <= ${at}::timestamptz
          and (lease_until is null or lease_until <= ${at}::timestamptz)
        order by next_attempt_at, id
        limit ${limit}
        for update skip locked
      ), claimed as (
        update push_deliveries d
        set attempts = d.attempts + 1,
            lease_until = ${at}::timestamptz + make_interval(secs => ${LEASE_SECONDS}),
            updated_at = ${at}::timestamptz
        from due
        where d.id = due.id
        returning d.id, d.attempts, d.notice_id, d.subscription_id, d.next_attempt_at
      )
      select c.id, c.attempts, c.notice_id, n.kind, n.text, n.due_date::text as due_date,
             n.read_at, n.created_at as notice_created_at, n.owner_id as notice_owner_id, n.group_id,
             n.payment_id,
             u.language, u.time_zone,
             coalesce(p.recurring, true) as recurring, coalesce(p.cards, true) as cards,
             coalesce(p.groups, true) as groups, p.active_from, p.active_to,
             c.subscription_id, s.user_id as subscription_owner_id, s.endpoint, s.p256dh, s.auth
      from claimed c
      join notices n on n.id = c.notice_id
      join push_subscriptions s on s.id = c.subscription_id
      join users u on u.id = n.owner_id
      left join notification_preferences p on p.user_id = n.owner_id
      order by c.next_attempt_at, c.id`);

    return result.rows.map((row) => ({
      id: row.id,
      attempts: row.attempts,
      noticeId: row.notice_id,
      noticeKind: row.kind,
      noticeText: row.text,
      dueDate: row.due_date,
      readAt: row.read_at,
      noticeCreatedAt: new Date(row.notice_created_at),
      noticeOwnerId: row.notice_owner_id,
      noticeGroupId: row.group_id,
      noticeSubjectId: row.payment_id,
      ownerLanguage: row.language,
      // Registration can have stored a zone `Intl` does not list.
      ownerTimeZone: isIanaTimeZone(row.time_zone) ? row.time_zone : DEFAULT_TIME_ZONE,
      ownerPreferences: {
        recurring: row.recurring,
        cards: row.cards,
        groups: row.groups,
        activeHours:
          row.active_from === null || row.active_to === null
            ? null
            : { from: row.active_from, to: row.active_to },
      },
      subscriptionId: row.subscription_id,
      subscriptionOwnerId: row.subscription_owner_id,
      pushUrl: row.endpoint,
      p256dh: row.p256dh,
      auth: row.auth,
    }));
  }

  async confirmOwnership(row: DueDelivery, now: Date): Promise<boolean> {
    const at = now.toISOString();
    const result = await this.db.execute(sql`
      update push_deliveries d
      set lease_until = ${at}::timestamptz + make_interval(secs => ${LEASE_SECONDS}),
          updated_at = ${at}::timestamptz
      from push_subscriptions s, notices n
      where d.id = ${row.id}::uuid and d.status = 'pending'
        and s.id = d.subscription_id and n.id = d.notice_id
        and s.user_id = n.owner_id and s.endpoint = ${row.pushUrl}`);
    return (result.rowCount ?? 0) > 0;
  }

  async mark(id: string, status: PushDeliveryFinalStatus, now: Date): Promise<boolean> {
    if (!FINAL_STATUSES.includes(status)) {
      throw new Error('A delivery can only be marked sent, failed or skipped');
    }
    const at = now.toISOString();
    const result = await this.db.execute(sql`
      update push_deliveries
      set status = ${status}, lease_until = null, updated_at = ${at}::timestamptz,
          sent_at = case when ${status} = 'sent' then ${at}::timestamptz else sent_at end
      where id = ${id}::uuid and status = 'pending'`);
    return (result.rowCount ?? 0) > 0;
  }

  async reschedule(id: string, nextAttemptAt: Date, now: Date): Promise<boolean> {
    const result = await this.db.execute(sql`
      update push_deliveries
      set next_attempt_at = ${nextAttemptAt.toISOString()}::timestamptz, lease_until = null,
          updated_at = ${now.toISOString()}::timestamptz
      where id = ${id}::uuid and status = 'pending'`);
    return (result.rowCount ?? 0) > 0;
  }

  async hold(id: string, until: Date, now: Date): Promise<boolean> {
    const result = await this.db.execute(sql`
      update push_deliveries
      set next_attempt_at = ${until.toISOString()}::timestamptz, lease_until = null,
          attempts = greatest(attempts - 1, 0), updated_at = ${now.toISOString()}::timestamptz
      where id = ${id}::uuid and status = 'pending'`);
    return (result.rowCount ?? 0) > 0;
  }

  async deleteSubscription(subscriptionId: string): Promise<void> {
    await this.db.execute(sql`delete from push_subscriptions where id = ${subscriptionId}::uuid`);
  }

  async purgeDone(cutoff: Date): Promise<number> {
    const result = await this.db.execute(sql`
      delete from push_deliveries
      where status <> 'pending' and updated_at < ${cutoff.toISOString()}::timestamptz`);
    return result.rowCount ?? 0;
  }
}
