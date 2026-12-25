/** Saving pictures and boards out, and bringing boards back in. */
import type { Board } from './board';
import { PAPER, draw, svg } from './ink';
import { boxAll, readFile, type BoardFile, type Box, type El } from './model';

function give(data: Blob, name: string): void {
  const a = document.createElement('a'), url = URL.createObjectURL(data); a.href = url; a.download = name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'board'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** What to export: the selection if there is one, otherwise the whole sheet, with a margin. */
function subject(b: Board): { els: readonly El[]; box: Box } {
  const els = b.sel.size ? b.chosen() : b.els(), box = boxAll(els); if (!box) throw new Error('There’s nothing on this sheet yet.');
  const m = Math.max(box.x1 - box.x0, box.y1 - box.y0) * 0.03 + 4; return { els, box: { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m } };
}
async function png(b: Board): Promise<Blob> {
  const { els, box } = subject(b), w = box.x1 - box.x0, h = box.y1 - box.y0, s = Math.min(Math.max(2, 1200 / Math.max(w, h)), 8000 / Math.max(w, h), Math.sqrt(3e7 / (w * h))), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const x = c.getContext('2d'); if (!x) throw new Error('This browser couldn’t make the picture.');
  for (const e of els) draw(x, e, box.x0, box.y0, s, b.sheet.paper);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; x.fillStyle = PAPER[b.sheet.paper].bg; x.fillRect(0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((d) => (d ? ok(d) : no(new Error('This browser couldn’t make the picture.'))), 'image/png'));
}
export const savePng = async (b: Board): Promise<void> => give(await png(b), `${b.sheet.name}.png`);
export const saveSvg = (b: Board): void => { const { els, box } = subject(b); give(new Blob([svg(els, b.sheet.paper, box)], { type: 'image/svg+xml' }), `${b.sheet.name}.svg`); };
export async function copyPng(b: Board): Promise<void> { subject(b); await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(b) })]); }
export async function saveBoard(b: Board): Promise<void> { const file: BoardFile = { app: 'stretch', version: 1, sheets: await b.everything() }; give(new Blob([JSON.stringify(file)], { type: 'application/json' }), 'My board.stretch'); }
export async function openBoard(b: Board, f: File): Promise<void> { if (f.size > 300e6) throw new Error('That file is too big to open.'); const list = readFile(await f.text()); if (!list.length) throw new Error('That board has no sheets in it.'); await b.bring(list); }
