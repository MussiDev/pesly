import { CreateGoalContainer } from '@/features/goals/form/create-goal-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('goals.form.createTitle');

export default function NewGoalPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-4 md:p-8">
      <CreateGoalContainer />
    </main>
  );
}
