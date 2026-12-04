import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Storage } from "@google-cloud/storage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The single JSONL request log (log.format.md result lines). One line per scored
 * request, from both the studio's /api/evaluate and the guard API's /v1/guard:
 *
 *   {"id":"<32 hex>","decision":"block","rule_ids":["11"],"model":"...","reason":"11 prompt_injection_and_jailbreak 0.93"}
 *   {"id":"<32 hex>","error":"<short message>"}
 *
 * Never contains prompt text, sanitizedEndUserOutput or rawAnswers.
 *
 * Destination: always the local file below; when GUARD_LOG_BUCKET is set in .env
 * (a gs:// path), the file is also uploaded there after each append (debounced),
 * since GCS objects cannot be appended to. Auth is Application Default
 * Credentials (the service account on Cloud Run, `gcloud auth application-default
 * login` locally).
 */
export const GUARD_LOG_FILE = path.resolve(
  __dirname,
  "..",
  process.env.GUARD_LOG_FILE?.trim() || "logs/requests.jsonl"
);

/** gs://bucket[/path[/object.jsonl]] — bare bucket or trailing slash gets requests.jsonl. */
function parseBucketPath(
  raw: string | undefined
): { bucket: string; object: string } | null {
  const v = raw?.trim();
  if (!v) return null;
  const m = /^gs:\/\/([^/]+)\/?(.*)$/.exec(v);
  if (!m) {
    console.error(`GUARD_LOG_BUCKET must look like gs://bucket/path — got "${v}"`);
    return null;
  }
  const object =
    !m[2] || m[2].endsWith("/")
      ? `${m[2] ?? ""}${path.basename(GUARD_LOG_FILE)}`
      : m[2];
  return { bucket: m[1], object };
}

const GCS_TARGET = parseBucketPath(process.env.GUARD_LOG_BUCKET);
let storage: Storage | null = null;
let uploadTimer: NodeJS.Timeout | null = null;

function scheduleBucketUpload(): void {
  if (!GCS_TARGET || uploadTimer) return;
  uploadTimer = setTimeout(() => {
    uploadTimer = null;
    storage ??= new Storage();
    storage
      .bucket(GCS_TARGET.bucket)
      .upload(GUARD_LOG_FILE, { destination: GCS_TARGET.object })
      .catch((err: unknown) => {
        console.error(
          `guard log upload to gs://${GCS_TARGET.bucket}/${GCS_TARGET.object} failed:`,
          err instanceof Error ? err.message : err
        );
      });
  }, 2000);
}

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
    .then(async () => {
      if (!dirReady) {
        fs.mkdirSync(path.dirname(GUARD_LOG_FILE), { recursive: true });
        dirReady = true;
      }
      await fs.promises.appendFile(
        GUARD_LOG_FILE,
        JSON.stringify(line) + "\n",
        "utf8"
      );
      scheduleBucketUpload();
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
