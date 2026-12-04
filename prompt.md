# Prompt: deploy the guard API on Cloud Run

Cloud Run routes **one port per service** and its **filesystem is ephemeral** (no
persistent `logs/requests.jsonl`), so the prompt pre-decides how to handle both.

## Recommended — single service (keeps the studio's live UI mirror working)

> Make the guard API reachable on Cloud Run: mount the same /v1/guard, /v1/models and
> /v1/health routes on the main studio server (port 8080) as well, keeping the separate
> :9090 listener for docker/local. Since Cloud Run's disk is ephemeral, also emit each
> JSONL log line to stdout so Cloud Logging keeps the request log. Put GUARD_API_KEY in
> Secret Manager alongside TYPESAFE_API_KEY in `make cloud`. Then deploy with `make cloud`
> and give me the service URL plus a working curl example against /v1/guard.

## Alternative — dedicated guard service (isolates the machine API from the UI)

> Deploy the guard API as its own Cloud Run service. Add a GUARD_ONLY mode to the server
> so the container starts only the guard API listening on Cloud Run's $PORT, add a
> `make cloud-guard` target deploying a second service `jev-cvs-guard` from the same
> source with GUARD_ONLY=1 and both keys from Secret Manager, allow unauthenticated
> ingress (the bearer key is the auth), and emit JSONL log lines to stdout for Cloud
> Logging. Deploy it and give me the URL + curl example. Note the studio UI won't mirror
> this service's traffic, since the SSE bus is in-process.

## Prerequisites (either way)

- `gcloud` authenticated and a project selected (`PROJECT=<id> make cloud` or
  `gcloud config set project <id>`)
- A real `GUARD_API_KEY` value in `.env` — don't leave `/v1/guard` open on a public URL
