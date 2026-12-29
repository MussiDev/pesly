import { notFound } from 'next/navigation';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('app.notFound.title');

/** Any address no other route takes: without this one, Next.js answers with its own English page. */
export default function UnknownPage() {
  notFound();
}
