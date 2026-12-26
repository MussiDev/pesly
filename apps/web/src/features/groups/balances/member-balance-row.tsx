import { useLocale, useTranslations } from 'next-intl';
import type { AccountCurrency } from '@pesly/shared';
import { ListRow } from '@/components/ui/list-row';
import { cn } from '@/lib/utils';
import { MemberAvatar } from '../components/member-avatar';
import type { MemberBalanceRow } from '../settlements/balance-view';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

const TONE = { owes: 'text-destructive', owed: 'text-success', even: 'text-muted-foreground' };

/** One member's balance: who, how much and, in words, which way, so it never relies on colour. */
export function MemberBalanceItem({
  row,
  currency,
}: {
  row: MemberBalanceRow;
  currency: AccountCurrency;
}) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('groups.balances');
  const tDetail = useTranslations('groups.detail');
  const language = useLocale() === 'en' ? 'en' : 'es';
  const magnitude = row.balance < 0n ? -row.balance : row.balance;
  const name = row.name ?? tDetail('unnamed');

  return (
    <li data-member-row>
      <ListRow
        leading={<MemberAvatar id={row.memberId} name={name} />}
        title={name}
        description={row.isSelf ? t('you') : undefined}
        trailing={
          <span className="grid justify-items-end gap-0.5">
            {row.status === 'even' ? null : (
              <span className="text-small font-bold tabular-nums">
                {formatMoney(magnitude, currency, language)}
              </span>
            )}
            <span className={cn('text-caption font-medium', TONE[row.status])}>
              {row.isSelf && row.status !== 'even' ? t(`${row.status}Self`) : t(row.status)}
            </span>
          </span>
        }
      />
    </li>
  );
}
