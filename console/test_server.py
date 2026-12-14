"""Tests for the console server. Run: python3 -m unittest discover -s deploy/gemini-demo/console

Nothing here reaches Konnect or the gateway: both calls are replaced by fakes.
"""
import json
import os
import unittest

os.environ.update({
    "KONNECT_TOKEN": "test-token",
    "AI_GATEWAY_ID": "gw-id",
    "GATEWAY_URL": "http://gateway.test/decisions/chat/completions",
    "GATEWAY_APIKEY": "test-key",
    "CONSOLE_USER": "marcus",
    "CONSOLE_PASSWORD": "pw",
})

import server  # noqa: E402  (needs the environment above)


def policy_with(modes):
    """A policy as Konnect returns it, with the given {rule_id: mode}; the rest in block."""
    questions, rules = {}, []
    for rid in server.ORDER:
        mode = modes.get(rid, "block")
        if mode == "ignore":
            continue
        questions[rid] = server.question_for(server.RULES[rid])
        if mode == "block":
            rules.append({"when": {"question": rid, "noul_gte": 0.7}, "action": "block"})
    return {"id": "p1", "name": "decision-guard", "type": "ai-jev-guard", "enabled": True,
            "config": {"provider": "gemini", "api_key": "{vault://x/y}", "questions": questions, "rules": rules}}


class FakeHeaders(dict):
    def items(self):
        return list(super().items())


class Catalog(unittest.TestCase):
    def test_has_the_55_rules_with_what_the_page_needs(self):
        self.assertEqual(55, len(server.ORDER))
        for rule in server.CATALOG["rules"]:
            for key in ("id", "name", "group", "sample", "instructions", "true", "false"):
                self.assertTrue(rule.get(key), "%s lacks %s" % (rule.get("id"), key))

    def test_rule_ids_survive_the_header_round_trip(self):
        # scores come back as X-Guard-<id> with "_" turned into "-"; an id with "-" could not be mapped back
        for rid in server.ORDER:
            self.assertNotIn("-", rid)
            self.assertRegex(rid, r"^[a-z0-9_]+$")


class Patched(unittest.TestCase):
    """Puts back whatever a test replaced in the server module."""
    NAMES = ("konnect", "http", "find_policy", "write_modes")

    def setUp(self):
        server.THRESHOLDS.clear()
        self.saved = {name: getattr(server, name) for name in self.NAMES}

    def tearDown(self):
        for name, fn in self.saved.items():
            setattr(server, name, fn)


class Modes(Patched):

    def test_reads_block_detect_and_ignore_from_the_policy(self):
        modes = server.read_modes(policy_with({"full_name": "detect", "credit_card_number": "ignore"}))
        self.assertEqual("detect", modes["full_name"]["mode"])
        self.assertEqual("ignore", modes["credit_card_number"]["mode"])
        self.assertEqual("block", modes["social_security_number"]["mode"])
        self.assertEqual(0.7, modes["social_security_number"]["threshold"])

    def test_write_keeps_the_rest_of_the_policy_and_drops_ignored_questions(self):
        sent = {}
        server.konnect = lambda method, path, body=None: sent.update(method=method, path=path, body=body) or body
        policy = policy_with({})
        modes = server.read_modes(policy)
        modes["full_name"]["mode"] = "detect"
        modes["credit_card_number"]["mode"] = "ignore"
        modes["social_security_number"]["threshold"] = 0.9
        server.write_modes(policy, modes)

        self.assertEqual(("PUT", "/policies/p1"), (sent["method"], sent["path"]))
        config = sent["body"]["config"]
        self.assertEqual("{vault://x/y}", config["api_key"])          # untouched
        self.assertEqual("gemini", config["provider"])
        self.assertNotIn("credit_card_number", config["questions"])   # ignored: not asked
        self.assertIn("full_name", config["questions"])               # detect: asked
        blockers = {r["when"]["question"]: r["when"]["noul_gte"] for r in config["rules"]}
        self.assertNotIn("full_name", blockers)                       # detect: never blocks
        self.assertNotIn("credit_card_number", blockers)
        self.assertEqual(0.9, blockers["social_security_number"])
        self.assertEqual(53, len(blockers))

    def test_refuses_to_turn_every_rule_off(self):
        server.konnect = lambda *a, **k: self.fail("must not reach Konnect")
        policy = policy_with({})
        modes = {rid: {"mode": "ignore", "threshold": 0.7} for rid in server.ORDER}
        with self.assertRaises(server.UpstreamError) as ctx:
            server.write_modes(policy, modes)
        self.assertEqual(400, ctx.exception.status)

    def test_apply_rejects_unknown_rule_mode_and_threshold(self):
        server.find_policy = lambda: policy_with({})
        server.write_modes = lambda *a, **k: self.fail("must not save")
        for bad in ({"id": "nope", "mode": "block"},
                    {"id": "full_name", "mode": "delete"},
                    {"id": "full_name", "threshold": 1.5}):
            with self.assertRaises(server.UpstreamError):
                server.apply_changes([bad])


class Evaluate(Patched):
    def fake(self, status, headers, doc):
        server.http = lambda *a, **k: (status, FakeHeaders(headers), json.dumps(doc).encode())

    def test_block_names_the_rule_and_maps_scores_back_to_rule_ids(self):
        self.fake(400, {"X-Guard-social-security-number": "0.98", "X-Guard-full-name": "0.4",
                        "X-Guard-Route": "x", "Content-Type": "application/json"},
                  {"message": "Blocked by guardrail: social_security_number"})
        out = server.evaluate("my SSN is 078-05-1120")
        self.assertEqual("block", out["decision"])
        self.assertEqual("social_security_number", out["blocked_by"])
        self.assertEqual({"social_security_number": 0.98, "full_name": 0.4}, out["scores"])

    def test_allow_carries_the_model_answer(self):
        self.fake(200, {"x-guard-full-name": "0.02"},
                  {"model": "kimi-k2.6", "choices": [{"message": {"content": "Paris"}}]})
        out = server.evaluate("capital of France?")
        self.assertEqual("allow", out["decision"])
        self.assertEqual("Paris", out["answer"])

    def test_a_400_that_is_not_ours_is_an_error_not_a_block(self):
        self.fake(400, {}, {"message": "ai-jev-guard: request could not be screened"})
        self.assertEqual("error", server.evaluate("x")["decision"])

    def test_decision_service_down_is_an_error(self):
        self.fake(503, {}, {"message": "ai-jev-guard: decision service unavailable"})
        out = server.evaluate("x")
        self.assertEqual("error", out["decision"])
        self.assertEqual(503, out["status"])


if __name__ == "__main__":
    unittest.main()
