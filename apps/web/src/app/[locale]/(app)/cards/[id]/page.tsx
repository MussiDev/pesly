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
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <CreditCardDetailContainer cardId={id} debitFailed={debit === 'failed'} />
    </main>
  );
}
