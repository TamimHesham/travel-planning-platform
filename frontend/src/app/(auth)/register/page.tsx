import type { Metadata } from 'next';
import { AuthLayout } from '../AuthLayout';
import { RegisterForm } from './RegisterForm';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return <AuthLayout title="Let’s get you going." sub="Create a free account to book, plan and share."><RegisterForm /></AuthLayout>;
}
