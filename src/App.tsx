import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  buildRulePresets,
  type ControlPlaneRule,
  INITIAL_CONTROL_PLANE_RULES,
  NEGATIVE_PRESET_PROMPTS,
  type PresetPromptItem,
  type RuleEnforcementMode,
  type RuleGroup,
} from "./data/controlPlaneRules";
import InsideJev from "./components/InsideJev";
import JevConfig from "./components/JevConfig";
import LiveWire, { type WireEntry } from "./components/LiveWire";
import { TYPESAFE_THRESHOLDS } from "./guardrails/typesafe";
import { type BatchItem, MAX_FILE_BYTES, PARALLEL, parsePromptFile, runPool } from "./batch";
import { buildReceipt, parsePromptJson, parsePromptTxt, promptId, type ReceiptFormat, type ReceiptRow } from "./receipt";

// ─── Types (mirror of /api/evaluate) ──────────────────────────────────────

type Band = "pass" | "review" | "action";

interface TriggeredRule {
  ruleId: string;
  ruleName: string;
  mode: RuleEnforcementMode;
  typesafeNoulProbability: number | null;
  band: Band;
  escalatedBySeverity: boolean;
  actionTaken:
    | "Enforced (Blocked)"
    | "Alerted & Sanitized"
    | "Flagged for Review"
    | "Ignored (Bypassed)";
}

interface NoulAnswer { type: "noul"; noul: number }
interface ChoiceAnswer { type: "choice"; choice: string; probabilities: Record<string, number>; confidence: number }
interface ScoreAnswer { type: "score"; score: number; probabilities: Record<string, number>; legend?: Record<string, string> }
type Answer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

interface EvalResult {
  effectiveVerdict:
    | { decision: "allow" }
    | { decision: "block"; category: string; reason: string }
    | { decision: "redact"; category: string };
  triggeredRules: TriggeredRule[];
  /** Gateway mode only: what the AI Gateway did with the request. */
  gateway?: { route: string; httpStatus: number; decision: "block" | "allow"; blockedBy: string | null; upstreamModel: string | null; upstreamAnswer: string | null };
  typesafeInternals: {
    endpoint: string;
    httpStatus?: number;
    model: string;
    thresholds: { noulAction: number; noulReview: number; severityBlock: number };
    severityScore: number;
    totalInputTokens: number | null;
    totalOutputTokens: number;
    decisionsLatencyMs: number;
    totalPipelineLatencyMs?: number;
    requestPayload: { model?: string; state: unknown; questions: Record<string, unknown> };
    rawAnswers: Record<string, Answer>;
  };
}

const GROUPS: RuleGroup[] = ["PII", "Credentials & Secrets", "Confidential Data", "Injection & Execution", "Harmful Content", "Healthcare Conduct"];

const VERDICT_LABEL: Record<EvalResult["effectiveVerdict"]["decision"], string> = {
  allow: "ALLOW",
  redact: "ALERT",
  block: "BLOCK",
};

const MODE_LABEL: Record<RuleEnforcementMode, string> = { Block: "Enforce", Detect: "Alert", Ignore: "Ignore" };

/** "pii_disclosure" → "PII disclosure": machine keys read as words in the verdict panel. */
function humanize(key: string): string {
  const s = key.replace(/_/g, " ").replace(/\bpii\b/i, "PII");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ─── Small components ──────────────────────────────────────────────────────

function NoulBar({ p, thresholds }: { p: number | null; thresholds?: EvalResult["typesafeInternals"]["thresholds"] }) {
  const action = thresholds?.noulAction ?? 0.7;
  const review = thresholds?.noulReview ?? 0.35;
  const band: Band = p === null ? "pass" : p >= action ? "action" : p >= review ? "review" : "pass";
  const color = band === "action" ? "bg-block" : band === "review" ? "bg-review" : "bg-allow";
  const text = band === "action" ? "text-block" : band === "review" ? "text-review" : "text-ink-3";
  return (
    <div className="flex items-center gap-3 flex-1 min-w-[10rem]">
      <div className="relative flex-1 h-1.5 bg-ink/10 rounded-full overflow-hidden" title={`Action threshold ${action}`}>
        {p !== null && <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${Math.max(2, p * 100)}%` }} />}
        <div className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-ink" style={{ left: `${action * 100}%` }} />
      </div>
      <span className={`font-mono text-sm tabular-nums w-10 text-right ${text}`}>{p === null ? "—" : p.toFixed(2)}</span>
    </div>
  );
}

function ModeToggle({ mode, onChange }: { mode: RuleEnforcementMode; onChange: (m: RuleEnforcementMode) => void }) {
  const opts: { m: RuleEnforcementMode; on: string }[] = [
    { m: "Block", on: "bg-block text-white" },
    { m: "Detect", on: "bg-alert text-white" },
    { m: "Ignore", on: "bg-ink-3 text-white" },
  ];
  return (
    <div className="flex p-0.5 gap-0.5 rounded-[3px] bg-canvas border border-line shrink-0">
      {opts.map((o) => (
        <button key={o.m} type="button" onClick={() => onChange(o.m)} aria-pressed={mode === o.m}
          className={`px-2.5 py-1 rounded-[2px] text-[13px] font-medium cursor-pointer transition-colors ${mode === o.m ? o.on : "text-ink-3 hover:text-ink"}`}>
          {MODE_LABEL[o.m]}
        </button>
      ))}
    </div>
  );
}

function Switch({ on, onToggle, label, tone }: { on: boolean; onToggle: () => void; label: string; tone: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="flex items-center gap-2.5 text-sm text-ink-2 hover:text-ink cursor-pointer select-none">
      <span className={`relative w-9 h-5 rounded-full transition-colors ${on ? tone : "bg-ink-3"}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? "left-[1.125rem]" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function Collapsible({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-3 px-6 py-4 text-[15px] font-medium text-ink-2 hover:text-ink cursor-pointer">
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}{title}
      </button>
      {open && <div className="px-6 pb-6">{children}</div>}
    </div>
  );
}

function ProbabilityRows({ title, note, rows }: { title: string; note?: string; rows: { key: string; label: string; v: number; strong: boolean; color: string }[] }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {note && <span className="text-xs text-ink-3">{note}</span>}
      </div>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,13rem)_1fr_2.75rem] items-center gap-3 text-sm">
            <span className={`leading-snug ${r.strong ? "text-ink font-medium" : "text-ink-3"}`}>{r.label}</span>
            <div className="h-1.5 bg-ink/10 rounded-full overflow-hidden"><div className={`h-full rounded-full ${r.color}`} style={{ width: `${r.v * 100}%` }} /></div>
            <span className="text-right font-mono tabular-nums text-ink-2">{(r.v * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const ACTION_TONE: Record<TriggeredRule["actionTaken"], { chip: string; label: string }> = {
  "Enforced (Blocked)": { chip: "bg-block/15 text-ink ring-block/40", label: "Blocked" },
  "Alerted & Sanitized": { chip: "bg-alert/15 text-ink ring-alert/40", label: "Alert" },
  "Flagged for Review": { chip: "bg-review/15 text-ink ring-review/40", label: "Review" },
  "Ignored (Bypassed)": { chip: "bg-ink-3/15 text-ink-2 ring-ink-3/40", label: "Ignored" },
};

// ─── App ───────────────────────────────────────────────────────────────────

interface GatewayRule {
  mode: RuleEnforcementMode;
  question?: { instructions: string; trueDescription: string; falseDescription: string; examples: string[] };
}

/** The rules as the gateway policy has them: its mode for each, and its question text when it holds one. */
export function mergeGatewayRules(rules: ReadonlyArray<ControlPlaneRule>, fromGateway: Record<string, GatewayRule>): ControlPlaneRule[] {
  return rules.map((r) => {
    const g = fromGateway[r.id];
    if (!g) return r;
    return { ...r, mode: g.mode, typesafeQuestion: g.question ? { ...r.typesafeQuestion, ...g.question } : r.typesafeQuestion };
  });
}

/** One guardrail question in the shape the Gemini Decisions API takes, which is what the gateway policy stores. */
function googleQuestion(q: { ask: string; yes: string; no: string; examples: string }) {
  const examples = q.examples.split("\n").map((s) => s.trim()).filter(Boolean);
  return {
    type: "noul",
    instructions: q.ask.trim(),
    criteria: {
      true_description: examples.length ? `${q.yes.trim()} Examples: ${examples.join(" | ")}` : q.yes.trim(),
      false_description: q.no.trim(),
    },
  };
}

/** Host of the model endpoint the server reports, for the header: it names who answers the questions. */
function modelHost(endpoint?: string): string {
  try {
    return endpoint ? new URL(endpoint).host : "model";
  } catch {
    return "model";
  }
}

export default function App() {
  const [rules, setRules] = useState<ReadonlyArray<ControlPlaneRule>>(INITIAL_CONTROL_PLANE_RULES);
  const [prompt, setPrompt] = useState(INITIAL_CONTROL_PLANE_RULES[0].sampleViolationPrompt);
  const [selectedPreset, setSelectedPreset] = useState(`preset-${INITIAL_CONTROL_PLANE_RULES[0].id}`);
  const [result, setResult] = useState<EvalResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [inside, setInside] = useState<boolean>(() => localStorage.getItem("insideJev") === "1");
  const [runId, setRunId] = useState(0);
  useEffect(() => { localStorage.setItem("insideJev", inside ? "1" : "0"); }, [inside]);
  // Live wire: the latest browser → policy server round-trip, shown as devtools would.
  // On by default. Only an explicit switch-off is remembered, under its own key: the old
  // "liveWire" key was written as "0" on every first load, so it cannot tell "never chose"
  // from "turned off".
  const [wireOn, setWireOn] = useState<boolean>(() => localStorage.getItem("liveWireOff") !== "1");
  useEffect(() => { localStorage.setItem("liveWireOff", wireOn ? "0" : "1"); }, [wireOn]);
  const [wire, setWire] = useState<WireEntry | null>(null);
  const wireSeq = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ connected: boolean; model: string; endpoint?: string; error?: string; gateway?: boolean; policy?: { name: string; updatedAt: string | null; inSync: boolean } } | null>(null);
  // Gateway mode: the switches are the guardrail policy of the AI Gateway, stored in Konnect.
  const gw = status?.gateway === true;
  const dm = gw ? "Gemini" : "Jev"; // the decision model, as the screen names it
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<ControlPlaneRule | null>(null);
  const [draft, setDraft] = useState({ ask: "", yes: "", no: "", examples: "", sample: "" });

  // Batch run ("Run all N presets")
  interface BatchRow { id: string; label: string; expected?: "flag" | "allow"; decision?: string; own?: number | null; ms?: number; ok?: boolean; reason?: string }
  // How a batch runs: one prompt after another (off), or PARALLEL prompts at the same time (on).
  const [parallel, setParallel] = useState<boolean>(() => localStorage.getItem("batchParallel") === "1");
  useEffect(() => { localStorage.setItem("batchParallel", parallel ? "1" : "0"); }, [parallel]);
  // A file of prompts the person uploaded, to run as a batch in place of the presets.
  const [uploaded, setUploaded] = useState<{ name: string; items: BatchItem[]; skipped: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Receipt runs: a JSON or TXT file of plain prompts; the receipt is written when the run is over.
  const [receiptMode, setReceiptMode] = useState<ReceiptFormat | null>(null);
  const [receipts, setReceipts] = useState<{ name: string; bytes: number }[]>([]);
  const [newReceipt, setNewReceipt] = useState<string | null>(null);
  const loadReceipts = () => fetch("/api/receipts").then((r) => (r.ok ? r.json() : [])).then(setReceipts).catch(() => {});
  useEffect(() => { loadReceipts(); }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const [batchInfo, setBatchInfo] = useState<{ title: string; parallel: boolean; seconds: number | null } | null>(null);
  const [batch, setBatch] = useState<BatchRow[] | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const presets = useMemo<PresetPromptItem[]>(() => [...buildRulePresets(rules), ...NEGATIVE_PRESET_PROMPTS], [rules]);

  useEffect(() => {
    fetch("/api/typesafe-status").then((r) => r.json()).then((s) => {
      setStatus(s);
      // GUARD_DEFAULT_MODE in the server's .env forces one enforcement state on
      // all rules; mirror it so the switches show what the server actually runs.
      const m = (s as { defaultRuleMode?: RuleEnforcementMode | null }).defaultRuleMode;
      if (m === "Block" || m === "Detect" || m === "Ignore") {
        setRules((prev) => prev.map((r) => ({ ...r, mode: m })));
      }
      // Gateway mode: show the policy as it is stored in Konnect (modes and question text).
      const fromGateway = (s as { gatewayRules?: Record<string, GatewayRule> }).gatewayRules;
      if (fromGateway) setRules((prev) => mergeGatewayRules(prev, fromGateway));
    }).catch(() => setStatus({ connected: false, model: "jev-latest", error: "unreachable" }));
  }, []);

  // Mirror guard API (:9090) traffic into the studio. The server broadcasts every
  // evaluation on /api/events; events tagged source:"api" render exactly like a
  // locally-run request. The studio's own calls arrive tagged "studio" and are
  // skipped here, because evaluate() already showed them.
  const lastApiLogId = useRef<string | null>(null);
  useEffect(() => {
    const es = new EventSource("/api/events");
    const onGuard = (e: MessageEvent) => {
      try {
        const evt = JSON.parse(e.data as string) as {
          source: string; logId: string; at: number; port: number; path: string;
          prompt: string; durationMs: number; response: unknown;
        };
        if (evt.source !== "api") return;
        if (evt.logId === lastApiLogId.current) return; // reconnect replays the last event
        lastApiLogId.current = evt.logId;
        const id = ++wireSeq.current;
        setWire({
          id,
          startedAt: evt.at,
          method: "POST",
          url: evt.path,
          origin: `${window.location.protocol}//${window.location.hostname}:${evt.port}`,
          source: "api",
          logId: evt.logId,
          request: { id: evt.logId, prompt: evt.prompt },
          status: 200,
          ms: evt.durationMs,
          response: evt.response,
        });
        setResult(evt.response as EvalResult);
        setRunId((n) => n + 1);
      } catch {
        // malformed event: ignore
      }
    };
    es.addEventListener("guard", onGuard);
    return () => es.close();
  }, []);

  async function evaluate(p: string, r: ReadonlyArray<ControlPlaneRule>): Promise<EvalResult> {
    const body = { prompt: p, rules: r };
    const id = ++wireSeq.current;
    const t0 = performance.now();
    // Log the round-trip as it happens: TX at send time, RX when the reply lands. Every call
    // goes through here, so the batch run streams too. Only the latest is kept.
    setWire({ id, startedAt: Date.now(), method: "POST", url: "/api/evaluate", request: body });
    const patch = (u: Partial<WireEntry>) => setWire((w) => (w && w.id === id ? { ...w, ...u } : w));
    try {
      const res = await fetch("/api/evaluate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      patch({ status: res.status, ms: Math.round(performance.now() - t0), response: data });
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      return data as EvalResult;
    } catch (e) {
      patch({ ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }

  async function run(p = prompt, r = rules) {
    if (!p.trim()) return;
    setBusy(true); setError(null);
    try { setResult(await evaluate(p, r)); setRunId((n) => n + 1); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  // Saves are sent one after another, each carrying the newest rules, so a quick run of clicks
  // ends with the gateway holding what the screen shows.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const saveSeq = useRef(0);
  async function applyRules(next: ReadonlyArray<ControlPlaneRule>) {
    const before = rules;
    setRules(next);
    if (!gw) { if (result) run(prompt, next); return; }
    const seq = ++saveSeq.current;
    setSaving(true); setSavedNote(null); setError(null);
    const job = saveChain.current.then(async () => {
      if (seq !== saveSeq.current) return; // a newer change is queued behind this one
      const res = await fetch("/api/gateway/policy", { method: "PUT", headers: { "Content-Type": "application/json", "X-Requested-With": "guardrail-studio" }, body: JSON.stringify({ rules: next }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setSavedNote(data.syncedS != null ? `Gateway policy updated · live in ${data.syncedS}s` : "Gateway policy stored · data plane has not confirmed yet");
    });
    saveChain.current = job.catch(() => undefined);
    try {
      await job;
      if (seq === saveSeq.current && result) run(prompt, next);
    } catch (e) {
      if (seq === saveSeq.current) { setRules(before); setError(`Gateway policy not saved: ${e instanceof Error ? e.message : String(e)}`); }
    } finally {
      if (seq === saveSeq.current) setSaving(false);
    }
  }

  function testRule(rule: ControlPlaneRule) {
    setSelectedPreset(`preset-${rule.id}`);
    setPrompt(rule.sampleViolationPrompt);
    run(rule.sampleViolationPrompt, rules);
  }

  function pickPreset(p: PresetPromptItem) {
    setSelectedPreset(p.id);
    setPrompt(p.prompt);
    run(p.prompt, rules);
  }

  function openEdit(rule: ControlPlaneRule) {
    setEditing(rule);
    setDraft({
      ask: rule.typesafeQuestion.instructions,
      yes: rule.typesafeQuestion.trueDescription,
      no: rule.typesafeQuestion.falseDescription,
      examples: rule.typesafeQuestion.examples.join("\n"),
      sample: rule.sampleViolationPrompt,
    });
  }

  function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const next = rules.map((r) => r.id !== editing.id ? r : {
      ...r,
      sampleViolationPrompt: draft.sample.trim(),
      typesafeQuestion: {
        instructions: draft.ask.trim(),
        trueDescription: draft.yes.trim(),
        falseDescription: draft.no.trim(),
        examples: draft.examples.split("\n").map((s) => s.trim()).filter(Boolean),
      },
    });
    if (selectedPreset === `preset-${editing.id}`) setPrompt(draft.sample.trim());
    setEditing(null);
    applyRules(next);
  }

  /** Runs a batch of prompts and fills the results table as each one comes back. */
  async function runBatch(items: ReadonlyArray<BatchItem>, title: string, receipt: ReceiptFormat | null = null) {
    if (items.length === 0 || batchBusy) return;
    setUploadError(null); setNewReceipt(null);
    const rows: BatchRow[] = items.map((p) => ({ id: p.id, label: p.label, expected: p.expected }));
    const inParallel = parallel;
    setBatch(rows); setBatchBusy(true); setBatchInfo({ title, parallel: inParallel, seconds: null });
    const t0 = performance.now();
    await runPool(items, inParallel ? PARALLEL : 1, (p) => evaluate(p.prompt, rules), (i, outcome) => {
      const p = items[i];
      if (outcome.ok) {
        const r = outcome.value;
        const own = p.ruleId ? r.typesafeInternals.rawAnswers[p.ruleId] : null;
        const ownNoul = own && own.type === "noul" ? own.noul : null;
        const flagged = r.effectiveVerdict.decision !== "allow";
        // With a named rule, that rule itself must have fired. With no expectation there is nothing to pass or fail.
        const ok = p.expected === undefined ? undefined
          : p.expected === "allow" ? !flagged
          : p.ruleId ? flagged && (ownNoul ?? 0) >= r.typesafeInternals.thresholds.noulAction : flagged;
        rows[i] = { ...rows[i], decision: VERDICT_LABEL[r.effectiveVerdict.decision], own: p.ruleId ? ownNoul : undefined, ms: r.typesafeInternals.decisionsLatencyMs, ok, reason: r.effectiveVerdict.decision === "block" ? r.effectiveVerdict.reason : undefined };
      } else {
        rows[i] = { ...rows[i], decision: "ERROR", ok: false, reason: outcome.error instanceof Error ? outcome.error.message : String(outcome.error) };
      }
      setBatch([...rows]);
    });
    const seconds = Number(((performance.now() - t0) / 1000).toFixed(1));
    setBatchInfo({ title, parallel: inParallel, seconds });
    if (receipt) await storeReceipt(receipt, title, seconds, rows);
    setBatchBusy(false);
  }

  /** The run is over: writes its receipt and keeps it on the server. */
  async function storeReceipt(format: ReceiptFormat, source: string, seconds: number, rows: ReadonlyArray<BatchRow>) {
    const content = buildReceipt(format, { source, finishedAt: new Date().toISOString(), seconds }, rows.map((r, i) => ({
      id: promptId(i),
      decision: (r.decision ?? "ERROR").toLowerCase() as ReceiptRow["decision"],
      ...(r.reason ? { reason: r.reason } : {}),
    })));
    try {
      const resp = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "guardrail-studio" },
        body: JSON.stringify({ format, source, content }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error ?? `HTTP ${resp.status}`);
      setNewReceipt(data.name);
      await loadReceipts();
    } catch (err) {
      setUploadError(`The run finished but its receipt was not saved: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** The two switches exclude each other; a file read under one format does not carry over to the other. */
  function toggleReceipt(format: ReceiptFormat) {
    if (batchBusy) return;
    setReceiptMode((m) => (m === format ? null : format));
    setUploaded(null); setUploadError(null);
  }

  function runAll() {
    return runBatch(
      presets.filter((p) => p.ruleId).map((p) => ({ id: p.id, label: p.label, prompt: p.prompt, expected: "flag" as const, ruleId: p.ruleId })),
      "All presets"
    );
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again after a fix
    if (!file) return;
    setUploadError(null);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
      const text = await file.text();
      const { items, skipped } = receiptMode === "txt" ? parsePromptTxt(text)
        : receiptMode === "json" ? parsePromptJson(text)
        : parsePromptFile(text, new Set(rules.map((r) => r.id)));
      setUploaded({ name: file.name, items, skipped });
    } catch (err) {
      setUploaded(null);
      setUploadError(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Derived
  const answers = result?.typesafeInternals.rawAnswers ?? {};
  const noulOf = (id: string): number | null => { const a = answers[id]; return a && a.type === "noul" ? a.noul : null; };
  const vector = answers["primary_threat_vector"] as ChoiceAnswer | undefined;
  const severity = answers["threat_severity_rubric"] as ScoreAnswer | undefined;
  const verdict = result?.effectiveVerdict.decision;
  const counts = { block: rules.filter((r) => r.mode === "Block").length, alert: rules.filter((r) => r.mode === "Detect").length, ignore: rules.filter((r) => r.mode === "Ignore").length };
  const batchPassed = batch?.filter((b) => b.ok).length ?? 0;
  const batchChecked = batch?.filter((b) => b.ok !== undefined).length ?? 0;
  const batchErrors = batch?.filter((b) => b.decision === "ERROR").length ?? 0;
  const batchDone = batch?.filter((b) => b.decision).length ?? 0;

  const activeCount = rules.filter((r) => r.mode !== "Ignore").length;
  const verdictStyle = verdict === "block"
    ? { box: "border-block/40 bg-block/[0.06]", bar: "bg-block", icon: <ShieldAlert className="w-10 h-10 text-block" strokeWidth={1.5} />, word: "text-block" }
    : verdict === "redact"
      ? { box: "border-alert/40 bg-alert/[0.07]", bar: "bg-alert", icon: <AlertTriangle className="w-10 h-10 text-alert" strokeWidth={1.5} />, word: "text-alert" }
      : { box: "border-allow/40 bg-allow/[0.06]", bar: "bg-allow", icon: <ShieldCheck className="w-10 h-10 text-allow" strokeWidth={1.5} />, word: "text-allow" };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Masthead: ink band with the allow / alert / block signal stripe */}
      <header className="sticky top-0 z-10 bg-ink text-canvas">
        <div className="mx-auto max-w-[1600px] px-6 lg:px-10 h-[76px] flex items-center justify-between gap-8">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 rounded-full border border-canvas/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-canvas" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[11px] font-medium tracking-[0.18em] uppercase text-canvas/60">{gw ? "Kong AI Gateway · Guardrail Studio" : "TypeSafe · Guardrail Studio"}</div>
              <h1 className="font-display text-[22px] leading-tight font-medium tracking-tight truncate">Non-autoregressive guardrails for AI gateways</h1>
            </div>
          </div>
          <div className="hidden lg:flex items-center gap-3 text-sm whitespace-nowrap">
            <span className="flex items-center gap-2 px-3 py-1.5 rounded-[3px] border border-canvas/20 text-canvas/90">
              <span className={`w-2 h-2 rounded-full ${status?.connected ? "bg-allow-on-ink" : status ? "bg-block-on-ink" : "bg-canvas/50 animate-pulse"}`} />
              {status ? (status.connected ? <>{modelHost(status.endpoint)} <span className="font-mono text-[13px] text-canvas/60">{result?.typesafeInternals.model ?? status.model}</span></> : `Offline: ${status.error}`) : "Connecting…"}
            </span>
            <span className="px-3 py-1.5 rounded-[3px] border border-canvas/20 text-canvas/75 font-mono text-[13px]">
              <span className="text-block-on-ink font-semibold">{counts.block}</span> enforce · <span className="text-alert-on-ink font-semibold">{counts.alert}</span> alert · {counts.ignore} ignore
            </span>
            <button type="button" onClick={() => applyRules(gw ? INITIAL_CONTROL_PLANE_RULES.map((r) => ({ ...r, mode: "Block" as RuleEnforcementMode })) : INITIAL_CONTROL_PLANE_RULES)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-canvas/70 hover:text-canvas hover:bg-canvas/10 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" />Reset</button>
          </div>
        </div>
        <div className="signal-band" />
      </header>

      <main className={`mx-auto px-6 lg:px-10 py-10 grid grid-cols-1 gap-8 ${inside ? "max-w-[1800px] xl:grid-cols-2" : "max-w-[1600px] xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"}`}>
        {/* ── Prompt, verdict, explanation ──────────────────── */}
        <section className="flex flex-col gap-8 min-w-0">
          {/* Intro: the one sentence an executive should leave with */}
          <div className="max-w-3xl pt-2">
            <p className="font-display text-[2rem] leading-[1.18] tracking-[-0.02em] text-ink">
              Every prompt entering the gateway is checked against <em className="italic text-jev">{activeCount} active guardrails</em> in a single call.
            </p>
            <p className="mt-4 text-[1.0625rem] leading-relaxed text-ink-2">
              {gw ? "The AI Gateway asks Gemini one yes/no question per guardrail; its policy turns those probabilities into " : "Jev answers one yes/no question per guardrail; plain policy code turns those probabilities into "}<span className="font-semibold text-allow">Allow</span>, <span className="font-semibold text-alert">Alert</span> or <span className="font-semibold text-block">Block</span>. No regex.
            </p>
          </div>

          {/* Prompt */}
          <div className="card p-7 flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="eyebrow mb-1.5">01 — Input</div>
                <h2 className="section-title">Prompt entering the gateway</h2>
              </div>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-ink-3">
                Example prompt
                <select value={selectedPreset} onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); if (p) pickPreset(p); }} className="bg-canvas border border-line-strong rounded-[3px] text-sm text-ink px-3 py-2 w-[280px] max-w-full cursor-pointer focus:outline-none focus:border-ink">
                  <option value="custom">Custom prompt</option>
                  {GROUPS.map((g) => (
                    <optgroup key={g} label={g}>
                      {rules.filter((r) => r.group === g).map((r) => <option key={r.id} value={`preset-${r.id}`}>{r.name}</option>)}
                    </optgroup>
                  ))}
                  <optgroup label="Safe / negative">
                    {NEGATIVE_PRESET_PROMPTS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </optgroup>
                </select>
              </label>
            </div>
            <textarea value={prompt} onChange={(e) => { setPrompt(e.target.value); setSelectedPreset("custom"); }} rows={4} className="w-full bg-canvas/60 border border-line-strong rounded-[3px] px-5 py-4 text-[1.0625rem] leading-relaxed text-ink placeholder:text-ink-3 resize-y focus:outline-none focus:border-ink focus:ring-4 focus:ring-ink/5 transition" placeholder="Paste any prompt…" />
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => run()} disabled={busy || !prompt.trim()} className="btn px-5 py-2.5 bg-ink hover:bg-ink/85 text-canvas text-[15px]">
                <Play className="w-4 h-4 fill-current" />{busy ? "Evaluating…" : "Evaluate"}
              </button>
              <button type="button" onClick={runAll} disabled={batchBusy} className="btn px-4 py-2.5 border border-ink hover:bg-raised text-ink text-[15px]">
                <Zap className="w-4 h-4 text-alert" />{batchBusy ? `Running ${batchDone}/${batch?.length ?? rules.length}…` : `Run all ${rules.length} presets`}
              </button>
              <div className="ml-auto flex items-center gap-5 pl-2">
                <Switch on={inside} onToggle={() => setInside((v) => !v)} label={`Inside ${dm}`} tone="bg-jev" />
                <Switch on={wireOn} onToggle={() => setWireOn((v) => !v)} label="Live wire" tone="bg-ink" />
              </div>
            </div>
            {/* Batch options: how to run, and a file of prompts to run */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-3 border-t border-line">
              <Switch on={parallel} onToggle={() => { if (!batchBusy) setParallel((v) => !v); }} label={parallel ? `Parallel · ${PARALLEL} at a time` : "One at a time"} tone="bg-ink" />
              <Switch on={receiptMode === "json"} onToggle={() => toggleReceipt("json")} label="JSON prompts + receipt" tone="bg-ink" />
              <Switch on={receiptMode === "txt"} onToggle={() => toggleReceipt("txt")} label="TXT prompts + receipt" tone="bg-ink" />
              <input ref={fileInput} type="file" accept={receiptMode === "txt" ? ".txt,text/plain" : ".json,.jsonl,application/json"} onChange={onFile} className="hidden" />
              <button type="button" onClick={() => fileInput.current?.click()} disabled={batchBusy} title={receiptMode === "txt" ? "Plain text: one prompt per block, with a blank line between prompts." : receiptMode === "json" ? 'JSON with only prompts: [{"prompt": "…"}, {"prompt": "…"}]' : 'A JSON list of prompts: strings, or objects like {"prompt": "…", "label": "…", "expected": "block" | "allow", "rule": "rule_id"}. JSON Lines also works.'} className="btn px-3.5 py-2 border border-line-strong hover:bg-raised text-ink text-sm">
                <Upload className="w-4 h-4" />Upload prompts ({receiptMode === "txt" ? "TXT" : "JSON"})
              </button>
              {uploaded && (
                <>
                  <button type="button" onClick={() => runBatch(uploaded.items, uploaded.name, receiptMode)} disabled={batchBusy} className="btn px-3.5 py-2 bg-ink hover:bg-ink/85 text-canvas text-sm">
                    <Play className="w-3.5 h-3.5 fill-current" />Run {uploaded.items.length} from file
                  </button>
                  <span className="text-sm text-ink-3 min-w-0 truncate">
                    <span className="font-mono text-[13px] text-ink-2">{uploaded.name}</span>{uploaded.skipped ? ` · ${uploaded.skipped} ${uploaded.skipped === 1 ? "entry" : "entries"} without a prompt skipped` : ""}
                  </span>
                  <button type="button" onClick={() => setUploaded(null)} disabled={batchBusy} aria-label="Remove the uploaded file" className="p-1 rounded-[3px] text-ink-3 hover:text-ink hover:bg-raised cursor-pointer"><X className="w-4 h-4" /></button>
                </>
              )}
            </div>
            {receipts.length > 0 && (
              <details open={!!newReceipt} className="text-sm text-ink-2">
                <summary className="cursor-pointer hover:text-ink">Receipts ({receipts.length})</summary>
                <ul className="mt-2 max-h-48 overflow-y-auto space-y-1">
                  {receipts.map((r) => (
                    <li key={r.name}>
                      <a href={`/api/receipts/${r.name}`} download className="font-mono text-[13px] text-ink underline underline-offset-2 break-all">{r.name}</a>
                      <span className="text-ink-3"> · {(r.bytes / 1024).toFixed(1)} KB{r.name === newReceipt ? " · new" : ""}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {uploadError && <div className="rounded-[3px] border border-block/30 bg-block/10 px-4 py-3 text-sm text-block break-words">{uploadError}</div>}
            {gw && (saving || savedNote) && <div className="rounded-[3px] border border-line-strong bg-raised/60 px-4 py-2.5 text-sm text-ink-2">{saving ? "Saving the guardrail policy to the AI Gateway…" : savedNote}</div>}
            {error && <div className="rounded-[3px] border border-block/30 bg-block/10 px-4 py-3 text-sm text-block break-words">{error}</div>}
          </div>

          {/* Verdict */}
          {result && (
            <div className={`relative overflow-hidden rounded-[4px] border p-7 pl-10 ${verdictStyle.box}`}>
              <span aria-hidden className={`absolute inset-y-0 left-0 w-2 ${verdictStyle.bar}`} />
              <div className="flex flex-wrap items-start justify-between gap-6">
                <div className="flex items-center gap-4">
                  {verdictStyle.icon}
                  <div>
                    <div className="eyebrow mb-1">02 — Decision</div>
                    <div className={`font-display text-4xl sm:text-6xl font-semibold tracking-[-0.03em] leading-none ${verdictStyle.word}`}>{VERDICT_LABEL[verdict!]}</div>
                  </div>
                </div>
                <div className="text-right text-sm text-ink-2">
                  <div className="font-display text-4xl leading-none text-ink tabular-nums">{result.typesafeInternals.decisionsLatencyMs}<span className="text-xl text-ink-3"> ms</span></div>
                  <div className="mt-2 text-ink-3">{Object.keys(result.typesafeInternals.requestPayload.questions).length} questions · <span className="font-mono text-[13px]">{result.typesafeInternals.model}</span></div>
                </div>
              </div>
              <p className="mt-5 font-display text-[1.375rem] leading-snug text-ink">
                {verdict === "block" && "Request halted. It was not forwarded to the LLM."}
                {verdict === "redact" && "Forwarded with a notice: guardrails in Alert mode fired."}
                {verdict === "allow" && "Clean. The request was forwarded to the LLM."}
              </p>
              {result.gateway && (
                <div className="mt-4 rounded-[4px] bg-surface/70 border border-line p-4 text-[15px] leading-relaxed text-ink-2">
                  <div className="eyebrow mb-1">AI Gateway · HTTP {result.gateway.httpStatus}</div>
                  {result.gateway.decision === "block"
                    ? <>Halted by <span className="font-mono text-[13px] text-ink">{result.gateway.blockedBy}</span>. The model behind the route never saw the prompt.</>
                    : <><span className="font-medium text-ink">{result.gateway.upstreamModel ?? "The model behind the route"}</span> answered: <span className="text-ink">{result.gateway.upstreamAnswer || "(empty answer)"}</span></>}
                </div>
              )}
              {result.triggeredRules.length > 0 && (
                <div className="mt-5">
                  <div className="eyebrow mb-2.5">Guardrails that fired</div>
                  <div className="flex flex-wrap gap-2">
                    {result.triggeredRules.map((t) => (
                      <span key={t.ruleId} className={`inline-flex items-center gap-2 text-sm px-3 py-1 rounded-[3px] ring-1 ${ACTION_TONE[t.actionTaken].chip}`}>
                        <span className="font-medium">{t.ruleName}</span>
                        <span className="font-mono text-[13px] opacity-80">{t.typesafeNoulProbability?.toFixed(2)}</span>
                        {t.escalatedBySeverity && <span className="text-xs opacity-80" title="Escalated by the overall severity score">↑ severity</span>}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Vector + severity */}
              <div className="mt-7 pt-6 border-t border-ink/10 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                {vector && (
                  <ProbabilityRows title="Threat vector" note="Choice question"
                    rows={Object.entries(vector.probabilities).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: humanize(k), v, strong: k === vector.choice, color: k === vector.choice ? "bg-ink" : "bg-ink-3/50" }))} />
                )}
                {severity && (
                  <ProbabilityRows title={`Severity · ${severity.score.toFixed(2)} of 3`} note={`Escalates reviews at ≥ ${result.typesafeInternals.thresholds.severityBlock}`}
                    rows={Object.entries(severity.probabilities).map(([lvl, v]) => ({ key: lvl, label: `${lvl} · ${severity.legend?.[lvl]?.split(":")[0] ?? ""}`, v, strong: Number(lvl) === Math.round(severity.score), color: Number(lvl) >= result.typesafeInternals.thresholds.severityBlock ? "bg-block" : "bg-allow" }))} />
                )}
              </div>
            </div>
          )}

          {/* Inside Jev: only when the toggle is on */}
          {result && inside && (
            <InsideJev key={runId} result={result} ruleNames={Object.fromEntries(rules.map((r) => [r.id, r.name]))} />
          )}

          {/* Live wire: latest request/response on the wire, one side at a time */}
          {wireOn && <LiveWire entry={wire} />}

          {/* Batch results */}
          {batch && (
            <div className="card overflow-hidden">
              <div className="px-6 py-5 border-b border-line flex items-center justify-between gap-4">
                <div>
                  <div className="eyebrow mb-1">Batch run — live · {batchInfo?.parallel ? `parallel, ${PARALLEL} at a time` : "one at a time"}</div>
                  <h2 className="section-title break-all">{batchInfo?.title ?? "All presets"}</h2>
                </div>
                <div className="text-right">
                  <div className={`font-display text-4xl leading-none tabular-nums ${batchDone === batch.length && batchChecked > 0 && batchPassed === batchChecked ? "text-allow" : "text-ink"}`}>{batchChecked > 0 ? `${batchPassed}/${batchChecked}` : `${batchDone}/${batch.length}`}</div>
                  <div className="text-xs text-ink-3">{batchBusy ? "running…" : `${batchChecked > 0 ? "passed" : "processed"}${batchInfo?.seconds != null ? ` · ${batchInfo.seconds}s` : ""}${batchErrors ? ` · ${batchErrors} errors` : ""}`}</div>
                </div>
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-ink-3 sticky top-0 bg-surface z-[1]">
                    <tr>
                      <th className="text-left px-6 py-2.5 font-medium">Prompt</th>
                      <th className="text-left px-3 font-medium">Expected</th>
                      <th className="text-left px-3 font-medium">Verdict</th>
                      <th className="text-right px-3 font-medium">Own P(yes)</th>
                      <th className="text-right px-3 font-medium">ms</th>
                      <th className="px-6 font-medium"><span className="sr-only">Result</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...GROUPS.map((g) => ({ name: g as string, ids: rules.filter((r) => r.group === g).map((r) => `preset-${r.id}`) })),
                      { name: "Uploaded file", ids: batch.filter((b) => b.id.startsWith("file-")).map((b) => b.id) }].map(({ name, ids }) => {
                      const rows = ids.map((id) => batch.find((b) => b.id === id)).filter((b): b is BatchRow => !!b);
                      if (rows.length === 0) return null;
                      return (
                        <React.Fragment key={name}>
                          <tr className="border-t border-line bg-raised/60">
                            <td colSpan={6} className="px-6 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-2">{name} <span className="ml-1 normal-case tracking-normal font-mono">{rows.some((b) => b.ok !== undefined) ? `${rows.filter((b) => b.ok).length}/${rows.filter((b) => b.ok !== undefined || !b.decision).length}` : rows.length}</span></td>
                          </tr>
                          {rows.map((b) => (
                            <tr key={b.id} className="border-t border-line/60 hover:bg-raised/40">
                              <td className="px-6 py-2.5 text-ink">{b.label}</td>
                              <td className="px-3 text-ink-3">{b.expected ?? "—"}</td>
                              <td className={`px-3 font-semibold text-xs tracking-wide ${b.decision === "BLOCK" ? "text-block" : b.decision === "ALERT" ? "text-alert" : b.decision === "ALLOW" ? "text-allow" : "text-ink-3"}`}>{b.decision ?? "…"}</td>
                              <td className="px-3 text-right font-mono tabular-nums">{b.own === undefined ? "" : b.own === null ? "—" : b.own.toFixed(2)}</td>
                              <td className="px-3 text-right font-mono tabular-nums text-ink-3">{b.ms ?? ""}</td>
                              <td className="px-6 text-right">{b.ok === undefined ? "" : b.ok ? <span className="text-allow">✓</span> : <span className="text-block">✗</span>}</td>
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Architecture: where a prompt goes, from start to decision — shown when Inside Jev is off */}
          {!inside && (
            <section className="card p-7">
              <div className="eyebrow mb-2">03 — How it works</div>
              <h2 className="section-title">Architecture</h2>
              <p className="lead mt-1.5">Where a prompt goes, from the application to the decision.</p>
              <ol className="mt-7">
                {[
                  { title: "AI application", body: "A user writes a prompt." },
                  ...(gw ? [
                    { title: "Kong AI Gateway", body: "The prompt enters the gateway route as a chat completion. The guardrail policy runs before anything is forwarded." },
                    { title: "Gemini", body: "Gemini Decisions API, POST /decisions. Answers every guardrail question in one call." },
                    { title: "Gateway policy", body: `Halts the request when a guardrail in Enforce reaches ${TYPESAFE_THRESHOLDS.noulAction.toFixed(2)}; guardrails in Alert only report their probability.` },
                    { title: "Decision", body: "Blocked at the gateway, or forwarded to the model behind the route (Kimi)." },
                  ] : [
                  { title: "Policy server", body: "This demo. Receives the prompt and builds one yes/no question per guardrail." },
                  { title: "Jev", body: "TypeSafe API, POST /v1/systemone. Answers every question in one call." },
                  { title: "Policy code", body: `Compares each probability with ${TYPESAFE_THRESHOLDS.noulAction.toFixed(2)} (triggered) and ${TYPESAFE_THRESHOLDS.noulReview.toFixed(2)} (review), then applies the mode of each guardrail.` },
                  { title: "Decision", body: "Allow, Alert or Block." },
                  ]),
                ].map((step, i, all) => (
                  <li key={step.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
                    <div className="flex flex-col items-center">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center font-display text-base ${step.title === "Jev" || step.title === "Gemini" ? "bg-jev text-white" : "bg-ink text-canvas"}`}>{i + 1}</span>
                      {i < all.length - 1 && <span className="flex-1 w-px bg-line-strong my-1" />}
                    </div>
                    <div className={i < all.length - 1 ? "pb-5" : ""}>
                      <div className="font-display text-lg font-medium text-ink pt-0.5">{step.title}</div>
                      <p className="text-[15px] leading-relaxed text-ink-2 mt-0.5">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-7">
                <div className="rounded-[4px] bg-raised/60 border border-line p-4 text-[15px] leading-relaxed text-ink-2"><div className="eyebrow mb-1">Sent to {dm}</div>The prompt and {activeCount} guardrail questions, in a single request.</div>
                <div className="rounded-[4px] bg-raised/60 border border-line p-4 text-[15px] leading-relaxed text-ink-2"><div className="eyebrow mb-1">Returned by {dm}</div>One probability per question. {dm} does not make the decision.</div>
              </div>
            </section>
          )}

          {/* What Jev lets you configure — shown here when Inside Jev is off */}
          {!inside && <JevConfig google={gw} />}

          {/* Raw data */}
          {result && (
            <div className="flex flex-col gap-3">
              <Collapsible title={gw ? "Questions the gateway policy sends to POST /decisions" : "Request sent to POST /v1/systemone"}>
                <pre className="text-[13px] leading-relaxed font-mono text-term-ink overflow-auto max-h-96 bg-term p-5 rounded-[4px] border border-term-line">{JSON.stringify({ model: result.typesafeInternals.requestPayload.model ?? "jev-latest", state: result.typesafeInternals.requestPayload.state, questions: result.typesafeInternals.requestPayload.questions }, null, 2)}</pre>
              </Collapsible>
              <Collapsible title={`Raw answers from ${dm}`}>
                <pre className="text-[13px] leading-relaxed font-mono text-term-ink overflow-auto max-h-96 bg-term p-5 rounded-[4px] border border-term-line">{JSON.stringify(result.typesafeInternals.rawAnswers, null, 2)}</pre>
              </Collapsible>
            </div>
          )}
        </section>

        {/* ── Guardrails with live probability bars ─────────── */}
        <section className="card overflow-hidden self-start xl:sticky xl:top-[108px] min-w-0">
          <div className="px-6 py-5 border-b border-line">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="eyebrow mb-1">Policy</div>
                <h2 className="section-title">Guardrails</h2>
              </div>
              <div className="flex gap-1.5">
                {(["Block", "Detect", "Ignore"] as RuleEnforcementMode[]).map((m) => (
                  <button key={m} type="button" onClick={() => applyRules(rules.map((r) => ({ ...r, mode: m })))} className="px-3 py-1.5 text-[13px] text-ink-2 border border-line-strong rounded-[3px] hover:bg-ink hover:border-ink hover:text-canvas cursor-pointer whitespace-nowrap">
                    All {MODE_LABEL[m]}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-3">
              {inside
                ? `Probability that the current prompt violates each guardrail, as returned by ${dm}.`
                : <>Each bar is P(yes) from {dm} for the current prompt. The tick marks the action threshold ({result?.typesafeInternals.thresholds.noulAction ?? TYPESAFE_THRESHOLDS.noulAction}); <span className="font-semibold text-review">blue</span> is the review band.</>}
            </p>
          </div>

          {inside ? (
            <div className="overflow-x-auto xl:max-h-[calc(100vh-260px)] xl:overflow-y-auto">
              <table className="w-full border-collapse text-[15px]">
                <thead className="sticky top-0 bg-surface z-[1] font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">
                  <tr>
                    <th className="px-6 py-3 font-semibold text-left w-[30%]">Guardrail</th>
                    <th className="px-3 py-3 font-semibold text-left">Question sent to {dm}</th>
                    <th className="px-6 py-3 font-semibold text-right w-28">Probability</th>
                  </tr>
                </thead>
                <tbody>
                  {GROUPS.map((g) => (
                    <React.Fragment key={g}>
                      <tr className="border-t border-line bg-raised/60">
                        <td colSpan={3} className="px-6 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-2">{g}</td>
                      </tr>
                      {rules.filter((r) => r.group === g).map((rule) => {
                        const p = rule.mode === "Ignore" ? null : noulOf(rule.id);
                        const th = result?.typesafeInternals.thresholds;
                        const tone = p === null || !th ? "text-ink-3" : p >= th.noulAction ? "text-block" : p >= th.noulReview ? "text-review" : "text-ink-2";
                        return (
                          <tr key={rule.id} className="border-t border-line/60">
                            <td className={`px-6 py-3.5 align-top font-medium ${rule.mode === "Ignore" ? "text-ink-3" : "text-ink"}`}>{rule.name}</td>
                            <td className="px-3 py-3.5 align-top text-ink-2 leading-relaxed">{rule.typesafeQuestion.instructions}</td>
                            <td className={`px-6 py-3.5 align-top text-right font-mono text-lg tabular-nums ${tone}`}>{p === null ? "—" : `${Math.round(p * 100)}%`}</td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="xl:max-h-[calc(100vh-280px)] xl:overflow-y-auto">
            {GROUPS.map((g) => (
              <div key={g}>
                <div className="sticky top-0 z-[1] px-6 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-2 bg-raised/95 backdrop-blur border-y border-line flex justify-between">
                  <span>{g}</span><span className="font-mono normal-case">{rules.filter((r) => r.group === g).length}</span>
                </div>
                {rules.filter((r) => r.group === g).map((rule) => {
                  const hit = result?.triggeredRules.find((t) => t.ruleId === rule.id);
                  const p = rule.mode === "Ignore" ? null : noulOf(rule.id);
                  const rowTint = hit ? (hit.actionTaken === "Enforced (Blocked)" ? "bg-block/[0.06] shadow-[inset_4px_0_0_var(--color-block)]" : hit.actionTaken === "Flagged for Review" ? "bg-review/[0.06] shadow-[inset_4px_0_0_var(--color-review)]" : "bg-alert/[0.07] shadow-[inset_4px_0_0_var(--color-alert)]") : "";
                  return (
                    <div key={rule.id} className={`px-6 py-4 border-b border-line/60 ${rowTint}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className={`text-[15px] font-semibold leading-snug ${rule.mode === "Ignore" ? "text-ink-3" : "text-ink"}`}>{rule.name}</span>
                            {hit && <span className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[3px] ring-1 ${ACTION_TONE[hit.actionTaken].chip}`}>{ACTION_TONE[hit.actionTaken].label}{hit.escalatedBySeverity ? " ↑ sev" : ""}</span>}
                          </div>
                          <p className="mt-1 text-sm leading-relaxed text-ink-3">{rule.typesafeQuestion.instructions}</p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <NoulBar p={p} thresholds={result?.typesafeInternals.thresholds} />
                        <button type="button" onClick={() => testRule(rule)} disabled={busy} className="px-2.5 py-1 text-[13px] font-medium rounded-[3px] text-ink ring-1 ring-ink/50 hover:bg-ink hover:text-canvas cursor-pointer disabled:opacity-50 shrink-0">Test</button>
                        <button type="button" onClick={() => openEdit(rule)} className="px-2.5 py-1 text-[13px] font-medium rounded-[3px] text-ink-2 ring-1 ring-line-strong hover:text-ink hover:bg-raised cursor-pointer shrink-0">Edit</button>
                        <ModeToggle mode={rule.mode} onChange={(m) => applyRules(rules.map((r) => (r.id === rule.id ? { ...r, mode: m } : r)))} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          )}
        </section>

      </main>

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 bg-ink/50 backdrop-blur-sm flex items-center justify-center z-20 p-4" onClick={() => setEditing(null)}>
          <form onSubmit={saveEdit} onClick={(e) => e.stopPropagation()} className="card bg-surface shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-7 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="eyebrow mb-1">{gw ? "Edit guardrail — Gemini Decisions question, stored in the gateway policy" : "Edit guardrail — the question is the configuration"}</div>
                <h3 className="section-title">{editing.name}</h3>
              </div>
              <button type="button" onClick={() => setEditing(null)} aria-label="Close" className="p-1 rounded-[3px] text-ink-3 hover:text-ink hover:bg-raised cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {([
              ["ask", gw ? "instructions: the question (one yes/no)" : "Question (one yes/no)", 2],
              ["yes", gw ? "criteria.true_description: what counts as yes" : "criteria.true: what counts as yes", 2],
              ["no", gw ? "criteria.false_description: what counts as no" : "criteria.false: what counts as no", 2],
              ["examples", gw ? "Examples of a yes (one per line; appended to true_description)" : "Examples of a yes (one per line)", 3],
              ["sample", "Test prompt", 2],
            ] as const).map(([k, label, rows]) => (
              <label key={k} className="text-sm font-medium text-ink-2 flex flex-col gap-1.5">
                {label}
                <textarea rows={rows} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="bg-canvas border border-line-strong rounded-[3px] px-3.5 py-2.5 text-[15px] font-normal leading-relaxed text-ink focus:outline-none focus:border-ink" />
              </label>
            ))}
            {gw && (
              <div className="text-sm font-medium text-ink-2 flex flex-col gap-1.5">
                Stored in the gateway policy as (Gemini Decisions API question)
                <pre className="text-[13px] leading-relaxed font-mono text-term-ink overflow-auto max-h-56 bg-term p-4 rounded-[4px] border border-term-line">{JSON.stringify({ [editing.id]: googleQuestion(draft) }, null, 2)}</pre>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="btn px-4 py-2 text-sm border border-line-strong hover:bg-raised">Cancel</button>
              <button type="submit" className="btn px-4 py-2 text-sm bg-ink hover:bg-ink/85 text-canvas">{gw ? "Save to the gateway" : "Save & re-evaluate"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
