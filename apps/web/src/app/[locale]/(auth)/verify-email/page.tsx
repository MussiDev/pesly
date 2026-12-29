import { VerifyEmailContainer } from '@/features/auth/containers/verify-email-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.verifyEmail.title');

export default function VerifyEmailPage() {
  return <VerifyEmailContainer />;
}
