'use client';

import type { ActiveHours, NotificationPreferences } from '@pesly/shared';
import { Clock, CreditCard, Repeat, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { FormControl, FormItem, FormLabel } from '@/components/ui/form';
import { IconTile } from '@/components/ui/icon-tile';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { checkedHours, minutesToTime } from '../active-hours';

export type PreferencesStatus = 'idle' | 'saving' | 'saved' | 'failed';

const KINDS: readonly { key: 'recurring' | 'cards' | 'groups'; icon: ReactNode }[] = [
  { key: 'recurring', icon: <Repeat /> },
  { key: 'cards', icon: <CreditCard /> },
  { key: 'groups', icon: <UsersRound /> },
];

/** Offered when the hours are limited for the first time: 9 to 21. */
const FIRST_HOURS: ActiveHours = { from: 540, to: 1260 };

export interface NotificationPreferencesProps {
  preferences: NotificationPreferences;
  status: PreferencesStatus;
  offline: boolean;
  /** The whole choice, as it should be from now on. */
  onChange: (preferences: NotificationPreferences) => void;
}

/** What is pushed to the user's devices and at what time. Each switch is saved at once. */
export function NotificationPreferencesPanels({
  preferences,
  status,
  offline,
  onChange,
}: NotificationPreferencesProps) {
  const t = useTranslations('notifications');
  const id = useId();
  const busy = status === 'saving' || offline;
  const { activeHours } = preferences;

  return (
    <div className="grid gap-6">
      <Panel title={t('preferences.title')} description={t('preferences.description')}>
        <ul className="divide-y divide-border/70">
          {KINDS.map(({ key, icon }) => (
            <ListRow
              as="li"
              key={key}
              leading={<IconTile>{icon}</IconTile>}
              title={<span id={`${id}-${key}`}>{t(`preferences.kinds.${key}.title`)}</span>}
              wrapDescription
              description={t(`preferences.kinds.${key}.description`)}
              trailing={
                <Switch
                  aria-labelledby={`${id}-${key}`}
                  checked={preferences[key]}
                  disabled={busy}
                  onChange={(checked) => {
                    onChange({ ...preferences, [key]: checked });
                  }}
                />
              }
            />
          ))}
        </ul>
        <p className="text-caption text-muted-foreground">{t('preferences.budgets')}</p>
        <p
          role={status === 'failed' ? 'alert' : 'status'}
          className={
            status === 'failed' ? 'text-small text-destructive' : 'text-small text-muted-foreground'
          }
        >
          {status === 'idle' ? null : t(`preferences.${status}`)}
        </p>
      </Panel>
      <Panel title={t('hours.title')} description={t('hours.description')}>
        <ListRow
          leading={
            <IconTile>
              <Clock />
            </IconTile>
          }
          title={<span id={`${id}-hours`}>{t('hours.toggle')}</span>}
          trailing={
            <Switch
              aria-labelledby={`${id}-hours`}
              checked={activeHours !== null}
              disabled={busy}
              onChange={(checked) => {
                onChange({ ...preferences, activeHours: checked ? FIRST_HOURS : null });
              }}
            />
          }
        />
        {activeHours === null ? null : (
          <HoursForm
            key={`${String(activeHours.from)}-${String(activeHours.to)}`}
            hours={activeHours}
            busy={busy}
            onSubmit={(hours) => {
              onChange({ ...preferences, activeHours: hours });
            }}
          />
        )}
      </Panel>
    </div>
  );
}

function HoursForm({
  hours,
  busy,
  onSubmit,
}: {
  hours: ActiveHours;
  busy: boolean;
  onSubmit: (hours: ActiveHours) => void;
}) {
  const t = useTranslations('notifications.hours');
  const [from, setFrom] = useState(minutesToTime(hours.from));
  const [to, setTo] = useState(minutesToTime(hours.to));
  const [invalid, setInvalid] = useState(false);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const checked = checkedHours(from, to);
    setInvalid(checked === null);
    if (checked !== null) onSubmit(checked);
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={handleSubmit}>
      <div className="grid grid-cols-2 gap-3">
        <FormItem>
          <FormLabel>{t('from')}</FormLabel>
          <FormControl
            type="time"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
            }}
          />
        </FormItem>
        <FormItem>
          <FormLabel>{t('to')}</FormLabel>
          <FormControl
            type="time"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
            }}
          />
        </FormItem>
      </div>
      <p className="text-caption text-muted-foreground">{t('zone')}</p>
      {invalid ? (
        <p role="alert" className="text-small text-destructive">
          {t('invalid')}
        </p>
      ) : null}
      <Button type="submit" variant="outline" disabled={busy}>
        {t('submit')}
      </Button>
    </form>
  );
}
