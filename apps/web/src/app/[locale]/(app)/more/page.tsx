import { MoreContainer } from '@/features/shell/containers/more-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('app.more.title');

export default function MorePage() {
  return <MoreContainer />;
}
