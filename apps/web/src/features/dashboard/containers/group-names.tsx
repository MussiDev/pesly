'use client';

import type { GroupResponse } from '@pesly/shared';
import { UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { IconTile } from '@/components/ui/icon-tile';
import { ListRow } from '@/components/ui/list-row';
import { Remote } from '@/components/ui/remote';
import { Link } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';

/** What fits beside the balances; the rest is one press away. */
const SHOWN = 3;

/** The person's groups by name, inside the card that says what is owed. */
export function GroupNames() {
  const api = useApiClient();
  const t = useTranslations('groups.list');
  const load = useCallback(async (): Promise<GroupResponse[] | null> => {
    const result = await api.listGroups();
    return result.ok ? result.data : null;
  }, [api]);
  return (
    <Remote load={load}>
      {(groups) => (
        <ul className="divide-y divide-border/70">
          {groups.slice(0, SHOWN).map((group) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="block rounded-xl outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ListRow
                  leading={
                    <IconTile>
                      <UsersRound />
                    </IconTile>
                  }
                  title={group.name}
                  description={t('members', { count: group.memberCount })}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Remote>
  );
}
