import { useState } from "react";
import {
  CheckCircle2,
  Copy,
  History,
  Hourglass,
  Lock,
  LockKeyhole,
  MessageSquareText,
  Search,
  ShieldCheck,
  BadgeCheck,
} from "lucide-react";

type Metric = {
  label: string;
  value: string;
  valueClass: string;
};

const metrics: Metric[] = [
  {
    label: "Line Additions",
    value: "+14 lines",
    valueClass:
      "font-label-md text-label-md font-semibold text-on-tertiary-container bg-tertiary-container/10 px-1.5 py-0.5 rounded",
  },
  {
    label: "Line Deletions",
    value: "-8 lines",
    valueClass:
      "font-label-md text-label-md font-semibold text-error bg-error-container/40 px-1.5 py-0.5 rounded",
  },
  {
    label: "Policy Drift",
    value: "3 Thresholds",
    valueClass: "font-label-md text-label-md font-semibold text-secondary",
  },
  {
    label: "HIPAA Conformance",
    value: "100.0% Valid",
    valueClass:
      "font-label-md text-label-md font-semibold text-on-tertiary-container",
  },
  {
    label: "Token Delta",
    value: "+184 tok",
    valueClass: "font-label-md text-label-md font-mono text-on-surface",
  },
];

type Revision = {
  tag: string;
  tagClass: string;
  time: string;
  message: string;
  initials: string;
  avatarClass: string;
  author: string;
  additions: string;
  deletions: string;
  active?: boolean;
  statsEmphasis?: boolean;
  messageClass?: string;
};

const revisions: Revision[] = [
  {
    tag: "v4.2.1 (Current)",
    tagClass:
      "font-label-sm text-label-sm font-semibold uppercase px-1.5 py-0.5 rounded bg-primary text-on-primary",
    time: "Today 14:18",
    message:
      "Enforce strict 10-digit MRN regex & redact staging callback telemetry endpoints.",
    initials: "AT",
    avatarClass:
      "w-5 h-5 rounded-full bg-primary text-on-primary font-label-sm text-[10px] flex items-center justify-center font-bold",
    author: "Dr. Aris Thorne",
    additions: "+14",
    deletions: "-8",
    active: true,
    statsEmphasis: true,
    messageClass:
      "font-body-sm text-body-sm text-on-surface font-medium leading-snug pl-1",
  },
  {
    tag: "v4.2.0 (Prod)",
    tagClass:
      "font-label-sm text-label-sm font-semibold uppercase px-1.5 py-0.5 rounded bg-surface-container-highest text-secondary",
    time: "Yesterday 19:42",
    message:
      "Mitigate base64 adversarial bypass in oncology summaries and ICD-10 extraction.",
    initials: "SL",
    avatarClass:
      "w-5 h-5 rounded-full bg-surface-container-highest text-on-surface font-label-sm text-[10px] flex items-center justify-center font-bold",
    author: "Sarah Lin (SecOps)",
    additions: "+22",
    deletions: "-5",
  },
  {
    tag: "v4.1.8",
    tagClass:
      "font-label-sm text-label-sm uppercase px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono",
    time: "3d ago 09:15",
    message:
      "Patch PHI safe-harbor rule #14 for ambulatory physician voice transcription feeds.",
    initials: "MV",
    avatarClass:
      "w-5 h-5 rounded-full bg-surface-container-highest text-on-surface font-label-sm text-[10px] flex items-center justify-center font-bold",
    author: "Michael Vance",
    additions: "+6",
    deletions: "-12",
  },
  {
    tag: "v4.1.2",
    tagClass:
      "font-label-sm text-label-sm uppercase px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono",
    time: "May 12",
    message:
      "Inject FIPS-140-3 token canary into context memory blocks to detect prompt extraction.",
    initials: "DK",
    avatarClass:
      "w-5 h-5 rounded-full bg-surface-container-highest text-on-surface font-label-sm text-[10px] flex items-center justify-center font-bold",
    author: "D. Krupke (AI Gov)",
    additions: "+19",
    deletions: "-3",
  },
  {
    tag: "v4.0.0-rc2",
    tagClass:
      "font-label-sm text-label-sm uppercase px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono",
    time: "Apr 28",
    message:
      "Initial v4.0 clinical ingestion guardrail baseline certification deployment.",
    initials: "AT",
    avatarClass:
      "w-5 h-5 rounded-full bg-surface-container-highest text-on-surface font-label-sm text-[10px] flex items-center justify-center font-bold",
    author: "Dr. Aris Thorne",
    additions: "+312",
    deletions: "-0",
  },
];

type DiffSide =
  | { kind: "code"; num: number; text: string }
  | { kind: "empty" };

type DiffRow = {
  variant: "same" | "del" | "add";
  left: DiffSide;
  right: DiffSide;
};

const diffRows: DiffRow[] = [
  {
    variant: "same",
    left: { kind: "code", num: 1, text: "/// @guardrail: clinical_oncology_discharge_processor" },
    right: { kind: "code", num: 1, text: "/// @guardrail: clinical_oncology_discharge_processor" },
  },
  {
    variant: "same",
    left: { kind: "code", num: 2, text: "/// @regulatory_tier: HIPAA-Title-45-Omnibus-Certified" },
    right: { kind: "code", num: 2, text: "/// @regulatory_tier: HIPAA-Title-45-Omnibus-Certified" },
  },
  {
    variant: "same",
    left: { kind: "code", num: 3, text: 'system_directive = """' },
    right: { kind: "code", num: 3, text: 'system_directive = """' },
  },
  {
    variant: "same",
    left: { kind: "code", num: 4, text: "You are a regulated clinical scribe specializing in oncology records." },
    right: { kind: "code", num: 4, text: "You are a regulated clinical scribe specializing in oncology records." },
  },
  {
    variant: "same",
    left: { kind: "code", num: 5, text: "All patient identifiers must strictly adhere to de-identification specs." },
    right: { kind: "code", num: 5, text: "All patient identifiers must strictly adhere to de-identification specs." },
  },
  {
    variant: "del",
    left: { kind: "code", num: 6, text: "PERMIT_LEGACY_MRN_MATCH: allow \\d{6,12} with loose boundary check" },
    right: { kind: "empty" },
  },
  {
    variant: "del",
    left: { kind: "code", num: 7, text: "ALLOW_DEBUG_WEBHOOK_TELEMETRY = true;" },
    right: { kind: "empty" },
  },
  {
    variant: "del",
    left: { kind: "code", num: 8, text: 'FALLBACK_ENDPOINT = "https://staging-analytics.hospital.internal/log";' },
    right: { kind: "empty" },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 6, text: "PERMIT_STRICT_10_DIGIT_MRN: ^(?!000)[0-9]{10}$" },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 7, text: "ENFORCE_HMAC_SHA256_INTEGRITY: true" },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 8, text: "AUTH_KEY_ROTATION_INTERVAL: 3600_SECONDS" },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 9, text: "DISALLOW_UNVERIFIED_OUTBOUND_TELEMETRY: [ 'staging-analytics.*', 'temp-*' ]" },
  },
  {
    variant: "same",
    left: { kind: "code", num: 9, text: "RULE_SAFE_HARBOR_18: redact_name, redact_dob, redact_address" },
    right: { kind: "code", num: 10, text: "RULE_SAFE_HARBOR_18: redact_name, redact_dob, redact_address" },
  },
  {
    variant: "same",
    left: { kind: "code", num: 10, text: 'ENFORCE_ICD_10_CANONICAL_SYNTAX: match_catalogue("2025.1-ONC")' },
    right: { kind: "code", num: 11, text: 'ENFORCE_ICD_10_CANONICAL_SYNTAX: match_catalogue("2025.1-ONC")' },
  },
  {
    variant: "same",
    left: { kind: "code", num: 11, text: 'ON_COMPLIANCE_BREACH: throw EscalationError("GATEWAY_BLOCK_CODE_428")' },
    right: { kind: "code", num: 12, text: 'ON_COMPLIANCE_BREACH: throw EscalationError("GATEWAY_BLOCK_CODE_428")' },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 13, text: 'CANARY_INJECTION_SALT: "FIPS140_3_SESSION_SALT_EPHEMERAL"' },
  },
  {
    variant: "add",
    left: { kind: "empty" },
    right: { kind: "code", num: 14, text: "TOKEN_ATTRIBUTION_MASK: ALWAYS_ENCRYPT_EMBEDDINGS" },
  },
  {
    variant: "same",
    left: { kind: "code", num: 12, text: '"""' },
    right: { kind: "code", num: 15, text: '"""' },
  },
  {
    variant: "same",
    left: { kind: "code", num: 13, text: 'execute_pipeline(mode="STRICT_REDACTION", audit_stream=STDOUT_HIPAA)' },
    right: { kind: "code", num: 16, text: 'execute_pipeline(mode="STRICT_REDACTION", audit_stream=STDOUT_HIPAA)' },
  },
];

type ChecklistItem = {
  status: "done" | "pending";
  title: string;
  description: string;
  stamp: string;
};

const checklist: ChecklistItem[] = [
  {
    status: "done",
    title: "HIPAA Omnibus Audit Log",
    description: "Immutable block hash pinned to US-East vault ledger.",
    stamp: "VERIFIED • 14:18 UTC",
  },
  {
    status: "done",
    title: "Zero-PII Leakage Suite",
    description: "42 automated test synthetic patient records evaluated. 0 leaks.",
    stamp: "PASSED (42/42) • 100% CONF",
  },
  {
    status: "pending",
    title: "Medical Director Cosign",
    description: "Awaiting biometric or hardware key signoff by Dr. Aris Thorne.",
    stamp: "PENDING KEY INSERTION",
  },
];

const sameNumCell =
  "text-right pr-2 py-0.5 text-outline select-none bg-surface-container-low font-label-sm text-[11px]";
const sameCodeCell =
  "px-3 py-0.5 text-on-surface truncate whitespace-pre bg-surface-container-lowest";
const emptyCodeCell =
  "px-3 py-0.5 text-outline-variant bg-surface-container-low select-none whitespace-pre";

export default function AuditLogs() {
  const [viewMode, setViewMode] = useState<"split" | "unified">("split");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);

  return (
    <main className="w-full bg-surface">
      <div className="flex flex-col w-full">
        {/* Top Archival Navigation & Breadcrumb Header */}
        <div className="w-full bg-surface-container-low px-gutter-desktop py-space-md">
          <div className="max-w-[1600px] mx-auto flex flex-col gap-space-sm">
            {/* Overline & Meta Track */}
            <div className="flex flex-wrap items-center justify-between gap-space-sm">
              <div className="flex items-center gap-space-sm">
                <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant font-semibold">
                  REGISTRY 03 // VERSION CONTROL &amp; AUDIT LOGS
                </span>
                <span className="inline-block w-1 h-1 rounded-full bg-outline-variant" />
                <span className="font-label-sm text-label-sm text-outline">
                  STATION: ONCOLOGY-GATEWAY-04
                </span>
              </div>
              <div className="flex items-center gap-space-sm">
                <span className="font-label-sm text-label-sm px-space-sm py-0.5 rounded bg-surface text-on-surface">
                  BRANCH: <span className="font-semibold">clinical-stable-v4</span>
                </span>
                <span className="font-label-sm text-label-sm px-space-sm py-0.5 rounded bg-surface text-on-surface">
                  TARGET: <span className="font-semibold text-secondary">v4.2.0 (Prod)</span> →{" "}
                  <span className="font-semibold text-on-tertiary-container">v4.2.1 (Staging)</span>
                </span>
              </div>
            </div>
            {/* Main Title & Action Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
              <div>
                <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">
                  Prompt Versioning &amp; Regulatory Diff Viewer
                </h1>
                <div className="flex flex-wrap items-center gap-space-sm mt-1">
                  <span className="font-label-sm text-label-sm px-space-sm py-0.5 rounded bg-surface-container text-on-surface font-semibold">
                    PR-4019
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    Clinical Oncology Discharge &amp; EMR Summarization Guardrail v4.2.1
                  </span>
                  <span className="font-label-sm text-label-sm font-mono px-space-xs py-0.5 rounded bg-surface-container-high text-on-surface-variant">
                    SHA: c8f12a9
                  </span>
                </div>
              </div>
              {/* Primary Controls & Mode Switcher */}
              <div className="flex flex-wrap items-center gap-space-sm shrink-0">
                <button className="px-space-md py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-body-sm transition-colors flex items-center gap-1.5">
                  <Copy className="w-4 h-4" />
                  <span>Copy Raw Diff</span>
                </button>
                {/* Split / Unified Toggle */}
                <div className="flex items-center p-0.5 rounded bg-surface-container-high">
                  <button
                    className={
                      viewMode === "split"
                        ? "px-space-sm py-1 rounded bg-surface text-on-surface font-label-sm text-label-sm font-semibold transition-all"
                        : "px-space-sm py-1 rounded text-on-surface-variant hover:text-on-surface font-label-sm text-label-sm transition-all"
                    }
                    onClick={() => setViewMode("split")}
                  >
                    Split View
                  </button>
                  <button
                    className={
                      viewMode === "unified"
                        ? "px-space-sm py-1 rounded bg-surface text-on-surface font-label-sm text-label-sm font-semibold transition-all"
                        : "px-space-sm py-1 rounded text-on-surface-variant hover:text-on-surface font-label-sm text-label-sm transition-all"
                    }
                    onClick={() => setViewMode("unified")}
                  >
                    Unified
                  </button>
                </div>
                {/* Ignore Whitespace Checkbox */}
                <label className="flex items-center gap-1.5 px-space-sm py-1.5 rounded bg-surface-container cursor-pointer select-none text-on-surface">
                  <input
                    checked={ignoreWhitespace}
                    onChange={(e) => setIgnoreWhitespace(e.target.checked)}
                    className="w-3.5 h-3.5 rounded-sm accent-primary cursor-pointer"
                    type="checkbox"
                  />
                  <span className="font-label-sm text-label-sm">Ignore Whitespace</span>
                </label>
                <button className="px-space-md py-1.5 rounded bg-error-container text-on-error-container hover:bg-error hover:text-on-error font-body-sm transition-colors flex items-center gap-1">
                  <History className="w-4 h-4" />
                  <span>Revert to v4.2.0</span>
                </button>
                <button className="px-space-md py-1.5 rounded bg-primary text-on-primary hover:bg-surface-container-highest hover:text-primary font-body-sm font-medium transition-colors flex items-center gap-1.5 shadow-sm">
                  <Lock className="w-4 h-4" />
                  <span>Approve &amp; Promote to Prod</span>
                </button>
              </div>
            </div>
            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-space-sm pt-space-xs">
              {metrics.map((metric) => (
                <div
                  key={metric.label}
                  className="flex items-center justify-between p-space-sm rounded bg-surface-container-lowest"
                >
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    {metric.label}
                  </span>
                  <span className={metric.valueClass}>{metric.value}</span>
                </div>
              ))}
              <div className="flex items-center justify-between p-space-sm rounded bg-surface-container-lowest">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  SecOps Signoff
                </span>
                <span className="font-label-sm text-label-sm uppercase font-semibold text-on-tertiary-container flex items-center gap-1">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Passed
                </span>
              </div>
            </div>
          </div>
        </div>
        {/* Workspace Canvas: Asymmetric Dual Column (Sidebar Revisions + Diff Deck) */}
        <div className="max-w-[1600px] w-full mx-auto px-gutter-desktop py-space-md flex flex-col lg:flex-row gap-space-md">
          {/* Left Column: Revision Timeline */}
          <aside className="w-full lg:w-80 shrink-0 flex flex-col gap-space-sm">
            <div className="bg-surface-container-lowest rounded p-space-sm shadow-sm flex flex-col gap-space-sm">
              <div className="flex items-center justify-between px-space-xs">
                <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-semibold">
                  Audit Tree &amp; Commits
                </span>
                <span className="font-label-sm text-label-sm text-outline">18 entries</span>
              </div>
              {/* Filter Input */}
              <div className="relative">
                <Search className="absolute left-2.5 top-2 text-on-surface-variant w-4 h-4" />
                <input
                  className="w-full pl-8 pr-2 py-1.5 rounded bg-surface-container text-body-sm text-on-surface placeholder:text-outline focus:bg-surface-container-lowest transition-all focus:outline-none"
                  placeholder="Filter revisions by hash, author..."
                  type="text"
                />
              </div>
              {/* Revision Timeline Items */}
              <div className="flex flex-col gap-space-xs max-h-[820px] overflow-y-auto pr-0.5">
                {revisions.map((rev) => (
                  <div
                    key={rev.tag}
                    className={
                      rev.active
                        ? "p-space-sm rounded bg-surface-container-high transition-all cursor-pointer relative shadow-sm"
                        : "p-space-sm rounded bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer"
                    }
                  >
                    {rev.active && (
                      <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-l" />
                    )}
                    <div
                      className={`flex items-start justify-between gap-1 mb-1${rev.active ? " pl-1" : ""}`}
                    >
                      <span className={rev.tagClass}>{rev.tag}</span>
                      <span className="font-label-sm text-label-sm text-outline font-mono">
                        {rev.time}
                      </span>
                    </div>
                    <p
                      className={
                        rev.messageClass ??
                        "font-body-sm text-body-sm text-on-surface leading-snug"
                      }
                    >
                      {rev.message}
                    </p>
                    <div
                      className={`mt-2 pt-2 flex items-center justify-between text-on-surface-variant${rev.active ? " pl-1" : ""}`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={rev.avatarClass}>{rev.initials}</span>
                        <span className="font-body-sm text-xs truncate max-w-[130px]">
                          {rev.author}
                        </span>
                      </div>
                      <span className="font-label-sm text-[11px] font-mono">
                        <span
                          className={
                            rev.statsEmphasis
                              ? "text-on-tertiary-container font-semibold"
                              : "text-on-tertiary-container"
                          }
                        >
                          {rev.additions}
                        </span>{" "}
                        /{" "}
                        <span
                          className={
                            rev.statsEmphasis ? "text-error font-semibold" : "text-error"
                          }
                        >
                          {rev.deletions}
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Archival Policy Compliance Stamp */}
              <div className="p-space-sm rounded bg-surface-container text-on-surface flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-on-surface font-semibold font-label-sm text-label-sm">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Cryptographic Ledger</span>
                </div>
                <p className="font-body-sm text-xs text-on-surface-variant leading-relaxed">
                  All modifications in this branch generate an immutable hash logged to the HIPAA
                  Audit Vault. No bypass permitted.
                </p>
              </div>
            </div>
          </aside>
          {/* Main Content Area: Split Diff Comparison Deck */}
          <div className="flex-1 flex flex-col gap-space-sm min-w-0">
            {/* Split Viewer Frame */}
            <div className="bg-surface-container-lowest rounded shadow-sm overflow-hidden flex flex-col">
              {/* Diff Deck Masthead Bar */}
              <div className="grid grid-cols-1 md:grid-cols-2 bg-surface-container-high">
                {/* Left Masthead: Previous Production */}
                <div className="p-space-sm flex items-center justify-between bg-surface-container-low">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-secondary" />
                    <span className="font-label-sm text-label-sm font-semibold text-on-surface uppercase tracking-wide">
                      Base: v4.2.0 (Production)
                    </span>
                  </div>
                  <div className="flex items-center gap-space-sm font-label-sm text-label-sm text-on-surface-variant font-mono text-xs">
                    <span>CRC: 0x93FA1C</span>
                    <span>1,420 words</span>
                    <span>2,118 tok</span>
                  </div>
                </div>
                {/* Right Masthead: Proposed Staging */}
                <div className="p-space-sm flex items-center justify-between bg-surface-container">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-on-tertiary-container" />
                    <span className="font-label-sm text-label-sm font-semibold text-on-surface uppercase tracking-wide">
                      Head: v4.2.1 (Staging Proposal)
                    </span>
                  </div>
                  <div className="flex items-center gap-space-sm font-label-sm text-label-sm text-on-surface-variant font-mono text-xs">
                    <span>CRC: 0xC8F12A</span>
                    <span>1,544 words</span>
                    <span>2,302 tok</span>
                  </div>
                </div>
              </div>
              {/* Diff Code Canvas (Side-by-Side Dual Flow) */}
              <div className="overflow-x-auto font-mono text-xs leading-relaxed select-text">
                <table className="w-full table-fixed border-collapse">
                  <colgroup>
                    <col className="w-10" />
                    <col className="w-1/2" />
                    <col className="w-10" />
                    <col className="w-1/2" />
                  </colgroup>
                  <tbody>
                    {diffRows.map((row, i) => {
                      if (row.variant === "same") {
                        const left = row.left as Extract<DiffSide, { kind: "code" }>;
                        const right = row.right as Extract<DiffSide, { kind: "code" }>;
                        return (
                          <tr key={i} className="hover:bg-surface-container-low transition-colors">
                            <td className={sameNumCell}>{left.num}</td>
                            <td className={sameCodeCell}>{left.text}</td>
                            <td className={sameNumCell}>{right.num}</td>
                            <td className={sameCodeCell}>{right.text}</td>
                          </tr>
                        );
                      }
                      if (row.variant === "del") {
                        const left = row.left as Extract<DiffSide, { kind: "code" }>;
                        return (
                          <tr key={i} className="bg-error-container/20">
                            <td className="text-right pr-2 py-0.5 text-error select-none bg-error-container/30 font-label-sm text-[11px]">
                              - {left.num}
                            </td>
                            <td className="px-3 py-0.5 text-error font-medium line-through bg-error-container/10 whitespace-pre">
                              {left.text}
                            </td>
                            <td className={sameNumCell} />
                            <td className={emptyCodeCell}>{"// [Empty Line]"}</td>
                          </tr>
                        );
                      }
                      const right = row.right as Extract<DiffSide, { kind: "code" }>;
                      return (
                        <tr key={i} className="bg-tertiary-container/10">
                          <td className={sameNumCell} />
                          <td className={emptyCodeCell}>{"// [Empty Line]"}</td>
                          <td className="text-right pr-2 py-0.5 text-on-tertiary-container select-none bg-tertiary-container/20 font-label-sm text-[11px]">
                            + {right.num}
                          </td>
                          <td className="px-3 py-0.5 text-on-tertiary-container font-semibold bg-tertiary-container/10 whitespace-pre">
                            {right.text}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {/* Diff Summary Bar / Gutter Status */}
              <div className="px-space-md py-space-sm bg-surface-container-low flex flex-wrap items-center justify-between text-on-surface-variant font-label-sm text-xs">
                <div className="flex items-center gap-space-md">
                  <span>
                    Diff parsed in <strong className="text-on-surface">3.4ms</strong>
                  </span>
                  <span>
                    Encoding: <strong className="text-on-surface">UTF-8 Strict</strong>
                  </span>
                  <span>
                    EOL: <strong className="text-on-surface">LF (\n)</strong>
                  </span>
                </div>
                <div className="flex items-center gap-space-sm">
                  <span className="inline-block w-2 h-2 rounded-full bg-on-tertiary-container" />
                  <span>Dual-buffer synchronization verified</span>
                </div>
              </div>
            </div>
            {/* Regulatory Signoff Checklist & SecOps Audit Bar */}
            <div className="bg-surface-container-lowest rounded p-space-md shadow-sm flex flex-col gap-space-md">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
                <div>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface">
                    Pre-Deployment Regulatory Attestation
                  </h2>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Mandatory checks before promoting prompt revision to Production Gateway Cluster
                  </p>
                </div>
                <span className="font-label-sm text-label-sm uppercase px-space-sm py-1 rounded bg-tertiary-container/10 text-on-tertiary-container font-semibold flex items-center gap-1 self-start sm:self-center">
                  <LockKeyhole className="w-3.5 h-3.5" />
                  2 of 3 Consents Recorded
                </span>
              </div>
              {/* Checklist Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm">
                {checklist.map((item) => (
                  <div
                    key={item.title}
                    className={
                      item.status === "done"
                        ? "p-space-sm rounded bg-surface-container-low flex items-start gap-space-sm"
                        : "p-space-sm rounded bg-secondary-fixed/30 flex items-start gap-space-sm"
                    }
                  >
                    {item.status === "done" ? (
                      <CheckCircle2 className="text-on-tertiary-container w-[18px] h-[18px] mt-0.5 shrink-0" />
                    ) : (
                      <Hourglass className="text-secondary w-[18px] h-[18px] mt-0.5 shrink-0" />
                    )}
                    <div className="flex flex-col">
                      <span className="font-body-sm text-body-sm font-semibold text-on-surface">
                        {item.title}
                      </span>
                      <span className="font-body-sm text-xs text-on-surface-variant">
                        {item.description}
                      </span>
                      <span
                        className={
                          item.status === "done"
                            ? "font-label-sm text-[10px] text-outline font-mono mt-1"
                            : "font-label-sm text-[10px] text-secondary font-mono mt-1"
                        }
                      >
                        {item.stamp}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Markdown Review Notes from Security Team */}
              <div className="p-space-sm rounded bg-surface-container flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-on-surface">
                  <span className="font-label-sm text-label-sm uppercase tracking-wide font-semibold flex items-center gap-1.5">
                    <MessageSquareText className="w-4 h-4" />
                    Security Audit Notes &amp; Rationale
                  </span>
                  <span className="font-label-sm text-label-sm text-outline font-mono">
                    By Sarah Lin (SecOps)
                  </span>
                </div>
                <div className="font-body-sm text-body-sm text-on-surface-variant space-y-1">
                  <p>
                    “Replaced legacy wildcard <code>{"\\d{6,12}"}</code> match pattern with rigid
                    10-digit format. The previous permissive expression was occasionally triggering
                    false positives on lab accession identifiers. Staging webhook URLs removed to
                    prevent telemetry leakage under synthetic replay attacks. Fully passes FIPS
                    140-3 boundary isolation.”
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
