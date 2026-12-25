import { useEffect, useRef, type PointerEvent as PE } from 'react';
import type { Board } from '../board';
import { PAPER, inkOf } from '../ink';
import { boxAll, boxOf, join, linesOf } from '../model';

/** A small map of everything on the sheet, with a frame around what's on screen. Press or drag to go there. */
export function MiniMap({ b }: { b: Board }) {
  const ref = useRef<HTMLCanvasElement>(null), scale = useRef({ x: 0, y: 0, s: 1 });
  useEffect(() => {
    const c = ref.current, x = c?.getContext('2d'); if (!c || !x) return; let timer = 0;
    const paint = () => {
      timer = 0; const W = 200, H = 130, d = Math.min(devicePixelRatio || 1, 2); c.width = W * d; c.height = H * d; const p = PAPER[b.sheet.paper], view = b.viewBox(), all = join(boxAll(b.els()), view), s = Math.min((W - 12) / (all.x1 - all.x0), (H - 12) / (all.y1 - all.y0)), ox = (all.x0 + all.x1) / 2 - W / 2 / s, oy = (all.y0 + all.y1) / 2 - H / 2 / s; scale.current = { x: ox, y: oy, s };
      x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = p.bg; x.fillRect(0, 0, W, H);
      for (const e of b.els()) {
        const color = inkOf(e.color, b.sheet.paper); x.strokeStyle = x.fillStyle = color; x.lineWidth = Math.max(0.8, e.size * s); x.globalAlpha = e.t === 'stroke' && e.pen === 'highlighter' ? 0.4 : 1;
        if (e.t === 'text') { const q = boxOf(e); x.globalAlpha = 0.6; x.fillRect((q.x0 - ox) * s, (q.y0 - oy) * s, Math.max(1, (q.x1 - q.x0) * s), Math.max(1, (q.y1 - q.y0) * s * 0.6)); continue; }
        x.beginPath(); for (const l of linesOf(e)) { const hop = Math.max(1, Math.floor(l.length / 3 / 40)) * 3; for (let i = 0; i < l.length; i += hop) x.lineTo((e.x + l[i]! - ox) * s, (e.y + l[i + 1]! - oy) * s); } x.stroke();
      }
      x.globalAlpha = 1; x.strokeStyle = '#1b6cff'; x.lineWidth = 2; x.strokeRect((view.x0 - ox) * s, (view.y0 - oy) * s, Math.max(3, (view.x1 - view.x0) * s), Math.max(3, (view.y1 - view.y0) * s));
    };
    const ask = () => { timer ||= window.setTimeout(paint, 90); }, a = b.onView(ask), z = b.subscribe(ask); paint();
    return () => { a(); z(); clearTimeout(timer); };
  }, [b]);
  const held = useRef<{ x: number; y: number; s: number } | null>(null);
  const go = (e: PE<HTMLCanvasElement>) => { const m = held.current; if (!m) return; const r = e.currentTarget.getBoundingClientRect(), k = b.sheet.cam.k; b.look(m.x + (e.clientX - r.left) / m.s - b.w / 2 / k, m.y + (e.clientY - r.top) / m.s - b.h / 2 / k); };
  return <canvas className="map" ref={ref} role="img" aria-label="Map of the sheet" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { ...scale.current }; go(e); }} onPointerMove={go} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }} />;
}
