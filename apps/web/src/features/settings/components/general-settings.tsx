'use client';

import {
  DISPLAY_CURRENCY_VALUES,
  LANGUAGE_VALUES,
  RATE_TYPES,
  type ProfileResponse,
} from '@pesly/shared';
import { Coins, Globe, TrendingUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { IconTile } from '@/components/ui/icon-tile';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { FormAlert } from '@/features/auth/components/form-alert';
import type { ErrorMessageKey } from '@/features/auth/form-errors';
import { ThemePicker } from './theme-picker';

export type GeneralPreferences = Pick<
  ProfileResponse['preferences'],
  'language' | 'displayCurrency' | 'defaultRateType'
>;

export interface GeneralSettingsProps {
  preferences: GeneralPreferences;
  pending: boolean;
  saved: boolean;
  error: ErrorMessageKey | undefined;
  onChange: (change: Partial<GeneralPreferences>) => void;
}

function Row({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-h-16 flex-wrap items-center gap-3 py-2">
      <IconTile>{icon}</IconTile>
      <label htmlFor={id} className="min-w-0 flex-1 basis-32 text-small font-medium">
        {label}
      </label>
      <div className="w-full sm:w-64">{children(id)}</div>
    </div>
  );
}

/** Theme, language, main currency and rate: each choice is saved as soon as it is made. */
export function GeneralSettings({
  preferences,
  pending,
  saved,
  error,
  onChange,
}: GeneralSettingsProps) {
  const t = useTranslations('settings');
  const tProfile = useTranslations('profile');
  return (
    <>
      <Panel title={t('theme')} description={t('themeDescription')}>
        <ThemePicker />
      </Panel>
      <Panel title={t('other')} description={t('otherDescription')}>
        <FormAlert error={error} />
        <div className="grid divide-y divide-border/70">
          <Row icon={<Globe />} label={tProfile('preferences.language')}>
            {(id) => (
              <Select
                id={id}
                value={preferences.language}
                disabled={pending}
                onChange={(event) => {
                  const language = LANGUAGE_VALUES.find((v) => v === event.currentTarget.value);
                  if (language) onChange({ language });
                }}
              >
                {LANGUAGE_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {tProfile(`languages.${value}`)}
                  </option>
                ))}
              </Select>
            )}
          </Row>
          <Row icon={<Coins />} label={t('currency')}>
            {(id) => (
              <Select
                id={id}
                value={preferences.displayCurrency}
                disabled={pending}
                onChange={(event) => {
                  const displayCurrency = DISPLAY_CURRENCY_VALUES.find(
                    (v) => v === event.currentTarget.value,
                  );
                  if (displayCurrency) onChange({ displayCurrency });
                }}
              >
                {DISPLAY_CURRENCY_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {t(`currencies.${value}`)}
                  </option>
                ))}
              </Select>
            )}
          </Row>
          <Row icon={<TrendingUp />} label={tProfile('preferences.defaultRateType')}>
            {(id) => (
              <Select
                id={id}
                value={preferences.defaultRateType}
                disabled={pending}
                onChange={(event) => {
                  const defaultRateType = RATE_TYPES.find((v) => v === event.currentTarget.value);
                  if (defaultRateType) onChange({ defaultRateType });
                }}
              >
                {RATE_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {tProfile(`rateTypes.${value}`)}
                  </option>
                ))}
              </Select>
            )}
          </Row>
        </div>
        <p role="status" className="min-h-5 text-small text-success">
          {pending ? t('saving') : saved ? t('saved') : ''}
        </p>
      </Panel>
    </>
  );
}
