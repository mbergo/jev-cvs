# Studio + guard API + Vertex AI shim (cvs-jv1) in one image. No TypeSafe.
#
# Cloud Run (dev), one service each:
#   gcloud run deploy jev-cvs-ui  --source . --project css-dev-cloud-sec-engg --region us-central1
#   gcloud run deploy jev-cvs-api --source . --project css-dev-cloud-sec-engg --region us-central1 --set-env-vars MODE=api
# Local: docker build -t jev-cvs . && docker run -p 8080:8080 -p 9090:9090 jev-cvs
#
# The app talks to the shim on 127.0.0.1:8765; the shim calls VERTEX_PREDICT_URL with the
# Cloud Run service account. TYPESAFE_API_KEY is only the shared app<->shim bearer secret.
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=development \
    PORT=8080 \
    GUARD_PORT=9090 \
    DISABLE_HMR=true \
    MODEL_API_BASE=http://127.0.0.1:8765/v1 \
    MODEL_NAME=cvs-jv1 \
    JEV_MODEL_NAME=cvs-jv1 \
    JEV_CONCURRENCY=100 \
    JEV_SHIM_KEY_FILE=/tmp/jev-shim-key \
    VERTEX_PREDICT_URL=https://us-central1-aiplatform.googleapis.com/v1/projects/css-dev-cloud-sec-engg/locations/us-central1/endpoints/1835600027955757056:predict

COPY cloudrun/shim/requirements.txt /srv/shim/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /srv/shim/requirements.txt
COPY cloudrun/shim/ /srv/shim/

WORKDIR /app
COPY package.json bun.lock ./
RUN npm install -g bun --no-audit --no-fund && bun install --frozen-lockfile
COPY . .

COPY cloudrun/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080 9090
ENTRYPOINT ["/entrypoint.sh"]
