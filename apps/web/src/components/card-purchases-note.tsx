import { useTranslations } from 'next-intl';

/** Says when a card purchase counts as spent, on the screens that sum spending by month (P-08). */
export function CardPurchasesNote() {
  const t = useTranslations('cardPurchasesNote');
  return (
    <p data-slot="card-purchases-note" className="min-w-0 text-small text-muted-foreground">
      {t('text')}
    </p>
  );
}
