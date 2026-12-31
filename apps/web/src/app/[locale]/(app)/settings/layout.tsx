import type { ReactNode } from 'react';
import { SettingsTabs } from '@/features/settings/components/settings-tabs';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsTabs />
      {children}
    </>
  );
}
