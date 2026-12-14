import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";

const out = buildSync({ entryPoints: ["src/prices.ts"], bundle: true, format: "esm", write: false, platform: "node" });
const P = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const t = P.slim(JSON.parse(readFileSync(new URL("./prices.fixture.json", import.meta.url))));

test("table loads and finds models by id, alias and vendor prefix", () => {
  assert.ok(P.isValid(t));
  assert.strictEqual(P.find(t, "claude-opus-4-5")[0].provider, "anthropic");
  assert.ok(P.find(t, "mistral-large-latest").length);
  assert.strictEqual(P.find(t, "nope").length, 0);
});

test("code block parsing", () => {
  const w = P.parseBlock("model: claude-opus-4-5, gpt-5-mini\ninput: 12k\noutput: 1,500\ncalls: 1.5m\ntop: 99");
  assert.deepStrictEqual(w, { models: ["claude-opus-4-5", "gpt-5-mini"], input: 12000, output: 1500, calls: 1500000, top: 50 });
});

test("workload pricing sorts by total and reports unknown models", () => {
  const r = P.priceWorkload(t, P.parseBlock("model: claude-opus-4-5, gpt-5-mini, unknown-x\ninput: 1m\noutput: 0"));
  assert.deepStrictEqual(r.missing, ["unknown-x"]);
  assert.strictEqual(r.rows.length, 2);
  assert.ok(r.rows[0].total <= r.rows[1].total);
  const top = P.priceWorkload(t, P.parseBlock("top: 5"));
  assert.strictEqual(top.rows.length, 5);
});

test("formatting and links", () => {
  assert.strictEqual(P.fmtUsd(0.25), "$0.25");
  assert.strictEqual(P.cost({ input: 3, output: 15 }, 1e6, 1e6), 18);
  assert.strictEqual(P.proUrl(), "https://prices.tensorust.com/?channel=obsidian");
  assert.match(P.markdownTable(P.find(t, "claude-opus-4-5")[0]), /\| Input \| \$\d/);
});

test("dated ids resolve", () => {
  assert.strictEqual(P.find(t, "claude-sonnet-4-5")[0].provider, "anthropic");
});
