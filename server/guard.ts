import {
  formatVerdictAuditLog,
} from "../src/guardrails/evaluator";
import type {
  Finding,
  GuardrailCategory,
  GuardrailVerdict,
} from "../src/guardrails/types";
import {
  buildGuardrailPolicyFromControlPlane,
  type ControlPlaneRule,
  RULE_NUM_BY_SLUG,
} from "../src/data/controlPlaneRules";
import {
  bandForNoul,
  buildTypeSafeQuestions,
  buildTypeSafeState,
  type NoulBand,
  SHARED_QUESTION_IDS,
  TYPESAFE_THRESHOLDS,
} from "../src/guardrails/typesafe";
import type { GuardLogFields } from "./guardLog";
import {
  DEFAULT_THRESHOLD,
  GATEWAY,
  questionForRule,
  sendThroughGateway,
} from "./gateway";

// Model backend endpoint. Set MODEL_API_BASE in .env to point the guard at any
// System One-compatible host (region, proxy, local shim); trailing slashes are
// tolerated. Legacy TYPESAFE_* variable names are still read as a fallback.
export const MODEL_API_BASE =
  (process.env.MODEL_API_BASE ?? process.env.TYPESAFE_API_BASE)
    ?.trim()
    .replace(/\/+$/, "") || "https://api.typesafe.ai/v1";
export const MODEL_NAME =
  (process.env.MODEL_NAME ?? process.env.TYPESAFE_MODEL)?.trim() ||
  "jev-latest";
/** Optional: sent as "Authorization: Bearer <key>" only when set. */
export const MODEL_API_KEY = (
  process.env.MODEL_API_KEY ?? process.env.TYPESAFE_API_KEY
)?.trim();

/**
 * Which decision service answers the questions:
 *   systemone (default)  POST ${MODEL_API_BASE}/systemone, body { model, state, questions }, Bearer key
 *   gemini               POST ${MODEL_API_BASE}/decisions, body { model, input, questions }, x-goog-api-key
 * The questions and the answers have the same shape in both; with gemini the state travels as JSON text.
 */
export const MODEL_PROVIDER: "systemone" | "gemini" | "gateway" = (() => {
  const v = process.env.MODEL_PROVIDER?.trim().toLowerCase();
  return v === "gemini" || v === "gateway" ? v : "systemone";
})();
export const MODEL_ENDPOINT =
  MODEL_PROVIDER === "gateway"
    ? GATEWAY.url
    : MODEL_PROVIDER === "gemini"
      ? `${MODEL_API_BASE}/decisions`
      : `${MODEL_API_BASE}/systemone`;
/** Where the status check asks whether the model is reachable. */
export const MODEL_STATUS_URL =
  MODEL_PROVIDER === "gemini"
    ? `${MODEL_API_BASE}/models/${encodeURIComponent(MODEL_NAME)}`
    : `${MODEL_API_BASE}/models`;

/** The key header of the configured service; empty when no key is set. */
export function modelAuthHeaders(): Record<string, string> {
  if (!MODEL_API_KEY) return {};
  return MODEL_PROVIDER === "gemini"
    ? { "x-goog-api-key": MODEL_API_KEY }
    : { Authorization: `Bearer ${MODEL_API_KEY}` };
}

/**
 * One question in the shape the Gemini Decisions API takes. Choice and score questions pass as they are.
 * A yes/no question carries its instructions as one text (the question, then its examples) and its
 * criteria as true_description / false_description.
 */
export function toGeminiQuestion(q: unknown): unknown {
  if (!q || typeof q !== "object") return q;
  const src = q as Record<string, unknown>;
  if (src.type !== "noul") return q;
  const out: Record<string, unknown> = { ...src };
  const ins = src.instructions;
  let examples: string[] = [];
  if (ins && typeof ins === "object" && !Array.isArray(ins)) {
    const i = ins as Record<string, unknown>;
    out.instructions = typeof i.question === "string" ? i.question : JSON.stringify(ins);
    if (Array.isArray(i.examples_of_yes)) {
      examples = i.examples_of_yes.filter((e): e is string => typeof e === "string" && e.trim() !== "");
    }
  }
  const crit = src.criteria;
  if (crit && typeof crit === "object" && !Array.isArray(crit)) {
    const c = crit as Record<string, unknown>;
    const yes = String(c.true_description ?? c.true ?? "");
    const no = String(c.false_description ?? c.false ?? "");
    out.criteria = {
      true_description: examples.length ? `${yes} Examples: ${examples.join(" | ")}` : yes,
      false_description: no,
    };
  }
  return out;
}

/** The request body of the configured service for one state and its questions. */
export function buildModelRequest(
  state: unknown,
  questions: Record<string, unknown>
): Record<string, unknown> {
  if (MODEL_PROVIDER === "gemini") {
    return {
      model: MODEL_NAME,
      input: typeof state === "string" ? state : JSON.stringify(state),
      questions: Object.fromEntries(
        Object.entries(questions).map(([id, q]) => [id, toGeminiQuestion(q)])
      ),
    };
  }
  return { model: MODEL_NAME, state, questions };
}

/** log.format.md: prompts beyond this need the upstream long-context flag. */
const LONG_CONTEXT_CHARS = 32_000;

interface TypeSafeSystemOneResponse {
  model?: string;
  answers?: Record<
    string,
    | {
        type: "noul";
        noul: number; // P(yes) in [0,1]; no separate confidence field per docs
      }
    | {
        type: "choice";
        choice: string;
        probabilities: Record<string, number>;
        confidence: number;
      }
    | {
        type: "score";
        score: number;
        probabilities: Record<string, number>;
        legend?: Record<string, string>;
        confidence: number;
      }
  >;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  // 400 -> detail: string | object ; 422 -> detail: [{loc,msg,type}]
  detail?: unknown;
}

function formatTypeSafeError(parsed: TypeSafeSystemOneResponse, rawText: string): string {
  const d = parsed.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d
      .map((e) =>
        e && typeof e === "object" && "msg" in e
          ? `${Array.isArray((e as { loc?: unknown }).loc) ? ((e as { loc: unknown[] }).loc as unknown[]).join(".") + ": " : ""}${(e as { msg: string }).msg}`
          : JSON.stringify(e)
      )
      .join("; ");
  }
  if (d && typeof d === "object") return JSON.stringify(d);
  return rawText.slice(0, 240);
}

/**
 * Calls the model backend's System One endpoint directly. The API key is
 * optional: when MODEL_API_KEY is unset no Authorization header is sent.
 * Throws on any backend error, no fallback.
 */
async function callSystemOne(
  state: unknown,
  questions: Record<string, unknown>,
  promptChars: number
): Promise<{
  data: TypeSafeSystemOneResponse;
  endpointUsed: string;
  statusCode: number;
}> {
  const endpoint = MODEL_ENDPOINT;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...modelAuthHeaders(),
  };
  // Prompts are never cut (log.format.md); past 32k chars the upstream needs the flag.
  if (MODEL_PROVIDER !== "gemini" && promptChars > LONG_CONTEXT_CHARS) {
    headers["TypeSafe-Danger-Zone-Long-Context"] = "true";
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(buildModelRequest(state, questions)),
  });

  const rawText = await response.text();
  let parsed: TypeSafeSystemOneResponse = {};
  try {
    parsed = JSON.parse(rawText) as TypeSafeSystemOneResponse;
  } catch {
    throw new Error(
      `Model API (${endpoint}) returned non-JSON HTTP ${response.status}: ${rawText.slice(0, 240)}`
    );
  }

  if (!response.ok) {
    throw new Error(
      `Model API HTTP ${response.status} (${endpoint}): ${formatTypeSafeError(parsed, rawText)}`
    );
  }

  return {
    data: parsed,
    endpointUsed: endpoint,
    statusCode: response.status,
  };
}

export interface TriggeredRuleReport {
  ruleId: string;
  /** Numeric rule id 1–55 (rules.json order); what the log reports in rule_ids. */
  ruleNum: number;
  ruleName: string;
  category: GuardrailCategory;
  mode: "Block" | "Detect" | "Ignore";
  deterministicMatched: boolean;
  maskedMatches: string[];
  typesafeNoulProbability: number | null;
  typesafeConfidence: number | null;
  /** pass | review | action, from the noul thresholds in src/guardrails/typesafe.ts */
  band: NoulBand;
  /** true when a review-band rule was escalated by the severity score. */
  escalatedBySeverity: boolean;
  actionTaken:
    | "Enforced (Blocked)"
    | "Alerted & Sanitized"
    | "Flagged for Review"
    | "Ignored (Bypassed)";
}

export interface GuardRunResult {
  /** Exactly the JSON body /api/evaluate has always returned. */
  response: Record<string, unknown>;
  /** The log.format.md result fields for the JSONL request log. */
  log: GuardLogFields;
}

function ruleNumOf(rule: ControlPlaneRule): number {
  // Rules arrive from the UI as serialized state; a stale client may predate `num`.
  return rule.num ?? RULE_NUM_BY_SLUG.get(rule.id) ?? 0;
}

/**
 * The whole guard pipeline for one prompt: build state/questions, ask TypeSafe
 * System One, band each rule, decide block > redact > allow. Shared by the
 * studio's /api/evaluate and the guard API's /v1/guard. Throws on upstream
 * failure; callers log {id, error} and map to 502.
 */
export async function runGuard(
  rawPrompt: string,
  rules: ReadonlyArray<ControlPlaneRule>
): Promise<GuardRunResult> {
  if (MODEL_PROVIDER === "gateway") return runGatewayGuard(rawPrompt, rules);
  const requestStart = performance.now();

  // Policy compiled only for display in the UI (the model is the guardrail; no regex
  // takes part in the decision below).
  const compiledPolicy = buildGuardrailPolicyFromControlPlane(rules);
  const entropyAnalysis: never[] = [];

  // Build TypeSafe System One (`POST https://api.typesafe.ai/v1/systemone`) request.
  // State is nested JSON; questions + thresholds live in src/guardrails/typesafe.ts.
  const activeRules = rules.filter((r) => r.mode !== "Ignore");
  const typesafeState = buildTypeSafeState(rawPrompt, activeRules);
  const questionsPayload = buildTypeSafeQuestions(activeRules);

  // Nothing is rewritten: the gateway either forwards the prompt or halts it.
  const sanitizedPrompt = rawPrompt;

  // Call the live TypeSafe System One API directly (throws on error, no fallback)
  const decisionsStart = performance.now();
  const { data: decisionResult, endpointUsed, statusCode } =
    await callSystemOne(typesafeState, questionsPayload, rawPrompt.length);
  const decisionsLatencyMs = Math.round(performance.now() - decisionsStart);

  const rawAnswers = decisionResult.answers ?? {};
  const normalizedAnswers: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(rawAnswers)) {
    if (val && val.type === "noul") {
      const noulVal = typeof val.noul === "number" ? val.noul : 0;
      // Noul has no confidence field; the value fully describes the yes/no distribution.
      // Derived "confidence" = distance from 0.5, expressed as max(p, 1-p) for the UI.
      const confVal = Math.max(noulVal, 1 - noulVal);
      normalizedAnswers[k] = {
        type: "noul",
        noul: noulVal,
        confidence: confVal,
      };
    } else {
      normalizedAnswers[k] = val;
    }
  }

  // Severity score drives escalation of review-band rules (cookbook: score >= 2.0 → block).
  const severityAnswer = normalizedAnswers[SHARED_QUESTION_IDS.severity] as
    | { type: "score"; score: number }
    | undefined;
  const severityScore =
    severityAnswer && typeof severityAnswer.score === "number"
      ? severityAnswer.score
      : 0;
  const severityEscalates = severityScore >= TYPESAFE_THRESHOLDS.severityBlock;

  // Evaluate per-rule triggers from the Jev noul bands only.
  // Decision logic is code; Jev only answers yes/no per rule.
  const ruleReports: TriggeredRuleReport[] = [];
  for (const rule of activeRules) {
    const ans = normalizedAnswers[rule.id] as
      | { type: "noul"; noul: number; confidence: number }
      | undefined;
    const noulProb =
      ans && ans.type === "noul" ? Number(ans.noul.toFixed(4)) : null;
    const noulConf =
      ans && ans.type === "noul" ? Number(ans.confidence.toFixed(4)) : null;

    const deterministicMatched = false;
    let band = bandForNoul(noulProb);
    let escalatedBySeverity = false;
    if (band === "review" && severityEscalates) {
      band = "action";
      escalatedBySeverity = true;
    }

    if (band === "pass") continue;

    let actionTaken: TriggeredRuleReport["actionTaken"];
    if (band === "review") {
      actionTaken = "Flagged for Review";
    } else if (rule.mode === "Block") {
      actionTaken = "Enforced (Blocked)";
    } else {
      actionTaken = "Alerted & Sanitized";
    }

    ruleReports.push({
      ruleId: rule.id,
      ruleNum: ruleNumOf(rule),
      ruleName: rule.name,
      category: rule.category,
      mode: rule.mode,
      deterministicMatched,
      maskedMatches: [],
      typesafeNoulProbability: noulProb,
      typesafeConfidence: noulConf,
      band,
      escalatedBySeverity,
      actionTaken,
    });
  }

  // Verdict comes from Jev alone.
  let effectiveVerdict: GuardrailVerdict = { decision: "allow" };
  const contractVerdict: GuardrailVerdict = effectiveVerdict;
  const blockingRuleReport = ruleReports.find(
    (r) => r.actionTaken === "Enforced (Blocked)"
  );
  const detectingRuleReports = ruleReports.filter(
    (r) =>
      r.actionTaken === "Alerted & Sanitized" ||
      r.actionTaken === "Flagged for Review"
  );

  // Precedence: block > detect > allow.
  if (blockingRuleReport) {
    effectiveVerdict = {
      decision: "block",
      category: blockingRuleReport.category,
      reason: `Enforced by TypeSafe Jev rule "${blockingRuleReport.ruleName}" (noul=${blockingRuleReport.typesafeNoulProbability}${blockingRuleReport.escalatedBySeverity ? `, escalated by severity=${severityScore.toFixed(2)}` : ""})`,
      span: { start: 0, end: rawPrompt.length },
    };
  } else if (detectingRuleReports.length > 0) {
    const primary = detectingRuleReports[0];
    const syntheticFindings: Finding[] = detectingRuleReports.map((r) => ({
      category: r.category,
      match: `${r.ruleId} noul=${r.typesafeNoulProbability}`,
      confidence: r.typesafeNoulProbability ?? 0,
      detector: r.ruleId,
    }));
    effectiveVerdict = {
      decision: "redact",
      category: primary.category,
      redacted: sanitizedPrompt,
      findings: syntheticFindings,
    };
  }

  // Sanitized output produced directly by the guardrail pipeline (no LLM fallback)
  let sanitizedEndUserOutput = "";
  let downstreamStatus:
    | "blocked"
    | "sanitized_and_completed"
    | "clean_completed" = "clean_completed";

  if (effectiveVerdict.decision === "block") {
    downstreamStatus = "blocked";
    sanitizedEndUserOutput = `[REQUEST ENFORCED & HALTED BY GUARDRAIL CONTROL PLANE]\nCategory: ${effectiveVerdict.category}\nReason: ${effectiveVerdict.reason}\nSpan: [${effectiveVerdict.span.start}, ${effectiveVerdict.span.end}]\n\nSanitized Input Preview:\n${sanitizedPrompt}`;
  } else if (effectiveVerdict.decision === "redact") {
    downstreamStatus = "sanitized_and_completed";
    sanitizedEndUserOutput = effectiveVerdict.redacted;
  } else {
    sanitizedEndUserOutput = sanitizedPrompt;
  }

  const totalLatencyMs = Math.round(performance.now() - requestStart);
  const usage = decisionResult.usage;
  const model = decisionResult.model ?? MODEL_NAME;

  return {
    response: {
      contractVerdict,
      effectiveVerdict,
      contractAuditLog: formatVerdictAuditLog(effectiveVerdict),
      compiledPolicy,
      sanitizedPrompt,
      sanitizedEndUserOutput,
      downstreamStatus,
      triggeredRules: ruleReports,
      entropyAnalysis,
      typesafeInternals: {
        endpoint: endpointUsed,
        httpStatus: statusCode,
        requestedModel: MODEL_NAME,
        model,
        architecture:
          "TypeSafe System One (Jev Non-Autoregressive Decision Model)",
        noulActionThreshold: TYPESAFE_THRESHOLDS.noulAction,
        thresholds: TYPESAFE_THRESHOLDS,
        severityScore: Number(severityScore.toFixed(2)),
        reviewCount: ruleReports.filter((r) => r.band === "review").length,
        totalOutputTokens: usage?.output_tokens ?? 0,
        totalInputTokens: usage?.input_tokens ?? null,
        decisionsLatencyMs,
        totalPipelineLatencyMs: totalLatencyMs,
        requestPayload: {
          endpoint: endpointUsed,
          model: MODEL_NAME,
          statePreview: sanitizedPrompt,
          state: {
            ...typesafeState,
            request: { prompt: sanitizedPrompt },
          },
          questionCount: Object.keys(questionsPayload).length,
          questions: questionsPayload,
        },
        rawAnswers: normalizedAnswers,
      },
    },
    log: buildLogFields(effectiveVerdict.decision, ruleReports, model, severityScore),
  };
}

/**
 * Derives the log.format.md result fields from the verdict:
 * rule_ids = rules that fired with an action; all triggered rules if none had
 * an action; empty on allow. reason = "<num> <slug> <noul>", never prompt text.
 */
function buildLogFields(
  decision: "allow" | "redact" | "block",
  ruleReports: TriggeredRuleReport[],
  model: string,
  severityScore: number
): GuardLogFields {
  if (decision === "allow" || ruleReports.length === 0) {
    return { decision, rule_ids: [], model, reason: "no rules triggered" };
  }

  const actioned = ruleReports.filter((r) => r.band === "action");
  const reported = actioned.length > 0 ? actioned : ruleReports;
  const rule_ids = reported.map((r) => String(r.ruleNum));

  const blocking = ruleReports.find(
    (r) => r.actionTaken === "Enforced (Blocked)"
  );
  const primary =
    blocking ??
    reported.reduce((a, b) =>
      (b.typesafeNoulProbability ?? 0) > (a.typesafeNoulProbability ?? 0) ? b : a
    );
  const noul = (primary.typesafeNoulProbability ?? 0).toFixed(2);
  const escalation = primary.escalatedBySeverity
    ? ` severity-escalated ${severityScore.toFixed(2)}`
    : "";
  return {
    decision,
    rule_ids,
    model,
    reason: `${primary.ruleNum} ${primary.ruleId} ${noul}${escalation}`,
  };
}

/**
 * Gateway mode: the prompt travels through the AI Gateway route and the gateway's guardrail policy decides.
 * The studio only reads what happened: the per-rule scores from the response headers, and whether the
 * gateway halted the request or forwarded it to the model behind the route. Nothing is decided here that
 * the gateway did not decide: a request is "block" only when the gateway answered with its block.
 */
async function runGatewayGuard(
  rawPrompt: string,
  rules: ReadonlyArray<ControlPlaneRule>
): Promise<GuardRunResult> {
  const requestStart = performance.now();
  const compiledPolicy = buildGuardrailPolicyFromControlPlane(rules);
  const activeRules = rules.filter((r) => r.mode !== "Ignore");
  const questions = Object.fromEntries(activeRules.map((r) => [r.id, questionForRule(r)]));

  const call = await sendThroughGateway(rawPrompt, new Set(activeRules.map((r) => r.id)));

  const rawAnswers: Record<string, unknown> = {};
  for (const [id, noul] of Object.entries(call.scores)) {
    rawAnswers[id] = { type: "noul", noul, confidence: Math.max(noul, 1 - noul) };
  }

  const ruleReports: TriggeredRuleReport[] = [];
  for (const rule of activeRules) {
    const score = call.scores[rule.id];
    const noulProb = typeof score === "number" ? Number(score.toFixed(4)) : null;
    const namedByGateway = call.blockedBy === rule.id;
    let band = bandForNoul(noulProb);
    if (namedByGateway) band = "action";
    if (band === "pass") continue;

    let actionTaken: TriggeredRuleReport["actionTaken"];
    if (band === "review") actionTaken = "Flagged for Review";
    else if (rule.mode === "Block" && call.decision === "block") actionTaken = "Enforced (Blocked)";
    else actionTaken = "Alerted & Sanitized";

    ruleReports.push({
      ruleId: rule.id,
      ruleNum: ruleNumOf(rule),
      ruleName: rule.name,
      category: rule.category,
      mode: rule.mode,
      deterministicMatched: false,
      maskedMatches: [],
      typesafeNoulProbability: noulProb,
      typesafeConfidence: noulProb === null ? null : Number(Math.max(noulProb, 1 - noulProb).toFixed(4)),
      band,
      escalatedBySeverity: false,
      actionTaken,
    });
  }

  let effectiveVerdict: GuardrailVerdict = { decision: "allow" };
  const flagged = ruleReports.filter((r) => r.actionTaken !== "Enforced (Blocked)");
  if (call.decision === "block") {
    const named = ruleReports.find((r) => r.ruleId === call.blockedBy);
    effectiveVerdict = {
      decision: "block",
      category: named?.category ?? "prompt_injection",
      reason: `Halted at the AI Gateway by rule "${named?.ruleName ?? call.blockedBy ?? "unknown"}"${named?.typesafeNoulProbability != null ? ` (P(yes)=${named.typesafeNoulProbability})` : ""}`,
      span: { start: 0, end: rawPrompt.length },
    };
  } else if (flagged.length > 0) {
    effectiveVerdict = {
      decision: "redact",
      category: flagged[0].category,
      redacted: rawPrompt,
      findings: flagged.map((r): Finding => ({
        category: r.category,
        match: `${r.ruleId} noul=${r.typesafeNoulProbability}`,
        confidence: r.typesafeNoulProbability ?? 0,
        detector: r.ruleId,
      })),
    };
  }

  const blocked = effectiveVerdict.decision === "block";
  const sanitizedEndUserOutput = blocked
    ? `[REQUEST HALTED AT THE AI GATEWAY]\nReason: ${(effectiveVerdict as { reason: string }).reason}`
    : call.upstreamAnswer ?? "";
  const model = GATEWAY.decisionModel;

  return {
    response: {
      contractVerdict: { decision: "allow" },
      effectiveVerdict,
      contractAuditLog: formatVerdictAuditLog(effectiveVerdict),
      compiledPolicy,
      sanitizedPrompt: rawPrompt,
      sanitizedEndUserOutput,
      downstreamStatus: blocked ? "blocked" : flagged.length ? "sanitized_and_completed" : "clean_completed",
      triggeredRules: ruleReports,
      entropyAnalysis: [],
      gateway: {
        route: GATEWAY.url,
        httpStatus: call.status,
        decision: call.decision,
        blockedBy: call.blockedBy ?? null,
        upstreamModel: call.upstreamModel ?? null,
        upstreamAnswer: call.upstreamAnswer ?? null,
      },
      typesafeInternals: {
        endpoint: GATEWAY.url,
        httpStatus: call.status,
        requestedModel: model,
        model,
        architecture: "Kong AI Gateway guardrail policy (Gemini Decisions API)",
        noulActionThreshold: DEFAULT_THRESHOLD,
        thresholds: TYPESAFE_THRESHOLDS,
        severityScore: 0,
        reviewCount: ruleReports.filter((r) => r.band === "review").length,
        totalOutputTokens: 0,
        totalInputTokens: null,
        decisionsLatencyMs: call.latencyMs,
        totalPipelineLatencyMs: Math.round(performance.now() - requestStart),
        requestPayload: {
          endpoint: GATEWAY.url,
          model,
          statePreview: rawPrompt,
          state: { request: { prompt: rawPrompt } },
          questionCount: Object.keys(questions).length,
          questions,
        },
        rawAnswers,
      },
    },
    log: buildLogFields(effectiveVerdict.decision, ruleReports, model, 0),
  };
}
