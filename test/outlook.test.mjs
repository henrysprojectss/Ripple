import test from "node:test";
import assert from "node:assert/strict";
import { parse, proposal, isTimeCommand } from "../public/intent.ts";
import { start, outlook } from "../public/session.ts";
const state = { ...start(30, "oil"), day: 10 };
test("questions about the next ten days are not navigation", () => {
  for (const q of [
    "what are the affected countries in the nest 10 days",
    "Which countries will be affected over the next ten days?",
    "Who is affected in the next 10 days?",
    "What countries are impacted in the next 10 days?",
  ]) {
    assert.deepEqual(parse(q, "run", "oil", "oil", 10), {
      kind: "outlook",
      days: 10,
    });
    assert.equal(isTimeCommand(q), false);
    assert.equal(proposal(q, "Go to day 10", state).kind, "unsupported");
  }
  assert.equal(isTimeCommand("what might happen in 10 days?"), false);
  assert.equal(isTimeCommand("take me forward two weeks"), true);
  assert.equal(isTimeCommand("resume on day 88"), true);
});
test("outlooks use incremental exposure on the selected branch, not cumulative gaps", () => {
  const text = outlook(Object.freeze(state), 10);
  for (const s of [
    "11–20",
    "Spain",
    "1,530,000",
    "France",
    "1,280,000",
    "India",
    "1,230,000",
  ])
    assert.ok(text.includes(s), text);
  assert.match(
    outlook({ ...state, branch: "alternative", reopen: 15 }, 10),
    /612,000/,
  );
  assert.match(
    outlook({ ...state, branch: "alternative", reopen: 10 }, 10),
    /no additional/i,
  );
  assert.match(outlook({ ...state, day: 27 }, 10), /28–30/);
  assert.match(outlook({ ...state, day: 30 }, 10), /last day/i);
  assert.match(outlook({ ...start(180), day: 30 }, 10), /10 diversions/);
  assert.match(
    outlook({ ...start(180), day: 30, reopen: 30, branch: "alternative" }, 10),
    /0 diversions/,
  );
});
