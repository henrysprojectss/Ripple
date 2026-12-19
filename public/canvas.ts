import { areas, codes, groups, towns } from "./earth-data.ts";
import { geography } from "./geography.ts";
import type { Point } from "./atlas.ts";

export type Place = {
  name: string;
  p: Point;
  codes: string[];
  kind: "city" | "country" | "region" | "world";
};
const catalog = new Map<string, Place | null>();
const key = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/[-_ ]+/g, " ")
    .trim();
const add = (s: string, p: Place) => catalog.set(key(s), p);
const world: Place = { name: "Earth", p: [14, 12], codes: [], kind: "world" };
for (const n of ["Earth", "World", "global"]) add(n, world);
for (const [name, codes] of Object.entries(groups)) {
  const ps = codes.map((c) => areas[c]?.[1]).filter(Boolean);
  const avg = (fn: (p: Point) => number) =>
    ps.reduce((v, p) => v + fn(p), 0) / ps.length;
  const deg = Math.PI / 180;
  const lon =
    Math.atan2(
      avg((p) => Math.sin(p[0] * deg)),
      avg((p) => Math.cos(p[0] * deg)),
    ) / deg;
  const region: Place = {
    name,
    p: [lon, avg((p) => p[1])],
    codes,
    kind: "region",
  };
  add(name, region);
  add(
    name
      .replace("Western", "West")
      .replace("Northern", "North")
      .replace("Eastern", "East")
      .replace("Southern", "South")
      .replace("Middle", "Central"),
    region,
  );
}
for (const [code, [name, p]] of Object.entries(areas)) {
  const country: Place = {
    name: geography[code]?.name ?? name,
    p,
    codes: [code],
    kind: "country",
  };
  for (const n of [code, name, country.name]) add(n, country);
}
// Small territories missing from the low-resolution polygons still have
// tzdb reference points for markers, camera targets and connections.
const paintedCodes = new Set(codes.match(/../g));
for (const [code, { name, p }] of Object.entries(geography)) {
  if (areas[code]) continue;
  const country: Place = { name, p, codes: [code], kind: "country" };
  add(code, country);
  add(name, country);
}
const aliases: Record<string, string[]> = {
  US: ["USA", "U.S.", "U.S.A.", "United States of America"],
  GB: [
    "UK",
    "U.K.",
    "GBR",
    "United Kingdom of Great Britain and Northern Ireland",
  ],
  AE: ["UAE", "U.A.E.", "ARE"],
  SA: ["SAU", "Kingdom of Saudi Arabia"],
  KR: ["KOR", "South Korea", "Republic of Korea", "Korea, Republic of", "ROK"],
  KP: ["PRK", "DPRK", "Democratic People's Republic of Korea"],
  CN: ["CHN", "People's Republic of China"],
  TW: ["TWN"],
  IN: ["IND"],
  JP: ["JPN"],
  SG: ["SGP"],
  BH: ["BHR"],
  HK: ["Hong Kong", "HKG"],
  MO: ["Macau", "Macao", "MAC"],
  NG: ["NGA"],
  ZA: ["ZAF"],
  EG: ["EGY"],
  KE: ["KEN"],
  GH: ["GHA"],
  LY: ["LBY"],
  DZ: ["DZA"],
  AO: ["AGO"],
  CI: ["Ivory Coast"],
  CD: ["DR Congo", "DRC", "Congo-Kinshasa"],
  CG: ["Congo-Brazzaville"],
  ES: ["ESP"],
  DE: ["DEU"],
  FR: ["FRA"],
  IT: ["ITA"],
  NL: ["NLD"],
  PT: ["PRT"],
  NO: ["NOR"],
  RU: ["RUS"],
  UA: ["UKR"],
  TR: ["TUR"],
  IQ: ["IRQ"],
  IR: ["IRN", "Islamic Republic of Iran"],
  KW: ["KWT"],
  QA: ["QAT"],
  OM: ["OMN"],
  IL: ["ISR"],
  JO: ["JOR"],
  PK: ["PAK"],
  BD: ["BGD"],
  LK: ["LKA"],
  VN: ["VNM", "Viet Nam"],
  PH: ["PHL"],
  ID: ["IDN"],
  MY: ["MYS"],
  TH: ["THA"],
  AU: ["AUS"],
  NZ: ["NZL"],
  CA: ["CAN"],
  MX: ["MEX"],
  BR: ["BRA"],
  AR: ["ARG"],
  VE: ["VEN"],
  CL: ["CHL"],
  CO: ["COL"],
  PE: ["PER"],
  "South-Eastern Asia": ["Southeast Asia", "Southeastern Asia"],
};
for (const [code, names] of Object.entries(aliases)) {
  const match = catalog.get(key(code));
  if (match) for (const name of names) add(name, match);
}
for (const [name, c, p] of towns) {
  const city: Place = { name, p, codes: [], kind: "city" };
  add(name + ", " + c, city);
  if (geography[c]) add(name + ", " + geography[c].name, city);
  const existing = catalog.get(key(name));
  if (!catalog.has(key(name))) add(name, city);
  else if (existing?.kind === "city") catalog.set(key(name), null);
}
// Approximate reference points for geographic features absent from the town catalog.
for (const [name, lon, lat] of [
  ["Strait of Hormuz", 56.45, 26.57],
  ["Strait of Malacca", 101.2, 2.85],
  ["Bosphorus", 29.05, 41.12],
  ["Suez Canal", 32.35, 30.6],
  ["Cape of Good Hope", 18.47, -34.36],
  ["Bab el-Mandeb", 43.33, 12.58],
  ["Panama Canal", -79.65, 9.1],
  ["Red Sea", 38.6, 20.1],
  ["Persian Gulf", 51.8, 26.3],
  ["Rotterdam", 4.1, 51.96],
  ["Bonny Island", 7.17, 4.43],
  ["Indian Ocean", 79, -12],
  ["Pacific Ocean", -150, 0],
  ["Atlantic Ocean", -35, 10],
] as const)
  add(name, { name, p: [lon, lat], codes: [], kind: "city" });
export function resolve(ref: string) {
  if (
    typeof ref !== "string" ||
    ref.length > 80 ||
    /[<>\p{Cc}\p{Cf}]/u.test(ref)
  )
    throw Error("place");
  const p = catalog.get(key(ref));
  if (!p) throw Error("place");
  return p;
}
export const palette = {
  ice: "#c4d6e6",
  gold: "#e5c78f",
  mint: "#accbc5",
  violet: "#c7bedc",
  white: "#f6f8ff",
  rose: "#e2bcb8",
};
type Color = keyof typeof palette;
export type Layer = {
  id: string;
  kind: "area" | "marker" | "label" | "path" | "flow" | "light";
  label: string;
  places: string[];
  color?: Color;
  level?: number;
};
export type Earth = {
  camera: { place: string; zoom: number };
  layers: Layer[];
  hidden: Layer[];
};
export type Op =
  | ({ op: "put" } & Layer)
  | { op: "camera"; place: string; zoom: number }
  | { op: "remove" | "restore"; id: string }
  | { op: "undo" };
export type Tool = { scenario: "suez" | "oil"; days: number };
export type Turn = { user: string; answer: string; changes: string[] };
export const empty = (): Earth => ({
  camera: { place: "Earth", zoom: 1 },
  layers: [],
  hidden: [],
});
const shape = (v: any, keys: string[]) =>
  v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).every((k) => keys.includes(k));
const short = (v: unknown, max: number) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  v.length <= max &&
  !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v);
const idOK = (v: unknown) =>
  typeof v === "string" && /^[a-z][a-z0-9_-]{0,31}$/.test(v);
const zoomOK = (z: number) => Number.isFinite(z) && z >= 0.7 && z <= 4;
function layerFields(l: Layer) {
  if (
    !shape(l, ["id", "label", "kind", "places", "color", "level"]) ||
    !idOK(l.id) ||
    !short(l.label, 48) ||
    /[<>\n]/.test(l.label) ||
    !["area", "marker", "label", "path", "flow", "light"].includes(l.kind) ||
    !Array.isArray(l.places) ||
    l.places.length < 1 ||
    l.places.length > 12
  )
    return false;
  if (
    l.color !== undefined &&
    (typeof l.color !== "string" || !Object.hasOwn(palette, l.color))
  )
    return false;
  if (
    l.kind === "light"
      ? typeof l.level !== "number" ||
        !Number.isFinite(l.level) ||
        l.level < 0 ||
        l.level > 1
      : l.level !== undefined
  )
    return false;
  if (l.kind === "path" || l.kind === "flow") return l.places.length >= 2;
  return l.kind !== "label" || l.places.length === 1;
}
function drawable(place: Place) {
  return place.kind !== "country" || paintedCodes.has(place.codes[0]);
}
function layerOK(l: Layer) {
  if (!layerFields(l)) return false;
  const places = l.places.map(resolve);
  if (l.kind === "area" || l.kind === "light") {
    if (!places.every(drawable)) throw Error("place");
    return places.every((p) => p.kind !== "city");
  }
  if (places.some((p) => p.kind === "world")) return false;
  if (l.kind === "path" || l.kind === "flow")
    return (
      places.length > 1 && places.every((p, i) => !i || p !== places[i - 1])
    );
  return l.kind !== "label" || places.length === 1;
}
export function checkEarth(s: Earth) {
  if (
    !shape(s, ["camera", "layers", "hidden"]) ||
    !shape(s.camera, ["place", "zoom"]) ||
    !zoomOK(s.camera.zoom) ||
    !resolve(s.camera.place) ||
    !Array.isArray(s.layers) ||
    !Array.isArray(s.hidden) ||
    s.layers.length > 16 ||
    s.hidden.length > 16
  )
    throw Error("scene");
  const all = [...s.layers, ...s.hidden];
  if (
    !all.every(layerOK) ||
    new Set(all.map((l) => l.id)).size !== all.length ||
    s.layers.reduce((n, l) => n + l.places.length, 0) > 72
  )
    throw Error("scene");
  return s;
}
export function checkInput(data: any) {
  if (
    !shape(data, ["prompt", "scene", "history", "canUndo"]) ||
    !short(data.prompt, 1600) ||
    typeof data.canUndo !== "boolean" ||
    !Array.isArray(data.history) ||
    data.history.length > 10 ||
    !data.history.every(
      (t: any) =>
        shape(t, ["user", "answer", "changes"]) &&
        short(t.user, 1600) &&
        short(t.answer, 3500) &&
        Array.isArray(t.changes) &&
        t.changes.length <= 12 &&
        t.changes.every((c: any) => short(c, 128)),
    )
  )
    throw Error("context");
  checkEarth(data.scene);
  return data;
}
export function applyOps(scene: Earth, ops: Op[]) {
  if (!Array.isArray(ops) || ops.length > 12) throw Error("operations");
  const s = structuredClone(checkEarth(scene));
  for (const op of ops) {
    if (!op || typeof op !== "object") throw Error("operation");
    if (
      op.op === "camera" &&
      shape(op, ["op", "place", "zoom"]) &&
      zoomOK(op.zoom)
    ) {
      resolve(op.place);
      s.camera = { place: op.place, zoom: op.zoom };
      continue;
    }
    if (op.op === "put") {
      const { op: _, ...layer } = op;
      if (!layerOK(layer) || s.hidden.some((l) => l.id === layer.id))
        throw Error("layer");
      const i = s.layers.findIndex((l) => l.id === layer.id);
      if (i === -1) s.layers.push(layer);
      else s.layers[i] = layer;
      continue;
    }
    if (
      (op.op === "remove" || op.op === "restore") &&
      shape(op, ["op", "id"]) &&
      idOK(op.id)
    ) {
      const [src, dst] =
        op.op === "remove" ? [s.layers, s.hidden] : [s.hidden, s.layers];
      const i = src.findIndex((l) => l.id === op.id);
      if (i < 0) throw Error("missing");
      dst.push(...src.splice(i, 1));
      if (dst === s.hidden && dst.length > 16) dst.shift();
      continue;
    }
    throw Error("operation");
  }
  if (globalDark(s) && !globalDark(scene))
    s.camera = { place: "Earth", zoom: 1 };
  return checkEarth(s);
}
export function validateReply(
  input: { scene: Earth; canUndo: boolean },
  raw: any,
) {
  if (!shape(raw, ["answer", "ops", "simulation"]) || !short(raw.answer, 3500))
    throw Error("answer");
  const ops: Op[] = raw.ops === undefined ? [] : raw.ops;
  const sim: Tool | undefined = raw.simulation;
  if (
    sim !== undefined &&
    (!shape(sim, ["scenario", "days"]) ||
      !["oil", "suez"].includes(sim.scenario) ||
      !Number.isInteger(sim.days) ||
      sim.days < 1 ||
      sim.days > 365 ||
      ops.length)
  )
    throw Error("simulation");
  if (
    Array.isArray(ops) &&
    ops.length === 1 &&
    ops[0]?.op === "undo" &&
    shape(ops[0], ["op"])
  ) {
    if (!input.canUndo) throw Error("undo");
    return {
      answer: "Restored the layers from before the last map edit.",
      ops,
      simulation: undefined,
    };
  } else {
    try {
      applyOps(input.scene, ops);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "place") throw error;
      if (sim !== undefined) throw error;
      return recoverMap(input, raw);
    }
  }
  return { answer: raw.answer as string, ops, simulation: sim };
}

export function globalDark(scene: Earth) {
  return (
    scene.layers.findLast(
      (l) =>
        l.kind === "light" && l.places.some((p) => resolve(p).kind === "world"),
    )?.level === 0
  );
}
// Camera-only turns are navigation. A later undo keeps the navigated view
// while reverting the most recent change to layers.
export function edit(scene: Earth, stack: Earth[], ops: Op[]) {
  if (ops.length === 1 && ops[0].op === "undo") {
    if (!stack.length) throw Error("undo");
    return { scene: stack.at(-1)!, stack: stack.slice(0, -1) };
  }
  const next = applyOps(scene, ops);
  const changed =
    JSON.stringify([scene.layers, scene.hidden]) !==
    JSON.stringify([next.layers, next.hidden]);
  return {
    scene: next,
    stack: changed
      ? [...stack.slice(-19), scene]
      : stack.map((s) => ({ ...s, camera: next.camera })),
  };
}

// Only geographic misses are recoverable. Validate the original envelope and
// layer fields before filtering, then validate the entire resulting transaction.
function recoverMap(
  input: { scene: Earth; canUndo: boolean },
  raw: { ops: Op[]; answer: string },
) {
  let skipped = false;
  const missing = new Set<string>();
  const outlines = new Set<string>();
  const ops: Op[] = [];
  function lookup(ref: string) {
    if (
      typeof ref !== "string" ||
      ref.length > 80 ||
      !/^[\p{L}\p{M}][\p{L}\p{M} .,'’()&_/–-]*$/u.test(ref)
    )
      throw Error("place");
    const place = catalog.get(key(ref));
    if (!place) missing.add(ref);
    return place;
  }
  for (const op of raw.ops) {
    if (op?.op === "camera") {
      if (!shape(op, ["op", "place", "zoom"]) || !zoomOK(op.zoom))
        throw Error("operation");
      if (lookup(op.place)) ops.push(op);
    } else if (op?.op === "put") {
      const { op: _, ...layer } = op;
      if (!layerFields(layer)) throw Error("layer");
      const area = op.kind === "area" || op.kind === "light";
      const places = op.places.filter((ref) => {
        const p = lookup(ref);
        if (!p) return false;
        if (area && !drawable(p)) {
          outlines.add(p.name);
          return false;
        }
        if (area ? p.kind === "city" : p.kind === "world") throw Error("layer");
        return true;
      });
      // Never join across a missing stop or partially overwrite an existing layer.
      if (
        places.length !== op.places.length &&
        (op.kind === "flow" ||
          op.kind === "path" ||
          input.scene.layers.some((l) => l.id === op.id))
      ) {
        skipped = true;
        continue;
      }
      if (places.length) ops.push({ ...op, places });
    } else ops.push(op);
  }
  if (!missing.size && !outlines.size) throw Error("place");
  if (raw.ops.some((op: Op) => op?.op === "undo")) throw Error("undo");
  // Avoid deleting layers if a related replacement could not be drawn.
  if (ops.some((o) => o?.op === "remove" || o?.op === "restore")) {
    applyOps(input.scene, ops);
    ops.length = 0;
  }
  const list = (names: Set<string>) =>
    [...names].slice(0, 5).join(", ") +
    (names.size > 5 ? " and " + (names.size - 5) + " more" : "");
  const notice = [
    missing.size
      ? "Could not locate " +
        list(missing) +
        ". Try a two-letter country code or qualify the city."
      : "",
    outlines.size
      ? "No map outline for " + list(outlines) + ". Try a marker instead."
      : "",
    !ops.length
      ? "No edits applied."
      : skipped
        ? "Incomplete routes or replacements were skipped."
        : "",
  ]
    .filter(Boolean)
    .join(" ");
  const suffix = "\n\nMap note · " + notice;
  const answer =
    raw.answer.length + suffix.length > 3500
      ? raw.answer.slice(0, 3499 - suffix.length) + "…"
      : raw.answer;
  applyOps(input.scene, ops);
  return { answer: answer + suffix, ops, simulation: undefined };
}

// Read-only country questions use the same local gazetteer as map edits. Never
// infer the destination by scanning a model answer full of other countries.
export type ExposurePair = [string, string];
export function countryImpact(
  prompt: string,
  active: { id: string; place?: string; title: string }[],
  scene: Earth,
): ExposurePair | null {
  const q = prompt
    .trim()
    .replace(/[’]/g, "'")
    .replace(/\b(?:U\.S\.A?|U\.K)\.?/gi, (m) =>
      m.replaceAll(".", "").toUpperCase(),
    )
    .replace(/[?!.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !active.length ||
    globalDark(scene) ||
    /\b(?:south|north|central|latin) america\b/i.test(q) ||
    /\b(?:if|assuming|instead|remove|delete|hide|ignore|except|don't|undo|not|no map|new branch|close|reopen|double|add|capital|population|weather|flag|history of)\b/i.test(
      q,
    )
  )
    return null;
  const impact =
    /\b(?:consequences for|matter (?:for|to)|impacted by|economic fallout|affect(?:s|ed|ing)?|impacts?|impacted|effect[s]?|expos(?:ed|ure)|hurt|hit|consequences?|implications?|implications for|mean for|spillover|react|respond|vulnerable|fare|ripple|feel it)\b/i.test(
      q,
    );
  const follow =
    /^(?:and |how about |what about |what happens (?:in|to) |what of )/i.test(
      q,
    );
  if (!impact && !follow) return null;
  const tokens = q.split(" "),
    targets = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    for (let n = Math.min(9, tokens.length - i); n > 0; n--) {
      const name = tokens
        .slice(i, i + n)
        .join(" ")
        .replace(/'s$/i, "");
      if (
        n === 1 &&
        name.length <= 2 &&
        name !== name.toUpperCase() &&
        !/^(?:uk|uae)$/i.test(name) &&
        !(/^us$/i.test(name) && tokens[i - 1]?.toLowerCase() === "the")
      )
        continue;
      const ref = /^(?:American|Americans|America)$/i.test(name)
        ? "US"
        : /^(?:Britain|British)$/i.test(name)
          ? "GB"
          : name;
      const p = catalog.get(key(ref));
      if (p?.kind !== "country") continue;
      if (
        n === 1 &&
        [
          "are",
          "can",
          "and",
          "nor",
          "per",
          "all",
          "ago",
          "arm",
          "ton",
          "try",
          "out",
          "our",
          "who",
          "why",
          "how",
          "the",
          "now",
          "for",
          "new",
          "day",
          "its",
          "had",
          "has",
          "was",
          "any",
          "may",
          "own",
          "get",
          "did",
          "use",
          "see",
          "one",
          "two",
          "you",
          "ask",
          "via",
          "is",
          "it",
          "in",
          "be",
          "to",
          "do",
          "my",
          "of",
          "at",
          "by",
          "as",
          "an",
          "so",
          "we",
          "am",
          "me",
          "no",
          "or",
          "on",
        ].includes(name.toLowerCase()) &&
        name !== name.toUpperCase()
      )
        continue;
      targets.add(p.codes[0]);
      i += n - 1;
      break;
    }
  }
  const origins = active
    .map((e) => {
      const layers = scene.layers.filter((l) => l.id.startsWith(e.id + "-"));
      const refs = [
        ...new Set(
          layers
            .filter(
              (l) =>
                l.kind === "path" ||
                l.kind === "flow" ||
                (l.kind === "marker" && l.places.length === 1),
            )
            .map((l) => l.places[0]),
        ),
      ];
      const ref = e.place ?? (refs.length === 1 ? refs[0] : undefined);
      if (!ref) return null;
      const p = resolve(ref);
      if (p.kind === "world" || p.kind === "region") return null;
      const words = key(p.name)
        .split(" ")
        .filter(
          (v) =>
            v.length >= 4 &&
            ![
              "strait",
              "canal",
              "cape",
              "good",
              "hope",
              "united",
              "states",
              "south",
              "north",
              "island",
            ].includes(v),
        );
      return {
        ref,
        p,
        named:
          key(q).includes(key(p.name)) ||
          words.some((w) => key(q).split(" ").includes(w)),
      };
    })
    .filter((v) => v !== null);
  const explicit = origins.filter((o) => o.named);
  const choices = explicit.length ? explicit : origins;
  if (
    !choices.length ||
    (!explicit.length && origins.length !== active.length) ||
    new Set(choices.map((o) => o.p.name)).size !== 1
  )
    return null;
  const { ref, p } = choices[0];
  if (p.kind === "country") targets.delete(p.codes[0]);
  if (targets.size !== 1) return null;
  const target = [...targets][0];
  if (!target || resolve(target) === p) return null;
  return [ref, target];
}
