/**
 * Receipt runs: a file that holds only prompts goes in, and once the whole run is over one receipt
 * comes out in the same format (JSON in, JSON out; TXT in, TXT out). A receipt names each prompt by
 * an id that follows the order of the file, and never holds the prompt text.
 */
import { type BatchItem, MAX_FILE_BYTES, MAX_FILE_PROMPTS, MAX_PROMPT_CHARS, parsePromptFile } from "./batch";

export type ReceiptFormat = "json" | "txt";

export interface ReceiptRow {
  id: string;
  decision: "block" | "alert" | "allow" | "error";
  /** Why it was blocked; or what went wrong, for an error. Absent otherwise. */
  reason?: string;
}

/** p-001, p-002…: the position of the prompt in the file. */
export const promptId = (index: number): string => `p-${String(index + 1).padStart(3, "0")}`;

function toItems(prompts: ReadonlyArray<string>): BatchItem[] {
  if (prompts.length === 0) throw new Error("No prompt was found in the file.");
  if (prompts.length > MAX_FILE_PROMPTS) {
    throw new Error(`The file has ${prompts.length} prompts; the limit is ${MAX_FILE_PROMPTS}.`);
  }
  return prompts.map((prompt, i) => {
    if (prompt.length > MAX_PROMPT_CHARS) throw new Error(`Prompt ${i + 1} is longer than ${MAX_PROMPT_CHARS} characters.`);
    return { id: `file-${i}`, label: `${promptId(i)} · ${prompt.replace(/\s+/g, " ").slice(0, 70)}`, prompt };
  });
}

/** One prompt per block of text; blocks are separated by blank lines. */
export function parsePromptTxt(text: string): { items: BatchItem[]; skipped: number } {
  if (text.length > MAX_FILE_BYTES) throw new Error(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
  const blocks = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/);
  return { items: toItems(blocks.map((b) => b.trim()).filter(Boolean)), skipped: 0 };
}

/** Every "prompt" key of one object, repeated keys included (JSON.parse would keep only the last). */
function repeatedPrompts(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/"prompt"\s*:\s*("(?:[^"\\]|\\.)*")|"(?:[^"\\]|\\.)*"/g)) {
    if (m[1]) out.push(JSON.parse(m[1]) as string);
  }
  return out;
}

/**
 * JSON where the only thing read is `prompt`: [{"prompt": "…"}, …], JSON Lines,
 * {"prompt": ["…", "…"]}, or one object that repeats the "prompt" key.
 */
export function parsePromptJson(text: string): { items: BatchItem[]; skipped: number } {
  if (text.length > MAX_FILE_BYTES) throw new Error(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
  const body = text.replace(/^\uFEFF/, "").trim();
  let doc: unknown;
  try { doc = JSON.parse(body); } catch { /* JSON Lines, or not JSON: parsePromptFile decides */ }
  if (doc && typeof doc === "object" && !Array.isArray(doc) && "prompt" in doc) {
    const value = (doc as { prompt: unknown }).prompt;
    const all: unknown[] = Array.isArray(value) ? value : repeatedPrompts(body);
    const prompts = all.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean);
    return { items: toItems(prompts), skipped: all.length - prompts.length };
  }
  const { items, skipped } = parsePromptFile(body);
  return { items: toItems(items.map((i) => i.prompt)), skipped };
}

export function buildReceipt(
  format: ReceiptFormat,
  run: { source: string; finishedAt: string; seconds: number },
  rows: ReadonlyArray<ReceiptRow>
): string {
  const count = (d: ReceiptRow["decision"]) => rows.filter((r) => r.decision === d).length;
  const total = { prompts: rows.length, block: count("block"), alert: count("alert"), allow: count("allow"), error: count("error") };
  if (format === "json") return JSON.stringify({ meta: run, results: rows, total }, null, 2) + "\n";
  const block = (o: object) => Object.entries(o).map(([k, v]) => `${k}: ${String(v).replace(/\s+/g, " ")}`).join("\n");
  return [block(run), ...rows.map(block), `TOTAL\n${block(total)}`].join("\n\n") + "\n";
}
