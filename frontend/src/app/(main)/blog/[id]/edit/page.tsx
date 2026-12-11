import type { Metadata } from 'next';
import { PostEditor } from '../../PostEditor';
export const metadata: Metadata = { title: 'Edit story' };
export default async function EditPage({ params }: { params: Promise<{ id: string }> }) { return <PostEditor id={(await params).id} />; }
