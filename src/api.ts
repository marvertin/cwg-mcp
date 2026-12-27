/** Tenký klient veřejného REST API v2 CWG Kolekce. Používá jen čtecí koncové body bez přihlášení. */

import { VERSION } from './version.ts';

export const DEFAULT_BASE_URL = 'https://www.cwg-kolekce.eu/api/v2';
export const PAGE_SIZE = 100;
const MAX_PARALLEL = 3;
const TIMEOUT_MS = 30_000;
const CANCELLED = 'Dotaz byl zrušen.';
const RESULT_TTL_MS = 5 * 60 * 1000;
const MAX_RESULTS = 10;
const TAGS_TTL_MS = 60 * 60 * 1000;

export interface UserRef { id: number; name: string }
export interface Tag { id: string; name: string; category?: { id: string; name: string } }
export interface Offer { pieces: number; comment: string | null; user: UserRef }
export interface Collected { date: string; pieces: number | null; user: UserRef }
export interface Xwg {
  id: number;
  name?: string;
  version?: string;
  cat_no?: string | null;
  note?: string | null;
  link?: string | null;
  tags?: Tag[];
  images?: { url: string; type: string }[];
  published?: string | null;
  created_by?: UserRef | null;
  offered?: Offer[];
  collected?: Collected[];
}
export interface XwgFilter {
  ids?: number[];
  names?: string[];
  cat_no?: string[];
  created_by?: string[];
  collected?: string[];
  offered?: string[];
  wanted?: string[];
  not_wanted?: string[];
  tags?: { category: string; name: string }[];
  include_official?: boolean;
  include_unofficial?: boolean;
  published_since?: string;
}
export interface UserFilter { ids?: number[]; names?: string[]; search?: string[] }
export interface XwgDisplay { attributes: string[]; limit?: number; offset?: number; order?: string[] }
export interface Page<T> { items: T[]; count: number }
export interface TagCategory { id: string; name: string; tags: { id: string; name: string; count: number | null }[] }
export interface User extends UserRef {
  private?: boolean;
  registration_date?: string | null;
  last_login?: string | null;
  total?: { unique?: number; pieces?: number };
  offers?: { unique?: number; pieces?: number };
}

/** Chyba, jejíž text je určený uživateli. */
export class CwgError extends Error {}

/** Stav společný všem voláním: omezení souběhu, zapamatované štítky a výsledky. */
interface Shared {
  active: number;
  waiting: (() => void)[];
  tags: { at: number; value: Promise<TagCategory[]> } | undefined;
  results: Map<string, { at: number; value: unknown }>;
}

export class CwgApi {
  readonly #baseUrl: string;
  readonly #fetch: typeof fetch;
  #shared: Shared = { active: 0, waiting: [], tags: undefined, results: new Map() };
  /** Jen u klienta pro jedno volání nástroje, viz forCall. */
  #failed: AbortController | undefined;
  #signal: AbortSignal | undefined;

  constructor(baseUrl: string = DEFAULT_BASE_URL, fetchImpl: typeof fetch = fetch) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#fetch = fetchImpl;
  }

  /**
   * Klient pro jedno volání nástroje. Po první chybě nebo po zrušení volání už neposílá další dotazy,
   * aby server nezatěžoval web kvůli výsledku, který nikdo nedostane.
   */
  forCall(signal?: AbortSignal): CwgApi {
    const api = this.#sibling();
    api.#failed = new AbortController();
    api.#signal = signal ? AbortSignal.any([signal, api.#failed.signal]) : api.#failed.signal;
    return api;
  }

  queryXwg(filter: XwgFilter, display: XwgDisplay): Promise<Page<Xwg>> {
    return this.#request('/xwg/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter, display }),
    });
  }

  /** Načte všechny stránky, nejvýš `max` položek. Řadí podle id, aby stránkování bylo stabilní. */
  async queryAllXwg(filter: XwgFilter, attributes: string[], max: number): Promise<Page<Xwg>> {
    const load = (offset: number) => this.queryXwg(filter, {
      attributes, offset, limit: Math.min(PAGE_SIZE, max - offset), order: ['id:ASC'],
    });
    const first = await load(0);
    const offsets: number[] = [];
    for (let o = PAGE_SIZE; o < Math.min(first.count, max); o += PAGE_SIZE) offsets.push(o);
    const pages = [first];
    // Po dávkách, ať dlouhý seznam nezaplní frontu a krátká volání nečekají až za ním.
    for (let i = 0; i < offsets.length; i += MAX_PARALLEL) {
      pages.push(...await Promise.all(offsets.slice(i, i + MAX_PARALLEL).map(load)));
    }
    return { count: first.count, items: pages.flatMap(p => p.items) };
  }

  /** Krátce si pamatuje hotový výsledek, aby se kvůli další stránce nestahovalo vše znovu. Chyby neukládá. */
  async remember<T>(key: string, load: () => Promise<T>): Promise<T> {
    const { results } = this.#shared;
    const known = results.get(key);
    if (known && Date.now() - known.at < RESULT_TTL_MS) return known.value as T;
    const value = await load();
    results.delete(key);
    results.set(key, { at: Date.now(), value });
    if (results.size > MAX_RESULTS) results.delete(results.keys().next().value!);
    return value;
  }

  tagCategories(): Promise<TagCategory[]> {
    const shared = this.#shared;
    if (!shared.tags || Date.now() - shared.tags.at > TAGS_TTL_MS) {
      // Štítky sdílí všechna volání, proto je zrušení jednoho z nich nesmí přerušit.
      const value = this.#sibling().#request<TagCategory[]>('/tags/categories');
      shared.tags = { at: Date.now(), value };
      value.catch(() => { shared.tags = undefined; });
    }
    return shared.tags.value;
  }

  /** `search` hledá část jména, `names` celé jméno bez ohledu na velikost písmen. */
  queryUsers(filter: UserFilter, attributes: string[], limit: number): Promise<Page<User>> {
    return this.#request('/users/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter, display: { attributes, limit, order: ['name:ASC'] } }),
    });
  }

  #sibling(): CwgApi {
    const api = new CwgApi(this.#baseUrl, this.#fetch);
    api.#shared = this.#shared;
    return api;
  }

  async #request<T>(path: string, init: RequestInit = {}): Promise<T> {
    await this.#acquire();
    try {
      if (this.#signal?.aborted) throw new CwgError(CANCELLED);
      let response: Response;
      let body: string;
      try {
        response = await this.#fetch(this.#baseUrl + path, {
          ...init,
          headers: { Accept: 'application/json', 'User-Agent': `cwg-mcp/${VERSION}`, ...init.headers },
          signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(this.#signal ? [this.#signal] : [])]),
        });
        body = await response.text();
      } catch (e) {
        if (this.#signal?.aborted) throw new CwgError(CANCELLED);
        if (e instanceof Error && e.name === 'TimeoutError') {
          throw new CwgError(`CWG Kolekce neodpověděla do ${TIMEOUT_MS / 1000} sekund. Zkus to později.`);
        }
        throw new CwgError('K serveru CWG Kolekce se nepodařilo připojit. Zkontroluj připojení k internetu.');
      }
      if (response.status === 429) throw new CwgError('CWG Kolekce hlásí příliš mnoho dotazů. Zkus to za chvíli.');
      if (!response.ok) throw new CwgError(`CWG Kolekce vrátila chybu ${response.status}: ${body.slice(0, 300)}`);
      try {
        return JSON.parse(body) as T;
      } catch {
        throw new CwgError('CWG Kolekce vrátila odpověď, která není platný JSON.');
      }
    } catch (e) {
      this.#failed?.abort();
      throw e;
    } finally {
      this.#release();
    }
  }

  async #acquire(): Promise<void> {
    if (this.#shared.active < MAX_PARALLEL) { this.#shared.active++; return; }
    // Místo předává #release přímo čekajícímu, počet běžících se nemění.
    await new Promise<void>(resolve => this.#shared.waiting.push(resolve));
  }

  #release(): void {
    const next = this.#shared.waiting.shift();
    if (next) next(); else this.#shared.active--;
  }
}
