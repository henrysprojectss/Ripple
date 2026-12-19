import { createServer } from "../server.mjs";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const local = join(
  homedir(),
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs",
);
export async function setup(
  t,
  viewport = { width: 390, height: 844 },
  events = [
    {
      title: "Strait closes",
      place: "Strait of Hormuz",
      reason: "Shipping may slow.",
    },
  ],
) {
  const server = createServer({
    mock: true,
    earth: async ({ prompt, timeline }) => {
      if (prompt.includes("30 days"))
        return {
          answer: "A 30-day closure could delay shipments.",
          event: events[0],
          ops: [
            { op: "camera", place: "Strait of Hormuz", zoom: 2.2 },
            {
              op: "put",
              id: "link",
              kind: prompt.includes("areas only") ? "area" : "flow",
              label: "Exposure",
              places: ["Oman", "Japan"],
            },
          ],
        };
      if (prompt.includes("reopen") || prompt.includes("Rewind"))
        return {
          answer: "Reopening may ease supply pressure.",
          event: {
            title: "Strait reopens",
            place: "Strait of Hormuz",
            reason: "Transit could resume.",
            ends: "e1",
          },
        };
      if (prompt.includes("bridge"))
        return {
          answer: "German logistics could slow.",
          event: {
            title: "Bridge outage",
            place: "DE",
            reason: "Freight may be delayed.",
          },
        };
      return {
        answer:
          "At day " + timeline?.day + ", the active effects may interact.",
        ops: [{ op: "camera", place: "Japan", zoom: 1.7 }],
      };
    },
  });
  const { chromium } = await import(
    process.env.PLAYWRIGHT_PATH || (existsSync(local) ? local : "playwright")
  );
  await new Promise((r, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", r),
  );
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    timeout: 8000,
  });
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  await page.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/")
      ? r.continue()
      : r.abort(),
  );
  await page.goto(origin);
  await page.locator("#examples").waitFor();
  async function ask(q) {
    const count = await page.locator("article").count();
    await page.fill("textarea", q);
    await page.keyboard.press("Enter");
    await page.locator("article").nth(count).waitFor({ state: "attached" });
  }
  return { origin, page, ask };
}
