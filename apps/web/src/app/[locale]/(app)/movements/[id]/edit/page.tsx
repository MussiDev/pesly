import { EditMovementContainer } from '@/features/movements/containers/edit-movement-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('movements.edit.title');

/** Kept for links made before the edit screen moved to `/movements/edit?id=`. */
export default async function EditMovementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 desk:max-w-4xl flex-col gap-6 p-4 md:p-8">
      <EditMovementContainer movementId={id} />
    </main>
  );
}
