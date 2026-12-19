import {
  along,
  binaryLand,
  marker,
  labelBox,
  project,
  rad,
  type Point,
  type Camera,
} from "./atlas.ts";
export type Scene = {
  stages: { country: string; title: string }[];
  stage: number;
  locations: Record<string, { name: string; p: Point }>;
  lines: Record<string, Point[]>;
  selected: string;
  exploratory?: boolean;
  oil?: boolean;
  compound?: boolean;
  blocked?: string[];
  flowing?: boolean;
  active: string;
  ships: { progress: number; route: string; departure: number }[];
};
export function globe(canvas: HTMLCanvasElement, land: Point[]) {
  const g = canvas.getContext("2d")!;
  const dots = binaryLand(land, true);
  const glyphs = ["0", "1"].map((bit) => {
    const sprite = document.createElement("canvas");
    sprite.width = 24;
    sprite.height = 36;
    const ctx = sprite.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.font = "600 32px Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bit, 12, 18);
    return sprite;
  });
  const samples = new WeakMap<Point[], Point[]>();
  const tau = 2 * Math.PI;
  function circle(
    x: number,
    y: number,
    r: number,
    fill: string | CanvasGradient,
    stroke = "",
  ) {
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.stroke();
    }
  }
  return function draw(
    scene: Scene | null,
    c: Camera,
    time: number,
    reveal = 1,
  ) {
    const { x, y, r } = c,
      w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = w * h < 1700000 ? 2 : Math.min(2, devicePixelRatio);
    if (
      canvas.width !== Math.round(w * d) ||
      canvas.height !== Math.round(h * d)
    ) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.imageSmoothingQuality = "medium";
    g.clearRect(0, 0, w, h);
    const aura = g.createRadialGradient(x, y, r * 0.9, x, y, r * 1.26);
    aura.addColorStop(0, "#bbcce02b");
    aura.addColorStop(0.36, "#c5dcff0c");
    aura.addColorStop(1, "#bbcce000");
    g.fillStyle = aura;
    g.fillRect(0, 0, w, h);
    g.lineWidth = 0.7;
    circle(x, y, r, "#080a0d", "#c9d6e477");
    circle(x, y, r + 6, "", "#ccdfff20");
    const a = Math.sin(c.lon * rad),
      b = Math.cos(c.lon * rad),
      s = Math.sin(c.lat * rad),
      t = Math.cos(c.lat * rad);
    // Rotated unit vectors share the camera with labels, precomputed for dense land.
    const focus = scene
      ? project(...scene.locations[scene.selected].p, c)
      : null;
    for (const { u, v, z, bit } of dots) {
      const depth = z * b + u * a,
        front = v * s + depth * t;
      if (front < 0.055) continue;
      const px = u * b - z * a,
        py = v * t - depth * s,
        X = x + px * r,
        Y = y - py * r;
      if (X < -20 || X > w + 20 || Y < -20 || Y > h + 20) continue;
      const dense = Math.min(1, Math.max(0, (r - 270) / 200));
      const added = Math.abs(Math.round(Math.asin(v) / rad)) % 2;
      if (added && !dense) continue;
      const size =
        Math.min(14.5, r * (0.025 - 0.007 * dense)) * (0.28 + 0.72 * front);
      const fade = focus?.visible
        ? Math.min(
            1,
            Math.max(0.08, (Math.hypot(X - focus.x, Y - focus.y) - 28) / 60),
          )
        : 1;
      g.globalAlpha =
        (added ? dense : 1) *
        fade *
        Math.min(
          scene ? 0.71 : 0.97,
          (0.52 + 0.42 * front + py * 0.17 - px * 0.09) *
            Math.min(1, (front - 0.055) * 6),
        );
      g.drawImage(
        glyphs[bit],
        X - size / 3,
        Y - size / 2,
        (size * 2) / 3,
        size,
      );
    }
    g.globalAlpha = 1;
    for (let i = 0; i < (scene ? 0 : 2); i++) {
      g.beginPath();
      g.ellipse(
        x,
        y,
        r * (1.13 + i * 0.09),
        r * (0.4 + i * 0.09),
        -0.37,
        0,
        Math.PI * 2,
      );
      g.strokeStyle = "#dbe9ff20";
      g.stroke();
    }
    if (!scene) {
      const q = time * 0.00022 + 0.39,
        dx = r * 1.13 * Math.cos(q),
        dy = r * 0.4 * Math.sin(q),
        X = x + dx * 0.932 + dy * 0.362,
        Y = y - dx * 0.362 + dy * 0.932;
      circle(X, Y, 9, "#ffffff18");
      circle(X, Y, 3, "white");
      return [];
    }
    const targets: {
      key: string;
      x: number;
      y: number;
      left: number;
      top: number;
      width: number;
    }[] = [];
    g.globalAlpha = Math.min(1, reveal * 3);
    for (const [i, [key, path]] of Object.entries(scene.lines).entries()) {
      const closed = scene.compound && scene.blocked?.includes(key);
      const active =
        scene.exploratory ||
        key === scene.active ||
        (scene.oil && scene.active === "Nigeria");
      g.setLineDash(
        scene.exploratory
          ? [5, 5]
          : closed
            ? [3, 5]
            : scene.oil
              ? scene.flowing
                ? []
                : [4, 5]
              : i
                ? []
                : [4, 5],
      );
      g.lineWidth = active ? 2 : 1.4;
      g.strokeStyle = closed ? "#ffffffbd" : active ? "white" : "#b9c5d5af";
      g.beginPath();
      let pen = false;
      if (!samples.has(path))
        samples.set(
          path,
          Array.from({ length: 181 }, (_, i) => along(path, i / 180)),
        );
      const points = samples.get(path)!;
      for (
        let k = 0;
        k <=
        Math.min(
          1,
          Math.max(0, scene.oil || scene.exploratory ? reveal : reveal * 2 - i),
        ) *
          180;
        k++
      ) {
        const p = project(...points[k], c);
        if (p.visible) {
          if (pen) g.lineTo(p.x, p.y);
          else g.moveTo(p.x, p.y);
        }
        pen = p.visible;
      }
      if (scene.exploratory) {
        g.save();
        g.setLineDash([]);
        g.strokeStyle = "#05070bd9";
        g.lineWidth = 7;
        g.stroke();
        g.restore();
      }
      g.stroke();
      g.setLineDash([]);
    }
    const anchors = Object.values(scene.locations)
      .map((item) => project(...item.p, c))
      .filter((m) => m.visible);
    for (const ship of scene.ships) {
      if (ship.progress >= 1 || ship.progress === 0) continue;
      const p = project(...along(scene.lines[ship.route], ship.progress), c);
      if (!p.visible) continue;
      anchors.push(p);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.PI / 4);
      g.fillStyle = "white";
      g.strokeStyle = "black";
      g.fillRect(-4, -4, 8, 8);
      g.strokeRect(-4, -4, 8, 8);
      g.restore();
    }
    for (const [key, { p, name }] of Object.entries(scene.locations).sort(
      ([a], [b]) => Number(b === scene.selected) - Number(a === scene.selected),
    )) {
      const { center: m } = marker(p, c);
      if (!m.visible || m.x < 0 || m.x > w || m.y < 0 || m.y > h - 34) continue;
      const selected = key === scene.selected;
      g.lineWidth = 1;
      if (selected) {
        const f = (time % 2600) / 2600,
          scale = w < 600 ? 0.72 : 1;
        const halo = g.createRadialGradient(m.x, m.y, 1, m.x, m.y, 68 * scale);
        halo.addColorStop(0, "#ffffffaa");
        halo.addColorStop(0.32, "#ffffff30");
        halo.addColorStop(1, "#ffffff00");
        circle(m.x, m.y, 68 * scale, halo);
        for (const [radius, alpha] of [
          [15, 0.99],
          [29, 0.73],
          [46, 0.44],
          [58, 0.23],
        ])
          circle(m.x, m.y, radius * scale, "", `rgba(255,255,255,${alpha})`);
        g.lineWidth = 5;
        circle(
          m.x,
          m.y,
          (16 + 65 * f) * scale,
          "",
          `rgba(255,255,255,${0.32 * (1 - f)})`,
        );
        g.lineWidth = 1;
        g.shadowBlur = 14;
        g.shadowColor = "white";
      }
      circle(m.x, m.y, selected ? 6 : 3.5, "white", selected ? "" : "#000");
      g.shadowBlur = 0;
      const closed =
        scene.compound &&
        ((key === "Egypt" && scene.blocked?.includes("Suez")) ||
          (key === "South Africa" && scene.blocked?.includes("Cape")));
      if (closed) {
        if (!selected) {
          circle(m.x, m.y, 14, "#0006", "#ffffffbb");
          circle(m.x, m.y, 23, "", "#ffffff66");
        }
        circle(m.x, m.y, 8, "#fff", "#000");
        g.strokeStyle = "#090909";
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(m.x - 3.5, m.y - 3.5);
        g.lineTo(m.x + 3.5, m.y + 3.5);
        g.moveTo(m.x + 3.5, m.y - 3.5);
        g.lineTo(m.x - 3.5, m.y + 3.5);
        g.stroke();
      }
      const index = scene.exploratory
        ? -1
        : selected
          ? scene.stage
          : scene.stages.findIndex((item) => item.country === key);
      const text = closed
        ? key === "Egypt"
          ? "SUEZ CLOSED"
          : "CAPE CLOSED"
        : (index >= 0 ? `0${index + 1} · ` : "") + name.toUpperCase();
      g.font = `600 ${w < 500 ? 10 : 12}px Menlo, monospace`;
      const width = g.measureText(text).width + 12;
      const box = labelBox(m.x, m.y, width, w, h, targets, selected, anchors);
      if (!box) {
        targets.push({ key, x: m.x, y: m.y, left: -1, top: -100, width: 0 });
        continue;
      }
      const { left, top } = box;
      g.beginPath();
      g.moveTo(m.x, m.y);
      g.lineTo(left + (left < m.x ? width : 0), top + 9);
      g.strokeStyle = "#ffffff70";
      g.lineWidth = 0.8;
      g.stroke();
      g.fillStyle = "#080a0d";
      g.fillRect(left, top, width, 19);
      g.fillStyle = "#fff";
      g.fillText(text, left + 6, top + 13);
      targets.push({ key, x: m.x, y: m.y, left, top, width });
    }
    g.globalAlpha = 1;
    return targets;
  };
}
