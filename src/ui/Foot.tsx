import { useEffect, useRef, useState } from 'react';
import type { Board } from '../board';
import type { Sheet } from '../model';
import { Icon } from './art';
import { MiniMap } from './Map';
import { Menu, type Run } from './Menu';

function Tab({ b, s }: { b: Board; s: Sheet }) {
  const on = b.sheet.id === s.id, [naming, setNaming] = useState(false), ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [on]);
  const done = (v: string) => { setNaming(false); const name = v.trim().slice(0, 40); if (name && name !== s.name) b.edit({ name }, s.id); };
  if (naming) return <input className="rename" aria-label="Sheet name" autoFocus defaultValue={s.name} maxLength={40} onFocus={(e) => e.target.select()} onBlur={(e) => done(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(false); }} />;
  return <span className={on ? 'tab on' : 'tab'}><button ref={ref} type="button" aria-current={on ? 'true' : undefined} title={on ? 'Press to rename' : undefined} onClick={() => (on ? setNaming(true) : void b.show(s.id))}>{s.name}</button>{on && b.sheets.length > 1 && <button type="button" className="x" aria-label={`Delete ${s.name}`} title="Delete this sheet" onClick={() => void b.dropSheet(s.id)}><Icon of="close" /></button>}</span>;
}
export function Foot({ b, run, help }: { b: Board; run: Run; help(): void }) {
  const zoom = useRef<HTMLButtonElement>(null), [map, setMap] = useState(() => matchMedia('(min-width:900px)').matches);
  useEffect(() => {
    const put = () => { const k = b.sheet.cam.k * 100; if (zoom.current) zoom.current.textContent = `${k < 10 ? k.toFixed(1) : Math.round(k)}%`; };
    put(); return b.onView(put);
  }, [b]);
  const act = (name: string, icon: 'undo' | 'redo' | 'fit' | 'plus' | 'minus' | 'map', f: () => void, off = false, on?: boolean) => <button type="button" className="i" aria-label={name} title={name} disabled={off} aria-pressed={on} onClick={f}><Icon of={icon} /></button>;
  return (
    <footer className="foot">
      {map && <MiniMap b={b} />}
      <div className="group"><Menu b={b} run={run} help={help} />{act('Undo (Ctrl Z)', 'undo', () => b.undo(), !b.canUndo)}{act('Redo (Ctrl Shift Z)', 'redo', () => b.redo(), !b.canRedo)}</div>
      <nav className="tabs" aria-label="Sheets">{b.sheets.map((s) => <Tab key={s.id} b={b} s={s} />)}<button type="button" className="i" aria-label="Add a sheet" title="Add a sheet" onClick={() => b.addSheet()}><Icon of="plus" /></button></nav>
      <div className="group">
        {act('Zoom out (Ctrl −)', 'minus', () => b.zoomAt(b.sheet.cam.k / 1.25))}<button type="button" className="zoom" ref={zoom} title="Back to 100%" onClick={() => b.zoomAt(1)}>100%</button>{act('Zoom in (Ctrl +)', 'plus', () => b.zoomAt(b.sheet.cam.k * 1.25))}
        {act('Show everything (0)', 'fit', () => b.fit())}{act('Map', 'map', () => setMap(!map), false, map)}</div>
    </footer>
  );
}
