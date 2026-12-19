import { createServer } from "../server.mjs";
import { runtime } from "../reasoning.mjs";

// Only production receives a provider secret. The Vercel firewall also
// caps API submissions per IP independently of this instance.
const server = createServer({
  ...runtime({
    RIPPLE_PROVIDER: "nexus",
    RIPPLE_AI: "enabled",
    RIPPLE_MODEL: "auto",
    RIPPLE_NEXUS_KEY: process.env.RIPPLE_NEXUS_KEY,
    RIPPLE_LIMIT: "100",
  }),
  hosted: true,
});
const bursts = new Map();
export default function handler(req, res) {
  const path = req.url.split("?")[0];
  if (!/^\/api\/(mode|earth|chat|effects)$/.test(path)) return res.writeHead(404).end();
  if (req.method === "POST") {
    const now = Date.now();
    const ip = req.headers["x-vercel-forwarded-for"] || req.socket.remoteAddress;
    for (const [key, entry] of bursts) if (now >= entry.end) bursts.delete(key);
    const entry = bursts.get(ip) || { end: now + 60000, count: 0 };
    bursts.set(ip, entry);
    if (++entry.count > 4) {
      res.writeHead(429, { "Content-Type": "application/json", "Retry-After": Math.ceil((entry.end-now)/1000) });
      return res.end(JSON.stringify({error:"burst"}));
    }
  }
  req.url = path;
  server.emit("request", req, res);
}
