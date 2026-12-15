# Guardrail Control Plane (console). Build with this folder as the context:
#   docker build -t guardrail-console console/
# Settings come from the environment (see README.md); nothing secret is in the image.
FROM python:3.12-slim
WORKDIR /app
COPY server.py index.html catalog.json ./
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --retries=5 \
  CMD ["python", "-c", "import urllib.request;urllib.request.urlopen('http://localhost:8080/healthz')"]
USER nobody
CMD ["python", "-I", "server.py"]
