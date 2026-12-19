import { contextualAnswer, questionPlace } from "./projection.ts";
import { storyPosition, storyStop, continueStory } from "./projection.ts";
import { geography } from "./geography.ts";
import {
  projectionScene,
  production,
  locate,
  horizon,
  span,
  validProjection,
  type Projection,
} from "./projection.ts";
import type { Scene } from "./globe.ts";
import {
  chain,
  preview,
  type Preview,
  outlook,
  compare,
  remember,
  type Turn,
  start,
  reduce,
  result,
  sceneFor,
} from "./session.ts";
import {
  proposal,
  corridorIntent,
  modelEvent,
  type CorridorIntent,
  isTimeCommand,
  parse,
  options,
  type Scenario,
  type Country,
} from "./intent.ts";
import {
  snapshot,
  miles,
  extra,
  availability,
  type CorridorEvent,
} from "./suez.ts";
import { focusCamera, type Camera } from "./atlas.ts";
import { globe } from "./globe.ts";
import { oilSnapshot, barrels, oilSource, type Market } from "./oil.ts";
import { evidence } from "./evidence.ts";
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const input = $<HTMLInputElement>("form input"),
  example = window.innerWidth < 450 ? "Close Suez for 180 days" : input.value,
  slider = $<HTMLInputElement>("#slider"),
  canvas = $<HTMLCanvasElement>("canvas"),
  dialog = $<HTMLDialogElement>("dialog");
input.value = example;
const motion = matchMedia("(prefers-reduced-motion: reduce)"),
  small = matchMedia("(max-width:800px)");
let state = start(0),
  asking: Scenario | null = null,
  fast = false,
  fit = false,
  clock = 0,
  scene: Scene | null = null;
let camera: Camera | undefined,
  from: Camera | undefined,
  changed = 0,
  last = 0,
  dirty = true;
let hits: ReturnType<ReturnType<typeof globe>> = [];
const draw = globe(canvas, await fetch("/land.json").then((r) => r.json()));
let orientation: Pick<Camera, "lon" | "lat"> | undefined;
let drag: { id: number; x: number; y: number; start: Camera } | undefined;
let rotated = false;
function releaseDrag() {
  if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
  drag = undefined;
  canvas.style.cursor = "";
}
function transition() {
  releaseDrag();
  orientation = undefined;
  from = camera;
  changed = performance.now();
  dirty = true;
}
function frame(now: number) {
  requestAnimationFrame(frame);
  if (
    document.hidden ||
    (!dirty &&
      (motion.matches || now - last < (now - changed < 1500 ? 15 : 32)))
  )
    return;
  dirty = false;
  last = now;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    phone = small.matches,
    run = !!scene;
  const time = motion.matches ? 0 : now;
  if (!w || !h) return;
  const available = run
    ? h
    : Math.max(
        210,
        $("#panel").getBoundingClientRect().top -
          canvas.getBoundingClientRect().top,
      );
  const target: Camera =
    scene && !fit
      ? focusCamera(scene.locations[scene.selected].p, w, h, phone)
      : run
        ? {
            lon: view
              ? geography[view.model.origin].p[0]
              : state.scenario === "oil"
                ? 24
                : 40,
            lat: view
              ? geography[view.model.origin].p[1]
              : state.scenario === "oil"
                ? 11
                : 8,
            x: w * (phone ? 0.5 : 0.734),
            y: h * (phone ? 0.466 : 0.49),
            r:
              Math.min(w * (phone ? 0.44 : 0.25), h * 0.411) * (fit ? 0.89 : 1),
          }
        : {
            lon: motion.matches ? 22 : 7 + Math.sin(time / 26000) * 16,
            lat: 16,
            x: w * 0.5,
            y: available * 0.51,
            r: Math.min(available * 0.443, w * (phone ? 0.4 : 0.29)),
          };
  if (run && fit && orientation) Object.assign(target, orientation);
  if (from)
    from.lon = target.lon + (((from.lon - target.lon + 540) % 360) - 180);
  const elapsed = motion.matches ? 2000 : now - changed;
  const f = Math.min(1, elapsed / 1350),
    k = f * f * (3 - 2 * f);
  camera = { ...target };
  if (from && k < 1)
    for (const key of Object.keys(target) as (keyof Camera)[])
      camera[key] = from[key] + (target[key] - from[key]) * k;
  hits = draw(
    scene,
    camera,
    time,
    run && from && !fit ? Math.min(1, elapsed / 1400) : 1,
  );
}
requestAnimationFrame(frame);
new ResizeObserver(() => {
  dirty = true;
}).observe(canvas);
window.addEventListener("resize", () => {
  dirty = true;
});
motion.onchange = () => {
  dirty = true;
};
type View = {
  model: Projection;
  focus: string;
  day: number;
  stage: number;
  local: boolean;
  months?: number;
  choice: number;
  note: string;
  halt: boolean;
  offer?: { scenario: Scenario; days: number };
};
let view: View | null = null,
  edits: View[] = [],
  geoPlaying = false;
let checkpoint: {
  state: typeof state;
  history: Turn[];
  view: View;
  edits: View[];
} | null = null;
let originalFit = false;
function cancelGeo() {
  chatId++;
  latest++;
  pendingKey = effectKey = "";
  $("#feedback").textContent = "";
  geoPlaying = false;
  clearTimeout(clock);
}
function leave() {
  if (!view) return;
  cancelGeo();
  view = null;
  edits = [];
  fit = originalFit;
  $("#projection").hidden = true;
  document.body.classList.remove("exploring");
  $("#links").replaceChildren();
  $("#turn").replaceChildren();
  input.value = "";
  input.placeholder = state.duration
    ? "Ask why, move ahead, or compare…"
    : "Describe a scenario…";
  transition();
  render();
  adjustKeyboard();
}
function openView(next: View, save = true) {
  if (!view) originalFit = fit;
  if (save && view) edits = [...edits.slice(-11), view];
  cancelGeo();
  clearPreview();
  asking = null;
  view = next;
  fit = false;
  input.blur();
  input.value = "";
  $("#turn").replaceChildren();
  document.body.classList.add("running", "exploring");
  document.body.classList.remove("comparing");
  $("#projection").hidden = false;
  $("#basis").removeAttribute("open");
  transition();
  drawView();
  adjustKeyboard();
  $("main").scrollTop = $("#panel").scrollTop = 0;
}
function monthCount(prompt: string) {
  const range = span(prompt);
  return range?.unit === "month" ? range.amount : undefined;
}
function startView(model: Projection, local = false) {
  const next = continueStory(model, local ? null : view);
  openView({
    ...next,
    local,
    halt: false,
    months: local || !view ? monthCount(input.value) : view.months,
  });
}
function geoButton(
  parent: HTMLElement,
  label: string,
  fn: () => void,
  pressed?: boolean,
) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
  parent.append(b);
  return b;
}
function focusPlace(key: string, reason?: string) {
  if (!view) return;
  const m = view.model;
  const note =
    reason ?? m.links.find((l) => l.to === key)?.reason ?? m.stages[0].impact;
  openView({ ...view, focus: key, note }, false);
}
function choose(i: number) {
  if (!view) return;

  openView({
    ...view,
    offer: undefined,
    choice: i,
    halt: view.local && i === 1,
    note: view.note,
  });
}
function stageAt(i: number) {
  if (!view?.model.stages[i]) return;
  cancelGeo();
  seekView(storyStop(view.model, i), true);
}
function seekView(n: number, force = false) {
  if (!view) return;
  if (pendingKey) cancelGeo();
  const m = view.model;
  const { stage, day } = storyPosition(m, n);
  if (!force && stage === view.stage) {
    view = { ...view, day };
    geoTime();
    return;
  }
  const focus = m.stages[stage].place;
  if (focus !== view.focus || fit) transition();
  fit = false;
  view = { ...view, day, stage, focus, note: "" };
  drawView();
}
function geoTime() {
  if (!view) return;
  const m = view.model;
  const short = (m.duration ?? 0) < m.stages.length;
  const n = short ? view.stage + 1 : view.day,
    max = short ? m.stages.length : m.duration!;
  if (n === max) geoPlaying = false;
  slider.max = String(max);
  slider.value = String(n);
  slider.setAttribute(
    "aria-label",
    short ? "Possible stage" : "Illustrative projection day",
  );
  $("#day").textContent = m.duration ? "Day " + view.day : "Step " + n;
  $("#end").textContent = "/ " + (m.duration ?? max);
  slider.setAttribute(
    "aria-valuetext",
    $("#day").textContent +
      " · Illustrative stage " +
      (view.stage + 1) +
      " · " +
      m.stages[view.stage].title,
  );
  $("#speed").textContent = fast ? "4×" : "1×";
  $("#play").textContent = geoPlaying ? "Ⅱ" : "▶";
  $("#play").setAttribute("aria-label", geoPlaying ? "Pause" : "Play");
  clearTimeout(clock);
  if (geoPlaying)
    clock = window.setTimeout(() => seekView(n + 1), fast ? 250 : 1000);
}
function drawView() {
  if (!view) return;
  const { model: m, focus, stage, choice, note, local, halt } = view;
  dirty = true;
  scene = projectionScene(m, focus, stage);
  const {
    name,
    city,
    p: [lon, lat],
  } = geography[focus];
  const label = document.createElement("b");
  label.textContent = name + " · " + city;
  $("#coordinates").replaceChildren(
    label,
    Math.abs(lat).toFixed(2) +
      "° " +
      (lat < 0 ? "S" : "N") +
      "   " +
      Math.abs(lon).toFixed(2) +
      "° " +
      (lon < 0 ? "W" : "E"),
  );
  $("#projectionLabel").textContent =
    (local ? "Projection" : "AI projection") +
    "  /  " +
    (m.duration ? m.duration + " days" : "Duration open");
  if (view.months)
    $("#projectionLabel").append(
      " · Assuming 30 days per month. Enter exact days to change.",
    );
  if (m.partial)
    $("#projectionLabel").append(
      " · Partial response · Only complete steps shown",
    );
  $("#event").textContent = m.event;
  const places = $("#places");
  places.replaceChildren();
  for (const key of [m.origin, ...m.affected])
    geoButton(
      places,
      geography[key].name,
      () => focusPlace(key),
      focus === key,
    );
  const detail = note || m.stages[stage].impact;
  $("#impact").textContent =
    focus !== m.origin && !detail.includes(name)
      ? name + " · " + detail
      : detail;
  $("#uncertainty").textContent = halt
    ? "All crude and condensate exports halt on day one. Estimate missed shipments at 2024 EIA rates."
    : choice >= 0
      ? m.interventions[choice].effect
      : m.uncertainty;
  if (choice >= 0 && !halt && !local)
    $("#uncertainty").append(" " + m.uncertainty);
  if (!m.duration)
    $("#uncertainty").append(" How many days should we explore?");
  const choices = $("#choices");
  choices.replaceChildren();
  m.interventions.forEach((item, i) =>
    geoButton(choices, item.action, () => choose(i), choice === i),
  );
  const basis = $("#basis div");
  basis.replaceChildren();
  for (const text of [
    ...m.assumptions,
    choice >= 0
      ? "Selected assumption · " + m.interventions[choice].action
      : "",
    "Dashed lines indicate possible exposure. Markers use representative cities. Stages show a possible sequence without predicted dates.",
  ]) {
    if (text) {
      const p = document.createElement("p");
      p.textContent = text;
      basis.append(p);
    }
  }
  for (const l of m.links)
    geoButton(
      basis,
      geography[l.from].name + " → " + geography[l.to].name + " ↗",
      () => focusPlace(l.to, l.reason),
    );
  if (local) {
    const a = document.createElement("a");
    a.href = oilSource;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "US EIA · 2024 export partners ↗";
    basis.append(a);
  }
  if (view.offer) {
    const { scenario, days } = view.offer;
    $("#uncertainty").textContent =
      "Start a separate " +
      days +
      "-day " +
      (scenario === "oil"
        ? "halt to all Nigerian crude and condensate exports at the EIA baseline"
        : "Suez closure with daily departures diverted via the Cape") +
      "? This replaces the current run.";
  }
  $("#commit").hidden = !view.offer && (!halt || !m.duration);
  $("#revert").hidden = !edits.length;
  $("#discard").textContent = state.duration ? "Back to simulation" : "Dismiss";
  input.placeholder = !m.duration
    ? "Set a duration, e.g. 30 days…"
    : "Ask about a place or change…";
  $("#fork").hidden = true;
  $("#bands").replaceChildren();
  $("#fit").textContent = fit ? "⛶  Focus" : "⛶  See links";
  $(".dashed").textContent = "Possible exposure";
  $("#mapStage").textContent =
    "0" + (stage + 1) + " / " + m.stages[stage].title + " →";
  $("#mapStage").setAttribute("aria-label", "Inspect next possible effect");
  const rail = $("#links");
  rail.replaceChildren();
  m.stages.forEach((s, i) => {
    const b = geoButton(rail, s.title, () => stageAt(i), stage === i);
    const num = document.createElement("span");
    num.textContent = "0" + (i + 1);
    b.prepend(num);
  });
  geoTime();
}
$("#discard").onclick = leave;
$("#revert").onclick = () => {
  const prev = edits.pop();
  if (prev) openView(prev, false);
};
$("#commit").onclick = () => {
  if (!view) return;
  const scenario = view.offer?.scenario ?? "oil";
  const days = view.offer?.days ?? view.model.duration;
  if (!days || (!view.offer && (!view.local || !view.halt))) return;
  checkpoint = { state, history, view, edits };
  const market = geography[view.focus].name;
  leave();
  dispatch({ type: "run", scenario, duration: days, confirmed: true });
  if (scenario === "suez") {
    report("Suez closure applied", "New departures divert via the Cape.");
    return;
  }
  if (options("oil").includes(market as Country))
    dispatch({ type: "country", country: market as Country });
  report(
    "Export assumption applied",
    "All exports halt from day one. Figures cover crude and condensate shipments only.",
  );
};
function undoCheckpoint() {
  if (!checkpoint) return;
  const saved = checkpoint;
  checkpoint = null;
  state = saved.state;
  history = saved.history;
  edits = saved.edits;
  setCountries();
  openView(saved.view, false);
}
function handleGeo(prompt: string) {
  const q = prompt
    .trim()
    .toLowerCase()
    .replace(/[?!.]+$/, "");
  const local = production(prompt);
  if (local) {
    startView(local, true);
    return true;
  }
  if (!view) return false;
  const { model: m } = view;
  if (/^(?:what happens next|next|next stage|what comes next)$/.test(q)) {
    stageAt((view.stage + 1) % m.stages.length);
    return true;
  }
  const target = locate(prompt, [m.origin, ...m.affected]);
  const action = m.interventions.findIndex((i) => i.action.toLowerCase() === q);
  const duration = horizon(q);
  const a = parse(prompt, "run", state.scenario, state.scenario, view.day);
  if (a.kind === "run")
    openView({ ...view, offer: { scenario: a.scenario, days: a.days } });
  else if (/^(dismiss|cancel|back to simulation)$/.test(q)) leave();
  else if (/^undo( that)?$/.test(q)) {
    if (edits.length) $("#revert").click();
    else leave();
  } else if (action >= 0) choose(action);
  else if (
    view.local &&
    /^(?:assume |all )?exports? (?:halt|stop|cease)(?: immediately| now| from day one)$/.test(
      q,
    )
  )
    choose(1);
  else if (
    view.local &&
    /^(?:use reserves|reserves sustain exports|keep exporting)$/.test(q)
  )
    choose(0);
  else if (a.kind === "stage" && m.stages[a.stage]) stageAt(a.stage);
  else if (/^(play|pause)$/.test(q)) {
    if (q === "play") $("#play").click();
  } else if (a.kind === "seek" && m.duration) {
    if (a.day < 1 || a.day > m.duration) {
      $("#feedback").textContent = "Choose a day within the projection.";
      return true;
    }
    seekView(
      1 +
        Math.ceil(
          ((a.day - 1) * Math.max(m.duration, m.stages.length)) / m.duration,
        ),
    );
  } else if (
    duration &&
    /^(?:for |make it |change (?:it |duration )?to |extend (?:it )?to |set duration to )?[\w-]+[ -](?:days?|weeks?|months?)$/.test(
      q,
    )
  )
    openView({
      ...view,
      offer: view.offer ? { ...view.offer, days: duration } : undefined,
      model: { ...m, duration },
      months: monthCount(q),
      day: storyPosition(
        { ...m, duration },
        storyStop({ ...m, duration }, view.stage),
      ).day,
    });
  else if (
    target &&
    /^(what about |how about |focus (?:on )?|show |tell me about )?[\p{L} ]+$/u.test(
      q,
    ) &&
    (q === geography[target].name.toLowerCase() ||
      /^(what about |how about |focus |show |tell me about )/.test(q))
  )
    focusPlace(target);
  else if (/^(why|explain this link)$/.test(q)) focusPlace(view.focus);
  else if (
    /^(apply|apply to simulation)$/.test(q) &&
    (view.offer || (view.halt && m.duration))
  )
    $("#commit").click();
  else return false;
  input.value = "";
  input.blur();
  return true;
}
function dispatch(action: Parameters<typeof reduce>[1]) {
  const prev = state;
  state = reduce(state, action);
  if (state.version !== prev.version) {
    leave();
    clearPreview();
    asking = null;
    chatId++;
    latest++;
    pendingKey = effectKey = "";
    $("#feedback").textContent = "";
    $("#turn").replaceChildren();
    if (["seek", "jump", "reset", "run"].includes(action.type))
      failedSeek = false;
    if (["run", "reset"].includes(action.type)) history = [];
  }
  if (action.type === "apply" || action.type === "undo") {
    fit = !!state.events.length;
    transition();
  }
  if (action.type === "country" || action.type === "stage") {
    if (small.matches) $("main").scrollTop = 0;
    fit = false;
    transition();
  }
  if (prev.duration !== state.duration || action.type === "run") {
    fit = false;
    fast = false;
    asking = null;
    input.value = state.duration ? "" : example;
    input.placeholder = "Ask why, move ahead, or compare…";
    setCountries();
    transition();
  }
  render();
  placeComposer();
}
function schedule() {
  clearTimeout(clock);
  if (state.playing)
    clock = window.setTimeout(
      () => dispatch({ type: "tick", day: state.day + 1 }),
      fast ? 250 : 1000,
    );
}
let history: Turn[] = [];
let failedSeek = false,
  chatId = 0,
  latest = 0;
let pendingKey = "",
  effectKey = "";
function report(prompt: string, answer: string) {
  const box = $("#turn");
  box.replaceChildren();
  if (!state.duration) {
    $("#feedback").textContent = answer;
    return;
  }
  if (prompt) {
    const q = document.createElement("b");
    q.textContent = prompt;
    box.append(q);
  }
  box.append(document.createTextNode(answer));
  history = remember(history, prompt, answer, state);
  box.scrollTop = 0;
  if (
    small.matches &&
    state.reopen &&
    innerHeight >= 650 &&
    !state.events.length
  ) {
    requestAnimationFrame(() => {
      const bottom =
        $("#results").getBoundingClientRect().bottom -
        $("main").getBoundingClientRect().bottom;
      if (bottom > 0) $("main").scrollTop += bottom + 8;
    });
  }
  if (!small.matches) $("#panel").scrollTop = $("#panel").scrollHeight;
}
function inspect(n: number) {
  if (!chain(state)[n]) return;
  dispatch({ type: "stage", stage: n });
  $("#story").scrollIntoView({ block: "nearest" });
  if (small.matches && innerHeight > 550) $("main").scrollTop = 0;
}
function showLinks() {
  const links = chain(state),
    rail = $("#links");
  if (rail.children.length !== links.length) {
    rail.replaceChildren();
    links.forEach((_, i) => {
      const b = document.createElement("button");
      b.onclick = () => inspect(i);
      rail.append(b);
    });
  }
  links.forEach((item, i) => {
    const b = rail.children[i];
    b.setAttribute("aria-pressed", String(i === state.stage));
    b.setAttribute(
      "aria-label",
      `Stage ${i + 1}: ${item.title}, ${item.label}`,
    );
    b.innerHTML = `<span>0${i + 1}</span>${item.title}`;
  });
  const active = links[state.stage];
  document.body.classList.toggle("comparing", !!state.reopen);
  $("#kind").textContent = `${active.label} · ${active.title}`;
  $("#story").textContent = active.reason;
  $("#mapStage").textContent = `0${state.stage + 1}  /  ${active.title}  →`;
  $("#mapStage").setAttribute(
    "aria-label",
    `Next: ${links[(state.stage + 1) % links.length].title}`,
  );
  $("#compare").hidden = !state.reopen;
  $("#undo").hidden = !state.reopen && !checkpoint;
  $("#fork").hidden = !state.reopen;
  if (state.reopen) {
    $("#fork").style.left =
      `${(100 * (state.reopen - 1)) / Math.max(1, state.duration - 1)}%`;
    $("#fork").title = "Intervention · Day " + state.reopen;
  }
}
$("#mapStage").onclick = () =>
  view
    ? stageAt((view.stage + 1) % view.model.stages.length)
    : inspect((state.stage + 1) % chain(state).length);
$("#fork").onclick = () => {
  if (state.reopen) dispatch({ type: "seek", day: state.reopen });
};
$("#history").onclick = () => {
  pause();
  const article = $("article");
  article.innerHTML = "<h2>Recent turns</h2>";
  if (!history.length) article.append("Ask a question to begin.");
  for (const turn of history.slice().reverse()) {
    const title = document.createElement("h3"),
      p = document.createElement("p");
    title.textContent = `Day ${turn.day} · ${turn.country} · ${turn.branch}`;
    p.textContent = [turn.prompt, turn.answer].filter(Boolean).join(" — ");
    article.append(title, p);
  }
  dialog.showModal();
};
function setCountries() {
  $("#countries").replaceChildren();
  for (const country of options(state.scenario)) {
    const b = document.createElement("button");
    b.textContent = country;
    b.onclick = () => dispatch({ type: "country", country });
    $("#countries").append(b);
  }
}
function render() {
  if (view) return drawView();
  slider.removeAttribute("aria-valuetext");
  slider.setAttribute("aria-label", "Simulation day");
  dirty = true;
  schedule();
  document.body.classList.toggle("running", !!state.duration);
  scene = state.duration ? sceneFor(state) : null;
  if (!scene) return;
  const { duration, day, playing, country, branch, reopen } = state,
    oil = state.scenario === "oil",
    place = scene.locations[country],
    [lon, lat] = place.p;
  $("#period").textContent = `${duration}-day scenario`;
  const service = oil ? null : result(state);
  const compound = service?.route === null;
  $(".details h1").innerHTML = compound
    ? "Suez + Cape <em>closure</em>"
    : service?.route === "Suez"
      ? "Suez Canal <em>open</em>"
      : oil
        ? "Nigerian oil <em>halt</em>"
        : "Suez Canal <em>closure</em>";
  $("#coordinates").innerHTML =
    `<b>${place.name}</b>${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"} &nbsp; ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`;
  for (const b of document.querySelectorAll("#countries button"))
    b.setAttribute("aria-pressed", String(b.textContent === country));
  const rows = $("#results");
  rows.replaceChildren();
  $("#leaving").textContent = oil
    ? `Modeled export gap · ${country === "Nigeria" ? "Worldwide" : country} · barrels`
    : "Leaving today · Singapore → Rotterdam";
  showLinks();
  const dual = !!state.events.length;
  $("#cape").hidden = oil;
  const restricted = availability(day, state.events).blocked;
  $("#cape").textContent = restricted.includes("Cape")
    ? "Reopen Cape"
    : "Block Cape";
  $("#bands").replaceChildren();
  if (dual) drawBands();
  $(".dashed").textContent = oil
    ? "Halted"
    : dual
      ? `Suez ${service!.blocked.includes("Suez") ? "closed" : "open"}`
      : "Suez";
  $(".solid").textContent = oil
    ? "Resumed"
    : dual
      ? `Cape ${service!.blocked.includes("Cape") ? "closed" : "open"}`
      : "Cape";
  for (const id of ["original", "alternative"] as const) {
    if (!reopen && id === "alternative") continue;
    const fork = id === "original" ? null : reopen,
      b = document.createElement("button");
    const title =
      id === "original"
        ? oil
          ? "Continued halt"
          : "Continued closure"
        : `${oil ? "Resume" : "Reopen"} on day ${reopen}`;
    b.className = "row";
    b.setAttribute("aria-pressed", String(id === branch));
    b.disabled = !reopen;
    const prefix = reopen ? (id === branch ? "● " : "○ ") : "";
    if (oil) {
      const r = oilSnapshot(day, fork, country as Market);
      b.innerHTML = `<span>${prefix}${title}<small>${r.halted} ${r.halted === 1 ? "day" : "days"} halted</small></span><strong>≈ ${barrels(r.gap)}</strong>`;
    } else {
      const r = result({ ...state, branch: id });
      const label =
        id === "original"
          ? "Original · Suez closed"
          : state.events.length === 1 &&
              state.events[0].route === "Suez" &&
              !state.events[0].closed
            ? `Reopen day ${reopen}`
            : "Alternative";
      b.innerHTML = `<span>${reopen ? prefix + label : "Via Cape of Good Hope"}<small>${r.route ? `${r.route} · ${miles[r.route].toLocaleString("en-US")} nmi` : "Both routes closed · no ETA"}</small></span><strong>${r.days === null ? "No route" : r.days.toFixed(1) + " days"}</strong>`;
    }
    b.onclick = () => dispatch({ type: "branch", branch: id });
    rows.append(b);
  }
  if (oil) {
    const comparison = oilSnapshot(day, reopen, country as Market);
    $("#counts").textContent = reopen
      ? `Restart restores ~${barrels(comparison.restored)} barrels through day ${day}.`
      : "Crude and condensate · 2024 EIA baseline · not a price forecast";
  } else {
    const view = result(state);
    const avoided = reopen ? Math.max(0, day - reopen + 1) : 0;
    $("#counts").textContent = dual
      ? `${view.held} held · ${view.diverted} diverted · ${view.atSea} via Cape still at sea`
      : `${view.diverted} diverted · ${view.atSea} still at sea · ${reopen ? `${avoided} avoided by reopening` : `+${extra.toFixed(1)} sailing days per ship`}`;
  }
  $("#effect").textContent = state.message;
  $("#reopen").textContent = oil
    ? reopen
      ? "Change restart day"
      : "Resume today"
    : reopen
      ? "Change reopening day"
      : "Reopen today";
  $("#reopen").hidden = oil && reopen === day;
  if (!oil)
    $("#reopen").textContent = restricted.includes("Suez")
      ? "Reopen Suez"
      : "Close Suez";
  $("#undo").textContent = state.events.length > 1 ? "Undo last" : "Undo";
  $("#jump").hidden = duration < 30 || day === 30;
  $("#fit").textContent = fit ? "⛶  Focus" : "⛶  Fit routes";
  $("#play").textContent = playing ? "Ⅱ" : "▶";
  $("#play").setAttribute("aria-label", playing ? "Pause" : "Play");
  $("#speed").textContent = fast ? "4×" : "1×";
  $("#day").textContent = "Day " + day;
  $("#end").textContent = "/ " + duration;
  slider.max = String(duration);
  slider.value = String(day);
}
function pause() {
  if (view) {
    geoPlaying = false;
    geoTime();
    return;
  }
  if (state.playing) dispatch({ type: "focus" });
}
function evidencePanel() {
  if (view) {
    pause();
    $("#basis").setAttribute("open", "");
    $("#basis").scrollIntoView({ block: "nearest" });
    return;
  }
  pause();
  if (state.scenario === "oil") {
    const r = oilSnapshot(
      state.day,
      state.branch === "original" ? null : state.reopen,
      state.country as Market,
    );
    $("article").innerHTML =
      `<h2>Behind the result</h2><h3>Historical data · 2024</h3><p>Nigeria exported about 1.3 million barrels of crude oil and condensate a day. Spain received 153,000, France 128,000 and India 123,000. These markets are a subset, not the worldwide total.</p><a href="${oilSource}" target="_blank" rel="noopener">US EIA · Nigeria, Energy Trade · Nov 18, 2025 ↗</a><h3>Calculation · ${state.country}</h3><p>${barrels(r.rate)} barrels/day × ${r.halted} halted days ≈ ${barrels(r.gap)} barrels not shipped by day ${state.day}.</p><p>A full halt starts on day one. A restart restores the historical rate before that day’s shipments, without catching up earlier cargo. This is not a prediction of shortages, production, prices or losses.</p><h3>Map</h3><p>Natural Earth. Bonny Island represents Nigeria’s export network. Routes and arrival points are illustrative, not actual tanker movements.</p>`;
    dialog.showModal();
    return;
  }
  const active = !!state.duration,
    voyageView = active ? result(state) : null;
  $("article").innerHTML =
    `<h2>${active ? "Behind the result" : "How it works"}</h2>
 ${state.events.length ? `<h3>Alternative · event log</h3>${state.events.map((e) => `<p>Day ${e.start}–${e.end} · ${e.route} ${e.closed ? "closed" : "open"} for new departures.</p>`).join("")}<p>Earlier ships keep their plans. With no path, that day’s sailing is held without an ETA or automatic catch-up. These are assumptions for one service, not live traffic.</p>` : ""}
 ${voyageView ? `<p>${chain(state)[state.stage].reason}</p><h3>Tracked departures · day ${state.day}</h3>${voyageView.voyages.map((v) => `<p>Day ${v.departure} via ${v.route} · ${v.progress === 1 ? "Arrived" : v.progress === 0 ? "Departing" : Math.floor(v.progress * 100) + "% of voyage"}</p>`).join("")}` : "<p>Try a Suez Canal closure or a complete Nigerian crude and condensate export halt for 1–365 days. Play or scrub the timeline, then ask “What if the canal reopens today?” For Nigeria, ask “What about Spain?” then “Resume exports today”. Ask “What could happen next?” to explore a possible outcome.</p>"}
 <h3>Source · Singapore to Rotterdam</h3><p>8,288 nautical miles through Suez, or 11,755 around the Cape of Good Hope. <a target="_blank" rel="noopener" href="${evidence.sca.url}">${evidence.sca.title} ↗</a></p>
 <h3>Calculated · sailing time</h3><p>${evidence.speed}</p><p>(11,755 − 8,288) ÷ 15 ÷ 24 = ${extra.toFixed(2)} extra days. Each result is rounded independently. Reopening applies before that day’s departure.</p>
 <h3>Historical context · not a prediction</h3><p>In January–February 2024, Suez trade volume fell 50% year over year. <a target="_blank" rel="noopener" href="${evidence.history.url}">${evidence.history.title} ↗</a></p>
 <h3>Map & possible effects</h3><p>Natural Earth land · schematic routes. Diamonds show example ships, not live positions. AI can select a possible chain of effects when connected. It never changes the numbers.</p><p>Sources checked ${evidence.checked}.</p>`;
  dialog.showModal();
}
$("#about").onclick = $("#why").onclick = evidencePanel;
$("#close").onclick = () => dialog.close();
let draft: Preview | null = null,
  oilDraft: number | null = null,
  clarifying: CorridorEvent | undefined;
function clearPreview() {
  draft = null;
  oilDraft = null;
  clarifying = undefined;
  $("#proposal").hidden = true;
  document.body.classList.remove("previewing");
}
function presentChange(prompt: string, change: CorridorIntent, ai = false) {
  const previous = draft?.event ?? clarifying;
  clearPreview();
  input.blur();
  input.value = "";
  $("#turn").replaceChildren();
  $("#feedback").textContent = "";
  if (change.kind !== "preview") {
    if (change.kind === "transit")
      clarifying =
        previous ??
        (!state.events.length &&
        state.scenario === "suez" &&
        /cape/i.test(prompt)
          ? {
              route: "Cape",
              closed: true,
              start: state.day,
              end: state.duration,
            }
          : undefined);
    report(prompt, change.message);
    return;
  }
  if (failedSeek || state.events.length >= 12) {
    report(
      prompt,
      failedSeek
        ? "Choose a valid day before proposing a change."
        : "This branch has 12 edits. Undo the last change before adding another.",
    );
    return;
  }
  draft = preview(state, change.event);
  showDraft(
    prompt,
    `${ai ? "AI suggestion · " : ""}Preview · ${change.event.route} ${change.event.closed ? "closure" : "reopening"}`,
    draft.text,
    draft.assumption,
    draft.impact,
  );
}
function showDraft(
  prompt: string,
  title: string,
  text: string,
  assumption: string,
  impact: string,
) {
  $("#turn").replaceChildren();
  $("#proposalTitle").textContent = title;
  const terms = $("#terms");
  terms.replaceChildren();
  for (const [name, copy] of [
    ["Model", text],
    ["Assumption", assumption],
    ["Possible", impact],
  ]) {
    const p = document.createElement("p"),
      b = document.createElement("b");
    b.textContent = name + " · ";
    p.append(b, copy);
    terms.append(p);
  }
  $("#proposal").hidden = false;
  document.body.classList.add("previewing");
  terms.scrollTop = 0;
  history = remember(history, prompt, text, state);
  if (!small.matches) $("#panel").scrollTop = $("#panel").scrollHeight;
}
function offerOil(prompt: string) {
  if (failedSeek) {
    $("#feedback").textContent = "Choose a valid day before restarting.";
    return;
  }
  clearPreview();
  oilDraft = state.version;
  const gap = oilSnapshot(state.day, state.day, state.country as Market).gap;
  showDraft(
    prompt,
    "Preview · Resume exports",
    `Day ${state.day} through day ${state.duration}: restore exports. The estimated gap stays at ${barrels(gap)} barrels for ${state.country}.`,
    "Restart at the historical rate. No catch-up. This replaces any previous restart.",
    "Delivery pressure may ease after transit.",
  );
}
function manual(route: "Suez" | "Cape") {
  pause();
  chatId++;
  latest++;
  pendingKey = effectKey = "";
  const closed = !availability(state.day, state.events).blocked.includes(route);
  presentChange(`${closed ? "Close" : "Reopen"} ${route}`, {
    kind: "preview",
    event: { route, closed, start: state.day, end: state.duration },
  });
}
$("#cape").onclick = () => manual("Cape");
$("#dismiss").onclick = () => {
  clearPreview();
  $("#feedback").textContent = "Dismissed. No changes made.";
};
$("#apply").onclick = () => {
  const proposal = draft,
    oil = oilDraft;
  clearPreview();
  const prev = state;
  if (proposal) dispatch({ type: "apply", preview: proposal });
  else if (oil === state.version && state.scenario === "oil")
    dispatch({ type: "reopen", confirmed: true });
  if (prev !== state) {
    report("Applied · day " + state.day, compare(state));
    $("main").scrollTop = 0;
  }
};
function drawBands() {
  const rail = $("#bands");
  const { duration, events } = state;
  for (const [i, route] of (["Suez", "Cape"] as const).entries()) {
    let start = 0;
    for (let d = 1; d <= duration + 1; d++) {
      const closed =
        d <= duration && availability(d, events).blocked.includes(route);
      if (closed && !start) start = d;
      if (!closed && start) {
        const b = document.createElement("i");
        b.style.left = `${(100 * (start - 1)) / duration}%`;
        b.style.width = `${(100 * (d - start)) / duration}%`;
        b.style.top = `${i * 5}px`;
        b.title = `Alternative · ${route} closed days ${start}–${d - 1}`;
        b.dataset.route = route;
        rail.append(b);
        start = 0;
      }
    }
  }
}
function reopen() {
  pause();
  if (failedSeek) {
    $("#feedback").textContent =
      `Time did not move. Select a valid day first (currently day ${state.day}).`;
    return false;
  }
  if (
    !state.reopen ||
    confirm(
      `Replace the existing alternative with a restart on day ${state.day}?`,
    )
  ) {
    dispatch({ type: "reopen", confirmed: true });
    return true;
  }
  return false;
}
$("#reset").onclick = $("#brand").onclick = () => {
  pause();
  if (state.duration && !confirm("Clear this scenario and its comparison?"))
    return;
  $("#feedback").textContent = "";
  asking = null;
  leave();
  checkpoint = null;
  dispatch({ type: "reset", confirmed: true });
  input.value = example;
  $(".axis.left b").textContent = "01";
  $(".axis.right").innerHTML = "<b>+</b> 30°36′ N<i></i>32°21′ E";
  window.scrollTo(0, 0);
};
$("#reopen").onclick = () => {
  if (state.scenario === "suez") manual("Suez");
  else if (reopen()) report("", compare(state));
};
$("#compare").onclick = () => {
  pause();
  report("", compare(state));
};
$("#undo").onclick = () => {
  if (checkpoint && !state.reopen) return undoCheckpoint();
  dispatch({ type: "undo" });
  report(
    "",
    state.events.length
      ? "Last edit undone. " + compare(state)
      : "Original restored. The alternative was removed.",
  );
};
$("#help").onclick = () => {
  pause();
  report("Mitigation", chain(state)[state.stage].help);
};
$("#jump").onclick = () => dispatch({ type: "jump" });
$("#play").onclick = () => {
  if (!view) return dispatch({ type: "play" });
  if (pendingKey) cancelGeo();
  if (slider.value === slider.max) seekView(1, true);
  geoPlaying = !geoPlaying;
  geoTime();
};
$("#speed").onclick = () => {
  fast = !fast;
  render();
};
$("#back").onclick = () =>
  view
    ? seekView(+slider.value - 1)
    : dispatch({ type: "seek", day: state.day - 1 });
$("#next").onclick = () =>
  view
    ? seekView(+slider.value + 1)
    : dispatch({ type: "seek", day: state.day + 1 });
slider.oninput = () =>
  view
    ? seekView(+slider.value)
    : dispatch({ type: "seek", day: +slider.value });
slider.onpointerdown = pause;
$("#fit").onclick = () => {
  fit = !fit;
  transition();
  render();
};
function onGlobe(e: PointerEvent) {
  return fit && scene && camera &&
    Math.hypot(e.offsetX - camera.x, e.offsetY - camera.y) <= camera.r;
}
canvas.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  rotated = false;
  if (!onGlobe(e) || !camera) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: camera };
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = "grabbing";
};
canvas.onpointermove = (e) => {
  if (!drag) {
    canvas.style.cursor = onGlobe(e) ? "grab" : "";
    return;
  }
  if (drag.id !== e.pointerId || !fit || !scene) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!rotated && Math.hypot(dx, dy) < 4) return;
  rotated = true;
  const { lon, lat, r } = drag.start;
  const degrees = 180 / (Math.PI * r);
  orientation = {
    lon: ((lon - dx * degrees) % 360 + 540) % 360 - 180,
    lat: Math.max(-89, Math.min(89, lat + dy * degrees)),
  };
  dirty = true;
};
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (e: PointerEvent) => {
  if (drag?.id === e.pointerId) releaseDrag();
};
canvas.onclick = (e) => {
  if (rotated) return;
  const hit = hits.find(
    (m) =>
      Math.hypot(m.x - e.offsetX, m.y - e.offsetY) < 16 ||
      (e.offsetX >= m.left &&
        e.offsetX < m.left + m.width &&
        e.offsetY >= m.top &&
        e.offsetY < m.top + 19),
  );
  if (hit && view) return focusPlace(hit.key);
  if (hit) dispatch({ type: "country", country: hit.key as Country });
};
function placeComposer() {
  const box = $("#composer"),
    dock = small.matches && (!!state.duration || !!view);
  if (dock && box.parentElement !== document.body) $(".timeline").before(box);
  if (!dock && box.parentElement === document.body) $(".hint").before(box);
  const actions = $("#geoActions");
  if (dock && view) {
    if (actions.parentElement !== document.body) box.before(actions);
  } else if (actions.parentElement === document.body)
    $("#projection").append(actions);
}
function adjustKeyboard() {
  placeComposer();
  const vv = visualViewport,
    editing =
      small.matches &&
      document.activeElement === input &&
      (!!state.duration || !!view);
  document.body.classList.toggle("editing", editing);
  document.body.style.setProperty("--height", `${vv?.height ?? innerHeight}px`);
  document.body.style.setProperty(
    "--offset",
    `${editing ? (vv?.offsetTop ?? 0) : 0}px`,
  );
  dirty = true;
}
visualViewport?.addEventListener("resize", adjustKeyboard);
visualViewport?.addEventListener("scroll", adjustKeyboard);
window.addEventListener("resize", adjustKeyboard);
adjustKeyboard();
input.onblur = () => requestAnimationFrame(adjustKeyboard);
input.onfocus = () => {
  pause();
  adjustKeyboard();
};
input.oninput = () => {
  chatId++;
  latest++;
  pendingKey = effectKey = "";
  $("#feedback").textContent = "";

  pause();
};
$("form").onsubmit = async (e) => {
  e.preventDefault();
  pause();
  const prompt = input.value.trim();
  if (!prompt || pendingKey === prompt) return;
  const feedback = $("#feedback");
  feedback.textContent = "";
  const requestId = ++chatId;
  latest++;
  effectKey = "";
  const interpret = (text: string) =>
    parse(
      text,
      asking
        ? state.duration
          ? "run-duration"
          : "duration"
        : state.duration
          ? "run"
          : "home",
      state.scenario,
      asking ?? state.scenario,
      state.day,
    );
  if (handleGeo(prompt)) return;
  if (
    !view &&
    checkpoint &&
    !state.reopen &&
    /^undo( that)?[.!]?$/i.test(prompt)
  ) {
    undoCheckpoint();
    return;
  }
  const pendingEvent = draft?.event ?? clarifying;
  if (
    (draft || oilDraft !== null) &&
    /^(?:dismiss|cancel|never mind|nevermind)$/i.test(prompt)
  ) {
    input.value = "";
    $("#dismiss").click();
    return;
  }
  const change = corridorIntent(prompt, state, pendingEvent);
  if (change && (!view || (state.duration && change.kind === "preview"))) {
    if (view) leave();
    presentChange(prompt, change);
    return;
  }
  if (
    draft &&
    /^(?:why|what happens next|what would happen|explain|why is that)\??$/i.test(
      prompt,
    )
  ) {
    $("#feedback").textContent =
      "One sailing is scheduled daily. The model chooses Suez first, then the Cape. With neither open it holds the departure.";
    input.value = "";
    return;
  }
  clearPreview();
  let a = interpret(prompt);
  // Never apply a command to a covered calculation. Navigation and new runs
  // are handled by the visible projection above.
  if (view) a = { kind: "unsupported" };
  const timeRequest = !view && isTimeCommand(prompt);
  if (a.kind === "unsupported") {
    if (timeRequest && state.duration) failedSeek = true;
    pendingKey = prompt;
    const previous = state;
    const { day, duration, scenario, country, branch, reopen, stage } = state;
    feedback.textContent = "Checking your question…";
    const errors: Record<string, string> = {
      disabled:
        "AI is off on this server. Open the Nexus preview for open-ended questions.",
      timeout: "The AI request timed out. Please retry.",
      limit: "This preview has used its AI request allowance.",
      quota: "The AI provider reported a rate or credit limit.",
      truncated: "The AI response reached its length limit.",
      empty: "The provider returned an empty response.",
      json: "The AI returned unreadable JSON.",
      shape: "The AI returned unexpected fields.",
      placeholder:
        "The AI returned placeholder text instead of an explanation.",
      projection: "The AI returned an invalid geographic projection.",
      context: "The AI response changed the event or country unexpectedly.",
      answer: "The follow-up failed the content or map checks.",
      access: "The AI provider denied access.",
      format: "The AI reply didn’t pass validation. Please retry.",
      provider: "Couldn’t reach the AI service. Please retry.",
    };
    let failure = errors.format;
    try {
      const memory = history.map(({ day, stage, country, branch }) => ({
        day,
        stage,
        country,
        branch,
      }));
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(32000),
        body: JSON.stringify({
          prompt,
          day,
          duration,
          scenario,
          country,
          branch,
          reopen,
          stage,
          memory,
          ...(state.events.length ? { events: state.events } : {}),
          pending: asking,
          preview: view
            ? {
                model: {
                  ...view.model,
                  assumptions:
                    view.choice < 0
                      ? view.model.assumptions
                      : [
                          ...view.model.assumptions.slice(0, 2),
                          view.model.interventions[view.choice].action,
                        ],
                },
                focus: view.focus,
                day: view.day,
                stage: view.stage,
              }
            : null,
        }),
      });
      if (!res.ok) {
        const issue = await res.json().catch(() => ({}));
        failure = errors[issue.error] ?? errors.provider;
      } else {
        const reply = await res.json();
        if (previous !== state || requestId !== chatId) return;
        if (
          view &&
          typeof reply.answer === "string" &&
          reply.place === questionPlace(prompt, view.focus)
        ) {
          const model = contextualAnswer(view.model, reply.place, reply.answer);
          if (model) {
            openView({
              ...view,
              model,
              focus: reply.place,
              note: reply.answer,
            });
            return;
          }
        }
        if (validProjection(reply.projection)) {
          startView(reply.projection);
          return;
        }
        if (view) {
          feedback.textContent = errors.format;
          return;
        }
        if (reply.event) {
          const proposed = modelEvent(prompt, reply.event, state);
          if (proposed) {
            presentChange(prompt, proposed, true);
            return;
          }
        }
        a = proposal(prompt, reply.command, state);
        if (
          a.kind === "run" &&
          !confirm(
            `Start ${a.scenario === "oil" ? "a Nigerian export halt" : "a Suez closure"} for ${a.days} days?`,
          )
        )
          a = { kind: "unsupported" };
      }
    } catch (error) {
      failure =
        error instanceof DOMException && error.name === "TimeoutError"
          ? errors.timeout
          : errors.provider;
    } finally {
      if (requestId === chatId) pendingKey = "";
    }
    if (previous !== state || requestId !== chatId) return;
    if (view || (!timeRequest && !asking && a.kind === "unsupported")) {
      feedback.textContent = failure;
      input.select();
      return;
    }
    feedback.textContent = "";
  }
  if (
    a.kind === "unsupported" ||
    (a.kind === "seek" && (a.day < 1 || a.day > state.duration))
  ) {
    if (state.duration && (a.kind === "seek" || timeRequest)) {
      failedSeek = true;
      feedback.textContent = `Still on day ${state.day}. Choose day 1–${state.duration} before intervening.`;
    } else
      feedback.textContent = asking
        ? "Enter a whole number of days (1–365)."
        : state.duration
          ? "I can’t resolve that. Try “Show stage 2”, “Go to day 10” or “Why are they exposed?”"
          : "Try “Close Suez for 30 days” or “Nigeria stops oil exports for 14 days”. Only full halts of 1–365 days are modeled.";
    input.select();
    return;
  }
  if (a.kind === "clarify") {
    asking = a.scenario;
    feedback.textContent = "For how many days? Enter 1–365.";
    input.select();
    return;
  }
  asking = null;
  input.blur();
  let answer = "";
  switch (a.kind) {
    case "run":
      if (
        state.duration &&
        !confirm("Replace this scenario and its comparison?")
      )
        return;
      checkpoint = null;
      dispatch({
        type: "run",
        scenario: a.scenario,
        duration: a.days,
        confirmed: true,
      });
      $("main").scrollTop = 0;
      adjustKeyboard();
      answer = `Day 1 · ${a.days} days. Try “What about ${a.scenario === "oil" ? "Spain" : "Singapore"}?”`;
      break;
    case "country":
      dispatch({ type: "country", country: a.country });
      answer = `${state.country} · ${chain(state)[state.stage].title}. Ask “Why?” or “How can they mitigate this?”`;
      break;
    case "previous": {
      const last = history
        .slice()
        .reverse()
        .find((t) => t.country !== state.country);
      if (last) {
        dispatch({ type: "country", country: last.country });
        answer = "Back to " + last.country + ".";
      } else answer = "Which country do you mean?";
      break;
    }
    case "outlook":
      answer = outlook(state, a.days);
      if (a.days > 0 && state.day < state.duration) {
        fit = true;
        transition();
        render();
        if (small.matches) $("main").scrollTop = 0;
      }
      break;
    case "seek":
      dispatch({ type: "seek", day: a.day });
      answer =
        "Day " +
        state.day +
        " · " +
        (state.scenario === "oil"
          ? "≈ " +
            barrels(
              oilSnapshot(
                state.day,
                state.branch === "alternative" ? state.reopen : null,
                state.country as Market,
              ).gap,
            ) +
            " barrels unshipped."
          : result(state).route === null
            ? `${result(state).held} held · no route for new departures.`
            : `${result(state).atSea} diverted ships still at sea.`);
      break;
    case "next":
      if (state.stage + 1 < chain(state).length) {
        inspect(state.stage + 1);
        answer = chain(state)[state.stage].reason;
      } else
        answer =
          "This is the last modeled link. Beyond it the evidence is too limited.";
      break;
    case "stage":
      if (chain(state)[a.stage]) {
        inspect(a.stage);
        answer = chain(state)[state.stage].reason;
      } else answer = "Choose a stage shown on the timeline.";
      break;
    case "compare":
      answer = compare(state);
      if (
        state.reopen &&
        state.day >= state.reopen &&
        chain(state)[state.stage].label === "Possible"
      )
        answer +=
          " " + chain({ ...state, branch: "alternative" })[state.stage].reason;
      break;
    case "undo":
      if (state.reopen) {
        dispatch({ type: "undo" });
        answer = state.events.length
          ? "Last edit undone. " + compare(state)
          : `Alternative removed. The original is intact on day ${state.day}.`;
      } else answer = "There is no intervention to undo.";
      break;
    case "reason":
      answer = chain(state)[state.stage].reason;
      break;
    case "help":
      answer = chain(state)[state.stage].help;
      break;
    case "why":
      if (!/sources|math|calculated|barrels|how much|delay/i.test(prompt))
        answer = chain(state)[state.stage].reason;
      else evidencePanel();
      break;
    case "effects":
      input.value = "";
      await explain(a.lens, prompt);
      return;
    case "reopen":
      if (state.scenario === "suez") {
        manual("Suez");
        return;
      }
      if (/^(what|suppose|could|would)/i.test(prompt)) {
        input.value = "";
        offerOil(prompt);
        return;
      }
      if (!reopen()) return;
      answer = compare(state);
      break;
  }
  input.value = "";
  if (answer) report(prompt, answer);
};
$("#ai").onclick = () => explain("risk");
async function explain(
  lens: "risk" | "mitigation",
  prompt = "Explore with AI",
) {
  pause();
  const key = state.version + ":" + lens;
  if (effectKey === key) return;
  effectKey = key;
  const request = ++latest;
  chatId++;
  pendingKey = "";
  $("#feedback").textContent = "";
  const { day, duration, country, branch, reopen, version, scenario, stage } =
    state;
  const update = (message: string) => {
    if (request !== latest || version !== state.version) return;
    if (message.startsWith("Checking")) {
      $("#feedback").textContent = message;
      return;
    }
    effectKey = "";
    $("#feedback").textContent = "";
    report(prompt, message);
  };
  update("Checking AI availability…");
  try {
    const res = await fetch("/api/effects", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        day,
        duration,
        country,
        branch,
        reopen,
        scenario,
        lens,
        ...(state.events.length ? { events: state.events } : {}),
        stage,
      }),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    update(
      "AI possibility · " +
        (lens === "mitigation"
          ? data.mitigation + " " + data.chain.join(" ")
          : data.chain.join(" ") + " " + data.mitigation),
    );
  } catch {
    const links = chain(state),
      step = links[stage];
    const note =
      lens === "mitigation"
        ? step.help
        : (links.slice(stage).find((item) => item.label === "Possible") ?? step)
            .reason;
    update("AI unavailable. Possible effect (offline) · " + note);
  }
}

for (const id of ["suez", "oil"])
  $("#" + id).onclick = () => {
    leave();
    chatId++;
    pendingKey = "";
    asking = null;
    $("#feedback").textContent = "";
    $(".axis.left b").textContent = id === "oil" ? "02" : "01";
    $(".axis.right").innerHTML =
      id === "oil"
        ? "<b>+</b> 04°26′ N<i></i>07°10′ E"
        : "<b>+</b> 30°36′ N<i></i>32°21′ E";
    input.value =
      id === "suez"
        ? example
        : small.matches
          ? "Nigeria halts oil exports for 30 days"
          : "What if Nigeria stops exporting crude oil for 30 days?";
    input.focus();
    input.select();
  };

// Accept one opening from the parent canvas.
if (window.parent !== window) {
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== parent || state.duration)
      return;
    const { scenario, days, prompt } = e.data ?? {};
    if (typeof prompt === "string" && prompt.trim() && !view && !pendingKey) {
      input.value = prompt;
      input.form?.requestSubmit();
      return;
    }
    if (
      !["suez", "oil"].includes(scenario) ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 365
    )
      return;
    dispatch({ type: "run", scenario, duration: days, confirmed: true });
    input.value = "";
    adjustKeyboard();
  });
  parent.postMessage("calculator-ready", location.origin);
}
