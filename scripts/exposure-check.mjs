import assert from "node:assert/strict";
import { createServer } from "../server.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const live = process.argv.includes("--live");
const server = live
  ? null
  : createServer({
      earth: async ({ prompt, timeline }) => {
        if (!timeline)
          return {
            answer: "A disruption could put pressure on buyers.",
            event: {
              title: "Shipping disruption",
              place: "Strait of Hormuz",
              reason: "Cargo may face disruption.",
            },
            ops: [
              { op: "camera", place: "Strait of Hormuz", zoom: 2 },
              {
                op: "put",
                kind: "flow",
                id: "east",
                places: ["Strait of Hormuz", "IN"],
                label: "India",
              },
            ],
          };
        if (prompt.includes("Canada"))
          return {
            answer: "Canada could see indirect impacts.",
            ops: [{ op: "camera", place: "Canada", zoom: 3 }],
          };
        return { answer: "The US could experience higher costs." };
      },
    });
if (server) await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = live
  ? "http://127.0.0.1:4186"
  : "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome", timeout: 8000 });
try {
  for (const width of live ? [1440] : [1440, 390, 375]) {
    const page = await browser.newPage({
      viewport: {
        width,
        height: width === 1440 ? 900 : width === 390 ? 844 : 667,
      },
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(live ? 42000 : 5000);
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(origin + "/")
        ? r.continue()
        : r.abort(),
    );
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", async (r) => {
      if (r.url().endsWith("/api/earth")) {
        const d = await r.json();
        console.log(
          "Earth",
          r.status(),
          d.event?.title ?? "follow-up",
          d.ops?.map((o) => o.op + ":" + (o.places || o.place)) || d.error,
        );
      }
    });
    // Observe actual canvas drawing, including clipping, rather than inspecting layer state alone.
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      for (const k of [
        "clearRect",
        "fillText",
        "beginPath",
        "moveTo",
        "lineTo",
        "stroke",
        "arc",
      ]) {
        const orig = proto[k];
        proto[k] = function (...args) {
          if (this.canvas.isConnected) {
            if (k === "clearRect")
              window.frameCheck = { labels: [], pins: [], paths: [], line: [] };
            const f = window.frameCheck;
            if (f) {
              if (k === "fillText") f.labels.push(args.slice(0, 3));
              if (k === "beginPath") f.line = [];
              if (k === "moveTo" || k === "lineTo") f.line.push(args);
              if (k === "arc" && args[2] === 5) f.pins.push(args.slice(0, 2));
              if (k === "stroke" && this.getLineDash().length)
                f.paths.push({ width: this.lineWidth, line: f.line.slice() });
            }
          }
          return orig.apply(this, args);
        };
      }
    });
    await page.goto(origin);
    await page.waitForFunction(
      () => document.querySelector("#status").textContent === "AI",
    );
    async function ask(q) {
      const n = await page.locator("article").count();
      await page.fill("textarea", q);
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        (n) =>
          document.querySelectorAll("article").length > n ||
          (!document.querySelector("#send").disabled &&
            document.querySelector("#notice").textContent),
        n,
      );
      assert.equal(await page.innerText("#notice"), "");
      await page.waitForTimeout(1320);
    }
    await ask("What if the Strait of Hormuz closed for 30 days?");
    assert.equal(await page.innerText("#day"), "Day 1");
    const previous = await page.innerText("#eventlist");
    const before = await page.innerText("#layers");
    for (const [i, [prompt, country]] of [
      ["how does this affect the US", "UNITED STATES"],
      ["What about Canada?", "CANADA"],
      ["How would the U.S.A. be affected?", "UNITED STATES"],
    ].entries()) {
      await ask(prompt);
      await page.screenshot({
        path: `/private/tmp/exposure-${live ? "live" : "mock"}-${width}-${i}.png`,
      });
      const { labels, pins, paths, w, h } = await page.evaluate(() => ({
        ...window.frameCheck,
        w: document.querySelector("canvas").clientWidth,
        h: document.querySelector("canvas").clientHeight,
      }));
      console.log(
        width,
        country,
        labels.map((v) => v[0]),
        paths.map((p) => p.line.length),
      );
      const highlights = paths.filter((p) => p.width > 3);
      assert.equal(highlights.length, 1);
      const line = highlights[0].line;
      assert.equal(line.length, 81);
      for (const [x, y] of line) assert.ok(x >= 0 && x < w && y >= 0 && y < h);
      for (const [j, label] of ["STRAIT OF HORMUZ", country].entries()) {
        assert.equal(labels.filter((l) => l[0] === label).length, 1);
        assert.ok(
          pins.some(
            ([x, y]) =>
              Math.hypot(x - line[j * 80][0], y - line[j * 80][1]) < 1,
          ),
        );
      }
      assert.equal(await page.innerText("#day"), "Day 1");
      assert.equal(await page.innerText("#eventlist"), previous);
      assert.equal(await page.innerText("#layers"), before);
      assert.equal(await page.isVisible("#proposal"), false);
      assert.match(await page.innerText("#illustrative"), /not a route/i);
      if (!live) assert.ok(paths.length >= 2, "India link preserved");
    }
    await page.reload();
    await page.locator("#day").waitFor();
    await page.waitForTimeout(1350);
    assert.match(await page.innerText("#focus"), /United States/i);
    assert.ok(await page.locator("canvas.drag").count());
    await page.click("#fit");
    assert.equal(await page.locator("canvas.drag").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS", width);
    await page.close();
  }
} finally {
  await browser.close();
  server?.close();
}
