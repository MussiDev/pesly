import { MyMoneyPage } from '@/features/shell/components/my-money-page';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('app.nav.myMoney');

export default function MoneyRoute() {
  return <MyMoneyPage />;
}
