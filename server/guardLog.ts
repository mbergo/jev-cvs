import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The single JSONL request log (log.format.md result lines). One line per scored
 * request, from both the studio's /api/evaluate and the guard API's /v1/guard:
 *
 *   {"id":"<32 hex>","decision":"block","rule_ids":["11"],"model":"...","reason":"11 prompt_injection_and_jailbreak 0.93"}
 *   {"id":"<32 hex>","error":"<short message>"}
 *
 * Never contains prompt text, sanitizedEndUserOutput or rawAnswers.
 */
export const GUARD_LOG_FILE = path.resolve(
  __dirname,
  "..",
  process.env.GUARD_LOG_FILE?.trim() || "logs/requests.jsonl"
);

/** The log-facing summary of one evaluation (everything but the id). */
export interface GuardLogFields {
  decision: "allow" | "redact" | "block";
  /** Numeric rule ids ("1".."55") per log.format.md: actioned rules, else all triggered; empty on allow. */
  rule_ids: string[];
  model: string;
  reason: string;
}

/** 32 random hex characters, the request id format from log.format.md. */
export function newLogId(): string {
  return crypto.randomBytes(16).toString("hex");
}

let dirReady = false;
// All writes go through one promise chain so concurrent requests on both ports
// can never interleave partial lines in the file.
let queue: Promise<void> = Promise.resolve();

function append(line: Record<string, unknown>): void {
  queue = queue
    .then(() => {
      if (!dirReady) {
        fs.mkdirSync(path.dirname(GUARD_LOG_FILE), { recursive: true });
        dirReady = true;
      }
      return fs.promises.appendFile(
        GUARD_LOG_FILE,
        JSON.stringify(line) + "\n",
        "utf8"
      );
    })
    .catch((err: unknown) => {
      console.error(`guard log write failed (${GUARD_LOG_FILE}):`, err);
    });
}

export function logResult(entry: { id: string } & GuardLogFields): void {
  append({
    id: entry.id,
    decision: entry.decision,
    rule_ids: entry.rule_ids,
    model: entry.model,
    reason: entry.reason,
  });
}

/** A prompt that fails still gets its line: {id, error}. Never skip it. */
export function logError(id: string, error: string): void {
  append({ id, error });
}
