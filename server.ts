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
} from "./src/data/controlPlaneRules";
import { GUARDRAIL_TEST_FIXTURES } from "./src/guardrails/evaluator.test";
import {
  MODEL_ENDPOINT,
  MODEL_NAME,
  MODEL_PROVIDER,
  MODEL_STATUS_URL,
  modelAuthHeaders,
  runGuard,
} from "./server/guard";
import {
  GATEWAY,
  missingGatewaySettings,
  nodesInSync,
  readPolicy,
  rulesAsInGateway,
  rulesFromPolicy,
  writePolicy,
} from "./server/gateway";
import { INITIAL_CONTROL_PLANE_RULES } from "./src/data/controlPlaneRules";
import { DEFAULT_RULE_MODE, SERVER_RULES } from "./server/rules";
import { GUARD_LOG_FILE, logError, logResult, newLogId } from "./server/guardLog";
import { lastApiEvent, onGuardEvent, publishGuardEvent } from "./server/events";
import { startGuardServer } from "./server/guardApi";
import { listReceipts, receiptPath, saveReceipt } from "./server/receipts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);

async function startServer() {
  if (MODEL_PROVIDER === "gateway") {
    const missing = missingGatewaySettings();
    if (missing.length) {
      console.error(`MODEL_PROVIDER=gateway needs ${missing.join(", ")}. Not starting.`);
      process.exit(1);
    }
  }
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Endpoint 0: Live model endpoint access & models check (no fallback).
  // The API key is optional: sent as a Bearer header only when configured.
  app.get("/api/typesafe-status", async (_req, res) => {
    if (MODEL_PROVIDER === "gateway") {
      // Gateway mode: "connected" means the policy can be read in Konnect and the data plane has it.
      const base = {
        endpoint: GATEWAY.url,
        model: GATEWAY.decisionModel,
        defaultRuleMode: null,
        gateway: true,
      };
      try {
        const policy = await readPolicy();
        const inSync = await nodesInSync();
        res.json({
          ...base,
          connected: true,
          model: policy.config?.model ?? GATEWAY.decisionModel,
          policy: { name: policy.name, updatedAt: policy.updated_at ?? null, inSync },
          gatewayRules: rulesFromPolicy(
            policy.config ?? {},
            INITIAL_CONTROL_PLANE_RULES.map((r) => r.id),
            Object.fromEntries(
              INITIAL_CONTROL_PLANE_RULES.map((r) => [r.id, r.typesafeQuestion.examples])
            )
          ),
        });
      } catch (err: unknown) {
        res.status(502).json({
          ...base,
          connected: false,
          error: err instanceof Error ? err.message : "Konnect unreachable",
        });
      }
      return;
    }

    try {
      const modelsResp = await fetch(MODEL_STATUS_URL, {
        method: "GET",
        headers: modelAuthHeaders(),
      });
      const rawBody = await modelsResp.text();
      if (!modelsResp.ok) {
        res.status(modelsResp.status).json({
          connected: false,
          endpoint: MODEL_ENDPOINT,
          model: MODEL_NAME,
          defaultRuleMode: DEFAULT_RULE_MODE,
          error: `GET ${MODEL_STATUS_URL} returned HTTP ${modelsResp.status}: ${rawBody.slice(0, 200)}`,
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
        endpoint: MODEL_ENDPOINT,
        model: MODEL_NAME,
        defaultRuleMode: DEFAULT_RULE_MODE,
        modelsData,
      });
    } catch (err: unknown) {
      res.status(502).json({
        connected: false,
        endpoint: MODEL_ENDPOINT,
        model: MODEL_NAME,
        defaultRuleMode: DEFAULT_RULE_MODE,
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

    const sentRules: ReadonlyArray<ControlPlaneRule> | null = Array.isArray(
      req.body?.rules
    )
      ? req.body.rules
      : null;

    const logId = newLogId();
    const startedAt = Date.now();
    const t0 = performance.now();
    try {
      // Without rules from the caller: in gateway mode the modes are the ones the gateway policy holds.
      const rules =
        sentRules ??
        (MODEL_PROVIDER === "gateway"
          ? await rulesAsInGateway(INITIAL_CONTROL_PLANE_RULES)
          : SERVER_RULES);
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
  // Gateway mode: the switches and the Edit form are the guardrail policy stored in Konnect.
  app.put("/api/gateway/policy", async (req, res) => {
    if (MODEL_PROVIDER !== "gateway") {
      res.status(404).json({ error: "Not in gateway mode." });
      return;
    }
    // A browser cannot send this header across origins without a preflight this server does not answer.
    if (req.get("X-Requested-With") !== "guardrail-studio") {
      res.status(403).json({ error: "missing X-Requested-With" });
      return;
    }
    const known = new Set(INITIAL_CONTROL_PLANE_RULES.map((r) => r.id));
    const rules = Array.isArray(req.body?.rules) ? (req.body.rules as ControlPlaneRule[]) : null;
    const valid =
      rules !== null &&
      rules.length === known.size &&
      rules.every(
        (r) =>
          r &&
          known.has(r.id) &&
          (r.mode === "Block" || r.mode === "Detect" || r.mode === "Ignore") &&
          typeof r.typesafeQuestion?.instructions === "string" &&
          typeof r.typesafeQuestion?.trueDescription === "string" &&
          typeof r.typesafeQuestion?.falseDescription === "string" &&
          Array.isArray(r.typesafeQuestion?.examples)
      ) &&
      new Set(rules.map((r) => r.id)).size === known.size;
    if (!valid) {
      res.status(400).json({ error: "rules must be the full list of guardrails, each with a mode and a question." });
      return;
    }
    try {
      res.json(await writePolicy(rules));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not store the policy.";
      res.status(message.startsWith("At least one guardrail") ? 400 : 502).json({ error: message });
    }
  });

  // Receipts of finished batch runs, kept for everyone who can open the studio.
  app.get("/api/receipts", async (_req, res) => {
    try {
      res.json(await listReceipts());
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Could not list the receipts." });
    }
  });

  app.post("/api/receipts", async (req, res) => {
    if (req.get("X-Requested-With") !== "guardrail-studio") {
      res.status(403).json({ error: "missing X-Requested-With" });
      return;
    }
    const { format, source, content } = req.body ?? {};
    if ((format !== "json" && format !== "txt") || typeof source !== "string" || typeof content !== "string" || !content) {
      res.status(400).json({ error: "format (json or txt), source and content are required." });
      return;
    }
    try {
      res.json({ name: await saveReceipt(format, source, content) });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Could not store the receipt." });
    }
  });

  app.get("/api/receipts/:name", (req, res) => {
    const file = receiptPath(req.params.name);
    if (!file) {
      res.status(404).json({ error: "No such receipt." });
      return;
    }
    res.download(file, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: "No such receipt." });
    });
  });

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
