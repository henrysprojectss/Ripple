import test from "node:test";
import assert from "node:assert/strict";
import { start, reduce, chain, compare, remember } from "../public/session.ts";
import { parse, proposal } from "../public/intent.ts";
test("Spain references, navigation, branch and undo preserve the original", () => {
  let s = start(30, "oil");
  const say = (t) => parse(t, "run", s.scenario, s.scenario, s.day);
  s = reduce(s, { type: "country", country: say("what about Spain?").country });
  assert.equal(s.stage, 1);
  assert.equal(say("Why are they exposed?").kind, "reason");
  assert.match(chain(s)[1].reason, /153,000/);
  assert.equal(say("Take me forward nine days").day, 10);
  s = reduce(s, { type: "seek", day: 10 });
  s = reduce(s, { type: "reopen" });
  assert.equal(say("Compare that with doing nothing").kind, "compare");
  assert.match(compare(s), /1,377,000/);
  assert.match(compare(s), /1,530,000/);
  assert.equal(say("Undo that").kind, "undo");
  assert.deepEqual(reduce(s, { type: "undo" }), {
    ...s,
    version: s.version + 1,
    branch: "original",
    reopen: null,
  });
  assert.equal(say("Go back by three days").day, 7);
  assert.equal(say("advance 5 days").day, 15);
  assert.equal(say("What if the canal reopens today?").kind, "unsupported");
});
test("Suez chain changes on the fork, rewinds and has no invented deadlines", () => {
  const s = reduce(reduce(start(180), { type: "jump" }), { type: "reopen" });
  assert.match(compare(s), /9.6/);
  assert.match(chain(s)[2].reason, /23.0/);
  assert.match(chain({ ...s, day: 29 })[2].reason, /32.7/);
  assert.match(compare({ ...s, day: 29 }), /same/);
  assert.ok(chain(s).every((c) => c.reason && c.help));
  assert.equal(chain(s)[3].label, "Possible");
  assert.equal(reduce(s, { type: "stage", stage: 1 }).country, "South Africa");
  assert.equal(reduce(s, { type: "stage", stage: 100 }), s);
});
test("memory bounded and invalid provider interventions fail closed", () => {
  let h = [];
  for (let i = 0; i < 9; i++)
    h = remember(h, "hello", "a".repeat(900), start(30));
  assert.equal(h.length, 6);
  assert.ok(h[0].answer.length <= 400);
  const s = start(30, "oil");
  for (const prompt of [
    "Take me to day 99",
    "resume on day 77",
    "do not resume",
    "What about Spain?",
    "advance and resume",
    "resume tomorrow",
  ])
    assert.equal(
      proposal(prompt, "Resume exports today", s).kind,
      "unsupported",
      prompt,
    );
  assert.equal(
    proposal("move us ahead nine days", "Go to day 12", s).kind,
    "unsupported",
  );
  assert.equal(
    proposal("Which market is Spain?", "What about Spain", s).country,
    "Spain",
  );
  assert.equal(proposal("skip ahead by nine days", "Go to day 10", s).day, 10);
});
test("conversation understands spelled durations and stage-specific questions", () => {
  assert.equal(
    parse("What if Nigeria stops exporting oil for thirty days?", "home").days,
    30,
  );
  assert.equal(
    parse("Take me forward nine days", "run", "oil", "oil", 1).day,
    10,
  );
  assert.equal(parse("Go to day thirty", "run", "suez").day, 30);
  assert.equal(parse("Explain this link", "run", "oil").kind, "reason");
  assert.equal(
    parse("How does restarting change this?", "run", "oil").kind,
    "compare",
  );
  assert.equal(
    parse("What would happen to refineries?", "run", "oil").stage,
    2,
  );
  assert.equal(parse("What comes next?", "run", "oil").kind, "next");
  assert.equal(
    proposal("Go to day 50 in Spain", "What about Spain", start(30, "oil"))
      .kind,
    "unsupported",
  );
  assert.equal(
    proposal("skip -3 days", "Go to day 3", start(30, "oil")).kind,
    "unsupported",
  );
});

test("production loss cannot be translated into an export halt", () => {
  for (const q of ["Nigeria stops producing oil for 30 days", "30-day Nigerian oil shutdown"]) {
    assert.equal(parse(q,"home").kind, "unsupported");
    assert.equal(proposal(q,"Nigeria stops oil exports for 30 days",start(0)).kind,"unsupported");
  }
});
