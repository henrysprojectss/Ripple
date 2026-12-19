export type Point = [number, number];
export type Camera = {
  lon: number;
  lat: number;
  x: number;
  y: number;
  r: number;
};
export const rad = Math.PI / 180;
export function project(lon: number, lat: number, c: Camera) {
  const a = (lon - c.lon) * rad,
    b = lat * rad,
    t = c.lat * rad;
  const z = Math.cos(b) * Math.cos(a),
    v = Math.sin(b);
  return {
    x: c.x + c.r * Math.cos(b) * Math.sin(a),
    y: c.y - c.r * (v * Math.cos(t) - z * Math.sin(t)),
    visible: v * Math.sin(t) + z * Math.cos(t) >= 0,
  };
}
export function marker(p: Point, c: Camera) {
  const center = project(...p, c);
  return { center, ring: center };
}
const start: Point[] = [
  [103.8, 1.25],
  [103, 1.1],
  [100, 4],
  [95, 6.5],
];
const end: Point[] = [
  [-10.5, 37],
  [-10.5, 44],
  [-6, 49],
  [-2, 50],
  [1.5, 51],
  [4.1, 51.96],
];
export const paths: Record<string, Point[]> = {
  Suez: [
    ...start,
    [80, 5.4],
    [67, 9],
    [52, 13],
    [48, 13],
    [43.4, 12.6],
    [40, 18],
    [36, 24],
    [32.55, 29.95],
    [32.3, 31.25],
    [31, 33],
    [21, 35],
    [15, 35],
    [11, 37.5],
    [8, 38],
    [-2, 36],
    [-5.6, 35.95],
    [-7, 35.6],
    ...end,
  ],
  Cape: [
    ...start,
    [87, 0],
    [58, -23],
    [35, -35],
    [22, -36],
    [17, -35.5],
    [10, -27],
    [1, -10],
    [-12, 1],
    [-20, 13],
    [-19, 23],
    [-13, 32],
    ...end,
  ],
};
export const places: Record<string, { name: string; p: Point }> = {
  Egypt: { name: "Suez Canal", p: [32.35, 30.6] },
  Singapore: { name: "Singapore", p: start[0] },
  "South Africa": { name: "Cape of Good Hope", p: [18.47, -34.36] },
  Netherlands: { name: "Rotterdam", p: end.at(-1)! },
};
// Approximate along-track positions for display only, never used for sailing times.
export function along(path: Point[], progress: number): Point {
  const lengths = path
    .slice(1)
    .map(([x, y], i) =>
      Math.hypot(
        (x - path[i][0]) * Math.cos(((y + path[i][1]) * rad) / 2),
        y - path[i][1],
      ),
    );
  let left = lengths.reduce((a, b) => a + b, 0) * progress;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i])
      return path[i].map(
        (a, j) => a + ((path[i + 1][j] - a) * left) / lengths[i],
      ) as Point;
    left -= lengths[i];
  }
  return path.at(-1)!;
}
// Use the same geographic lattice at every zoom level. Glyphs never change on redraw.
export function binaryLand(land: Point[], dense = false) {
  return land.flatMap(([lon, lat]) => {
    const col = Math.round(lon * Math.cos(lat * rad) * 2);
    if (lat % (dense ? 1 : 2) || col % 2) return [];
    const seed = Math.imul(col + 127, 73856093) ^ Math.imul(lat + 97, 19349663);
    return [
      {
        u: Math.sin(lon * rad) * Math.cos(lat * rad),
        v: Math.sin(lat * rad),
        z: Math.cos(lon * rad) * Math.cos(lat * rad),
        bit: (seed >>> 7) & 1,
      },
    ];
  });
}
export function focusCamera(
  [lon, lat]: Point,
  w: number,
  h: number,
  phone: boolean,
): Camera {
  const r = phone
    ? Math.min(w * 0.72, h * 0.98)
    : Math.max(w * 0.345, Math.min(w * 0.47, h * 1.13));
  const x = w * (phone ? 0.6 : 0.91),
    y = h * (phone ? 0.59 : 0.72);
  // Invert the orthographic projection to put the selected location at the reticle.
  const u = (w * (phone ? 0.49 : 0.734) - x) / r,
    v = (y - h * 0.46) / r;
  if (Math.abs(u) >= Math.cos(lat * rad))
    return { lon, lat, r, x: w * (phone ? 0.5 : 0.735), y: h * 0.46 };
  const offset = Math.asin(u / Math.cos(lat * rad));
  const pitch =
    Math.atan2(Math.sin(lat * rad), Math.cos(lat * rad) * Math.cos(offset)) -
    Math.asin(v / Math.sqrt(1 - u * u));
  return { x, y, r, lon: lon - offset / rad, lat: pitch / rad };
}
export function labelBox(
  x: number,
  y: number,
  width: number,
  w: number,
  h: number,
  used: { left: number; top: number; width: number }[],
  selected: boolean,
  anchors: { x: number; y: number }[] = [],
) {
  const gap = selected ? (w <= 800 ? 32 : 46) : 13;
  const leftEdge = w <= 800 ? 4 : w * 0.48;
  for (const [dx, dy] of [
    [gap, -gap - 17],
    [-width - gap, -gap - 17],
    [gap, gap - 2],
    [-width - gap, gap - 2],
    [gap + 10, -10],
    [-width - gap - 10, -10],
  ]) {
    const left = x + dx,
      top = y + dy;
    if (left < leftEdge || left + width > w - 4 || top < 3 || top + 19 > h - 52)
      continue;
    if (
      left + width > w - (w <= 800 ? 190 : 265) &&
      top < (w <= 800 ? 60 : 105)
    )
      continue;
    if (w <= 800 && top < 37 && left < 158) continue;
    if (
      anchors.some(
        (p) =>
          p.x > left - 10 &&
          p.x < left + width + 10 &&
          p.y > top - 10 &&
          p.y < top + 29,
      )
    )
      continue;
    if (
      used.some(
        (b) =>
          left < b.left + b.width + 4 &&
          left + width + 4 > b.left &&
          Math.abs(top - b.top) < 22,
      )
    )
      continue;
    return { left, top };
  }
}
