'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon, Confirm, Pagination } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { useAuth, useToast } from '@/components/providers';
import { get, post, patch, del, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { AdminModerate } from '@/components/AdminModerate';
import { ReportButton } from '@/components/ReportButton';
import type { Comment, Post } from '@/lib/types';

export function Engagement({ postId, authorId, initialLikes }: { postId: string; authorId: string; initialLikes: number }) {
  const { user } = useAuth();
  const toast = useToast();
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState<boolean | null>(null);
  const [page, setPage] = useState(1);
  const [comments, setComments] = useState<{ data: Comment[]; meta: { total: number; totalPages: number } } | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [remove, setRemove] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { get<typeof comments>(`/posts/${postId}/comments`, { page }).then(setComments).catch(() => setComments({ data: [], meta: { total: 0, totalPages: 0 } })); get<Post>(`/posts/${postId}`).then((p) => setLikes(p.likesCount)).catch(() => {}); }, [postId, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { try { setLiked(localStorage.getItem(`liked:${postId}:${user?.id}`) === '1'); } catch { setLiked(false); } }, [postId, user]);
  const remember = (v: boolean) => { setLiked(v); try { localStorage.setItem(`liked:${postId}:${user?.id}`, v ? '1' : '0'); } catch { /* private mode */ } };

  async function toggleLike() {
    try {
      if (liked) { const r = await del<{ likesCount: number }>(`/posts/${postId}/like`); setLikes(r.likesCount); remember(false); }
      else { const r = await post<{ likesCount: number }>(`/posts/${postId}/like`); setLikes(r.likesCount); remember(true); }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { remember(true); toast('You’ve already liked this story.'); }
      else if (e instanceof ApiError && e.status === 404) remember(false);
      else toast(e instanceof ApiError ? e.message : 'Could not update your like.', 'error');
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const t = text.trim(); if (!t) return setErr('Write something first.'); if (t.length > 500) return setErr('Comments can be up to 500 characters.');
    try { await post(`/posts/${postId}/comments`, { content: t }); setText(''); setPage(1); load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not post your comment.'); }
  }
  async function saveEdit() {
    if (!editing) return; const t = editing.text.trim(); if (!t || t.length > 500) return toast('Comments must be 1–500 characters.', 'error');
    try { await patch(`/comments/${editing.id}`, { content: t }); setEditing(null); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not save.', 'error'); }
  }
  const canWrite = user?.role === 'traveler';
  return <>
    <div className="mt-5 flex items-center gap-3">
      {canWrite && user.id !== authorId ? <button aria-pressed={!!liked} onClick={toggleLike} className={`${liked ? blueButton : ghostButton} flex items-center gap-2`}><Icon name="heart" className="h-4 w-4" />{liked ? 'Liked' : 'Like'} · {likes}</button>
        : <span className="flex items-center gap-2 text-slate-600"><Icon name="heart" className="h-4 w-4" />{likes} like{likes === 1 ? '' : 's'}</span>}
      {!user && <Link href={`/login?next=/blog/${postId}`} className="text-sm font-semibold text-blue-600">Sign in to like and comment</Link>}
    </div>
    <section className="mt-8" aria-label="Comments"><h2 className="text-xl font-bold">Comments {comments ? <span className="font-normal text-slate-500">· {comments.meta.total}</span> : null}</h2>
      {canWrite && <form onSubmit={send} className="mt-4"><label className="sr-only" htmlFor="new-comment">Add a comment</label><textarea id="new-comment" rows={3} maxLength={500} className={`${input} py-3`} placeholder="Share a thought…" value={text} onChange={(e) => setText(e.target.value)} /><div className="mt-2 flex items-center justify-between"><span className={`text-xs ${text.length > 480 ? 'text-rose-600' : 'text-slate-400'}`}>{text.length}/500</span><button className={blueButton}>Post comment</button></div>{err && <p role="alert" className="text-sm text-rose-600">{err}</p>}</form>}
      {comments && (comments.data.length ? <ul className={`${card} mt-4 divide-y divide-slate-100`}>{comments.data.map((c) => <li key={c._id} className="p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold"><Link href={`/authors/${c.author._id}`} className="hover:text-blue-600">{c.author.firstName} {c.author.lastName}</Link> <span className="text-xs font-normal text-slate-400">{dateTime(c.createdAt)}{c.updatedAt !== c.createdAt ? ' · edited' : ''}</span></p>
        <div className="flex items-center gap-3">{user?.id === c.author._id ? <><button className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-blue-600" onClick={() => setEditing({ id: c._id, text: c.content })}>Edit</button><button className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-rose-600" onClick={() => setRemove(c._id)}>Delete</button></> : <><ReportButton small targetType="comment" targetId={c._id} /><AdminModerate small contentType="comment" contentId={c._id} /></>}</div></div>
        {editing?.id === c._id ? <div className="mt-2"><textarea aria-label="Edit comment" rows={3} maxLength={500} className={`${input} py-3`} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} /><div className="mt-2 flex gap-2"><button className={blueButton} onClick={saveEdit}>Save</button><button className={ghostButton} onClick={() => setEditing(null)}>Cancel</button></div></div> : <p className="mt-1 whitespace-pre-line text-slate-700">{c.content}</p>}</li>)}</ul> : <p className="mt-3 text-slate-500">No comments yet.</p>)}
      {comments && comments.meta.totalPages > 1 && <Pagination page={page} pages={comments.meta.totalPages} onPage={setPage} />}
    </section>
    {remove && <Confirm title="Delete your comment?" body="This can’t be undone." action="Delete comment" onCancel={() => setRemove(null)} onConfirm={async () => { const id = remove; setRemove(null); try { await del(`/comments/${id}`); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not delete.', 'error'); } }} />}
  </>;
}
