/**
 * Gateway mode (MODEL_PROVIDER=gateway): the studio does not ask the decision model itself.
 *
 *   studio  ->  Kong AI Gateway route  ->  ai-jev-guard policy (decision model)  ->  LLM
 *
 * - A prompt is sent through the gateway route as a chat completion. The gateway's guardrail policy
 *   answers one yes/no question per rule and either halts the request (HTTP 400) or forwards it to the
 *   model behind the route. The scores come back in response headers, one per rule.
 * - The switches of the studio are the policy stored in Konnect: Block = question + block rule,
 *   Detect = question + tag rule (let through, announced as a detection), Ignore = no question. Saving the rules rewrites that policy.
 *
 * Env:
 *   GATEWAY_URL            chat-completions URL of the route (required)
 *   GATEWAY_APIKEY         key of the route's consumer (required)
 *   GATEWAY_MODEL          model name the route expects (default "decisions")
 *   KONNECT_API            default https://us.api.konghq.com
 *   KONNECT_TOKEN          Konnect token that can read and write the gateway's policies (required)
 *   AI_GATEWAY_ID          id of the AI Gateway in Konnect (required)
 *   POLICY_NAME            name of the guardrail policy (default "decision-guard")
 *   SCORE_HEADER_PREFIX    default "x-guard-"
 *   DECISION_MODEL_NAME    shown when the policy does not name its model (default "gemini-decision-1")
 */
import type {
  ControlPlaneRule,
  RuleEnforcementMode,
} from "../src/data/controlPlaneRules";

const env = (name: string, fallback = ""): string =>
  (process.env[name] ?? fallback).trim();

export const GATEWAY = {
  url: env("GATEWAY_URL"),
  apikey: env("GATEWAY_APIKEY"),
  model: env("GATEWAY_MODEL", "decisions"),
  konnectApi: env("KONNECT_API", "https://us.api.konghq.com").replace(/\/+$/, ""),
  konnectToken: env("KONNECT_TOKEN"),
  gatewayId: env("AI_GATEWAY_ID"),
  policyName: env("POLICY_NAME", "decision-guard"),
  headerPrefix: env("SCORE_HEADER_PREFIX", "x-guard-").toLowerCase(),
  decisionModel: env("DECISION_MODEL_NAME", "gemini-decision-1"),
};

export const DEFAULT_THRESHOLD = 0.7;
const EXAMPLES_MARK = " Examples: ";
const BLOCK_PREFIX = "Blocked by guardrail: ";

/** Names of the settings that are missing; empty when gateway mode can run. */
export function missingGatewaySettings(): string[] {
  const need: Array<[string, string]> = [
    ["GATEWAY_URL", GATEWAY.url],
    ["GATEWAY_APIKEY", GATEWAY.apikey],
    ["KONNECT_TOKEN", GATEWAY.konnectToken],
    ["AI_GATEWAY_ID", GATEWAY.gatewayId],
  ];
  return need.filter(([, v]) => !v).map(([k]) => k);
}

// ───────────────────────────── pure: rules <-> policy ─────────────────────────────

/** A rule's question in the shape the Gemini Decisions API takes (what the policy stores). */
export interface DecisionQuestion {
  type: "noul";
  instructions: string;
  criteria: { true_description: string; false_description: string };
}

export function questionForRule(rule: ControlPlaneRule): DecisionQuestion {
  const q = rule.typesafeQuestion;
  const examples = q.examples.map((e) => e.trim()).filter(Boolean);
  return {
    type: "noul",
    instructions: q.instructions,
    criteria: {
      true_description: examples.length
        ? `${q.trueDescription}${EXAMPLES_MARK}${examples.join(" | ")}`
        : q.trueDescription,
      false_description: q.falseDescription,
    },
  };
}

interface PolicyRule {
  when?: { question?: string; noul_gte?: number };
  action?: string;
  status?: number;
  message?: string;
}
export interface PolicyConfig {
  model?: string;
  questions?: Record<string, DecisionQuestion>;
  rules?: PolicyRule[];
  [key: string]: unknown;
}

/** Thresholds the policy already holds, by rule id: of the block rules, or also of the alert-only (tag) rules. */
function thresholdsOf(config: PolicyConfig, withTags = false): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of config.rules ?? []) {
    const id = r.when?.question;
    if ((r.action === "block" || (withTags && r.action === "tag")) && id) {
      out.set(id, typeof r.when?.noul_gte === "number" ? r.when.noul_gte : DEFAULT_THRESHOLD);
    }
  }
  return out;
}

/**
 * The policy config that the given rules describe. Everything in `previous` that is not a question or a
 * rule (model, provider, key reference, header prefix) is kept as it is; a rule that already blocks keeps
 * its threshold.
 */
export function policyConfigFromRules(
  rules: ReadonlyArray<ControlPlaneRule>,
  previous: PolicyConfig
): PolicyConfig {
  const kept = thresholdsOf(previous, true);
  const questions: Record<string, DecisionQuestion> = {};
  const policyRules: PolicyRule[] = [];
  // Alert-only rules are written as "tag": the gateway lets the request through and announces the
  // detection, which is what kong-eyes draws as a yellow dot. The gateway acts on the first rule that
  // matches, so every block rule goes before every tag rule: a flag never hides a block.
  const tagRules: PolicyRule[] = [];
  for (const rule of rules) {
    if (rule.mode === "Ignore") continue;
    questions[rule.id] = questionForRule(rule);
    const when = { question: rule.id, noul_gte: kept.get(rule.id) ?? DEFAULT_THRESHOLD };
    if (rule.mode === "Block") {
      policyRules.push({ when, action: "block", status: 400, message: BLOCK_PREFIX + rule.id });
    } else {
      tagRules.push({ when, action: "tag" });
    }
  }
  policyRules.push(...tagRules);
  if (Object.keys(questions).length === 0) {
    throw new Error("At least one guardrail must stay in Enforce or Alert: the gateway policy cannot be empty.");
  }
  return { ...previous, questions, rules: policyRules };
}

function examplesFrom(stored: string, known?: ReadonlyArray<string>): string[] {
  if (!stored) return [];
  if (known && known.map((e) => e.trim()).filter(Boolean).join(" | ") === stored) return [...known];
  return stored.split(" | ").map((s) => s.trim()).filter(Boolean);
}

/** What the policy says about one rule: its mode and, when the policy holds it, the question text. */
export interface RuleFromPolicy {
  mode: RuleEnforcementMode;
  threshold: number;
  question?: {
    instructions: string;
    trueDescription: string;
    falseDescription: string;
    examples: string[];
  };
}

/**
 * `knownExamples` are the examples each rule ships with. Examples are stored joined by " | ", and one of
 * them may itself contain " | " (a shell pipe): when the stored text is exactly a rule's own examples,
 * they are returned as they are instead of being split again.
 */
export function rulesFromPolicy(
  config: PolicyConfig,
  ruleIds: ReadonlyArray<string>,
  knownExamples: Record<string, ReadonlyArray<string>> = {}
): Record<string, RuleFromPolicy> {
  const blocking = thresholdsOf(config);
  const all = thresholdsOf(config, true);
  const questions = config.questions ?? {};
  const out: Record<string, RuleFromPolicy> = {};
  for (const id of ruleIds) {
    const q = questions[id];
    const mode: RuleEnforcementMode = !q ? "Ignore" : blocking.has(id) ? "Block" : "Detect";
    const entry: RuleFromPolicy = { mode, threshold: all.get(id) ?? DEFAULT_THRESHOLD };
    if (q && typeof q.instructions === "string" && q.criteria) {
      const yes = String(q.criteria.true_description ?? "");
      const cut = yes.indexOf(EXAMPLES_MARK);
      entry.question = {
        instructions: q.instructions,
        trueDescription: cut >= 0 ? yes.slice(0, cut) : yes,
        falseDescription: String(q.criteria.false_description ?? ""),
        examples: examplesFrom(cut >= 0 ? yes.slice(cut + EXAMPLES_MARK.length) : "", knownExamples[id]),
      };
    }
    out[id] = entry;
  }
  return out;
}

// ───────────────────────────── pure: reading the gateway's reply ─────────────────────────────

/** The per-rule scores the gateway put in its response headers (x-guard-<rule-id-with-dashes>). */
export function scoresFromHeaders(
  headers: Iterable<[string, string]>,
  ruleIds: ReadonlySet<string>,
  prefix: string = GATEWAY.headerPrefix
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, value] of headers) {
    const lname = name.toLowerCase();
    if (!lname.startsWith(prefix)) continue;
    const id = lname.slice(prefix.length).replace(/-/g, "_");
    const n = Number(value);
    if (ruleIds.has(id) && value.trim() !== "" && Number.isFinite(n)) out[id] = n;
  }
  return out;
}

export interface GatewayOutcome {
  /** block = the gateway halted the request; allow = it reached the model behind the route. */
  decision: "block" | "allow";
  status: number;
  /** Rule the gateway named when it halted the request. */
  blockedBy?: string;
  /** What the model behind the route answered, when the request was forwarded. */
  upstreamAnswer?: string;
  upstreamModel?: string;
}

/** Turns the gateway's status and body into an outcome. Throws when the reply is neither a block nor a completion. */
export function outcomeFromReply(status: number, rawBody: string): GatewayOutcome {
  let doc: unknown = null;
  try {
    doc = JSON.parse(rawBody);
  } catch {
    doc = null;
  }
  const obj = doc && typeof doc === "object" ? (doc as Record<string, unknown>) : {};
  const message = typeof obj.message === "string" ? obj.message : "";
  if (status === 400 && message.startsWith(BLOCK_PREFIX)) {
    return { decision: "block", status, blockedBy: message.slice(BLOCK_PREFIX.length).trim() };
  }
  if (status >= 200 && status < 300) {
    const choice = Array.isArray(obj.choices) ? (obj.choices[0] as Record<string, unknown> | undefined) : undefined;
    const msg = choice && typeof choice.message === "object" && choice.message ? (choice.message as Record<string, unknown>) : {};
    const text = typeof msg.content === "string" && msg.content ? msg.content : typeof msg.reasoning === "string" ? msg.reasoning : "";
    return {
      decision: "allow",
      status,
      upstreamAnswer: text.slice(0, 1200),
      upstreamModel: typeof obj.model === "string" ? obj.model : undefined,
    };
  }
  throw new Error(`AI Gateway answered HTTP ${status}: ${(message || rawBody).slice(0, 240)}`);
}

// ───────────────────────────── calls ─────────────────────────────

export interface GatewayCall extends GatewayOutcome {
  scores: Record<string, number>;
  latencyMs: number;
}

/** Sends one prompt through the gateway route. Throws when the gateway cannot be reached or errors. */
export async function sendThroughGateway(
  prompt: string,
  ruleIds: ReadonlySet<string>
): Promise<GatewayCall> {
  const t0 = performance.now();
  const res = await fetch(GATEWAY.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: GATEWAY.apikey },
    body: JSON.stringify({
      model: GATEWAY.model,
      max_tokens: 160,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const raw = await res.text();
  const latencyMs = Math.round(performance.now() - t0);
  const outcome = outcomeFromReply(res.status, raw);
  return { ...outcome, scores: scoresFromHeaders(res.headers.entries(), ruleIds), latencyMs };
}

async function konnect(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${GATEWAY.konnectApi}/v1/ai-gateways/${GATEWAY.gatewayId}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${GATEWAY.konnectToken}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let doc: Record<string, unknown> = {};
  try {
    doc = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    doc = { detail: raw.slice(0, 240) };
  }
  if (!res.ok) {
    // Never echo the response headers or the token; Konnect's own detail is safe to show.
    throw new Error(`Konnect ${method} ${path} returned HTTP ${res.status}: ${String(doc.detail ?? doc.title ?? "error").slice(0, 240)}`);
  }
  return doc;
}

interface Policy {
  id: string;
  name: string;
  display_name?: string;
  type: string;
  enabled?: boolean;
  updated_at?: string;
  config?: PolicyConfig;
}

export async function readPolicy(): Promise<Policy> {
  const list = await konnect("GET", "/policies");
  const found = (Array.isArray(list.data) ? (list.data as Policy[]) : []).find((p) => p.name === GATEWAY.policyName);
  if (!found) throw new Error(`Policy "${GATEWAY.policyName}" was not found in the AI Gateway.`);
  return found;
}

/** True when every data plane node reports the current config. */
export async function nodesInSync(): Promise<boolean> {
  const doc = await konnect("GET", "/nodes");
  const nodes = Array.isArray(doc.data) ? (doc.data as NodeStatus[]) : [];
  return nodes.length > 0 && nodes.every((n) => n.config_sync?.state === "STATE_IN_SYNC");
}

interface NodeStatus {
  config_version?: string;
  config_sync?: { state?: string; version_id?: string };
}

/** The config version the control plane is at. It changes with every stored change. */
async function controlPlaneVersion(): Promise<string> {
  const doc = await konnect("GET", "");
  return typeof doc.config_version === "string" ? doc.config_version : "";
}

/**
 * Has the data plane taken a change made after `before`? "In sync" alone is not enough: for a moment
 * after a change the nodes still report in sync with the previous version. So the control plane must
 * have moved to a new version and every node must report that same version.
 */
export function dataPlaneHas(before: string, now: string, nodes: ReadonlyArray<NodeStatus>): boolean {
  return (
    now !== "" &&
    now !== before &&
    nodes.length > 0 &&
    nodes.every((n) => n.config_version === now && n.config_sync?.state === "STATE_IN_SYNC")
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Same questions and rules, whatever the key order. */
function sameGuardrails(a: PolicyConfig, b: PolicyConfig): boolean {
  const norm = (c: PolicyConfig) =>
    JSON.stringify([
      Object.keys(c.questions ?? {}).sort().map((k) => [k, c.questions?.[k]?.instructions, c.questions?.[k]?.criteria?.true_description, c.questions?.[k]?.criteria?.false_description]),
      (c.rules ?? []).map((r) => [r.when?.question, r.when?.noul_gte, r.action]).sort(),
    ]);
  return norm(a) === norm(b);
}

// One writer at a time: two saves that overlap would each start from the same stored policy.
let writing: Promise<unknown> = Promise.resolve();

/**
 * Stores the policy the rules describe and waits until the data plane has it.
 * Returns the seconds it took to reach the data plane (0 when nothing had to change), or null when
 * that was not seen in time.
 */
export function writePolicy(rules: ReadonlyArray<ControlPlaneRule>): Promise<{ updatedAt?: string; syncedS: number | null }> {
  const job = writing.catch(() => undefined).then(async () => {
    const policy = await readPolicy();
    const config = policyConfigFromRules(rules, policy.config ?? {});
    if (sameGuardrails(config, policy.config ?? {})) {
      return { updatedAt: policy.updated_at, syncedS: 0 };
    }
    const before = await controlPlaneVersion();
    const saved = await konnect("PUT", `/policies/${policy.id}`, {
      name: policy.name,
      display_name: policy.display_name ?? policy.name,
      type: policy.type,
      enabled: policy.enabled ?? true,
      config,
    });
    const started = Date.now();
    let syncedS: number | null = null;
    while (Date.now() - started < 30_000) {
      await sleep(600);
      const [now, nodesDoc] = await Promise.all([controlPlaneVersion(), konnect("GET", "/nodes")]);
      const nodes = Array.isArray(nodesDoc.data) ? (nodesDoc.data as NodeStatus[]) : [];
      if (dataPlaneHas(before, now, nodes)) {
        syncedS = Number(((Date.now() - started) / 1000).toFixed(1));
        break;
      }
    }
    return { updatedAt: typeof saved.updated_at === "string" ? saved.updated_at : undefined, syncedS };
  });
  writing = job;
  return job;
}

/**
 * The full rule list with the modes and question text the gateway policy holds right now.
 * Used when a caller does not send its own rules (the guard API, a bare /api/evaluate).
 */
export async function rulesAsInGateway(
  base: ReadonlyArray<ControlPlaneRule>
): Promise<ControlPlaneRule[]> {
  const policy = await readPolicy();
  const stored = rulesFromPolicy(
    policy.config ?? {},
    base.map((r) => r.id),
    Object.fromEntries(base.map((r) => [r.id, r.typesafeQuestion.examples]))
  );
  return base.map((r) => {
    const g = stored[r.id];
    return {
      ...r,
      mode: g.mode,
      typesafeQuestion: g.question ? { ...r.typesafeQuestion, ...g.question } : r.typesafeQuestion,
    };
  });
}
