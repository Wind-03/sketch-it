import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Board } from '../board';
import { LINE, inkOf, measure } from '../ink';

/** The box you type in. It sits exactly where the words will land. */
export function Words({ b }: { b: Board }) { const w = b.editing; return w && <Typing key={`${w.id}${w.x}${w.y}`} b={b} />; }
function Typing({ b }: { b: Board }) {
  const w = b.editing, ref = useRef<HTMLTextAreaElement>(null), [text, setText] = useState(w?.text ?? '');
  useEffect(() => { const t = ref.current; t?.focus({ preventScroll: true }); t?.setSelectionRange(t.value.length, t.value.length); }, []);
  useLayoutEffect(() => {
    const put = () => { const t = ref.current; if (!t || !w) return; const c = b.sheet.cam, m = measure(text || 'Type here', w.size), f = w.size * c.k; Object.assign(t.style, { left: `${(w.x - c.x) * c.k}px`, top: `${(w.y - c.y) * c.k}px`, fontSize: `${f}px`, width: `${m.w * c.k + f}px`, height: `${m.h * c.k + 4}px` }); };
    put(); return b.onView(put);
  }, [b, w, text]);
  if (!w) return null;
  return <textarea ref={ref} className="words" style={{ color: inkOf(w.color, b.sheet.paper), lineHeight: LINE }} aria-label="Words on the board" placeholder="Type here" value={text} maxLength={20000} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={() => b.typed(text)} onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
