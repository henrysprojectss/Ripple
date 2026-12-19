import test from "node:test";
import assert from "node:assert/strict";
import { runtime } from "../reasoning.mjs";
import { createServer } from "../server.mjs";
import { empty, applyOps } from "../public/canvas.ts";
import { decodeEarth, earthReply } from "../earth-wire.mjs";

const env = {
  RIPPLE_PROVIDER: "nexus",
  RIPPLE_NEXUS_KEY: "offline",
  RIPPLE_AI: "enabled",
  RIPPLE_LIMIT: "5",
};
const input = { prompt: "test", scene: empty(), canUndo: false, history: [] };

test("format repair preserves quoted punctuation and refuses partial or competing edits", () => {
  assert.deepEqual(
    decodeEarth(
      '<think>analysis</think>\nHere is the JSON:\n```json\n{"answer":"a,}\n\\"b\\"","ops":[],}\n```',
    ),
    { answer: 'a,}\n"b"', ops: [] },
  );
  assert.deepEqual(decodeEarth([{ type: "text", text: '{"answer":"ok"}' }]), {
    answer: "ok",
  });
  for (const bad of [
    '{"answer":"one"}{"answer":"two"}',
    '{"answer":"ok","ops":[',
    'x {"answer":"yes"}',
    '{"answer":"ok"} // run',
  ])
    assert.throws(() => decodeEarth(bad), /JSON/);
  assert.throws(() => decodeEarth('{"answer":"ok"}', true), /token/);
});
test("proposal cannot smuggle edits or render provider confirmation", () => {
  const simulation = { scenario: "oil", days: 30 };
  assert.throws(
    () =>
      earthReply({ ...input, prompt: "Calculate for 45 days" }, { simulation }),
    /simulation/,
  );
  assert.match(
    earthReply({ ...input, prompt: "Calculate for one month" }, { simulation })
      .answer,
    /30 days per month/,
  );
  for (const ops of [
    [{ op: "undo" }],
    [{ op: "eval" }],
    null,
    [{ op: "camera", place: "Atlantis", zoom: 2 }],
  ])
    assert.throws(() =>
      earthReply(input, { answer: "Applied", simulation, ops }),
    );
  for (const days of [0, 366, "30", null])
    assert.throws(() =>
      earthReply(input, { simulation: { ...simulation, days } }),
    );
});
test("JSON mode opt-out and provider rejection never cause a second request", async () => {
  let count = 0;
  const ai = runtime({ ...env, RIPPLE_STRUCTURED: "off" }, async (_, init) => {
    count++;
    assert.equal(JSON.parse(init.body).response_format, undefined);
    return new Response("", { status: 400 });
  });
  await assert.rejects(ai.earth(input), /HTTP 400/);
  assert.equal(count, 1);
});
test("mock Nexus through Earth HTTP handles worldwide exposure, independent links and proposals in one call each", async (t) => {
  const requests = [];
  const world = (label, roles) => ({
    answer:
      label +
      ". Illustrative examples include " +
      roles.map(([place, role]) => place + " (" + role + ")").join(" and "),

    ops: [
      { op: "camera", place: "Earth", zoom: 1 },
      ...roles.map(([place, role], i) => ({
        op: "put",
        id: "impact-" + i,
        kind: "marker",
        label: role,
        places: [place],
      })),
    ],
  });
  const fixtures = [
    "```json\n" +
      JSON.stringify(
        world("Oil supply shock", [
          ["Saudi Arabia", "Export revenue"],
          ["Japan", "Fuel supply"],
        ]),
      ) +
      "\n```",
    JSON.stringify(
      world("Internet disruption", [
        ["India", "Digital payments"],
        ["Singapore", "Port coordination"],
      ]),
    ).replace(
      "Internet disruption",
      "Internet disruption\nPayment services could fail.",
    ),
    JSON.stringify(
      world("Changing demand for meat", [
        ["Brazil", "Livestock demand"],
        ["Canada", "Demand for pulses"],
      ]),
    ).replace("]}", "],}"),
    JSON.stringify({
      answer: "Applied.",
      simulation: { scenario: "suez", days: 180 },
      ops: [{ op: "camera", place: "Egypt", zoom: 2 }],
    }),
    JSON.stringify({
      answer:
        "Reserves might sustain exports to buyers such as Spain and France.",
      ops: [
        { op: "camera", place: "NG", zoom: 2 },
        {
          op: "put",
          id: "shock",
          kind: "marker",
          places: ["NG"],
          label: "Production halt",
        },
        ...["Spain", "France"].map((place, i) => ({
          op: "put",
          id: "buyer-" + i,
          kind: "flow",
          label: "Possible exposure",
          places: ["Nigeria", place],
        })),
      ],
    }),
    JSON.stringify({
      answer: "Applied.",
      simulation: { scenario: "oil", days: 30 },
    }),
  ];
  const ai = runtime({ ...env, RIPPLE_LIMIT: "6" }, async (_, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json({
      choices: [{ message: { content: fixtures.shift() } }],
    });
  });
  const server = createServer({ earth: ai.earth });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  async function ask(prompt, context = {}) {
    const res = await fetch(origin + "/api/earth", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ ...input, ...context, prompt }),
    });
    const data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    return data;
  }
  for (const prompt of [
    "What if oil disappeared tomorrow?",
    "What if everyone stopped using the internet tomorrow?",
    "What if humans stopped eating meat?",
  ]) {
    const reply = await ask(prompt);
    const layers = applyOps(empty(), reply.ops).layers;
    assert.equal(layers.length, 2);
    for (const l of layers) {
      assert.equal(l.kind, "marker");
      assert.ok(
        reply.answer.includes(l.places[0]) && reply.answer.includes(l.label),
      );
    }
  }
  const suez = await ask("Simulate a full Suez Canal closure for 180 days.");
  const user = "What if Nigeria stops producing oil for 30 days?";
  const production = await ask(user);
  assert.equal(production.simulation, undefined);
  const scene = applyOps(empty(), production.ops);
  assert.equal(scene.camera.place, "NG");
  assert.deepEqual(
    scene.layers.map((l) => l.places),
    [["NG"], ["Nigeria", "Spain"], ["Nigeria", "France"]],
  );
  const oil = await ask(
    "Assume exports stop immediately too. Calculate the gap for 30 days.",
    { scene, history: [{ user, answer: production.answer, changes: [] }] },
  );
  for (const [reply, scenario, days] of [
    [suez, "suez", 180],
    [oil, "oil", 30],
  ]) {
    assert.deepEqual(reply.simulation, { scenario, days });
    assert.deepEqual(reply.ops, []);
    assert.doesNotMatch(reply.answer, /applied/i);
    assert.match(reply.answer, /Nothing has changed yet/);
  }
  assert.equal(requests.length, 6);
  for (const req of requests) {
    assert.deepEqual(req.response_format, { type: "json_object" });
    assert.match(req.messages[0].content, /even on an empty globe/);
    assert.match(
      req.messages[0].content,
      /worldwide tint alone is insufficient/,
    );
    assert.match(req.messages[0].content, /Nigerian production focus NG/);
    assert.match(req.messages[0].content, /alpha-2 codes/);
    assert.match(req.messages[0].content, /separate two-place flow/);
  }
});
test("invalid styling can be dropped but broken illustrations never partially apply", () => {
  const marker = {
    op: "put",
    kind: "marker",
    places: ["BR"],
    id: "focus",
    label: "Brazil",
    color: "cyan",
  };
  const fixed = earthReply(input, { answer: "Brazil", ops: [marker] });
  assert.equal(fixed.ops[0].color, undefined);
  const bad = earthReply(input, {
    answer: "Brazil",
    ops: [marker, { ...marker, kind: "wrong" }],
  });
  assert.deepEqual(bad.ops, []);
  assert.match(bad.answer, /Map unchanged/);
});
test("independent fresh illustrations survive a malformed sibling", () => {
  const marker = {
    op: "put",
    kind: "marker",
    places: ["BR"],
    id: "focus",
    label: "Brazil",
  };
  const reply = earthReply(input, {
    answer: "Brazil",
    ops: [marker, { ...marker, id: "other", kind: "wrong" }],
  });
  assert.deepEqual(reply.ops, [marker]);
  assert.match(reply.answer, /Partial map/);
});
test("undo never claims an individual marker was removed; normalize answer whitespace", () => {
  const undo = earthReply(
    { ...input, canUndo: true },
    { answer: "Removed India only", ops: [{ op: "undo" }] },
  );
  assert.match(undo.answer, /before the last map edit/);
  assert.equal(
    earthReply(input, { answer: "Europe\r\n\tSupply" }).answer,
    "Europe\n Supply",
  );
  assert.match(
    earthReply(input, { answer: "a".repeat(3600) }).answer,
    /shortened/,
  );
});
