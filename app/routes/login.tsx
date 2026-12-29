import type { MetaFunction } from '@remix-run/node';
import { AuthForm } from '~/components/auth/AuthForm';

export const meta: MetaFunction = () => [{ title: 'Sign in — Hera AI' }];

export default function LoginRoute() {
  return <AuthForm mode="login" />;
}
