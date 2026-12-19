import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../server.mjs";
const state = {
  day: 30,
  duration: 180,
  reopen: 30,
  branch: "original",
  country: "Egypt",
};
async function setup(t, opts) {
  const s = createServer(opts);
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => s.close());
  const url = "http://127.0.0.1:" + s.address().port;
  return {
    get: (p) => fetch(url + p),
    chat: (body) =>
      fetch(url + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: url },
        body: JSON.stringify(body),
      }),
    post: (body = state, origin = url) =>
      fetch(url + "/api/effects", {
        method: "POST",
        headers: { "Content-Type": "application/json", origin },
        body: JSON.stringify(body),
      }),
  };
}
test("closed by default and no private files", async (t) => {
  const { get, post } = await setup(t, {});
  for (const path of [
    "/.superpowers/brainstorm/.last-token",
    "/../.env",
    "/server.mjs",
    "/%2e%2e/.git/config",
  ])
    assert.equal((await get(path)).status, 404);
  assert.equal((await post()).status, 503);
  assert.equal((await post({ ...state, day: 200 })).status, 400);
  assert.equal((await post(state, "https://example.org")).status, 403);
  assert.equal((await post({ ...state, text: "secret" })).status, 400);
});
test("only reviewed country chains, bounded cache", async (t) => {
  let count = 0;
  const { post } = await setup(t, {
    limit: 1,
    infer: async () => {
      count++;
      return { cause: "bypass", effect: "tolls", mitigation: "reserve" };
    },
  });
  for (let i = 0; i < 2; i++) {
    const r = await post();
    assert.equal(r.status, 200);
    assert.ok((await r.json()).chain.length === 2);
  }
  assert.equal(count, 1);
  assert.equal((await post({ ...state, day: 31 })).status, 503);
});
test("reject invented data, mismatches, stalls", async (t) => {
  for (const value of [
    {},
    { cause: "bypass", effect: "tolls", mitigation: "reserve", number: 555 },
    { cause: "late", effect: "stocks", mitigation: "buffer" },
    new Promise(() => {}),
  ]) {
    const { post } = await setup(t, {
      limit: 1,
      timeout: 30,
      infer: async () => value,
    });
    assert.equal((await post()).status, 503);
  }
});
test("oil explanation receives only oil facts and validated lens", async (t) => {
  const { post } = await setup(t, {
    limit: 1,
    infer: async (facts) => {
      assert.equal(facts.gap, 4590000);
      assert.equal(facts.lens, "mitigation");
      assert.equal(facts.route, undefined);
      return { cause: "supply", effect: "sourcing", mitigation: "stocks" };
    },
  });
  const req = {
    ...state,
    country: "Spain",
    scenario: "oil",
    lens: "mitigation",
  };
  assert.equal((await post({ ...req, country: "Egypt" })).status, 400);
  assert.equal((await post(req)).status, 200);
});

import { runtime } from "../reasoning.mjs";
import { parse } from "../public/intent.ts";
test("Nexus and compatible chat share a validated context and effects budget", async (t) => {
  for (const provider of ["nexus", "compatible"]) {
    let calls = 0;
    const opts = runtime(
      {
        RIPPLE_AI: "enabled",
        RIPPLE_LIMIT: "1",
        RIPPLE_PROVIDER: provider,
        RIPPLE_NEXUS_KEY: "trial",
        RIPPLE_API_KEY: "custom",
        RIPPLE_BASE_URL: "https://example.org/v1",
        RIPPLE_MODEL: provider === "compatible" ? "other" : undefined,
      },
      async (url, init) => {
        calls++;
        assert.equal(
          url.hostname,
          provider === "nexus" ? "api.fireworks.ai" : "example.org",
        );
        assert.equal(
          init.headers.authorization,
          provider === "nexus" ? "Bearer trial" : "Bearer custom",
        );
        const body = JSON.parse(init.body);
        assert.equal(body.model, provider === "nexus" ? "auto" : "other");
        assert.equal(JSON.parse(body.messages[1].content).day, 30);
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  command: "Go to day 10",
                  answer: "",
                }),
              },
            },
          ],
        });
      },
    );
    const { chat, post } = await setup(t, opts);
    const data = {
      ...state,
      scenario: "suez",
      pending: null,
      prompt: "Take me back twenty days",
    };
    assert.equal((await chat({ ...data, day: -1 })).status, 400);
    const reply = await (await chat(data)).json();
    assert.deepEqual(parse(reply.command, "run"), { kind: "seek", day: 10 });
    assert.equal((await post()).status, 503);
    assert.equal(calls, 1);
  }
});
test("Nexus never falls back to a platform key", () => {
  assert.deepEqual(
    runtime({
      RIPPLE_PROVIDER: "nexus",
      RIPPLE_AI: "enabled",
      FIREWORKS_API_KEY: "other",
      RIPPLE_LIMIT: "1",
    }),
    {},
  );
});
test("chat shares only bounded semantic memory, recomputes facts and coalesces duplicates", async (t) => {
  let calls = 0;
  const { chat } = await setup(t, {
    converse: async (req) => {
      calls++;
      assert.equal(req.facts.gap, 1377000);
      assert.equal(req.memory.length, 1);
      await new Promise((r) => setTimeout(r, 30));
      return { command: "Why", answer: "" };
    },
  });
  const data = {
    ...state,
    scenario: "oil",
    country: "Spain",
    branch: "alternative",
    reopen: 10,
    day: 10,
    duration: 30,
    pending: null,
    prompt: "Explain their exposure",
    stage: 1,
    memory: [{ country: "Spain", day: 10, stage: 1, branch: "original" }],
  };
  assert.equal(
    (await chat({ ...data, memory: Array(7).fill(data.memory[0]) })).status,
    400,
  );
  assert.equal(
    (await chat({ ...data, memory: [{ ...data.memory[0], secret: "bad" }] }))
      .status,
    400,
  );
  const rs = await Promise.all([chat(data), chat(data)]);
  assert.deepEqual(
    rs.map((r) => r.status),
    [200, 200],
  );
  assert.equal(calls, 1);
});
test("downstream effects are restricted to the selected layer and never trust free-form forecasts", async (t) => {
  const { post, chat } = await setup(t, {
    limit: 2,
    infer: async (f) => {
      assert.equal(f.stage, 4);
      return { cause: "freight", effect: "retail", mitigation: "absorb" };
    },
    converse: async () => ({
      command: "",
      answer: "Guaranteed 95% price increase.",
    }),
  });
  const data = { ...state, country: "Spain", scenario: "oil", stage: 4 };
  assert.equal((await post(data)).status, 200);
  assert.equal((await post({ ...data, stage: 5 })).status, 400);
  assert.doesNotMatch(
    JSON.stringify(
      await (
        await chat({ ...data, prompt: "What happens?", pending: null })
      ).json(),
    ),
    /95%/,
  );
});
test("structured proposals cannot commit, and blocked routes have no AI sailing time", async (t) => {
  const event = {
    route: "Cape",
    closed: true,
    scope: "new",
    explanation: "capacity",
  };
  const { chat, post } = await setup(t, {
    converse: async (req) => ({
      event: req.prompt.includes("invent") ? { ...event, start: 90 } : event,
    }),
    limit: 2,
    infer: async (facts) => {
      assert.equal(facts.route, null);
      assert.equal(facts.held, 1);
      return { cause: "held", effect: "supply", mitigation: "buffer" };
    },
  });
  const data = {
    ...state,
    scenario: "suez",
    day: 20,
    pending: null,
    reopen: null,
    prompt: "Could a barricade at the Cape interrupt service?",
  };
  assert.deepEqual((await (await chat(data)).json()).event, event);
  assert.equal(
    (await (await chat({ ...data, prompt: data.prompt + " invent" })).json())
      .event,
    undefined,
  );
  const e = { route: "Cape", closed: true, start: 20, end: 180 };
  const payload = {
    ...state,
    day: 20,
    scenario: "suez",
    branch: "alternative",
    reopen: 20,
    events: [e],
  };
  assert.equal((await post(payload)).status, 200);
  assert.equal(
    (await post({ ...payload, events: [{ ...e, start: 0 }] })).status,
    400,
  );
});

import { wheat } from "../scripts/fixture.mjs";
import {
  production,
  validProjection,
  projectionScene,
  horizon,
} from "../public/projection.ts";
import { geography } from "../public/geography.ts";
test("production creates a geographic preview, separate from exports", () => {
  const p = production(
    "What if Nigeria stops producing crude oil for 30 days?",
  );
  assert.ok(validProjection(p));
  assert.equal(p.duration, 30);
  assert.equal(production("Nigeria stops exporting oil for 30 days"), null);
  assert.equal(production("Nigeria does not stop producing oil"), null);
  assert.equal(production("Nigeria stops producing oil").duration, null);
  assert.equal(horizon("for thirty days"), 30);
  assert.equal(horizon("for 700 days"), null);
  const scene = projectionScene(p, "ES", 0);
  assert.deepEqual(scene.locations.ES.p, geography.ES.p);
  assert.equal(scene.locations.NG.city, "Lagos");
  assert.equal(scene.ships.length, 0);
  assert.equal(Object.keys(scene.lines).length, 3);
});
test("geographic previews exclude invented points, routes, disconnected locations and measurements", () => {
  for (const projection of [
    { ...wheat, origin: "XX" },
    { ...wheat, coordinates: [] },
    { ...wheat, affected: ["JP", "JP"] },
    { ...wheat, duration: -2 },
    { ...wheat, links: [] },
    { ...wheat, links: [...wheat.links, { from: "CA", to: "JP", route: [] }] },
    { ...wheat, uncertainty: "Up by 50%" },
    {
      ...wheat,
      stages: [...wheat.stages, { title: "bad", impact: "bad", place: "NG" }],
    },
  ])
    assert.equal(validProjection(projection), false);
});
test("geographic model uses user horizon and bounded context without executing commands", async (t) => {
  let input;
  const { chat } = await setup(t, {
    converse: async (data) => {
      input = data;
      return data.preview
        ? { command: "Go to day 10", answer: "" }
        : { projection: wheat };
    },
  });
  const data = {
    ...state,
    scenario: "suez",
    prompt: "Canada loses wheat for 20 days",
    pending: null,
  };
  const { projection } = await (await chat(data)).json();
  assert.equal(projection.duration, 20);
  const preview = { model: projection, focus: "JP", stage: 0, day: 12 };
  assert.equal(
    (await (await chat({ ...data, preview, prompt: "Why?" })).json()).command,
    "",
  );
  assert.deepEqual(input.preview, preview);
  for (const patch of [
    { focus: "NG" },
    { day: 21 },
    { stage: 8 },
    { secret: true },
  ])
    assert.equal(
      (await chat({ ...data, preview: { ...preview, ...patch } })).status,
      400,
    );
});
test("standalone projections omit default Suez context and share the request budget", async (t) => {
  let messages;
  const opts = runtime(
    {
      RIPPLE_AI: "enabled",
      RIPPLE_LIMIT: "1",
      RIPPLE_PROVIDER: "nexus",
      RIPPLE_NEXUS_KEY: "mock",
    },
    async (_, init) => {
      messages = JSON.parse(init.body).messages;
      return Response.json({
        choices: [
          { message: { content: JSON.stringify({ projection: wheat }) } },
        ],
      });
    },
  );
  const { chat } = await setup(t, opts);
  const prompt = "Canada loses wheat";
  const data = {
    ...state,
    scenario: "suez",
    day: 1,
    duration: 0,
    reopen: null,
    pending: null,
    prompt,
  };
  assert.deepEqual(await (await chat(data)).json(), {
    projection: { ...wheat, duration: null },
  });
  assert.doesNotMatch(messages[0].content, /command|suez|clarify/i);
  assert.deepEqual(JSON.parse(messages[1].content), {
    prompt,
    preview: null,
    horizon: null,
  });
  assert.deepEqual(await (await chat(data)).json(), { error: "limit" });
});

import {
  storyPosition,
  storyStop,
  continueStory,
} from "../public/projection.ts";
test("illustrative playback reaches all stages and stage controls round-trip", () => {
  for (const duration of [null, 1, 2, 3, 4, 7, 30, 365]) {
    const m = { ...wheat, duration };
    const max = Math.max(duration ?? 1, m.stages.length);
    const points = Array.from({ length: max }, (_, i) =>
      storyPosition(m, i + 1),
    );
    assert.deepEqual([...new Set(points.map((x) => x.stage))], [0, 1, 2]);
    assert.equal(points.at(-1).day, duration ?? 1);
    for (let i = 0; i < 3; i++)
      assert.equal(storyPosition(m, storyStop(m, i)).stage, i);
  }
});
test("follow-ups retain selected intervention and explain the focused location even if options change", () => {
  const previous = { model: wheat, stage: 1, day: 36, focus: "JP", choice: 0 };
  const next = continueStory(
    {
      ...wheat,
      interventions: [
        {
          action: "Switch flour",
          effect:
            "If bakers switch flour, costs may fall because cheaper grades replace scarce wheat.",
        },
      ],
    },
    previous,
  );
  assert.deepEqual(
    next.model.interventions[next.choice],
    wheat.interventions[0],
  );
  assert.equal(next.stage, 1);
  assert.equal(next.day, 36);
  assert.equal(next.focus, "JP");
  assert.match(next.note, /Japanese mills/);
  assert.ok(validProjection(next.model));
});

import {
  canada,
  taiwan,
  reserves,
  cars,
  reserveAnswer,
  carAnswer,
} from "../scripts/fixture.mjs";
import { contextualAnswer } from "../public/projection.ts";
test("compact answers preserve the selected US market or extend Taiwan's preview to Germany", async (t) => {
  const bodies = [];
  const { chat } = await setup(
    t,
    runtime(
      {
        RIPPLE_AI: "enabled",
        RIPPLE_LIMIT: "6",
        RIPPLE_PROVIDER: "nexus",
        RIPPLE_NEXUS_KEY: "mock",
      },
      async (_, init) => {
        const body = JSON.parse(init.body);
        bodies.push(body);
        const { prompt, preview, targetPlace } = JSON.parse(
          body.messages[1].content,
        );
        const reply = preview
          ? { answer: targetPlace === "DE" ? carAnswer : reserveAnswer }
          : { projection: prompt.includes("Canada") ? canada : taiwan };
        return Response.json({
          choices: [{ message: { content: JSON.stringify(reply) } }],
        });
      },
    ),
  );
  const base = {
    ...state,
    scenario: "suez",
    day: 1,
    duration: 0,
    reopen: null,
    pending: null,
  };
  for (const [prompt, follow, place, answer] of [
    [
      "What if Canada loses its wheat harvest for 45 days?",
      reserves,
      "US",
      reserveAnswer,
    ],
    [
      "What if Taiwan stops exporting semiconductors for 60 days?",
      cars,
      "DE",
      carAnswer,
    ],
  ]) {
    const { projection: model } = await (
      await chat({ ...base, prompt })
    ).json();
    assert.ok(validProjection(model));
    assert.ok(bodies.at(-1).max_tokens >= 1500);
    assert.doesNotMatch(
      bodies.at(-1).messages[0].content,
      /"impact":"(cause|effect)"/,
    );
    const preview = { model, focus: "US", stage: 0, day: 1 };
    const reply = await (
      await chat({ ...base, preview, prompt: follow })
    ).json();
    assert.deepEqual(reply, { place, answer });
    const next = contextualAnswer(model, place, answer);
    assert.equal(next.origin, model.origin);
    assert.equal(next.duration, model.duration);
    assert.equal(next.links.find((l) => l.to === place).reason, answer);
    assert.equal(model.affected.length, 3);
  }
  assert.equal(bodies.length, 4);
});
test("diagnostics distinguish placeholder, invalid shape, truncation and context changes without raw output", async (t) => {
  const bad = {
    ...taiwan,
    stages: taiwan.stages.map((s, i) => ({
      ...s,
      impact: i ? "effect" : "cause",
    })),
  };
  assert.equal(validProjection(bad), false);
  const replies = [
    [{ projection: bad }, "placeholder"],
    [{ projection: { ...taiwan, origin: "ZZ" } }, "projection"],
    [{ answer: carAnswer, command: "Undo" }, "shape"],
    [{ answer: "guaranteed 15%" }, "answer"],
    [{ answer: carAnswer, place: "CN" }, "context"],
    [{ projection: canada }, "context"],
    ["private output", "json"],
    ["", "empty"],
    ["truncated", "truncated"],
  ];
  let i = 0;
  const { chat } = await setup(
    t,
    runtime(
      {
        RIPPLE_AI: "enabled",
        RIPPLE_LIMIT: "12",
        RIPPLE_PROVIDER: "nexus",
        RIPPLE_NEXUS_KEY: "mock",
      },
      async () => {
        const [r] = replies[i++];
        return Response.json({
          choices: [
            {
              finish_reason: r === "truncated" ? "length" : "stop",
              message: {
                content: typeof r === "string" ? r : JSON.stringify(r),
              },
            },
          ],
        });
      },
    ),
  );
  for (const [, error] of replies) {
    const res = await chat({
      ...state,
      scenario: "suez",
      pending: null,
      prompt: cars,
      preview: { model: taiwan, focus: "US", day: 1, stage: 0 },
    });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error });
  }
});

import { compactCanada } from "../scripts/fixture.mjs";
import { decodeReply } from "../projection-wire.mjs";
import { span } from "../public/projection.ts";
test("compact openings map only supplied causal steps and can recover complete steps without guesswork", () => {
  const complete = JSON.stringify(compactCanada);
  const { projection } = decodeReply(complete, false, true);
  assert.equal(projection.origin, "CA");
  assert.deepEqual(projection.affected, ["US", "MX"]);
  assert.equal(projection.links[0].reason, compactCanada.steps[1].impact);
  assert.deepEqual(projection.interventions, canada.interventions);
  assert.deepEqual(decodeReply(complete, true, true).projection, projection);
  assert.deepEqual(
    decodeReply(JSON.stringify(canada), false, true).projection,
    canada,
  );
  for (const cut of [
    complete.indexOf('"place":"MX"') + 6,
    complete.indexOf('"assumption"') + 6,
    complete.indexOf('"effect"') + 12,
  ]) {
    const partial = decodeReply(complete.slice(0, cut), true, true).projection;
    assert.equal(partial.partial, true);
    assert.ok(validProjection(partial));
    assert.deepEqual(partial.interventions, []);
    assert.deepEqual(
      partial.stages,
      compactCanada.steps.slice(0, partial.stages.length),
    );
    assert.equal(partial.links.length, partial.stages.length - 1);
  }
  assert.throws(
    () =>
      decodeReply(
        complete.slice(0, complete.indexOf('"place":"US"') + 10),
        true,
        true,
      ),
    /token limit/,
  );
  assert.throws(
    () => decodeReply('{"command":"Reopen today"', true, true),
    /token limit/,
  );
  assert.throws(
    () => decodeReply('{"answer":"A partial', true, false),
    /token limit/,
  );
  assert.throws(
    () =>
      decodeReply(
        JSON.stringify({ ...compactCanada, command: "Undo" }),
        false,
        true,
      ),
    /Invalid/,
  );
});
test("provider schema capability and partial opening share one request with no retries", async (t) => {
  for (const provider of ["nexus", "fireworks", "compatible"]) {
    let calls = 0;
    const config = runtime(
      {
        RIPPLE_AI: "enabled",
        RIPPLE_PROVIDER: provider,
        RIPPLE_MODEL: provider === "nexus" ? "auto" : "mock",
        RIPPLE_NEXUS_KEY: "fake",
        FIREWORKS_API_KEY: "fake",
        RIPPLE_API_KEY: "fake",
        RIPPLE_BASE_URL: "https://example.org/v1",
        RIPPLE_LIMIT: "1",
        ...(provider === "compatible" ? { RIPPLE_STRUCTURED: "schema" } : {}),
      },
      async (_, init) => {
        calls++;
        const body = JSON.parse(init.body);
        assert.equal(body.max_tokens, 4096);
        if (provider === "nexus") assert.equal(body.response_format, undefined);
        else {
          assert.equal(body.response_format.type, "json_schema");
          assert.equal(
            body.response_format.json_schema.schema.properties.steps.type,
            "array",
          );
        }
        const content =
          JSON.stringify(compactCanada).split('"uncertainty"')[0] +
          '"uncertainty":"Unfinished';
        return Response.json({
          choices: [{ finish_reason: "length", message: { content } }],
        });
      },
    );
    const { chat } = await setup(t, config);
    const data = {
      ...state,
      scenario: "suez",
      day: 1,
      duration: 0,
      reopen: null,
      pending: null,
      prompt: "What if Canada loses its wheat harvest for 45 days?",
    };
    const reply = await (await chat(data)).json();
    assert.equal(reply.projection.duration, 45);
    assert.equal(reply.projection.partial, true);
    assert.deepEqual(reply.projection.assumptions, canada.assumptions);
    assert.equal(reply.projection.uncertainty, "");
    assert.deepEqual(await (await chat(data)).json(), { error: "limit" });
    assert.equal(calls, 1);
  }
});
test("durations include whole weeks and explicitly approximated months", () => {
  assert.equal(
    production("What if Nigeria stops producing oil for two weeks?").duration,
    14,
  );
  assert.equal(
    production("Nigeria stops producing oil for 3 months").duration,
    90,
  );
  assert.deepEqual(span("for three months"), {
    amount: 3,
    unit: "month",
    days: 90,
  });
  assert.equal(horizon("for a week"), 7);
  for (const q of [
    "for 53 weeks",
    "for 13 months",
    "for 2-3 weeks",
    "for 1.5 months",
    "for two weeks and 3 days",
  ])
    assert.equal(horizon(q), null, q);
});

import { buildWheat, baselineHarm } from "../scripts/fixture.mjs";
import { explainsAction } from "../public/projection.ts";
import { openingPrompt } from "../projection-wire.mjs";
test("wheat responses explain the difference between purchasing and releasing stocks", () => {
  assert.match(openingPrompt, /Building reserves requires new purchases/);
  assert.match(
    openingPrompt,
    /Releasing reserves makes stored supply available/,
  );
  for (const sample of [buildWheat, compactCanada]) {
    const { projection } = decodeReply(JSON.stringify(sample), false, true);
    assert.deepEqual(projection.interventions, [
      { action: sample.action, effect: sample.effect },
    ]);
    assert.equal(projection.partial, undefined);
  }
  for (const effect of [
    baselineHarm,
    compactCanada.effect,
    "If agencies build temporary wheat reserves, prices could rise.",
    "If agencies build temporary wheat reserves, prices could fall because releases make stored wheat available.",
    "If agencies build temporary wheat reserves, prices could rise because the harvest failed.",
  ]) {
    const { projection } = decodeReply(
      JSON.stringify({ ...buildWheat, effect }),
      false,
      true,
    );
    assert.deepEqual(projection.interventions, []);
    assert.equal(projection.partial, true);
    assert.deepEqual(projection.stages, buildWheat.steps);
  }
  assert.equal(
    explainsAction({
      action: "Release stored grain",
      effect:
        "If agencies release stored grain, prices could rise because new purchases reduce current supply.",
    }),
    false,
  );
});
test("a legacy provider's unsupported wheat intervention is omitted without a retry", async (t) => {
  let calls = 0;
  const { chat } = await setup(t, {
    converse: async () => {
      calls++;
      return {
        projection: {
          ...canada,
          interventions: [{ action: buildWheat.action, effect: baselineHarm }],
        },
      };
    },
  });
  const result = await chat({
    ...state,
    scenario: "suez",
    pending: null,
    prompt: "Canada loses its wheat harvest for 45 days",
  });
  const { projection } = await result.json();
  assert.equal(calls, 1);
  assert.equal(projection.origin, "CA");
  assert.equal(projection.duration, 45);
  assert.deepEqual(projection.interventions, []);
  assert.ok(validProjection(projection));
});

test("Nexus canvas accepts more than 50 requests without a configured cap", async () => {
  let calls = 0;
  const config = runtime(
    { RIPPLE_AI: "enabled", RIPPLE_PROVIDER: "nexus", RIPPLE_NEXUS_KEY: "mock" },
    async () => {
      calls++;
      return Response.json({ choices: [{ message: { content: '{"answer":"OK"}' } }] });
    },
  );
  for (let i = 0; i < 60; i++) await config.earth({ prompt: "Hello" });
  assert.equal(calls, 60);
});
