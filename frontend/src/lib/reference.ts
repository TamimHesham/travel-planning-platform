import 'server-only';
import { publicGet } from './server';
import type { Airport, City, Country } from './types';

/** Reference data changes rarely, so it is cached for an hour (ISR-style data cache). */
export async function referenceData() {
  const [a, c, n] = await Promise.all([
    publicGet<{ items: Airport[] }>('/reference-data/airports', 3600, { page: 1 }),
    publicGet<{ items: City[] }>('/reference-data/cities', 3600, { page: 1 }),
    publicGet<{ items: Country[] }>('/reference-data/countries', 3600, { page: 1 }),
  ]);
  return {
    airports: a.ok ? a.data.items : [],
    cities: c.ok ? c.data.items : [],
    countries: n.ok ? n.data.items : [],
  };
}
