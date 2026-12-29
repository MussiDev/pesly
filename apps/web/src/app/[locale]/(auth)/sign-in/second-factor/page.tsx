import { SecondFactorContainer } from '@/features/auth/containers/second-factor-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.secondFactor.title');

export default function SecondFactorPage() {
  return <SecondFactorContainer />;
}
