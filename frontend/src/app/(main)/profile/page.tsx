import type { Metadata } from 'next';
import { ProfileForms } from './ProfileForms';

export const metadata: Metadata = { title: 'Profile' };
export default function ProfilePage() { return <ProfileForms />; }
