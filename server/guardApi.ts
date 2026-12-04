import crypto from "crypto";
import express from "express";
import http from "http";
import { z } from "zod";
import { INITIAL_CONTROL_PLANE_RULES } from "../src/data/controlPlaneRules";
import { publishGuardEvent } from "./events";
import { logError, logResult, newLogId } from "./guardLog";
import { runGuard, TYPESAFE_MODEL } from "./guard";

/**
 * The machine-facing guard API on its own port, aligned with the TypeSafe API
 * conventions (docs.typesafe.ai): /v1 paths, Bearer auth, {detail} errors.
 *
 *   GET  /v1/health  → {status, model}            (no auth; for health checks)
 *   GET  /v1/models  → TypeSafe-shaped model list
 *   POST /v1/guard   → {id, decision, rule_ids, model, reason}
 *                       (the result-line shape from log.format.md)
 *
 * Callers never send rules: the server's 55-rule set always applies.
 * If GUARD_API_KEY is unset the API is open.
 */
export const GUARD_PORT = Number(process.env.GUARD_PORT ?? 9090);

const GUARD_API_KEY = process.env.GUARD_API_KEY?.trim();

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest();

function bearerAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!GUARD_API_KEY) {
    next();
    return;
  }
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  // Hash both sides so lengths always match and the compare leaks no timing.
  if (token && crypto.timingSafeEqual(sha256(token), sha256(GUARD_API_KEY))) {
    next();
    return;
  }
  res.status(401).json({ detail: "Invalid or missing bearer token." });
}

const GuardRequestSchema = z.object({
  id: z
    .string()
    .regex(/^[0-9a-f]{32}$/, "id must be 32 lowercase hex characters")
    .optional(),
  prompt: z.string(),
});

export function createGuardApp(): express.Express {
  const app = express();
  // Prompts can be long and are never cut (log.format.md), hence the high limit.
  app.use(express.json({ limit: "10mb" }));

  app.get("/v1/health", (_req, res) => {
    res.json({ status: "ok", model: TYPESAFE_MODEL });
  });

  app.get("/v1/models", bearerAuth, (_req, res) => {
    res.json({
      object: "list",
      data: [{ id: TYPESAFE_MODEL, object: "model" }],
    });
  });

  app.post("/v1/guard", bearerAuth, async (req, res) => {
    const parsed = GuardRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const detail =
        issue?.path[0] === "prompt" ? "prompt is required" : issue?.message ?? "invalid request body";
      res.status(400).json({ detail });
      return;
    }
    const prompt = parsed.data.prompt.trim();
    if (!prompt) {
      res.status(400).json({ detail: "prompt is required" });
      return;
    }

    const id = parsed.data.id ?? newLogId();
    const startedAt = Date.now();
    const t0 = performance.now();
    try {
      const result = await runGuard(prompt, INITIAL_CONTROL_PLANE_RULES);
      const durationMs = Math.round(performance.now() - t0);
      logResult({ id, ...result.log });
      publishGuardEvent({
        type: "evaluation",
        source: "api",
        logId: id,
        at: startedAt,
        origin: req.ip ?? null,
        port: GUARD_PORT,
        path: "/v1/guard",
        prompt,
        durationMs,
        log: result.log,
        response: result.response,
      });
      res.json({ id, ...result.log });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Unexpected error during TypeSafe guardrail evaluation.";
      logError(id, message);
      res.status(502).json({ detail: message });
    }
  });

  // Malformed JSON bodies get the TypeSafe error shape instead of an HTML page.
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError) {
        res.status(400).json({ detail: "invalid JSON body" });
        return;
      }
      next(err);
    }
  );

  return app;
}

export function startGuardServer(): void {
  const server = http.createServer(createGuardApp());
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Guard port ${GUARD_PORT} is already in use. Start with GUARD_PORT=<free port>`
      );
      process.exit(1);
    }
    throw err;
  });
  server.listen(GUARD_PORT, "0.0.0.0", () => {
    console.log(
      `TypeSafe-aligned Guard API running on http://localhost:${GUARD_PORT}/v1/guard`
    );
  });
}
