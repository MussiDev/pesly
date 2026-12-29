import { SignInContainer } from '@/features/auth/containers/sign-in-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.signIn.title');

export default function SignInPage() {
  return <SignInContainer />;
}
