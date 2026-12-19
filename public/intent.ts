import { markets, type Market } from "./oil.ts";
export const countries = [
  "Egypt",
  "Singapore",
  "South Africa",
  "Netherlands",
] as const;
export type Country = (typeof countries)[number] | Market;
export type Scenario = "suez" | "oil";
export const options = (scenario: Scenario): readonly Country[] =>
  scenario === "oil" ? markets : countries;
export type Intent =
  | { kind: "outlook"; days: number }
  | { kind: "stage"; stage: number }
  | { kind: "reason" | "help" | "compare" | "undo" | "previous" | "next" }
  | { kind: "seek"; day: number }
  | { kind: "run"; days: number; scenario: Scenario }
  | { kind: "clarify"; scenario: Scenario }
  | { kind: "country"; country: Country }
  | { kind: "effects"; lens: "risk" | "mitigation" }
  | { kind: "why" | "reopen" | "unsupported" };
const subject = "(?:the )?suez(?: canal)?";
const closure = `(?:${subject} (?:is |was |were |stays |remains |gets |will be )?(?:closes?|closed|blocked|shuts down|closure|blockage)|(?:close|block|shut down) ${subject})`;
const crude = "(?:crude oil|oil|crude)";
const origin = "(?:nigerian|nigeria['’]s)";
const halt = `(?:nigeria (?:stops?|halts?|pauses?|suspends?|bans?) (?:exporting ${crude}|(?:all |its )?${crude} exports)|(?:${origin} ${crude} exports|${crude} exports from nigeria) (?:stop|halt|pause|are halted|are suspended|shut down)|(?:stop|halt|pause|suspend) ${origin} ${crude} exports)`;
export function parse(
  text: string,
  context: "home" | "duration" | "run" | "run-duration",
  current: Scenario = "suez",
  pending: Scenario = current,
  day = 1,
): Intent {
  const q = numberWords(
    text
      .toLowerCase()
      .trim()
      .replace(/[?!.]+$/, "")
      .replace(/\s+/g, " ")
      .replace(
        /^(?:what (?:happens |would happen )?if |simulate |suppose )/,
        "",
      )
      .trim()
      .replace(/^(?:please |can you |could you )/, ""),
  );
  const oil =
    q.match(new RegExp(`^${halt}(?: (?:for )?(\\d{1,3}) days?)?$`)) ||
    q.match(
      new RegExp(
        `^(?:a )?(\\d{1,3})[ -]day (?:halt in ${origin} ${crude} exports|${origin} ${crude} export (?:halt|shutdown))$`,
      ),
    );
  const suez =
    q.match(new RegExp(`^${closure}(?: (?:for )?(\\d{1,3}) days?)?$`)) ||
    q.match(
      new RegExp(
        `^(?:a |an )?(\\d{1,3})[ -]day ${subject} (?:closure|blockage)$`,
      ),
    );
  const match =
    oil ||
    suez ||
    (context.endsWith("duration") &&
      q.match(/^(?:for )?(\d{1,3})(?: days?)?$/));
  if (match) {
    const scenario = oil ? "oil" : suez ? "suez" : pending;
    if (!match[1]) return { kind: "clarify", scenario };
    const days = Number(match[1]);
    if (days >= 1 && days <= 365) return { kind: "run", days, scenario };
  }
  if (context.startsWith("run")) {
    const exposure = q
      .replace(/\bnest (?=\d+ days?\b)/, "next ")
      .match(
        /^(?:(?:which|what) (?:are |will be )?(?:the )?(?:most )?(?:affected |impacted |exposed )?(?:countries|markets|nations)|who)(?: (?:are|is|will be|would be|could be|might be|gets?|will get) (?:most )?(?:affected|impacted|exposed|hit|at risk))?(?: (?:in|over|during|for|within))? (?:the )?(?:next|coming|following) (\d{1,3}) days?$/,
      );
    if (exposure) return { kind: "outlook", days: Number(exposure[1]) };
    const numbered = q;
    if (
      /^(?:what comes next|next (?:stage|link|step)|show me the next (?:stage|step))$/.test(
        q,
      )
    )
      return { kind: "next" };
    if (
      /^(?:how (?:does|would) (?:restarting|reopening|the intervention|that) (?:change|affect) (?:this|that|the chain|downstream effects)|what if we do nothing)$/.test(
        q,
      )
    )
      return { kind: "compare" };
    const move = numbered.match(
      /^(?:(?:take me|move(?: me| us)?|skip|go|jump|fast forward|roll) )?(forward|ahead|back|backward|advance|rewind)(?: by)? (\d{1,3}) days?$/,
    );
    if (move)
      return {
        kind: "seek",
        day: day + Number(move[2]) * (/back|rewind/.test(move[1]) ? -1 : 1),
      };
    if (
      /^(?:why (?:are they|is it|is this market) (?:exposed|affected)|why (?:them|there|that|this|this link|does that happen|would that happen)|explain (?:this|that|this link|the link|their exposure))$/.test(
        q,
      )
    )
      return { kind: "reason" };
    if (
      /^(?:how (?:can|could) (?:they|we|i) (?:mitigate|prevent|avoid|reduce) (?:this|that|it|the risk)|how to mitigate|mitigate this|what can be done)$/.test(
        q,
      )
    )
      return { kind: "help" };
    if (
      /^(?:compare(?: (?:that|it|this|both|the two|the outcomes|both paths|the branches))?(?: (?:with|to|against) (?:doing nothing|no action|the original|the baseline))?|what(?:'s| is) the difference|how does (?:that|this) change (?:things|the outcome|downstream effects))$/.test(
        q,
      )
    )
      return { kind: "compare" };
    if (
      /^(?:undo(?: (?:that|it|the intervention|the change|the restart|the reopening))?|remove (?:the )?(?:alternative|branch)|go back to the original)$/.test(
        q,
      )
    )
      return { kind: "undo" };
    if (
      /^(?:the previous (?:country|market)|go back to (?:the )?(?:previous country|previous market)|what about the (?:last|previous) one)$/.test(
        q,
      )
    )
      return { kind: "previous" };
    const step = numbered.match(
      /^(?:show |explain |why )?(?:link|stage|step) ([1-5])$/,
    );
    if (step) return { kind: "stage", stage: Number(step[1]) - 1 };
    const topic = q.match(
      /^(?:what about |what (?:would happen|happens) to |explain |why |how (?:are|is|could) )?(refineries|refining|consumers|households|fuel supply|transport|inventory|the cape|sailing time|the supply gap)(?: be)?(?: affected| at risk)?$/,
    )?.[1];
    const stages: Record<string, number> =
      current === "oil"
        ? {
            refineries: 2,
            refining: 2,
            consumers: 4,
            households: 4,
            "fuel supply": 3,
            transport: 3,
            "the supply gap": 1,
          }
        : { inventory: 3, "the cape": 1, "sailing time": 2 };
    if (topic && topic in stages)
      return { kind: "stage", stage: stages[topic] };
    const seek = numbered.match(
      /^(?:go|jump|skip|take me|move) to day (\d{1,3})$/,
    );
    if (seek) return { kind: "seek", day: Number(seek[1]) };
    if (
      /^(?:why|why is that|explain|show sources|what changed|how is this calculated|compare both|show the math)$/.test(
        q,
      ) ||
      (current === "oil"
        ? /^(?:how much (?:oil|crude) is affected|how many barrels(?: are affected)?|what is the export gap)$/
        : /^(?:why the delay|how long is the delay|how much longer)$/
      ).test(q)
    )
      return { kind: "why" };
    if (
      /^(?:what (?:could|might) happen(?: next)?|what are the risks|what are the possible effects|what happens next)$/.test(
        q,
      )
    )
      return { kind: "effects", lens: "risk" };
    if (
      /^(?:how could (?:they|we|it) (?:adapt|respond)|what could help|how can we reduce the impact)$/.test(
        q,
      )
    )
      return { kind: "effects", lens: "mitigation" };
    const restore =
      current === "oil"
        ? /^(?:(?:nigeria |we )?(?:resumes?|restarts?|restore) (?:exporting(?: crude oil| oil)?|(?:oil |crude |crude oil )?exports)|(?:nigerian )?(?:oil |crude |crude oil )?exports (?:resume|restart|are restored)|nigeria starts exporting(?: oil| crude oil)? again|resume)(?: now| today)?$/
        : /^(?:(?:the )?(?:suez canal|suez|canal) (?:reopens?|opens again|is reopened)|(?:we )?reopen(?: (?:the )?(?:suez canal|suez|canal|it))?)(?: now| today)?$/;
    if (restore.test(q)) return { kind: "reopen" };
    const place = q
      .replace(
        /^(?:what about |what happens (?:in|to) |how (?:does|would|will) (?:this|it) (?:affect|impact) |show |impact on |how (?:is|would) )/,
        "",
      )
      .replace(/^the /, "")
      .replace(/ (?:be )?affected$/, "");
    const country = options(current).find((c) => c.toLowerCase() === place);
    if (country) return { kind: "country", country };
  }
  return { kind: "unsupported" };
}
export function numberWords(q: string) {
  const words =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
      " ",
    );
  const tens = [
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];
  const normalized = q.replace(
    /\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?\b/g,
    (_, ten, unit) =>
      String((tens.indexOf(ten) + 2) * 10 + (unit ? words.indexOf(unit) : 0)),
  );
  return normalized.replace(/\b[a-z]+\b/g, (w) =>
    words.includes(w) ? String(words.indexOf(w)) : w,
  );
}
// A time reference alone is not a request to change the cursor.
export function isTimeCommand(text: string) {
  const q = text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:please|could you|can you|would you|let's) )+/, "");
  return (
    /^(?:go|jump|skip|move|take me|advance|rewind|fast[ -]forward|roll|slide|bring me|navigate|set the (?:day|timeline)|forward|back)\b/.test(
      q,
    ) ||
    (/\b(?:resume|reopen|restart)\b/.test(q) &&
      /\b(?:days?|weeks?|tomorrow|yesterday)\b/.test(q))
  );
}
export function proposal(
  prompt: string,
  command: string,
  s: { scenario: Scenario; duration: number; day: number },
): Intent {
  const bad = { kind: "unsupported" } as const;
  if (typeof command !== "string" || !command.trim()) return bad;
  const q = numberWords(prompt.toLowerCase().trim()),
    a = parse(
      command,
      s.duration ? "run" : "home",
      s.scenario,
      s.scenario,
      s.day,
    );
  if (
    /\b(?:never|not|don't|without|instead|except|or|and|tomorrow|yesterday|partial|half|ignore)\b|[%;]/.test(
      q,
    )
  )
    return bad;
  const numbers = q.match(/\d+/g) ?? [];
  if (/[-+]\d|\b(?:resume|reopen|undo|restart)\b/.test(q)) return bad;
  if (
    !["seek", "run"].includes(a.kind) &&
    /\b(?:days?|jump|advance|ahead|rewind|forward)\b/.test(q)
  )
    return bad;
  if (a.kind === "seek") {
    if (
      !isTimeCommand(prompt) ||
      numbers.length !== 1 ||
      !/\b(?:day|days)\b/.test(q) ||
      a.day < 1 ||
      a.day > s.duration
    )
      return bad;
    const n = Number(numbers[0]);
    const expected = /\b(back|rewind|earlier|backward)\b/.test(q)
      ? s.day - n
      : /\b(advance|forward|ahead|later)\b/.test(q)
        ? s.day + n
        : n;
    return expected === a.day ? a : bad;
  }
  if (a.kind === "country")
    return q.includes(a.country.toLowerCase()) ? a : bad;
  if (a.kind === "run")
    return numbers.length === 1 &&
      +numbers[0] === a.days &&
      /\bdays?\b/.test(q) &&
      (a.scenario === "oil"
        ? /nigeria/.test(q) && /oil|crude/.test(q) && /export/.test(q) && !/produc/.test(q)
        : /suez/.test(q))
      ? a
      : bad;
  // A model may suggest an explanation, never infer a fork or erase history.
  if (
    ["reopen", "undo"].includes(a.kind) ||
    /\b(?:days?|jump|advance|ahead|rewind|forward)\b/.test(q)
  )
    return bad;
  return a;
}

import { availability, type CorridorEvent, type Route } from "./suez.ts";
type Context = {
  day: number;
  duration: number;
  scenario: Scenario;
  events?: CorridorEvent[];
  branch?: string;
};
export type CorridorIntent =
  | { kind: "preview"; event: CorridorEvent }
  | { kind: "clarify" | "transit" | "status"; message: string };
const clarify = (message: string): CorridorIntent => ({
  kind: "clarify",
  message,
});
const capeName =
  /\b(?:cape(?: of good hope)?|(?:round|around|southern tip of) (?:south )?africa|african detour|diversion route|fallback route)\b/;
const suezName = /\b(?:suez|canal)\b/;
const openAction =
  /\b(?:reopens?|re-open|reopened|open(?:s|ed)?|unblock(?:s|ed)?|lift(?:s|ed)?|restor(?:e|es|ed)|available again|clear(?:s|ed)?)\b/;
const closeAction =
  /\b(?:block(?:ade|ed|s|ing)?|clos(?:e|es|ed|ure)|unavailable|inaccessible|impassable|shut(?:s|down)?|cut off|blocked off|cannot|can't|unable|lose|lost|obstructed|off limits|disrupt(?:ed|ion)?|unusable)\b/;
const transit =
  /\b(?:underway|en route|in transit|at sea|already (?:sailing|departed|left|on|travelling|traveling))\b/;
const normalize = (text: string) =>
  numberWords(
    text
      .toLowerCase()
      .replace(/[’]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[?!.]+$/, ""),
  );
export function corridorIntent(
  text: string,
  s: Context,
  pending?: CorridorEvent,
): CorridorIntent | null {
  const q = normalize(text),
    cape = capeName.test(q),
    suez = suezName.test(q),
    opening = openAction.test(q),
    closing = closeAction.test(q);
  const events = s.events ?? [],
    last = events.at(-1),
    context = pending ?? last;
  const span = q.match(
    /\b(?:for |lasting )?(?:the next )?(\d+) (days?|weeks?)\b/,
  );
  const revision =
    pending &&
    /^(?:(?:what if )?(?:it|that|the closure) (?:lasts?|continues?|stays closed) |make (?:that|it) |instead )?(?:only )?(?:for )?(?:the next )?\d+ (?:days?|weeks?)(?: instead)?$/.test(
      q,
    );
  if (s.duration && s.scenario === "suez") {
    if (
      /\b(?:panama|hormuz|malacca|bosphorus|gibraltar)\b/.test(q) &&
      (opening || closing)
    )
      return clarify(
        "That corridor is outside this model. I can only change Suez or the Cape for the Singapore–Rotterdam service.",
      );
    if (
      (cape || suez) &&
      /\b(?:unsafe|dangerous|restricted|slower|riskier)\b/.test(q)
    )
      return clarify(
        "Do you mean a full closure to new departures? Partial restrictions and risk levels are not modeled.",
      );
    if (
      (cape || suez || /\b(?:routes?|corridors?)\b/.test(q)) &&
      /^(?:which|what routes?|is |are |does |will |would )/.test(q) &&
      /\b(?:open|closed|blocked|available|passable|reopen)\b/.test(q)
    ) {
      const from = span ? s.day + 1 : s.day,
        to = span
          ? Math.min(
              s.duration,
              s.day + Number(span[1]) * (span[2].startsWith("week") ? 7 : 1),
            )
          : s.day;
      if (from > to)
        return clarify(
          "There are no more days in that window. Choose an earlier day.",
        );
      const list = s.branch === "original" ? [] : events,
        counts = { Suez: 0, Cape: 0 };
      for (let i = from; i <= to; i++)
        for (const route of availability(i, list).blocked) counts[route]++;
      const message = span
        ? `Days ${from}–${to}: Suez is closed for ${counts.Suez} days and the Cape for ${counts.Cape} days on the selected path.`
        : `Day ${s.day}: Suez is ${counts.Suez ? "closed" : "open"} and the Cape is ${counts.Cape ? "closed" : "open"} to new departures.`;
      return { kind: "status", message };
    }
  }
  if ((cape || context || suez) && transit.test(q))
    return {
      kind: "transit",
      message:
        "For ships already at sea, we lack live positions, queues and safe passage information. I can’t estimate revised arrivals. Model new departures only?",
    };
  if (
    pending &&
    /^(?:yes[ ,]+)?(?:only )?(?:new departures|new ships|new sailings)(?: only)?$/.test(
      q,
    )
  )
    return { kind: "preview", event: pending };
  if (!revision && !opening && !closing) return null;
  if (
    !cape &&
    !suez &&
    !revision &&
    !/\b(?:it|both|route|corridor|detour|passage|other one|either)\b/.test(q) &&
    !/^((what if )?(we )?)?(reopen|open)( today| now)?$/.test(q)
  )
    return null;
  if (!s.duration || s.scenario !== "suez")
    return cape
      ? clarify(
          "The Cape can be changed in a Suez run. Start a Suez closure first; I can’t combine it with the oil model.",
        )
      : null;
  if (!cape && !suez && !context && !opening) return null;
  if (!cape && suez && closing && !opening && !events.length) return null;
  if (
    /\b(?:panama|hormuz|malacca|bosphorus|oil exports|globally|worldwide)\b/.test(
      q,
    )
  )
    return clarify(
      "Only Suez and the Cape are modeled for this service. Which one should change?",
    );
  if (
    (cape && suez) ||
    /\bboth\b/.test(q) ||
    (opening && closing && !/lift.*(?:blockade|closure)/.test(q))
  )
    return clarify("Which one should change first: Suez or the Cape?");
  if (
    /\b(?:and then|another|partially|partial|half|tomorrow|yesterday|later|not|never|don\x27t|next week|months?|hours?|until|from day|on day|starting|after|before|unless|except|instead of)\b|%|\d\.\d|[-+]\d/.test(
      q,
    ) ||
    (q.match(/\d+/g) ?? []).length !== (span ? 1 : 0) ||
    (!span && /\b(?:weeks?|days?|years?)\b/.test(q))
  )
    return clarify(
      `I can model a full change from day ${s.day}. Which corridor, and for how many whole days?`,
    );
  const active = availability(s.day, events).blocked;
  if (
    !cape &&
    !suez &&
    !revision &&
    opening &&
    active.length === 2 &&
    !/\bother (?:one|route)\b/.test(q)
  )
    return clarify("Both routes are closed. Reopen Suez or the Cape?");
  const route: Route | undefined = cape
    ? "Cape"
    : suez
      ? "Suez"
      : revision
        ? pending.route
        : /other (?:one|route)/.test(q) && context
          ? context.route === "Cape"
            ? "Suez"
            : "Cape"
          : /\bit\b/.test(q) && context
            ? context.route
            : opening && active.length === 1
              ? active[0]
              : undefined;
  if (!route) return clarify("Which corridor do you mean: Suez or the Cape?");
  const closed = revision ? pending.closed : !opening;
  const days = span
    ? Number(span[1]) * (span[2].startsWith("week") ? 7 : 1)
    : s.duration - s.day + 1;
  if (!Number.isSafeInteger(days) || days < 1 || days > s.duration - s.day + 1)
    return clarify(
      `Choose 1–${s.duration - s.day + 1} days from day ${s.day}.`,
    );
  if (active.includes(route) === closed)
    return clarify(
      `${route} is already ${closed ? "closed" : "open"} on day ${s.day} in the alternative being modeled. No change made.`,
    );
  return {
    kind: "preview",
    event: { route, closed, start: s.day, end: s.day + days - 1 },
  };
}
// Provider suggestions can select reviewed causal explanations, never dates or a commit.
export function modelEvent(
  prompt: string,
  raw: unknown,
  s: Context,
): CorridorIntent | null {
  if (
    !raw ||
    typeof raw !== "object" ||
    Object.keys(raw).sort().join() !== "closed,explanation,route,scope"
  )
    return null;
  const e = raw as Record<string, unknown>,
    q = normalize(prompt);
  if (
    e.scope !== "new" ||
    !["capacity", "recovery"].includes(String(e.explanation)) ||
    typeof e.closed !== "boolean" ||
    e.explanation !== (e.closed ? "capacity" : "recovery")
  )
    return null;
  const local = corridorIntent(prompt, s);
  if (local)
    return local.kind === "preview" &&
      local.event.route === e.route &&
      local.event.closed === e.closed
      ? local
      : null;
  if (
    !s.duration ||
    s.scenario !== "suez" ||
    !["Suez", "Cape"].includes(String(e.route)) ||
    !(
      /\b(?:cape|suez)\b/.test(q) && q.includes(String(e.route).toLowerCase())
    ) ||
    /\d|\b(?:never|not|and|or|weeks?|days?|tomorrow|partial|ignore)\b/.test(
      q,
    ) ||
    transit.test(q)
  )
    return null;
  if (
    !/\b(?:barricade|obstruction|seals?|severed|reinstated|accessible again)\b/.test(
      q,
    ) ||
    e.closed === /reinstated|accessible again/.test(q)
  )
    return null;
  return corridorIntent(`${e.closed ? "block" : "reopen"} ${e.route}`, s);
}
