import { CheckYourEmailContainer } from '@/features/auth/containers/verify-email-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.checkYourEmail.title');

export default function CheckYourEmailPage() {
  return <CheckYourEmailContainer />;
}
