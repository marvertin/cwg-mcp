import { CwgApi, type Xwg, type XwgFilter } from '../src/api.ts';
import { CwgService } from '../src/service.ts';

const USERS = [
  { id: 1, name: 'Alfa', private: false }, { id: 2, name: 'Beta', private: false }, { id: 3, name: 'Alfa & spol', private: false }, { id: 4, name: 'Tajný', private: true },
  { id: 5, name: 'Nejasný' }, // API pole private nevrátilo
];
const TAGS = [
  { id: 'country', name: 'Country', tags: [{ id: 'Czech', name: 'Czech', count: 5 }, { id: 'Neznámý', name: 'Unknown', count: 1 }, { id: 'Prázdný', name: 'Empty', count: 0 }] },
  { id: 'origin', name: 'Origin', tags: [{ id: 'Osobní', name: 'Personal', count: 9 }, { id: 'Neznámý', name: 'Unknown', count: 2 }] },
];
type Lists = Record<string, Partial<Record<'offered' | 'collected' | 'wanted' | 'not_wanted', number[]>>>;

/** Falešné API: seznamy uživatelů s průnikem filtrů a stránkováním jako skutečné API. */
export function fake(lists: Lists = {}, catalogue = 1000) {
  const queries: { filter: XwgFilter; display: { limit: number; offset?: number } }[] = [];
  let running = 0, maxRunning = 0;
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  const fetchImpl = (async (input: string, init?: RequestInit) => {
    maxRunning = Math.max(maxRunning, ++running);
    await new Promise(r => setTimeout(r, 1));
    running--;
    const url = new URL(input);
    if (url.pathname.endsWith('/tags/categories')) return json(TAGS);
    if (url.pathname.endsWith('/users/query')) {
      const { ids, names, search } = JSON.parse(String(init?.body)).filter;
      const items = USERS.filter(u => ids?.includes(u.id)
        || names?.some((n: string) => u.name.toLowerCase() === n.toLowerCase())
        || search?.some((n: string) => u.name.toLowerCase().includes(n.toLowerCase())));
      return json({ items, count: items.length });
    }
    const query = JSON.parse(String(init?.body));
    queries.push(query);
    let ids = query.filter.ids ?? Array.from({ length: catalogue }, (_, i) => i + 1);
    for (const key of ['offered', 'collected', 'wanted', 'not_wanted'] as const) {
      const user = query.filter[key]?.[0];
      if (user) ids = ids.filter((id: number) => lists[user]?.[key]?.includes(id));
    }
    // Sudá id mají katalogové číslo.
    if (query.filter.include_unofficial === false) ids = ids.filter((id: number) => id % 2 === 0);
    if (query.filter.include_official === false) ids = ids.filter((id: number) => id % 2 === 1);
    const { offset = 0, limit } = query.display;
    const items: Xwg[] = ids.slice(offset, offset + limit).map((id: number) => ({
      id, name: `CWG ${id}`,
      offered: [{ pieces: 9, comment: 'cizí', user: USERS[2]! }, { pieces: 2, comment: null, user: USERS[0]! }],
      collected: [{ date: '2020-01-01', pieces: 1, user: USERS[1]! }, { date: '2020-01-01', pieces: 1, user: USERS[3]! }],
    }));
    return json({ items, count: ids.length });
  }) as unknown as typeof fetch;
  const api = new CwgApi('http://test', fetchImpl);
  return { api, service: new CwgService(api), queries, maxRunning: () => maxRunning };
}
