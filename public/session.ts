import { oilSnapshot, barrels, daily, type Market } from "./oil.ts";
import {
  snapshot,
  extra,
  schedule,
  availability,
  validEvent,
  type CorridorEvent,
} from "./suez.ts";
import { paths, places } from "./atlas.ts";
import { ports, tradePaths } from "./oil.ts";
import { options, type Scenario, type Country } from "./intent.ts";
export function start(duration: number, scenario: Scenario = "suez") {
  return {
    duration,
    events: [] as CorridorEvent[],
    scenario,
    day: 1,
    stage: 0,
    market: "Spain" as Market,
    reopen: null as number | null,
    branch: "original" as "original" | "alternative",
    country: options(scenario)[0],
    playing: false,
    version: 0,
    message: "",
  };
}
export type Session = ReturnType<typeof start>;
type Action =
  | { type: "apply"; preview: Preview }
  | { type: "stage"; stage: number }
  | { type: "undo" }
  | { type: "play" | "focus" | "jump" | "unsupported" }
  | {
      type: "run" | "reset" | "reopen";
      confirmed?: boolean;
      duration?: number;
      scenario?: Scenario;
    }
  | { type: "country"; country: Country }
  | { type: "branch"; branch: Session["branch"] }
  | { type: "effect"; version: number; message: string }
  | { type: "seek" | "tick"; day: number };
export function reduce(s: Session, a: Action): Session {
  const next = { ...s, version: s.version + 1, message: "", playing: false };
  switch (a.type) {
    case "run":
    case "reset":
      return s.duration && !a.confirmed
        ? s
        : {
            ...start(a.type === "run" ? a.duration! : 0, a.scenario),
            version: next.version,
          };
    case "apply": {
      const { event, version } = a.preview;
      if (
        s.scenario !== "suez" ||
        s.version !== version ||
        event.start !== s.day ||
        s.events.length >= 12 ||
        !validEvent(event, s.duration) ||
        availability(s.day, s.events).blocked.includes(event.route) ===
          event.closed
      )
        return s;
      const events = [...s.events, { ...event }];
      return {
        ...next,
        branch: "alternative",
        events,
        reopen: Math.min(...events.map((e) => e.start)),
      };
    }
    case "reopen":
      if (s.scenario === "suez" && s.events.length) return s;
      return s.reopen && !a.confirmed
        ? s
        : { ...next, reopen: s.day, branch: "alternative" };
    case "undo":
      if (s.events.length) {
        const events = s.events.slice(0, -1);
        return {
          ...next,
          events,
          reopen: events.length
            ? Math.min(...events.map((e) => e.start))
            : null,
          branch: events.length ? "alternative" : "original",
        };
      }
      return s.reopen ? { ...next, reopen: null, branch: "original" } : s;
    case "stage": {
      const link = chain(s)[a.stage];
      if (!link) return s;
      return { ...next, stage: a.stage, country: link.country };
    }
    case "country":
      return options(s.scenario).includes(a.country)
        ? {
            ...next,
            country: a.country,
            stage:
              s.scenario === "oil"
                ? a.country === "Nigeria"
                  ? 0
                  : 1
                : a.country === "Egypt"
                  ? 0
                  : a.country === "South Africa"
                    ? 1
                    : 2,
            market:
              s.scenario === "oil" && a.country !== "Nigeria"
                ? (a.country as Market)
                : s.market,
          }
        : s;
    case "branch":
      return a.branch === "alternative" && !s.reopen
        ? s
        : { ...next, branch: a.branch };
    case "focus":
      return { ...s, playing: false };
    case "play":
      return {
        ...next,
        day: s.day === s.duration ? 1 : s.day,
        playing: !s.playing,
      };
    case "jump":
      return s.duration < 30 ? s : { ...next, day: 30 };
    case "tick":
    case "seek": {
      const day = Math.max(1, Math.min(s.duration, a.day));
      return { ...next, day, playing: a.type === "tick" && day < s.duration };
    }
    case "effect":
      return a.version === s.version ? { ...s, message: a.message } : s;
    default:
      return s;
  }
}
export const result = (s: Session) =>
  s.events.length
    ? schedule(
        s.day,
        s.branch === "original" ? [] : s.events,
        s.branch === "original" ? null : s.reopen,
      )
    : snapshot(s.day, s.branch === "original" ? null : s.reopen, s.reopen);
export function sceneFor(s: Session) {
  if (s.scenario === "oil")
    return {
      locations: ports,
      stages: chain(s),
      stage: s.stage,
      lines: tradePaths,
      selected: s.country,
      active: s.country,
      ships: [],
      oil: true,
      flowing:
        s.branch === "alternative" && s.reopen !== null && s.day >= s.reopen,
    };
  const view = result(s);
  return {
    locations: places,
    stages: chain(s),
    stage: s.stage,
    lines: paths,
    selected: s.country,
    active: view.route ?? "none",
    blocked: view.blocked,
    compound:
      s.events.length > 0 && s.branch === "alternative" && s.day >= s.reopen!,
    ships: view.voyages,
  };
}
export type Turn = {
  prompt: string;
  answer: string;
  country: Country;
  day: number;
  branch: Session["branch"];
  stage: number;
};
export function remember(
  h: Turn[],
  prompt: string,
  answer: string,
  s: Session,
): Turn[] {
  const { day, country, branch, stage } = s;
  return [
    ...h.slice(-5),
    {
      prompt: prompt.slice(0, 200),
      answer: answer.slice(0, 400),
      day,
      country,
      branch,
      stage,
    },
  ];
}
export type Link = {
  title: string;
  country: Country;
  label: "Scenario" | "Estimate" | "Possible";
  reason: string;
  help: string;
};
export function chain(s: Session): Link[] {
  const fork = s.branch === "alternative" ? s.reopen : null,
    open = fork !== null && s.day >= fork;
  if (s.scenario === "oil") {
    const market = s.market,
      rate = barrels(daily[market]),
      r = oilSnapshot(s.day, fork, market);
    return [
      {
        title: open ? "Restart" : "Export halt",
        country: "Nigeria",
        label: "Scenario",
        reason: open
          ? `Exports resume on day ${fork}. Earlier missed cargo is not replaced.`
          : "All Nigerian crude and condensate exports stop. Production is not assumed to stop.",
        help: "Restart exports to prevent new gaps. Temporary storage could give producers more time.",
      },
      {
        title: "Supply gap",
        country: market,
        label: "Estimate",
        reason: `${market} received about ${rate} barrels per day from Nigeria in 2024 (EIA). ${r.halted} halted days × ${rate} ≈ ${barrels(r.gap)} barrels not shipped. ${open ? "The gap is no longer growing." : "Other suppliers could fill it."}`,
        help: "Look for replacement cargo with a compatible grade. Historical imports measure exposure, not dependence.",
      },
      {
        title: "Refining",
        country: market,
        label: "Possible",
        reason: !r.gap
          ? "No missed cargo in this branch, so the model gives no reason for a refinery constraint."
          : `If ${market} cannot replace the missing grade, refineries might process less crude. ${open ? "New cargo may ease that pressure after transit." : "Stock levels are unknown."}`,
        help: "Use stored crude or blend compatible grades while arranging replacement deliveries.",
      },
      {
        title: "Fuel supply",
        country: market,
        label: "Possible",
        reason: !r.gap
          ? "Without a gap, this scenario does not imply a fuel shortage."
          : `Only if refinery output falls and stocks run low could transport operators face tighter fuel supplies. ${open ? "Restarting reduces further exposure, not existing delivery delays." : "Imports of refined fuel could break this link."}`,
        help: "Prioritize essential deliveries and source refined fuel from alternative terminals.",
      },
      {
        title: "Consumers",
        country: market,
        label: "Possible",
        reason: !r.gap
          ? "No disruption reaches consumers through this modeled chain."
          : `If transport costs rise and retailers pass them on, households could pay more. ${open ? "New shipments may reduce that risk." : "No price or timing is predicted."}`,
        help: "Retailers could absorb temporary costs or consolidate deliveries. Pass-through is not inevitable.",
      },
    ];
  }
  const view = result(s);

  if (s.events.length && s.branch === "alternative" && s.day >= s.reopen!) {
    const both = view.route === null,
      cape = view.blocked.includes("Cape"),
      canal = view.blocked.includes("Suez");
    return [
      {
        title: canal ? "Suez closed" : "Suez open",
        country: "Egypt",
        label: "Scenario",
        reason: both
          ? "Suez and the Cape are closed to new departures. Neither modeled route is available for this service."
          : `Suez is ${canal ? "closed" : "open"}. ${cape ? "The Cape remains closed." : "The Cape is available."} New departures use ${view.route}.`,
        help: "Opening Suez restores the shorter route. Earlier departures keep their original plans.",
      },
      {
        title: cape ? "Cape closed" : "Cape open",
        country: "South Africa",
        label: "Scenario",
        reason: `${cape ? "The Cape detour is unavailable to new departures." : "Ships can sail around the Cape."} ${view.atSea} earlier or current Cape sailings are still at sea under their original plans.`,
        help: "Open the Cape to provide a fallback when Suez is unavailable.",
      },
      {
        title: both ? "No route" : "Sailing time",
        country: "Singapore",
        label: "Estimate",
        reason: both
          ? `No sailing time can be calculated. ${view.held} scheduled departures have no modeled path so far. This does not imply a global shipping halt.`
          : `Today’s departure takes ${view.days!.toFixed(1)} days via ${view.route}. ${view.held} missed departures are not automatically rescheduled.`,
        help: "Restore a corridor to allow new departures. The model does not assume a backlog clearance rate.",
      },
      {
        title: "Inventory",
        country: "Netherlands",
        label: "Possible",
        reason: both
          ? "Missed sailings could put pressure on Rotterdam inventories. Existing cargo and substitute suppliers may soften the impact."
          : view.held
            ? "New departures can sail, but missed shipments could still leave inventory gaps."
            : "Sailing schedules alone cannot establish a shortage.",
        help: "Check stock levels and source alternatives. No price or shortage date is predicted.",
      },
    ];
  }
  return [
    {
      title: open ? "Reopened" : "Closure",
      country: "Egypt",
      label: "Scenario",
      reason: open
        ? `Suez reopens before the day ${fork} sailing. Ships already diverted stay on their route.`
        : "The canal is unavailable. The modeled daily departure sails rather than waiting.",
      help: "Reopen the canal to shorten new voyages. Waiting is not modeled.",
    },
    {
      title: open ? "Prior detours" : "Cape detour",
      country: "South Africa",
      label: "Estimate",
      reason: `${view.diverted} modeled departures have taken the Cape route; ${view.atSea} of them are still at sea. ${open ? "New departures bypass the Cape." : "Routing around Africa adds 3,467 nautical miles."}`,
      help: "Give customers updated arrival windows; the model does not assume a stop in South Africa.",
    },
    {
      title: "Sailing time",
      country: s.country === "Singapore" ? "Singapore" : "Netherlands",
      label: "Estimate",
      reason: `Today’s voyage from Singapore to Rotterdam takes ${view.days.toFixed(1)} days via ${view.route} at 15 knots. ${open ? "Using Suez saves" : "The Cape adds"} ${extra.toFixed(1)} days relative to the other route.`,
      help: "Reschedule arrivals or bring future departures forward. Port waiting time is excluded.",
    },
    {
      title: "Inventory",
      country: "Netherlands",
      label: "Possible",
      reason:
        open && !view.atSea
          ? "No diverted ships remain at sea. Stock recovery cannot be inferred from sailing times alone."
          : `A later arrival could leave importers short if inventory runs out first. ${open ? "New sailings are faster, but earlier detours continue." : "Demand and stock levels are unknown."}`,
      help: "Use buffer stock, prioritize urgent shipments or source locally until deliveries arrive.",
    },
  ];
}
export function compare(s: Session) {
  if (!s.reopen)
    return `No alternative yet. Try “${s.scenario === "oil" ? "Resume exports" : "Reopen"} today” on your chosen day.`;
  if (s.day < s.reopen) return `Both paths are the same until day ${s.reopen}.`;
  if (s.scenario === "oil") {
    const market = s.country as Market,
      base = oilSnapshot(s.day, null, market),
      alt = oilSnapshot(s.day, s.reopen, market);
    return `Day ${s.day} · ${market === "Nigeria" ? "Worldwide" : market}: about ${barrels(base.gap)} barrels unshipped without action vs ${barrels(alt.gap)} with restart. Restarting avoids ${barrels(alt.restored)} barrels of exposure.`;
  }
  if (s.events.length) {
    const v = result({ ...s, branch: "alternative" });
    return `Day ${s.day} · Original: Cape, ${snapshot(s.day, null).days!.toFixed(1)} days. Alternative: ${v.route ? `${v.route}, ${v.days!.toFixed(1)} days` : "no route for new departures"}. ${v.held} ${v.held === 1 ? "departure" : "departures"} held so far; ${v.atSea} Cape sailings still at sea.${v.route === "Suez" ? ` New sailings save ${extra.toFixed(1)} days.` : ""}`;
  }
  const alt = snapshot(s.day, s.reopen);
  return `Day ${s.day}: ${snapshot(s.day, null).days.toFixed(1)} days via the Cape vs ${alt.days.toFixed(1)} via Suez for a new departure. Reopening saves ${extra.toFixed(1)} sailing days and avoids ${alt.avoided} diversions so far. ${alt.atSea} earlier diversions remain at sea.`;
}

// The cursor represents a completed simulation day. Look ahead without seeking.
export function outlook(s: Session, days: number) {
  if (days < 1)
    return "How many days ahead should I check? Use at least one day.";
  if (s.day >= s.duration)
    return `Day ${s.day} is the last day of this run. Rewind to look ahead.`;
  const end = Math.min(s.duration, s.day + days),
    fork = s.branch === "alternative" ? s.reopen : null;
  const range = `Days ${s.day + 1}–${end}${end < s.day + days ? " (end of simulation)" : ""}`;
  if (s.scenario === "oil") {
    const missed =
      oilSnapshot(end, fork, "Nigeria").halted -
      oilSnapshot(s.day, fork, "Nigeria").halted;
    if (!missed)
      return `${range}: Exports have resumed. No additional barrels are missed for Spain, France or India. Earlier gaps may still affect deliveries.`;
    const markets = (Object.keys(daily) as Market[])
      .filter((m) => m !== "Nigeria")
      .map((m) => `${m} ${barrels(daily[m] * missed)}`)
      .join(" · ");
    return `${range}: Estimated barrels not shipped from Nigeria to the three tracked buyers: ${markets}. Based on 2024 EIA averages, not confirmed shortages.`;
  }
  const before = result(s),
    after = result({ ...s, day: end }),
    diverted = after.diverted - before.diverted,
    held = after.held - before.held;
  if (held)
    return `${range}: ${held} departures held in Singapore, ${diverted} via South Africa and ${end - s.day - held - diverted} via Egypt. Rotterdam deliveries could be affected; no arrival estimate for held departures.`;
  return `${range}: ${diverted} diversions from Singapore via South Africa instead of Egypt’s Suez Canal. ${diverted ? `Those arrivals in the Netherlands would take about ${extra.toFixed(1)} extra sailing days each.` : "New voyages to the Netherlands use Suez. Earlier diversions keep their routes."}`;
}
export type Preview = {
  version: number;
  event: CorridorEvent;
  text: string;
  impact: string;
  assumption: string;
};
export function preview(s: Session, event: CorridorEvent): Preview {
  const events = [...s.events, event],
    start = event.start,
    end = event.end;
  const after = schedule(start, events),
    total = schedule(end, events),
    before = schedule(start - 1, events),
    held = total.held - before.held;
  const period = `Day ${start}–${end} · ${event.closed ? "Close" : "Open"} ${event.route} for new departures${end === s.duration ? " through the end of the run" : ""}.`;
  const effect = after.route
    ? `On day ${start}, the modeled route is ${after.route} (${after.days!.toFixed(1)} sailing days). ${after.blocked.length ? after.blocked.join(" and ") + " stays closed." : "Both routes are available."}`
    : "Neither modeled route would be available for new Singapore–Rotterdam departures. No sailing time can be estimated.";
  return {
    version: s.version,
    event,
    text: `${period} ${effect} ${held} of ${end - start + 1} daily departures would be held in this window.`,
    assumption: `Ships already underway keep their original plans. No automatic catch-up.${s.events.length ? " This edits the alternative only." : ""}`,
    impact: held
      ? "Stock could run low if replacement cargo is unavailable. This is not a global shipping halt."
      : event.closed
        ? "A lost fallback leaves fewer options if the remaining route also closes."
        : "Restoring a route may ease delivery pressure, but recovery times are unknown.",
  };
}
