'use client';

import type { GroupMemberResponse } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ApiFailure } from '@/lib/api-client';
import { MemberAvatar } from './member-avatar';
import { GroupIssue } from './group-issue';

interface MemberRowProps {
  member: GroupMemberResponse;
  /** The caller's own row: they leave the group, nobody removes themselves. */
  isSelf?: boolean;
  /** Whether the promote and remove controls render at all (the caller is an admin). */
  canAdmin: boolean;
  busy: boolean;
  issue?: ApiFailure;
  onPromote: (memberId: string) => void;
  onRemove: (memberId: string) => void;
}

/** One current member: name, role, whether they have no account yet, and the admin controls. */
export function MemberRow({
  member,
  isSelf = false,
  canAdmin,
  busy,
  issue,
  onPromote,
  onRemove,
}: MemberRowProps) {
  const t = useTranslations('groups.detail');
  const name = member.displayName ?? t('unnamed');

  return (
    <li className="grid grid-cols-1 gap-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MemberAvatar id={member.id} name={name} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-small font-semibold break-words">{name}</span>
          <span className="flex flex-wrap gap-x-2 text-caption text-muted-foreground">
            {isSelf ? <span className="font-medium">{t('you')}</span> : null}
            <span>{t(`roles.${member.role}`)}</span>
            {member.isGhost ? <span>{t('ghost')}</span> : null}
          </span>
        </div>
        {canAdmin && !isSelf ? (
          <div className="flex flex-wrap gap-1">
            {/* Someone without an account cannot run the group yet. */}
            {member.role === 'admin' || member.isGhost ? null : (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={t('actions.promoteLabel', { name })}
                onClick={() => {
                  onPromote(member.id);
                }}
              >
                {t('actions.promote')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label={t('actions.removeLabel', { name })}
              onClick={() => {
                onRemove(member.id);
              }}
            >
              {t('actions.remove')}
            </Button>
          </div>
        ) : null}
      </div>
      {issue ? <GroupIssue failure={issue} /> : null}
    </li>
  );
}
