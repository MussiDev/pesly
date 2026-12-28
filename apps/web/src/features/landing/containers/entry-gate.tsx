'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AuthenticatedShellContainer } from '@/features/shell/containers/authenticated-shell-container';
import { usePathname } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api-client-provider';
import { clearExpectedSession, readEntryHint } from '@/lib/entry-hint';

const PublicVisitContext = createContext(false);

/** The hint is read at render time; nothing needs to be told when it changes. */
const subscribe = () => () => undefined;

/**
 * The root address serves two people. A visitor without a session gets the page bare, so the public
 * landing is in the server's HTML; everyone else gets the authenticated shell, as on any other route.
 */
export function EntryGate({ children }: { children: ReactNode }) {
  const api = useApiClient();
  // `null` outside Next.js (unit tests), where no route counts as the root.
  const atRoot = (usePathname() as string | null) === '/';
  const hinted = useSyncExternalStore(subscribe, readEntryHint, () => false);
  const [entered, setEntered] = useState(false);
  const inApp = entered || hinted || !atRoot;
  // Latched: a sign-out wipes the hint and must not swap the shell away under its own feet.
  if (inApp && !entered) setEntered(true);

  useEffect(() => {
    if (inApp) {
      clearExpectedSession();
      return;
    }
    if (readEntryHint()) return;
    delete document.documentElement.dataset.entry;
    // A session this device knows nothing about yet (cookies kept, storage cleared).
    let active = true;
    void api.getSession().then((result) => {
      if (active && result.ok) setEntered(true);
    });
    return () => {
      active = false;
    };
  }, [api, inApp]);

  if (!inApp) {
    return <PublicVisitContext.Provider value={true}>{children}</PublicVisitContext.Provider>;
  }
  return <AuthenticatedShellContainer>{children}</AuthenticatedShellContainer>;
}

export function HomeEntry({ landing, children }: { landing: ReactNode; children: ReactNode }) {
  return useContext(PublicVisitContext) ? landing : children;
}
