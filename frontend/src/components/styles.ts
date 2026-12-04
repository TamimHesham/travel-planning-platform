/** Plain style tokens and helpers — safe to import from Server and Client Components alike. */
export const button = 'min-h-11 rounded-xl px-5 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
export const blueButton = `${button} bg-blue-600 text-white hover:bg-blue-700`;
export const ghostButton = `${button} border border-slate-200 bg-white text-slate-700 hover:bg-slate-100`;
export const dangerButton = `${button} bg-rose-600 text-white hover:bg-rose-700`;
export const softButton = `${button} border border-blue-200 bg-white text-blue-700 hover:bg-blue-50`;
export const card = 'rounded-2xl border border-slate-200 bg-white';
export const input = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 outline-none focus:ring-2 focus:ring-blue-600';
export const photo = (id: string, w = 800) => (id.startsWith('/') || id.startsWith('http') ? id : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=85`);

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'slate' | 'purple';
export const statusTone = (raw: string): Tone => { const s = raw.replace(/_/g, ' '); return (
  /cancel|fail|suspend|expire|hidden|deleted|blocked|deactiv|inactive/i.test(s) ? 'red'
  : /refund/i.test(s) ? 'purple'
  : /confirm|active|paid|publish|complete|succeed|resolved|scheduled|available/i.test(s) ? 'green'
  : /pend|hold|draft|review|delay|open/i.test(s) ? 'amber' : 'slate'); };
