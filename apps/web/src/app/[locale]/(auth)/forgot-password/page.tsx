import { ForgotPasswordContainer } from '@/features/auth/containers/forgot-password-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.forgotPassword.title');

export default function ForgotPasswordPage() {
  return <ForgotPasswordContainer />;
}
