const test = require("node:test");
const assert = require("node:assert/strict");
const { Searlo, SearloAuthError, SearloInsufficientCreditsError, SearloError } = require("../dist/index.js");

function mockFetchOnce(status, body, capture) {
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    if (capture) capture(url, opts);
    return {
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    };
  };
  return () => {
    global.fetch = original;
  };
}

test("throws without an API key", () => {
  delete process.env.SEARLO_API_KEY;
  assert.throws(() => new Searlo(), SearloError);
});

test("reads API key from environment", () => {
  process.env.SEARLO_API_KEY = "sk_env_test";
  const client = new Searlo();
  assert.ok(client);
  delete process.env.SEARLO_API_KEY;
});

test("search() sends x-api-key header and parses results", async () => {
  let capturedUrl, capturedOpts;
  const restore = mockFetchOnce(
    200,
    { organic: [{ title: "Result", link: "https://example.com" }] },
    (url, opts) => {
      capturedUrl = url;
      capturedOpts = opts;
    }
  );

  const client = new Searlo({ apiKey: "sk_test" });
  const result = await client.search("test query");

  assert.equal(result.organic[0].title, "Result");
  assert.ok(String(capturedUrl).includes("/search/web"));
  assert.ok(String(capturedUrl).includes("q=test"));
  assert.equal(capturedOpts.headers["x-api-key"], "sk_test");

  restore();
});

test("401 throws SearloAuthError", async () => {
  const restore = mockFetchOnce(401, { message: "Invalid API key" });
  const client = new Searlo({ apiKey: "sk_bad" });
  await assert.rejects(() => client.search("q"), SearloAuthError);
  restore();
});

test("402 throws SearloInsufficientCreditsError", async () => {
  const restore = mockFetchOnce(402, { message: "Insufficient credits" });
  const client = new Searlo({ apiKey: "sk_test" });
  await assert.rejects(() => client.search("q"), SearloInsufficientCreditsError);
  restore();
});

test("batch() rejects more than 10 queries", async () => {
  const client = new Searlo({ apiKey: "sk_test" });
  await assert.rejects(
    () => client.batch(Array.from({ length: 11 }, (_, i) => `q${i}`)),
    SearloError
  );
});

test("balance() calls the credit endpoint", async () => {
  let capturedUrl;
  const restore = mockFetchOnce(200, { balance: 2500 }, url => {
    capturedUrl = url;
  });
  const client = new Searlo({ apiKey: "sk_test" });
  const result = await client.balance();
  assert.equal(result.balance, 2500);
  assert.ok(String(capturedUrl).includes("/credit/balance"));
  restore();
});

// ── 0.3.0: structured errors, retries, trending() removed (product study 18 Dec 2026) ──

function mockSequence(responses, calls) {
  const original = global.fetch;
  let i = 0;
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    const r = responses[Math.min(i++, responses.length - 1)];
    const headers = new Map(Object.entries(r.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    return { status: r.status, headers: { get: (k) => headers.get(k.toLowerCase()) ?? null }, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  };
  return () => {
    global.fetch = original;
  };
}

test("an error carries code, codeName, requestId, retryAfter and the body", async () => {
  const { SearloRateLimitError } = require("../dist/index.js");
  const calls = [];
  const restore = mockSequence([{ status: 429, headers: { "Retry-After": "2", "X-Request-ID": "rid-hdr" }, body: { success: false, code: 4203, codeName: "CONCURRENCY_LIMIT", message: "Too many in flight", requestId: "rid-body" } }], calls);
  try {
    const client = new Searlo({ apiKey: "sk_test" });
    await assert.rejects(client.search("x"), (err) => {
      assert.ok(err instanceof SearloRateLimitError);
      assert.equal(err.statusCode, 429);
      assert.equal(err.code, 4203);
      assert.equal(err.codeName, "CONCURRENCY_LIMIT");
      assert.equal(err.requestId, "rid-body");
      assert.equal(err.retryAfter, 2);
      assert.equal(err.retryable, true);
      assert.equal(err.message, "Too many in flight");
      return true;
    });
  } finally {
    restore();
  }
});

test("errorCode stands in for code, and the header request id is used when the body has none", async () => {
  const calls = [];
  const restore = mockSequence([{ status: 402, headers: { "x-request-id": "rid-h" }, body: { success: false, errorCode: "INSUFFICIENT_CREDITS", message: "Top up" } }], calls);
  try {
    const client = new Searlo({ apiKey: "sk_test" });
    await assert.rejects(client.search("x"), (err) => {
      assert.ok(err instanceof SearloInsufficientCreditsError);
      assert.equal(err.code, "INSUFFICIENT_CREDITS");
      assert.equal(err.requestId, "rid-h");
      return true;
    });
  } finally {
    restore();
  }
});

test("maxRetries retries a retryable failure after Retry-After, then succeeds", async () => {
  const calls = [];
  const restore = mockSequence(
    [
      { status: 503, headers: { "retry-after": "0" }, body: { success: false, code: "AT_CAPACITY", retryable: true, message: "busy" } },
      { status: 200, body: { organic: [{ title: "ok" }] } },
    ],
    calls
  );
  try {
    const client = new Searlo({ apiKey: "sk_test", maxRetries: 2 });
    const out = await client.search("x");
    assert.equal(out.organic[0].title, "ok");
    assert.equal(calls.length, 2);
  } finally {
    restore();
  }
});

test("no retries by default, and never for a non-retryable error", async () => {
  const calls = [];
  const restore = mockSequence([{ status: 400, body: { success: false, code: "VALIDATION_ERROR", retryable: false, message: "bad" } }], calls);
  try {
    const client = new Searlo({ apiKey: "sk_test", maxRetries: 3 });
    await assert.rejects(client.search("x"));
    assert.equal(calls.length, 1);
  } finally {
    restore();
  }
});

test("trending() is gone (the API has no data source for it)", () => {
  const client = new Searlo({ apiKey: "sk_test" });
  assert.equal(typeof client.trending, "undefined");
});
