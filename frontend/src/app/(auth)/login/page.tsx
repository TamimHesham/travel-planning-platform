import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthLayout } from '../AuthLayout';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return <AuthLayout title="Welcome back." sub="Sign in to pick up where you left off."><Suspense><LoginForm /></Suspense></AuthLayout>;
}
