import { directorInput, direct } from "./director.mjs";
import { earthReply } from "./earth-wire.mjs";
import { checkInput } from "./public/canvas.ts";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import {
  reasoning,
  runtime,
  valid,
  chatContext,
  safeReply,
} from "./reasoning.mjs";
const files = new Set([
  "index.html",
  "simulator.html",
  "earth.ts",
  "story.ts",
  "earth.css",
  "canvas.ts",
  "paint.ts",
  "earth-data.ts",
  "style.css",
  "land.json",
  "app.ts",
  "atlas.ts",
  "geography.ts",
  "projection.ts",
  "globe.ts",
  "session.ts",
  "intent.ts",
  "suez.ts",
  "oil.ts",
  "evidence.ts",
]);
const types = {
  ts: "text/javascript",
  css: "text/css",
  html: "text/html",
  json: "application/json",
};
export function createServer(options = {}) {
  const explain = reasoning(options);
  const pendingRequests = new Map();
  return http.createServer(async (req, res) => {
    const send = (code, body = "", type = "application/json") => {
      res.writeHead(code, {
        "Content-Type": type + "; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'self'; frame-ancestors " +
          (req.url === "/simulator.html" ? "'self'" : "'none'") +
          "; base-uri 'none'; form-action 'self'",
        "Cache-Control": "no-store",
      });
      res.end(body);
    };
    const host = req.headers.host;
    if (
      !options.hosted && !["localhost", "127.0.0.1"].some(
        (h) => host === h + ":" + req.socket.localPort,
      )
    )
      return send(403);
    if (options.mock && req.url === "/api/examples" && req.method === "GET")
      return send(200, JSON.stringify(options.examples));
    const earth = req.url === "/api/earth";
    if (req.method === "GET" && req.url === "/api/mode")
      return send(
        200,
        JSON.stringify({
          mode: options.mock ? "mock" : options.earth ? "connected" : "offline",
        }),
      );
    const chat = req.url === "/api/chat";
    if (
      (earth || chat || req.url === "/api/effects") &&
      req.method === "POST"
    ) {
      if (req.headers.origin !== (options.hosted ? "https://" : "http://") + host) return send(403);
      if (req.headers["content-type"] !== "application/json") return send(415);
      let input = "";
      try {
        req.setEncoding("utf8");
        for await (const chunk of req) {
          input += chunk;
          if (input.length > (earth ? 100000 : chat ? 8192 : 2048))
            return send(413);
        }
        input = JSON.parse(input);
        if (earth)
          input = Object.hasOwn(input, "timeline")
            ? directorInput(input)
            : checkInput(input);
        else if (chat) {
          input = chatContext(input);
          if (!input) return send(400);
        } else if (!valid(input)) return send(400);
      } catch {
        return send(400);
      }
      try {
        if (earth && !options.earth)
          return send(503, JSON.stringify({ error: "disabled" }));
        if (chat && !options.converse)
          return send(503, JSON.stringify({ error: "disabled" }));
        const key = JSON.stringify([req.url, input]);
        let job = pendingRequests.get(key);
        if (!job) {
          job = Promise.resolve()
            .then(async () =>
              earth
                ? (Object.hasOwn(input, "timeline") ? direct : earthReply)(
                    input,
                    await options.earth(input),
                  )
                : chat
                  ? safeReply(input, await options.converse(input))
                  : explain(input),
            )
            .finally(() => pendingRequests.delete(key));
          pendingRequests.set(key, job);
        }
        return send(200, JSON.stringify(await job));
      } catch (err) {
        if (
          earth &&
          [
            "answer",
            "layer",
            "scene",
            "operations",
            "operation",
            "simulation",
            "undo",
            "missing",
            "place",
          ].includes(err?.message)
        )
          return send(422, JSON.stringify({ error: err.message }));
        if (chat || earth) {
          // Map only known failure signatures. Never expose provider payloads.
          const reasons = new Map([
            ["Request limit reached", "limit"],
            ["Reply exceeded token limit", "truncated"],
            ["Missing reply", "empty"],
            ["Invalid JSON reply", "json"],
            ["Invalid reply", "shape"],
            ["Placeholder reply", "placeholder"],
            ["Invalid projection reply", "projection"],
            ["Context mismatch reply", "context"],
            ["Invalid answer reply", "answer"],
          ]);
          const error =
            err?.name === "TimeoutError"
              ? "timeout"
              : /^Provider HTTP (429|402)/.test(err?.message)
                ? "quota"
                : /^Provider HTTP (401|403)/.test(err?.message)
                  ? "access"
                  : (reasons.get(err?.message) ?? "provider");
          return send(503, JSON.stringify({ error }));
        }
        return send(503);
      }
    }
    const file = req.url.split("?")[0].slice(1) || "index.html";
    if (req.method !== "GET" || !files.has(file)) return send(404);
    try {
      const text = await readFile(
          new URL("./public/" + file, import.meta.url),
          "utf8",
        ),
        ext = file.split(".").pop();
      send(200, ext === "ts" ? stripTypeScriptTypes(text) : text, types[ext]);
    } catch {
      send(500);
    }
  });
}
if (import.meta.main)
  createServer(runtime(process.env)).listen(4173, "127.0.0.1", () =>
    console.log("RIPPLE · http://127.0.0.1:4173"),
  );
