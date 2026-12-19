import { earthReply } from "./earth-wire.mjs";
import { checkInput, empty, applyOps, resolve } from "./public/canvas.ts";
import { span } from "./public/projection.ts";
import { storyInput, validateChange } from "./public/story.ts";

export function directorInput(body) {
  const { timeline, ...rest } = body;
  checkInput(rest);
  if (timeline !== null) storyInput(timeline);
  return { ...rest, timeline };
}
// Model output is a proposal. The browser owns the cursor, edit history and arithmetic.
export function direct(input, raw) {
  if (!raw || typeof raw.answer !== "string" || !raw.answer.trim())
    throw Error("answer");
  const { timeline, prompt } = input;
  const period = span(prompt),
    duration = timeline?.duration ?? period?.days ?? 30;
  const reply = {
    answer: raw.answer.trim().slice(0, 3450),
    ops: [],
    suggestions: [],
    duration,
  };
  if (Array.isArray(raw.suggestions))
    reply.suggestions = raw.suggestions
      .filter(
        (v) =>
          typeof v === "string" &&
          v.length <= 68 &&
          v.trim() &&
          !/[<>\n]/.test(v),
      )
      .slice(0, 3);
  if (raw.simulation) {
    try {
      const proposal = earthReply(input, {
        answer: raw.answer,
        simulation: raw.simulation,
      });
      return { ...reply, ...proposal };
    } catch {
      reply.note = "Calculation unavailable. Check the model and duration.";
      return reply;
    }
  }
  if (raw.event) {
    try {
      const { title, reason, place, ends } = raw.event;
      if (
        Object.keys(raw.event).some(
          (k) => !["title", "reason", "place", "ends"].includes(k),
        )
      )
        throw Error();
      if (ends && !timeline?.active.some((e) => e.id === ends)) throw Error();
      const event = { title, reason, ...(ends ? { ends } : {}) };
      if (place)
        try {
          resolve(place);
          event.place = place;
        } catch {
          reply.note = "The map location was unclear.";
        }
      validateChange({ ...event, ops: [] }, timeline?.day ?? 1, duration, null);
      reply.event = event;
      if (timeline && period)
        reply.event.until = Math.min(duration, timeline.day + period.days - 1);
      if (!timeline && !period)
        reply.note = "Illustrative 30-day window. No onset date is predicted.";
      if (period?.unit === "month") reply.note = "Assumes 30 days per month.";
    } catch {
      reply.note =
        "I could not validate that event. The scenario is unchanged.";
      return reply;
    }
  }
  if (raw.ops !== undefined) {
    if (
      !Array.isArray(raw.ops) ||
      raw.ops.some(
        (o) => !["put", "camera", "remove", "restore", "undo"].includes(o?.op),
      )
    )
      throw Error("operation");
    try {
      if (reply.event) {
        const ops = raw.ops
          .filter((o) => ["camera", "put"].includes(o.op))
          .map((o, i) => (o.op === "put" ? { ...o, id: "asset-" + i } : o));
        applyOps(empty(), ops);
        reply.ops = ops;
      } else {
        const visual = earthReply(input, { answer: raw.answer, ops: raw.ops });
        reply.answer = visual.answer;
        reply.ops = visual.ops;
      }
    } catch {
      reply.note =
        "Some map details could not be drawn. The explanation is still available.";
      if (reply.event) {
        for (const op of raw.ops.slice(0, 12))
          if (["put", "camera"].includes(op.op))
            try {
              applyOps(empty(), [...reply.ops, op]);
              reply.ops.push(op);
            } catch {}
      }
    }
  }
  if (reply.event?.place && !reply.ops.some((o) => o.op === "put")) {
    const marker = {
      op: "put",
      id: "source",
      places: [reply.event.place],
      kind: "marker",
      label: reply.event.title.slice(0, 44),
      color: "white",
    };
    try {
      applyOps(empty(), [...reply.ops, marker]);
      reply.ops.push(marker);
    } catch {}
  }
  return reply;
}
