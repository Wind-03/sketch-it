import { useLayoutEffect, useRef } from 'react';
import type { Board } from '../board';
import { Icon } from './art';

export function SelectionBar({ b }: { b: Board }) {
  const ref = useRef<HTMLDivElement>(null), n = b.sel.size;
  useLayoutEffect(() => {
    const put = () => { const el = ref.current, s = b.selBox(); if (!el || !s) return; const c = b.sheet.cam, x = ((s.x0 + s.x1) / 2 - c.x) * c.k, top = (s.y0 - c.y) * c.k - 60, low = (s.y1 - c.y) * c.k + 14, half = el.offsetWidth / 2 + 8; el.style.left = `${Math.max(half, Math.min(b.w - half, x))}px`; el.style.top = `${Math.max(8, Math.min(b.h - 220, top > 8 ? top : low))}px`; el.style.visibility = b.busy ? 'hidden' : 'visible'; };
    put(); return b.onView(put);
  });
  if (!n) return null;
  const go = (name: string, icon: 'copy' | 'front' | 'back' | 'bin', f: () => void) => <button type="button" aria-label={name} title={name} onClick={f}><Icon of={icon} /></button>;
  return <div className="bar" ref={ref} role="toolbar" aria-label="Selection"><span>{n}</span>{go('Duplicate', 'copy', () => b.duplicate())}{go('Bring to front', 'front', () => b.toFront())}{go('Send to back', 'back', () => b.toBack())}{go('Delete', 'bin', () => b.remove())}</div>;
}
