'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon, PageTitle, Tabs, Table, Badge, Skeleton, Modal, Field, Confirm } from '@/components/ui';
import { statusTone, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, ApiError } from '@/lib/api';
import type { City, Country, Hotel } from '@/lib/types';

type Airline = { _id: string; name: string; code: string; isActive: boolean };
const TABS = ['Airlines', 'Hotels'] as const;

export default function Providers() {
  const toast = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Airlines');
  const [airlines, setAirlines] = useState<Airline[] | null>(null);
  const [hotels, setHotels] = useState<Hotel[] | null>(null);
  const [ref, setRef] = useState<{ cities: City[]; countries: Country[] }>({ cities: [], countries: [] });
  const [toggle, setToggle] = useState<{ type: 'airline' | 'hotel'; id: string; name: string; active: boolean } | null>(null);
  const [newAirline, setNewAirline] = useState<{ name: string; code: string; err: string } | null>(null);
  const [newHotel, setNewHotel] = useState<{ name: string; description: string; address: string; city: string; starRating: string; err: string } | null>(null);
  const load = useCallback(() => { get<{ items: Airline[] }>('/airlines', { page: 1 }).then((a) => setAirlines(a.items)).catch(() => setAirlines([])); get<Hotel[]>('/hotels/moderator/assigned', { page: 1 }).then(setHotels).catch(() => setHotels([])); }, []);
  useEffect(() => { load(); Promise.all([get<{ items: City[] }>('/reference-data/cities'), get<{ items: Country[] }>('/reference-data/countries')]).then(([c, n]) => setRef({ cities: c.items, countries: n.items })).catch(() => {}); }, [load]);
  async function addAirline(e: React.FormEvent) {
    e.preventDefault(); if (!newAirline) return;
    if (!newAirline.name.trim() || !/^[A-Z0-9]{2,3}$/.test(newAirline.code.toUpperCase())) return setNewAirline({ ...newAirline, err: 'Enter a name and a 2–3 character code.' });
    try { await post('/airlines', { name: newAirline.name.trim(), code: newAirline.code.toUpperCase() }); toast('Airline added. Create a moderator for it under Accounts.'); setNewAirline(null); load(); } catch (x) { setNewAirline({ ...newAirline, err: x instanceof ApiError ? x.message : 'Could not add.' }); }
  }
  async function addHotel(e: React.FormEvent) {
    e.preventDefault(); if (!newHotel) return;
    if (!newHotel.name.trim() || !newHotel.address.trim() || !newHotel.description.trim()) return setNewHotel({ ...newHotel, err: 'Name, description and address are required.' });
    const city = ref.cities.find((c) => c.city_id === newHotel.city); const country = ref.countries.find((c) => c.code === city?.country_code);
    try { await post('/hotels', { name: newHotel.name.trim(), description: newHotel.description.trim(), address: newHotel.address.trim(), city: city?.name, country: country?.name, starRating: Number(newHotel.starRating), amenities: [], policy: { checkInTime: '15:00', checkOutTime: '12:00', cancellationTiers: [{ daysBeforeCheckIn: 7, refundPercentage: 100 }, { daysBeforeCheckIn: 2, refundPercentage: 50 }], houseRules: [] } }); toast('Hotel added. Create a moderator to manage rooms and policies.'); setNewHotel(null); load(); }
    catch (x) { setNewHotel({ ...newHotel, err: x instanceof ApiError ? x.message : 'Could not add.' }); }
  }
  return <>
    <PageTitle eyebrow="Airlines and hotels on the platform" title="Providers" aside={<button className={`${blueButton} flex items-center gap-2`} onClick={() => tab === 'Airlines' ? setNewAirline({ name: '', code: '', err: '' }) : setNewHotel({ name: '', description: '', address: '', city: ref.cities[0]?.city_id ?? '', starRating: '4', err: '' })}><Icon name="plus" className="h-4 w-4" />Add {tab === 'Airlines' ? 'airline' : 'hotel'}</button>} />
    <Tabs items={TABS} value={tab} onChange={setTab} />
    {tab === 'Airlines' ? (!airlines ? <Skeleton rows={3} /> : <Table head={['Airline', 'Code', 'Status', '']} empty="No airlines yet." rows={airlines.map((a) => [<span key="n" className="font-semibold">{a.name}</span>, a.code, <Badge key="s" tone={statusTone(a.isActive ? 'active' : 'inactive')}>{a.isActive ? 'Active' : 'Deactivated'}</Badge>, <div key="x" className="flex justify-end"><button className={`${ghostButton} min-h-9 px-3 text-sm ${a.isActive ? 'text-rose-600' : ''}`} onClick={() => setToggle({ type: 'airline', id: a._id, name: a.name, active: a.isActive })}>{a.isActive ? 'Deactivate' : 'Reactivate'}</button></div>])} />)
      : (!hotels ? <Skeleton rows={3} /> : <Table head={['Hotel', 'City', 'Stars', 'Status', '']} empty="No hotels yet." rows={hotels.map((h) => [<span key="n" className="font-semibold">{h.name}</span>, `${h.city}, ${h.country}`, '★'.repeat(h.starRating), <Badge key="s" tone={statusTone(h.isActive ? 'active' : 'inactive')}>{h.isActive ? 'Active' : 'Deactivated'}</Badge>, <div key="x" className="flex justify-end"><button className={`${ghostButton} min-h-9 px-3 text-sm ${h.isActive ? 'text-rose-600' : ''}`} onClick={() => setToggle({ type: 'hotel', id: h._id, name: h.name, active: h.isActive })}>{h.isActive ? 'Deactivate' : 'Reactivate'}</button></div>])} />)}
    {toggle && <Confirm danger={toggle.active} title={`${toggle.active ? 'Deactivate' : 'Reactivate'} ${toggle.name}?`} body={toggle.active ? 'It disappears from search and can’t take new bookings. Its moderators can’t make changes. Existing bookings are kept.' : 'It becomes searchable and bookable again.'} action={toggle.active ? 'Deactivate' : 'Reactivate'} onCancel={() => setToggle(null)} onConfirm={async () => { const t = toggle; setToggle(null); try { await patch(`/admin/providers/${t.type}/${t.id}/${t.active ? 'deactivate' : 'reactivate'}`); toast(`${t.name} ${t.active ? 'deactivated' : 'reactivated'}.`); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not update.', 'error'); } }} />}
    {newAirline && <Modal title="Add an airline" onClose={() => setNewAirline(null)}><form onSubmit={addAirline} className="space-y-4"><Field label="Name"><input className={input} value={newAirline.name} onChange={(e) => setNewAirline({ ...newAirline, name: e.target.value })} /></Field><Field label="Code" hint="2–3 letters or digits, e.g. SJ"><input className={input} maxLength={3} value={newAirline.code} onChange={(e) => setNewAirline({ ...newAirline, code: e.target.value.toUpperCase() })} /></Field>{newAirline.err && <p role="alert" className="text-sm text-rose-600">{newAirline.err}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setNewAirline(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Add airline</button></div></form></Modal>}
    {newHotel && <Modal title="Add a hotel" onClose={() => setNewHotel(null)}><form onSubmit={addHotel} className="space-y-4"><div className="grid grid-cols-[1fr_120px] gap-3"><Field label="Name"><input className={input} value={newHotel.name} onChange={(e) => setNewHotel({ ...newHotel, name: e.target.value })} /></Field><Field label="Stars"><select className={input} value={newHotel.starRating} onChange={(e) => setNewHotel({ ...newHotel, starRating: e.target.value })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></Field></div><Field label="City"><select className={input} value={newHotel.city} onChange={(e) => setNewHotel({ ...newHotel, city: e.target.value })}>{ref.cities.map((c) => <option key={c.city_id} value={c.city_id}>{c.name}</option>)}</select></Field><Field label="Address"><input className={input} value={newHotel.address} onChange={(e) => setNewHotel({ ...newHotel, address: e.target.value })} /></Field><Field label="Description"><textarea rows={3} className={`${input} py-3`} value={newHotel.description} onChange={(e) => setNewHotel({ ...newHotel, description: e.target.value })} /></Field><p className="text-xs text-slate-500">Default policies are added; the hotel’s moderator can change them, add rooms and upload photos.</p>{newHotel.err && <p role="alert" className="text-sm text-rose-600">{newHotel.err}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setNewHotel(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Add hotel</button></div></form></Modal>}
  </>;
}
