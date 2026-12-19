import { examples, mockServer } from "./mock-earth.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const requests = [];
// Additional provider transport fixture, intentionally absent from the demo menu.
const lab = [
  "Where might a Pacific astronomy consortium meet?",
  "Select Lima and link it to the other site.",
  "What could this partnership cost?",
];
const closure = "Simulate a full Suez Canal closure for 180 days.";
const oilShock = "What if oil disappeared tomorrow?";
const vulnerable =
  "Which three countries would be especially vulnerable? Mark them.";
const packets = [];
const mock = mockServer(
  (c, request) => {
    requests.push(c);
    packets.push(request);
  },
  ({ prompt, scene }) => {
    if (prompt === closure)
      return {
        answer: "Applied.",
        simulation: { scenario: "suez", days: 180 },
        ops: [{ op: "camera", place: "Egypt", zoom: 2 }],
      };
    if (prompt === oilShock)
      return {
        answer:
          "Illustratively, Saudi Arabia could lose export revenue while Japan could face a fuel shortage.",
        ops: [
          { op: "camera", place: "Asia", zoom: 1.1 },
          {
            op: "put",
            id: "supply",
            kind: "marker",
            places: ["SA"],
            label: "Export revenue",
          },
          {
            op: "put",
            id: "demand",
            kind: "marker",
            places: ["JPN"],
            label: "Fuel supply",
          },
        ],
      };
    if (prompt === vulnerable)
      return {
        answer:
          "Japan, South Korea and Singapore could face disruptions to fuel supplies.",
        ops: [
          {
            op: "put",
            kind: "marker",
            id: "exposed",
            places: ["Japan", "Republic of Korea", "Singapore Island"],
            label: "Fuel risk",
          },
        ],
      };
    if (prompt === lab[0])
      return {
        answer:
          "Lima and Quito could each host a planning meeting. Compare access for the visiting teams.",
        ops: [
          { op: "camera", place: "South America", zoom: 1.25 },
          {
            op: "put",
            kind: "marker",
            id: "venues",
            label: "Possible venues",
            places: ["Lima", "Quito"],
          },
        ],
      };
    if (prompt === lab[1])
      return {
        answer: "Lima is the host. The line represents cooperation with Quito.",
        ops: [
          {
            op: "put",
            id: "venues",
            kind: "marker",
            label: "Host",
            places: ["Lima"],
          },
          {
            op: "put",
            id: "exchange",
            kind: "path",
            places: scene.layers[0].places,
            label: "Research partnership",
          },
        ],
      };
    if (prompt === lab[2])
      return {
        answer:
          "We would need travel dates, attendance and venue quotes for an estimate.",
      };
  },
);
await new Promise((r) => mock.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + mock.address().port;
const browser = await chromium.launch({ channel: "chrome" });
const out = process.env.RIPPLE_SHOTS || "docs/canvas";
mkdirSync(out, { recursive: true });
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [375, 667],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.error(e);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
    p.on("dialog", (d) => d.accept());
    await p.route("**/*", (r) =>
      r.request().url().startsWith(url) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype,
        fill = proto.fillText,
        clear = proto.clearRect;
      window.labels = [];
      proto.clearRect = function (...args) {
        if (this.canvas.isConnected) window.labels = [];
        return clear.apply(this, args);
      };
      proto.fillText = function (...args) {
        if (this.canvas.isConnected) window.labels.push(args[0]);
        return fill.apply(this, args);
      };
    });
    const labels = () => p.evaluate(() => window.labels);
    await p.goto(url);
    await p.locator("#examples").waitFor();
    const shot = async (name) => {
      await p.waitForTimeout(1350);
      await p.screenshot({ path: out + "/" + name + "-" + width + ".png" });
    };
    const ask = async (i) => {
      const count = await p.locator("article").count();
      await p.fill("textarea", typeof i === "string" ? i : examples[i][0]);
      await p.keyboard.press("Enter");
      try {
        await p.locator("article").nth(count).waitFor();
      } catch (e) {
        console.error(i, await p.innerText("#notice"));
        throw e;
      }
      assert.equal(await p.innerText("#notice"), "");
      const box = await p.locator("form").boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height + 1);
    };
    const pixels = () =>
      p.evaluate(() => {
        const c = document.querySelector("canvas"),
          ctx = c.getContext("2d");
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let sum = 0,
          dimLand = 0,
          green = 0,
          white = 0;
        for (let i = 0; i < d.length; i += 4) {
          sum += d[i + 1];
          if (d[i + 3] > 230 && d[i + 1] - d[i] > 30) green++;
          if (d[i + 3] === 255 && d[i] > 30 && d[i] < 128) dimLand++;
          if (d[i + 3] === 255 && d[i] > 180) white++;
        }
        return { sum, green, white, dimLand };
      });
    await shot("welcome");
    async function centered() {
      for (const selector of ["canvas", "form"]) {
        const box = await p.locator(selector).boundingBox();
        assert.ok(
          box.height > 0 && Math.abs(box.x + box.width / 2 - width / 2) < 1,
        );
      }
      assert.ok(await p.isHidden("#toolbar"));
    }
    await centered();
    await p.fill("textarea", "What if");
    await centered();
    await ask(10);
    assert.equal(requests.at(-1).scene.layers.length, 0);
    assert.equal(await p.innerText("#layers"), "Layers · 0");
    await p.click("#new");
    await centered();
    const plain = await pixels();
    await ask(0);
    await shot("union");
    assert.ok(await p.isVisible("#toolbar"));
    const globe = await p.locator("canvas").boundingBox();
    if (width > 800) assert.ok(globe.x + globe.width / 2 > width * 0.65);
    assert.notDeepEqual(await pixels(), plain);
    await ask(1);
    assert.equal(requests.at(-1).scene.layers.length, 1);
    await shot("candidates");
    assert.deepEqual((await labels()).sort(), [
      "ADDIS ABABA",
      "LAGOS",
      "NAIROBI",
    ]);
    await ask(2);
    await p.waitForTimeout(120);
    assert.deepEqual(await labels(), ["LAGOS · CAPITAL"]);
    assert.match(requests.at(-1).history.at(-1).answer, /Addis/);
    await ask(3);
    await shot("rail");
    await ask(4);
    const cost = requests.at(-1).scene;
    await ask(5);
    assert.deepEqual(requests.at(-1).scene, cost);
    await shot("flights");
    await ask(6);
    const flight = requests.at(-1).scene;
    assert.deepEqual(flight.layers.slice(0, 2), cost.layers.slice(0, 2));
    assert.equal(flight.layers[2].kind, "flow");
    await shot("europe");
    assert.match(await p.innerText("#focus"), /Europe/i);
    await p.click("#layers");
    assert.match(await p.innerText("[data-id=transport]"), /Fare-free flights/);
    await p.click("#sheet .heading button");
    if (width !== 375) {
      const first = await pixels();
      await p.waitForTimeout(310);
      assert.notDeepEqual(await pixels(), first);
    }
    await ask(7);
    const refocused = { ...cost, camera: { place: "Europe", zoom: 1.09 } };
    await ask(8);
    assert.deepEqual(requests.at(-1).scene, refocused);
    await ask(9);
    assert.equal(requests.at(-1).scene.hidden[0].id, "transport");
    await ask(10);
    assert.deepEqual(requests.at(-1).scene, refocused);
    assert.match(await p.innerText("article:last-child"), /Yeast/);
    await ask(11);
    assert.deepEqual(requests.at(-1).scene, refocused);
    await shot("dark");
    const dark = await pixels();
    assert.ok(dark.dimLand > 100 && dark.white === 0, JSON.stringify(dark));
    assert.match(await p.innerText("#focus"), /Earth/i);
    assert.match(await p.innerText("#illustrative"), /Global darkness/i);
    await ask(12);
    await p.waitForTimeout(200);
    assert.ok((await pixels()).white > 10);
    await ask(13);
    await shot("japan");
    await ask(14);
    assert.ok(await p.isVisible("#apply"));
    assert.equal(await p.locator("iframe").count(), 0);
    await p.click("#dismiss");
    assert.equal(await p.locator("iframe").count(), 0);
    await ask(14);
    await p.click("#apply");
    const frame = p;
    await frame.locator("#day").waitFor();
    assert.equal(await frame.locator("#end").innerText(), "/ 30");
    assert.equal(await p.locator("iframe").count(), 0);
    assert.match(await p.innerText("#outcome"), /32.7/);
    await p.click("#layers");
    assert.equal(await p.locator(".layer[data-id=capital]").count(), 1);
    assert.equal(await p.locator(".layer[data-id=transport]").count(), 1);
    await shot("layers");
    await p.click(".layer[data-id=capital] button:last-child");
    await p.click("#layers");
    assert.match(await p.innerText(".layer[data-id=capital]"), /Hidden/);
    await p.click(".layer[data-id=capital] button:last-child");
    await p.click("#layers");
    assert.doesNotMatch(await p.innerText(".layer[data-id=capital]"), /Hidden/);
    await p.click("#sheet .heading button");
    await p.click("#new");
    await ask(lab[0]);
    await p.waitForTimeout(1250);
    assert.deepEqual((await labels()).sort(), ["LIMA", "QUITO"]);
    await ask(lab[1]);
    await p.waitForTimeout(200);
    assert.match((await labels()).join(" "), /LIMA · HOST/);
    await ask(lab[2]);
    await shot("observatories");
    const packet = packets.at(-1);
    assert.equal(packet.model, "auto");
    assert.equal(packet.messages[0].role, "system");
    assert.match(packet.messages[0].content, /Proactively illustrate/);
    const ctx = JSON.parse(packet.messages[1].content);
    assert.deepEqual(
      ctx.history.map((h) => h.user),
      lab.slice(0, 2),
    );
    assert.deepEqual(
      ctx.scene.layers.map((l) => l.places),
      [["Lima"], ["Lima", "Quito"]],
    );
    assert.equal(await p.innerText("#layers"), "Layers · 2");
    assert.deepEqual(packet.response_format, { type: "json_object" });
    await ask(closure);
    assert.doesNotMatch(await p.innerText("article:last-child"), /applied/i);
    assert.match(await p.innerText("#proposal"), /180 days/);
    assert.equal(await p.locator("iframe").count(), 0);
    await p.click("#dismiss");
    await ask(lab[2]);
    assert.deepEqual(requests.at(-1).scene, ctx.scene);
    await ask(closure);
    await p.click("#apply");
    await frame.locator("#day").waitFor();
    assert.equal(await frame.locator("#end").innerText(), "/ 180");
    assert.equal(await p.locator("iframe").count(), 0);
    assert.match(await p.innerText("#outcome"), /32.7/);
    await p.click("#new");
    await ask(oilShock);
    await ask(vulnerable);
    assert.match(
      await p.innerText("article:last-child"),
      /Could not locate Singapore Island/,
    );
    await ask(lab[2]);
    const partial = requests.at(-1);
    assert.equal(partial.scene.layers.length, 3);
    assert.deepEqual(partial.scene.layers.at(-1).places, [
      "Japan",
      "Republic of Korea",
    ]);
    assert.match(partial.history.at(-1).answer, /fuel supplies/);
    assert.equal(errors.length, 0);
    console.log("PASS", width);
    await p.close();
  }
} finally {
  mock.close();
  await browser.close();
}
