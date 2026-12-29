import { SESSION_POINTER_KEY } from './local-store/session-pointer';

/**
 * Whether the site root should open the app instead of the public landing. Only a hint: the shell
 * still asks the API for the session and sends a visitor without one to sign-in.
 */
const EXPECTED_SESSION_KEY = 'pesly.expectSession';
/** `start_url` of the installed app carries it (see `app/manifest.ts`). */
const INSTALLED_SOURCE = 'source=pwa';
const STANDALONE_QUERY = '(display-mode: standalone)';

/** Called right before a sign-in lands on the root, when nothing is stored on the device yet. */
export function expectSession(): void {
  try {
    sessionStorage.setItem(EXPECTED_SESSION_KEY, '1');
  } catch {
    // Blocked storage: the root shows the landing until the API confirms the session.
  }
}

/** The mark is good for one arrival, so a cancelled sign-in does not hide the landing for good. */
export function clearExpectedSession(): void {
  try {
    sessionStorage.removeItem(EXPECTED_SESSION_KEY);
  } catch {
    // Nothing was stored.
  }
}

function hasStoredMark(): boolean {
  try {
    return (
      localStorage.getItem(SESSION_POINTER_KEY) !== null ||
      sessionStorage.getItem(EXPECTED_SESSION_KEY) !== null
    );
  } catch {
    return false;
  }
}

function isInstalledApp(): boolean {
  return (
    window.location.search.includes(INSTALLED_SOURCE) ||
    // Missing in some test and embedded environments.
    (typeof window.matchMedia === 'function' && window.matchMedia(STANDALONE_QUERY).matches)
  );
}

export function readEntryHint(): boolean {
  return hasStoredMark() || isInstalledApp();
}

/**
 * The same rules before first paint, so someone with a session never sees the landing flash by.
 * A constant string: it is rendered inline under the CSP nonce, so nothing variable may enter it.
 */
export const ENTRY_SCRIPT = `(function(){var a=false;try{a=localStorage.getItem("${SESSION_POINTER_KEY}")!==null||sessionStorage.getItem("${EXPECTED_SESSION_KEY}")!==null}catch(e){}try{a=a||location.search.indexOf("${INSTALLED_SOURCE}")>-1||matchMedia("${STANDALONE_QUERY}").matches}catch(e){}if(a)document.documentElement.dataset.entry="app"})()`;
