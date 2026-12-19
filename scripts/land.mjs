import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const source = readFileSync(process.argv[2]);
if (
  createHash("sha256").update(source).digest("hex") !==
  "9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9"
)
  throw Error("Unexpected geometry version");
// Scan each latitude through all polygon edges using even-odd fill.
const rings = JSON.parse(source).features.flatMap((f) =>
  f.geometry.type === "Polygon"
    ? f.geometry.coordinates
    : f.geometry.coordinates.flat(),
);
const dots = [];
for (let j = -178; j <= 178; j++) {
  const lat = j / 2,
    step = 0.5 / Math.cos((lat * Math.PI) / 180),
    cuts = [];
  for (const ring of rings)
    for (let k = 1; k < ring.length; k++) {
      const [a, b] = ring[k - 1],
        [c, d] = ring[k];
      if (b > lat !== d > lat) cuts.push(a + ((c - a) * (lat - b)) / (d - b));
    }
  cuts.sort((a, b) => a - b);
  for (let n = 0; n < cuts.length; n += 2)
    for (let i = Math.ceil(cuts[n] / step); i * step < cuts[n + 1]; i++)
      dots.push([+(i * step).toFixed(3), lat]);
}
writeFileSync("public/land.json", JSON.stringify(dots));
