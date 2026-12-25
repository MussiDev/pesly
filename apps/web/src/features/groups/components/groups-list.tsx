'use client';

import type { GroupResponse } from '@pesly/shared';
import { ChevronRight, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';
import { Link } from '@/i18n/navigation';
import { formatMoney } from '@/lib/format-amount';
import { cn } from '@/lib/utils';
import { MemberAvatar, MemberAvatarStack } from './member-avatar';
import type { OwnBalanceLine } from './own-balance-summary';

/** What a row adds once it is known: the other members and the caller's balance per currency. */
export interface GroupGlance {
  members: readonly { id: string; name: string | null }[];
  balances: readonly OwnBalanceLine[];
}

interface GroupsListProps {
  groups: readonly GroupResponse[];
  /** By group id; a group without one shows its name and member count. */
  glances?: Readonly<Record<string, GroupGlance>>;
}

/** Every group of the user as a card: who is in it and where the caller stands. */
export function GroupsList({ groups, glances = {} }: GroupsListProps) {
  const t = useTranslations('groups.list');

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title={t('empty.title')}
        description={t('empty.joinHint')}
        action={<CreateLink href="/groups/new">{t('create')}</CreateLink>}
      />
    );
  }

  return (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label={t('label')}>
      {groups.map((group) => (
        <li key={group.id} className="min-w-0">
          <Link
            href={`/groups/${encodeURIComponent(group.id)}`}
            className="grid gap-3 rounded-card bg-card p-4 transition-colors outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <GroupCardBody group={group} glance={glances[group.id]} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function GroupCardBody({
  group,
  glance,
}: {
  group: GroupResponse;
  glance: GroupGlance | undefined;
}) {
  const t = useTranslations('groups.list');
  const tDetail = useTranslations('groups.detail');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const members = (glance?.members ?? []).map(({ id, name }) => ({
    id,
    name: name ?? tDetail('unnamed'),
  }));
  const pending = glance?.balances.filter((line) => line.balance !== 0n) ?? [];

  return (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <MemberAvatar id={group.id} name={group.name} size="lg" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="line-clamp-2 text-body font-semibold break-words">{group.name}</span>
          <span className="text-caption text-muted-foreground">
            {t('members', { count: group.memberCount })}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </span>
      {/* The room is kept while the balance loads, so the cards below do not move. */}
      <span className="flex min-h-12 min-w-0 items-center justify-between gap-3 border-t border-border/70 pt-3">
        {glance === undefined ? null : (
          <>
            <span className="grid min-w-0 gap-0.5">
              {pending.length === 0 ? (
                <span className="text-small text-muted-foreground">
                  {tDetail('ownBalance.settled')}
                </span>
              ) : (
                pending.map(({ currency, balance }) => (
                  <span
                    key={currency}
                    className={cn(
                      'text-small font-bold break-words tabular-nums',
                      balance < 0n ? 'text-destructive' : 'text-success',
                    )}
                  >
                    {tDetail(balance < 0n ? 'ownBalance.owes' : 'ownBalance.owed', {
                      amount: formatMoney(balance < 0n ? -balance : balance, currency, language),
                    })}
                  </span>
                ))
              )}
            </span>
            <MemberAvatarStack members={members} />
          </>
        )}
      </span>
    </>
  );
}
