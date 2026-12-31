'use client';

import { NextIntlClientProvider, useLocale } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  invitationKindOf,
  keepInvitationFromAddress,
  readPendingInvitation,
} from '@/features/groups/pending-invitation';
import { signInHref } from '@/lib/return-path';
import { userTimeZone } from '@/features/home/time-zone';
import { UnreadBadgeContainer } from '@/features/notices/containers/unread-badge-container';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { useOnlineStatus } from '@/lib/connectivity';
import { readQueueCounts } from '@/lib/local-store/device-copy';
import type { GroupQueueCounts } from '@/lib/local-store/group-queue';
import { requestPersistentStorage } from '@/lib/local-store/persistence';
import type { QueueCounts } from '@/lib/local-store/queue';
import {
  readSessionPointer,
  SESSION_POINTER_KEY,
  writeSessionPointer,
} from '@/lib/local-store/session-pointer';
import { resumePendingWipes } from '@/lib/local-store/wipe';
import { removeFromWipeMarker } from '@/lib/local-store/wipe-marker';
import { requestShellWarmup } from '@/lib/service-worker/warmup';
import { readGroupQueueCounts } from '@/lib/sync/group-queue-counts';
import { onMovementQueued, onQueueChanged, onSyncFinished } from '@/lib/sync/sync-events';
import { cancelSyncRetry, syncMovementQueue } from '@/lib/sync/sync-queue';
import { onTimeZoneChanged } from '@/lib/time-zone-events';
import { AuthenticatedShell, type ShellState } from '../components/authenticated-shell';
import { SignOutConfirmation } from '../components/sign-out-confirmation';
import { StorageWarning } from '../components/storage-warning';
import { SyncStatus } from '../components/sync-status';
import { useSignOut } from '../use-sign-out';

/**
 * Guards the authenticated area. The session is checked client-side against the API (no Server
 * Component touches credentials): no session → sign-in; unverified email → "check your email"
 * (AC-04). Any other failure (offline included) offers a retry instead of signing the user out.
 */
/** Where this device remembers that the storage warning was closed. */
const STORAGE_WARNING_DISMISSED_KEY = 'pesly.storageWarningDismissed';

/** Browser storage may be blocked (private mode): then the warning simply shows again. */
function readWarningDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_WARNING_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function forgetWarningDismissed(): void {
  try {
    window.localStorage.removeItem(STORAGE_WARNING_DISMISSED_KEY);
  } catch {
    // Blocked storage never kept the answer in the first place.
  }
}

function writeWarningDismissed(): void {
  try {
    window.localStorage.setItem(STORAGE_WARNING_DISMISSED_KEY, '1');
  } catch {
    // Blocked storage only means the warning shows again next visit; the close still applies now.
  }
}

export function AuthenticatedShellContainer({ children }: { children: ReactNode }) {
  const api = useApiClient();
  const router = useRouter();
  // Outside Next.js (unit tests) there is no pathname; nothing is marked as current then.
  const pathname = usePathname() as string | null;
  // Read through a ref so a navigation does not ask the API for the session again.
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  });
  const online = useOnlineStatus();
  const locale = useLocale();
  const [state, setState] = useState<ShellState>({ kind: 'loading' });
  // The server renders in UTC and does not know the person: their zone is set here, before any
  // screen of theirs renders, so every date reads in it.
  const [timeZone, setTimeZone] = useState<string | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [storageDenied, setStorageDenied] = useState(false);
  const [storageWarningDismissed, setStorageWarningDismissed] = useState(readWarningDismissed);
  // Who the API confirmed in this visit. The queue is only sent for this user, never for whoever the
  // pointer names, so one user's movements cannot leave under another user's session.
  const [profileName, setProfileName] = useState<string>();
  const [confirmedUser, setConfirmedUser] = useState<string | undefined>();
  const { signingOut, signOutError, confirming, requestSignOut, confirmSignOut, cancelSignOut } =
    useSignOut();
  const [queueCounts, setQueueCounts] = useState<QueueCounts>({ pending: 0, failed: 0 });
  const [groupCounts, setGroupCounts] = useState<GroupQueueCounts>({
    pending: 0,
    failed: 0,
    conflict: 0,
  });

  // A wipe an earlier visit left half way is finished first; it never throws and keeps the marker.
  useEffect(() => {
    void resumePendingWipes();
  }, []);

  useEffect(
    () =>
      onTimeZoneChanged((next) => {
        setTimeZone(userTimeZone(next));
        const pointer = readSessionPointer();
        if (pointer !== null) writeSessionPointer({ ...pointer, timeZone: next });
      }),
    [],
  );

  // Another tab signed out: its wipe removed the pointer, so this tab has no session either.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_POINTER_KEY && event.newValue === null) router.replace('/sign-in');
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, [router]);

  useEffect(() => {
    // Without a connection the app opens from what the last online visit left: the pointer names
    // a verified user and nothing else is asked of the API.
    const openFromPointer = (): boolean => {
      const pointer = readSessionPointer();
      if (pointer?.emailVerified !== true) return false;
      setTimeZone(userTimeZone(pointer.timeZone));
      setState({ kind: 'ready' });
      return true;
    };
    if (!online) {
      setConfirmedUser(undefined);
      if (!openFromPointer()) setState({ kind: 'failed', error: 'offlineNoCopy' });
      return;
    }
    let active = true;
    void api.getSession().then((result) => {
      if (!active) return;
      // An invitation link is kept before any redirect drops its fragment (P-02).
      const invitationPage = invitationKindOf(pathRef.current);
      if (!result.ok) {
        if (result.code === 'UNAUTHENTICATED') {
          keepInvitationFromAddress(invitationPage);
          router.replace(signInHref(pathRef.current ?? ''));
        } else if (result.code === 'NETWORK' && openFromPointer()) return;
        else setState({ kind: 'failed', error: result.messageKey });
        return;
      }
      // The API confirmed this user again: their database may be opened (empty) and filled again.
      removeFromWipeMarker(result.data.user.id);
      writeSessionPointer({
        userId: result.data.user.id,
        emailVerified: result.data.user.emailVerified,
        timeZone: result.data.user.timeZone,
      });
      setTimeZone(userTimeZone(result.data.user.timeZone));
      if (!result.data.user.emailVerified) {
        keepInvitationFromAddress(invitationPage);
        router.replace('/check-your-email');
      } else {
        // A waiting invitation is shown for confirmation; a link page handles its own.
        const pending = invitationPage === null ? readPendingInvitation() : null;
        if (pending !== null) router.replace(`/groups/${pending.kind}`);
        setConfirmedUser(result.data.user.id);
        setProfileName(result.data.user.displayName ?? result.data.user.email.split('@')[0]);
        setState({ kind: 'ready' });
      }
    });
    return () => {
      active = false;
    };
  }, [api, router, attempt, online]);

  // Once the session is confirmed and there is a connection, the worker is asked to keep the two
  // screens the offline flow needs. Nothing happens, and nothing breaks, without a worker.
  useEffect(() => {
    if (state.kind === 'ready' && online) void requestShellWarmup(locale);
  }, [state.kind, online, locale]);

  // The movements saved without a connection go out once the session is confirmed online, when the
  // connection returns, and when a save falls back to the queue. One pass at a time (see the queue).
  useEffect(() => {
    if (confirmedUser === undefined || !online) return;
    const run = () => {
      void syncMovementQueue(confirmedUser, api);
    };
    run();
    const stopListening = onMovementQueued(run);
    return () => {
      stopListening();
      cancelSyncRetry();
    };
  }, [confirmedUser, online, api]);

  // What waits on this device for the user it knows, offline too; read again whenever the queue
  // changes or a pass ends. A queue that cannot be read counts as empty.
  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    const read = () => {
      const userId = readSessionPointer()?.userId;
      const movements = readQueueCounts(userId).then((counts) => {
        if (live) setQueueCounts(counts);
        return counts.pending;
      });
      const groups = readGroupQueueCounts(userId).then((counts) => {
        if (live) setGroupCounts(counts);
        return counts.pending;
      });
      // Closing the warning answers for the changes waiting then, not for the next ones.
      void Promise.all([movements, groups]).then(([waiting, groupWaiting]) => {
        if (!live || waiting + groupWaiting > 0) return;
        forgetWarningDismissed();
        setStorageWarningDismissed(false);
      });
    };
    read();
    const stopQueue = onQueueChanged(read);
    const stopSync = onSyncFinished(read);
    return () => {
      live = false;
      stopQueue();
      stopSync();
    };
  }, [state.kind]);

  // Only the changes that have not left this device are at risk if the browser evicts its storage.
  const unsynced = queueCounts.pending + groupCounts.pending > 0;

  // The offline copy is only worth keeping if the browser does not evict it: ask once the shell is
  // ready and warn when the answer is no. A browser without the Storage API says nothing.
  useEffect(() => {
    if (state.kind !== 'ready') return;
    let active = true;
    void requestPersistentStorage().then((result) => {
      if (active && result === 'denied') setStorageDenied(true);
    });
    return () => {
      active = false;
    };
  }, [state.kind]);

  return (
    <AuthenticatedShell
      state={state}
      profileName={profileName}
      currentPath={pathname ?? undefined}
      signingOut={signingOut}
      signOutError={signOutError}
      onRetry={() => {
        setState({ kind: 'loading' });
        setAttempt((value) => value + 1);
      }}
      onSignOut={() => {
        void requestSignOut();
      }}
      onSearch={(query) => {
        router.push(`/movements?period=all&q=${encodeURIComponent(query)}`);
      }}
      signOutConfirmation={
        confirming !== undefined ? (
          <SignOutConfirmation
            count={confirming}
            signingOut={signingOut}
            onConfirm={() => {
              void confirmSignOut();
            }}
            onCancel={cancelSignOut}
          />
        ) : null
      }
      notices={state.kind === 'ready' ? <UnreadBadgeContainer /> : null}
      connection={{ online, pending: queueCounts.pending }}
      syncStatus={
        <SyncStatus
          pending={queueCounts.pending}
          failed={queueCounts.failed}
          groupWaiting={groupCounts.pending}
          groupFailed={groupCounts.failed}
          groupConflict={groupCounts.conflict}
        />
      }
    >
      <NextIntlClientProvider locale={locale} timeZone={timeZone}>
        {children}
      </NextIntlClientProvider>
      {/* After the content: it arrives late and must not push the screen down (NFR-03). */}
      {storageDenied && unsynced && !storageWarningDismissed ? (
        <StorageWarning
          onDismiss={() => {
            setStorageWarningDismissed(true);
            writeWarningDismissed();
          }}
        />
      ) : null}
    </AuthenticatedShell>
  );
}
