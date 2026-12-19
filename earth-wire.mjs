import { span } from "./public/projection.ts";
import { applyOps, validateReply } from "./public/canvas.ts";

// Repair formatting only. Never extract a nested object or complete a partial edit.
export function decodeEarth(content, cut) {
  if (cut) throw Error("Reply exceeded token limit");
  if (
    Array.isArray(content) &&
    content.every((p) => p?.type === "text" && typeof p.text === "string")
  )
    content = content.map((p) => p.text).join("");
  if (typeof content !== "string" || !content.trim())
    throw Error("Missing reply");
  if (content.length > 65536) throw Error("Invalid JSON reply");
  const body = content
    .trim()
    .replace(/^<think>[\s\S]*?<\/think>\s*/i, "")
    .replace(
      /^(?:here(?:'s| is) (?:the |your )?(?:json|response)(?: response)?:\s*)?/i,
      "",
    )
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  try {
    return JSON.parse(body);
  } catch {}
  let quoted = false,
    fixed = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted && ch === "\\") {
      fixed += ch + body[++i];
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (quoted && /[\r\n\t]/.test(ch)) {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      fixed += ch === "\t" ? "\\t" : "\\n";
    } else if (!quoted && ch === ",") {
      let j = i + 1;
      while (j < body.length && /\s/.test(body[j])) j++;
      if (body[j] !== "]" && body[j] !== "}") fixed += ch;
    } else fixed += ch;
  }
  try {
    return JSON.parse(fixed);
  } catch {
    throw Error("Invalid JSON reply");
  }
}

export function earthReply(input, raw) {
  if (typeof raw?.answer === "string") {
    const text = raw.answer.trim().replace(/\r\n?/g, "\n").replace(/\t/g, " ");
    raw = {...raw, answer: text.length > 3500 ? text.slice(0,3460) + "… (answer shortened)" : text};
  }
  if (raw?.simulation === undefined) {
    try {
      return validateReply(input, raw);
    } catch (error) {
      // Unusable styling must never erase a useful answer or partly change a scene.
      if (error.message !== "layer") throw error;
      const ops = raw.ops.map(op => {
        if (op?.op !== "put") return op;
        const clean = {...op};
        delete clean.color;
        if (typeof clean.label === "string" && clean.label.length > 48 &&
            !/[<>\p{Cc}]/u.test(clean.label))
          clean.label = clean.label.slice(0, 47) + "…";
        return clean;
      });
      try {
        return validateReply(input, {...raw, ops});
      } catch (retry) {
        if (retry.message !== "layer") throw retry;
        // On a fresh canvas, independent illustrations can stand on their own.
        const standalone = !input.scene.layers.length && !input.scene.hidden.length &&
          ops.every(op => ["camera","put"].includes(op?.op)) &&
          new Set(ops.filter(op=>op.op==="put").map(op=>op.id)).size === ops.filter(op=>op.op==="put").length;
        const valid = standalone ? ops.filter(op => {
          try { applyOps(input.scene, [op]); return true; }
          catch { return false; }
        }) : [];
        const retained = valid.some(op=>op.op==="put") ? valid : [];
        const note = retained.length
          ? "Partial map — some illustrations could not be validated.\n\n"
          : "Map unchanged — the requested illustration could not be validated.\n\n";
        return validateReply(input, {answer: note + raw.answer.slice(0,3500-note.length),ops:retained});
      }
    }
  }
  // Validate redundant drawing instructions in isolation, then discard them.
  // Undo, removal and restoration cannot be combined with a proposal.
  if (raw.ops !== undefined) {
    applyOps(input.scene, raw.ops);
    if (raw.ops.some((o) => !["camera", "put"].includes(o.op)))
      throw Error("simulation");
  }
  const reply = validateReply(input, { ...raw, answer: "Preview", ops: [] });
  const { scenario, days } = reply.simulation;
  const duration = span(input.prompt);
  if (duration && duration.days !== days) throw Error("simulation");
  const approximation =
    duration?.unit === "month" ? " This assumes 30 days per month." : "";
  const assumption =
    scenario === "suez"
      ? "a full Suez Canal closure with one daily service diverted via the Cape"
      : "an immediate halt to all Nigerian crude and condensate exports using the 2024 EIA baseline. A production stop alone does not imply this";
  reply.answer = `This ${days}-day proposal assumes ${assumption}.${approximation} Nothing has changed yet. Choose Apply to simulation to open the calculation.`;
  return reply;
}
