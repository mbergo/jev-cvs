import { useState } from "react";
import { Plus, Copy, Check, Webhook, ShieldCheck } from "lucide-react";

type KeyEnv = "PRODUCTION" | "STAGING" | "REVOKED";

interface ScopeState {
  name: string;
  active: boolean;
}

interface ApiKey {
  name: string;
  env: KeyEnv;
  envLabel: string;
  id: string;
  status: "ACTIVE" | "EXPIRING SOON" | "REVOKED";
  maskedSecret: string;
  scopes: ScopeState[];
  lastUsed?: string;
  rotatesIn?: string;
  rotatesInWarning?: boolean;
  revokedAt?: string;
}

interface WebhookEndpoint {
  url: string;
  health: string;
  maskedSecret: string;
  events: ScopeState[];
}

interface StatBox {
  label: string;
  value: string;
  valueClass: string;
}

const statBoxes: StatBox[] = [
  { label: "Active Keys", value: "4", valueClass: "text-on-surface" },
  { label: "Rotation Policy", value: "30 Days", valueClass: "text-on-surface" },
  { label: "HSM", value: "FIPS 140-3", valueClass: "text-on-tertiary-fixed-variant" },
];

const apiKeys: ApiKey[] = [
  {
    name: "prod-ehr-gateway-east",
    env: "PRODUCTION",
    envLabel: "PRODUCTION",
    id: "key_01J9X8M2P4Q7",
    status: "ACTIVE",
    maskedSecret: "ts_live_9942a8b9••••••••f18f",
    scopes: [
      { name: "evaluate:write", active: true },
      { name: "rules:admin", active: true },
      { name: "audit:export", active: false },
    ],
    lastUsed: "14s ago",
    rotatesIn: "18d 04h",
  },
  {
    name: "staging-clinical-eval",
    env: "STAGING",
    envLabel: "STAGING",
    id: "key_01J8K3N9W2R5",
    status: "EXPIRING SOON",
    maskedSecret: "ts_test_4410c7e2••••••••9a04",
    scopes: [
      { name: "evaluate:write", active: true },
      { name: "rules:admin", active: false },
      { name: "audit:export", active: true },
    ],
    lastUsed: "2h ago",
    rotatesIn: "2d 11h",
    rotatesInWarning: true,
  },
  {
    name: "ci-regression-runner",
    env: "STAGING",
    envLabel: "STAGING",
    id: "key_01J7P2L5V8M1",
    status: "ACTIVE",
    maskedSecret: "ts_test_7721b9d4••••••••3c12",
    scopes: [
      { name: "evaluate:write", active: true },
      { name: "rules:admin", active: false },
      { name: "audit:export", active: false },
    ],
    lastUsed: "6m ago",
    rotatesIn: "24d 19h",
  },
  {
    name: "legacy-audit-readonly",
    env: "REVOKED",
    envLabel: "PRODUCTION",
    id: "key_01J2M9Q4T1X0",
    status: "REVOKED",
    maskedSecret: "ts_live_1084f2a1••••••••7e90",
    scopes: [
      { name: "evaluate:write", active: false },
      { name: "rules:admin", active: false },
      { name: "audit:export", active: false },
    ],
    revokedAt: "2025-01-12 09:14 UTC",
  },
];

const webhooks: WebhookEndpoint[] = [
  {
    url: "https://siem.hospital-corp.internal/v1/guardrail-events",
    health: "200 OK • 99.98%",
    maskedSecret: "whsec_8f42ce91••••••••3b10",
    events: [
      { name: "BLOCK_TRIGGERED", active: true },
      { name: "ALERT_THRESHOLD", active: true },
      { name: "KEY_ROTATED", active: false },
    ],
  },
  {
    url: "https://alert-bridge.health.org/hooks/critical-phi",
    health: "200 OK • 99.94%",
    maskedSecret: "whsec_3d91a04f••••••••8e22",
    events: [
      { name: "BLOCK_TRIGGERED", active: true },
      { name: "ALERT_THRESHOLD", active: false },
      { name: "KEY_ROTATED", active: true },
    ],
  },
];

const filters = ["ALL", "PRODUCTION", "STAGING", "REVOKED"] as const;
const intervals = ["30 Days", "60 Days", "90 Days"] as const;

function ScopeToggle({ scope }: { scope: ScopeState }) {
  const [active, setActive] = useState(scope.active);
  return (
    <button
      className="scope-toggle bg-surface-container-low rounded px-space-sm py-space-xs flex items-center justify-between gap-space-xs"
      type="button"
      onClick={() => setActive(!active)}
    >
      <span
        className={`font-label-sm text-label-sm truncate ${active ? "text-on-surface" : "text-on-surface-variant"}`}
      >
        {scope.name}
      </span>
      <span
        className={`toggle-dot w-3.5 h-3.5 rounded-sm flex items-center justify-center ${
          active ? "bg-primary text-on-primary" : "bg-surface-container-highest text-transparent"
        }`}
      >
        <Check className="w-2.5 h-2.5" />
      </span>
    </button>
  );
}

function EventToggle({ event }: { event: ScopeState }) {
  const [active, setActive] = useState(event.active);
  return (
    <button
      className="scope-toggle bg-surface-container-low rounded px-space-sm py-1 flex items-center gap-space-xs"
      type="button"
      onClick={() => setActive(!active)}
    >
      <span
        className={`font-label-sm text-label-sm ${active ? "text-on-surface" : "text-on-surface-variant"}`}
      >
        {event.name}
      </span>
      <span
        className={`toggle-dot w-3.5 h-3.5 rounded-sm flex items-center justify-center ${
          active ? "bg-primary text-on-primary" : "bg-surface-container-highest text-transparent"
        }`}
      >
        <Check className="w-2.5 h-2.5" />
      </span>
    </button>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="copy-btn font-label-sm text-label-sm text-on-surface-variant hover:text-on-surface flex items-center gap-space-xs shrink-0 px-space-sm py-1 rounded bg-surface-container-lowest shadow-sm"
      type="button"
      onClick={() => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(value).catch(() => {});
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
    >
      <Copy className="w-3.5 h-3.5" />
      <span>{copied ? "COPIED" : "COPY"}</span>
    </button>
  );
}

const statusBadgeClasses: Record<ApiKey["status"], string> = {
  ACTIVE: "bg-tertiary-fixed/40 text-on-tertiary-fixed-variant",
  "EXPIRING SOON": "bg-secondary-fixed/60 text-on-secondary-fixed-variant",
  REVOKED: "bg-error-container text-on-error-container",
};

export default function ApiKeys() {
  const [filter, setFilter] = useState<(typeof filters)[number]>("ALL");
  const [interval, setInterval_] = useState<(typeof intervals)[number]>("30 Days");
  const [gracePeriod, setGracePeriod] = useState(true);

  const visibleKeys = apiKeys.filter((k) => filter === "ALL" || k.env === filter);

  return (
    <div className="flex flex-col w-full">
      <div className="w-full max-w-[1600px] mx-auto px-gutter-desktop py-space-xl flex flex-col gap-space-xl">
        {/* Page Header */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-lg">
          <div className="flex flex-col gap-space-sm min-w-0">
            <div className="flex items-center gap-space-sm">
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-widest">
                REGISTRY 04 // CRYPTOGRAPHIC CREDENTIALS &amp; WEBHOOKS
              </span>
            </div>
            <h1 className="font-headline-xl text-headline-xl text-on-surface">
              API Keys &amp; Gateway Settings
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl">
              Manage HIPAA-compliant gateway authentication tokens, HMAC-SHA256 webhook signing
              secrets, and automated FIPS 140-3 key rotation schedules across clinical
              environments.
            </p>
          </div>
          {/* Right-Aligned Summary Stat Boxes */}
          <div className="grid grid-cols-3 gap-space-md shrink-0">
            {statBoxes.map((stat) => (
              <div
                key={stat.label}
                className="bg-surface-container-lowest shadow-sm rounded-lg px-space-lg py-space-md flex flex-col gap-space-xs"
              >
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  {stat.label}
                </span>
                <span className={`font-headline-lg text-headline-lg ${stat.valueClass}`}>
                  {stat.label === "Rotation Policy" ? interval : stat.value}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Gateway API Keys Section */}
        <section className="flex flex-col gap-space-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
            <div className="flex flex-col gap-space-xs">
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                01 // GATEWAY AUTHENTICATION
              </span>
              <h2 className="font-headline-md text-headline-md text-on-surface">
                Gateway API Keys
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-space-md">
              {/* Filter Bar */}
              <div className="flex items-center bg-surface-container p-space-xs rounded-lg gap-space-xs">
                {filters.map((f) => (
                  <button
                    key={f}
                    className={`filter-btn font-label-sm text-label-sm px-space-md py-1.5 rounded transition-colors uppercase ${
                      filter === f
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => setFilter(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {/* Primary Action */}
              <button
                className="font-body-md text-body-md font-medium bg-primary text-on-primary px-space-lg py-2 rounded-lg shadow-sm hover:bg-primary-container transition-colors flex items-center gap-space-xs"
                type="button"
              >
                <Plus className="w-4 h-4" />
                <span>Generate New API Key</span>
              </button>
            </div>
          </div>

          {/* API Key Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
            {visibleKeys.map((key) => (
              <article
                key={key.id}
                className={`api-key-card bg-surface-container-lowest shadow-sm rounded-lg p-space-lg flex flex-col gap-space-lg ${
                  key.status === "REVOKED"
                    ? "opacity-80"
                    : "transition-transform duration-200 hover:-translate-y-0.5"
                }`}
              >
                <div className="flex items-start justify-between gap-space-md">
                  <div className="flex flex-col gap-space-xs min-w-0">
                    <div className="flex items-center gap-space-sm">
                      <h3 className="font-headline-sm text-headline-sm text-on-surface truncate">
                        {key.name}
                      </h3>
                      <span className="font-label-sm text-label-sm px-space-sm py-0.5 rounded bg-surface-container text-on-surface-variant uppercase">
                        {key.envLabel}
                      </span>
                    </div>
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                      ID: {key.id}
                    </span>
                  </div>
                  <span
                    className={`font-label-sm text-label-sm px-space-sm py-1 rounded uppercase shrink-0 ${statusBadgeClasses[key.status]}`}
                  >
                    {key.status}
                  </span>
                </div>

                {/* Masked Secret Identifier */}
                <div className="bg-surface-container-low rounded-lg px-space-md py-space-sm flex items-center justify-between gap-space-md">
                  {key.status === "REVOKED" ? (
                    <>
                      <code className="font-label-md text-label-md text-on-surface-variant line-through truncate">
                        {key.maskedSecret}
                      </code>
                      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                        DISABLED
                      </span>
                    </>
                  ) : (
                    <>
                      <code className="font-label-md text-label-md text-on-surface truncate">
                        {key.maskedSecret}
                      </code>
                      <CopyButton value={key.maskedSecret} />
                    </>
                  )}
                </div>

                {/* Scope Toggles */}
                <div className="flex flex-col gap-space-sm">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    Authorized Scopes
                  </span>
                  <div className="grid grid-cols-3 gap-space-sm">
                    {key.status === "REVOKED"
                      ? key.scopes.map((scope) => (
                          <div
                            key={scope.name}
                            className="bg-surface-container-low rounded px-space-sm py-space-xs flex items-center justify-between gap-space-xs"
                          >
                            <span className="font-label-sm text-label-sm text-on-surface-variant truncate">
                              {scope.name}
                            </span>
                            <span className="w-3.5 h-3.5 rounded-sm bg-surface-container-highest"></span>
                          </div>
                        ))
                      : key.scopes.map((scope) => (
                          <ScopeToggle key={scope.name} scope={scope} />
                        ))}
                  </div>
                </div>

                {/* Metadata & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-space-md pt-space-xs">
                  {key.status === "REVOKED" ? (
                    <>
                      <div className="flex items-center gap-space-md font-label-sm text-label-sm text-on-surface-variant">
                        <span>
                          Revoked:{" "}
                          <strong className="text-on-surface font-medium">{key.revokedAt}</strong>
                        </span>
                      </div>
                      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                        ARCHIVED RECORD
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-space-md font-label-sm text-label-sm text-on-surface-variant">
                        <span>
                          Last used:{" "}
                          <strong className="text-on-surface font-medium">{key.lastUsed}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          Rotates in:{" "}
                          <strong
                            className={`font-medium ${key.rotatesInWarning ? "text-secondary" : "text-on-surface"}`}
                          >
                            {key.rotatesIn}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-space-sm">
                        <button
                          className="rotate-key-btn font-label-sm text-label-sm px-space-md py-1.5 rounded bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors uppercase"
                          type="button"
                        >
                          Rotate Key
                        </button>
                        <button
                          className="revoke-key-btn font-label-sm text-label-sm px-space-md py-1.5 rounded bg-error-container/50 text-error hover:bg-error hover:text-on-error transition-colors uppercase"
                          type="button"
                        >
                          Revoke
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Asymmetric Lower Split: Webhooks (8 cols) + Rotation Policy (4 cols) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-start">
          {/* Webhook Endpoints & Signing Secrets (8 columns) */}
          <div className="lg:col-span-8 flex flex-col gap-space-lg">
            <div className="flex flex-col gap-space-xs">
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                02 // EVENT DISPATCH &amp; HMAC VERIFICATION
              </span>
              <h2 className="font-headline-md text-headline-md text-on-surface">
                Webhook Endpoints &amp; Signing Secrets
              </h2>
            </div>
            <div className="flex flex-col gap-space-lg">
              {webhooks.map((hook) => (
                <article
                  key={hook.url}
                  className="bg-surface-container-lowest shadow-sm rounded-lg p-space-lg flex flex-col gap-space-md"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
                    <div className="flex items-center gap-space-sm min-w-0">
                      <Webhook className="w-[18px] h-[18px] text-on-surface-variant shrink-0" />
                      <code className="font-label-md text-label-md text-on-surface truncate">
                        {hook.url}
                      </code>
                    </div>
                    <span className="font-label-sm text-label-sm px-space-sm py-1 rounded bg-tertiary-fixed/40 text-on-tertiary-fixed-variant uppercase shrink-0">
                      {hook.health}
                    </span>
                  </div>

                  {/* HMAC-SHA256 Signing Secret */}
                  <div className="bg-surface-container-low rounded-lg px-space-md py-space-sm flex flex-wrap items-center justify-between gap-space-md">
                    <div className="flex items-center gap-space-sm min-w-0">
                      <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                        HMAC-SHA256:
                      </span>
                      <code className="font-label-md text-label-md text-on-surface truncate">
                        {hook.maskedSecret}
                      </code>
                    </div>
                    <div className="flex items-center gap-space-xs shrink-0">
                      <CopyButton value={hook.maskedSecret} />
                      <button
                        className="rotate-key-btn font-label-sm text-label-sm text-on-surface-variant hover:text-on-surface px-space-sm py-1 rounded bg-surface-container-lowest shadow-sm uppercase"
                        type="button"
                      >
                        Rotate
                      </button>
                    </div>
                  </div>

                  {/* Event Subscription Toggles & Test Action */}
                  <div className="flex flex-wrap items-center justify-between gap-space-md pt-space-xs">
                    <div className="flex flex-wrap items-center gap-space-sm">
                      {hook.events.map((event) => (
                        <EventToggle key={event.name} event={event} />
                      ))}
                    </div>
                    <button
                      className="test-endpoint-btn font-label-sm text-label-sm px-space-md py-1.5 rounded bg-surface-container text-on-surface hover:bg-primary hover:text-on-primary transition-colors uppercase"
                      type="button"
                    >
                      Test Endpoint
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Cryptographic Token Rotation Policy (4 columns) */}
          <div className="lg:col-span-4 flex flex-col gap-space-lg">
            <div className="flex flex-col gap-space-xs">
              <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                03 // GOVERNANCE &amp; HSM
              </span>
              <h2 className="font-headline-md text-headline-md text-on-surface">
                Cryptographic Token Rotation Policy
              </h2>
            </div>
            <article className="bg-surface-container-lowest shadow-sm rounded-lg p-space-lg flex flex-col gap-space-lg">
              {/* Auto-Rotation Interval Segmented Control */}
              <div className="flex flex-col gap-space-sm">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                  Auto-Rotation Interval
                </span>
                <div className="grid grid-cols-3 bg-surface-container p-space-xs rounded-lg gap-space-xs">
                  {intervals.map((i) => (
                    <button
                      key={i}
                      className={`interval-btn font-label-sm text-label-sm py-1.5 rounded transition-colors ${
                        interval === i
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                      type="button"
                      onClick={() => setInterval_(i)}
                    >
                      {i}
                    </button>
                  ))}
                </div>
              </div>

              {/* 24-Hour Overlap Grace Period Toggle */}
              <div className="bg-surface-container-low rounded-lg p-space-md flex items-center justify-between gap-space-md">
                <div className="flex flex-col gap-space-xs">
                  <span className="font-body-md text-body-md font-medium text-on-surface">
                    24-Hour Overlap Grace Period
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    Keep retiring secret valid for 24h post-rotation
                  </span>
                </div>
                <button
                  className={`w-10 h-5 rounded-full p-0.5 flex items-center transition-all shrink-0 ${
                    gracePeriod ? "bg-primary justify-end" : "bg-surface-container-highest justify-start"
                  }`}
                  type="button"
                  onClick={() => setGracePeriod(!gracePeriod)}
                >
                  <span className="w-4 h-4 rounded-full bg-on-primary"></span>
                </button>
              </div>

              {/* Inline SVG Token Verification Telemetry */}
              <div className="flex flex-col gap-space-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase">
                    30-Day Token Verification Volume
                  </span>
                  <span className="font-label-sm text-label-sm text-on-tertiary-fixed-variant">
                    99.998% VALID
                  </span>
                </div>
                <div className="bg-surface-container-low rounded-lg p-space-sm text-on-tertiary-fixed-variant">
                  <svg
                    className="w-full h-12"
                    fill="none"
                    viewBox="0 0 280 48"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M0 38 L20 34 L40 36 L60 28 L80 30 L100 22 L120 25 L140 16 L160 19 L180 12 L200 15 L220 9 L240 11 L260 6 L280 8"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                    <circle cx="280" cy="8" fill="currentColor" r="3" />
                  </svg>
                </div>
              </div>

              {/* FIPS 140-3 HSM Attestation Footer */}
              <div className="bg-surface-container-low rounded-lg p-space-md flex items-start gap-space-sm">
                <ShieldCheck className="w-[18px] h-[18px] text-on-tertiary-fixed-variant shrink-0" />
                <div className="flex flex-col gap-space-xs">
                  <span className="font-label-sm text-label-sm text-on-surface uppercase">
                    FIPS 140-3 Level 3 HSM Attestation
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    All root signing keys are generated and sealed inside us-east-vault-01 hardware
                    modules.
                  </span>
                </div>
              </div>
            </article>
          </div>
        </section>
      </div>
    </div>
  );
}
