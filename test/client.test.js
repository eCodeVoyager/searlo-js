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
