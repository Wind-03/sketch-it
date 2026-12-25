import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { pathData, svg } from '../src/ink';
import { PENS, boxOf, hits, makeStroke, readEl, readFile, rub, scale, shift, tidy, type El, type ShapeEl, type Stroke, type TextEl } from '../src/model';

const line = (x0: number, y0: number, x1: number, y1: number, ox = 0, oy = 0): Stroke => makeStroke({ id: 'a', z: 1, color: 'ink', size: 4 }, 'pen', [x0, y0, 0.5, x1, y1, 0.5], ox, oy);
const ends = (e: El) => { const s = e as Stroke, n = s.pts.length; return [s.x, s.x + s.pts[n - 3]!].map(Math.round); };

test('rubbing the middle of a line leaves two pieces either side', () => {
  const left = rub(line(0, 0, 100, 0), 50, -20, 50, 20, 10); assert.equal(left?.length, 2);
  const [a, b] = left!.map(ends); assert.ok(a![0] === 0 && a![1]! >= 35 && a![1]! <= 40, String(a)); assert.ok(b![1] === 100 && b![0]! >= 60 && b![0]! <= 65, String(b));
  assert.equal(new Set(left!.map((e) => e.id)).size, 2);
});
test('rubbing an end shortens it, all of it removes it, a miss changes nothing', () => {
  assert.equal(rub(line(0, 0, 100, 0), 0, 0, 0, 0, 10)?.length, 1); assert.deepEqual(rub(line(0, 0, 100, 0), 0, 0, 100, 0, 10), []); assert.equal(rub(line(0, 0, 100, 0), 50, 40, 60, 40, 10), null);
});
test('a fast rub across a gap between points still cuts', () => assert.equal(rub(line(0, 0, 10_000, 0), 5000, -300, 5001, 300, 5)?.length, 2));
test('rubbing far from the start works just the same', () => { const o = 5e9, left = rub(line(0, 0, 100, 0, o, o), o + 50, o - 20, o + 50, o + 20, 10); assert.equal(left?.length, 2); });
test('rubbing a box turns it into loose lines', () => { const s: ShapeEl = { t: 'shape', shape: 'rect', id: 'r', z: 1, color: '#e5261f', size: 4, x: 0, y: 0, w: 100, h: 60 }, left = rub(s, 50, 0, 50, 0, 8); assert.ok(left?.length === 2 && left.every((e) => e.t === 'stroke' && e.color === '#e5261f')); });
test('finding, moving and scaling', () => {
  const l = line(0, 0, 100, 100); assert.ok(hits(l, 50, 51, 2)); assert.ok(!hits(l, 80, 20, 2)); const m = shift(l, 10, 0); assert.equal((m as Stroke).pts, l.pts); assert.equal(boxOf(m).x0 - boxOf(l).x0, 10);
  const b = scale(l, 0, 0, 2) as Stroke; assert.equal(b.pts[3], 200); assert.equal(b.pts[5], 0.5); assert.equal(b.size, 8);
});
test('holding still tidies a wobbly line, box and oval, and leaves a scribble alone', () => {
  const w = (i: number) => Math.sin(i * 1.7) * 2, make = (n: number, f: (t: number) => [number, number]) => Array.from({ length: n }, (_, i) => { const [x, y] = f(i / (n - 1)); return [x + w(i), y + w(i + 5), 0.5]; }).flat();
  assert.equal(tidy(make(30, (t) => [t * 200, t * 50]))?.length, 6); assert.equal(tidy(make(60, (t) => [100 * Math.cos(t * 6.28), 60 * Math.sin(t * 6.28)]))?.length, 65 * 3);
  assert.equal(tidy(make(80, (t) => { const q = t * 4, s = Math.floor(q) % 4, u = q % 1; return s === 0 ? [u * 200, 0] : s === 1 ? [200, u * 120] : s === 2 ? [200 - u * 200, 120] : [0, 120 - u * 120]; }))?.length, 15);
  assert.equal(tidy(make(80, (t) => [t * 200, Math.sin(t * 25) * 60])), null);
});
test('a tampered file can’t bring in anything but plain marks', () => {
  const ok = { t: 'text', id: 'x', z: 1, color: '#112233', size: 10, x: 0, y: 0, w: 5, h: 5, text: 'hi', evil: 1 }; assert.equal('evil' in readEl(ok)!, false);
  for (const c of [{ color: 'red" onload="alert(1)' }, { size: 0 }, { size: '9' }, { x: Infinity }, { t: 'script' }, { text: 5 }, { w: null }]) assert.equal(readEl({ ...ok, ...c }), null, JSON.stringify(c));
  assert.notEqual(readEl({ ...ok, id: '"><img>' })!.id, '"><img>'); assert.equal(readEl({ ...ok, t: 'stroke', pen: 'pen', pts: [0, 0] }), null); assert.equal(readEl({ ...ok, t: 'stroke', pen: 'pen', pts: [0, 0, 'a'] }), null);
  assert.throws(() => readFile('{}')); assert.throws(() => readFile('nope')); assert.equal(readFile(JSON.stringify({ app: 'stretch', sheets: [{ name: 'A', els: [ok, 7] }, 3] }))[0]!.els.length, 1);
});
test('words are escaped in SVG', () => { const t: TextEl = { t: 'text', id: 'x', z: 1, color: 'ink', size: 10, x: 0, y: 0, w: 5, h: 5, text: '</text><script>alert(1)</script>' }; assert.ok(!svg([t], 'white', { x0: 0, y0: 0, x1: 9, y1: 9 }).includes('<script')); });
test('every pen draws a real path, even for a dot', () => { for (const pen of PENS) for (const pts of [[0, 0, 0.5], [0, 0, 0.5, 9, 4, 0.7], [0, 0, 0.5, 9, 4, 0.7, 20, 0, 0.4]]) { const d = pathData({ ...line(0, 0, 1, 1), pen, pts }); assert.match(d, /^M/, pen); assert.doesNotMatch(d, /NaN|undefined|Infinity/); } });
test('a line drawn zoomed right in keeps its shape to the very end', () => {
  const wave = (k: number) => Array.from({ length: 51 }, (_, i) => [(i * 8) / k, (18 * Math.sin(i / 3.5)) / k, 0.5]).flat(), nums = (k: number) => pathData({ ...line(0, 0, 1, 1), size: 6 / k, pts: wave(k) }).match(/-?[\d.]+/g)!.map((v) => Number(v) * k), a = nums(1), b = nums(40);
  assert.equal(a.length, b.length); assert.ok(a.every((v, i) => Math.abs(v - b[i]!) < 0.05));
});
test('nothing writes raw HTML', () => { for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' })) if (/\.tsx?$/.test(f)) assert.doesNotMatch(readFileSync(`src/${f}`, 'utf8'), /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, f); });
