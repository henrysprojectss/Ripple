import { binaryLand, project, rad, type Camera, type Point } from "./atlas.ts";
import { codes } from "./earth-data.ts";
import { resolve, palette, type Earth, type Layer } from "./canvas.ts";

export function arc(a: Point, b: Point): Point[] {
  const vector = ([x, y]: Point) => [
    Math.cos(y * rad) * Math.cos(x * rad),
    Math.cos(y * rad) * Math.sin(x * rad),
    Math.sin(y * rad),
  ];
  const u = vector(a),
    v = vector(b);
  const angle = Math.acos(
    Math.min(
      1,
      Math.max(
        -1,
        u.reduce((sum, n, i) => sum + n * v[i], 0),
      ),
    ),
  );
  return Array.from({ length: 81 }, (_, i) => {
    const t = i / 80;
    const [x, y, z] = u.map(
      (n, j) => n * Math.sin((1 - t) * angle) + v[j] * Math.sin(t * angle),
    );
    return [
      Math.atan2(y, x) / rad,
      Math.atan2(z, Math.hypot(x, y)) / rad,
    ] as Point;
  });
}
export function painter(canvas: HTMLCanvasElement, land: Point[]) {
  const ctx = canvas.getContext("2d")!,
    dots = binaryLand(land, true);
  if (codes.length !== dots.length * 2) throw Error("Land data mismatch");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sprites = new Map<string, HTMLCanvasElement[]>();
  function glyph(color: string) {
    if (!sprites.has(color))
      sprites.set(
        color,
        [0, 1].map((n) => {
          const bit = document.createElement("canvas");
          bit.width = 24;
          bit.height = 36;
          const pen = bit.getContext("2d")!;
          pen.font = "600 32px Menlo, monospace";
          pen.textAlign = "center";
          pen.fillStyle = color;
          pen.fillText(String(n), 12, 29);
          return bit;
        }),
      );
    return sprites.get(color)!;
  }
  // Thin both axes of the same geodetic lattice at phone scale.
  const lattice = dots.map(({ u, v, z }) => ({
    row: Math.round(Math.asin(v) / rad),
    col: Math.round((Math.atan2(u, z) / rad) * Math.hypot(u, z)),
  }));
  // Look for land cells beside open water in the original one-degree lattice.
  const occupied = new Set(lattice.map(({ row, col }) => row * 1000 + col));
  const coast = lattice.map(({ row, col }) =>
    [1, -1, 1000, -1000].some((d) => !occupied.has(row * 1000 + col + d)),
  );
  let current: Camera,
    from: Camera | undefined,
    start = 0,
    state: Earth;
  let exposure = 1,
    animated = false,
    dirty = true;
  let paint: { bits: HTMLCanvasElement[]; level: number }[] = [];
  let paths: { points: Point[]; layer: Layer }[] = [],
    pins: { p: Point; name: string; layer: Layer }[] = [];
  const longitude = document.getElementById("longitude");
  let landing = false,
    spin = 0;
  let yaw = 0,
    tilt = 0,
    drag: { id: number; x: number; y: number } | null = null;
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || !canvas.classList.contains("drag"))
      return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  canvas.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw -= (e.clientX - drag.x) * 0.35;
    const lat = (center ?? resolve(state.camera.place).p)[1];
    tilt = Math.max(
      -85 - lat,
      Math.min(85 - lat, tilt + (e.clientY - drag.y) * 0.35),
    );
    drag.x = e.clientX;
    drag.y = e.clientY;
    dirty = true;
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  let center: Point | undefined;
  function update(next: Earth, pair?: [string, string]) {
    const previous = center;
    const ends = pair?.map((ref) => resolve(ref));
    center = ends ? arc(ends[0].p, ends[1].p)[40] : undefined;
    const movable =
      next.camera.zoom <= 1 && !document.body.classList.contains("landing");
    canvas.classList.toggle("drag", movable);
    if (
      center ||
      previous ||
      !movable ||
      state?.camera.place !== next.camera.place
    ) {
      drag = null;
      yaw = tilt = 0;
    }
    const home = document.body.classList.contains("landing");
    if (
      !state ||
      center ||
      previous ||
      home !== landing ||
      state.camera.place !== next.camera.place ||
      state.camera.zoom !== next.camera.zoom
    ) {
      from = current;
      start = performance.now();
    }
    if (home && !landing) spin = 0;
    landing = home;
    state = next;
    dirty = true;
    paths = [];
    pins = [];
    exposure = 1;
    animated = false;
    const style = new Map<string, { color?: string; level?: number }>();
    let highlight = false;
    for (const l of state.layers) {
      const locations = l.places.map(resolve);
      if (l.kind === "area" || l.kind === "light") {
        for (const p of locations) {
          if (p.kind === "world" && l.kind === "light") {
            exposure = l.level!;
            continue;
          }
          for (const code of p.kind === "world"
            ? new Set(dots.map((_, i) => codes.slice(i * 2, i * 2 + 2)))
            : p.codes) {
            const brush = style.get(code) ?? {};
            if (l.kind === "light") brush.level = l.level;
            else {
              highlight = true;
              brush.color = palette[l.color ?? "mint"];
            }
            style.set(code, brush);
          }
        }
        continue;
      }
      if (l.kind === "flow" || l.kind === "path") {
        for (let i = 1; i < locations.length; i++)
          paths.push({
            layer: l,
            points: arc(locations[i - 1].p, locations[i].p),
          });
      }
      animated ||= l.kind !== "label";
      locations.forEach((p) => {
        const explicit = l.kind === "label" || l.kind === "marker";
        const name =
          l.kind === "label"
            ? l.label
            : l.kind === "marker" &&
                locations.length === 1 &&
                !l.label.toLowerCase().includes(p.name.toLowerCase())
              ? p.name + " · " + l.label
              : p.name;
        const prior = pins.findIndex((hit) => hit.p === p.p);
        const pin = { p: p.p, name, layer: l };
        if (prior === -1) pins.push(pin);
        else if (explicit) {
          const old = pins[prior];
          if (old.layer.kind === "marker" && l.kind === "label")
            old.name = l.label;
          else if (old.layer.kind === "label" && l.kind === "marker")
            pins[prior] = { ...pin, name: old.name };
          else pins[prior] = pin;
        }
      });
    }
    pins.sort(
      (a, b) =>
        Number(["marker", "label"].includes(b.layer.kind)) -
        Number(["marker", "label"].includes(a.layer.kind)),
    );
    if (ends && pair) {
      const [a, b] = ends.map((e) => e.p);
      const matches = (p: Point, q: Point) => p[0] === q[0] && p[1] === q[1];
      // Replace only the matching segment in the render pass, not its stored layer.
      const close = (p: Point, q: Point) =>
        Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
      paths = paths.filter(
        ({ points: p }) =>
          !(
            (close(p[0], a) && close(p.at(-1)!, b)) ||
            (close(p[0], b) && close(p.at(-1)!, a))
          ),
      );
      const layer: Layer = {
        id: "exposure-focus",
        kind: "path",
        color: "gold",
        places: pair,
        label: "Indirect exposure",
      };
      paths.push({ points: arc(a, b), layer });
      pins = pins.filter((pin) => !ends.some((e) => matches(pin.p, e.p)));
      pins.unshift(
        ...ends.map((e, i) => ({
          p: e.p,
          name: e.name,
          layer: {
            ...layer,
            kind: "marker" as const,
            color: i ? ("gold" as const) : ("white" as const),
          },
        })),
      );
      animated = true;
    }
    const focus = resolve(state.camera.place);
    const attention = new Set(focus.codes);
    if (exposure === 0) {
      animated = false;
      paths = [];
      pins = [];
    }
    paint = dots.map((_, i) => {
      if (exposure === 0)
        return { bits: glyph("#bbc4ce"), level: coast[i] ? 0.53 : 0.24 };
      const code = codes.slice(2 * i, 2 * i + 2);
      const brush = style.get(code);
      const focused = attention.has(code);
      return {
        bits: glyph(focused ? "#f2f5fa" : (brush?.color ?? "#dce5f1")),
        level:
          (brush?.level ?? 1) *
          (focused
            ? 1
            : brush?.color
              ? attention.size
                ? 0.56
                : 0.94
              : highlight
                ? 0.24
                : 0.66),
      };
    });
  }
  function circle(
    x: number,
    y: number,
    r: number,
    fill: string,
    stroke: string,
  ) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  let last = 0;
  function frame(now: number) {
    requestAnimationFrame(frame);
    if (
      !state ||
      document.hidden ||
      (!dirty &&
        (reduced.matches ||
          (!animated && !landing && now - start > 1300) ||
          now - last < 30))
    )
      return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    dirty = false;
    if (landing && !reduced.matches)
      spin = (spin + Math.min(80, now - last) * 0.002) % 360;
    last = now;
    const d = Math.min(2, devicePixelRatio || 1);
    if (
      canvas.width !== Math.round(w * d) ||
      canvas.height !== Math.round(h * d)
    ) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const [base, originLat] = center ?? resolve(state.camera.place).p;
    const lat = Math.min(85, Math.max(-85, originLat + tilt));
    const lon = landing ? ((base + spin + 540) % 360) - 180 : base + yaw;
    const small = w < 540;
    const c = {
      x: w * 0.5,
      y: h * 0.5,
      lon,
      lat,
      r: Math.min(w * 0.46, h * 0.465) * state.camera.zoom,
    };
    const f = reduced.matches ? 1 : Math.min(1, (now - start) / 1120),
      k = f * f * (3 - 2 * f);
    if (from && f < 1) {
      c.lon = from.lon + (((lon - from.lon + 540) % 360) - 180) * k;
      c.lat = from.lat + (lat - from.lat) * k;
      c.r = from.r + (c.r - from.r) * k;
    }
    current = c;
    if (landing && longitude) {
      const label =
        Math.round(Math.abs(c.lon)) + "° " + (c.lon < 0 ? "W" : "E");
      if (longitude.textContent !== label) longitude.textContent = label;
    }
    const { x, y, r } = c;
    const glow = ctx.createRadialGradient(x, y, r * 0.82, x, y, r * 1.16);
    glow.addColorStop(0, "#8faccc26");
    glow.addColorStop(1, "#8faccc00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 0.9;
    circle(x, y, r + 6, "", "#b4c5e025");
    circle(x, y, r, exposure === 0 ? "#020305" : "#090d12", "#bfcfe77a");
    ctx.save();
    ctx.clip();
    for (let i = -60; i <= 60; i += 30) {
      ctx.beginPath();
      let pen = false;
      for (let j = -180; j <= 180; j += 3) {
        const p = project(j, i, c);
        if (p.visible) {
          if (pen) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        }
        pen = p.visible;
      }
      ctx.strokeStyle = "#b7c9e011";
      ctx.stroke();
    }
    const a = Math.sin(c.lon * rad),
      b = Math.cos(c.lon * rad),
      s = Math.sin(c.lat * rad),
      t = Math.cos(c.lat * rad);
    const gap = r < 190 ? 3 : r < 430 ? 2 : 1;
    if (exposure === 0) {
      ctx.fillStyle = "#131820";
      for (const { u, v, z } of dots) {
        const depth = z * b + u * a;
        if (v * s + depth * t < 0.04) continue;
        const size = r * 0.021;
        ctx.fillRect(
          x + r * (u * b - z * a) - size / 2,
          y - r * (v * t - depth * s) - size / 2,
          size,
          size,
        );
      }
    }
    for (let i = 0; i < dots.length; i++) {
      const { u, v, z, bit } = dots[i],
        depth = z * b + u * a,
        front = v * s + depth * t;
      if (
        front < 0.04 ||
        lattice[i].row % gap ||
        (gap === 3 && lattice[i].col % 2)
      )
        continue;
      const X = x + r * (u * b - z * a),
        Y = y - r * (v * t - depth * s);
      if (X < -10 || Y < -10 || X > w + 10 || Y > h + 10) continue;
      const size =
        Math.min(16, Math.max(6, r * 0.016 * gap)) * (0.42 + 0.58 * front);
      ctx.globalAlpha =
        paint[i].level *
        Math.min(1, (front - 0.04) * 4) *
        (0.54 + front * 0.46);
      ctx.drawImage(
        paint[i].bits[bit],
        X - size / 3,
        Y - size / 2,
        (size * 2) / 3,
        size,
      );
    }
    ctx.globalAlpha = 1;
    const time = reduced.matches ? 0 : now;
    const routePixels: { x: number; y: number }[] = [];
    for (const { points, layer } of paths) {
      const color = palette[layer.color ?? "ice"];
      ctx.beginPath();
      let pen = false;
      for (const p of points) {
        const pt = project(...p, c);
        if (pt.visible) {
          routePixels.push(pt);
          if (pen) ctx.lineTo(pt.x, pt.y);
          else ctx.moveTo(pt.x, pt.y);
        }
        pen = pt.visible;
      }
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#05070af5";
      ctx.stroke();
      ctx.lineWidth = layer.id === "exposure-focus" ? 3.2 : center ? 1.55 : 2.3;
      ctx.strokeStyle =
        center && layer.id !== "exposure-focus" ? color + "ad" : color;
      ctx.setLineDash(
        layer.kind === "flow" || layer.id.startsWith("exposure-") ? [6, 4] : [],
      );
      ctx.stroke();
      ctx.setLineDash([]);
      if (layer.kind === "flow") {
        const pt = project(
          ...points[Math.floor(((time / 2900 + 0.35) % 1) * 80)],
          c,
        );
        if (pt.visible) {
          circle(pt.x, pt.y, 8, color + "38", "");
          circle(pt.x, pt.y, 3, "white", "");
        }
      }
    }
    ctx.restore();
    const used: { x: number; y: number; w: number }[] = [];
    const visible = pins
      .map((pin) => ({ ...pin, ...project(...pin.p, c) }))
      .filter((m) => m.visible && m.x >= 0 && m.y >= 0 && m.x <= w && m.y <= h);
    for (const m of visible) {
      const big = m.layer.kind === "marker",
        color = palette[m.layer.color ?? "ice"];
      ctx.lineWidth = 1;
      if (big) {
        circle(m.x, m.y, 13, color + "33", color);
        circle(m.x, m.y, 16 + (time % 2400) / 140, "", color + "70");
      }
      circle(m.x, m.y, big ? 5 : 3.8, color, "#07090c");
      ctx.font = "600 " + (small ? 10 : 12) + "px Menlo, monospace";
      const label = m.name.toUpperCase(),
        width = Math.min(w - 8, ctx.measureText(label).width + 14);
      const offsets = [
        [12, -25],
        [-width - 12, -25],
        [12, 6],
        [-width - 12, 6],
        [-width / 2, -43],
        [-width / 2, 22],
      ];
      // Prefer labels that leave the illustrated connections uncovered.
      const candidates = offsets.map(([dx, dy]) => {
        const left = Math.max(3, Math.min(w - width - 3, m.x + dx));
        const top = m.y + dy;
        const overlap = routePixels.filter(
          (p) =>
            p.x >= left - 3 &&
            p.x <= left + width + 3 &&
            p.y >= top - 3 &&
            p.y <= top + 23,
        ).length;
        return { dx, dy, overlap };
      });
      for (const { dx, dy } of candidates.sort(
        (a, b) => a.overlap - b.overlap,
      )) {
        const X = Math.max(3, Math.min(w - width - 3, m.x + dx)),
          Y = m.y + dy;
        if (
          Y < 2 ||
          Y > h - 24 ||
          used.some(
            (b) =>
              X < b.x + b.w + 4 &&
              X + width + 4 > b.x &&
              Math.abs(Y - b.y) < 24,
          ) ||
          visible.some(
            (n) =>
              n.x > X - 5 && n.x < X + width + 5 && n.y > Y - 5 && n.y < Y + 25,
          )
        )
          continue;
        used.push({ x: X, y: Y, w: width });
        ctx.fillStyle = "#080b11f5";
        ctx.fillRect(X, Y, width, 20);
        ctx.fillStyle = big ? color : "#f3f6ff";
        ctx.fillText(label, X + 7, Y + 14, width - 14);
        break;
      }
    }
    if (landing) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.37);
      const scale = Math.min(1, (w / 2 - 10) / (1.15 * r));
      const a = r * 1.13 * scale,
        b = r * 0.4;
      ctx.strokeStyle = "#dbe9ff20";
      ctx.lineWidth = 0.9;
      for (const offset of [0, 0.09 * r]) {
        ctx.beginPath();
        ctx.ellipse(0, 0, a + offset * scale, b + offset, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const phase = reduced.matches ? 0.39 : now * 0.00022 + 0.39;
      const px = a * Math.cos(phase),
        py = b * Math.sin(phase);
      circle(px, py, 9, "#ffffff18");
      ctx.shadowColor = "white";
      ctx.shadowBlur = 8 * d;
      circle(px, py, 3, "white");
      ctx.restore();
    }
    if (exposure > 0 && exposure < 1) {
      ctx.fillStyle = "rgba(0,0,0," + (1 - exposure) + ")";
      ctx.fillRect(0, 0, w, h);
      circle(x, y, r, "", "#8ba1ba7a");
    }
  }
  new ResizeObserver(() => {
    dirty = true;
  }).observe(canvas);
  reduced.onchange = () => {
    dirty = true;
  };
  requestAnimationFrame(frame);
  return update;
}
