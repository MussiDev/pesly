import { notFound } from 'next/navigation';

/** Any address no other route takes: without this one, Next.js answers with its own English page. */
export default function UnknownPage() {
  notFound();
}
