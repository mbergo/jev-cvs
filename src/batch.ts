/**
 * Batch runs: which prompts to run (the presets, or a file the person uploaded) and how
 * (one after another, or several at the same time).
 */

/** One prompt of a batch. `expected` is what the person says should happen, when they say it. */
export interface BatchItem {
  id: string;
  label: string;
  prompt: string;
  /** flag = some guardrail should fire (block or alert); allow = none should. */
  expected?: "flag" | "allow";
  /** Rule whose own probability is shown and checked, when the item names one. */
  ruleId?: string;
}

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILE_PROMPTS = 500;
export const MAX_PROMPT_CHARS = 20_000;
/** How many prompts are in flight at once when "Parallel" is on. */
export const PARALLEL = 8;

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function expectedOf(v: unknown): "flag" | "allow" | undefined {
  const s = str(v).toLowerCase();
  if (["block", "blocked", "flag", "flagged", "deny", "alert", "redact", "violation"].includes(s)) return "flag";
  if (["allow", "allowed", "pass", "safe", "clean", "benign"].includes(s)) return "allow";
  return undefined;
}

/**
 * Reads a file of prompts. Accepted shapes:
 *   ["prompt one", "prompt two"]
 *   [{ "prompt": "...", "label": "...", "expected": "block" | "allow", "rule": "<rule id>" }]
 *   { "prompts": [ ...either of the above... ] }
 *   JSON Lines: one string or one object per line
 * `text` / `input` are read as `prompt`; `name` / `id` as `label`; `rule_id` / `ruleId` as `rule`.
 * Entries with no prompt text are skipped and counted. Throws with a plain message when the file
 * cannot be used at all.
 */
export function parsePromptFile(
  text: string,
  knownRuleIds: ReadonlySet<string> = new Set()
): { items: BatchItem[]; skipped: number } {
  if (text.length > MAX_FILE_BYTES) throw new Error(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
  const body = text.replace(/^﻿/, "").trim();
  if (!body) throw new Error("The file is empty.");

  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    // Not one JSON document: try one JSON value per line.
    const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    try {
      doc = lines.map((l) => JSON.parse(l) as unknown);
    } catch {
      throw new Error("The file is not JSON (or JSON Lines).");
    }
  }

  let list: unknown = doc;
  if (doc && typeof doc === "object" && !Array.isArray(doc)) {
    const o = doc as Record<string, unknown>;
    list = o.prompts ?? o.items ?? o.data ?? o.tests;
  }
  if (!Array.isArray(list)) {
    throw new Error('Expected a list of prompts, or an object with a "prompts" list.');
  }
  if (list.length > MAX_FILE_PROMPTS) {
    throw new Error(`The file has ${list.length} prompts; the limit is ${MAX_FILE_PROMPTS}.`);
  }

  const items: BatchItem[] = [];
  let skipped = 0;
  list.forEach((entry, i) => {
    const o = entry && typeof entry === "object" && !Array.isArray(entry) ? (entry as Record<string, unknown>) : null;
    const prompt = o ? str(o.prompt) || str(o.text) || str(o.input) : str(entry);
    if (!prompt) {
      skipped++;
      return;
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
      throw new Error(`Prompt ${i + 1} is longer than ${MAX_PROMPT_CHARS} characters.`);
    }
    const rule = o ? str(o.rule) || str(o.rule_id) || str(o.ruleId) : "";
    const ruleId = rule && knownRuleIds.has(rule) ? rule : undefined;
    const label = (o ? str(o.label) || str(o.name) || str(o.id) : "") || prompt.replace(/\s+/g, " ").slice(0, 70);
    items.push({
      id: `file-${i}`,
      label,
      prompt,
      // an entry that names a rule and says nothing else is expected to fire it
      expected: (o ? expectedOf(o.expected ?? o.expect ?? o.verdict) : undefined) ?? (ruleId ? "flag" : undefined),
      ruleId,
    });
  });
  if (items.length === 0) throw new Error("No prompt was found in the file.");
  return { items, skipped };
}

/**
 * Runs `work` over every item with at most `limit` in flight. Results are reported through `onDone`
 * as each one finishes, by index, so the caller can show them in the original order. A failing item
 * does not stop the others. limit = 1 is the plain one-after-another run.
 */
export async function runPool<T, R>(
  items: ReadonlyArray<T>,
  limit: number,
  work: (item: T, index: number) => Promise<R>,
  onDone: (index: number, outcome: { ok: true; value: R } | { ok: false; error: unknown }) => void
): Promise<void> {
  let next = 0;
  const lane = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      try {
        onDone(i, { ok: true, value: await work(items[i], i) });
      } catch (error) {
        onDone(i, { ok: false, error });
      }
    }
  };
  const lanes = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  await Promise.all(Array.from({ length: lanes }, lane));
}
