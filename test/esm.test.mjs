// Runs as an ES module and imports the package by its own name, so Node
// resolves "searlo" through package.json "exports" exactly as an installed
// copy would. A broken exports map fails here, not in a user's project.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Searlo, SearloError } from "searlo";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");

function mockFetch(body, capture) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    capture(String(url), opts);
    return { status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  };
  return () => {
    globalThis.fetch = original;
  };
}

test("named ES module imports resolve through the exports map", () => {
  assert.equal(typeof Searlo, "function");
  assert.ok(new SearloError("x") instanceof Error);
});

test("CommonJS require resolves through the exports map", () => {
  const require = createRequire(import.meta.url);
  assert.equal(require("searlo").Searlo, Searlo);
});

test("the README quick start is three lines and runs as written", async () => {
  const quickStart = read("README.md").split("## Quick start")[1];
  const snippet = /```js\n([\s\S]*?)```/.exec(quickStart)[1];
  assert.equal(snippet.trim().split("\n").length, 3);

  const organic = [{ position: 1, title: "Result", link: "https://example.com/" }];
  let calledUrl;
  let calledOpts;
  const restoreFetch = mockFetch({ organic }, (url, opts) => {
    calledUrl = url;
    calledOpts = opts;
  });
  const logged = [];
  const originalLog = console.log;
  console.log = (...args) => logged.push(args);
  const dir = mkdtempSync(join(tmpdir(), "searlo-readme-"));
  try {
    // Same code, with the bare specifier pointed at this checkout's build.
    const distUrl = pathToFileURL(join(root, "dist", "index.js")).href;
    const file = join(dir, "quickstart.mjs");
    writeFileSync(file, snippet.replace('from "searlo"', `from ${JSON.stringify(distUrl)}`));
    await import(pathToFileURL(file).href);
  } finally {
    console.log = originalLog;
    restoreFetch();
    rmSync(dir, { recursive: true, force: true });
  }

  const url = new URL(calledUrl);
  assert.equal(`${url.origin}${url.pathname}`, "https://api.searlo.tech/api/v1/search/web");
  assert.equal(url.searchParams.get("q"), "best crm for startups");
  assert.equal(calledOpts.headers["x-api-key"], "sk_...");
  assert.deepEqual(logged, [[organic]]);
});

test("the changelog has an entry for the package version", () => {
  const { version } = createRequire(import.meta.url)("searlo/package.json");
  assert.match(read("CHANGELOG.md"), new RegExp(`^## ${version.replace(/\./g, "\\.")}\\b`, "m"));
});
