import type { Point } from "./atlas.ts";
// EIA Country Analysis Brief: Nigeria (Nov 2025), Energy Trade, 2024 averages.
export const daily = {
  Nigeria: 1300000,
  Spain: 153000,
  France: 128000,
  India: 123000,
};
export type Market = keyof typeof daily;
export const markets = Object.keys(daily) as Market[];
export const oilSource =
  "https://www.eia.gov/international/content/analysis/countries_long/Nigeria/Nigeria-2025.pdf#page=10";
export function oilSnapshot(
  day: number,
  resume: number | null,
  country: Market,
) {
  const halted = resume === null ? day : Math.min(day, resume - 1);
  const rate = daily[country];
  return {
    rate,
    halted,
    gap: rate * halted,
    restored: rate * (day - halted),
    flowing: halted < day,
  };
}
export const ports: Record<string, { name: string; p: Point }> = {
  Nigeria: { name: "Bonny Island", p: [7.17, 4.43] },
  Spain: { name: "Spain", p: [-8.4, 43.36] },
  France: { name: "France", p: [0.1, 49.49] },
  India: { name: "India", p: [72.82, 18.95] },
};
const west: Point[] = [
  ports.Nigeria.p,
  [4, 3],
  [-11, 2],
  [-19, 13],
  [-19, 24],
  [-11, 36],
  [-10, 44],
];
export const tradePaths: Record<string, Point[]> = {
  Spain: [...west, ports.Spain.p],
  France: [...west, [-6, 49], ports.France.p],
  India: [
    ports.Nigeria.p,
    [6, 1],
    [7, -14],
    [11, -28],
    [17, -36],
    [29, -36],
    [49, -28],
    [60, -13],
    [69, 12],
    ports.India.p,
  ],
};
export const barrels = (n: number) => n.toLocaleString("en-US");
export function oilStory(country: Market, flowing: boolean) {
  const rate = barrels(daily[country]);
  const subject =
    country === "Nigeria" ? "Nigeria exported" : `${country} received`;
  return `${subject} about ${rate} barrels a day ${country === "Nigeria" ? "worldwide" : "from Nigeria"} in 2024. ${flowing ? "Shipments resume at that pace without replacing missed cargo." : "Each day of the halt adds that amount to the modeled export gap."}`;
}
