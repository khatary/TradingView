import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("health endpoint lists both supported platforms", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.deepEqual(data.platforms, ["pocket-option", "quotex"]);
});

test("rejects unsupported platform", async () => {
  const response = await worker.fetch(new Request("https://worker.test/analyze", {
    method: "POST",
    headers: {"content-type":"application/json"},
    body: JSON.stringify({platform:"other",payout:90,candles:[]})
  }));
  assert.equal(response.status, 400);
});

test("returns WAIT when candle history is insufficient", async () => {
  const response = await worker.fetch(new Request("https://worker.test/analyze", {
    method: "POST",
    headers: {"content-type":"application/json"},
    body: JSON.stringify({platform:"quotex",payout:90,candles:[]})
  }));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.signal, "WAIT");
  assert.equal(data.execution, "disabled");
});

test("rejects malformed JSON", async () => {
  const response = await worker.fetch(new Request("https://worker.test/analyze", {
    method: "POST",
    headers: {"content-type":"application/json"},
    body: "{"
  }));
  assert.equal(response.status, 400);
});
