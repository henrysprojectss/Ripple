import { geography } from "./geography.ts";
import type { Scene } from "./globe.ts";
import { numberWords } from "./intent.ts";

export type Projection = {
  partial?: true;
  event: string;
  origin: string;
  duration: number | null;
  affected: string[];
  links: { from: string; to: string; reason: string }[];
  assumptions: string[];
  uncertainty: string;
  stages: { title: string; impact: string; place: string }[];
  interventions: { action: string; effect: string }[];
};
export function span(prompt: string) {
  const text = numberWords(
    prompt.toLowerCase().replace(/\b(?:a|an) (?=week|month|day)/g, "one "),
  );
  const matches = [...text.matchAll(/\b(\d+)[ -](day|week|month)s?\b/g)];
  if (
    matches.length !== 1 ||
    /\d+\s*(?:to|–|-)\s*\d+/.test(text) ||
    /(?:[.\-]|\b(?:next|after|within|over|in|or) |\d )\d+[ -](?:days?|weeks?|months?)\b/.test(
      text,
    )
  )
    return null;
  const [, amount, unit] = matches[0];
  const days =
    Number(amount) * (unit === "week" ? 7 : unit === "month" ? 30 : 1);
  return days >= 1 && days <= 365
    ? { days, unit, amount: Number(amount) }
    : null;
}
export function horizon(prompt: string) {
  return span(prompt)?.days ?? null;
}
export const known = (p: unknown): p is string =>
  typeof p === "string" && Object.hasOwn(geography, p);
export function locate(q: string, choices = Object.keys(geography)) {
  const t =
    " " +
    q
      .replace(/\b(?:US|USA|U\.S\.A?)\b/g, "United States")
      .toLowerCase()
      .replace(/[?.!,]/g, " ") +
    " ";
  return choices
    .filter(known)
    .sort((a, b) => geography[b].name.length - geography[a].name.length)
    .find((c) =>
      [geography[c].name, geography[c].city].some((n) =>
        t.includes(" " + n.toLowerCase() + " "),
      ),
    );
}
const fields = (x: any, keys: string) =>
  !!x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.keys(x).sort().join() === keys;
export const placeholder = (v: unknown) =>
  typeof v === "string" &&
  /^(?:cause|effect|impact|stage|example|placeholder|possible (?:effect|exposure)|short (?:action|headline)|condition|key open question|tbd|n\/a|\.\.\.)[.!?]*$/i.test(
    v.trim(),
  );
export const substantive = (v: unknown) =>
  typeof v === "string" && !placeholder(v) && v.trim().split(/\s+/).length >= 3;
const prose = (v: any, n = 180) =>
  typeof v === "string" &&
  !!v.trim() &&
  !placeholder(v) &&
  v.length <= n &&
  !/[\p{N}%$<>\p{Cc}]|https?:|www\.|\b(?:guaranteed?|certainly|definitely|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/iu.test(
    v,
  );
const list = (x: any, min: number, max: number) =>
  Array.isArray(x) && x.length >= min && x.length <= max;
// Require a named condition, a possible change and a mechanism. These checks
// screen explanations for structure and stock direction, not economic truth.
export function explainsAction(item: { action: string; effect: string }) {
  const { action, effect } = item;
  if (!prose(action, 48) || !prose(effect, 240)) return false;
  const parts = effect
    .trim()
    .toLowerCase()
    .match(/^if (.+?), (.+?) because (.+)$/);
  if (!parts) return false;
  const [, condition, outcome, why] = parts;
  const name = action.trim().toLowerCase();
  if (
    !(condition === name || condition.endsWith(" " + name)) ||
    !/\b(could|may|might|would)\b/.test(outcome) ||
    !substantive(outcome) ||
    !substantive(why)
  )
    return false;
  if (
    !/\b(reserves?|stocks?|stockpiles?|inventories|inventory|stored)\b/.test(
      name,
    )
  )
    return true;
  const build =
    /\b(build|rebuild|accumulate|replenish|expand|increase|stockpile|buy|purchase)\b/;
  const release = /\b(release|draw down|draw on|distribute|sell|use)\b/;
  const acquiring =
    /\b(buy|buys|buying|purchases?|purchasing|procure\w*|bidding|set aside|divert\w*|stockpil\w*|withhold\w*|stor(?:e|ing)|withdraw\w* from (?:the )?market)\b/;
  const supplying =
    /\b(releas\w*|drawdowns?|draw\w* (?:on|down)|distribut\w*|stored|stocked|sell|selling|sales|additional supply|extra supply)\b/;
  if (build.test(name)) return acquiring.test(why) && !supplying.test(why);
  if (release.test(name)) return supplying.test(why) && !acquiring.test(why);
  return true;
}

export function validProjection(x: any): x is Projection {
  const partial = x?.partial === true;
  if (
    !fields(
      x,
      partial
        ? "affected,assumptions,duration,event,interventions,links,origin,partial,stages,uncertainty"
        : "affected,assumptions,duration,event,interventions,links,origin,stages,uncertainty",
    ) ||
    !known(x.origin) ||
    !prose(x.event, 65) ||
    (!(partial && x.uncertainty === "") && !prose(x.uncertainty)) ||
    !(
      x.duration === null ||
      (Number.isInteger(x.duration) && x.duration >= 1 && x.duration <= 365)
    ) ||
    !list(x.affected, 0, 5) ||
    !x.affected.every(known) ||
    new Set([x.origin, ...x.affected]).size !== x.affected.length + 1 ||
    !list(x.links, x.affected.length, 7) ||
    !list(x.stages, 2, 4) ||
    !list(x.assumptions, partial ? 0 : 1, 3) ||
    !list(x.interventions, partial ? 0 : 1, 3)
  )
    return false;
  const nodes = new Set([x.origin, ...x.affected]);
  if (
    !x.links.every(
      (l: any) =>
        fields(l, "from,reason,to") &&
        nodes.has(l.from) &&
        nodes.has(l.to) &&
        l.from !== l.to &&
        prose(l.reason, 360),
    )
  )
    return false;
  const reached = new Set([x.origin]);
  for (const _ of nodes)
    for (const l of x.links) if (reached.has(l.from)) reached.add(l.to);
  return (
    reached.size === nodes.size &&
    x.stages.every(
      (s: any) =>
        fields(s, "impact,place,title") &&
        nodes.has(s.place) &&
        prose(s.title, 26) &&
        substantive(s.impact) &&
        prose(s.impact),
    ) &&
    x.assumptions.every((a: any) => prose(a)) &&
    x.interventions.every(
      (i: any) => fields(i, "action,effect") && explainsAction(i),
    )
  );
}
export function projectionScene(
  p: Projection,
  selected: string,
  stage: number,
): Scene {
  const keys = [p.origin, ...p.affected];
  return {
    exploratory: true,
    stages: p.stages.map((s) => ({ country: s.place, title: s.title })),
    stage,
    selected,
    active: selected,
    locations: Object.fromEntries(keys.map((k) => [k, geography[k]])),
    lines: Object.fromEntries(
      p.links.map(({ from, to }, i) => {
        const [a, b] = geography[from].p,
          [c, d] = geography[to].p;
        return [
          String(i),
          [
            [a, b],
            [a + (((c - a + 540) % 360) - 180), d],
          ],
        ];
      }),
    ),
    ships: [],
  };
}
export function production(prompt: string): Projection | null {
  if (
    !/\bnigeria(?:n)?\b/i.test(prompt) ||
    !/\b(?:oil|crude)\b/i.test(prompt) ||
    !/\b(?:stops?|halts?|ceases?|suspends?|pauses?) (?:all |its )?(?:producing|(?:crude )?oil production)|\bproduction (?:stops?|halts?|ceases?)\b/i.test(
      prompt,
    ) ||
    /\b(?:not|never|partially|half|and|or|except|unless|no|doesn't)\b|%/i.test(
      prompt,
    )
  )
    return null;
  const affected = ["ES", "FR", "IN"];
  return {
    event: "Nigeria pauses oil production",
    origin: "NG",
    duration: horizon(prompt),
    affected,
    links: affected.map((to) => ({
      from: "NG",
      to,
      reason:
        geography[to].name +
        " could seek substitutes if Nigerian crude shipments fall short.",
    })),
    assumptions: [
      "Production stops completely. Existing crude stocks may still be shipped.",
    ],
    uncertainty:
      "Can reserves sustain exports, or do exports stop immediately?",
    stages: [
      {
        title: "Production stops",
        place: "NG",
        impact:
          "Wells stop supplying fresh crude. Refineries and exporters may compete for stored barrels.",
      },
      {
        title: "Storage buffer",
        place: "NG",
        impact:
          "Stored crude could keep cargoes moving. The buffer depends on accessible stocks and domestic demand.",
      },
      {
        title: "Buyer exposure",
        place: "ES",
        impact:
          "If shipments fall, buyers could draw down stocks or look for compatible crude elsewhere.",
      },
    ],
    interventions: [
      {
        action: "Reserves sustain exports",
        effect:
          "If reserves sustain exports, domestic refiners could face tighter supply because exporters draw on the same stored crude.",
      },
      {
        action: "Exports stop immediately",
        effect:
          "If exports stop immediately, buyers may seek replacement cargoes because scheduled shipments no longer leave Nigeria.",
      },
    ],
  };
}

// Equal portions of the playback track illustrate sequence only. For short
// horizons, use one slider stop per stage so no effect is skipped.
export function storyPosition(model: Projection, position: number) {
  const count = model.stages.length;
  const length = Math.max(model.duration ?? 1, count);
  const tick = Math.max(1, Math.min(position, length));
  return {
    tick,
    length,
    stage: Math.floor(((tick - 1) * count) / length),
    day: 1 + Math.floor(((tick - 1) * (model.duration ?? 1)) / length),
  };
}
export function storyStop(model: Projection, stage: number) {
  return (
    1 +
    Math.ceil(
      (stage * Math.max(model.duration ?? 1, model.stages.length)) /
        model.stages.length,
    )
  );
}
export function continueStory(
  model: Projection,
  previous: {
    model: Projection;
    focus: string;
    choice: number;
    stage: number;
    day: number;
  } | null,
) {
  const prior = previous?.model.origin === model.origin ? previous : null;
  const focus =
    prior && [model.origin, ...model.affected].includes(prior.focus)
      ? prior.focus
      : model.origin;
  const selected = prior?.model.interventions[prior.choice];
  let choice = selected
    ? model.interventions.findIndex(
        (i) => i.action.toLowerCase() === selected.action.toLowerCase(),
      )
    : -1;
  if (selected && choice === -1) {
    model = {
      ...model,
      interventions: [selected, ...model.interventions.slice(0, 2)],
    };
    choice = 0;
  }
  const day = Math.min(prior?.day ?? 1, model.duration ?? 1);
  const stage =
    (model.duration ?? 0) >= model.stages.length
      ? storyPosition(model, day).stage
      : Math.min(prior?.stage ?? 0, model.stages.length - 1);
  const note =
    focus === model.origin
      ? ""
      : (model.links.find((l) => l.to === focus)?.reason ??
        model.stages.find((s) => s.place === focus)?.impact ??
        "");
  return { model, choice, focus, day, stage, note };
}

// Only the user's words may extend the map beyond the current focus.
export function questionPlace(prompt: string, focus: string) {
  return locate(prompt) ?? focus;
}
export function contextualAnswer(
  model: Projection,
  place: string,
  answer: unknown,
): Projection | null {
  if (
    !known(place) ||
    !substantive(answer) ||
    typeof answer !== "string" ||
    !prose(answer, 360)
  )
    return null;
  if (place === model.origin) return model;
  const exists = model.affected.includes(place);
  const updated = {
    ...model,
    affected: exists ? model.affected : [...model.affected, place],
    links: exists
      ? model.links.map((l) =>
          l.to === place && l.from === model.origin
            ? { ...l, reason: answer }
            : l,
        )
      : [...model.links, { from: model.origin, to: place, reason: answer }],
  };
  return validProjection(updated) ? updated : null;
}
