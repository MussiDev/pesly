import { BellOff, ChevronDown, KeyRound, Landmark, MonitorSmartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconTile } from '@/components/ui/icon-tile';

const GUARDS = [
  { key: 'twoFactor', icon: KeyRound },
  { key: 'sessions', icon: MonitorSmartphone },
  { key: 'noBank', icon: Landmark },
  { key: 'discreet', icon: BellOff },
] as const;

const QUESTIONS = ['bank', 'rate', 'privacy', 'data'] as const;

/** How the account is protected: only what the app does today. */
export function SecuritySection() {
  const t = useTranslations('landing.security');
  return (
    <section
      id="security"
      aria-labelledby="security-title"
      className="mx-auto grid w-full max-w-6xl scroll-mt-4 gap-6 px-4 md:px-8"
    >
      <h2 id="security-title" className="text-title text-balance sm:text-display">
        {t('title')}
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {GUARDS.map(({ key, icon: Icon }) => (
          <li key={key} className="grid content-start gap-3 rounded-card bg-card p-5">
            <IconTile size="md">
              <Icon />
            </IconTile>
            <h3 className="text-heading">{t(`${key}.title`)}</h3>
            <p className="text-small text-muted-foreground">{t(`${key}.body`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The questions somebody asks before creating an account. */
export function HelpSection() {
  const t = useTranslations('landing.help');
  return (
    <section
      id="help"
      aria-labelledby="help-title"
      className="mx-auto grid w-full max-w-6xl scroll-mt-4 gap-6 px-4 md:px-8"
    >
      <h2 id="help-title" className="text-title text-balance sm:text-display">
        {t('title')}
      </h2>
      <div className="divide-y rounded-card bg-card px-5">
        {QUESTIONS.map((question) => (
          <details key={question} className="group py-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t(`${question}.question`)}
              <ChevronDown
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <p className="max-w-3xl pb-3 text-muted-foreground">{t(`${question}.answer`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
