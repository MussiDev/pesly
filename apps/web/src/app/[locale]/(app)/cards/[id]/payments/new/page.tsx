import { StatementPaymentContainer } from '@/features/credit-cards/containers/statement-payment-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('creditCards.payments.title');

export default async function StatementPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ statement?: string | string[] }>;
}) {
  const { id } = await params;
  const { statement } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <StatementPaymentContainer
        cardId={id}
        statementId={typeof statement === 'string' ? statement : undefined}
      />
    </main>
  );
}
