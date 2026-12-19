import test from "node:test";
import assert from "node:assert/strict";
import {
  start,
  reduce,
  chain,
  compare,
  sceneFor,
  outlook,
  result,
  preview,
} from "../public/session.ts";
import { corridorIntent, modelEvent } from "../public/intent.ts";
import { snapshot } from "../public/suez.ts";
const initial = { ...start(180), day: 20 };
const block = { route: "Cape", closed: true, start: 20, end: 180 };
const ask = (q, s = initial, pending) => corridorIntent(q, s, pending);
const apply = (s, e) => reduce(s, { type: "apply", preview: preview(s, e) });
test("preview, not a mutation; paraphrases, ambiguity, remembered duration", () => {
  for (const q of [
    "what if the cape of good hope gets blocked too",
    "Suppose the Cape is closed as well?",
    "What happens if ships can’t round the Cape?",
    "Block the Cape route too",
    "What if the route around Africa becomes unavailable?",
  ])
    assert.deepEqual(ask(q).event, block, q);
  for (const q of [
    "what if the Cape is partially blocked",
    "block the Cape tomorrow",
    "What if the Cape also closes for 0 days?",
    "what if the Cape closes and Suez opens?",
    "what if the Cape is blocked for two weeks and then another week?",
  ])
    assert.equal(ask(q).kind, "clarify", q);
  assert.equal(
    ask("what about ships already underway?", initial, block).kind,
    "transit",
  );
  assert.equal(ask("for five days", initial, block).event.end, 24);
  assert.equal(ask("what if the Cape is blocked for 2 weeks?").event.end, 33);
  assert.equal(ask("which countries are affected in the next 10 days?"), null);
  assert.equal(
    ask("what if the Cape closes too", start(30, "oil")).kind,
    "clarify",
  );
  assert.equal(
    ask("What if the Cape is blocked too?", initial).event.start,
    20,
  );
  const p = preview(initial, block);
  assert.match(p.text, /day 20/i);
  assert.match(p.text, /180/);
  assert.equal(initial.events.length, 0);
  for (const s of [
    reduce(initial, { type: "seek", day: 21 }),
    reduce(initial, { type: "run", duration: 180, confirmed: true }),
    reduce(initial, { type: "country", country: "Netherlands" }),
  ])
    assert.equal(reduce(s, { type: "apply", preview: p }), s);
});
test("overlap preserves past and in-transit voyages, prevents fictional durations", () => {
  const s = apply(initial, block);
  assert.equal(s.day, 20);
  assert.equal(s.branch, "alternative");
  assert.deepEqual(result({ ...s, day: 19 }), result({ ...initial, day: 19 }));
  const v = result(s);
  assert.equal(v.route, null);
  assert.equal(v.days, null);
  assert.equal(v.atSea, 19);
  assert.equal(v.held, 1);
  assert.equal(v.avoided, 0);
  assert.equal(v.voyages.length, 1);
  assert.equal(result({ ...s, day: 180 }).held, 161);
  assert.equal(result({ ...s, day: 180 }).atSea, 0);
  assert.deepEqual(result({ ...s, branch: "original" }), result(initial));
  assert.equal(sceneFor(s).blocked.length, 2);
  assert.match(compare(s), /no route/i);
  assert.match(chain(s)[2].reason, /no .*time/i);
  assert.match(outlook(s, 10), /10 .*held/);
  assert.equal(ask("Reopen today", s).kind, "clarify");
  assert.equal(ask("Reopen the Cape", s).event.closed, false);
  assert.deepEqual(result(reduce(s, { type: "undo" })), result(initial));
});
test("independent reopening, expiry, multiple edits, timeline undo", () => {
  const s = { ...apply(initial, block), day: 30 };
  for (const [route, expected] of [
    ["Cape", "Cape"],
    ["Suez", "Suez"],
  ]) {
    const alt = apply(s, { route, closed: false, start: 30, end: 180 });
    assert.equal(result(alt).route, expected);
    assert.equal(result(alt).held, 10);
    assert.equal(result(alt).blocked.length, 1);
    assert.equal(result({ ...alt, day: 29 }).route, null);
    assert.equal(result(reduce(alt, { type: "undo" })).route, null);
  }
  const short = apply(initial, { ...block, end: 24 });
  assert.equal(result({ ...short, day: 25 }).route, "Cape");
  assert.equal(result({ ...short, day: 25 }).held, 5);
  assert.equal(snapshot(30, 30).route, "Suez");
});
test("model cannot expand scope, change dates or invent unsupported corridors", () => {
  const q = "Could a shutdown at the Cape interrupt the fallback?";
  const m = {
    route: "Cape",
    closed: true,
    scope: "new",
    explanation: "capacity",
  };
  assert.deepEqual(modelEvent(q, m, initial)?.event, block);
  for (const bad of [
    { ...m, start: 22 },
    { ...m, route: "Panama" },
    { ...m, scope: "all" },
    { ...m, explanation: "Guaranteed price spike" },
    { ...m, closed: false },
  ])
    assert.equal(modelEvent(q, bad, initial), null);
  assert.equal(
    modelEvent("why does the route take so long?", m, initial),
    null,
  );
});
test("distinguish informational questions, pending edits, and out-of-scope transit", () => {
  assert.equal(
    ask("What if it lasts only five days?", initial, block)?.event?.end,
    24,
  );
  assert.equal(ask("Block the Cape for the next 10 days").event.end, 29);
  assert.equal(
    ask("Does the Cape stay closed over the next 10 days?").kind,
    "status",
  );
  assert.equal(
    ask("What if the Cape is closed for ships already at sea too?").kind,
    "transit",
  );
  assert.equal(ask("What if Panama Canal is blocked too?").kind, "clarify");
  assert.equal(
    ask("what if the Cape route becomes unsafe for ships?").kind,
    "clarify",
  );
  assert.equal(
    ask("which route is open?", apply(initial, block)).kind,
    "status",
  );
  assert.equal(ask("what if the Cape gets blocked tomorrow?").kind, "clarify");
  assert.equal(ask("Reopen it", apply(initial, block)).kind, "clarify");
});
