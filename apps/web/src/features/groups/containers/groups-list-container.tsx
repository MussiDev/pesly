'use client';

import type { GroupResponse } from '@pesly/shared';
import { useEffect, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { GroupsList, type GroupGlance } from '../components/groups-list';
import { GroupsLoadStateView, type GroupsLoadState } from '../components/groups-load-state';
import { buildBalanceView } from '../settlements/balance-view';

type ScreenState = GroupsLoadState | { kind: 'ready'; groups: GroupResponse[] };

/** Two requests a group: past this many, the rows show the member count alone. */
const GLANCE_LIMIT = 12;

/** The groups list screen. Online only: nothing is kept on the device. */
export function GroupsListContainer() {
  const api = useApiClient();
  const router = useRouter();
  const [state, setState] = useState<ScreenState>({ kind: 'loading' });
  const [glances, setGlances] = useState<Record<string, GroupGlance>>({});
  const [partial, setPartial] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // Extra detail for a row: when it fails, the row stays with its name and member count.
    const loadGlance = async (groupId: string) => {
      const [group, balances] = await Promise.all([
        api.getGroup(groupId),
        api.getGroupBalances(groupId),
      ]);
      if (!active) return;
      if (!group.ok || !balances.ok) {
        setPartial(true);
        return;
      }
      const { members, selfMemberId } = group.data;
      const glance: GroupGlance = {
        members: members
          .filter((member) => member.id !== selfMemberId)
          .map(({ id, displayName }) => ({ id, name: displayName })),
        balances: buildBalanceView(balances.data, group.data, selfMemberId).map((view) => ({
          currency: view.currency,
          balance: view.rows.find((row) => row.isSelf)?.balance ?? 0n,
        })),
      };
      setGlances((current) => ({ ...current, [groupId]: glance }));
    };
    void api.listGroups().then((result) => {
      if (!active) return;
      if (result.ok) {
        setState({ kind: 'ready', groups: result.data });
        setPartial(result.data.length > GLANCE_LIMIT);
        for (const group of result.data.slice(0, GLANCE_LIMIT)) void loadGlance(group.id);
      } else if (result.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else setState({ kind: 'failed', error: result.messageKey });
    });
    return () => {
      active = false;
    };
  }, [api, router, attempt]);

  if (state.kind !== 'ready') {
    return (
      <GroupsLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setAttempt((current) => current + 1);
        }}
      />
    );
  }
  return <GroupsList groups={state.groups} glances={glances} partial={partial} />;
}
