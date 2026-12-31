'use client';

import type { DeviceSession } from '@pesly/shared';
import { CircleCheck, Monitor, Smartphone } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { IconTile } from '@/components/ui/icon-tile';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { Skeleton } from '@/components/ui/skeleton';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ApiErrorKey } from '@/lib/api-client';
import { describeUserAgent } from '@/lib/describe-user-agent';
import { useLoadErrorText } from '@/lib/use-load-error-text';

export type DeviceSessionsState =
  | { kind: 'loading' }
  | { kind: 'failed'; error: ApiErrorKey }
  | { kind: 'ready'; sessions: readonly DeviceSession[] };

export interface DeviceSessionsProps {
  state: DeviceSessionsState;
  pending: boolean;
  notice?: 'ended' | 'othersEnded' | undefined;
  error?: ApiErrorKey | undefined;
  onEnd: (id: string) => void;
  onEndOthers: () => void;
  onRetry: () => void;
}

/** Where the account is open, and how to close it there. */
export function DeviceSessions({
  state,
  pending,
  notice,
  error,
  onEnd,
  onEndOthers,
  onRetry,
}: DeviceSessionsProps) {
  const t = useTranslations('security.sessions');
  const tApp = useTranslations('app');
  const tUi = useTranslations('ui');
  const format = useFormatter();
  const loadErrorText = useLoadErrorText();
  const when = (instant: string) =>
    format.dateTime(new Date(instant), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Panel title={t('title')} description={t('description')}>
      {notice ? (
        <Alert variant="success" role="status">
          <CircleCheck aria-hidden />
          <AlertDescription>{t(notice)}</AlertDescription>
        </Alert>
      ) : null}
      <FormAlert error={error} />
      {state.kind === 'loading' ? (
        <div role="status" aria-busy="true" className="grid gap-3">
          <span className="sr-only">{tApp('loading')}</span>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : null}
      {state.kind === 'failed' ? (
        <ErrorState
          title={tUi('error.title')}
          description={loadErrorText(state.error)}
          retryLabel={tApp('retry')}
          onRetry={onRetry}
        />
      ) : null}
      {state.kind === 'ready' ? (
        <>
          <ul aria-label={t('title')} className="divide-y divide-border/70">
            {state.sessions.map((session) => {
              const known = describeUserAgent(session.userAgent);
              const device = known
                ? t('device', { browser: known.browser, system: known.system })
                : t('unknown');
              return (
                <ListRow
                  as="li"
                  key={session.id}
                  leading={<IconTile>{known?.mobile ? <Smartphone /> : <Monitor />}</IconTile>}
                  title={device}
                  wrapDescription
                  description={
                    <>
                      <span className="block">
                        {t('lastUsed', { date: when(session.lastUsedAt) })}
                      </span>
                      <span className="block">
                        {t('signedIn', { date: when(session.signedInAt) })}
                      </span>
                    </>
                  }
                  trailing={
                    session.current ? (
                      <Badge variant="success">{t('current')}</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        aria-label={t('endOf', { device })}
                        onClick={() => {
                          onEnd(session.id);
                        }}
                      >
                        {t('end')}
                      </Button>
                    )
                  }
                />
              );
            })}
          </ul>
          {state.sessions.some((session) => !session.current) ? (
            <Button variant="outline" disabled={pending} onClick={onEndOthers}>
              {t('endOthers')}
            </Button>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
