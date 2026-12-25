import { useEffect, useRef, useState } from 'react';
import type { Board } from '../board';
import { copyPng, openBoard, saveBoard, savePng, saveSvg } from '../files';
import { GRIDS, PAPERS, type Grid, type Paper } from '../model';
import { Icon } from './art';

const PAPER_NAMES: Record<Paper, string> = { white: 'White', slate: 'Slate', blueprint: 'Blueprint' }, GRID_NAMES: Record<Grid, string> = { dots: 'Dots', squares: 'Squares', cells: 'Cells', plain: 'Plain' };
export type Run = (job: () => void | Promise<void>, done?: string) => void;
export function Menu({ b, run, help }: { b: Board; run: Run; help(): void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) return; const away = (e: Event) => { if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc); return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); }; }, [open]);
  const item = (name: string, f: () => void) => <button type="button" onClick={() => { setOpen(false); f(); }}>{name}</button>, what = b.sel.size ? 'the selection' : 'this sheet';
  return (
    <div className="corner" ref={box}>
      <button type="button" className="open" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Icon of="menu" /></button>
      {open && <div className="menu">
        <h2>Paper</h2><div className="pick">{PAPERS.map((p) => <button key={p} type="button" className={p} aria-pressed={b.sheet.paper === p} onClick={() => b.edit({ paper: p })}>{PAPER_NAMES[p]}</button>)}</div>
        <div className="pick">{GRIDS.map((g) => <button key={g} type="button" aria-pressed={b.sheet.grid === g} onClick={() => b.edit({ grid: g })}>{GRID_NAMES[g]}</button>)}</div>
        <h2>Export {what}</h2>{item('Save as a picture (PNG)', () => run(() => savePng(b)))}{item('Save as SVG', () => run(() => saveSvg(b)))}{item('Copy as a picture', () => run(() => copyPng(b), 'Copied as a picture'))}
        <h2>All sheets</h2>{item('Save the board to a file', () => run(() => saveBoard(b)))}{item('Open a board file', () => file.current?.click())}
        <hr />{item('Clear this sheet', () => b.clear())}{item('Shortcuts', help)}
        <p>{b.unsaved ? 'This browser isn’t letting the board save itself. Save it to a file before you close the page.' : 'Everything saves by itself, in this browser only.'}</p></div>}
      <input ref={file} type="file" accept=".stretch,.json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(() => openBoard(b, f)); }} />
    </div>
  );
}
