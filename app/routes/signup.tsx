import type { MetaFunction } from '@remix-run/node';
import { AuthForm } from '~/components/auth/AuthForm';

export const meta: MetaFunction = () => [{ title: 'Create account — Hera AI' }];

export default function SignupRoute() {
  return <AuthForm mode="signup" />;
}
