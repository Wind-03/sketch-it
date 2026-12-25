import { useEffect, useRef } from 'react';
import { KEYS } from '../board';
import { TOOL_NAMES } from './art';

const MOVES: [string, string][] = [['Slide the board', 'Scroll, two fingers, or hold Space and drag'], ['Zoom', 'Ctrl and scroll, or pinch'], ['See everything', '0'], ['Tidy a shape', 'Draw a line, box or oval and hold still at the end'], ['Perfect squares and angles', 'Hold Shift while drawing a shape'], ['Thinner or thicker', '[ and ]'], ['Rubber, whole-mark eraser', 'E, Shift E'], ['Undo, redo', 'Ctrl Z, Ctrl Shift Z'], ['Select everything', 'Ctrl A'], ['Copy, paste, duplicate', 'Ctrl C, Ctrl V, Ctrl D'], ['Nudge the selection', 'Arrow keys, with Shift for more'], ['Finish typing', 'Esc']];
export function Help({ close }: { close(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return <dialog ref={ref} aria-labelledby="hh" onClose={close} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}><div>
    <h1 id="hh">Shortcuts</h1><dl>{MOVES.map(([a, k]) => <div key={a}><dt>{a}</dt><dd>{k}</dd></div>)}</dl>
    <ul>{Object.entries(KEYS).map(([k, t]) => <li key={k}><kbd>{k.toUpperCase()}</kbd> {TOOL_NAMES[t][0]}</li>)}</ul><p>On a Mac, use Cmd wherever it says Ctrl.</p><button type="button" onClick={() => ref.current?.close()}>Close</button></div></dialog>;
}
