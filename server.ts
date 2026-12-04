import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import {
  ALL_PURE_DETECTORS,
  sanitizeWithFindings,
} from "./src/guardrails/detectors";
import {
  evaluatePrompt,
  formatVerdictAuditLog,
} from "./src/guardrails/evaluator";
import {
  type ControlPlaneRule,
  INITIAL_CONTROL_PLANE_RULES,
} from "./src/data/controlPlaneRules";
import { GUARDRAIL_TEST_FIXTURES } from "./src/guardrails/evaluator.test";
import { runGuard, TYPESAFE_API_BASE, TYPESAFE_MODEL } from "./server/guard";
import { GUARD_LOG_FILE, logError, logResult, newLogId } from "./server/guardLog";
import { lastApiEvent, onGuardEvent, publishGuardEvent } from "./server/events";
import { startGuardServer } from "./server/guardApi";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Endpoint 0: Live TypeSafe Endpoint Access & Models Check (No fallback)
  app.get("/api/typesafe-status", async (_req, res) => {
    const key = process.env.TYPESAFE_API_KEY?.trim();
    if (!key) {
      res.status(401).json({
        connected: false,
        endpoint: `${TYPESAFE_API_BASE}/systemone`,
        model: TYPESAFE_MODEL,
        error: "TYPESAFE_API_KEY is not set in environment.",
      });
      return;
    }

    try {
      const modelsResp = await fetch(`${TYPESAFE_API_BASE}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
        },
      });
      const rawBody = await modelsResp.text();
      if (!modelsResp.ok) {
        res.status(modelsResp.status).json({
          connected: false,
          endpoint: `${TYPESAFE_API_BASE}/systemone`,
          model: TYPESAFE_MODEL,
          error: `GET /v1/models returned HTTP ${modelsResp.status}: ${rawBody.slice(0, 200)}`,
        });
        return;
      }

      let modelsData: unknown = rawBody;
      try {
        modelsData = JSON.parse(rawBody);
      } catch {
        // keep text
      }

      res.json({
        connected: true,
        endpoint: `${TYPESAFE_API_BASE}/systemone`,
        model: TYPESAFE_MODEL,
        modelsData,
      });
    } catch (err: unknown) {
      res.status(502).json({
        connected: false,
        endpoint: `${TYPESAFE_API_BASE}/systemone`,
        model: TYPESAFE_MODEL,
        error:
          err instanceof Error
            ? err.message
            : "Failed to reach api.typesafe.ai",
      });
    }
  });

  // Endpoint 1: Run the Table-Driven Contract Test Suite
  app.get("/api/test-suite", (_req, res) => {
    const results = GUARDRAIL_TEST_FIXTURES.map((fixture) => {
      const start = performance.now();
      const verdict = evaluatePrompt(fixture.input, fixture.policy);
      const durationMs = Number((performance.now() - start).toFixed(3));
      const auditLog = formatVerdictAuditLog(verdict);

      const decisionPassed = verdict.decision === fixture.expectedDecision;
      let categoryPassed = true;
      if (
        fixture.expectedCategory &&
        (verdict.decision === "block" || verdict.decision === "redact")
      ) {
        categoryPassed = verdict.category === fixture.expectedCategory;
      }

      let rawMaskingVerified = true;
      if (fixture.forbiddenRawSubstring) {
        const serialized = JSON.stringify(verdict) + auditLog;
        rawMaskingVerified = !serialized.includes(fixture.forbiddenRawSubstring);
      }

      return {
        id: fixture.id,
        name: fixture.name,
        input: sanitizeWithFindings(
          fixture.input,
          ALL_PURE_DETECTORS.flatMap((d) => d(fixture.input))
        ),
        expectedDecision: fixture.expectedDecision,
        actualVerdict: verdict,
        auditLog,
        passed: decisionPassed && categoryPassed && rawMaskingVerified,
        rawMaskingVerified,
        durationMs,
      };
    });

    res.json({
      total: results.length,
      passed: results.filter((r) => r.passed).length,
      results,
    });
  });

  // Endpoint 2: Pure TypeSafe Non-Regressive Guardrail Evaluation (No fallbacks)
  // The pipeline lives in server/guard.ts (shared with the :9090 guard API);
  // every evaluation appends one result line to the JSONL request log.
  app.post("/api/evaluate", async (req, res) => {
    const rawPrompt: string =
      typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    if (!rawPrompt) {
      res.status(400).json({ error: "Prompt input is required." });
      return;
    }

    const rules: ReadonlyArray<ControlPlaneRule> = Array.isArray(
      req.body?.rules
    )
      ? req.body.rules
      : INITIAL_CONTROL_PLANE_RULES;

    const logId = newLogId();
    const startedAt = Date.now();
    const t0 = performance.now();
    try {
      const result = await runGuard(rawPrompt, rules);
      const durationMs = Math.round(performance.now() - t0);
      logResult({ id: logId, ...result.log });
      publishGuardEvent({
        type: "evaluation",
        source: "studio",
        logId,
        at: startedAt,
        origin: null,
        port: PORT,
        path: "/api/evaluate",
        prompt: rawPrompt,
        durationMs,
        log: result.log,
        response: result.response,
      });
      res.json({ ...result.response, logId });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Unexpected error during TypeSafe guardrail evaluation.";
      logError(logId, message);
      res.status(502).json({ error: message });
    }
  });

  // Endpoint 3: Server-sent events — every evaluation (studio or guard API) is
  // broadcast here so the UI can mirror guard API traffic live.
  app.get("/api/events", (req, res) => {
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.flushHeaders();
    res.write("retry: 3000\n\n");

    const send = (evt: unknown) =>
      res.write(`event: guard\ndata: ${JSON.stringify(evt)}\n\n`);

    // Replay the latest API-sourced evaluation so a freshly opened studio
    // shows the most recent guard API hit immediately.
    const last = lastApiEvent();
    if (last) send(last);

    const unsubscribe = onGuardEvent(send);
    const heartbeat = setInterval(() => res.write(":\n\n"), 25_000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Create the HTTP server first so Vite's HMR websocket can share it
  // (otherwise Vite binds a separate fixed port 24678, which collides when
  // more than one dev server is running and the browser logs WS errors).
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: { server: httpServer } },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${PORT} is already in use. Start with PORT=<free port> bun run dev`
      );
      process.exit(1);
    }
    throw err;
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(
      `TypeSafe Guardrail Studio running on http://localhost:${PORT}`
    );
    console.log(`Request log: ${GUARD_LOG_FILE}`);
  });

  // The machine-facing guard API gets its own port (default 9090) so the
  // container exposes it next to the studio, TypeSafe-style.
  startGuardServer();
}

startServer();
