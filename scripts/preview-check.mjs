import { createServer } from "../server.mjs";
import {
  wheat,
  compactCanada,
  buildWheat,
  baselineHarm,
  taiwan,
  reserves,
  cars,
  reserveAnswer,
  carAnswer,
} from "./fixture.mjs";
import assert from "node:assert/strict";
import { runtime } from "../reasoning.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
let seen,
  calls = 0;
const server = createServer(
  runtime(
    {
      RIPPLE_AI: "enabled",
      RIPPLE_PROVIDER: "nexus",
      RIPPLE_NEXUS_KEY: "mock",
      RIPPLE_LIMIT: "50",
    },
    async (_, init) => {
      calls++;
      seen = JSON.parse(JSON.parse(init.body).messages[1].content);
      if (Object.hasOwn(seen, "timeline"))
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer: "Illustrative shipping interruption.",
                  event: {
                    title: "Passage closes",
                    place: "Oman",
                    reason: "Cargoes may be delayed.",
                  },
                  ops: [
                    {
                      op: "put",
                      id: "route",
                      kind: "flow",
                      label: "Exposure",
                      places: ["Oman", "Japan"],
                    },
                  ],
                }),
              },
            },
          ],
        });
      const reply = seen.prompt.includes("unsupported intervention")
        ? { ...buildWheat, effect: baselineHarm }
        : seen.prompt.includes("build reserves")
          ? buildWheat
          : seen.prompt === cars
            ? { answer: carAnswer }
            : seen.prompt === reserves
              ? { answer: reserveAnswer }
              : seen.prompt.includes("Taiwan")
                ? { projection: taiwan }
                : seen.prompt.includes("loses its wheat")
                  ? compactCanada
                  : null;
      if (seen.prompt.includes("partial harvest")) {
        const content =
          JSON.stringify(compactCanada).split('"assumption"')[0] +
          '"assumption":"unfinished';
        return Response.json({
          choices: [{ finish_reason: "length", message: { content } }],
        });
      }
      const model = seen.preview
        ? { ...wheat, uncertainty: "How much grain is accessible?" }
        : wheat;
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify(reply ?? { projection: model }),
            },
          },
        ],
      });
    },
  ),
);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ channel: "chrome" });
try {
  {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.fill("textarea", "the straight of hormuz closes for 30 days");
    await page.press("textarea", "Enter");
    const sim = page;
    await sim.locator("#fit").waitFor();
    assert.equal(seen.prompt, "the straight of hormuz closes for 30 days");
    assert.equal(await page.locator("iframe").count(), 0);
    assert.equal(await sim.locator("#end").innerText(), "/ 30");
    await sim.locator("#fit").click();
    assert.ok(await page.locator("canvas.drag").count());
    await page.close();
    console.log("PASS homepage to linked timeline");
  }
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [375, 667],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    p.on("dialog", (d) => d.accept());
    await p.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const gradient = proto.createRadialGradient;
      proto.createRadialGradient = function (...args) {
        if (
          args[2] === 1 &&
          Math.abs(args[5] - (innerWidth < 600 ? 48.96 : 68)) < 0.1
        )
          window.selectedMarker = args.slice(0, 2);
        return gradient.apply(this, args);
      };
    });
    await p.goto(
      "http://127.0.0.1:" + server.address().port + "/simulator.html",
    );
    await p.waitForTimeout(400);
    const ask = async (q) => {
      await p.fill("form input", q);
      await p.keyboard.press("Enter");
      await p.waitForTimeout(100);
    };
    const snap = async (n) => {
      await p.waitForTimeout(1450);
      await p.screenshot({ path: "/private/tmp/geo" + width + n + ".png" });
    };
    const checkActions = async () => {
      // Never use a locator action here. Hit-test before any automatic scrolling.
      const metrics = await p.evaluate(() => {
        const below = document
          .querySelector("#composer")
          .getBoundingClientRect().top;
        return ["commit", "revert", "discard"].map((id) => {
          const button = document.getElementById(id);
          const { left, right, top, bottom, width, height } =
            button.getBoundingClientRect();
          const x = left + width / 2,
            y = top + height / 2;
          return {
            id,
            x,
            y,
            top,
            bottom,
            below,
            visible:
              width > 0 &&
              height > 0 &&
              left >= 0 &&
              right <= innerWidth &&
              top >= 0 &&
              bottom <= Math.min(innerHeight, below),
            clickable:
              !button.disabled &&
              [x, left + 6, right - 6].every(
                (px) => document.elementFromPoint(px, y) === button,
              ),
          };
        });
      });
      for (const b of metrics)
        assert.ok(b.visible && b.clickable, JSON.stringify(b));
      console.log(
        "Buttons",
        width,
        metrics.map((b) => b.id + " " + b.bottom + " <= " + b.below).join(", "),
      );
      return metrics[0];
    };
    const nigeria = () =>
      ask("What if Nigeria stops producing crude oil for 30 days?");
    const before = calls;
    await nigeria();
    await snap("home");
    assert.equal(await p.isVisible(".intro"), false);
    assert.match(await p.innerText("#coordinates"), /Lagos/i);
    assert.equal(await p.innerText("#end"), "/ 30");
    const marker = () => p.evaluate(() => window.selectedMarker);
    const dragMarker = async () => {
      const box = await p.locator("canvas").boundingBox();
      const [x, y] = await marker();
      await p.mouse.move(box.x + x, box.y + y);
      await p.mouse.down();
      await p.mouse.move(box.x + x + 52, box.y + y + 24, { steps: 6 });
      await p.mouse.up();
      await p.waitForTimeout(150);
    };
    const focused = await marker();
    await dragMarker();
    assert.deepEqual(await marker(), focused);
    await p.click("#fit");
    await p.waitForTimeout(1450);
    const initial = await marker();
    await dragMarker();
    const moved = await marker();
    assert.ok(
      moved[0] > initial[0] + 25 && moved[1] > initial[1] + 8,
      JSON.stringify({ initial, moved }),
    );
    assert.match(await p.innerText("#fit"), /Focus/);
    const box = await p.locator("canvas").boundingBox();
    await p.mouse.click(box.x + moved[0], box.y + moved[1]);
    await p.waitForTimeout(1450);
    assert.match(await p.innerText("#fit"), /See links/);
    assert.deepEqual(await marker(), focused);
    await ask("What about Spain?");
    assert.match(await p.innerText("#coordinates"), /Madrid/i);
    assert.match(await p.innerText("#impact"), /Spain/);
    await ask("Exports stop immediately");
    const apply = await checkActions();
    if (width < 800)
      assert.ok(
        await p.evaluate(
          () =>
            document.querySelector("#choices").getBoundingClientRect().bottom <=
            document.querySelector("#geoActions").getBoundingClientRect().top,
        ),
        "Both intervention options fit above the action row",
      );
    await snap("apply");
    await p.mouse.click(apply.x, apply.y);
    assert.match(await p.innerText("#results"), /153,000/);
    await p.click("#why");
    await p.click("#close");
    await p.click("#undo");
    assert.ok(await p.isVisible("#commit"));
    await p.click("#revert");
    await p.click("#discard");
    await ask("Close Suez for 180 days");
    await ask("go to day 20");
    await ask("What if the Cape of Good Hope gets blocked too?");
    await p.click("#apply");
    await nigeria();
    await p.click("#next");
    assert.equal(await p.innerText("#day"), "Day 2");
    await p.click("#discard");
    assert.equal(await p.innerText("#day"), "Day 20");
    assert.match(await p.innerText("#results"), /No route/);
    assert.equal(calls, before);
    await p.click("#reset");
    await ask("What if Canada loses wheat for 45 days?");
    await p.locator("#projection").waitFor();
    assert.equal(await p.innerText("#end"), "/ 45");
    assert.ok(await p.isVisible("#storyKey"));
    await p.focus("#slider");
    await p.keyboard.press("End");
    assert.match(await p.innerText("#coordinates"), /United States/i);
    assert.match(await p.innerText("#impact"), /alternative suppliers/);
    await p.keyboard.press("Home");
    assert.match(await p.innerText("#coordinates"), /Canada/i);
    await ask("Go to day 15");
    await p.click("#play");
    await p.waitForFunction(() =>
      document.querySelector("#coordinates").textContent.includes("Japan"),
    );
    await p.click("#play");
    assert.match(await p.innerText("#impact"), /similar grades/);
    await p.click("#links button:nth-child(2)");
    assert.equal(await p.innerText("#day"), "Day 16");
    assert.match(await p.innerText("#coordinates"), /Japan/i);
    await ask("Make it 60 days");
    assert.equal(await p.innerText("#end"), "/ 60");
    await p.click("#choices button");
    assert.match(
      await p.innerText("#uncertainty"),
      /because stored wheat reaches buyers/,
    );
    await ask("Could mills import cheaper grain?");
    assert.equal(seen.preview.focus, "JP");
    assert.ok(seen.preview.model.assumptions.includes("Release stored grain"));
    assert.match(await p.innerText("#impact"), /Japanese mills/);
    assert.equal(
      await p.innerText("#choices [aria-pressed=true]"),
      "Release stored grain",
    );
    assert.equal(await p.innerText("#day"), "Day 21");
    assert.match(await p.innerText("#coordinates"), /Japan/i);
    await ask("Would this change demand?");
    assert.equal(seen.preview.focus, "JP");
    assert.equal(seen.preview.stage, 1);
    assert.ok(seen.preview.model.assumptions.includes("Release stored grain"));
    await snap("wheat");
    assert.match(await p.innerText("#uncertainty"), /accessible/);
    await p.click("#revert");
    await ask("Close Suez for 90 days");
    assert.match(await p.innerText("#uncertainty"), /90-day/);
    await p.click("#commit");
    assert.equal(await p.innerText("#end"), "/ 90");
    await p.click("#undo");
    await p.click("#discard");
    await ask("Nigeria stops producing oil");
    assert.equal(await p.innerText("#day"), "Step 1");
    await p.click("#next");
    assert.equal(await p.innerText("#day"), "Step 2");
    await ask("For thirty days");
    await p.click("#about");
    await p.click("#basis button:first-of-type");
    assert.match(await p.innerText("#coordinates"), /Madrid/i);
    await ask("Go to day 15");
    assert.equal(await p.innerText("#day"), "Day 15");
    await p.click("#choices button:first-child");
    assert.ok(await p.isHidden("#commit"));
    for (const [q, follow, expected, focus, origin, days] of [
      [
        "What if Canada loses its wheat harvest for 45 days?",
        reserves,
        reserveAnswer,
        "US",
        "CA",
        45,
      ],
      [
        "What if Taiwan stops exporting semiconductors for 60 days?",
        cars,
        carAnswer,
        "DE",
        "TW",
        60,
      ],
    ]) {
      await p.click("#reset");
      await ask(q);
      await p.locator("#projection").waitFor();
      await p
        .getByRole("button", { name: "United States", exact: true })
        .click();
      await ask(follow);
      assert.equal(seen.preview.focus, "US");
      assert.equal(seen.preview.day, 1);
      assert.equal(seen.preview.stage, 0);
      assert.equal(seen.targetPlace, focus);
      assert.equal(seen.preview.model.origin, origin);
      assert.equal(await p.innerText("#day"), "Day 1");
      assert.equal(await p.innerText("#end"), "/ " + days);
      assert.ok((await p.innerText("#impact")).includes(expected));
      assert.equal(
        await p.innerText("#places [aria-pressed=true]"),
        focus === "DE" ? "Germany" : "United States",
      );
      assert.ok(await p.isHidden("#commit"));
      if (focus === "DE") {
        assert.match(await p.innerText("#coordinates"), /Berlin/i);
        await snap("germany");
        await p.click("#revert");
        assert.doesNotMatch(await p.innerText("#places"), /Germany/);
      }
    }
    await p.click("#reset");
    const prior = calls;
    await ask("What if Nigeria stops producing oil for two weeks?");
    assert.equal(await p.innerText("#end"), "/ 14");
    await ask("for 3 months");
    assert.equal(await p.innerText("#end"), "/ 90");
    assert.match(
      await p.innerText("#projectionLabel"),
      /assuming 30 days per month/i,
    );
    await ask("92 days");
    assert.equal(await p.innerText("#end"), "/ 92");
    assert.doesNotMatch(await p.innerText("#projectionLabel"), /month/i);
    await p.click("#reset");
    await ask("What if Nigeria stops producing oil for 3 months?");
    assert.match(
      await p.innerText("#projectionLabel"),
      /assuming 30 days per month/i,
    );
    assert.equal(calls, prior);
    await p.click("#reset");
    await ask("What if Canada loses a partial harvest for 45 days?");
    assert.match(await p.innerText("#projectionLabel"), /partial response/i);
    assert.equal(await p.locator("#choices button").count(), 0);
    assert.equal(await p.innerText("#end"), "/ 45");
    assert.equal(calls, prior + 1);
    await p.click("#links button:nth-child(2)");
    assert.match(await p.innerText("#coordinates"), /United States/i);
    await p.click("#reset");
    await ask(
      "Canada loses wheat with an unsupported intervention for 45 days",
    );
    assert.match(await p.innerText("#projectionLabel"), /partial response/i);
    assert.equal(await p.locator("#choices button").count(), 0);
    assert.ok(!(await p.innerText("#projection")).includes(baselineHarm));
    await p.click("#reset");
    await ask("Canada loses wheat for 45 days and agencies build reserves");
    await p.getByRole("button", { name: buildWheat.action }).click();
    assert.ok((await p.innerText("#uncertainty")).includes(buildWheat.effect));
    assert.equal(await p.innerText("#day"), "Day 1");
    assert.equal(errors.length, 0);
    console.log("PASS", width);
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
}
