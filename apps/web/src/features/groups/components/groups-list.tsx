'use client';

import { ACCOUNT_CURRENCIES, sumExact, type GroupResponse } from '@pesly/shared';
import { useState } from 'react';
import { ChevronRight, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CreateLink } from '@/components/ui/create-link';
import { EmptyState } from '@/components/ui/empty-state';
import { HeroCard } from '@/components/ui/hero-card';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { MemberAvatar, MemberAvatarStack } from './member-avatar';
import type { OwnBalanceLine } from './own-balance-summary';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

/** What a row adds once it is known: the other members and the caller's balance per currency. */
export interface GroupGlance {
  members: readonly { id: string; name: string | null }[];
  balances: readonly OwnBalanceLine[];
}

interface GroupsListProps {
  groups: readonly GroupResponse[];
  /** By group id; a group without one shows its name and member count. */
  glances?: Readonly<Record<string, GroupGlance>>;
  /** The balance of some group will not come: a total would leave it out, so none is shown. */
  partial?: boolean;
}

/** Every group of the user as a card: who is in it and where the caller stands. */
export function GroupsList({ groups, glances = {}, partial = true }: GroupsListProps) {
  const t = useTranslations('groups.list');
  const labels = useTranslations('fynix');
  const [filter, setFilter] = useState('groupsAll');
  const shown = groups.filter((group) => {
    if (filter === 'groupsAll') return true;
    const glance = glances[group.id];
    return glance && glance.balances.some((row) => row.balance !== 0n) === (filter === 'pending');
  });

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
    <div className="grid min-w-0 gap-6">
      {partial ? null : (
        <GroupsHero
          balances={
            groups.every((group) => glances[group.id] !== undefined)
              ? groups.flatMap((group) => glances[group.id]?.balances ?? [])
              : undefined
          }
        />
      )}
      {groups.length > 1 && groups.every((g) => glances[g.id]) ? (
        <select
          className="min-h-11 justify-self-end rounded-lg border bg-card px-3"
          aria-label={t('label')}
          value={filter}
          onChange={(event) => {
            setFilter(event.currentTarget.value);
          }}
        >
          {['groupsAll', 'pending', 'settled'].map((value) => (
            <option key={value} value={value}>
              {labels(value)}
            </option>
          ))}
        </select>
      ) : null}
      {shown.length === 0 ? <p role="status">{labels('empty')}</p> : null}
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label={t('label')}>
        {shown.map((group) => (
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
    </div>
  );
}

/** What everyone owes the person and what they owe, over all their groups; never netted. */
function GroupsHero({ balances }: { balances: readonly OwnBalanceLine[] | undefined }) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.list.hero');
  const locale = useLocale() === 'en' ? 'en' : 'es';
  const totalsOf = (sign: 1 | -1) =>
    ACCOUNT_CURRENCIES.flatMap((currency) => {
      const total = sumExact(
        (balances ?? [])
          .filter((line) => line.currency === currency && (sign === 1) === line.balance > 0n)
          .map((line) => (line.balance < 0n ? -line.balance : line.balance)),
      );
      return total === 0n ? [] : [formatMoney(total, currency, locale)];
    });
  if (balances === undefined) {
    return <HeroCard label={t('label')} title={t('owed')} figures={['…']} />;
  }
  const zero = formatMoney(0n, 'ARS', locale);
  const owed = totalsOf(1);
  const owes = totalsOf(-1);
  return (
    <HeroCard
      label={t('label')}
      title={t('owed')}
      figures={owed.length === 0 ? [zero] : owed}
      rows={[{ label: t('owes'), values: owes.length === 0 ? [zero] : owes }]}
    />
  );
}

function GroupCardBody({
  group,
  glance,
}: {
  group: GroupResponse;
  glance: GroupGlance | undefined;
}) {
  const formatMoney = useMoneyFormatter();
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
