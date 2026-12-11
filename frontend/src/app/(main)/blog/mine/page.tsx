import type { Metadata } from 'next';
import { MyPosts } from './MyPosts';
export const metadata: Metadata = { title: 'My stories' };
export default function MinePage() { return <MyPosts />; }
