# Prompt: deploy the guard API on Cloud Run

Cloud Run routes **one port per service**. The request log already supports a GCP
bucket destination natively: set `GUARD_LOG_BUCKET="gs://bucket/path"` in `.env` and
every write is uploaded there (Application Default Credentials — on Cloud Run, the
service account).

## Recommended — single service (keeps the studio's live UI mirror working)

> Make the guard API reachable on Cloud Run: mount the same /v1/guard, /v1/models and
> /v1/health routes on the main studio server (port 8080) as well, keeping the separate
> :9090 listener for docker/local. Extend `make cloud` to pass GUARD_LOG_BUCKET from
> .env as an env var and grant the Cloud Run service account
> roles/storage.objectAdmin on that bucket so the request log lands there. Then deploy
> with `make cloud` and give me the service URL plus a working curl example against
> /v1/guard.

## Alternative — dedicated guard service (isolates the machine API from the UI)

> Deploy the guard API as its own Cloud Run service. Add a GUARD_ONLY mode to the server
> so the container starts only the guard API listening on Cloud Run's $PORT, add a
> `make cloud-guard` target deploying a second service `jev-cvs-guard` from the same
> source with GUARD_ONLY=1, TYPESAFE_API_KEY from Secret Manager, and GUARD_LOG_BUCKET
> from .env with bucket write access for the service account. Deploy it and give me the
> URL + curl example. Note the studio UI won't mirror this service's traffic, since the
> SSE bus is in-process.

## Prerequisites (either way)

- `gcloud` authenticated and a project selected (`PROJECT=<id> make cloud` or
  `gcloud config set project <id>`)
- `GUARD_LOG_BUCKET` set in `.env` to an existing bucket path (see `.env.example`)
- The guard API has no auth of its own — decide whether the Cloud Run service may be
  public (`PUBLIC=1`, default) or IAM-gated (`PUBLIC=0`)
