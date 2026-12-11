import type { Metadata } from 'next';
import { PostEditor } from '../PostEditor';
export const metadata: Metadata = { title: 'Write a story' };
export default function WritePage() { return <PostEditor />; }
