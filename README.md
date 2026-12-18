# searlo

Official JavaScript/TypeScript client for the [Searlo](https://searlo.tech) API:
live search results as clean JSON. Web, news, maps, shopping, full results pages,
AI answers, web data and email verification, with one API key and one credit pool.

## Quick start

```bash
npm install github:eCodeVoyager/searlo-js
```

The npm package (`npm install searlo`) is not published yet; until it is, install
from GitHub as above (the package builds itself on install).

```js
import { Searlo } from "searlo";
const searlo = new Searlo({ apiKey: "sk_..." }); // or set SEARLO_API_KEY
console.log((await searlo.search("best crm for startups")).organic);
```

Get a free API key with 3,000 credits (no card required) at
[dashboard.searlo.tech](https://dashboard.searlo.tech).

Top-level `await` needs an ES module (a `.mjs` file or `"type": "module"`).
CommonJS works too: `const { Searlo } = require("searlo")`, then call the
methods inside an `async` function. TypeScript types ship with the package.

## Working with results

```ts
import { Searlo } from "searlo";

const searlo = new Searlo(); // reads SEARLO_API_KEY

const results = await searlo.search("best crm for startups", { gl: "us", num: 10 });
for (const item of results.organic) {
  console.log(item.position, item.title, item.link);
}
```

## Methods

### Search

| Method | Endpoint | Notes |
|---|---|---|
| `search(query, opts?)` | `/search/web` | Organic results, knowledge panels, snippets |
| `images(query, opts?)` | `/search/images` | Image search |
| `news(query, opts?)` | `/search/news` | News search |
| `videos(query, opts?)` | `/search/videos` | Video search |
| `siteSearch(query, site, opts?)` | `/search/site` | `site:` operator |
| `advanced(query, opts?)` | `/search/advanced` | File type, exact/exclude terms |
| `suggestions(query, opts?)` | `/search/suggestions` | Autocomplete |
| `batch(queries)` | `/search/batch` | Up to 10 queries per call |
| `shopping(query, opts?)` | `/search/shopping` | Products, prices, merchants |
| `serp(query, opts?)` | `/search/serp` | Full results page: AI overview, ads, related questions, knowledge panel |
| `maps(query, opts?)` | `/search/maps` | Maps and local results |
| `scholar(query, opts?)` | `/search/scholar` | Scholarly articles and citations |
| `patents(query, opts?)` | `/search/patents` | Patents |

### Web data

| Method | Endpoint | Notes |
|---|---|---|
| `scrape(url, opts?)` | `/scrape` | One URL as markdown, html, links, tables, JSON-LD |
| `map(url, opts?)` | `/map` | Every URL a site publishes |
| `extract(urls, schema, opts?)` | `/extract` | URLs + field schema → structured data |
| `searchAndScrape(query, opts?)` | `/search-and-scrape` | Search, then fetch the top results |
| `batchScrape(urls, opts?)` | `/scrape/batch` | Up to 1000 URLs as one job |
| `crawl(url, opts?)` | `/crawl` | Start a crawl job |
| `crawlStatus(jobId)` | `/crawl/:id` | Job status and progress |
| `crawlResults(jobId, opts?)` | `/crawl/:id/results` | Cursor-paginated results |
| `cancelCrawl(jobId)` | `/crawl/:id` | Cancel; fetched pages are kept |
| `crawls(opts?)` | `/crawl` | List your jobs |
| `screenshot(url, opts?)` | `/screenshot` | Rendered screenshot |
| `pdf(url, opts?)` | `/pdf` | Rendered PDF |

### AI answers and email

| Method | Endpoint | Notes |
|---|---|---|
| `ai(query, opts?)` | `/search/ai` | An AI answer engine's answer, with the sources it cited |
| `verifyEmail(email)` | `/email-verifier/verify` | Real SMTP probe |

### Account

| Method | Endpoint | Notes |
|---|---|---|
| `capabilities()` | `/search/capabilities` | What this deployment serves, and its prices |
| `balance()` | `/credit/balance` | Current account credit balance |

## Freshness and cost

Web-data calls take `maxAge`: the oldest cached answer you will accept, in
seconds. `0` always fetches live.

```ts
await searlo.scrape("https://example.com/", { maxAge: 300 }); // ≤5 min old
await searlo.scrape("https://example.com/", { maxAge: 0 });   // always live
```

A cache hit costs 1 credit. A fetch **your freshness request forces** costs 2.
A plain cache miss, where you asked for no particular freshness, stays at 1.
Responses carry `credits` and an `X-Cache-Bypass` header when the surcharge
applied.

## Pages behind an interaction

`actions` runs an ordered sequence before the page is read. Every step is
best-effort and each one's outcome comes back with the content, so a selector
that missed is visible rather than silently producing a thin page.

```ts
const page = await searlo.scrape("https://example.com/search", {
  actions: [
    { type: "click", selector: "#accept-cookies" },
    { type: "type", selector: "#q", text: "coffee" },
    { type: "press", selector: "#q", key: "Enter" },
    { type: "waitForSelector", selector: ".results" },
    { type: "scroll" },
  ],
});
console.log(page.actions); // [{ type: "click", ok: true }, ...]
```

## AI answers

```ts
const answer = await searlo.ai("which crm do startups use", { engine: "gemini" });
console.log(answer.answer);    // the answer text
console.log(answer.citations); // each source it cited
console.log(answer.sources);   // the unique cited domains
```

Each engine has its own price per answer; `capabilities()` lists them.

## Errors

All errors subclass `SearloError`. Specific subclasses: `SearloAuthError`
(bad key), `SearloInsufficientCreditsError` (402), `SearloRateLimitError`
(429), `SearloAPIError` (everything else). Every API error carries what the
API said:

| Field | What it is |
|---|---|
| `statusCode` | HTTP status |
| `code` | The stable code: a name (`VALIDATION_ERROR`, `AT_CAPACITY`, ...) or, on rate limits, a number (`4201`-`4208`) |
| `codeName` | The name of a numeric code (`4203` → `CONCURRENCY_LIMIT`) |
| `errorCode` | The finer reason when there is one (`invalid_api_key`, ...) |
| `requestId` | Quote it to support, or paste it into the dashboard's Activity search |
| `retryable`, `retryAfter` | Whether the same call can succeed later, and how many seconds to wait |
| `body` | The full JSON the API answered |

Pass `maxRetries` to retry retryable failures automatically (it waits the
API's `Retry-After`, at most 30 s; default 0):

```ts
const searlo = new Searlo({ maxRetries: 3 });
```

```ts
import { Searlo, SearloRateLimitError } from "searlo";

const searlo = new Searlo();
try {
  await searlo.search("query");
} catch (err) {
  if (err instanceof SearloRateLimitError) {
    // back off and retry
  }
}
```

## Requirements

Node.js 18+ (uses the built-in `fetch`). No runtime dependencies.

## Links

- Docs: [searlo.tech/docs](https://searlo.tech/docs)
- MCP server for AI agents: [searlo.tech/mcp](https://searlo.tech/mcp)
- Changelog: [CHANGELOG.md](./CHANGELOG.md)

## License

MIT

Searlo is not affiliated with or endorsed by Google LLC or any other search
engine or AI provider. All trademarks belong to their owners.
