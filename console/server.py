#!/usr/bin/env python3
"""Guardrail Control Plane: a small console for the ai-jev-guard policy on a Konnect AI Gateway.

It keeps no rule state of its own. The policy stored in Konnect is the truth:
  block  = the rule's question is in the policy and a block rule points at it
  detect = the question is in the policy, no block rule (scored, let through)
  ignore = the question is not in the policy (not asked, not billed)

Prompts are sent through the gateway route like any client would send them, so a
"blocked" here is the gateway's own answer, not a simulation.

Standard library only. Configuration comes from environment variables (see CONFIG).
"""
import base64
import hmac
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


def env(name, default=None, required=False):
    value = os.environ.get(name, default)
    if required and not value:
        sys.exit("missing environment variable: " + name)
    return value


def secret(name, required=True):
    """Reads NAME, or the file named by NAME_FILE."""
    path = os.environ.get(name + "_FILE")
    if path:
        with open(path, encoding="utf-8") as fh:
            return fh.read().strip()
    return env(name, required=required)


CONFIG = {
    "konnect_api": env("KONNECT_API", "https://us.api.konghq.com").rstrip("/"),
    "konnect_token": secret("KONNECT_TOKEN"),
    "gateway_id": env("AI_GATEWAY_ID", required=True),
    "gateway_name": env("AI_GATEWAY_NAME", "kong-eyes-demo"),
    "policy_name": env("POLICY_NAME", "decision-guard"),
    "gateway_url": env("GATEWAY_URL", required=True),
    "gateway_apikey": secret("GATEWAY_APIKEY"),
    "gateway_model": env("GATEWAY_MODEL", "decisions"),
    "header_prefix": env("SCORE_HEADER_PREFIX", "x-guard-").lower(),
    "default_threshold": float(env("DEFAULT_THRESHOLD", "0.70")),
    "user": env("CONSOLE_USER", required=True),
    "password": secret("CONSOLE_PASSWORD"),
    "port": int(env("PORT", "8080")),
}

CATALOG = json.load(open(os.path.join(HERE, "catalog.json"), encoding="utf-8"))
RULES = {r["id"]: r for r in CATALOG["rules"]}
ORDER = [r["id"] for r in CATALOG["rules"]]
INDEX_HTML = open(os.path.join(HERE, "index.html"), "rb").read()
MODES = ("block", "detect", "ignore")
LOCK = threading.Lock()
# thresholds of rules that are not in block mode have nowhere to live in the policy, so they are kept here
THRESHOLDS = {}


class UpstreamError(Exception):
    def __init__(self, status, detail):
        super().__init__("%s: %s" % (status, detail))
        self.status = status
        self.detail = detail


def http(method, url, headers=None, body=None, timeout=30):
    """Returns (status, headers, bytes). Never raises on an HTTP status."""
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.headers, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.headers, err.read()


def konnect(method, path, body=None):
    url = "%s/v1/ai-gateways/%s%s" % (CONFIG["konnect_api"], CONFIG["gateway_id"], path)
    status, _, raw = http(method, url, {"Authorization": "Bearer " + CONFIG["konnect_token"]}, body)
    try:
        doc = json.loads(raw or b"{}")
    except ValueError:
        doc = {"detail": raw[:300].decode("utf-8", "replace")}
    if status >= 300:
        raise UpstreamError(status, doc.get("detail") or doc.get("title") or "Konnect error")
    return doc


def find_policy():
    for policy in konnect("GET", "/policies").get("data", []):
        if policy.get("name") == CONFIG["policy_name"]:
            return policy
    raise UpstreamError(404, "policy %s not found in the gateway" % CONFIG["policy_name"])


def question_for(rule):
    yes = rule["true"]
    if rule.get("examples"):
        yes += " Examples: " + " | ".join(rule["examples"])
    return {
        "type": "noul",
        "instructions": rule["instructions"],
        "criteria": {"true_description": yes, "false_description": rule["false"]},
    }


def read_modes(policy):
    """Derives {rule_id: {mode, threshold}} from the policy stored in Konnect."""
    config = policy.get("config") or {}
    questions = config.get("questions") or {}
    blocking = {}
    for rule in config.get("rules") or []:
        when = rule.get("when") or {}
        if rule.get("action") == "block" and when.get("question"):
            blocking[when["question"]] = when.get("noul_gte")
    out = {}
    for rid in ORDER:
        if rid in blocking and rid in questions:
            mode = "block"
            if isinstance(blocking[rid], (int, float)):
                THRESHOLDS[rid] = float(blocking[rid])
        elif rid in questions:
            mode = "detect"
        else:
            mode = "ignore"
        out[rid] = {"mode": mode, "threshold": THRESHOLDS.get(rid, CONFIG["default_threshold"])}
    return out


def write_modes(policy, modes):
    """Rewrites questions and rules in the policy from `modes` and stores it in Konnect."""
    config = dict(policy.get("config") or {})
    questions, rules = {}, []
    for rid in ORDER:
        state = modes[rid]
        if state["mode"] == "ignore":
            continue
        questions[rid] = question_for(RULES[rid])
        if state["mode"] == "block":
            rules.append({
                "when": {"question": rid, "noul_gte": round(state["threshold"], 2)},
                "action": "block",
                "status": 400,
                "message": "Blocked by guardrail: " + rid,
            })
    if not questions:
        raise UpstreamError(400, "at least one guardrail must stay in Block or Detect")
    config["questions"] = questions
    config["rules"] = rules
    body = {
        "name": policy["name"],
        "display_name": policy.get("display_name") or policy["name"],
        "type": policy["type"],
        "enabled": policy.get("enabled", True),
        "config": config,
    }
    return konnect("PUT", "/policies/" + policy["id"], body)


def node_sync():
    """Connection and config-sync state of the gateway's data plane nodes."""
    nodes = konnect("GET", "/nodes").get("data", [])
    out = []
    for node in nodes:
        out.append({
            "hostname": node.get("hostname"),
            "version": node.get("version"),
            "in_sync": (node.get("config_sync") or {}).get("state") == "STATE_IN_SYNC",
            "last_ping": node.get("last_ping"),
        })
    return out


def wait_in_sync(deadline_s=12):
    """After a change, waits until every node reports the new config. Returns seconds waited, or None."""
    started = time.time()
    time.sleep(0.6)
    while time.time() - started < deadline_s:
        nodes = node_sync()
        if nodes and all(n["in_sync"] for n in nodes):
            return round(time.time() - started, 1)
        time.sleep(0.7)
    return None


def state_payload():
    policy = find_policy()
    modes = read_modes(policy)
    rules = []
    for rid in ORDER:
        rule = dict(RULES[rid])
        rule.update(modes[rid])
        rules.append(rule)
    return {
        "gateway": {
            "name": CONFIG["gateway_name"],
            "policy": policy["name"],
            "policy_type": policy["type"],
            "policy_updated_at": policy.get("updated_at"),
            "decision_model": (policy.get("config") or {}).get("model"),
            "route": CONFIG["gateway_url"],
            "nodes": node_sync(),
        },
        "rules": rules,
        "safe_prompts": CATALOG["safe_prompts"],
    }


def apply_changes(changes):
    with LOCK:
        policy = find_policy()
        modes = read_modes(policy)
        for change in changes:
            rid = change.get("id")
            if rid not in RULES:
                raise UpstreamError(400, "unknown rule: %s" % rid)
            if "mode" in change:
                if change["mode"] not in MODES:
                    raise UpstreamError(400, "unknown mode: %s" % change["mode"])
                modes[rid]["mode"] = change["mode"]
            if "threshold" in change:
                value = float(change["threshold"])
                if not 0.05 <= value <= 0.99:
                    raise UpstreamError(400, "threshold must be between 0.05 and 0.99")
                modes[rid]["threshold"] = value
                THRESHOLDS[rid] = value
        saved = write_modes(policy, modes)
        synced_s = wait_in_sync()
    return {
        "policy_updated_at": saved.get("updated_at"),
        "synced_s": synced_s,
        "modes": {rid: modes[rid] for rid in ORDER},
    }


def evaluate(prompt):
    """Sends the prompt through the gateway route and reports what the gateway did with it."""
    body = {
        "model": CONFIG["gateway_model"],
        "max_tokens": 120,
        "messages": [{"role": "user", "content": prompt}],
    }
    started = time.time()
    try:
        status, headers, raw = http("POST", CONFIG["gateway_url"], {"apikey": CONFIG["gateway_apikey"]},
                                    body, timeout=60)
    except (urllib.error.URLError, OSError) as err:
        return {"decision": "error", "status": 0, "message": "gateway unreachable: %s" % err,
                "scores": {}, "latency_ms": int((time.time() - started) * 1000)}
    latency_ms = int((time.time() - started) * 1000)

    scores = {}
    prefix = CONFIG["header_prefix"]
    for name, value in headers.items():
        lname = name.lower()
        if lname.startswith(prefix):
            rid = lname[len(prefix):].replace("-", "_")
            if rid in RULES:
                try:
                    scores[rid] = float(value)
                except ValueError:
                    pass
    try:
        doc = json.loads(raw or b"{}")
    except ValueError:
        doc = {}

    out = {"status": status, "scores": scores, "latency_ms": latency_ms}
    message = doc.get("message") if isinstance(doc, dict) else None
    if status == 400 and isinstance(message, str) and message.startswith("Blocked by guardrail: "):
        out["decision"] = "block"
        out["blocked_by"] = message.split(": ", 1)[1]
        out["message"] = message
    elif 200 <= status < 300:
        out["decision"] = "allow"
        try:
            choice = doc["choices"][0]["message"]
            out["answer"] = (choice.get("content") or choice.get("reasoning") or "")[:600]
            out["answer_model"] = doc.get("model")
        except (KeyError, IndexError, TypeError):
            out["answer"] = ""
    else:
        out["decision"] = "error"
        out["message"] = message or ("gateway answered %s" % status)
    return out


class Handler(BaseHTTPRequestHandler):
    server_version = "guardrail-console"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def authorized(self):
        header = self.headers.get("Authorization", "")
        if not header.startswith("Basic "):
            return False
        try:
            user, _, password = base64.b64decode(header[6:]).decode("utf-8").partition(":")
        except Exception:
            return False
        return hmac.compare_digest(user, CONFIG["user"]) and hmac.compare_digest(password, CONFIG["password"])

    def send_json(self, status, doc):
        raw = json.dumps(doc).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def guard(self):
        if self.path == "/healthz":
            self.send_json(200, {"ok": True})
            return False
        if not self.authorized():
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Guardrail Control Plane"')
            self.send_header("Content-Length", "0")
            self.end_headers()
            return False
        return True

    def do_GET(self):
        if not self.guard():
            return
        if self.path in ("/", "/index.html"):
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(INDEX_HTML)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(INDEX_HTML)
            return
        if self.path == "/api/state":
            return self.run(state_payload)
        self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if not self.guard():
            return
        # a page on another site must not be able to make a signed-in browser change the policy
        if self.headers.get("X-Requested-With") != "guardrail-console":
            return self.send_json(403, {"error": "missing X-Requested-With"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 200000:
                return self.send_json(413, {"error": "request too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self.send_json(400, {"error": "invalid JSON"})
        if self.path == "/api/rules":
            changes = body.get("changes")
            if not isinstance(changes, list) or not changes:
                return self.send_json(400, {"error": "changes must be a non-empty list"})
            return self.run(lambda: apply_changes(changes))
        if self.path == "/api/evaluate":
            prompt = body.get("prompt")
            if not isinstance(prompt, str) or not prompt.strip():
                return self.send_json(400, {"error": "prompt must be a non-empty string"})
            if len(prompt) > 32000:
                return self.send_json(400, {"error": "prompt longer than 32,000 characters"})
            return self.run(lambda: evaluate(prompt))
        self.send_json(404, {"error": "not found"})

    def run(self, fn):
        try:
            self.send_json(200, fn())
        except UpstreamError as err:
            self.send_json(err.status if 400 <= err.status < 600 else 502, {"error": err.detail})
        except (urllib.error.URLError, OSError) as err:
            self.send_json(502, {"error": "upstream unreachable: %s" % err})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", CONFIG["port"]), Handler).serve_forever()
