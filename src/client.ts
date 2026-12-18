import {
  SearloAPIError,
  SearloAuthError,
  SearloError,
  SearloInsufficientCreditsError,
  SearloRateLimitError,
} from "./errors";

const DEFAULT_BASE_URL = "https://api.searlo.tech/api/v1";

export interface SearloOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  /**
   * Retries for a retryable failure (a 429, or a 5xx/503 the API marks
   * `retryable`), waiting the API's Retry-After (capped at 30 s) or an
   * exponential backoff. Default 0: no retries.
   */
  maxRetries?: number;
}

const MAX_RETRY_WAIT_MS = 30_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SearchOptions {
  num?: number;
  page?: number;
  safe?: string;
  gl?: string;
  hl?: string;
  engine?: string;
  /** Only results from the last n days/weeks/months/years: "d7", "w2", "m6", "y1". */
  dateRestrict?: string;
  /** Language restriction, e.g. "lang_en". */
  lr?: string;
  /** false skips the cached copy and searches now (same credits). */
  cache?: boolean;
  /** @deprecated Ignored: answers are always JSON. Kept so existing code compiles. */
  format?: string;
}

export interface ImageSearchOptions extends Omit<SearchOptions, "engine" | "format" | "dateRestrict" | "lr" | "cache"> {
  size?: string;
  imgType?: string;
  imgColorType?: string;
}

export interface NewsSearchOptions extends Omit<SearchOptions, "engine" | "format" | "safe" | "dateRestrict" | "lr" | "cache"> {
  dateRestrict?: string;
}

export interface AdvancedSearchOptions {
  num?: number;
  dateRange?: string;
  fileType?: string;
  exactTerms?: string;
  excludeTerms?: string;
  site?: string;
}

/** How fresh an answer the caller will accept. */
export interface CacheOptions {
  /** Oldest acceptable cached answer, in seconds. 0 = always fetch live. */
  maxAge?: number;
  /** Legacy switch; `false` is the same as `maxAge: 0`. */
  cache?: boolean;
}

/**
 * One in-page step, run in order before the page is read. Every step is
 * best-effort and its outcome comes back with the content. Implies `render`.
 */
export interface ScrapeAction {
  type: "click" | "type" | "press" | "scroll" | "wait" | "waitForSelector" | "evaluate";
  selector?: string;
  text?: string;
  key?: string;
  ms?: number;
  script?: string;
}

export interface ScrapeOptions extends CacheOptions {
  formats?: string[];
  render?: boolean;
  onlyMainContent?: boolean;
  includeLinks?: boolean;
  includeImages?: boolean;
  excludeSelectors?: string[];
  waitForSelector?: string;
  timeout?: number;
  actions?: ScrapeAction[];
  chunk?: boolean;
  chunkMaxTokens?: number;
}

export interface MapOptions extends CacheOptions {
  limit?: number;
  search?: string;
  includeSubdomains?: boolean;
  sitemapOnly?: boolean;
}

export interface Webhook {
  url: string;
  secret?: string;
}

export interface BatchScrapeOptions extends CacheOptions {
  formats?: string[];
  render?: boolean;
  onlyMainContent?: boolean;
  concurrency?: number;
  storeContent?: boolean;
  webhook?: Webhook;
}

export interface CrawlOptions {
  maxDepth?: number;
  limit?: number;
  includePaths?: string[];
  excludePaths?: string[];
  formats?: string[];
  allowSubdomains?: boolean;
  allowExternal?: boolean;
  respectRobots?: boolean;
  concurrency?: number;
  render?: boolean;
  useSitemap?: boolean;
  storeContent?: boolean;
  webhook?: Webhook;
}

/** A flat `field: type` map — the same shape /extract and AI answers both take. */
export type FieldSchema = Record<
  string,
  "string" | "number" | "integer" | "float" | "boolean" | "array"
>;

export interface AiOptions {
  /** Which answer engine to ask. Omit it to use the API's default engine. */
  engine?: "perplexity" | "chatgpt" | "copilot" | "gemini" | "aimode" | "grok";
  gl?: string;
  hl?: string;
  mode?: string;
  model?: string;
  location?: string;
  /** `false` forces a fresh run instead of a recent cached answer. */
  cache?: boolean;
}

/** Client for the Searlo API. */
export class Searlo {
  private apiKey: string;
  private baseUrl: string;
  private timeoutMs: number;
  private maxRetries: number;

  constructor(options: SearloOptions = {}) {
    // `process` does not exist in browsers, Deno or edge workers; there the key
    // must be passed explicitly, and a missing one should say so rather than
    // throw a ReferenceError.
    const envKey =
      typeof process !== "undefined" ? process.env?.SEARLO_API_KEY : undefined;
    const apiKey = options.apiKey ?? envKey;
    if (!apiKey) {
      throw new SearloError(
        "No API key provided. Pass { apiKey } or set the SEARLO_API_KEY " +
          "environment variable. Get a free key with 3,000 credits at " +
          "https://dashboard.searlo.tech"
      );
    }
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 0));
  }

  private async request<T>(
    method: string,
    path: string,
    params?: Record<string, unknown>,
    body?: unknown,
    timeoutMs?: number
  ): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.requestOnce<T>(method, path, params, body, timeoutMs);
      } catch (err) {
        if (!(err instanceof SearloAPIError) || !err.retryable || attempt >= this.maxRetries) throw err;
        const wait = err.retryAfter !== undefined ? err.retryAfter * 1000 : 500 * 2 ** attempt;
        await sleep(Math.min(MAX_RETRY_WAIT_MS, Math.max(0, wait)));
      }
    }
  }

  private async requestOnce<T>(
    method: string,
    path: string,
    params?: Record<string, unknown>,
    body?: unknown,
    // Per-call override. The default suits a search; a scrape with JS rendering
    // or a crawl start legitimately takes far longer, and inheriting the search
    // timeout would abort work the caller has already been charged for.
    timeoutMs?: number
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs ?? this.timeoutMs);

    let resp: Response;
    try {
      resp = await fetch(url.toString(), {
        method,
        headers: {
          "x-api-key": this.apiKey,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      throw new SearloError(`Network error calling Searlo API: ${(err as Error).message}`);
    } finally {
      clearTimeout(timeout);
    }

    const data = await this.safeJson(resp);
    if (resp.status < 400) return data as T;

    // Everything the API said about the failure: code (a name, or 4201-4208 on
    // rate limits) with codeName beside a number, the finer errorCode, the
    // request id (body or X-Request-ID header) and Retry-After.
    const d = (data && typeof data === "object" ? data : {}) as Record<string, any>;
    const header = (name: string): string | null => {
      try {
        return (resp as any).headers?.get?.(name) ?? null;
      } catch {
        return null;
      }
    };
    const retryAfterRaw = header("retry-after") ?? d.retryAfterSec ?? d.retryAfter;
    const retryAfter = retryAfterRaw !== null && retryAfterRaw !== undefined && Number.isFinite(Number(retryAfterRaw)) ? Number(retryAfterRaw) : undefined;
    const opts = {
      statusCode: resp.status,
      retryable: typeof d.retryable === "boolean" ? d.retryable : resp.status === 429,
      code: d.code ?? d.errorCode,
      codeName: d.codeName,
      errorCode: d.errorCode,
      requestId: d.requestId ?? header("x-request-id") ?? undefined,
      retryAfter,
      body: data,
    };
    const message: string = d.message ?? `Searlo API error (${resp.status})`;
    if (resp.status === 401) throw new SearloAuthError(message, opts);
    if (resp.status === 402) throw new SearloInsufficientCreditsError(message, opts);
    if (resp.status === 429) throw new SearloRateLimitError(message, opts);
    throw new SearloAPIError(message, opts);
  }

  private async safeJson(resp: Response): Promise<unknown> {
    try {
      return await resp.json();
    } catch {
      return { message: await resp.text().catch(() => "") };
    }
  }

  /** Web search — organic results, knowledge panels, featured snippets. */
  search(query: string, opts: SearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/web", {
      q: query,
      limit: opts.num ?? 10,
      page: opts.page ?? 1,
      safe: opts.safe,
      gl: opts.gl,
      hl: opts.hl,
      engine: opts.engine,
      dateRestrict: opts.dateRestrict,
      lr: opts.lr,
      cache: opts.cache,
    });
  }

  /** Image search results. */
  images(query: string, opts: ImageSearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/images", {
      q: query,
      limit: opts.num ?? 10,
      page: opts.page ?? 1,
      size: opts.size,
      imgType: opts.imgType,
      imgColorType: opts.imgColorType,
      gl: opts.gl,
      hl: opts.hl,
    });
  }

  /** News search results. */
  news(query: string, opts: NewsSearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/news", {
      q: query,
      limit: opts.num ?? 10,
      page: opts.page ?? 1,
      dateRestrict: opts.dateRestrict,
      gl: opts.gl,
      hl: opts.hl,
    });
  }

  /** Video search results. */
  videos(query: string, opts: SearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/videos", {
      q: query,
      limit: opts.num ?? 10,
      page: opts.page ?? 1,
      safe: opts.safe,
      gl: opts.gl,
      hl: opts.hl,
    });
  }

  /** Search results restricted to a single site (`site:` operator). */
  siteSearch(query: string, site: string, opts: SearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/site", {
      q: query,
      site,
      limit: opts.num ?? 10,
      page: opts.page ?? 1,
    });
  }

  /** Advanced search with dork-style operators (file type, exact/exclude terms). */
  advanced(query: string, opts: AdvancedSearchOptions = {}): Promise<any> {
    return this.request("GET", "/search/advanced", {
      q: query,
      limit: opts.num ?? 10,
      dateRange: opts.dateRange,
      fileType: opts.fileType,
      exactTerms: opts.exactTerms,
      excludeTerms: opts.excludeTerms,
      site: opts.site,
    });
  }

  /** Autocomplete suggestions for a partial query. */
  suggestions(query: string, opts: { limit?: number; hl?: string } = {}): Promise<any> {
    return this.request("GET", "/search/suggestions", {
      q: query,
      limit: opts.limit ?? 10,
      hl: opts.hl ?? "en",
    });
  }

  /** Run up to 10 plain-text queries in a single request. 1 credit per query. */
  async batch(queries: string[]): Promise<any> {
    if (!queries?.length || queries.length > 10) {
      throw new SearloError("batch() accepts 1-10 queries per call.");
    }
    return this.request("POST", "/search/batch", undefined, { queries });
  }

  /** Shopping results: product, price, merchant, rating and a link to buy. */
  shopping(query: string, opts: { num?: number; gl?: string; hl?: string } = {}): Promise<any> {
    return this.request("GET", "/search/shopping", {
      q: query,
      limit: opts.num ?? 20,
      gl: opts.gl,
      hl: opts.hl,
    });
  }

  // -- Web data --------------------------------------------------------------
  // These run a real fetch against the open web, so they carry their own
  // timeouts rather than the search default.

  /**
   * Scrape one URL into the formats you ask for.
   *
   * `maxAge` is the freshness dial: 0 always fetches live, N serves a cached
   * answer only if it is younger than N seconds. A fetch your freshness request
   * forces costs double - a cache hit costs us nothing, an origin fetch costs
   * proxy egress and an exit identity.
   */
  scrape(url: string, opts: ScrapeOptions = {}): Promise<any> {
    return this.request("POST", "/scrape", undefined, { url, ...opts }, 90000);
  }

  /** Discover a site's URLs without fetching their content. */
  map(url: string, opts: MapOptions = {}): Promise<any> {
    return this.request("POST", "/map", undefined, { url, ...opts }, 90000);
  }

  /** URLs plus a field schema, out comes structured data. Billed per URL. */
  extract(urls: string[], schema: FieldSchema, opts: { useLlm?: boolean } = {}): Promise<any> {
    return this.request("POST", "/extract", undefined, { urls, schema, ...opts }, 120000);
  }

  /** Search, then scrape the top results, in one call. */
  searchAndScrape(
    query: string,
    opts: ScrapeOptions & { limit?: number; scrape?: boolean } = {}
  ): Promise<any> {
    return this.request("POST", "/search-and-scrape", undefined, { q: query, ...opts }, 120000);
  }

  /** Rendered screenshot of a page. */
  screenshot(url: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("POST", "/screenshot", undefined, { url, ...opts }, 90000);
  }

  /** Rendered PDF of a page. */
  pdf(url: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("POST", "/pdf", undefined, { url, ...opts }, 90000);
  }

  /**
   * Scrape many URLs as one job. Returns immediately with a job id.
   *
   * URLs are de-duplicated before queueing, so the same page written two ways
   * is one fetch and one credit - compare `submitted` with `urlCount` in the
   * response.
   */
  batchScrape(urls: string[], opts: BatchScrapeOptions = {}): Promise<any> {
    return this.request("POST", "/scrape/batch", undefined, { urls, ...opts }, 60000);
  }

  /** Start a crawl. Returns a job id; poll `crawlStatus` or use a webhook. */
  crawl(url: string, opts: CrawlOptions = {}): Promise<any> {
    return this.request("POST", "/crawl", undefined, { url, ...opts }, 60000);
  }

  /** Status and progress of a crawl or batch job. */
  crawlStatus(jobId: string): Promise<any> {
    return this.request("GET", `/crawl/${encodeURIComponent(jobId)}`);
  }

  /** Cursor-paginated results of a crawl or batch job. */
  crawlResults(
    jobId: string,
    opts: { limit?: number; cursor?: string; status?: string } = {}
  ): Promise<any> {
    return this.request(
      "GET",
      `/crawl/${encodeURIComponent(jobId)}/results`,
      opts as Record<string, unknown>
    );
  }

  /** Cancel a running job. Pages already fetched are kept and stay billed. */
  cancelCrawl(jobId: string): Promise<any> {
    return this.request("DELETE", `/crawl/${encodeURIComponent(jobId)}`);
  }

  /** List this account's crawl and batch jobs. */
  crawls(opts: { limit?: number; status?: string } = {}): Promise<any> {
    return this.request("GET", "/crawl", opts as Record<string, unknown>);
  }

  // -- AI answers ------------------------------------------------------------

  /**
   * Ask an AI answer engine. The answer comes back with the sources it cited
   * and the unique cited domains. The price depends on the engine; see
   * `capabilities()`.
   */
  ai(query: string, opts: AiOptions = {}): Promise<any> {
    return this.request("GET", "/search/ai", { q: query, ...opts }, undefined, 120000);
  }

  // -- SERP and verticals ----------------------------------------------------

  /** The full results page: organic results plus the AI overview, ads, related questions and knowledge panel. */
  serp(query: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("GET", "/search/serp", { q: query, ...opts }, undefined, 60000);
  }

  /** Maps and local results: places with rating, address, phone and hours. */
  maps(query: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("GET", "/search/maps", { q: query, ...opts }, undefined, 60000);
  }

  /** Scholarly articles: authors, venue, year and citation counts. */
  scholar(query: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("GET", "/search/scholar", { q: query, ...opts }, undefined, 60000);
  }

  /** Patent search. */
  patents(query: string, opts: Record<string, unknown> = {}): Promise<any> {
    return this.request("GET", "/search/patents", { q: query, ...opts }, undefined, 60000);
  }

  // -- Email -----------------------------------------------------------------

  /**
   * Verify one mailbox by real SMTP probe.
   *
   * `accept_all` means the server answers for every address, so the mailbox
   * itself is unconfirmed. That is distinct from `unknown` with
   * `details.rcptUnreliable`, which means the RCPT stage proved nothing.
   */
  verifyEmail(email: string): Promise<any> {
    return this.request("POST", "/email-verifier/verify", undefined, { email }, 60000);
  }

  /** What this deployment can currently serve, and at what price. */
  capabilities(): Promise<any> {
    return this.request("GET", "/search/capabilities");
  }

  /** Current credit balance for this API key's account. */
  balance(): Promise<any> {
    return this.request("GET", "/credit/balance");
  }
}
