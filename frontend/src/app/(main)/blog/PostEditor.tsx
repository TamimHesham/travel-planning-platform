'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Field, PageTitle, Skeleton, Confirm } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, del, upload, checkImage, ApiError } from '@/lib/api';
import type { Post } from '@/lib/types';

const TAG = /^[a-z0-9][a-z0-9-]{0,29}$/;

export function PostEditor({ id }: { id?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [p, setP] = useState<Post | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagText, setTagText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [removeImg, setRemoveImg] = useState<string | null>(null);
  useEffect(() => { if (id) get<Post>(`/posts/${id}`).then((x) => { setP(x); setTitle(x.title); setContent(x.content); setTags(x.tags); setLoading(false); }).catch(() => { toast('Story not found.', 'error'); router.push('/blog/mine'); }); }, [id, router, toast]);
  if (loading) return <Skeleton rows={3} />;
  const existing = p?.images.length ?? 0;

  function addTag() {
    const t = tagText.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
    if (!t) return;
    if (!TAG.test(t)) return setErrs({ ...errs, tags: 'Tags: up to 30 lowercase letters, digits or hyphens.' });
    if (tags.includes(t)) return setTagText('');
    if (tags.length >= 5) return setErrs({ ...errs, tags: 'Up to 5 tags.' });
    setTags([...tags, t]); setTagText(''); setErrs({ ...errs, tags: '' });
  }
  function pick(list: FileList | null) {
    const next = [...files];
    for (const f of Array.from(list ?? [])) { const bad = checkImage(f); if (bad) { setErrs({ ...errs, images: bad }); continue; } next.push(f); }
    if (next.length + existing > 5) { setErrs({ ...errs, images: 'A story can have up to 5 photos.' }); return; }
    setFiles(next); setErrs({ ...errs, images: '' });
  }
  async function save(status: 'draft' | 'published') {
    const x: Record<string, string> = {};
    if (!title.trim()) x.title = 'Add a title.'; else if (title.length > 150) x.title = 'Keep the title under 150 characters.';
    if (!content.trim()) x.content = 'Write your story.';
    setErrs(x); if (Object.keys(x).length) return;
    setBusy(true);
    try {
      const body = { title: title.trim(), content: content.trim(), tags, status };
      const saved = id ? await patch<Post>(`/posts/${id}`, body) : await post<Post>('/posts', body);
      if (files.length) { const fd = new FormData(); files.forEach((f) => fd.append('files', f)); await upload(`/posts/${saved._id}/images`, fd); }
      toast(status === 'published' ? 'Story published.' : 'Draft saved.');
      router.push(status === 'published' ? `/blog/${saved._id}` : '/blog/mine'); router.refresh();
    } catch (e) { setErrs({ form: e instanceof ApiError ? e.message : 'Could not save your story.' }); setBusy(false); }
  }
  return <>
    <PageTitle eyebrow={id ? (p?.status === 'published' ? 'Editing a published story' : 'Editing a draft') : 'Share a trip'} title={id ? 'Edit story' : 'Write a story'} />
    <form onSubmit={(e) => { e.preventDefault(); save('published'); }} noValidate className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <div className={`${card} space-y-5 p-6`}>
        <Field label="Title" error={errs.title}><input className={input} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Your story" error={errs.content}><textarea rows={16} className={`${input} py-3 leading-relaxed`} value={content} onChange={(e) => setContent(e.target.value)} /></Field>
      </div>
      <aside className="space-y-5">
        <div className={`${card} p-6`}><p className="font-semibold">Tags <span className="font-normal text-slate-500">({tags.length}/5)</span></p>
          <div className="mt-3 flex flex-wrap gap-2">{tags.map((t) => <span key={t} className="flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-sm font-semibold text-blue-700">#{t}<button type="button" aria-label={`Remove tag ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))} className="cursor-pointer"><Icon name="close" className="h-3.5 w-3.5" /></button></span>)}</div>
          <div className="mt-3 flex gap-2"><input aria-label="New tag" className={input} placeholder="e.g. dubai" maxLength={30} value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} /><button type="button" className={ghostButton} onClick={addTag}>Add</button></div>
          {errs.tags && <p className="mt-2 text-xs font-medium text-rose-600">{errs.tags}</p>}</div>
        <div className={`${card} p-6`}><p className="font-semibold">Photos <span className="font-normal text-slate-500">({existing + files.length}/5 · JPG or PNG, max 5 MB)</span></p>
          <div className="mt-3 flex flex-wrap gap-2">{p?.images.map((img) => <div key={img._id} className="relative"><img src={img.url} alt="" className="h-20 w-24 rounded-lg object-cover" /><button type="button" aria-label="Remove photo" onClick={() => setRemoveImg(img._id)} className="absolute top-1 right-1 cursor-pointer rounded-full bg-white/90 p-1 text-rose-600 shadow"><Icon name="close" className="h-3 w-3" /></button></div>)}
            {files.map((f, i) => <div key={i} className="relative"><img src={URL.createObjectURL(f)} alt="" className="h-20 w-24 rounded-lg object-cover" /><button type="button" aria-label="Remove photo" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute top-1 right-1 cursor-pointer rounded-full bg-white/90 p-1 text-rose-600 shadow"><Icon name="close" className="h-3 w-3" /></button></div>)}</div>
          {existing + files.length < 5 && <label className={`${ghostButton} mt-3 flex cursor-pointer items-center justify-center gap-2`}><Icon name="image" className="h-4 w-4" />Add photos<input type="file" accept="image/jpeg,image/png" multiple className="sr-only" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>}
          {errs.images && <p className="mt-2 text-xs font-medium text-rose-600">{errs.images}</p>}</div>
        {errs.form && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errs.form}</p>}
        <div className="flex gap-3"><button type="button" disabled={busy} className={ghostButton} onClick={() => save('draft')}>{p?.status === 'published' ? 'Unpublish to draft' : 'Save draft'}</button><button disabled={busy} className={`${blueButton} flex-1`}>{busy ? 'Saving…' : p?.status === 'published' ? 'Update story' : 'Publish'}</button></div>
      </aside>
    </form>
    {removeImg && <Confirm title="Remove this photo?" body="It will be deleted from your story." action="Remove photo" onCancel={() => setRemoveImg(null)} onConfirm={async () => { const img = removeImg; setRemoveImg(null); try { await del(`/posts/${id}/images/${img}`); setP((o) => o && { ...o, images: o.images.filter((x) => x._id !== img) }); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not remove.', 'error'); } }} />}
  </>;
}
