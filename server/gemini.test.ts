// The Gemini Decisions API refuses a yes/no question whose instructions are an object
// ("The 'type' parameter is required at 'questions.<id>.instructions[0]'"). These tests pin the
// request the studio sends when MODEL_PROVIDER=gemini.
import assert from "node:assert/strict";
import test from "node:test";

process.env.MODEL_PROVIDER = "gemini";
process.env.MODEL_API_BASE = "https://example.invalid/v1beta/";
process.env.MODEL_NAME = "gemini-decision-1";
process.env.MODEL_API_KEY = "test-key";

const guard = await import("./guard");
const { buildTypeSafeQuestions, SHARED_QUESTION_IDS } = await import("../src/guardrails/typesafe");
const { SERVER_RULES } = await import("./rules");

test("a yes/no question goes out with text instructions and true/false descriptions", () => {
  const q = guard.toGeminiQuestion({
    type: "noul",
    instructions: { question: "Does `request.prompt` contain an SSN?", examples_of_yes: ["my SSN is 078-05-1120", "ssn 219099999"] },
    criteria: { true: "A 9-digit SSN.", false: "No SSN." },
  }) as Record<string, any>;
  assert.equal(q.type, "noul");
  assert.equal(q.instructions, "Does `request.prompt` contain an SSN?");
  assert.deepEqual(q.criteria, {
    true_description: "A 9-digit SSN. Examples: my SSN is 078-05-1120 | ssn 219099999",
    false_description: "No SSN.",
  });
});

test("choice and score questions are sent unchanged", () => {
  const choice = { type: "choice", instructions: "Which?", criteria: { a: "A", b: "B" } };
  const score = { type: "score", instructions: "Rate.", criteria: ["Safe", "Critical"] };
  assert.deepEqual(guard.toGeminiQuestion(choice), choice);
  assert.deepEqual(guard.toGeminiQuestion(score), score);
});

test("the request for all server rules has input as text and no object instructions", () => {
  const questions = buildTypeSafeQuestions(SERVER_RULES);
  const body = guard.buildModelRequest({ request: { prompt: "hello" } }, questions) as Record<string, any>;
  assert.equal(body.model, "gemini-decision-1");
  assert.equal(typeof body.input, "string");
  assert.deepEqual(JSON.parse(body.input), { request: { prompt: "hello" } });
  assert.equal(body.state, undefined);
  const ids = Object.keys(body.questions);
  assert.equal(ids.length, SERVER_RULES.length + 2);
  for (const id of ids) {
    const q = body.questions[id];
    assert.equal(typeof q.instructions, "string", id);
    if (q.type === "noul") {
      assert.equal(typeof q.criteria.true_description, "string", id);
      assert.equal(typeof q.criteria.false_description, "string", id);
    }
  }
  assert.equal(body.questions[SHARED_QUESTION_IDS.vector].type, "choice");
  assert.equal(body.questions[SHARED_QUESTION_IDS.severity].type, "score");
});

test("the endpoint, the status address and the key header are Google's", () => {
  assert.equal(guard.MODEL_ENDPOINT, "https://example.invalid/v1beta/decisions");
  assert.equal(guard.MODEL_STATUS_URL, "https://example.invalid/v1beta/models/gemini-decision-1");
  assert.deepEqual(guard.modelAuthHeaders(), { "x-goog-api-key": "test-key" });
});
