# Guardrail Control Plane (console)

The page designed in Stitch (`../stitch_ai_guardrail_control_plane/`, screen
`control_plane_guardrail_rules`), wired to real data: it switches each of the 55 guardrails between
Block, Detect and Ignore in the `ai-jev-guard` policy of a Konnect AI Gateway and sends prompts through
the gateway, where the Gemini Decisions API answers.

| File | What it is |
|---|---|
| `index.html` | the page |
| `server.py` | the server, standard library only: reads and writes the policy through the Konnect API, forwards prompts to the gateway |
| `catalog.json` | the 55 guardrails, each with one prompt written to trip it, plus 28 harmless prompts |
| `test_server.py` | `python3 -m unittest test_server` |
| `docker-compose.yml` | runs it behind the host's Traefik; three secret files go in `CONSOLE_SECRETS_DIR` (default `./secrets`) |

Only the Control Plane screen is live. The other Stitch screens (Monitoring, Runs, Prompts, Logs) need
stored history, which does not exist yet.

The Kong plugin and the Konnect setup are in `mbergo/kong-eyes` (`kong/plugins/ai-jev-guard`,
`docs/konnect-ai-gateway.md`).
