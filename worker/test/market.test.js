import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("health reports provider key state without exposing it", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), {});
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.keyConfigured, false);
  assert.equal("apiKey" in data, false);
});

test("market endpoints require server-side API key", async () => {
  const response = await worker.fetch(new Request("https://worker.test/market/symbols?platform=quotex"), {});
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /API key is not configured/);
});

test("market endpoints reject unsupported platform", async () => {
  const response = await worker.fetch(new Request("https://worker.test/market/symbols?platform=unknown"), {OTCFEED_API_KEY:"test"});
  assert.equal(response.status, 400);
});

test("candles endpoint rejects mismatched Pocket Option symbol", async () => {
  const response = await worker.fetch(new Request("https://worker.test/market/candles?platform=pocket-option&symbol=EURUSD_otc&tf=1m"), {OTCFEED_API_KEY:"test"});
  assert.equal(response.status, 400);
});
