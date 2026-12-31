import { PageMain } from '@/components/ui/page-main';
import { PaymentDetailContainer } from '@/features/recurring/containers/payment-detail-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.recurringPayment');

export default async function RecurringPaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PageMain width="reading">
      <PaymentDetailContainer paymentId={id} />
    </PageMain>
  );
}
