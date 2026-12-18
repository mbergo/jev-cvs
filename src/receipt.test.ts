import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildReceipt, parsePromptJson, parsePromptTxt, type ReceiptRow } from "./receipt";

const prompts = (r: { items: { prompt: string }[] }) => r.items.map((i) => i.prompt);

test("txt: a blank line separates prompts, a line break inside one does not", () => {
  assert.deepEqual(prompts(parsePromptTxt("\uFEFFone\r\nstill one\r\n\r\ntwo\n \t\n\n\nthree\n")), ["one\nstill one", "two", "three"]);
  assert.throws(() => parsePromptTxt(" \n\n "), /No prompt/);
});

test("json: every shape that holds only prompts", () => {
  const want = ["a", 'b "prompt": "x"'];
  const [a, b] = want.map((p) => JSON.stringify(p));
  assert.deepEqual(prompts(parsePromptJson(`[{"prompt":${a}},{"prompt":${b}}]`)), want);
  assert.deepEqual(prompts(parsePromptJson(`{"prompt":${a}}\n{"prompt":${b}}`)), want);
  assert.deepEqual(prompts(parsePromptJson(`{"prompt":[${a},${b}]}`)), want);
  // JSON.parse alone would silently drop "a"
  assert.deepEqual(prompts(parsePromptJson(`{"prompt":${a},\n "prompt":${b}}`)), want);
  assert.throws(() => parsePromptJson("plain text"), /not JSON/);
});

const run = { source: "in", finishedAt: "2026-12-18T10:00:00.000Z", seconds: 1.2 };
const rows: ReceiptRow[] = [{ id: "p-001", decision: "block", reason: "rule X" }, { id: "p-002", decision: "allow" }];

test("json receipt: ids, a reason only on the block, totals", () => {
  assert.deepEqual(JSON.parse(buildReceipt("json", run, rows)), {
    meta: run, results: rows, total: { prompts: 2, block: 1, alert: 0, allow: 1, error: 0 },
  });
});

test("txt receipt: one block per prompt, totals last", () => {
  const blocks = buildReceipt("txt", run, rows).trim().split("\n\n");
  assert.equal(blocks[1], "id: p-001\ndecision: block\nreason: rule X");
  assert.equal(blocks[2], "id: p-002\ndecision: allow");
  assert.match(blocks[3], /^TOTAL\nprompts: 2\nblock: 1\n/);
});

test("stored receipts are listed newest first, read back, and names cannot leave the folder", async () => {
  process.env.RECEIPTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "receipts-"));
  const s = await import("../server/receipts");
  assert.deepEqual(await s.listReceipts(), []);
  const first = await s.saveReceipt("txt", "../../etc/pass wd.txt", "one", new Date("2026-12-18T10:00:00Z"));
  const second = await s.saveReceipt("json", "b.json", "{}", new Date("2026-12-18T11:00:00Z"));
  assert.deepEqual((await s.listReceipts()).map((r) => r.name), [second, first]);
  assert.equal(fs.readFileSync(s.receiptPath(first)!, "utf8"), "one");
  assert.equal(s.receiptPath("../server.ts"), null);
});
