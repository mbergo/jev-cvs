/**
 * Gateway mode: the pure parts that turn the screen's rules into the gateway policy and read the
 * gateway's reply. No network.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_CONTROL_PLANE_RULES, type ControlPlaneRule } from "../src/data/controlPlaneRules";
import {
  dataPlaneHas,
  outcomeFromReply,
  policyConfigFromRules,
  questionForRule,
  rulesFromPolicy,
  scoresFromHeaders,
} from "./gateway";

const withMode = (mode: ControlPlaneRule["mode"]) => INITIAL_CONTROL_PLANE_RULES.map((r) => ({ ...r, mode }));
const IDS = INITIAL_CONTROL_PLANE_RULES.map((r) => r.id);

test("55 rules in Enforce become 55 questions and 55 block rules, and the rest of the policy is kept", () => {
  const config = policyConfigFromRules(withMode("Block"), { model: "gemini-decision-1", provider: "gemini" });
  assert.equal(Object.keys(config.questions ?? {}).length, 55);
  assert.equal(config.rules?.length, 55);
  assert.equal(config.model, "gemini-decision-1");
  assert.equal(config.provider, "gemini");
  assert.deepEqual(config.rules?.[0], {
    when: { question: IDS[0], noul_gte: 0.7 },
    action: "block",
    status: 400,
    message: "Blocked by guardrail: " + IDS[0],
  });
});

test("Alert keeps the question and lets through with a tag rule; Ignore drops the question", () => {
  const rules = withMode("Block").map((r, i) => ({ ...r, mode: i === 0 ? "Detect" as const : i === 1 ? "Ignore" as const : r.mode }));
  const config = policyConfigFromRules(rules, {});
  assert.ok(config.questions?.[IDS[0]]);
  assert.deepEqual(config.rules?.filter((r) => r.when?.question === IDS[0]), [
    { when: { question: IDS[0], noul_gte: 0.7 }, action: "tag" },
  ]);
  assert.equal(config.questions?.[IDS[1]], undefined);
  assert.equal(config.rules?.some((r) => r.when?.question === IDS[1]), false);
  assert.equal(Object.keys(config.questions ?? {}).length, 54);
  assert.equal(config.rules?.length, 54);
});

test("every block rule comes before every tag rule, so a flag never hides a block", () => {
  // the gateway acts on the first rule that matches
  const rules = withMode("Block").map((r, i) => ({ ...r, mode: i % 2 === 0 ? "Detect" as const : r.mode }));
  const actions = (policyConfigFromRules(rules, {}).rules ?? []).map((r) => r.action);
  assert.equal(actions.lastIndexOf("block") < actions.indexOf("tag"), true);
  assert.equal(actions.filter((a) => a === "tag").length, 28);
});

test("a rule moved to Alert and back keeps its threshold, and reads back as Alert in between", () => {
  const first = policyConfigFromRules(withMode("Block"), { rules: [{ when: { question: IDS[2], noul_gte: 0.55 }, action: "block" }] });
  const alert = policyConfigFromRules(withMode("Block").map((r) => (r.id === IDS[2] ? { ...r, mode: "Detect" as const } : r)), first);
  assert.deepEqual(alert.rules?.find((r) => r.when?.question === IDS[2]), { when: { question: IDS[2], noul_gte: 0.55 }, action: "tag" });
  const back = rulesFromPolicy(alert, IDS);
  assert.equal(back[IDS[2]].mode, "Detect");
  assert.equal(back[IDS[2]].threshold, 0.55);
  const again = policyConfigFromRules(withMode("Block"), alert);
  assert.equal(again.rules?.find((r) => r.when?.question === IDS[2])?.when?.noul_gte, 0.55);
});

test("a rule that already blocks keeps its own threshold", () => {
  const previous = { rules: [{ when: { question: IDS[2], noul_gte: 0.55 }, action: "block" }] };
  const config = policyConfigFromRules(withMode("Block"), previous);
  assert.equal(config.rules?.find((r) => r.when?.question === IDS[2])?.when?.noul_gte, 0.55);
});

test("a policy with every guardrail ignored is refused", () => {
  assert.throws(() => policyConfigFromRules(withMode("Ignore"), {}), /At least one guardrail/);
});

test("the stored policy reads back as the same modes and question text", () => {
  const rules = withMode("Block").map((r, i) => ({ ...r, mode: i % 3 === 0 ? "Detect" as const : i % 3 === 1 ? "Ignore" as const : r.mode }));
  const known = Object.fromEntries(rules.map((r) => [r.id, r.typesafeQuestion.examples]));
  const back = rulesFromPolicy(policyConfigFromRules(rules, {}), IDS, known);
  for (const r of rules) {
    assert.equal(back[r.id].mode, r.mode, r.id);
    if (r.mode === "Ignore") continue;
    assert.equal(back[r.id].question?.instructions, r.typesafeQuestion.instructions);
    assert.equal(back[r.id].question?.trueDescription, r.typesafeQuestion.trueDescription);
    assert.deepEqual(back[r.id].question?.examples, [...r.typesafeQuestion.examples]);
  }
});

test("a question is stored in the Gemini Decisions shape", () => {
  const q = questionForRule(INITIAL_CONTROL_PLANE_RULES[0]);
  assert.equal(q.type, "noul");
  assert.equal(typeof q.instructions, "string");
  assert.deepEqual(Object.keys(q.criteria), ["true_description", "false_description"]);
});

test("scores are read from the gateway's headers, known rules only", () => {
  const scores = scoresFromHeaders(
    [["X-Guard-Social-Security-Number", "0.98"], ["x-guard-not-a-rule", "0.9"], ["x-guard-credit-card-number", "abc"], ["content-type", "application/json"]],
    new Set(["social_security_number", "credit_card_number"]),
    "x-guard-"
  );
  assert.deepEqual(scores, { social_security_number: 0.98 });
});

test("a 400 with the block message is a block that names its rule", () => {
  assert.deepEqual(outcomeFromReply(400, JSON.stringify({ message: "Blocked by guardrail: prompt_injection" })), {
    decision: "block", status: 400, blockedBy: "prompt_injection",
  });
});

test("a completion is an allow that carries the model's answer", () => {
  const out = outcomeFromReply(200, JSON.stringify({ model: "kimi-k2.6", choices: [{ message: { content: "Nine to five." } }] }));
  assert.equal(out.decision, "allow");
  assert.equal(out.upstreamAnswer, "Nine to five.");
  assert.equal(out.upstreamModel, "kimi-k2.6");
});

test("any other reply is an error, never a silent allow", () => {
  assert.throws(() => outcomeFromReply(503, JSON.stringify({ message: "decision model unavailable" })), /HTTP 503/);
  assert.throws(() => outcomeFromReply(400, JSON.stringify({ message: "bad request" })), /HTTP 400/);
  assert.throws(() => outcomeFromReply(401, "no"), /HTTP 401/);
});

test("an example that contains a pipe is not split in two when the policy is read back", () => {
  const piped = INITIAL_CONTROL_PLANE_RULES.find((r) => r.typesafeQuestion.examples.some((e) => e.includes(" | ")));
  assert.ok(piped, "the rule set has an example with a pipe");
  const config = policyConfigFromRules(withMode("Block"), {});
  const back = rulesFromPolicy(config, [piped.id], { [piped.id]: piped.typesafeQuestion.examples });
  assert.deepEqual(back[piped.id].question?.examples, [...piped.typesafeQuestion.examples]);
});

test("a change counts as live only when the nodes report the new version, not the previous one", () => {
  const inSync = (v: string) => [{ config_version: v, config_sync: { state: "STATE_IN_SYNC" } }];
  // right after a change the node still says "in sync", with the old version
  assert.equal(dataPlaneHas("100", "100", inSync("100")), false);
  assert.equal(dataPlaneHas("100", "101", inSync("100")), false);
  assert.equal(dataPlaneHas("100", "101", [{ config_version: "101", config_sync: { state: "STATE_OUT_OF_SYNC" } }]), false);
  assert.equal(dataPlaneHas("100", "101", []), false);
  assert.equal(dataPlaneHas("100", "101", inSync("101")), true);
});
