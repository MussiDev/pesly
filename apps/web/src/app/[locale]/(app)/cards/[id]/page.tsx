import { PageMain } from '@/components/ui/page-main';
import { CreditCardDetailContainer } from '@/features/credit-cards/containers/credit-card-detail-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.card');

export default async function CreditCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ debit?: string | string[] }>;
}) {
  const { id } = await params;
  const { debit } = await searchParams;
  return (
    <PageMain>
      <CreditCardDetailContainer cardId={id} debitFailed={debit === 'failed'} />
    </PageMain>
  );
}
