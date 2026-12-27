import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CwgApi, CwgError, type Xwg, type XwgFilter } from '../src/api.ts';
import { CwgService } from '../src/service.ts';

const USERS = [
  { id: 1, name: 'Alfa', private: false }, { id: 2, name: 'Beta', private: false }, { id: 3, name: 'Alfa & spol', private: false }, { id: 4, name: 'Tajný', private: true },
];
const TAGS = [
  { id: 'country', name: 'Country', tags: [{ id: 'Czech', name: 'Czech', count: 5 }, { id: 'Neznámý', name: 'Unknown', count: 1 }, { id: 'Prázdný', name: 'Empty', count: 0 }] },
  { id: 'origin', name: 'Origin', tags: [{ id: 'Osobní', name: 'Personal', count: 9 }, { id: 'Neznámý', name: 'Unknown', count: 2 }] },
];
type Lists = Record<string, Partial<Record<'offered' | 'collected' | 'wanted' | 'not_wanted', number[]>>>;

/** Falešné API: seznamy uživatelů s průnikem filtrů a stránkováním jako skutečné API. */
function fake(lists: Lists = {}, catalogue = 1000) {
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
  return { service: new CwgService(new CwgApi('http://test', fetchImpl)), queries, maxRunning: () => maxRunning };
}

test('výměna vynechá vlastněná a nechtěná CWG, sháněná dá první', async () => {
  const { service } = fake({
    Alfa: { offered: [1, 2, 3, 4, 5], collected: [7] },
    Beta: { collected: [1, 5], not_wanted: [2], wanted: [4, 5], offered: [7, 8] },
  });
  const [ab, ba] = (await service.compareTrade('alfa', 'Beta', 50)).directions;
  assert.deepEqual(ab!.items.map(i => i.id), [4, 5, 3]);
  assert.equal(ab!.wanted_total, 2);
  assert.equal(ab!.items[0]!.pieces, 2); // počet kusů Alfy, ne prvního nabízejícího
  assert.deepEqual(ba!.items.map(i => i.id), [8]);
});

test('výměna načte všechny stránky a nepřekročí tři dotazy najednou', async () => {
  const range = Array.from({ length: 250 }, (_, i) => i + 1);
  const f = fake({ Alfa: { offered: range }, Beta: { collected: range.slice(0, 249) } });
  const [ab] = (await f.service.compareTrade('Alfa', 'Beta', 10)).directions;
  assert.equal(ab!.offers_total, 250);
  assert.deepEqual(ab!.items.map(i => i.id), [250]);
  assert.equal(ab!.offers_incomplete, undefined);
  assert.equal(f.maxRunning(), 3);
});

test('neznámý uživatel je chyba s podobnými jmény, ne prázdný seznam', async () => {
  const { service } = fake();
  const list = (user: string) => service.userList({ user, list: 'offers', order: 'name', limit: 5, offset: 0 });
  await assert.rejects(list('Alf'), (e: Error) => e instanceof CwgError && e.message.includes('„Alfa & spol“'));
  await assert.rejects(list('Nikdo'), CwgError);
});

test('soukromý profil: seznamy, porovnání ani počty server nevydá', async () => {
  const { service, queries } = fake({ Tajný: { collected: [1], offered: [2] } });
  for (const list of ['collection', 'offers', 'wants', 'not_wanted'] as const) {
    await assert.rejects(service.userList({ user: 'Tajný', list, order: 'name', limit: 5, offset: 0 }), /soukromý profil/);
  }
  await assert.rejects(service.compareTrade('Alfa', 'Tajný', 5), /soukromý profil/);
  assert.equal(queries.length, 0);
  assert.deepEqual((await service.findUsers('taj', 5)).items, [{ id: 4, name: 'Tajný', private: true }]);
});

test('štítky: id i anglický název, stejné id ve více kategoriích, neznámý je chyba', async () => {
  const { service, queries } = fake();
  const search = (tags: string[]) => service.search({ tags, order: 'name', limit: 5, offset: 0 });
  await search(['czech', 'Personal']);
  assert.deepEqual(queries[0]!.filter.tags, [{ category: 'country', name: 'Czech' }, { category: 'origin', name: 'Osobní' }]);
  await assert.rejects(search(['Nesmysl']), CwgError);
});

test('stránkování vrací next_offset jen když je co číst dál', async () => {
  const { service } = fake({}, 7);
  assert.equal((await service.search({ order: 'name', limit: 5, offset: 0 })).next_offset, 5);
  assert.equal((await service.search({ order: 'name', limit: 5, offset: 5 })).next_offset, undefined);
});

test('řazení podle katalogového čísla dá CWG bez čísla na konec a stránky navazují', async () => {
  const { service } = fake({}, 7);
  const seen: number[] = [];
  let offset: number | undefined = 0;
  while (offset !== undefined) {
    const page: Awaited<ReturnType<typeof service.search>> = await service.search({ order: 'cat_no', limit: 2, offset });
    assert.equal(page.total, 7);
    seen.push(...page.items.map(i => i.id));
    offset = page.next_offset;
  }
  assert.deepEqual(seen, [2, 4, 6, 1, 3, 5, 7]);
  const official = await service.search({ order: 'cat_no', official: true, limit: 5, offset: 0 });
  assert.deepEqual([official.total, official.items.length], [3, 3]);
});

test('detail vrací majitele jen na vyžádání a chce právě jeden klíč', async () => {
  const { service } = fake();
  assert.equal((await service.detail({ id: 1 }, false)).items[0]!.owners, undefined);
  const detail = (await service.detail({ id: 1 }, true)).items[0]!;
  assert.deepEqual(detail.owners!.map(o => o.user), ['Beta']); // Tajný má soukromý profil
  assert.equal(detail.private_owners, 1);
  await assert.rejects(service.detail({}, false), CwgError);
  await assert.rejects(service.detail({ id: 1, cat_no: 'x' }, false), CwgError);
});

test('chyby API a sítě jsou srozumitelné a neblokují další dotazy', async () => {
  let call = 0;
  const api = new CwgApi('http://test', (async () => {
    call++;
    if (call === 1) return new Response('{}', { status: 429 });
    if (call === 2) throw new TypeError('fetch failed');
    if (call === 3) return new Response('<html>');
    return new Response('{"items":[],"count":0}');
  }) as unknown as typeof fetch);
  const query = () => api.queryXwg({}, { attributes: ['id'] });
  for (const pattern of [/příliš mnoho/, /připojit/, /JSON/]) await assert.rejects(query(), pattern);
  assert.equal((await query()).count, 0);
});
