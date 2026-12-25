/** Turns elements into marks: on a canvas, and as SVG for export. */
import { getStroke } from 'perfect-freehand';
import { boxOf, linesOf, type El, type Paper, type Pen, type Stroke } from './model';

export const FONT = "'Patrick Hand','Comic Sans MS',cursive", LINE = 1.25;
export const PAPER: Record<Paper, { bg: string; grid: string; ink: string; dark: boolean }> = {
  white: { bg: '#ffffff', grid: '#c4ccd2', ink: '#111111', dark: false },
  slate: { bg: '#20262b', grid: '#46515a', ink: '#ffffff', dark: true },
  blueprint: { bg: '#1546a0', grid: '#4a76c9', ink: '#ffffff', dark: true },
};
export const inkOf = (color: string, paper: Paper): string => (color === 'ink' ? PAPER[paper].ink : color);
const GLOW = 0.42; // how strong the highlighter is

const n = (v: number): string => String(Math.round(v * 1000) / 1000);
/** A smooth closed outline through the points perfect-freehand gives back. */
function outline(p: readonly (readonly number[])[]): string {
  if (p.length < 3) return '';
  let d = `M${n(p[0]![0]!)} ${n(p[0]![1]!)}Q`;
  for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; d += `${n(a[0]!)} ${n(a[1]!)} ${n((a[0]! + b[0]!) / 2)} ${n((a[1]! + b[1]!) / 2)} `; }
  return d + 'Z';
}
/** A flat nib held at 45 degrees: every step sweeps the nib from one point to the next. */
function nib(pts: readonly number[], size: number): string {
  const l = size * 0.62, t = size * 0.07, c = Math.SQRT1_2, corners = [[-l * c - t * c, l * c - t * c], [-l * c + t * c, l * c + t * c], [l * c + t * c, -l * c + t * c], [l * c - t * c, -l * c - t * c]] as const;
  let d = '';
  for (let i = 0; i < Math.max(3, pts.length - 3); i += 3) {
    const j = Math.min(i + 3, pts.length - 3), all: [number, number][] = [i, j].flatMap((k) => corners.map(([x, y]): [number, number] => [pts[k]! + x, pts[k + 1]! + y])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const q of list) { while (h.length > 1) { const a = h[h.length - 2]!, b = h[h.length - 1]!; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break; h.pop(); } h.push(q); } h.pop(); return h; };
    d += 'M' + [...half(all), ...half([...all].reverse())].map((q) => `${n(q[0])} ${n(q[1])}`).join('L') + 'Z';
  }
  return d;
}
/** A smooth centre line, for marks that are one even width. */
function centre(p: readonly number[]): string {
  let d = `M${n(p[0]!)} ${n(p[1]!)}`;
  if (p.length === 3) return d + 'h.01';
  if (p.length === 6) return d + `L${n(p[3]!)} ${n(p[4]!)}`;
  for (let i = 3; i < p.length - 3; i += 3) d += `Q${n(p[i]!)} ${n(p[i + 1]!)} ${n((p[i]! + p[i + 3]!) / 2)} ${n((p[i + 1]! + p[i + 4]!) / 2)}`;
  return d + `L${n(p[p.length - 3]!)} ${n(p[p.length - 2]!)}`;
}
const THIN: Partial<Record<Pen, number>> = { pen: 0.62, pencil: 0.35 };
const isLine = (pen: Pen): boolean => pen === 'highlighter' || pen === 'fineliner' || pen === 'marker';
export function pathData(el: Exclude<El, { t: 'text' }>): string {
  if (el.t === 'shape') return linesOf(el).map((l) => 'M' + l.reduce<string[]>((o, v, i) => { if (i % 3 === 0) o.push(`${n(v)} ${n(l[i + 1]!)}`); return o; }, []).join('L') + (el.shape === 'rect' || el.shape === 'ellipse' ? 'Z' : '')).join('');
  if (el.pen === 'calligraphy') return nib(el.pts, el.size);
  if (isLine(el.pen)) return centre(el.pts);
  // perfect-freehand ignores details under about 3 units, so lines are worked out at one fixed size and scaled back.
  const f = 24 / el.size, pts: number[][] = []; for (let i = 0; i < el.pts.length; i += 3) pts.push([el.pts[i]! * f, el.pts[i + 1]! * f, el.pts[i + 2]!]);
  return outline(getStroke(pts, { size: 24, thinning: THIN[el.pen] ?? 0, smoothing: 0.5, streamline: 0, simulatePressure: false, last: true }).map((p) => [p[0]! / f, p[1]! / f]));
}
const paths = new WeakMap<readonly number[], { key: string; path: Path2D }>();
function pathOf(el: Exclude<El, { t: 'text' }>): Path2D {
  if (el.t === 'shape') return new Path2D(pathData(el));
  const key = `${el.pen}${el.size}`, had = paths.get(el.pts);
  if (had?.key === key) return had.path;
  const path = new Path2D(pathData(el)); paths.set(el.pts, { key, path });
  return path;
}

/* Pencil grain: a small speckled tile in each colour. */
const grains = new Map<string, CanvasPattern | null>();
function grain(x: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  let g = grains.get(color);
  if (g === undefined) {
    const c = document.createElement('canvas'); c.width = c.height = 96; const q = c.getContext('2d');
    if (q) { q.fillStyle = color; let s = 9; for (let i = 0; i < 96 * 96; i++) { s = (s * 48271) % 2147483647; q.globalAlpha = 0.35 + (s / 2147483647) * 0.65; if (s % 7) q.fillRect(i % 96, Math.floor(i / 96), 1, 1); } }
    g = x.createPattern(c, 'repeat'); if (grains.size > 60) grains.clear(); grains.set(color, g);
  }
  return g ?? color;
}
/** Draws one element. `s` is device pixels per board unit, and (cx, cy) is the board point at the canvas's top left. */
export function draw(x: CanvasRenderingContext2D, el: El, cx: number, cy: number, s: number, paper: Paper): void {
  const color = inkOf(el.color, paper), b = boxOf(el);
  if ((b.x1 - b.x0) * s < 1.2 && (b.y1 - b.y0) * s < 1.2) { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = color; x.fillRect((b.x0 - cx) * s, (b.y0 - cy) * s, 1, 1); return; }
  // The big numbers are subtracted here, in full precision, so ink stays sharp however far out you go.
  x.setTransform(s, 0, 0, s, (el.x - cx) * s, (el.y - cy) * s);
  if (el.t === 'text') {
    x.fillStyle = color; x.font = `${el.size}px ${FONT}`; x.textBaseline = 'alphabetic';
    el.text.split('\n').forEach((line, i) => x.fillText(line, 0, el.size * (0.95 + i * LINE)));
    return;
  }
  const path = pathOf(el);
  if (el.t === 'shape' || isLine(el.pen)) {
    x.lineWidth = el.size; x.strokeStyle = color; x.lineJoin = 'round'; x.lineCap = 'round';
    if (el.t === 'stroke' && el.pen === 'highlighter') { x.lineCap = 'butt'; x.globalAlpha = GLOW; if (!PAPER[paper].dark) x.globalCompositeOperation = 'multiply'; }
    x.stroke(path); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    return;
  }
  if (el.pen === 'pencil') { const g = grain(x, color); if (typeof g !== 'string') g.setTransform(new DOMMatrix().scale(Math.max(1 / s, el.size / 9))); x.fillStyle = g; } else x.fillStyle = color;
  x.fill(path);
}
let ruler: CanvasRenderingContext2D | null = null;
export function measure(text: string, size: number): { w: number; h: number } {
  ruler ??= document.createElement('canvas').getContext('2d'); const lines = text.split('\n');
  if (!ruler) return { w: text.length * size * 0.5, h: lines.length * size * LINE };
  ruler.font = `100px ${FONT}`; // measured large and scaled, so tiny text is measured well too
  return { w: (Math.max(...lines.map((l) => ruler!.measureText(l).width)) * size) / 100, h: lines.length * size * LINE };
}

/* ---------- SVG ---------- */
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function svg(els: readonly El[], paper: Paper, box: { x0: number; y0: number; x1: number; y1: number }): string {
  const w = n(box.x1 - box.x0), h = n(box.y1 - box.y0), blend = PAPER[paper].dark ? '' : ' style="mix-blend-mode:multiply"';
  const marks = els.map((el) => {
    const c = esc(inkOf(el.color, paper)), at = `transform="translate(${n(el.x - box.x0)} ${n(el.y - box.y0)})"`;
    if (el.t === 'text') return `<text ${at} fill="${c}" font-family="${esc(FONT)}" font-size="${n(el.size)}" xml:space="preserve">${el.text.split('\n').map((l, i) => `<tspan x="0" y="${n(el.size * (0.95 + i * LINE))}">${esc(l)}</tspan>`).join('')}</text>`;
    const d = pathData(el);
    if (el.t === 'shape' || isLine(el.pen)) { const glow = el.t === 'stroke' && el.pen === 'highlighter'; return `<path ${at} d="${d}" fill="none" stroke="${c}" stroke-width="${n(el.size)}" stroke-linejoin="round" stroke-linecap="${glow ? 'butt' : 'round'}"${glow ? ` stroke-opacity="${GLOW}"${blend}` : ''}/>`; }
    return `<path ${at} d="${d}" fill="${c}"${el.pen === 'pencil' ? ' fill-opacity=".8"' : ''}/>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${PAPER[paper].bg}"/>\n${marks}\n</svg>`;
}
export type { Stroke };
