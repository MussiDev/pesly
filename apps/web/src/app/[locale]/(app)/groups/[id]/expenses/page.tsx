import { FOCUS_EXPENSE_PARAM } from '@pesly/shared';
import { GroupExpensesPage } from '@/features/groups/category-views/group-expenses-page';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.expenses.title');

export default async function GroupExpensesRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const focus = (await searchParams)[FOCUS_EXPENSE_PARAM];
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 md:p-8">
      <GroupExpensesPage
        groupId={id}
        focusExpenseId={typeof focus === 'string' ? focus : undefined}
      />
    </main>
  );
}
