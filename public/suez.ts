export const miles = { Cape: 11755, Suez: 8288 };
export const speed = 15;
export const extra = (miles.Cape - miles.Suez) / (speed * 24);
export type Route = keyof typeof miles;
export type CorridorEvent = {
  route: Route;
  closed: boolean;
  start: number;
  end: number;
};
export function validEvent(e: CorridorEvent, duration: number) {
  return (
    !!e &&
    Object.keys(e).sort().join() === "closed,end,route,start" &&
    ["Suez", "Cape"].includes(e.route) &&
    typeof e.closed === "boolean" &&
    Number.isInteger(e.start) &&
    Number.isInteger(e.end) &&
    e.start > 0 &&
    e.start <= e.end &&
    e.end <= duration
  );
}
// A later start takes precedence on its own corridor; ties go to the last edit.
export function availability(day: number, events: readonly CorridorEvent[]) {
  const closed = { Suez: true, Cape: false },
    since = { Suez: 0, Cape: 0 };
  for (const e of events)
    if (e.start <= day && day <= e.end && since[e.route] <= e.start) {
      closed[e.route] = e.closed;
      since[e.route] = e.start;
    }
  const route: Route | null = !closed.Suez
    ? "Suez"
    : !closed.Cape
      ? "Cape"
      : null;
  return {
    route,
    blocked: (["Suez", "Cape"] as Route[]).filter((r) => closed[r]),
  };
}
export function schedule(
  day: number,
  events: readonly CorridorEvent[],
  track: number | null = null,
) {
  let diverted = 0,
    atSea = 0,
    held = 0,
    avoided = 0;
  const voyages = [];
  for (let i = 1; i <= day; i++) {
    const { route } = availability(i, events);
    if (!route) {
      held++;
      continue;
    }
    const elapsed = i === day ? 0 : day - i,
      days = miles[route] / (speed * 24);
    if (route === "Cape") {
      diverted++;
      if (elapsed < days) atSea++;
    } else avoided++;
    if (i === 1 || i === track)
      voyages.push({
        departure: i,
        route,
        progress: Math.min(1, elapsed / days),
      });
  }
  const { route, blocked } = availability(day, events);
  return {
    route,
    blocked,
    days: route ? miles[route] / (speed * 24) : null,
    diverted,
    atSea,
    avoided,
    held,
    voyages,
    evidence: ["sca", "speed"],
  };
}
export function snapshot(day: number, reopen: number | null, track = reopen) {
  return schedule(
    day,
    reopen === null
      ? []
      : [{ route: "Suez", start: reopen, end: 365, closed: false }],
    track,
  );
}
export type Snapshot = ReturnType<typeof snapshot>;
