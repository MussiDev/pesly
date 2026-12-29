import { CardExpenseContainer } from '@/features/credit-cards/containers/card-expense-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('creditCards.expense.title');

export default async function CardExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-4 md:p-8">
      <CardExpenseContainer cardId={id} />
    </main>
  );
}
