const BROWSERS: readonly (readonly [RegExp, string])[] = [
  // Most browsers also name the ones they descend from: the specific ones go first.
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS|HeadlessChrome)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bLinux\b/, 'Linux'],
];

const MOBILE = new Set(['iPhone', 'iPad', 'Android']);

export interface UserAgentDescription {
  /** Product names, the same in every language. */
  browser: string;
  system: string;
  mobile: boolean;
}

/** Null when it names no known browser or system: the screen then says it is unidentified. */
export function describeUserAgent(userAgent: string | null): UserAgentDescription | null {
  if (userAgent === null) return null;
  const find = (known: readonly (readonly [RegExp, string])[]) =>
    known.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find(BROWSERS);
  const system = find(SYSTEMS);
  if (browser === undefined || system === undefined) return null;
  return { browser, system, mobile: MOBILE.has(system) };
}
