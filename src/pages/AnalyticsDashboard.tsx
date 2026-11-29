import { ArrowRight, ArrowUpDown, Download } from "lucide-react";

interface GuardrailCategory {
  name: string;
  badge: string;
  badgeClass: string;
  loadPct: string;
  tripped: string;
  trippedClass: string;
  barClass: string;
  barWidth: string;
  stats: [string, string, string];
}

interface ClusterNode {
  id: string;
  location: string;
  detail: string;
  p99: string;
}

interface LogItem {
  meta: string;
  tag: string;
  tagClass: string;
  body: React.ReactNode;
  footnote?: string;
}

interface LatencyStat {
  label: string;
  value: string;
  valueClass: string;
}

const timeWindows = ["15m", "1h", "6h", "24h", "7d", "30d", "Custom"];

const latencyStats: LatencyStat[] = [
  { label: "P50 (Median)", value: "18.2 ms", valueClass: "text-on-tertiary-container" },
  { label: "P90 Latency", value: "27.6 ms", valueClass: "text-secondary" },
  { label: "P99 Contractual", value: "38.4 ms", valueClass: "text-primary" },
  { label: "P99.9 Tail", value: "42.1 ms", valueClass: "text-on-surface-variant" },
];

const guardrailCategories: GuardrailCategory[] = [
  {
    name: "PHI & HIPAA Detection (18 Identifiers)",
    badge: "REDACT/BLOCK",
    badgeClass: "bg-tertiary-container text-tertiary-fixed",
    loadPct: "48.0%",
    tripped: "1.12% tripped",
    trippedClass: "text-error",
    barClass: "bg-primary",
    barWidth: "48%",
    stats: ["Evaluations: 199.9M", "Avg Latency: 12.4ms", "FIPS Validated: Yes"],
  },
  {
    name: "Prompt Injections & Adversarial Jailbreaks",
    badge: "HARD INTERCEPT",
    badgeClass: "bg-error-container text-on-error-container",
    loadPct: "26.0%",
    tripped: "0.84% tripped",
    trippedClass: "text-error",
    barClass: "bg-on-surface-variant",
    barWidth: "26%",
    stats: ["Evaluations: 108.3M", "Avg Latency: 16.1ms", "Vector Heuristic: Active"],
  },
  {
    name: "Credentials, Keys & HL7/FHIR Token Leakage",
    badge: "ENFORCE MASK",
    badgeClass: "bg-secondary-container text-on-secondary-container",
    loadPct: "16.0%",
    tripped: "0.14% tripped",
    trippedClass: "text-error",
    barClass: "bg-secondary-fixed-dim",
    barWidth: "16%",
    stats: ["Evaluations: 66.6M", "Avg Latency: 5.8ms", "Entropy Scanners: Level 3"],
  },
  {
    name: "Clinical Hallucination & Off-label Prescribing Guidance",
    badge: "ATTN DOCTOR",
    badgeClass: "bg-surface-container text-on-surface-variant",
    loadPct: "10.0%",
    tripped: "0.38% flagged",
    trippedClass: "text-secondary",
    barClass: "bg-outline",
    barWidth: "10%",
    stats: ["Evaluations: 41.7M", "Avg Latency: 24.3ms", "UMLS Ontology: v2024.1"],
  },
];

const clusterNodes: ClusterNode[] = [
  { id: "us-east-hipaa", location: "(N. Virginia)", detail: "Primary Core • 1,840 req/s • 99.99% uptime", p99: "42ms" },
  { id: "us-west-clinical", location: "(Oregon)", detail: "Secondary • 1,210 req/s • 99.98% uptime", p99: "36ms" },
  { id: "eu-central-gdpr", location: "(Frankfurt)", detail: "Compliant • 980 req/s • 99.97% uptime", p99: "31ms" },
  { id: "ap-southeast-hsa", location: "(Singapore)", detail: "Edge Node • 540 req/s • 99.95% uptime", p99: "52ms" },
  { id: "ca-central-pipeda", location: "(Montreal)", detail: "Secondary • 251 req/s • 99.98% uptime", p99: "39ms" },
];

const logItems: LogItem[] = [
  {
    meta: "[14:28:02 UTC] • EVENT_ID: #SEC-98402",
    tag: "ALERT / THROTTLED",
    tagClass: "bg-error-container text-on-error-container",
    body: (
      <>
        Burst in synthetic PHI injection probes mitigated on{" "}
        <span className="font-bold text-primary">us-east-hipaa</span>. 342 attempts throttled by WAF
        edge guardrail.
      </>
    ),
    footnote: "RULE: SEC-HIPAA-09 // ACTION: DROP_PACKET // ACTOR_HASH: 0a9c...74bf",
  },
  {
    meta: "[14:26:15 UTC] • EVENT_ID: #SYS-11204",
    tag: "INFO / FIPS ROTATE",
    tagClass: "bg-surface-container text-on-surface",
    body: (
      <>
        Automatic token rotation completed for cluster key vault. FIPS 140-3 cryptographic boundary
        verified intact.
      </>
    ),
    footnote: "TARGET: HSM_VAULT_KEY_02 // CYCLES: 30D_CADENCE // ZERO_DOWNTIME",
  },
  {
    meta: "[14:21:40 UTC] • EVENT_ID: #PERF-77491",
    tag: "WARN / LATENCY SPIKE",
    tagClass: "bg-secondary-fixed text-on-secondary-fixed",
    body: (
      <>
        Latency spike P99 reached 41.2ms during clinical batch sync on node{" "}
        <span className="font-bold text-primary">eu-central-gdpr</span> (within 45ms SLA).
      </>
    ),
    footnote: "DELTA: +4.8ms // RESOURCE: FHIR_STORE_REINDEX // STATUS: RESOLVED",
  },
  {
    meta: "[14:15:00 UTC] • EVENT_ID: #AUDIT-00412",
    tag: "NOMINAL / HEARTBEAT",
    tagClass: "bg-tertiary-container text-tertiary-fixed",
    body: (
      <>Global cluster mesh heartbeat verified across all 5 edge regions. Latency jitter &lt; 0.4ms.</>
    ),
  },
];

export default function AnalyticsDashboard() {
  return (
    <div className="flex flex-col w-full text-on-surface">
      {/* ================= SUB-HEADER / CONTEXT STRIP ================= */}
      <section className="w-full bg-surface-container-low">
        <div className="max-w-[1600px] mx-auto px-gutter-desktop py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
          <div className="flex items-center gap-space-md flex-wrap">
            <div className="flex items-center gap-space-xs">
              <span className="inline-block w-2 h-2 rounded-full bg-tertiary-fixed shadow-sm"></span>
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface font-semibold">
                REGISTRY 05 // SYSTEM HEALTH &amp; GATEWAY TELEMETRY
              </span>
            </div>
            <span className="text-outline-variant font-label-sm text-label-sm">/</span>
            <span className="font-label-sm text-label-sm text-on-surface-variant tracking-wider">
              CLUSTER: GLOBAL-EDGE-MESH
            </span>
            <span className="text-outline-variant font-label-sm text-label-sm">/</span>
            <span className="font-label-sm text-label-sm px-space-xs py-0.5 rounded bg-surface-container font-mono text-on-surface font-medium">
              branch: production-fleet-v4.2.1
            </span>
          </div>
          <div className="flex items-center gap-space-md">
            {/* Live status beacon */}
            <div className="flex items-center gap-1.5 px-space-sm py-1 rounded bg-surface-container font-label-sm text-label-sm text-on-surface">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-tertiary-fixed opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-on-tertiary-container"></span>
              </span>
              <span className="font-semibold uppercase tracking-wider">LIVE • 1s INTERVAL</span>
            </div>
            {/* Segmented time window selector */}
            <div className="inline-flex rounded p-0.5 bg-surface-container font-label-sm text-label-sm">
              {timeWindows.map((w) => (
                <button
                  key={w}
                  className={
                    w === "30d"
                      ? "px-space-sm py-0.5 rounded bg-primary text-on-primary font-semibold shadow-sm"
                      : "px-space-sm py-0.5 rounded text-on-surface-variant hover:text-on-surface transition-colors"
                  }
                  type="button"
                >
                  {w}
                </button>
              ))}
            </div>
            {/* Export Telemetry Action */}
            <button
              className="inline-flex items-center gap-1 px-space-sm py-1 rounded bg-surface text-on-surface font-label-sm text-label-sm hover:bg-surface-container-high transition-colors shadow-sm"
              type="button"
            >
              <Download className="w-3.5 h-3.5" />
              <span>EXPORT TELEMETRY</span>
            </button>
          </div>
        </div>
      </section>

      {/* ================= PAGE TITLE & HERO LEDGER STRIP ================= */}
      <section className="w-full bg-surface">
        <div className="max-w-[1600px] mx-auto px-gutter-desktop pt-space-lg pb-space-md">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md">
            <div>
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block mb-1">
                AUDIT CADENCE: 30-DAY CONSOLIDATED REPORT
              </span>
              <h1 className="font-headline-xl text-headline-xl text-primary tracking-tight font-semibold">
                Gateway Health &amp; Real-Time Telemetry
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1 max-w-3xl">
                Real-time verification throughput, P99 latency SLAs, zero-knowledge cryptographic
                boundary integrity, and global healthcare cluster health across edge nodes.
              </p>
            </div>
            <div className="flex items-center gap-space-sm self-start lg:self-end">
              <div className="px-space-md py-space-xs rounded bg-surface-container-low text-right">
                <span className="block font-label-sm text-label-sm text-outline uppercase">
                  Active Gateway Mesh
                </span>
                <span className="font-label-md text-label-md font-semibold text-on-surface font-mono">
                  5/5 Nodes Synchronized
                </span>
              </div>
              <div className="px-space-md py-space-xs rounded bg-surface-container-low text-right">
                <span className="block font-label-sm text-label-sm text-outline uppercase">
                  Cryptographic Envelope
                </span>
                <span className="font-label-md text-label-md font-semibold text-on-tertiary-container font-mono">
                  SEALED (FIPS 140-3)
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 4 TOP EXECUTIVE KPI CARDS ================= */}
      <section className="w-full bg-surface pb-space-lg">
        <div className="max-w-[1600px] mx-auto px-gutter-desktop">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
            {/* KPI 1: Uptime */}
            <div className="bg-surface-container-lowest p-space-md rounded shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
              <div className="flex items-center justify-between text-outline mb-1">
                <span className="font-label-sm text-label-sm uppercase tracking-wider">
                  Gateway Uptime
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-label-sm bg-tertiary-container text-tertiary-fixed font-semibold tracking-wider uppercase">
                  OPTIMAL
                </span>
              </div>
              <div className="font-headline-lg text-headline-lg font-mono font-semibold text-primary mt-1 tracking-tight">
                99.982%
              </div>
              <div className="mt-2 pt-2 bg-surface-container-low/50 px-2 py-1.5 rounded flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
                <span>Target: 99.950% SLA</span>
                <span className="text-on-tertiary-container font-mono font-semibold">+0.01% MoM</span>
              </div>
              <div className="mt-2 w-full bg-surface-container-high h-1 rounded overflow-hidden">
                <div className="bg-on-tertiary-container h-full rounded" style={{ width: "99.98%" }}></div>
              </div>
            </div>
            {/* KPI 2: Throughput */}
            <div className="bg-surface-container-lowest p-space-md rounded shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
              <div className="flex items-center justify-between text-outline mb-1">
                <span className="font-label-sm text-label-sm uppercase tracking-wider">
                  Request Throughput
                </span>
                <ArrowUpDown className="w-4 h-4 text-outline-variant" />
              </div>
              <div className="font-headline-lg text-headline-lg font-mono font-semibold text-primary mt-1 tracking-tight">
                4,821 <span className="text-sm font-normal text-on-surface-variant">req/s</span>
              </div>
              <div className="mt-2 pt-2 bg-surface-container-low/50 px-2 py-1.5 rounded flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
                <span>Peak: 6,140 req/s</span>
                <span className="font-mono text-on-surface">416.5M / 30d</span>
              </div>
              <div className="mt-2 w-full bg-surface-container-high h-1 rounded overflow-hidden">
                <div className="bg-primary h-full rounded" style={{ width: "78.5%" }}></div>
              </div>
            </div>
            {/* KPI 3: Latency */}
            <div className="bg-surface-container-lowest p-space-md rounded shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
              <div className="flex items-center justify-between text-outline mb-1">
                <span className="font-label-sm text-label-sm uppercase tracking-wider">
                  P99 Gateway Latency
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-label-sm bg-surface-container text-on-surface font-semibold tracking-wider uppercase font-mono">
                  &lt; 45ms SLA
                </span>
              </div>
              <div className="font-headline-lg text-headline-lg font-mono font-semibold text-primary mt-1 tracking-tight">
                38.4 <span className="text-sm font-normal text-on-surface-variant">ms</span>
              </div>
              <div className="mt-2 pt-2 bg-surface-container-low/50 px-2 py-1.5 rounded flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant font-mono">
                <span>P50: 18.2ms</span>
                <span className="text-outline">|</span>
                <span>P90: 27.6ms</span>
                <span className="text-outline">|</span>
                <span className="text-on-tertiary-container font-semibold">-2.1ms</span>
              </div>
              <div className="mt-2 w-full bg-surface-container-high h-1 rounded overflow-hidden">
                <div className="bg-on-tertiary-container h-full rounded" style={{ width: "85.3%" }}></div>
              </div>
            </div>
            {/* KPI 4: Intercept Rate */}
            <div className="bg-surface-container-lowest p-space-md rounded shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
              <div className="flex items-center justify-between text-outline mb-1">
                <span className="font-label-sm text-label-sm uppercase tracking-wider">
                  Intercept &amp; Violation Rate
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-label-sm bg-error-container text-on-error-container font-semibold tracking-wider uppercase font-mono">
                  CRITICAL
                </span>
              </div>
              <div className="font-headline-lg text-headline-lg font-mono font-semibold text-primary mt-1 tracking-tight">
                1.42% <span className="text-sm font-normal text-on-surface-variant">tripped</span>
              </div>
              <div className="mt-2 pt-2 bg-surface-container-low/50 px-2 py-1.5 rounded flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant font-mono">
                <span className="text-error font-semibold">Block: 0.98%</span>
                <span className="text-secondary font-semibold">Alert: 0.44%</span>
                <span className="text-on-tertiary-container font-semibold">Pass: 98.58%</span>
              </div>
              <div className="mt-2 w-full bg-surface-container-high h-1 rounded overflow-hidden flex">
                <div className="bg-error h-full" style={{ width: "0.98%" }}></div>
                <div className="bg-secondary-container h-full" style={{ width: "0.44%" }}></div>
                <div className="bg-on-tertiary-container h-full" style={{ width: "98.58%" }}></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= MAIN ANALYTICAL GRID ================= */}
      <section className="w-full bg-surface pb-space-xl">
        <div className="max-w-[1600px] mx-auto px-gutter-desktop">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-desktop">
            {/* ================= LEFT / PRIMARY COLUMN (~60%, cols 7) ================= */}
            <div className="lg:col-span-7 flex flex-col gap-space-lg">
              {/* MODULE A: Throughput & Verdict Distribution Chart */}
              <div className="bg-surface-container-lowest p-space-lg rounded shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs pb-space-sm">
                  <div>
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block">
                      TELEMETRY STREAM // REQ_VERDICT_TIMESERIES
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-semibold">
                      Request Throughput &amp; Verdict Distribution
                    </h2>
                  </div>
                  <div className="flex items-center gap-space-md font-label-sm text-label-sm flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-on-tertiary-container"></span>
                      <span className="text-on-surface">Nominal Pass</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-error"></span>
                      <span className="text-on-surface">Blocked Breach</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-secondary-container"></span>
                      <span className="text-on-surface">Flagged / Alert</span>
                    </div>
                  </div>
                </div>
                {/* Inline SVG Stacked Area/Line Visualization */}
                <div className="mt-space-md w-full overflow-hidden">
                  <svg className="w-full h-56 select-none" preserveAspectRatio="none" viewBox="0 0 800 240">
                    <defs>
                      <linearGradient id="passGradient" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#459363" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#459363" stopOpacity="0.02" />
                      </linearGradient>
                      <linearGradient id="blockGradient" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#ba1a1a" stopOpacity="0.5" />
                        <stop offset="100%" stopColor="#ba1a1a" stopOpacity="0.05" />
                      </linearGradient>
                    </defs>
                    {/* Horizontal Grid Lines */}
                    <line stroke="#f0ede9" strokeDasharray="3 3" strokeWidth="1" x1="50" x2="780" y1="30" y2="30" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" textAnchor="end" x="40" y="34">
                      6,000
                    </text>
                    <line stroke="#f0ede9" strokeDasharray="3 3" strokeWidth="1" x1="50" x2="780" y1="80" y2="80" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" textAnchor="end" x="40" y="84">
                      4,500
                    </text>
                    <line stroke="#f0ede9" strokeDasharray="3 3" strokeWidth="1" x1="50" x2="780" y1="130" y2="130" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" textAnchor="end" x="40" y="134">
                      3,000
                    </text>
                    <line stroke="#f0ede9" strokeDasharray="3 3" strokeWidth="1" x1="50" x2="780" y1="180" y2="180" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" textAnchor="end" x="40" y="184">
                      1,500
                    </text>
                    {/* Nominal Pass Shaded Area */}
                    <path
                      d="M 50 160 Q 110 130, 160 145 T 270 110 T 380 95 T 490 120 T 600 75 T 710 65 L 780 60 L 780 210 L 50 210 Z"
                      fill="url(#passGradient)"
                    />
                    {/* Pass Primary Line */}
                    <path
                      d="M 50 160 Q 110 130, 160 145 T 270 110 T 380 95 T 490 120 T 600 75 T 710 65 L 780 60"
                      fill="none"
                      stroke="#459363"
                      strokeLinecap="round"
                      strokeWidth="2.5"
                    />
                    {/* Amber Alert Trace */}
                    <path
                      d="M 50 202 Q 120 200, 180 196 T 300 192 T 420 186 T 540 190 T 660 182 L 780 180"
                      fill="none"
                      stroke="#fdaa3e"
                      strokeLinecap="round"
                      strokeWidth="1.5"
                    />
                    {/* Crimson Block Trace */}
                    <path
                      d="M 50 206 Q 110 204, 170 202 T 290 200 T 410 196 T 530 198 T 650 194 L 780 192"
                      fill="none"
                      stroke="#ba1a1a"
                      strokeLinecap="round"
                      strokeWidth="2"
                    />
                    {/* Interactive Crosshair Marker at Day 22 */}
                    <line stroke="#1c1c19" strokeDasharray="2 2" strokeWidth="1" x1="600" x2="600" y1="20" y2="210" />
                    <circle cx="600" cy="75" fill="#459363" r="4.5" stroke="#ffffff" strokeWidth="2" />
                    <circle cx="600" cy="182" fill="#fdaa3e" r="3" />
                    <circle cx="600" cy="194" fill="#ba1a1a" r="3" />
                    {/* Tooltip Box */}
                    <g transform="translate(605, 30)">
                      <rect fill="#1c1b1b" fillOpacity="0.95" height="68" rx="2" width="160" />
                      <text fill="#c8c6c5" fontFamily="IBM Plex Mono" fontSize="9" x="8" y="16">
                        TIMESTAMP: 2025-05-18 14:00
                      </text>
                      <text fill="#a4f4bc" fontFamily="IBM Plex Mono" fontSize="11" x="8" y="32">
                        PASS: 5,420 req/s (98.9%)
                      </text>
                      <text fill="#ffb865" fontFamily="IBM Plex Mono" fontSize="10" x="8" y="47">
                        ALERT: 38 req/s (0.7%)
                      </text>
                      <text fill="#ffdad6" fontFamily="IBM Plex Mono" fontSize="10" x="8" y="61">
                        BLOCK: 22 req/s (0.4%)
                      </text>
                    </g>
                    {/* X-Axis Labels */}
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="50" y="228">
                      Day 01
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="170" y="228">
                      Day 06
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="290" y="228">
                      Day 12
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="410" y="228">
                      Day 18
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="530" y="228">
                      Day 24
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="650" y="228">
                      Day 28
                    </text>
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="10" x="760" y="228">
                      Day 30
                    </text>
                  </svg>
                </div>
                {/* Monospace Breakdown Footnote */}
                <div className="mt-space-sm pt-space-xs bg-surface-container-low px-space-md py-space-xs rounded flex flex-wrap items-center justify-between text-on-surface-variant font-label-sm text-label-sm font-mono">
                  <span>PEAK THROUGHPUT: 6,140 req/s (May 24 16:42 UTC)</span>
                  <span>SYNTHETIC ATTACK MITIGATION: 99.998% AUTO-SHIELD</span>
                  <span className="text-on-surface font-semibold">TOTAL EVALS: 416,528,109</span>
                </div>
              </div>

              {/* MODULE B: Latency Percentiles Distribution */}
              <div className="bg-surface-container-lowest p-space-lg rounded shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs pb-space-sm">
                  <div>
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block">
                      SLA GUARANTEE // CONTRACTUAL AUDIT
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-semibold">
                      Latency Percentile Timeline (P50, P90, P99, P99.9)
                    </h2>
                  </div>
                  <div className="flex items-center gap-space-xs font-label-sm text-label-sm font-mono text-outline">
                    <span className="w-3 h-0.5 bg-error inline-block border-t border-dashed"></span>
                    <span>45.0ms SLA Threshold</span>
                  </div>
                </div>
                {/* Latency Line Chart */}
                <div className="mt-space-md w-full overflow-hidden">
                  <svg className="w-full h-44 select-none" preserveAspectRatio="none" viewBox="0 0 800 180">
                    {/* SLA Reference Bar */}
                    <line stroke="#ba1a1a" strokeDasharray="4 4" strokeWidth="1.5" x1="50" x2="780" y1="40" y2="40" />
                    <text
                      fill="#ba1a1a"
                      fontFamily="IBM Plex Mono"
                      fontSize="9"
                      fontWeight="600"
                      textAnchor="end"
                      x="775"
                      y="32"
                    >
                      CRITICAL SLA CEILING (45.0ms)
                    </text>
                    {/* Grid */}
                    <line stroke="#f0ede9" strokeWidth="1" x1="50" x2="780" y1="75" y2="75" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="9" textAnchor="end" x="40" y="79">
                      35ms
                    </text>
                    <line stroke="#f0ede9" strokeWidth="1" x1="50" x2="780" y1="115" y2="115" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="9" textAnchor="end" x="40" y="119">
                      25ms
                    </text>
                    <line stroke="#f0ede9" strokeWidth="1" x1="50" x2="780" y1="155" y2="155" />
                    <text fill="#747878" fontFamily="IBM Plex Mono" fontSize="9" textAnchor="end" x="40" y="159">
                      15ms
                    </text>
                    {/* P99.9 line (dark grey, near 42ms) */}
                    <path
                      d="M 50 56 Q 130 52, 210 50 T 370 54 T 530 48 T 690 52 L 780 49"
                      fill="none"
                      stroke="#747878"
                      strokeDasharray="2 2"
                      strokeWidth="1.2"
                    />
                    {/* P99 line (black, around 38.4ms ~ y=62) */}
                    <path
                      d="M 50 68 Q 130 65, 210 62 T 370 66 T 530 60 T 690 64 L 780 61"
                      fill="none"
                      stroke="#1c1b1b"
                      strokeWidth="2"
                    />
                    {/* P90 line (amber tint, around 27.6ms ~ y=105) */}
                    <path
                      d="M 50 110 Q 130 106, 210 104 T 370 108 T 530 102 T 690 105 L 780 103"
                      fill="none"
                      stroke="#875200"
                      strokeWidth="1.5"
                    />
                    {/* P50 line (green tint, around 18.2ms ~ y=142) */}
                    <path
                      d="M 50 145 Q 130 142, 210 140 T 370 144 T 530 138 T 690 141 L 780 140"
                      fill="none"
                      stroke="#459363"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>
                {/* Monospace Latency Stats Table */}
                <div className="grid grid-cols-4 gap-space-xs mt-space-sm font-mono text-center">
                  {latencyStats.map((s) => (
                    <div key={s.label} className="bg-surface-container-low p-space-xs rounded">
                      <span className="block font-label-sm text-label-sm text-outline">{s.label}</span>
                      <span className={`font-label-md text-label-md font-semibold ${s.valueClass}`}>
                        {s.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* MODULE C: Guardrail Engine Category Breakdown */}
              <div className="bg-surface-container-lowest p-space-lg rounded shadow-sm">
                <div className="flex items-center justify-between pb-space-sm">
                  <div>
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block">
                      VERIFICATION DOMAINS // ENFORCEMENT MIX
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-semibold">
                      Guardrail Engine Category Breakdown
                    </h2>
                  </div>
                  <span className="font-label-sm text-label-sm font-mono text-on-surface-variant bg-surface-container px-2 py-0.5 rounded">
                    4 ACTIVE ENGINES
                  </span>
                </div>
                <div className="space-y-space-md mt-space-sm">
                  {guardrailCategories.map((cat) => (
                    <div key={cat.name}>
                      <div className="flex items-center justify-between font-label-sm text-label-sm mb-1">
                        <div className="flex items-center gap-space-xs">
                          <span className="font-semibold text-on-surface">{cat.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-medium ${cat.badgeClass}`}
                          >
                            {cat.badge}
                          </span>
                        </div>
                        <div className="font-mono text-on-surface-variant">
                          <span className="font-semibold text-primary">{cat.loadPct}</span> of load •{" "}
                          <span className={`${cat.trippedClass} font-medium`}>{cat.tripped}</span>
                        </div>
                      </div>
                      <div className="w-full bg-surface-container-high h-2.5 rounded overflow-hidden flex">
                        <div className={`${cat.barClass} h-full`} style={{ width: cat.barWidth }}></div>
                      </div>
                      <div className="flex justify-between font-label-sm text-label-sm text-outline mt-1 font-mono text-[10px]">
                        {cat.stats.map((s) => (
                          <span key={s}>{s}</span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ================= RIGHT COLUMN (~40%, cols 5) ================= */}
            <div className="lg:col-span-5 flex flex-col gap-space-lg">
              {/* MODULE D: Geographic Node Distribution & Mesh Topology */}
              <div className="bg-surface-container-lowest p-space-lg rounded shadow-sm">
                <div className="flex items-center justify-between pb-space-sm">
                  <div>
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block">
                      NODE TOPOLOGY // EDGE FLEET
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-semibold">
                      Healthcare Gateway Clusters
                    </h2>
                  </div>
                  <span className="font-label-sm text-label-sm font-mono text-on-tertiary-container bg-tertiary-container px-2 py-0.5 rounded font-semibold uppercase tracking-wider">
                    ALL ONLINE
                  </span>
                </div>
                {/* Minimalist Schematic World Topology SVG */}
                <div className="mt-space-xs mb-space-md p-space-sm bg-surface-container-low rounded relative overflow-hidden">
                  <div className="text-[10px] font-mono text-outline uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>MESH SCHEMATIC [LATENCY BACKBONE]</span>
                    <span>MTLS 1.3 ENCRYPTED</span>
                  </div>
                  <svg className="w-full h-36 select-none bg-surface-container-lowest rounded" viewBox="0 0 460 170">
                    {/* Faint Continental Silhouettes */}
                    <path d="M 50 45 Q 80 40, 110 55 T 140 85 T 110 115 T 80 135 Z" fill="#ebe8e3" opacity="0.7" />
                    <path d="M 120 125 Q 140 130, 150 155 T 130 165 Z" fill="#ebe8e3" opacity="0.7" />
                    <path d="M 220 35 Q 260 30, 275 60 T 260 90 T 225 75 Z" fill="#ebe8e3" opacity="0.7" />
                    <path d="M 235 95 Q 265 95, 270 140 T 240 160 Z" fill="#ebe8e3" opacity="0.7" />
                    <path d="M 320 40 Q 380 35, 410 70 T 360 110 T 340 130 Z" fill="#ebe8e3" opacity="0.7" />
                    {/* Mesh connecting lines */}
                    <line stroke="#747878" strokeDasharray="3 3" strokeWidth="1" x1="110" x2="80" y1="65" y2="70" />
                    <line stroke="#747878" strokeDasharray="3 3" strokeWidth="1" x1="110" x2="100" y1="65" y2="58" />
                    <line stroke="#459363" strokeWidth="1.2" x1="110" x2="245" y1="65" y2="60" />
                    <line stroke="#459363" strokeWidth="1.2" x1="245" x2="365" y1="60" y2="105" />
                    <line opacity="0.6" stroke="#747878" strokeDasharray="2 2" strokeWidth="0.8" x1="80" x2="365" y1="70" y2="105" />
                    {/* Node: us-east-hipaa (110, 65) PRIMARY */}
                    <circle cx="110" cy="65" fill="#459363" fillOpacity="0.2" r="7" />
                    <circle cx="110" cy="65" fill="#000000" r="4" />
                    <circle cx="110" cy="65" fill="#a4f4bc" r="2" />
                    <text fill="#1c1c19" fontFamily="IBM Plex Mono" fontSize="8" fontWeight="600" textAnchor="middle" x="110" y="80">
                      us-east
                    </text>
                    {/* Node: us-west-clinical (80, 70) */}
                    <circle cx="80" cy="70" fill="#1c1c19" r="3.5" />
                    <circle cx="80" cy="70" fill="#a4f4bc" r="1.5" />
                    <text fill="#444748" fontFamily="IBM Plex Mono" fontSize="7.5" textAnchor="middle" x="75" y="85">
                      us-west
                    </text>
                    {/* Node: ca-central-pipeda (100, 55) */}
                    <circle cx="100" cy="55" fill="#1c1c19" r="3" />
                    <circle cx="100" cy="55" fill="#a4f4bc" r="1.5" />
                    <text fill="#444748" fontFamily="IBM Plex Mono" fontSize="7" textAnchor="middle" x="100" y="48">
                      ca-central
                    </text>
                    {/* Node: eu-central-gdpr (245, 60) */}
                    <circle cx="245" cy="60" fill="#1c1c19" r="4" />
                    <circle cx="245" cy="60" fill="#a4f4bc" r="2" />
                    <text fill="#1c1c19" fontFamily="IBM Plex Mono" fontSize="8" fontWeight="600" textAnchor="middle" x="245" y="75">
                      eu-central
                    </text>
                    {/* Node: ap-southeast-hsa (365, 105) */}
                    <circle cx="365" cy="105" fill="#1c1c19" r="3.5" />
                    <circle cx="365" cy="105" fill="#a4f4bc" r="1.5" />
                    <text fill="#444748" fontFamily="IBM Plex Mono" fontSize="7.5" textAnchor="middle" x="365" y="120">
                      ap-southeast
                    </text>
                  </svg>
                </div>
                {/* Cluster Node Telemetry List */}
                <div className="space-y-space-xs">
                  {clusterNodes.map((node) => (
                    <div
                      key={node.id}
                      className="p-space-sm rounded bg-surface-container-low flex items-center justify-between font-mono text-label-sm"
                    >
                      <div>
                        <div className="flex items-center gap-space-xs">
                          <span className="w-2 h-2 rounded-full bg-on-tertiary-container"></span>
                          <span className="font-bold text-on-surface">{node.id}</span>
                          <span className="text-outline text-[11px] font-sans font-normal">
                            {node.location}
                          </span>
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">{node.detail}</div>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-on-surface">{node.p99}</span>{" "}
                        <span className="text-[10px] text-outline">P99</span>
                        <div className="text-[10px] text-on-tertiary-container font-semibold uppercase">
                          Healthy
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* MODULE E: Real-time Warning Alerts & Anomaly Feed */}
              <div className="bg-surface-container-lowest p-space-lg rounded shadow-sm flex flex-col flex-1">
                <div className="flex items-center justify-between pb-space-sm">
                  <div>
                    <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline block">
                      INGRESS AUDIT LOG // REAL-TIME TAIL
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-semibold">
                      Security &amp; Performance Stream
                    </h2>
                  </div>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary-fixed-dim opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary"></span>
                  </span>
                </div>
                {/* Monospace Terminal Log Container */}
                <div className="mt-space-xs font-mono text-label-sm space-y-space-sm bg-surface-container-low p-space-md rounded overflow-y-auto max-h-[300px]">
                  {logItems.map((item) => (
                    <div key={item.meta} className="p-space-xs rounded bg-surface-container-lowest shadow-sm">
                      <div className="flex items-center justify-between text-outline text-[10px] mb-1">
                        <span>{item.meta}</span>
                        <span className={`px-1 py-0.5 rounded font-bold text-[9px] ${item.tagClass}`}>
                          {item.tag}
                        </span>
                      </div>
                      <div className="text-on-surface text-[11px] leading-snug">{item.body}</div>
                      {item.footnote && (
                        <div className="mt-1 text-[10px] text-outline-variant font-mono">
                          {item.footnote}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {/* Tail Action Strip */}
                <div className="mt-space-sm pt-space-xs flex items-center justify-between font-label-sm text-label-sm">
                  <span className="text-outline font-mono">Showing 4 of 4,821 events</span>
                  <a className="font-semibold text-primary hover:underline flex items-center gap-1" href="#">
                    <span>View Full Audit Vault</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= BOTTOM COMPLIANCE & CRYPTOGRAPHIC TELEMETRY STRIP ================= */}
      <section className="w-full bg-surface-container-high">
        <div className="max-w-[1600px] mx-auto px-gutter-desktop py-space-md">
          <div className="flex flex-col md:flex-row items-center justify-between gap-space-sm font-label-sm text-label-sm text-on-surface-variant font-mono">
            <div className="flex items-center gap-space-sm flex-wrap">
              <span className="text-on-surface font-semibold">TypeSafe Guardrail Engine Telemetry</span>
              <span className="text-outline">•</span>
              <span>HIPAA Omnibus Rule § 164.312 Compliant</span>
              <span className="text-outline">•</span>
              <span>FIPS 140-3 Cryptographic Boundary Verified</span>
            </div>
            <div className="flex items-center gap-space-md text-outline">
              <span>SHA-256: 8f42..ce91</span>
              <span>NODE: us-east-vault-01</span>
              <span>STATUS: IMMUTABLE AUDIT ATTESTATION</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
