/** What can be on a sheet, and the geometry for finding, moving and rubbing it out. No drawing happens here. */
export const PENS = [
  "pen",
  "fineliner",
  "pencil",
  "marker",
  "highlighter",
  "calligraphy",
] as const;
export const SHAPES = ["line", "arrow", "rect", "ellipse"] as const;
export const PAPERS = ["white", "slate", "blueprint"] as const;
export const GRIDS = ["dots", "squares", "cells", "plain"] as const;
export type Pen = (typeof PENS)[number];
export type Shape = (typeof SHAPES)[number];
export type Paper = (typeof PAPERS)[number];
export type Grid = (typeof GRIDS)[number];
export type Tool =
  | Pen
  | Shape
  | "select"
  | "hand"
  | "text"
  | "rubber"
  | "lifter";

/** Elements never change in place: an edit makes a new one with the same id. `color` is #rrggbb, or 'ink', which is black on light paper and white on dark. */
interface Base {
  readonly id: string;
  readonly z: number;
  readonly color: string;
  readonly size: number;
  readonly x: number;
  readonly y: number;
}
/** `pts` is x, y, pressure repeated, measured from (x, y), so moving a stroke never touches its points. */
export interface Stroke extends Base {
  readonly t: "stroke";
  readonly pen: Pen;
  readonly pts: readonly number[];
}
export interface ShapeEl extends Base {
  readonly t: "shape";
  readonly shape: Shape;
  readonly w: number;
  readonly h: number;
}
export interface TextEl extends Base {
  readonly t: "text";
  readonly text: string;
  readonly w: number;
  readonly h: number;
}
export type El = Stroke | ShapeEl | TextEl;
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Camera {
  x: number;
  y: number;
  k: number;
}
export interface Sheet {
  id: string;
  name: string;
  order: number;
  paper: Paper;
  grid: Grid;
  cam: Camera;
}

export const MIN_ZOOM = 0.02,
  MAX_ZOOM = 40,
  FAR = 1e11;
export const clamp = (v: number, a: number, b: number): number =>
  Math.max(a, Math.min(b, v));
export const uid = (): string =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
export const isPen = (t: Tool): t is Pen =>
  (PENS as readonly string[]).includes(t);
export const isShape = (t: Tool): t is Shape =>
  (SHAPES as readonly string[]).includes(t);

/* ---------- boxes ---------- */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
export const join = (a: Box | null, b: Box): Box =>
  a
    ? {
        x0: Math.min(a.x0, b.x0),
        y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1),
        y1: Math.max(a.y1, b.y1),
      }
    : b;
const boxes = new WeakMap<El, Box>();
export function boxOf(el: El): Box {
  let b = boxes.get(el);
  if (b) return b;
  if (el.t === "text")
    b = { x0: el.x, y0: el.y, x1: el.x + el.w, y1: el.y + el.h };
  else {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const line of linesOf(el))
      for (let i = 0; i < line.length; i += 3) {
        const x = line[i]!,
          y = line[i + 1]!;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    const pad = el.size * 0.75;
    b = {
      x0: el.x + x0 - pad,
      y0: el.y + y0 - pad,
      x1: el.x + x1 + pad,
      y1: el.y + y1 + pad,
    };
  }
  boxes.set(el, b);
  return b;
}
export const boxAll = (els: Iterable<El>): Box | null => {
  let b: Box | null = null;
  for (const e of els) b = join(b, boxOf(e));
  return b;
};

/** The element as polylines (x, y, pressure repeated), measured from its own (x, y). */
export function linesOf(el: Stroke | ShapeEl): readonly (readonly number[])[] {
  if (el.t === "stroke") return [el.pts];
  const { w, h } = el,
    P = 0.5;
  if (el.shape === "line") return [[0, 0, P, w, h, P]];
  if (el.shape === "arrow") {
    const len = Math.hypot(w, h) || 1,
      head = Math.min(len * 0.5, el.size * 3 + len * 0.06),
      a = Math.atan2(h, w),
      at = (d: number): [number, number, number] => [
        w - Math.cos(a + d) * head,
        h - Math.sin(a + d) * head,
        P,
      ];
    return [
      [0, 0, P, w, h, P],
      [...at(0.5), w, h, P, ...at(-0.5)],
    ];
  }
  if (el.shape === "rect")
    return [[0, 0, P, w, 0, P, w, h, P, 0, h, P, 0, 0, P]];
  const out: number[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    out.push((w / 2) * (1 + Math.cos(a)), (h / 2) * (1 + Math.sin(a)), P);
  }
  return [out];
}

/* ---------- finding ---------- */
function toSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax,
    dy = by - ay,
    l = dx * dx + dy * dy,
    t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
export function hits(el: El, x: number, y: number, r: number): boolean {
  const b = boxOf(el);
  if (x < b.x0 - r || x > b.x1 + r || y < b.y0 - r || y > b.y1 + r)
    return false;
  if (el.t === "text") return true;
  const px = x - el.x,
    py = y - el.y,
    reach = r + el.size / 2;
  return linesOf(el).some((l) => {
    if (l.length === 3) return Math.hypot(px - l[0]!, py - l[1]!) <= reach;
    for (let i = 3; i < l.length; i += 3)
      if (toSegment(px, py, l[i - 3]!, l[i - 2]!, l[i]!, l[i + 1]!) <= reach)
        return true;
    return false;
  });
}

/* ---------- rubbing out ---------- */
/** Rubs a round eraser from a to b. Returns what's left of the element, or null if it wasn't touched. */
export function rub(
  el: El,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
): El[] | null {
  const b = boxOf(el);
  if (
    !overlaps(b, {
      x0: Math.min(ax, bx) - r,
      y0: Math.min(ay, by) - r,
      x1: Math.max(ax, bx) + r,
      y1: Math.max(ay, by) + r,
    })
  )
    return null;
  if (el.t === "text") return []; // words go in one piece
  const reach = r + el.size * 0.25,
    step = Math.max(r / 3, 1e-9);
  const gone = (x: number, y: number) =>
    toSegment(x + el.x, y + el.y, ax, ay, bx, by) < reach;
  const left: number[][] = [],
    path: Box = {
      x0: Math.min(ax, bx) - reach,
      y0: Math.min(ay, by) - reach,
      x1: Math.max(ax, bx) + reach,
      y1: Math.max(ay, by) + reach,
    };
  let touched = false;
  for (const line of linesOf(el)) {
    let run: number[] = [],
      alive = false; // the piece being built, and whether the last spot looked at survived
    const cut = () => {
      if (run.length) left.push(run);
      run = [];
    };
    for (let i = 0; i < line.length; i += 3) {
      const x = line[i]!,
        y = line[i + 1]!,
        p = line[i + 2]!;
      if (i) {
        const px = line[i - 3]!,
          py = line[i - 2]!,
          pp = line[i - 1]!;
        // Only look closely between points where the eraser could reach.
        const near = overlaps(
          {
            x0: Math.min(x, px) + el.x,
            y0: Math.min(y, py) + el.y,
            x1: Math.max(x, px) + el.x,
            y1: Math.max(y, py) + el.y,
          },
          path,
        );
        const n = near
          ? Math.min(4000, Math.ceil(Math.hypot(x - px, y - py) / step))
          : 1;
        for (let j = 1; j < n; j++) {
          const at = (q: number): [number, number, number] => [
              px + ((x - px) * q) / n,
              py + ((y - py) * q) / n,
              pp + ((p - pp) * q) / n,
            ],
            here = at(j),
            ok = !gone(here[0], here[1]);
          if (ok && !alive) run.push(...here);
          if (!ok && alive) {
            if (j > 1) run.push(...at(j - 1));
            cut();
          }
          if (!ok) touched = true;
          alive = ok;
        }
        if (alive && n > 1 && gone(x, y))
          run.push(
            px + ((x - px) * (n - 1)) / n,
            py + ((y - py) * (n - 1)) / n,
            pp + ((p - pp) * (n - 1)) / n,
          );
      }
      alive = !gone(x, y);
      if (alive) run.push(x, y, p);
      else {
        touched = true;
        cut();
      }
    }
    cut();
  }
  if (!touched) return null;
  const pen: Pen = el.t === "stroke" ? el.pen : "fineliner";
  return left
    .filter((l) => l.length > 3)
    .map((l) =>
      makeStroke(
        { id: uid(), z: el.z, color: el.color, size: el.size },
        pen,
        l,
        el.x,
        el.y,
      ),
    );
}
/** Builds a stroke from points measured from (ox, oy), re-centred on its own first point. */
export function makeStroke(
  base: Pick<Base, "id" | "z" | "color" | "size">,
  pen: Pen,
  pts: readonly number[],
  ox: number,
  oy: number,
): Stroke {
  const sx = pts[0] ?? 0,
    sy = pts[1] ?? 0;
  return {
    ...base,
    t: "stroke",
    pen,
    x: ox + sx,
    y: oy + sy,
    pts: pts.map((v, i) => (i % 3 === 0 ? v - sx : i % 3 === 1 ? v - sy : v)),
  };
}

/* ---------- changing ---------- */
export const shift = <T extends El>(el: T, dx: number, dy: number): T => ({
  ...el,
  x: el.x + dx,
  y: el.y + dy,
});
/** Scales about a fixed point. */
export function scale(el: El, ox: number, oy: number, s: number): El {
  const at = {
    x: ox + (el.x - ox) * s,
    y: oy + (el.y - oy) * s,
    size: el.size * s,
  };
  return el.t === "stroke"
    ? { ...el, ...at, pts: el.pts.map((v, i) => (i % 3 === 2 ? v : v * s)) }
    : { ...el, ...at, w: el.w * s, h: el.h * s };
}

/** Looks at a rough stroke and returns the tidy line, box or oval it was meant to be. */
export function tidy(pts: readonly number[]): number[] | null {
  const n = pts.length / 3;
  if (n < 8) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    x0 = Math.min(x0, pts[i]!);
    x1 = Math.max(x1, pts[i]!);
    y0 = Math.min(y0, pts[i + 1]!);
    y1 = Math.max(y1, pts[i + 1]!);
  }
  const ax = pts[0]!,
    ay = pts[1]!,
    bx = pts[pts.length - 3]!,
    by = pts[pts.length - 2]!,
    chord = Math.hypot(bx - ax, by - ay),
    w = x1 - x0,
    h = y1 - y0,
    diag = Math.hypot(w, h);
  if (!diag) return null;
  let off = 0;
  for (let i = 0; i < pts.length; i += 3)
    off = Math.max(off, toSegment(pts[i]!, pts[i + 1]!, ax, ay, bx, by));
  if (off < chord * 0.09) return [ax, ay, 0.5, bx, by, 0.5];
  if (chord > diag * 0.3 || Math.min(w, h) < diag * 0.12) return null;
  let oval = 0,
    rect = 0;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]!,
      y = pts[i + 1]!;
    oval += Math.abs(
      Math.hypot((x - x0 - w / 2) / (w / 2), (y - y0 - h / 2) / (h / 2)) - 1,
    );
    rect += Math.min(x - x0, x1 - x, y - y0, y1 - y) / Math.min(w, h);
  }
  oval /= n;
  rect /= n;
  if (Math.min(oval / 0.16, rect / 0.07) > 1) return null;
  const kind = oval / 0.16 < rect / 0.07 ? "ellipse" : "rect";
  const lines = linesOf({
    t: "shape",
    shape: kind,
    id: "",
    z: 0,
    color: "",
    size: 1,
    x: 0,
    y: 0,
    w,
    h,
  });
  return (lines[0] ?? []).map((v, i) =>
    i % 3 === 0 ? v + x0 : i % 3 === 1 ? v + y0 : v,
  );
}

/* ---------- reading files: nothing from a file is trusted until it passes here ---------- */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const one = <T extends string>(list: readonly T[], v: unknown): v is T =>
  (list as readonly unknown[]).includes(v);
export const isColor = (v: unknown): v is string =>
  v === "ink" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v));
/** Copies out only the fields we know, so a file can't smuggle anything else in. */
export function readEl(v: unknown): El | null {
  if (
    !isRecord(v) ||
    !isColor(v.color) ||
    !num(v.size, 1e-9, 1e9) ||
    !num(v.x, -FAR * 2, FAR * 2) ||
    !num(v.y, -FAR * 2, FAR * 2) ||
    !num(v.z, -1e15, 1e15)
  )
    return null;
  const base = {
    id: typeof v.id === "string" && /^[\w-]{1,64}$/.test(v.id) ? v.id : uid(),
    z: v.z,
    color: v.color,
    size: v.size,
    x: v.x,
    y: v.y,
  };
  if (v.t === "stroke")
    return one(PENS, v.pen) &&
      Array.isArray(v.pts) &&
      v.pts.length >= 3 &&
      v.pts.length <= 600_000 &&
      v.pts.length % 3 === 0 &&
      v.pts.every((n) => num(n, -1e12, 1e12))
      ? { ...base, t: "stroke", pen: v.pen, pts: v.pts as number[] }
      : null;
  if (!num(v.w, -1e12, 1e12) || !num(v.h, -1e12, 1e12)) return null;
  if (v.t === "shape")
    return one(SHAPES, v.shape)
      ? { ...base, t: "shape", shape: v.shape, w: v.w, h: v.h }
      : null;
  if (v.t === "text")
    return typeof v.text === "string" && v.text.length <= 20_000
      ? { ...base, t: "text", text: v.text, w: v.w, h: v.h }
      : null;
  return null;
}
export function readSheet(v: unknown): Sheet | null {
  if (!isRecord(v)) return null;
  const c = isRecord(v.cam) ? v.cam : {};
  return {
    id: typeof v.id === "string" && /^[\w-]{1,64}$/.test(v.id) ? v.id : uid(),
    name:
      typeof v.name === "string" && v.name.trim()
        ? v.name.trim().slice(0, 40)
        : "Sheet",
    order: num(v.order, -1e15, 1e15) ? v.order : Date.now(),
    paper: one(PAPERS, v.paper) ? v.paper : "white",
    grid: one(GRIDS, v.grid) ? v.grid : "dots",
    cam: {
      x: num(c.x, -FAR, FAR) ? c.x : 0,
      y: num(c.y, -FAR, FAR) ? c.y : 0,
      k: num(c.k, MIN_ZOOM, MAX_ZOOM) ? c.k : 1,
    },
  };
}
export interface BoardFile {
  app: "stretch";
  version: 1;
  sheets: (Sheet & { els: readonly El[] })[];
}
export function readFile(text: string): { sheet: Sheet; els: El[] }[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error("That file isn’t a Stretch board.");
  }
  if (!isRecord(v) || v.app !== "stretch" || !Array.isArray(v.sheets))
    throw new Error("That file isn’t a Stretch board.");
  return v.sheets.slice(0, 200).flatMap((s: unknown) => {
    const sheet = readSheet(s);
    return sheet && isRecord(s) && Array.isArray(s.els)
      ? [{ sheet, els: s.els.flatMap((e: unknown) => readEl(e) ?? []) }]
      : [];
  });
}
