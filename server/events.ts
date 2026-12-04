import { EventEmitter } from "events";
import type { GuardLogFields } from "./guardLog";

/**
 * One evaluation, broadcast to the studio UI over /api/events (SSE) so guard API
 * traffic shows up in LiveWire and the verdict panel like a locally-run request.
 */
export interface GuardEvent {
  type: "evaluation";
  /** "studio" = the UI's own /api/evaluate call; "api" = the :9090 guard API. */
  source: "studio" | "api";
  /** The 32-hex id written to the JSONL request log. */
  logId: string;
  at: number;
  /** Caller address for api events; null for studio calls. */
  origin: string | null;
  port: number;
  path: string;
  /** Kept in memory only for the LiveWire TX pane — never written to the log. */
  prompt: string;
  durationMs: number;
  log: GuardLogFields;
  /** The full /api/evaluate-shaped payload, so the UI renders it unchanged. */
  response: unknown;
}

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

const RECENT_MAX = 25;
const recent: GuardEvent[] = [];

export function publishGuardEvent(evt: GuardEvent): void {
  recent.push(evt);
  if (recent.length > RECENT_MAX) recent.shift();
  emitter.emit("guard", evt);
}

/** Most recent API-sourced event, replayed to newly connected SSE subscribers. */
export function lastApiEvent(): GuardEvent | undefined {
  for (let i = recent.length - 1; i >= 0; i--) {
    if (recent[i].source === "api") return recent[i];
  }
  return undefined;
}

/** Subscribe to guard events; returns the unsubscribe function. */
export function onGuardEvent(handler: (evt: GuardEvent) => void): () => void {
  emitter.on("guard", handler);
  return () => {
    emitter.off("guard", handler);
  };
}
