import { PageMain } from '@/components/ui/page-main';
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
    <PageMain>
      <GroupExpensesPage
        groupId={id}
        focusExpenseId={typeof focus === 'string' ? focus : undefined}
      />
    </PageMain>
  );
}
