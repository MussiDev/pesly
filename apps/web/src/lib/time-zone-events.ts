const TIME_ZONE_CHANGED_EVENT = 'pesly:time-zone-changed';

/** The person saved another time zone: the shell gives it to every screen without a reload. */
export function notifyTimeZoneChanged(timeZone: string): void {
  window.dispatchEvent(new CustomEvent<string>(TIME_ZONE_CHANGED_EVENT, { detail: timeZone }));
}

export function onTimeZoneChanged(listener: (timeZone: string) => void): () => void {
  const handle = (event: Event) => {
    if (event instanceof CustomEvent && typeof event.detail === 'string') listener(event.detail);
  };
  window.addEventListener(TIME_ZONE_CHANGED_EVENT, handle);
  return () => {
    window.removeEventListener(TIME_ZONE_CHANGED_EVENT, handle);
  };
}
