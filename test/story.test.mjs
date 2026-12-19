import test from "node:test";
import assert from "node:assert/strict";
import { empty } from "../public/canvas.ts";
import {
  begin,
  commit,
  at,
  seek,
  summary,
  storyInput,
  share,
  restore,
  delta,
  calculation,
  prepare,
} from "../public/story.ts";
const add = (title, place, ends) => ({
  title,
  place,
  reason: `Possible effects of ${title}`,
  ...(ends ? { ends } : {}),
  ops: [
    { op: "put", kind: "marker", label: title, places: [place], id: "pin" },
  ],
});
test("rewind and branch without leaking later events, round trip local file", () => {
  const a = commit(begin(30, empty()), add("Bridge closed", "FR"));
  const b = commit(seek(a, 15), add("Outage", "DE"));
  const c = commit(b, add("Imports rise", "IT"));
  assert.equal(at(c).scene.layers.length, 3);
  const before = seek(c, 10),
    d = commit(before, add("Repair", "FR", a.original[0].id), true);
  assert.deepEqual(at(d, "original", 9), at(d, "alternative", 9));
  assert.equal(at(d, "alternative", 15).scene.layers.length, 1);
  assert.equal(at(d, "original", 15).scene.layers.length, 3);
  assert.equal(at(d).active[0].title, "Repair");
  assert.equal(at(d, "original", 10).active[0].title, "Bridge closed");
  assert.equal(at(c).active.length, 3);
  assert.match(delta(d), /Repair/);
  assert.equal(restore(share(d)).day, 10);
  assert.deepEqual(at(restore(share(d))), at(d));
  assert.throws(() => restore({ ...share(d), secret: "private" }));
  assert.throws(() => commit(d, add("fiction", "Atlantis")));
});
test("navigation never implies a branch or changes history", () => {
  for (const q of [
    "Take me to day 15. What's happening now?",
    "Take me to day 15, show me Japan and explain what’s happening now",
    "Jump to day fifteen",
    "Show day 15",
  ])
    assert.equal(prepare(q, 1, 30).day, 15);
  assert.equal(
    prepare("which countries are affected in the next 10 days?", 5, 30).day,
    5,
  );
  assert.equal(prepare("Move forward nine days", 1, 30).day, 10);
  assert.equal(
    prepare("rewind and reopen the strait on day 10 in a new branch", 15, 30)
      .day,
    10,
  );
  assert.throws(() => prepare("go to day 99", 1, 30));
  assert.throws(() => seek(begin(30, empty()), 31));
});
test("numerical tools and edits share the selected day", () => {
  const a = seek(begin(180, empty(), "suez"), 30);
  assert.match(calculation(a), /32.7/);
  const b = commit(
    a,
    {
      ...add("Open canal", "EG"),
      tool: { route: "Suez", closed: false, start: 30, end: 180 },
    },
    true,
  );
  assert.match(calculation(b), /23.0/);
  assert.match(calculation(b, "original"), /32.7/);
  assert.match(calculation(seek(b, 29)), /32.7/);
  assert.match(calculation(seek(begin(30, empty(), "oil"), 10)), /13,000,000/);
  assert.ok(storyInput(summary(b)));
  assert.throws(() => storyInput({ ...summary(b), day: -9 }));
});
import { direct } from "../director.mjs";
const ctx = {
  prompt: "What if a region loses power for 30 days?",
  scene: empty(),
  history: [],
  canUndo: false,
  timeline: null,
};
test("valid answer survives invalid visual; events and suggestions bounded", () => {
  const reply = direct(ctx, {
    answer: "Power might be rationed.",
    event: {
      title: "Power loss",
      place: "FR",
      reason: "Grid supply could fall.",
    },
    ops: [{ op: "camera", place: "Atlantis", zoom: 1 }],
    suggestions: ["Where next?"],
  });
  assert.match(reply.answer, /rationed/);
  assert.equal(reply.event.title, "Power loss");
  assert.equal(reply.duration, 30);
  assert.equal(reply.ops.length, 1);
  assert.deepEqual(reply.ops[0].places, ["FR"]);
  assert.throws(() => direct(ctx, { answer: "bad", ops: [{ op: "eval" }] }));
  assert.equal(
    direct(ctx, { answer: "Maybe.", event: { title: "Bad", tool: "resume" } })
      .event,
    undefined,
  );
});
import { setup } from "../scripts/story-server.mjs";
test(
  "homepage: replay, reversible branches, stale proposals, reload, export and import",
  { timeout: 25000 },
  async (t) => {
    const { origin, ask, page: p } = await setup(t);
    await ask("What if the Strait of Hormuz closed for 30 days?");
    assert.equal(await p.innerText("#day"), "Day 1");
    await p.click("#replay");
    await p.waitForFunction(
      () => document.querySelector("#day").textContent !== "Day 1",
    );
    await p.click("#play");
    await ask(
      "Take me to day 15, show me Japan and explain what’s happening now",
    );
    assert.equal(await p.innerText("#day"), "Day 15");
    await ask("Add a bridge outage in Germany for two weeks?");
    assert.ok(await p.isVisible("#apply"));
    await p.click("#apply");
    await ask("Rewind and reopen the Strait on day 10 in a new branch");
    assert.equal(await p.innerText("#day"), "Day 15");
    await p.click("#apply");
    assert.equal(await p.innerText("#day"), "Day 10");
    assert.match(await p.innerText("#eventlist"), /reopens/i);
    await ask("Take me to day 15. What's happening now?");
    assert.equal(await p.innerText("#day"), "Day 15");
    assert.match(await p.innerText("#eventlist"), /reopens/i);
    await p.click("#compare");
    assert.match(await p.innerText("#contents"), /Bridge outage/);
    assert.doesNotMatch(
      await p.locator(".future").last().innerText(),
      /Bridge outage/,
    );
    await p.keyboard.press("Escape");
    await p.click("#switch");
    assert.match(await p.innerText("#eventlist"), /Bridge outage/);
    await p.reload();
    await p.locator("#day").waitFor();
    assert.equal(await p.innerText("#day"), "Day 15");
    await ask("Jump to day twelve and walk me through the situation.");
    assert.match(await p.locator("article").last().innerText(), /day 12/i);
    await ask("Add another bridge outage");
    await p.locator("#slider").press("ArrowRight");
    assert.ok(await p.isHidden("#apply"));
    assert.equal(await p.locator("iframe").count(), 0);
    await p.click("#menu");
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.getByText("Download scenario", { exact: false }).click(),
    ]);
    const path = await download.path();
    const payload = (await import("node:fs")).readFileSync(path, "utf8");
    assert.doesNotMatch(
      payload,
      /textarea|Take me|api_key|secret|history|turns/i,
    );
    await p.keyboard.press("Escape");
    await p.click("#new");
    await p
      .locator("#upload")
      .setInputFiles({
        name: "scenario.json",
        mimeType: "application/json",
        buffer: Buffer.from(payload),
      });
    await p.locator("#day").waitFor();
    assert.equal(await p.innerText("#day"), "Day 13");
    await p.click("#menu");
    const [shot] = await Promise.all([
      p.waitForEvent("download"),
      p.getByText("Save globe image", { exact: false }).click(),
    ]);
    assert.match(shot.suggestedFilename(), /png$/);
    await p.click("#menu");
    await p.getByText("Present fullscreen").click();
    await p.waitForFunction(() => document.body.classList.contains("full"));
    await p.keyboard.press("Escape");
    assert.equal(
      (
        await fetch(origin + "/api/earth", {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ ...ctx, revision: 88 }),
        })
      ).status,
      400,
    );
  },
);

test("area-only events draw links and allow rotation only in overview", async t => {
  const { page, ask } = await setup(t, {width: 1440, height: 900});
  await page.evaluate(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const stroke = proto.stroke;
    window.dashes = 0;
    proto.stroke = function (...args) {
      if (this.getLineDash().length) window.dashes++;
      return stroke.apply(this, args);
    };
  });
  await ask("Close Hormuz for 30 days, areas only");
  const globe = page.locator("canvas").first();
  assert.equal(await page.innerText("#fit"), "See links");
  await page.click("#fit");
  await page.waitForSelector("canvas.drag");
  await page.waitForFunction(() => window.dashes >= 2);
  const box = await globe.boundingBox();
  const x = box.x + box.width/2, y = box.y + box.height/2;
  const turn = async () => {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-165,y+48,{steps:8});
    await page.mouse.up();
    await page.waitForTimeout(150);
  };
  const before = await globe.screenshot();
  await turn();
  assert.notDeepEqual(await globe.screenshot(), before);
  await page.click("#fit");
  await page.waitForSelector("canvas.drag",{state:"detached"});
  const locked = await globe.screenshot();
  await turn();
  assert.deepEqual(await globe.screenshot(), locked);
});
