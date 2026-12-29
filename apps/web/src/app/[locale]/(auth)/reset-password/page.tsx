import { ResetPasswordContainer } from '@/features/auth/containers/reset-password-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.resetPassword.title');

export default function ResetPasswordPage() {
  return <ResetPasswordContainer />;
}
