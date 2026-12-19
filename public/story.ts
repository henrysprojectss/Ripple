import {
  applyOps,
  checkEarth,
  empty,
  resolve,
  type Earth,
  type Op,
  type Tool,
} from "./canvas.ts";
import { numberWords } from "./intent.ts";
import { schedule, validEvent, type CorridorEvent } from "./suez.ts";
import { oilSnapshot, barrels } from "./oil.ts";

export type Side = "original" | "alternative";
export type Change = {
  title: string;
  reason: string;
  place?: string;
  ends?: string;
  ops: Op[];
  tool?: CorridorEvent | "resume";
  until?: number;
};
export type Entry = Change & { id: string; day: number };
export type Story = {
  duration: number;
  day: number;
  model: Tool["scenario"] | null;
  base: Earth;
  side: Side;
  fork: number | null;
  original: Entry[];
  alternative: Entry[];
};
const within = (n: number, max = 365) =>
  Number.isInteger(n) && n >= 1 && n <= max;
const text = (v: unknown, max: number) =>
  typeof v === "string" &&
  v.trim() &&
  v.length <= max &&
  !/[<>\u0000-\u0008]/.test(v);
const check = (ok: unknown) => {
  if (!ok) throw Error("timeline");
};
export function begin(
  duration: number,
  base: Earth = empty(),
  model: Story["model"] = null,
): Story {
  check(within(duration) && [null, "suez", "oil"].includes(model));
  return {
    duration,
    base: structuredClone(checkEarth(base)),
    day: 1,
    model,
    side: "original",
    fork: null,
    original: [],
    alternative: [],
  };
}
export function seek(s: Story, day: number) {
  check(within(day, s.duration));
  return { ...s, day };
}
export function prepare(prompt: string, current: number, duration: number) {
  const q = numberWords(prompt.toLowerCase().replace(/\s+/g, " "));
  const absolute = q.match(/\bday\s+(\d+)\b/),
    relative = q.match(
      /\b(forward|ahead|advance|back|rewind|backward)(?: by)? (\d+) days?\b/,
    );
  const navigating =
    /\b(?:jump|go|take me|rewind|skip|move|advance|visit|show|fast forward|return|branch|fork|switch|bring me|navigate)\b/.test(
      q,
    ) && !/(?:don't|do not|never)\b/.test(q);
  let day = current;
  if (navigating && absolute) day = Number(absolute[1]);
  else if (navigating && relative)
    day += Number(relative[2]) * (/back|rewind/.test(relative[1]) ? -1 : 1);
  if (
    !within(day, duration) ||
    (navigating &&
      absolute &&
      (/\d\.\d/.test(q) || q.match(/\bday\s+\d+/g)!.length > 1))
  )
    throw Error("day");
  return {
    day,
    branch: /\b(?:branch|fork|new future|alternative timeline)\b/.test(q),
  };
}
export function entries(s: Story, side = s.side, day = s.day) {
  return s[side].filter((e) => e.day <= day);
}
function live(rows: Entry[], day: number) {
  const ended = new Set(
    rows.filter((e) => !e.until || e.until >= day).map((e) => e.ends),
  );
  return rows.filter((e) => !ended.has(e.id) && (!e.until || e.until >= day));
}
export function at(s: Story, side = s.side, day = s.day) {
  const rows = entries(s, side, day),
    active = live(rows, day);
  let scene = structuredClone(s.base);
  for (const e of active) scene = applyOps(scene, e.ops);
  return { scene, active };
}
export function validateChange(
  c: Change,
  day: number,
  duration: number,
  model: Story["model"],
) {
  check(
    c &&
      Object.keys(c).every((k) =>
        ["title", "reason", "place", "ends", "ops", "tool", "until"].includes(
          k,
        ),
      ) &&
      text(c.title, 90) &&
      text(c.reason, 720) &&
      Array.isArray(c.ops) &&
      c.ops.every((o) => o.op === "camera" || o.op === "put"),
  );
  if (c.place !== undefined) resolve(c.place);
  if (c.ends !== undefined) check(/^e\d+$/.test(c.ends));
  if (c.until !== undefined) check(within(c.until, duration) && c.until >= day);
  if (c.tool !== undefined)
    check(
      c.tool === "resume"
        ? model === "oil"
        : model === "suez" &&
            validEvent(c.tool, duration) &&
            c.tool.start === day,
    );
  applyOps(empty(), c.ops);
}
export function forkAt(s: Story): Story {
  return {
    ...s,
    fork: s.day,
    side: "alternative",
    alternative: entries(s, "original"),
  };
}
export function commit(s: Story, c: Change, fork = false): Story {
  validateChange(c, s.day, s.duration, s.model);
  const base = fork ? forkAt(s) : s,
    rows = base[base.side];
  check(
    rows.length < 32 &&
      (!rows.length || rows.at(-1)!.day <= s.day) &&
      (!c.ends || at(base).active.some((e) => e.id === c.ends)),
  );
  check(
    !base.fork ||
      (base.side === "alternative" ? s.day >= base.fork : s.day > base.fork),
  );
  const id = "e" + (rows.length + 1);
  // Each event owns its illustrations. A later incident cannot overwrite an earlier marker.
  const ops = c.ops.map((o, i) =>
    o.op === "put" ? { ...o, id: `${id}-${i}` } : o,
  );
  const next = {
    ...base,
    [base.side]: [...rows, { ...c, ops, id, day: s.day }],
  };
  at(next);
  for (const e of next[next.side])
    if (e.until && e.until < next.duration) at(next, next.side, e.until + 1);
  return next;
}
export function calculation(s: Story, side = s.side) {
  const rows = entries(s, side);
  if (s.model === "oil") {
    const restart = rows.find((e) => e.tool === "resume")?.day ?? null,
      r = oilSnapshot(s.day, restart, "Nigeria");
    return `≈ ${barrels(r.gap)} barrels unshipped · ${r.halted} days × 1.3M b/d (EIA 2024). No catch-up.`;
  }
  if (s.model === "suez") {
    const r = schedule(
      s.day,
      rows.flatMap((e) => (e.tool && e.tool !== "resume" ? [e.tool] : [])),
    );
    return (
      (r.route
        ? `${r.route} · ${r.days!.toFixed(1)} sailing days at 15 knots`
        : "No modeled route or ETA") +
      ` · ${r.diverted} diverted · ${r.held} held`
    );
  }
  return "";
}
export function delta(s: Story) {
  if (!s.fork) return "No alternative yet.";
  const a = at(s, "original").active,
    b = at(s, "alternative").active;
  const only = (left: Entry[], right: Entry[]) =>
    left
      .filter(
        (e) => !right.some((x) => JSON.stringify(x) === JSON.stringify(e)),
      )
      .map((e) => e.title)
      .join(" · ") || "No distinct events";
  return `Day ${s.day} · ${s.day < s.fork ? "Shared past" : `Forked on day ${s.fork}`}\nOriginal: ${only(a, b)} ${calculation(s, "original")}\nAlternative: ${only(b, a)} ${calculation(s, "alternative")}`;
}
export function summary(s: Story) {
  const { day, duration, model, side, fork } = s;
  const active = at(s).active.map(
    ({ id, day, title, place, reason, until }) => ({
      id,
      day,
      title,
      reason,
      ...(place ? { place } : {}),
      ...(until ? { until } : {}),
    }),
  );
  return {
    day,
    duration,
    model,
    side,
    fork,
    active,
    calculated: calculation(s),
    comparison: fork ? delta(s) : "",
  };
}
export function storyInput(t: ReturnType<typeof summary>) {
  check(
    t &&
      Object.keys(t).sort().join() ===
        "active,calculated,comparison,day,duration,fork,model,side" &&
      within(t.duration) &&
      within(t.day, t.duration) &&
      [null, "oil", "suez"].includes(t.model) &&
      ["original", "alternative"].includes(t.side) &&
      (t.fork === null ? t.side === "original" : within(t.fork, t.duration)) &&
      Array.isArray(t.active) &&
      t.active.length <= 32 &&
      typeof t.calculated === "string" &&
      t.calculated.length < 500 &&
      typeof t.comparison === "string" &&
      t.comparison.length < 8000,
  );
  for (const e of t.active) {
    check(
      e &&
        Object.keys(e).every((k) =>
          ["title", "reason", "place", "id", "day", "until"].includes(k),
        ) &&
        within(e.day, t.day) &&
        text(e.title, 90) &&
        text(e.reason, 720) &&
        /^e\d+$/.test(e.id) &&
        (!e.until || within(e.until, t.duration)),
    );
    if (e.place) resolve(e.place);
  }
  return t;
}
export function share(s: Story) {
  return { version: 1, story: structuredClone(s) };
}
export function restore(packet: ReturnType<typeof share>): Story {
  check(
    packet?.version === 1 &&
      Object.keys(packet).sort().join() === "story,version",
  );
  const s = packet.story;
  check(
    s &&
      Object.keys(s).sort().join() ===
        "alternative,base,day,duration,fork,model,original,side" &&
      Array.isArray(s.original) &&
      Array.isArray(s.alternative) &&
      s.original.length <= 32 &&
      s.alternative.length <= 32,
  );
  const initial = begin(s.duration, s.base, s.model);
  for (const side of ["original", "alternative"] as const) {
    let replay = initial;
    for (const e of s[side]) {
      const { id, day, ...change } = e;
      replay = commit(seek(replay, day), change);
      check(
        id === replay.original.at(-1)!.id &&
          JSON.stringify(e.ops) === JSON.stringify(replay.original.at(-1)!.ops),
      );
    }
  }
  check(
    s.fork !== null
      ? within(s.fork, s.duration) &&
          JSON.stringify(entries(s, "original", s.fork - 1)) ===
            JSON.stringify(entries(s, "alternative", s.fork - 1))
      : !s.alternative.length && s.side === "original",
  );
  check(["original", "alternative"].includes(s.side));
  return seek(s, s.day);
}
