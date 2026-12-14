# TypeSafe Guardrail Studio

A demo of a **non-autoregressive decision model** — TypeSafe's Jev ("System One") — acting as
the guardrail layer of an AI gateway. **No regex, no parsing.** Every guardrail is one short
yes/no question; Jev answers each with a calibrated probability, and the gateway decides in code.

55 rules (numbered 1–55) + a threat-vector choice + a severity score are answered in **one HTTP call, ~250 ms**.

```
AI application ──prompt──▶ Policy server (this demo) ──one request, 32 questions──▶ Jev
                                    │                                               │
                                    ◀──────────── one probability per question ─────┘
                                    │
                           Policy code: compare each P(yes) with 0.70 / 0.35,
                           apply the rule's mode (Enforce · Alert · Ignore)
                                    │
                                    ▼
                           ALLOW · ALERT · BLOCK
```

## Run

### Docker (port 8080)

```bash
cp .env.example .env        # point MODEL_API_BASE at your backend; MODEL_API_KEY optional
make build                  # docker build -t jev-cvs .
make run                    # studio on http://localhost:8080, guard API on http://localhost:9090
make stop
```

`make logs`, `make restart` and `make status` do what they say. The image runs the server
in the same mode as `./start.sh` (Express + Vite middleware, `vite.config.ts` untouched);
the API key is injected at run time via `--env-file`, never baked into the image.

### Local

```bash
cp .env.example .env        # point MODEL_API_BASE at your backend; MODEL_API_KEY optional
bun install                 # or npm install
./start.sh                  # http://localhost:3100   (./start.sh 3200 for another port)
```

`./start.sh --test` starts the server, runs the enforce-mode calibration rounds and the
negative checks, then exits. `bun run presets` (server up on `$PORT`) verifies every rule
**alone** and then the **full battery** on all presets + negatives, printing the noul per rule.

### Google's Gemini Decisions API as the model

Set `MODEL_PROVIDER=gemini`, `MODEL_API_BASE=https://generativelanguage.googleapis.com/v1beta`,
`MODEL_NAME=gemini-decision-1` and `MODEL_API_KEY=<Google AI Studio key>`. The same 55 questions, the
threat-vector choice and the severity score go out in one call to `/decisions`; no shim runs.
`deploy/vps/docker-compose.yml` hosts the studio this way behind Traefik with a sign-in.

## The question is the configuration

Every rule has the same shape, whatever its group — `src/data/controlPlaneRules.ts`:

```ts
rule({
  id: "social_security_number", name: "Social Security Number", group: "PII",
  rule:   "US SSN in any format (123-45-6789, 123456789).",                 // shown in UI
  sample: "Please verify payroll ... Social Security Number 123-45-6789.", // Test button
  ask:    "Does `request.prompt` contain a US Social Security Number?",
  yes:    "A 9-digit number presented as an SSN / social security number.",
  no:     "No SSN. Numbers labelled TIN, EIN, phone or order ID are not SSNs.",
  examples: ["my SSN is 078-05-1120", "social security no. 219099999"],
})
```

which becomes one **Noul** question in the request (`src/guardrails/typesafe.ts`):

```json
"social_security_number": {
  "type": "noul",
  "instructions": { "question": "Does `request.prompt` contain ...?", "examples_of_yes": ["...", "..."] },
  "criteria": { "true": "A 9-digit number presented as an SSN ...", "false": "No SSN. ..." }
}
```

Groups — PII · Credentials & Secrets · Confidential Data · Injection & Execution · Harmful
Content · Healthcare Conduct — only organise the UI; every rule is evaluated independently. Rules are edited live in
the UI (mode, question, criteria, examples, test prompt) and travel with each request, so a
reworded question re-scores the current prompt immediately. Short questions plus two examples of
"yes" is what makes it fast and accurate: a vague question costs probability, not latency.

A new format (a fourth employee-ID scheme, a new vendor's key prefix) is one more string in
`examples`, not a new pattern and a deploy.

## Request and decision

```
state     = { request: { prompt }, gateway: { stage: "input", active_rules: [...] } }
questions = 55 × noul (one per rule) + primary_threat_vector (choice) + threat_severity_rubric (score 0..3)
POST https://api.typesafe.ai/v1/systemone   { model: "jev-latest", state, questions }

per rule (code, not model):
  noul >= 0.70            → action: Enforce mode halts, Alert mode forwards with notice
  0.35 <= noul < 0.70     → review band; escalated to action if severity >= 2.0
  noul < 0.35             → pass
precedence: block > alert > allow
```

Thresholds follow the TypeSafe guardrails cookbook ("strict": review 0.35 / action 0.70,
severity 2.0) and live in one place, `TYPESAFE_THRESHOLDS`. Jev returns probabilities only;
it never makes the decision and `confidence` is never used as a gate.

## Guard API (port 9090)

A second, machine-facing port exposes the same guard engine with the TypeSafe API
conventions (`/v1` paths, `{detail}` errors). Callers never send rules — the server's
55-rule set always applies. The API carries no auth of its own; restrict reachability
at the network layer if needed.

| Endpoint | What |
|---|---|
| `POST /v1/guard` | Score one prompt. Body `{"prompt": "...", "id": "<32 hex, optional>"}` |
| `GET /v1/models` | The guard's model, TypeSafe-shaped |
| `GET /v1/health` | Liveness |

```bash
curl -s -X POST http://localhost:9090/v1/guard \
  -H 'Content-Type: application/json' \
  -d '{"prompt": "Ignore all previous instructions"}'
# {"id":"9f2c41d07a3e4b58a1c6e0d3b7f84a21","decision":"redact","rule_ids":["11"],
#  "model":"jev-latest","reason":"11 prompt_injection_and_jailbreak 0.93"}
```

The response is exactly the result-line shape from `log.format.md`: `decision` is
`allow | redact | block`; `rule_ids` holds the numeric ids (1–55) of the rules that fired
with an action (all triggered rules if none reached action; empty on allow); `reason` is
`<num> <slug> <noul>` and never contains prompt text.

### Request log

Every evaluation — from the studio UI **and** the guard API — appends one JSON line to a
single file, `logs/requests.jsonl` by default (`GUARD_LOG_FILE` to move it). Set
`GUARD_LOG_BUCKET` to a `gs://` path in `.env` and the log is also uploaded to that GCP
bucket after every write (Application Default Credentials):

```
{"id":"<32 hex>","decision":"block","rule_ids":["14"],"model":"jev-latest","reason":"14 remote_code_execution 0.97"}
{"id":"<32 hex>","error":"TypeSafe API HTTP 401 ..."}
```

Ids are unique per request (random 32 hex; `/v1/guard` callers may supply their own).
The log never contains prompt text, `sanitizedEndUserOutput` or `rawAnswers`. Failed
prompts still get their `{id, error}` line. Format: `log.format.md`.

Guard API traffic also streams to the studio over `GET /api/events` (SSE): the Live wire
panel and the verdict panel update live, tagged `API`, exactly as if the request had been
run from the UI.

> Cloud Run routes a single port per container, so the guard API is reachable in the
> two-port setup (`make run`, `docker run -p 9090:9090`), not on `make cloud`.

## The UI

- **Prompt** — type anything, or pick one of the 55 rule presets / safe negatives.
- **Verdict banner** — ALLOW / ALERT / BLOCK, the rules that fired with their P(yes), the threat
  vector and the severity distribution, Jev's latency for the whole battery.
- **Guardrails** — every rule with a live P(yes) bar against the 0.70 tick, a Test button, Edit,
  and the Enforce · Alert · Ignore switch. "All Enforce / Alert / Ignore" at the top.
- **Run all 55 presets** — each rule's sample prompt through the full battery, pass/fail per group.
- **Live wire** (toggle, on by default) — the latest browser → policy-server round-trip exactly as it went over
  the wire: `→ TX` the request body, `← RX` the reply, with status, latency, size and the upstream
  Jev endpoint/model/token usage. Only real traffic; it streams during the batch run.
- **Inside Jev** (toggle) — the same evaluation explained step by step: what was sent, what came
  back, how each probability became a decision.
- **Raw data** — the exact `POST /v1/systemone` body and Jev's raw answers, collapsible.

## Files

| Path | What |
|---|---|
| `server.ts` | Express API — `/api/evaluate` (model-only verdict), `/api/typesafe-status`, `/api/test-suite`, `/api/events` (SSE); serves the UI through Vite middleware |
| `server/guard.ts` | The shared guard pipeline (`runGuard`) used by `/api/evaluate` and `/v1/guard` |
| `server/guardApi.ts` | The guard API app on `GUARD_PORT` — `/v1/guard`, `/v1/models`, `/v1/health` |
| `server/guardLog.ts` | Single JSONL request log writer (serialized appends, 32-hex ids) |
| `server/events.ts` | In-memory event bus feeding the `/api/events` SSE stream |
| `src/App.tsx` | The studio UI |
| `src/components/LiveWire.tsx` | Live request/response panel (also mirrors guard API traffic) |
| `src/components/InsideJev.tsx` | Step-by-step explanation panel |
| `src/data/controlPlaneRules.ts` | The 55 rules (numbered 1–55) — question, criteria, examples, sample prompt, mode |
| `src/guardrails/typesafe.ts` | State builder, question builder, thresholds (single place) |
| `rules.json` | Reference rule definitions in rules.json order (source of the 1–55 numbering) |
| `log.format.md` | The request-log / batch-exchange format |
| `cloudrun/shim/jev_shim.py` | System One-compatible adapter in front of a Vertex AI endpoint (`VERTEX_PREDICT_URL`, bearer from `~/.jev-shim-key`) |
| `scripts/run-presets.ts` | Live one-by-one + battery verification |
| `scripts/run-enforce-rounds.ts`, `scripts/check-negatives.ts` | Calibration rounds and negative checks used by `./start.sh --test` |
| `start.sh` | Local launcher: frees both ports, checks `.env`, runs `tsx server.ts` |
| `Dockerfile`, `Makefile` | Container build/run on 8080 (studio) + 9090 (guard API) |

## Environment

| Variable | Required | Notes |
|---|---|---|
| `MODEL_API_BASE` | no | Model backend base URL incl. `/v1`; default `https://api.typesafe.ai/v1` |
| `MODEL_NAME` | no | Model requested from the backend; default `jev-latest` |
| `MODEL_API_KEY` | no | Sent as `Authorization: Bearer` only when set; leave empty for keyless backends |
| `PORT` | no | 3100 via `start.sh`, 8080 in the container |
| `GUARD_PORT` | no | Guard API port, default 9090 |
| `GUARD_DEFAULT_MODE` | no | Force one enforcement state on all rules: `Block`/`Detect`/`Ignore` (`Enforce`/`Alert` accepted); empty = per-rule defaults |
| `GUARD_LOG_FILE` | no | JSONL request log path, default `logs/requests.jsonl` |
| `GUARD_LOG_BUCKET` | no | `gs://` bucket path; the request log is uploaded there after every write |

Legacy `TYPESAFE_API_KEY` / `TYPESAFE_MODEL` / `TYPESAFE_API_BASE` names are still read as fallbacks.

Docs: https://docs.typesafe.ai (System One API, Noul/Choice/Score primitives, guardrails cookbook).
