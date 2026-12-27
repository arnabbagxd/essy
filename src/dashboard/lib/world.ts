import { CENTERS, ROWS } from "./world-data";

export interface Dot {
  la: number;
  lo: number;
  /** Its country, or "" for land that belongs to none. */
  code: string;
}

/** One entry per two degrees: a country, "--" for land without one, or "" for sea. */
const GRID: string[][] = ROWS.map((row) =>
  row.split(" ").flatMap((run) => {
    const [, code, count] = /^([A-Z-]*)(\d+)$/.exec(run) ?? [, "", "0"];
    return Array<string>(Number(count)).fill(code ?? "");
  }),
);

const cell = (la: number, lo: number) => GRID[Math.round((83 - la) / 2)]?.[(Math.round((lo + 179) / 2) + 180) % 180] ?? "";

/** The map as dots in rows, for the flat map. */
export const MAP_DOTS: Dot[] = GRID.flatMap((row, i) => row.flatMap((code, j) => (code ? [{ la: 83 - 2 * i, lo: -179 + 2 * j, code: code === "--" ? "" : code }] : [])));

let ball: Dot[] | null = null;
/** The land spread evenly over a ball, for the globe. Made once, when a globe is first shown. */
export function globeDots(): Dot[] {
  if (ball) return ball;
  ball = [];
  const n = 15_000;
  const turn = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const la = (Math.asin(1 - (2 * (i + 0.5)) / n) * 180) / Math.PI;
    const lo = ((((i * turn * 180) / Math.PI + 180) % 360) + 360) % 360 - 180;
    const code = cell(la, lo);
    if (code) ball.push({ la, lo, code });
  }
  return ball;
}

const middles = new Map(
  CENTERS.split(" ").map((entry) => {
    const [la, lo] = entry.slice(2).split(",").map(Number);
    return [entry.slice(0, 2), [la, lo] as [number, number]];
  }),
);
/** About the middle of a country, for people whose city isn't known. */
export const countryCenter = (code: unknown): [number, number] | null => middles.get(String(code ?? "").toUpperCase()) ?? null;

const drawn = new Set(MAP_DOTS.map((d) => d.code));
/** Countries too small to have a dot of their own. */
export const isTiny = (code: string) => !drawn.has(code) && middles.has(code);
