# searlo

Official JavaScript/TypeScript client for the [Searlo](https://searlo.tech) API — search, web data, AI answers and email verification.

```bash
npm install searlo
```

## Quickstart

```ts
import { Searlo } from "searlo";

const client = new Searlo({ apiKey: "sk_..." }); // or set SEARLO_API_KEY env var

const results = await client.search("best serp api");
for (const item of results.organic) {
  console.log(item.title, item.link);
}
```

Get a free API key with 3,000 credits (no card required) at
[dashboard.searlo.tech](https://dashboard.searlo.tech).

CommonJS works the same way: `const { Searlo } = require("searlo")`.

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
| `trending(region?)` | `/search/trending` | Free — no credits charged |
| `batch(queries)` | `/search/batch` | Up to 10 queries per call |
| `shopping(query, opts?)` | `/search/shopping` | Google Shopping results |
| `serp(query, opts?)` | `/search/serp` | Full SERP — AI Overview, ads, PAA, knowledge graph |
| `maps(query, opts?)` | `/search/maps` | Maps and local results |
| `scholar(query, opts?)` | `/search/scholar` | Google Scholar |
| `patents(query, opts?)` | `/search/patents` | Google Patents |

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
| `ai(query, opts?)` | `/search/ai` | Ask an answer engine; `schema` adds structured JSON |
| `verifyEmail(email)` | `/email-verifier/verify` | Real SMTP probe |

### Account

| Method | Endpoint | Notes |
|---|---|---|
| `capabilities()` | `/search/capabilities` | What this deployment serves, and its prices |
| `balance()` | `/credit/balance` | Current account credit balance |

## Freshness and cost

Web-data calls take `maxAge` — the oldest cached answer you will accept, in
seconds. `0` always fetches live.

```ts
await client.scrape("https://example.com/", { maxAge: 300 });  // ≤5 min old
await client.scrape("https://example.com/", { maxAge: 0 });    // always live
```

A cache hit costs 1 credit. A fetch **your freshness request forces** costs 2,
because it spends proxy egress and an exit identity that a cache hit does not.
A plain cache miss — where you asked for no particular freshness — stays at 1.
Responses carry `credits` and an `X-Cache-Bypass` header when the surcharge
applied.

## Pages behind an interaction

`actions` runs an ordered sequence before the page is read. Every step is
best-effort and each one's outcome comes back with the content, so a selector
that missed is visible rather than silently producing a thin page.

```ts
const page = await client.scrape("https://example.com/search", {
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

## Structured answers

```ts
const answer = await client.ai("what does the iPhone 17 Pro cost", {
  engine: "perplexity",
  schema: { price_usd: "number", currency: "string", announced: "string" },
});
console.log(answer.answer);      // the prose, always present
console.log(answer.structured);  // { price_usd: 1199, ... }
```

Structuring is additive: if it fails you get the prose plus
`structuredError`, never an error instead of the answer.

## Errors

All errors subclass `SearloError`. Specific subclasses: `SearloAuthError`
(bad key), `SearloInsufficientCreditsError` (402), `SearloRateLimitError`
(429), `SearloAPIError` (everything else, has `.statusCode` / `.retryable`
/ `.errorCode`).

```ts
import { Searlo, SearloRateLimitError } from "searlo";

try {
  await client.search("query");
} catch (err) {
  if (err instanceof SearloRateLimitError) {
    // back off and retry
  }
}
```

## Requirements

Node.js 18+ (uses the built-in `fetch`). No runtime dependencies.

## License

MIT
