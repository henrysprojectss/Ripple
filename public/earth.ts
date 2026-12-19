import {
  begin,
  commit,
  seek,
  at,
  summary,
  delta,
  prepare,
  share,
  restore,
  calculation,
  forkAt,
  entries,
  type Story,
  type Change,
  type Side,
} from "./story.ts";
import { parse, corridorIntent, numberWords } from "./intent.ts";
import { availability } from "./suez.ts";
import { start, outlook } from "./session.ts";
import { span } from "./projection.ts";
import { checkEarth, countryImpact, type ExposurePair } from "./canvas.ts";
import {
  edit,
  globalDark,
  empty,
  validateReply,
  resolve,
  type Earth,
  type Layer,
  type Turn,
  type Op,
  type Tool,
} from "./canvas.ts";
import { painter } from "./paint.ts";
const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const input = $<HTMLTextAreaElement>("textarea"),
  sheet = $<HTMLDialogElement>("#sheet"),
  contents = $("#contents");
const mode = (await fetch("/api/mode").then((r) => r.json())).mode;
const paint = painter(
  $<HTMLCanvasElement>("canvas"),
  await fetch("/land.json").then((r) => r.json()),
);
type Message = Turn & { day?: number; side?: Side };
type Frame = {
  scene: Earth;
  story: Story | null;
  exposures?: ExposurePair[];
  spotlight?: boolean;
};
let exposures: ExposurePair[] = [],
  spotlight = false;
type Save = Frame & {
  id: string;
  turns: Message[];
  stack: Frame[];
  updated: number;
};
let scene = empty(),
  story: Story | null = null,
  turns: Message[] = [],
  stack: Frame[] = [],
  id = crypto.randomUUID() as string,
  active: AbortController | null = null,
  revision = 0,
  timer = 0;
let pending: { next: Story; version: number; label: string } | null = null;
const caption = document.createElement("div");
caption.id = "caption";
$("#toolbar").before(caption);
const fmt = (s: Story) =>
  `${s.side === "original" ? "Original" : "Alternative"} · Day ${s.day}`;
const notice = (msg: string) => {
  $("#notice").textContent = msg;
};
const fail = (err: unknown) =>
  notice(
    (
      {
        day: "Choose one day within the current timeline.",
        timeline:
          "That edit conflicts with the timeline. Choose a day and create a branch first.",
        scene: "This globe has reached its layer limit.",
        place: "I couldn’t locate that place. Try adding a country.",
        limit: "AI capacity reached. You can still explore saved timelines.",
        burst: "Please wait a minute before asking again. Timeline controls still work.",
        hourly: "Hourly AI limit reached. Try again later or explore a saved timeline.",
        quota: "The provider reported a usage limit.",
        disabled: "AI is offline. You can still use calculations.",
        provider: "The provider is unavailable. Your scenario is unchanged.",
        access: "The provider declined access.",
        truncated: "The answer was cut short. Try a shorter request.",
        timeout: "The provider timed out. Nothing changed.",
        TimeoutError: "The request timed out. Please try again.",
      } as Record<string, string>
    )[(err as Error).message] ??
      "I couldn’t validate that response. Your scenario is unchanged.",
  );
const demo = mode === "mock";
$("#status").textContent = demo
  ? "Mock"
  : mode === "offline"
    ? "Offline"
    : "AI";
$("#examples").hidden = !demo;
function node(tag: string, text: string, cls = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
function button(parent: HTMLElement, text: string, onClick: () => void) {
  const b = node("button", text);
  b.onclick = onClick;
  parent.append(b);
  return b;
}
// Derive illustrative spokes from the visible members of each active event.
// Keep them out of saved layers, undo and model context.
function exposureLinks(): Layer[] {
  if (!story || globalDark(scene)) return [];
  const links: Layer[] = [];
  for (const event of at(story).active) {
    const origin = event.place;
    if (!origin || resolve(origin).kind === "world") continue;
    const layers = scene.layers.filter((l) => l.id.startsWith(event.id + "-"));
    if (layers.some((l) => l.kind === "flow" || l.kind === "path")) continue;
    const seen = new Set([resolve(origin).name]);
    for (const layer of layers) {
      if (layer.kind === "light") continue;
      for (const ref of layer.places) {
        const place = resolve(ref);
        if (seen.has(place.name) || !["city", "country"].includes(place.kind))
          continue;
        seen.add(place.name);
        links.push({
          id: "exposure-" + links.length,
          kind: "path",
          places: [origin, ref],
          label: "Possible exposure",
          color: "white",
        });
      }
    }
  }
  return links;
}
function draw() {
  const pairs = story && !globalDark(scene) ? exposures : [];
  const pair = spotlight ? pairs.at(-1) : undefined;
  const links = exposureLinks();
  // Keep explicit and inferred links. Reuse a spoke already drawn in either direction.
  const edges = new Set<string>();
  const edge = (a: string, b: string) =>
    [resolve(a).name, resolve(b).name].sort().join("|");
  for (const l of [...scene.layers, ...links])
    if (l.kind === "path" || l.kind === "flow")
      for (let i = 1; i < l.places.length; i++)
        edges.add(edge(l.places[i - 1], l.places[i]));
  for (const places of pairs) {
    const k = edge(...places);
    if (edges.has(k)) continue;
    edges.add(k);
    links.push({
      id: "exposure-" + links.length,
      kind: "path",
      label: "Possible indirect exposure",
      places,
      color: "ice",
    });
  }
  paint(
    links.length ? { ...scene, layers: [...scene.layers, ...links] } : scene,
    pair,
  );
  renderTime();
  $("#focus").textContent = pair
    ? pair.map((ref) => resolve(ref).name).join(" ↔ ")
    : resolve(scene.camera.place).name;
  $("#layers").textContent = "Layers · " + scene.layers.length;
  $("#illustrative").textContent = globalDark(scene)
    ? "Illustration · Global darkness"
    : pair
      ? "Indirect exposure · not a route"
      : links.length
        ? "Possible exposure"
        : "Illustrative layers";
  $("#illustrative").hidden = !scene.layers.length && !links.length;
  $<HTMLButtonElement>("#undo").disabled = !stack.length;
}
function enterConversation() {
  if (!document.body.classList.contains("landing")) return;
  const canvas = $("canvas");
  const before = canvas.getBoundingClientRect();
  document.body.classList.remove("landing");
  $("#welcome").hidden = true;
  const after = canvas.getBoundingClientRect();
  const dx = before.left + before.width / 2 - after.left - after.width / 2;
  const dy = before.top + before.height / 2 - after.top - after.height / 2;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    canvas.animate(
      [
        { transform: `translate(${dx}px,${dy}px)` },
        { transform: "translate(0,0)" },
      ],
      { duration: 1120, easing: "cubic-bezier(.42,0,.58,1)" },
    );
  }
  draw();
}
function renderMessage(t: Message) {
  const row = node("article", "");
  row.append(
    node("div", t.user, "question"),
    node(
      "div",
      [
        demo ? "RIPPLE · OFFLINE MOCK" : "RIPPLE",
        t.day ? `${t.side} · Day ${t.day}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      "author",
    ),
    node("div", t.answer, "answer"),
  );
  if (t.changes.length)
    row.append(node("div", t.changes.join("  ·  "), "changes"));
  $("#thread").append(row);
}
function append(user: string, answer: string, changes: string[] = []) {
  enterConversation();
  const msg = {
    user: user.slice(0, 1600),
    answer: answer.slice(0, 3500),
    changes: changes.slice(0, 12).map((c) => c.slice(0, 128)),
    ...(story ? { day: story.day, side: story.side } : {}),
  };
  turns = [...turns.slice(-99), msg];
  renderMessage(msg);
  const sc = $("#scroll");
  sc.scrollTop = sc.scrollHeight;
  persist();
}
function cancel() {
  stop();
  active?.abort();
  active = null;
  revision++;
  notice("");
  $<HTMLButtonElement>("#send").disabled = false;
  pending = null;
  $("#proposal").hidden = true;
}
function checkpoint() {
  stack = [...stack.slice(-19), { scene, story, exposures, spotlight }];
}
function undo() {
  if (!stack.length) return;
  cancel();
  const frame = stack.pop()!;
  exposures = frame.exposures ?? [];
  spotlight = !!frame.spotlight;
  scene = frame.scene;
  story = frame.story;
  draw();
  suggest();
  append("Undo", "Restored the previous state.");
}
function update(ops: Op[]) {
  if (!ops.length) return [];
  const prev = scene,
    next = edit(scene, [], ops).scene;
  if (ops.some((op) => op.op !== "camera")) checkpoint();
  else
    stack = stack.map((f) =>
      f.story === story
        ? { ...f, scene: { ...f.scene, camera: next.camera } }
        : f,
    );
  if (ops.some((op) => op.op === "camera")) spotlight = false;
  scene = next;
  draw();
  return ops.map((o) =>
    o.op === "camera"
      ? "Focus · " + resolve(o.place).name
      : o.op === "put"
        ? (prev.layers.some((l) => l.id === o.id) ? "Updated " : "Added ") +
          o.label
        : o.op,
  );
}
function manual(op: Op, description: string) {
  cancel();
  sheet.close();
  try {
    const changes = update([op]);
    append(description, changes.join(". "));
  } catch (e) {
    fail(e);
  }
}
$("#undo").onclick = undo;
$("#home").onclick = () =>
  manual({ op: "camera", place: "Earth", zoom: 1 }, "Recenter Earth");
function dialog(title: string) {
  $("#sheet h2").textContent = title;
  contents.replaceChildren();
  if (!sheet.open) sheet.showModal();
}
$("#sheet .heading button").onclick = () => sheet.close();
$("#layers").onclick = () => {
  dialog("Earth layers");
  contents.append(
    node(
      "p",
      "Illustrative only. Links show proposed connections. City positions and country boundaries are approximate.",
    ),
  );
  if (!scene.layers.length && !scene.hidden.length)
    contents.append(
      node("p", "No layers yet. Ask to highlight a region or connect cities."),
    );
  for (const layer of [...scene.layers, ...scene.hidden]) {
    const hidden = scene.hidden.includes(layer);
    const row = node("div", "", "layer");
    row.dataset.id = layer.id;
    row.append(
      node("strong", layer.label),
      node(
        "small",
        (hidden ? "Hidden · " : "") +
          layer.kind +
          " · " +
          layer.places.join(" → "),
      ),
    );
    if (!hidden)
      button(row, "Focus", () =>
        manual(
          {
            op: "camera",
            place: layer.places[0],
            zoom: layer.kind === "area" ? 1.35 : 1.9,
          },
          "Focus " + layer.places[0],
        ),
      );
    const op = hidden ? "restore" : "remove";
    button(row, hidden ? "Restore" : "Remove", () =>
      manual({ op, id: layer.id }, op + " " + layer.label),
    );
    contents.append(row);
  }
};
$("#new").onclick = $("#brand").onclick = () => {
  cancel();
  persist();
  exposures = [];
  spotlight = false;
  scene = empty();
  story = null;
  turns = [];
  stack = [];
  id = crypto.randomUUID();
  input.value = "";
  $("#thread").replaceChildren();
  $("#suggestions").replaceChildren();
  $("#welcome").hidden = false;
  $("canvas")
    .getAnimations()
    .forEach((a) => a.cancel());
  document.body.classList.add("landing");
  draw();
};
$("#tools").onclick = () => {
  dialog("Calculations");
  contents.append(
    node(
      "p",
      "Choose a supported calculation. Your current Earth stays intact.",
    ),
  );
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Model");
  select.add(new Option("Suez Canal closure", "suez"));
  select.add(new Option("Nigerian oil export halt", "oil"));
  const days = document.createElement("input");
  days.type = "number";
  days.min = "1";
  days.max = "365";
  days.value = "30";
  days.required = true;
  days.setAttribute("aria-label", "Days");
  contents.append(select, node("label", "Duration in days"), days);
  button(contents, "Preview calculation", () => {
    if (!days.reportValidity()) return;
    cancel();
    sheet.close();
    offerCalculation({
      scenario: select.value as Tool["scenario"],
      days: +days.value,
    });
  });
};
$("#examples").onclick = async () => {
  dialog("Offline examples");
  contents.append(
    node(
      "p",
      "This preview uses recorded sample replies. Choose the prompts in order to try the conversation.",
    ),
  );
  for (const text of await fetch("/api/examples").then((r) => r.json()))
    button(contents, text, () => {
      sheet.close();
      input.value = text;
      input.focus();
    });
};
input.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $<HTMLFormElement>("form").requestSubmit();
  }
};
// One timeline, with a read-only cursor and an explicit commit boundary.
function stop() {
  clearInterval(timer);
  timer = 0;
  $("#play").textContent = "▶";
  $("#play").setAttribute("aria-label", "Play");
}
function renderTime() {
  const s = story;
  document.body.classList.toggle("timed", !!s);
  $("#timeline").hidden = $("#now").hidden = !s;
  $("#fit").hidden = !s && !scene.layers.length && scene.camera.zoom <= 1;
  $("#fit").textContent = scene.camera.zoom <= 1 ? "Focus" : "See links";
  caption.textContent = "";
  if (!s) return;
  const { active: items } = at(s),
    last = items.at(-1);
  $("#day").textContent = `Day ${s.day}`;
  $("#end").textContent = `/ ${s.duration}`;
  const slider = $<HTMLInputElement>("#slider");
  slider.max = String(s.duration);
  slider.value = String(s.day);
  $("#eventlist").textContent =
    `${s.side === "alternative" ? "Alternative" : "Original"} · ${last?.title ?? "Before the first event"}${items.length > 1 ? " +" + (items.length - 1) : ""}  ↗`;
  const text =
    calculation(s) ||
    "Possible · " + (last?.reason ?? "No active changes on this day.");
  $("#outcome").textContent = text;
  $("#switch").hidden = $("#compare").hidden = !s.fork;
  $("#fork").hidden = !!s.fork;
  $("#switch").textContent = s.side === "original" ? "Alternative" : "Original";
  $("#ticks").replaceChildren();
  for (const day of new Set([
    ...s[s.side].map((e) => e.day),
    ...(s.fork ? [s.fork] : []),
  ])) {
    const tick = node("i", "", s.fork === day ? "split" : "");
    tick.title = `Day ${day}`;
    tick.style.left = `${(100 * (day - 1)) / Math.max(1, s.duration - 1)}%`;
    $("#ticks").append(tick);
  }
  if (document.body.classList.contains("full"))
    caption.textContent = fmt(s) + " · " + text;
}
function install(s: Story) {
  const view = at(s);
  story = s;
  exposures = [];
  spotlight = false;
  scene = view.scene;
  draw();
  persist();
}
function navigate(day: number) {
  if (!story) return;
  cancel();
  install(seek(story, day));
  suggest();
}
$("#slider").oninput = (e) => navigate(+(e.target as HTMLInputElement).value);
function play(replay = false) {
  if (!story) return;
  if (timer && !replay) {
    stop();
    return;
  }
  cancel();
  if (replay || story.day === story.duration) install(seek(story, 1));
  $("#play").textContent = "Ⅱ";
  $("#play").setAttribute("aria-label", "Pause");
  timer = window.setInterval(
    () => {
      if (!story || story.day >= story.duration) {
        stop();
        return;
      }
      install(seek(story, story.day + 1));
      if (story.day === story.duration) stop();
    },
    Math.max(135, Math.min(850, 18000 / story.duration)),
  );
}
$("#play").onclick = () => play();
$("#replay").onclick = () => play(true);
function switchTo(side: Side) {
  if (!story?.fork) return;
  cancel();
  sheet.close();
  install({ ...story, side });
  suggest();
}
$("#switch").onclick = () =>
  switchTo(story?.side === "alternative" ? "original" : "alternative");
function compare() {
  if (!story?.fork) return;
  cancel();
  dialog("Compare futures");
  contents.append(
    node(
      "p",
      `Day ${story.day} · shared history before day ${story.fork}. The alternative starts with the events present at the fork, not later additions.`,
    ),
  );
  for (const side of ["original", "alternative"] as const) {
    const section = node("section", "", "future");
    section.append(
      node("strong", side === "original" ? "Original" : "Alternative"),
    );
    const value = calculation(story, side);
    if (value) section.append(node("p", value));
    for (const e of at(story, side).active)
      section.append(node("p", `Day ${e.day} · ${e.title}\n${e.reason}`));
    button(section, "Show " + side, () => switchTo(side));
    contents.append(section);
  }
}
$("#compare").onclick = compare;
$("#eventlist").onclick = () => {
  if (!story) return;
  stop();
  dialog("Timeline · " + fmt(story));
  contents.append(
    node(
      "p",
      "Changes on the selected path. Effects are illustrative, not dated predictions.",
    ),
  );
  for (const event of story[story.side])
    button(contents, `Day ${event.day} · ${event.title}`, () => {
      sheet.close();
      navigate(event.day);
    });
  if (story.model) {
    const source = node(
      "a",
      story.model === "oil"
        ? "US EIA · 2024 exports ↗"
        : "Port of Rotterdam · sailing distances ↗",
    ) as HTMLAnchorElement;
    source.href = story.model === "oil" ? oilSource : evidence.sca.url;
    source.target = "_blank";
    source.rel = "noopener";
    contents.append(
      node(
        "p",
        story.model === "oil"
          ? "Historic rate × halted days. Production is not exports."
          : "One departure per day. Sailing days = nautical miles ÷ 15 knots ÷ 24. No catch-up, queues or alternate routes. Ships already sailing stay on their planned routes.",
      ),
      source,
    );
  }
};
$("#fit").onclick = () => {
  cancel();
  spotlight = false;
  const place =
    (story && at(story).active.at(-1)?.place) ||
    scene.layers.find((l) => l.kind === "flow" || l.kind === "path")
      ?.places[0] ||
    scene.camera.place;
  scene = {
    ...scene,
    camera: { place, zoom: scene.camera.zoom <= 1 ? 1.85 : 0.93 },
  };
  draw();
  persist();
};
function offer(next: Story, label: string) {
  enterConversation();
  pending = { next, label, version: revision };
  $("#proposal p").textContent = label;
  $("#proposal").hidden = false;
  $("#suggestions").replaceChildren();
}
$("#dismiss").onclick = () => {
  cancel();
  suggest();
  notice("Dismissed. No events changed.");
};
$("#apply").onclick = () => {
  if (!pending || pending.version !== revision) return;
  const { next, label } = pending;
  cancel();
  checkpoint();
  install(next);
  suggest();
  append(
    "Apply to simulation",
    `${fmt(next)} · ${label.split("\n")[0]}\n${calculation(next) || at(next).active.at(-1)?.reason || "Timeline updated."}`,
  );
};
$("#fork").onclick = () => {
  if (!story) return;
  cancel();
  offer(
    forkAt(story),
    `Branch at day ${story.day}. Your original future stays intact. Later events are not copied.`,
  );
};
import { oilSource, oilSnapshot, barrels, markets } from "./oil.ts";
import { evidence } from "./evidence.ts";
function offerCalculation(tool: Tool) {
  const oil = tool.scenario === "oil",
    place = oil ? "NG" : "Suez Canal";
  const title = oil ? "Nigerian export halt" : "Suez closure";
  const reason = oil
    ? "Full halt to crude and condensate exports at the 2024 EIA rate. This does not model lost production."
    : "One hypothetical daily Singapore–Rotterdam sailing. Ships retain their departure routes.";
  const ops: Op[] = [
    { op: "camera", place, zoom: 1.5 },
    { op: "put", kind: "marker", places: [place], id: "origin", label: title },
  ];
  if (oil)
    ops.push({
      op: "put",
      kind: "area",
      id: "importers",
      label: "Selected buyers",
      places: ["ES", "FR", "IN"],
      color: "ice",
    });
  else
    ops.push({
      op: "put",
      kind: "marker",
      id: "detour",
      label: "Detour",
      places: ["Cape of Good Hope"],
    });
  let next = begin(tool.days, scene, tool.scenario);
  try {
    next = commit(next, { title, place, reason, ops });
  } catch {
    next = commit(next, { title, place, reason, ops: [] });
  }
  offer(
    next,
    `${title} · ${tool.days} days${story ? " · replaces the active timeline (undo available)" : ""}\n${reason}`,
  );
}
function suggest(values: string[] = []) {
  const row = $("#suggestions");
  row.replaceChildren();
  const defaults = story
    ? [
        story.fork ? "Compare futures" : "What could happen next?",
        `Take me to day ${Math.min(story.duration, story.day + Math.max(1, Math.floor(story.duration / 3)))}`,
        story.model === "oil"
          ? "Resume exports today"
          : story.model === "suez"
            ? "Reopen Suez"
            : "Who else could be affected?",
      ]
    : ["What changes next?", "Show the connections"];
  for (const value of (values.length ? values : defaults).slice(0, 3))
    button(row, value, () => {
      input.value = value;
      input.focus();
    });
}
// Only this tab's user-facing state is stored. No provider configuration or raw replies.
const storageKey = "ripple.earth.v1";
function library(): Save[] {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function persist() {
  if (!turns.length && !story) return;
  const item = {
    id,
    story,
    turns,
    scene,
    stack,
    exposures,
    spotlight,
    updated: Date.now(),
  };
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(
        [item, ...library().filter((v) => v.id !== id)].slice(0, 12),
      ),
    );
  } catch {
    notice("Browser storage is full. Download your scenario before closing.");
  }
}
function load(data: Save) {
  const checked = data.story ? restore(share(data.story)) : null;
  checkEarth(data.scene);
  cancel();
  id = data.id;
  story = checked;
  exposures = data.exposures ?? [];
  spotlight = !!data.spotlight;
  scene = data.scene;
  turns = data.turns;
  stack = data.stack;
  sheet.close();
  input.value = "";
  $("#thread").replaceChildren();
  enterConversation();
  turns.forEach(renderMessage);
  draw();
  suggest();
  $("#scroll").scrollTop = $("#scroll").scrollHeight;
  persist();
}
$("#library").onclick = () => {
  stop();
  dialog("Saved on this browser");
  contents.append(
    node(
      "p",
      "Up to 12 recent conversations are stored only in this browser. Reopening one does not call AI.",
    ),
  );
  for (const item of library()) {
    const row = node("section", "", "saved");
    row.append(
      node("strong", item.turns[0]?.user.slice(0, 85) || "Imported scenario"),
      node(
        "p",
        new Date(item.updated).toLocaleString() +
          (item.story ? " · " + fmt(item.story) : ""),
      ),
    );
    button(row, "Open", () => {
      try {
        load(item);
      } catch (e) {
        sheet.close();
        fail(e);
      }
    });
    button(row, "Delete", () => {
      if (!confirm("Delete this locally saved conversation?")) return;
      localStorage.setItem(
        storageKey,
        JSON.stringify(library().filter((v) => v.id !== item.id)),
      );
      row.remove();
      if (item.id === id) {
        turns = [];
        story = null;
        $("#new").click();
      }
    });
    contents.append(row);
  }
  button(contents, "Import scenario…", () => $("#upload").click());
};
function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function exportScenario() {
  const packet = share(story ?? begin(1, scene));
  restore(packet);
  const json = JSON.stringify(packet, null, 2);
  if (
    /(?:bearer\s|(?:api[_ -]?key|password|secret|token)\s*[:=]|\b(?:fw|sk)[-_][a-z0-9_-]{10,}|[a-z0-9_-]{48,})/i.test(
      json,
    )
  ) {
    notice("Remove sensitive-looking content before sharing.");
    sheet.close();
    return;
  }
  download(
    new Blob([json], { type: "application/json" }),
    "ripple-scenario.json",
  );
}
$<HTMLInputElement>("#upload").onchange = async (e) => {
  const field = e.target as HTMLInputElement,
    file = field.files?.[0];
  if (!file) return;
  field.value = "";
  try {
    if (file.size > 500000) throw Error();
    const next = restore(JSON.parse(await file.text()));
    load({
      id: crypto.randomUUID(),
      story: next,
      scene: at(next).scene,
      turns: [],
      stack: [],
      updated: Date.now(),
    });
    append(
      "Imported scenario",
      "Local scenario loaded. No AI request was made.",
    );
  } catch {
    sheet.close();
    notice("That is not a valid RIPPLE scenario. Nothing changed.");
  }
};
function snapshot() {
  sheet.close();
  const source = $<HTMLCanvasElement>("canvas"),
    output = document.createElement("canvas");
  output.width = source.width;
  output.height = source.height + 126;
  const g = output.getContext("2d")!;
  g.fillStyle = "#07090c";
  g.fillRect(0, 0, output.width, output.height);
  g.drawImage(source, 0, 0);
  g.fillStyle = "white";
  g.font = "600 22px sans-serif";
  g.fillText(
    "RIPPLE   /   " + (story ? fmt(story) : "Earth"),
    18,
    source.height + 36,
    source.width - 36,
  );
  g.font = "16px sans-serif";
  g.fillText(
    $("#eventlist").textContent && story
      ? $("#eventlist").textContent!
      : "Illustrative Earth",
    18,
    source.height + 68,
    source.width - 36,
  );
  g.fillText(
    story
      ? calculation(story) || "Hypothetical · not a forecast"
      : "Illustration",
    18,
    source.height + 100,
    source.width - 36,
  );
  output.toBlob((blob) => {
    if (blob) download(blob, "ripple-earth.png");
  });
}
$("#menu").onclick = () => {
  stop();
  dialog("Share & present");
  contents.append(
    node(
      "p",
      "Files stay local. Share only after reviewing the event descriptions and layer labels. The scenario file excludes chat messages, saved history and account settings.",
    ),
  );
  button(contents, "Download scenario · JSON", exportScenario);
  button(contents, "Import scenario…", () => $("#upload").click());
  button(contents, "Save globe image · PNG", snapshot);
  button(
    contents,
    document.body.classList.contains("full")
      ? "Exit presentation"
      : "Present fullscreen",
    async () => {
      sheet.close();
      if (document.body.classList.toggle("full")) {
        try {
          await document.documentElement.requestFullscreen();
        } catch {}
      } else if (document.fullscreenElement) await document.exitFullscreen();
      draw();
    },
  );
};
document.onfullscreenchange = () => {
  if (!document.fullscreenElement) {
    document.body.classList.remove("full");
    draw();
  }
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.fullscreenElement)
    document.body.classList.remove("full");
});

function changeProposal(base: Story, change: Change, branch: boolean) {
  const fork =
    branch ||
    base[base.side].some((e) => e.day > base.day) ||
    (!!base.fork && base.day <= base.fork && base.side === "original");
  let next: Story;
  try {
    next = commit(base, change, fork);
  } catch {
    next = commit(base, { ...change, ops: [] }, fork);
    notice(
      "The map is full or an illustration was invalid. Only the event will be added.",
    );
  }
  const scope = fork
    ? `New branch${base.fork ? " (replaces the previous alternative)" : ""} · original preserved`
    : base.side === "original"
      ? "Add to original"
      : "Add to alternative";
  offer(
    next,
    `${scope} · Day ${base.day} · ${change.title}\n${change.reason}${change.until ? ` Through day ${change.until}.` : ""}`,
  );
}
function numerical(prompt: string, base: Story, branch: boolean) {
  if (!base.model) return false;
  const a = parse(prompt, "run", base.model, base.model, base.day);
  const events = entries(base).flatMap((e) =>
    e.tool && e.tool !== "resume" ? [e.tool] : [],
  );
  const reopen = entries(base).find((e) => e.tool === "resume")?.day ?? null;
  if (a.kind === "outlook") {
    install(base);
    append(
      prompt,
      outlook(
        {
          ...start(base.duration, base.model),
          day: base.day,
          events,
          reopen,
          branch: "alternative",
        },
        a.days,
      ),
    );
    return true;
  }
  if (
    base.model === "oil" &&
    a.kind === "country" &&
    markets.includes(a.country as any)
  ) {
    const r = oilSnapshot(
      base.day,
      reopen,
      a.country as (typeof markets)[number],
    );
    install(base);
    update([{ op: "camera", place: a.country, zoom: 1.8 }]);
    append(
      prompt,
      `${a.country} · ${barrels(r.rate)} barrels/day × ${r.halted} days ≈ ${barrels(r.gap)} barrels not shipped. EIA 2024 baseline, not a forecast.`,
    );
    return true;
  }
  if (base.model === "oil" && a.kind === "reopen") {
    if (reopen) throw Error("timeline");
    changeProposal(
      base,
      {
        title: "Resume Nigerian exports",
        reason:
          "Shipments resume before today’s departure. Earlier gaps remain.",
        place: "NG",
        tool: "resume",
        ops: [{ op: "camera", place: "NG", zoom: 1.7 }],
      },
      !base.fork || branch,
    );
    return true;
  }
  if (base.model === "suez") {
    const change = corridorIntent(prompt, {
      ...base,
      scenario: "suez",
      events,
      branch: base.side,
    });
    if (change) {
      if (change.kind !== "preview") {
        append(prompt, change.message);
        return true;
      }
      const e = change.event,
        place = e.route === "Cape" ? "Cape of Good Hope" : "Suez Canal",
        closed = availability(base.day, [...events, e]).blocked;
      const reason =
        (closed.length === 2
          ? "No modeled path for new departures. No ETA. "
          : `Available: ${closed.includes("Suez") ? "Cape" : "Suez"}. `) +
        "Ships already sailing retain their routes. No automatic catch-up.";
      changeProposal(
        base,
        {
          title: `${e.closed ? "Close" : "Reopen"} ${e.route}`,
          place,
          reason,
          tool: e,
          until: e.end,
          ops: [
            { op: "camera", place: "Africa", zoom: 1 },
            {
              op: "put",
              id: "change",
              kind: "marker",
              label: e.closed ? "Closed" : "Open",
              places: [place],
              color: "gold",
            },
          ],
        },
        !base.fork || branch,
      );
      return true;
    }
  }
  return false;
}
const form = $<HTMLFormElement>("form");
input.oninput = () => {
  if (active) cancel();
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const prompt = input.value.trim();
  if (!prompt || active) return;
  cancel();
  const q = prompt.toLowerCase().replace(/[.?!]+$/, "");
  const take = () => {
    if (input.value.trim() === prompt) input.value = "";
    input.blur();
  };
  try {
    if (/^undo(?: that| last change)?$/.test(q)) {
      take();
      undo();
      return;
    }
    if (
      story?.fork &&
      /^(?:compare(?: futures| both| branches)?|show both futures)$/.test(q)
    ) {
      take();
      compare();
      return;
    }
    if (
      story?.fork &&
      /^(?:switch to |show )(?:the )?(original|alternative)$/.test(q)
    ) {
      take();
      switchTo(q.endsWith("original") ? "original" : "alternative");
      return;
    }
    const nav = story
      ? prepare(prompt, story.day, story.duration)
      : { day: 1, branch: false };
    const base = story ? seek(story, nav.day) : null,
      changedDay = !!base && base.day !== story?.day;
    const pair = base
      ? countryImpact(
          prompt,
          at(base).active,
          changedDay ? at(base).scene : scene,
        )
      : null;
    function illustrate([origin, target]: ExposurePair) {
      if (changedDay) install(base!);
      exposures = [
        ...exposures.filter(([a, b]) => a !== origin || b !== target).slice(-7),
        [origin, target],
      ];
      spotlight = true;
      scene = { ...scene, camera: { place: target, zoom: 0.94 } };
      draw();
    }
    if (
      pair &&
      base?.model === "oil" &&
      parse(prompt, "run", "oil", "oil", base.day).kind === "country"
    ) {
      const market = markets.find((m) => resolve(m) === resolve(pair[1]));
      if (market) {
        const resume =
          entries(base).find((e) => e.tool === "resume")?.day ?? null;
        const r = oilSnapshot(base.day, resume, market);
        illustrate(pair);
        append(
          prompt,
          `${market} · ${barrels(r.rate)} barrels/day × ${r.halted} days ≈ ${barrels(r.gap)} barrels not shipped. EIA 2024 baseline, not a forecast.`,
          ["Illustrative exposure, not a shipping route"],
        );
        take();
        return;
      }
    }
    if (!pair && base && numerical(prompt, base, nav.branch)) {
      take();
      return;
    }
    const requested = parse(prompt, "home");
    if (requested.kind === "run") {
      offerCalculation({ scenario: requested.scenario, days: requested.days });
      take();
      return;
    }
    if (
      base &&
      /^(?:(?:go|take me|jump|move|skip) to |show )?day \d+$/.test(
        numberWords(q),
      ) &&
      changedDay
    ) {
      navigate(base.day);
      take();
      return;
    }
    if (mode === "offline") {
      if (pair) {
        illustrate(pair);
        append(
          prompt,
          `Possible indirect exposure to ${resolve(pair[0]).name} is shown for ${resolve(pair[1]).name}. AI is offline; this link is illustrative, not evidence of a shipping route.`,
        );
        take();
        return;
      }
      if (base && changedDay) {
        install(base);
        append(prompt, $("#outcome").textContent!);
        take();
        return;
      }
      notice(
        "AI is offline. Calculations and saved timelines are still available.",
      );
      return;
    }
    const job = new AbortController();
    active = job;
    const token = revision;
    const context = {
      prompt,
      scene: changedDay ? at(base!).scene : scene,
      history: turns
        .filter(
          (t) =>
            !t.day ||
            !base ||
            (t.day <= base.day &&
              (t.side === base.side || (!!base.fork && t.day < base.fork))),
        )
        .slice(-10)
        .map(({ user, answer, changes }) => ({ user, answer, changes })),
      canUndo: stack.length > 0,
      timeline: base ? summary(base) : null,
    };
    notice("Thinking…");
    $<HTMLButtonElement>("#send").disabled = true;
    input.blur();
    try {
      const r = await fetch("/api/earth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(context),
        signal: AbortSignal.any([job.signal, AbortSignal.timeout(39000)]),
      });
      if (r.status === 429) {
        const details = await r.json().catch(() => null);
        throw Error(details?.error === "burst" ? "burst" : "hourly");
      }
      const raw = await r.json();
      if (active !== job || token !== revision) return;
      if (!r.ok) throw Error(raw.error);
      const { answer, ops, simulation } = validateReply(context, {
        answer: raw.answer,
        ops: raw.ops,
        simulation: raw.simulation,
      });
      notice("");
      const changes: string[] = [];
      if (pair) {
        illustrate(pair);
        changes.push(
          "Illustration · possible indirect exposure, not a shipping route",
        );
      } else if (simulation) {
        offerCalculation(simulation);
        changes.push("Calculation proposed");
      } else if (raw.event) {
        const change: Change = { ...raw.event, ops };
        if (change.tool) throw Error("timeline");
        if (!base) {
          const initial = begin(span(prompt)?.days ?? 30, scene);
          const next = commit(initial, change);
          checkpoint();
          install(next);
          changes.push("Illustrative timeline · " + next.duration + " days");
        } else {
          changeProposal(base, change, nav.branch);
          changes.push("Preview only · not applied");
        }
      } else {
        if (changedDay) install(base!);
        if (ops[0]?.op === "undo") {
          undo();
          take();
          return;
        }
        changes.push(...update(ops));
        if (changedDay) changes.unshift("Moved to day " + base!.day);
      }
      if (raw.note) changes.push(raw.note);
      // Never repeat a model's claim to have committed an unapproved change.
      const explanation =
        !pair && raw.event && base
          ? `Proposed · ${raw.event.title}\n${raw.event.reason}`
          : answer;
      append(prompt, explanation, changes);
      take();
      if (!pending) suggest(raw.suggestions);
    } finally {
      if (active === job) {
        active = null;
        $<HTMLButtonElement>("#send").disabled = false;
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") fail(err);
  }
};
const saved = library()[0];
if (saved) {
  try {
    load(saved);
  } catch {
    draw();
    notice("Saved session could not be opened.");
  }
} else draw();
