/** Tenký klient veřejného REST API v2 CWG Kolekce. Používá jen čtecí koncové body bez přihlášení. */

export const DEFAULT_BASE_URL = 'https://www.cwg-kolekce.eu/api/v2';
export const PAGE_SIZE = 100;
const MAX_PARALLEL = 3;
const TIMEOUT_MS = 30_000;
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

export class CwgApi {
  readonly #baseUrl: string;
  readonly #fetch: typeof fetch;
  #active = 0;
  readonly #waiting: (() => void)[] = [];
  #tags: { at: number; value: Promise<TagCategory[]> } | undefined;

  constructor(baseUrl: string = DEFAULT_BASE_URL, fetchImpl: typeof fetch = fetch) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#fetch = fetchImpl;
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
    const rest = await Promise.all(offsets.map(load));
    return { count: first.count, items: [first, ...rest].flatMap(p => p.items) };
  }

  tagCategories(): Promise<TagCategory[]> {
    if (!this.#tags || Date.now() - this.#tags.at > TAGS_TTL_MS) {
      const value = this.#request<TagCategory[]>('/tags/categories');
      this.#tags = { at: Date.now(), value };
      value.catch(() => { this.#tags = undefined; });
    }
    return this.#tags.value;
  }

  /** `search` hledá část jména, `names` celé jméno bez ohledu na velikost písmen. */
  queryUsers(filter: UserFilter, attributes: string[], limit: number): Promise<Page<User>> {
    return this.#request('/users/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter, display: { attributes, limit, order: ['name:ASC'] } }),
    });
  }

  async #request<T>(path: string, init: RequestInit = {}): Promise<T> {
    await this.#acquire();
    try {
      let response: Response;
      let body: string;
      try {
        response = await this.#fetch(this.#baseUrl + path, {
          ...init,
          headers: { Accept: 'application/json', 'User-Agent': 'cwg-mcp', ...init.headers },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        body = await response.text();
      } catch (e) {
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
    } finally {
      this.#release();
    }
  }

  async #acquire(): Promise<void> {
    if (this.#active < MAX_PARALLEL) { this.#active++; return; }
    // Místo předává #release přímo čekajícímu, počet běžících se nemění.
    await new Promise<void>(resolve => this.#waiting.push(resolve));
  }

  #release(): void {
    const next = this.#waiting.shift();
    if (next) next(); else this.#active--;
  }
}
