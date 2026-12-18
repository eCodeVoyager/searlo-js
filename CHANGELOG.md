# Changelog

All notable changes to `searlo` are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/).

## 0.3.0: errors you can act on

- Errors carry `code`, `codeName`, `requestId`, `retryAfter` and the full `body`;
  `code` falls back to the API's `errorCode`, the request id to the
  `X-Request-ID` header.
- `maxRetries` option: retry retryable failures after `Retry-After` (capped at
  30 s) or an exponential backoff. Off by default.
- `search()` takes `dateRestrict`, `lr` and `cache`, and no longer sends the
  `format` parameter the API ignores (`format` stays in the type, unused).
- Removed `trending()`: the endpoint has no data source.
- Installs from GitHub (`npm install github:eCodeVoyager/searlo-js`) until the
  npm release: a `prepare` script builds the package.

## 0.2.0: first public release

### Search

- `search`, `images`, `news`, `videos`, `siteSearch`, `advanced`,
  `suggestions`, `trending` and `batch` (up to 10 queries per call).
- The full results page and verticals: `serp`, `maps`, `shopping`, `scholar`
  and `patents`.

### Web data

- `scrape`, `map`, `extract`, `searchAndScrape`, `screenshot` and `pdf`.
- Jobs: `batchScrape`, `crawl`, `crawlStatus`, `crawlResults`, `cancelCrawl`
  and `crawls`.
- `maxAge` freshness control on web-data calls, and in-page `actions` on
  `scrape` (typed as `ScrapeAction`).
- Each web-data call has its own timeout (60 to 120 s), so a slow render is
  not cut off at the 15 s search default.

### AI answers, email and account

- `ai()` asks an AI answer engine and returns the answer with its citations.
- `verifyEmail()`, `capabilities()` and `balance()`.

### Package

- Typed errors: `SearloError`, `SearloAPIError`, `SearloAuthError`,
  `SearloInsufficientCreditsError` and `SearloRateLimitError`.
- An `exports` map with TypeScript types. It works from ES modules
  (`import { Searlo } from "searlo"`) and CommonJS (`require("searlo")`).
- Every option type is exported.
- Runs where `process` does not exist (browsers, Deno, edge workers) when
  `apiKey` is passed explicitly.
- No runtime dependencies. Node.js 18 or newer.

### Not included yet

- Structured AI answers (a `schema` field map on `ai()`). The API cannot accept
  it on `GET /search/ai` yet. It will come back in a minor release once it can.

## 0.1.0

Internal version. It was never published.
