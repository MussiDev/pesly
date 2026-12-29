import { RegisterContainer } from '@/features/auth/containers/register-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.register.title');

export default function RegisterPage() {
  return <RegisterContainer />;
}
