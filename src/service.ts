import { CwgError, type CwgApi, type Page, type User, type Xwg, type XwgFilter } from './api.ts';

export const SITE = 'https://www.cwg-kolekce.eu';
/** Největší nabídka v CWG Kolekci měla 12/2026 asi 5300 položek. */
export const MAX_OFFERS = 6000;

const USER_ATTRIBUTES = ['id', 'name', 'private'];
const USER_CHUNK = 500;
const LIST_ATTRIBUTES = ['id', 'name', 'version', 'cat_no', 'note', 'tags', 'images'];

export type ListKind = 'collection' | 'offers' | 'wants' | 'not_wanted';
const LIST_FILTER = {
  collection: 'collected', offers: 'offered', wants: 'wanted', not_wanted: 'not_wanted',
} as const satisfies Record<ListKind, keyof XwgFilter>;

const ORDERS = {
  name: ['name:ASC', 'version:ASC'],
  newest: ['published:DESC'],
  cat_no: ['cat_no:ASC'],
} as const;
export type Order = keyof typeof ORDERS;

export interface SearchArgs {
  text?: string | undefined;
  tags?: string[] | undefined;
  created_by?: string | undefined;
  published_since?: string | undefined;
  official?: boolean | undefined;
  order: Order;
  limit: number;
  offset: number;
}

export function xwgUrl(id: number): string {
  return `${SITE}/cwg/index/${id}`;
}

/** Zkrácená podoba CWG do seznamů, bez prázdných hodnot. */
export function brief(x: Xwg) {
  return {
    id: x.id,
    name: x.name,
    version: x.version,
    cat_no: x.cat_no ?? undefined,
    note: x.note || undefined,
    tags: x.tags?.filter(t => t.category).map(t => t.id),
    image: x.images?.find(i => i.type === 'primary')?.url ?? x.images?.[0]?.url,
    url: xwgUrl(x.id),
  };
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('cs') === b.trim().toLocaleLowerCase('cs');
}

export class CwgService {
  readonly #api: CwgApi;

  constructor(api: CwgApi) {
    this.#api = api;
  }

  async search(args: SearchArgs) {
    const filter: XwgFilter = {};
    if (args.text?.trim()) filter.names = [args.text.trim()];
    if (args.tags?.length) filter.tags = await this.#resolveTags(args.tags);
    if (args.created_by) filter.created_by = [(await this.#user(args.created_by)).name];
    if (args.published_since) filter.published_since = `${args.published_since}T00:00:00Z`;
    if (args.official === true) filter.include_unofficial = false;
    if (args.official === false) filter.include_official = false;
    return this.#page(filter, args.order, args.limit, args.offset, LIST_ATTRIBUTES, brief);
  }

  async detail(ref: { id?: number | undefined; cat_no?: string | undefined }, includeOwners: boolean) {
    if ((ref.id === undefined) === (ref.cat_no === undefined)) {
      throw new CwgError('Zadej právě jedno z id a cat_no.');
    }
    const filter: XwgFilter = ref.id !== undefined ? { ids: [ref.id] } : { cat_no: [ref.cat_no!.trim()] };
    const attributes = [...LIST_ATTRIBUTES, 'link', 'published', 'created_by', 'offered'];
    if (includeOwners) attributes.push('collected');
    const { items } = await this.#api.queryXwg(filter, { attributes, limit: 10 });
    if (items.length === 0) throw new CwgError(`CWG ${ref.id ?? ref.cat_no} v katalogu není.`);
    const hidden = await this.#privateIds(items.flatMap(x => [...(x.offered ?? []), ...(x.collected ?? [])].map(e => e.user.id)));
    const visible = <T extends { user: { id: number } }>(entries: T[] | undefined) => (entries ?? []).filter(e => !hidden.has(e.user.id));
    return {
      items: items.map(x => ({
        ...brief(x),
        image: undefined,
        images: x.images?.map(i => ({ url: i.url, type: i.type })),
        link: x.link ?? undefined,
        published: x.published ?? undefined,
        created_by: x.created_by?.name,
        offered_by: visible(x.offered).map(o => ({ user: o.user.name, pieces: o.pieces, comment: o.comment || undefined })),
        owners: includeOwners
          ? visible(x.collected).map(c => ({ user: c.user.name, date: c.date, pieces: c.pieces ?? undefined }))
          : undefined,
        private_owners: includeOwners ? (x.collected ?? []).length - visible(x.collected).length || undefined : undefined,
      })),
    };
  }

  async userList(args: { user: string; list: ListKind; text?: string | undefined; tags?: string[] | undefined; order: Order; limit: number; offset: number }) {
    const user = await this.#publicUser(args.user);
    const filter: XwgFilter = { [LIST_FILTER[args.list]]: [user.name] };
    if (args.text?.trim()) filter.names = [args.text.trim()];
    if (args.tags?.length) filter.tags = await this.#resolveTags(args.tags);
    const offers = args.list === 'offers';
    const page = await this.#page(filter, args.order, args.limit, args.offset,
      offers ? [...LIST_ATTRIBUTES, 'offered'] : LIST_ATTRIBUTES,
      x => {
        const offer = offers ? x.offered?.find(o => o.user.id === user.id) : undefined;
        return { ...brief(x), pieces: offer?.pieces, offer_comment: offer?.comment || undefined };
      });
    return { user: user.name, list: args.list, ...page };
  }

  async findUsers(name: string, limit: number) {
    const { items, count } = await this.#api.queryUsers({ search: [name.trim()] },
      [...USER_ATTRIBUTES, 'registration_date', 'last_login', 'total.unique', 'offers.unique'], limit);
    return {
      total: count,
      items: items.map(u => u.private !== false ? { id: u.id, name: u.name, private: true } : ({
        id: u.id,
        name: u.name,
        collected: u.total?.unique,
        offered: u.offers?.unique,
        registered: u.registration_date ?? undefined,
        last_login: u.last_login ?? undefined,
        url: `${SITE}/users/index/${encodeURIComponent(u.name)}`,
      })),
    };
  }

  /** Co si dva sběratelé mohou navzájem dát ze svých nabídek. */
  async compareTrade(nameA: string, nameB: string, limit: number, offset = 0) {
    const [a, b] = await Promise.all([this.#publicUser(nameA), this.#publicUser(nameB)]);
    if (a.id === b.id) throw new CwgError('Pro porovnání zadej dva různé uživatele.');
    const [aToB, bToA] = await Promise.all([this.#canGive(a, b, limit, offset), this.#canGive(b, a, limit, offset)]);
    return { directions: [aToB, bToA] };
  }

  async listTags(category?: string, text?: string) {
    const needle = text?.trim().toLocaleLowerCase('cs');
    const categories = (await this.#api.tagCategories())
      .filter(c => !category || sameName(c.id, category) || sameName(c.name, category));
    if (categories.length === 0) throw new CwgError(`Kategorie štítků „${category}“ neexistuje. Použij country, origin nebo type.`);
    return {
      categories: categories.map(c => ({
        id: c.id,
        tags: c.tags
          .filter(t => (t.count ?? 0) > 0)
          .filter(t => !needle || [t.id, t.name].some(s => s.toLocaleLowerCase('cs').includes(needle)))
          .sort((x, y) => (y.count ?? 0) - (x.count ?? 0))
          .map(t => ({ id: t.id, name: t.name === t.id ? undefined : t.name, count: t.count })),
      })),
    };
  }

  async #canGive(from: User, to: User, limit: number, offset: number) {
    const { usable, ...totals } = await this.#api.remember(`trade:${from.id}>${to.id}`, () => this.#usable(from, to));
    return {
      from: from.name,
      to: to.name,
      ...totals,
      next_offset: offset + limit < usable.length ? offset + limit : undefined,
      items: usable.slice(offset, offset + limit),
    };
  }

  async #usable(from: User, to: User) {
    const offered: XwgFilter = { offered: [from.name] };
    const [offers, owned, unwanted, wanted] = await Promise.all([
      this.#api.queryAllXwg(offered, ['id', 'name', 'version', 'cat_no', 'offered'], MAX_OFFERS),
      this.#api.queryAllXwg({ ...offered, collected: [to.name] }, ['id'], MAX_OFFERS),
      this.#api.queryAllXwg({ ...offered, not_wanted: [to.name] }, ['id'], MAX_OFFERS),
      this.#api.queryAllXwg({ ...offered, wanted: [to.name] }, ['id'], MAX_OFFERS),
    ]);
    const ids = (p: { items: Xwg[] }) => new Set(p.items.map(x => x.id));
    const ownedIds = ids(owned), unwantedIds = ids(unwanted), wantedIds = ids(wanted);
    // Co příjemce výslovně shání, zůstává, i když už to ve sbírce má.
    const usable = offers.items
      .filter(x => wantedIds.has(x.id) || (!ownedIds.has(x.id) && !unwantedIds.has(x.id)))
      .sort((x, y) => Number(wantedIds.has(y.id)) - Number(wantedIds.has(x.id))
        || (x.name ?? '').localeCompare(y.name ?? '', 'cs') || x.id - y.id)
      .map(x => {
        const offer = x.offered?.find(o => o.user.id === from.id);
        return {
          id: x.id, name: x.name, version: x.version, cat_no: x.cat_no ?? undefined,
          wanted: wantedIds.has(x.id) || undefined,
          pieces: offer?.pieces, offer_comment: offer?.comment || undefined, url: xwgUrl(x.id),
        };
      });
    return {
      offers_total: offers.count,
      offers_incomplete: offers.items.length < offers.count || undefined,
      usable_total: usable.length,
      wanted_total: usable.filter(x => x.wanted).length,
      usable,
    };
  }

  async #page<T>(filter: XwgFilter, order: Order, limit: number, offset: number, attributes: string[], map: (x: Xwg) => T) {
    const query = (f: XwgFilter, l: number, o: number) => this.#api.queryXwg(f, { attributes, limit: l, offset: o, order: [...ORDERS[order]] });
    const mixed = filter.include_official !== false && filter.include_unofficial !== false;
    const { items, count } = order === 'cat_no' && mixed
      ? await this.#numberedFirst(filter, limit, offset, query)
      : await query(filter, limit, offset);
    const next = offset + items.length;
    return { total: count, offset, next_offset: items.length > 0 && next < count ? next : undefined, items: items.map(map) };
  }

  /** API řadí CWG bez katalogového čísla na začátek. Čteme proto zvlášť číslovaná a za ně napojíme ostatní. */
  async #numberedFirst(filter: XwgFilter, limit: number, offset: number, query: (f: XwgFilter, limit: number, offset: number) => Promise<Page<Xwg>>): Promise<Page<Xwg>> {
    const numbered = await query({ ...filter, include_unofficial: false }, limit, offset);
    const missing = limit - numbered.items.length;
    // I když je stránka plná, potřebujeme počet ostatních do celkového součtu.
    const rest = await query({ ...filter, include_official: false }, Math.max(missing, 1), Math.max(offset - numbered.count, 0));
    return { count: numbered.count + rest.count, items: [...numbered.items, ...rest.items.slice(0, missing)] };
  }

  /** API neznámé jméno tiše bere jako prázdný seznam, proto uživatele nejdřív ověříme. */
  async #user(name: string): Promise<User> {
    const wanted = name.trim();
    const { items } = await this.#api.queryUsers({ names: [wanted] }, USER_ATTRIBUTES, 10);
    const exact = items.find(u => u.name === wanted) ?? items[0];
    if (exact) return exact;
    const similar = await this.#api.queryUsers({ search: [wanted] }, USER_ATTRIBUTES, 10);
    const names = similar.items.map(u => `„${u.name}“`).join(', ');
    throw new CwgError(`Uživatel „${name}“ v CWG Kolekci není.${names ? ` Podobná jména: ${names}.` : ''}`);
  }

  /** Soukromé profily respektujeme: jejich sbírku ani seznamy nečteme. */
  async #publicUser(name: string): Promise<User> {
    const user = await this.#user(name);
    if (user.private !== false) throw new CwgError(`Uživatel „${user.name}“ má soukromý profil, jeho sbírka ani seznamy nejsou veřejné.`);
    return user;
  }

  /** Id uživatelů se soukromým profilem mezi zadanými. */
  async #privateIds(ids: number[]): Promise<Set<number>> {
    const unique = [...new Set(ids)];
    const chunks: number[][] = [];
    for (let i = 0; i < unique.length; i += USER_CHUNK) chunks.push(unique.slice(i, i + USER_CHUNK));
    const pages = await Promise.all(chunks.map(c => this.#api.queryUsers({ ids: c }, USER_ATTRIBUTES, USER_CHUNK)));
    const publicIds = new Set(pages.flatMap(p => p.items).filter(u => u.private === false).map(u => u.id));
    return new Set(unique.filter(id => !publicIds.has(id)));
  }

  async #resolveTags(tags: string[]) {
    const all = (await this.#api.tagCategories()).flatMap(c => c.tags.map(t => ({ category: c.id, id: t.id, name: t.name })));
    return tags.flatMap(tag => {
      const byId = all.filter(t => sameName(t.id, tag) || sameName(`${t.category}:${t.id}`, tag));
      const found = byId.length ? byId : all.filter(t => sameName(t.name, tag) || sameName(`${t.category}:${t.name}`, tag));
      if (found.length === 0) throw new CwgError(`Štítek „${tag}“ neexistuje. Platné štítky vypíše nástroj list_tags.`);
      const unique = new Map(found.map(t => [`${t.category}/${t.id}`, { category: t.category, name: t.id }]));
      const matches = [...unique.values()];
      // Různé kategorie znamenají „a zároveň“, tiše vybrat všechny by výsledek nečekaně zúžilo.
      if (new Set(matches.map(t => t.category)).size > 1) {
        throw new CwgError(`Štítek „${tag}“ je ve více kategoriích. Upřesni ho: ${matches.map(t => `„${t.category}:${t.name}“`).join(' nebo ')}.`);
      }
      return matches;
    });
  }
}
