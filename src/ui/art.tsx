import type { ReactNode } from 'react';
import type { Pen, Shape, Tool } from '../model';

const Body = ({ x = 8, w = 24, y = 40, fill }: { x?: number; w?: number; y?: number; fill: string }) => <><path d={`M${x} ${y}h${w}v80h-${w}z`} fill={fill} /><path d={`M${x + w * 0.66} ${y}h${w * 0.34}v80h-${w * 0.34}z`} fill="#0002" /><path d={`M${x + w * 0.14} ${y}h${w * 0.12}v80h-${w * 0.12}z`} fill="#fff6" /></>;
const PEN_ART: Record<Pen, ReactNode> = {
  pen: <><path d="M20 4 28 30l-3 8H15l-3-8z" fill="#c9ced3" /><path d="M20 4 28 30l-3 8h-5z" fill="#969da4" /><path d="M20 6v18" stroke="#111" strokeWidth="1.4" /><circle cx="20" cy="25" r="2" fill="#111" /><path d="M20 4l2.4 8h-4.8z" fill="var(--c)" /><path d="M11 38h18v6H11z" fill="var(--c)" /><Body x={9} w={22} y={44} fill="#22282e" /><path d="M9 58h22v3H9z" fill="#ffd21f" /></>,
  fineliner: <><path d="M18.6 5h2.8v12h-2.8z" fill="var(--c)" /><path d="M16.5 15h7l3 17h-13z" fill="#aab1b7" /><path d="M20 15h3.5l3 17H20z" fill="#858d94" /><Body x={11} w={18} y={32} fill="#f4f5f6" /><path d="M11 40h18v5H11z" fill="var(--c)" /></>,
  pencil: <><path d="M20 4 31 38H9z" fill="#eccb98" /><path d="M20 4 31 38H20z" fill="#d6ac70" /><path d="M20 4l4 12.5h-8z" fill="var(--c)" /><path d="M9 37q3-5 6 0 5-5 10 0 3-5 6 0v5H9z" fill="var(--c)" /><Body x={9} w={22} y={41} fill="var(--c)" /><path d="M16 40h8v80h-8z" fill="#fff3" /></>,
  marker: <><path d="M14 9q6-6 12 0v13H14z" fill="var(--c)" /><path d="M11 22h18l3 14H8z" fill="#d5dadd" /><path d="M20 22h9l3 14H20z" fill="#b1b8bd" /><Body x={5} w={30} y={36} fill="#fbfbfb" /><path d="M5 50h30v22H5z" fill="var(--c)" /><path d="M25 50h10v22H25z" fill="#0002" /></>,
  highlighter: <><path d="M12 17 28 7v17H12z" fill="var(--c)" /><path d="M9 24h22l3 13H6z" fill="#353c42" /><Body x={4} w={32} y={37} fill="var(--c)" /><path d="M4 46h32v3H4z" fill="#0003" /></>,
  calligraphy: <><path d="M12 14 28 6l-1 16H13z" fill="#cfa748" /><path d="M20 10l8-4-1 16h-7z" fill="#a5802c" /><path d="M12 14 28 6l-.2 4L12.200 17z" fill="var(--c)" /><path d="M13 22h14l3 14H10z" fill="#5a2f1d" /><Body x={9} w={22} y={36} fill="#7d432b" /><path d="M9 44h22v4H9z" fill="#cfa748" /></>,
};
const RUBBERS = {
  rubber: <><path d="M6 14q0-6 6-6h16q6 0 6 6v20H6z" fill="#f7b9c1" /><path d="M23 8h5q6 0 6 6v20H23z" fill="#e89aa5" /><path d="M4 32h32v88H4z" fill="#1b6cff" /><path d="M25 32h11v88H25z" fill="#0b4fcb" /><path d="M4 40h32v5H4z" fill="#fff" /></>,
  lifter: <><path d="M7 26h26v10H7z" fill="#333a40" /><path d="M10 8h20l3 18H7z" fill="#ff5a4d" /><path d="M20 8h10l3 18H20z" fill="#d83a2f" /><path d="M14 13l12 9m0-9-12 9" stroke="#fff" strokeWidth="3" strokeLinecap="round" /><Body x={9} w={22} y={36} fill="#e4e7e9" /></>,
};
export const PenArt = ({ kind }: { kind: Pen | 'rubber' | 'lifter' }) => <svg className="pen" viewBox="0 0 40 120" aria-hidden="true">{kind === 'rubber' || kind === 'lifter' ? RUBBERS[kind] : PEN_ART[kind]}</svg>;

const D: Record<Shape | 'select' | 'hand' | 'text' | 'undo' | 'redo' | 'menu' | 'fit' | 'plus' | 'minus' | 'front' | 'back' | 'copy' | 'bin' | 'map' | 'close', string> = {
  line: 'M5 19 19 5', arrow: 'M5 19 19 5M10 5h9v9', rect: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', select: 'M6 3l13 9-6 1.5L10 20z', hand: 'M8 12V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11 6a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4.5-1.5-6-4l-2-4c-.5-1.5 1.5-2.5 2.5-1z', text: 'M5 7V4h14v3M12 4v16M9 20h6',
  undo: 'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', redo: 'M15 5l5 5-5 5M20 10H10a5 5 0 0 0 0 10h3', menu: 'M4 7h16M4 12h16M4 17h16', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', front: 'M12 20V8M7 12l5-5 5 5M5 4h14', back: 'M12 4v12M7 12l5 5 5-5M5 20h14', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', close: 'M6 6l12 12M18 6 6 18',
};
export const Icon = ({ of }: { of: keyof typeof D }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={D[of]} /></svg>;
export const TOOL_NAMES: Record<Tool, [string, string]> = { select: ['Select and move', 'V'], hand: ['Slide the board', 'H'], pen: ['Fountain pen', 'P'], fineliner: ['Fineliner', 'F'], pencil: ['Pencil', 'N'], marker: ['Marker', 'M'], highlighter: ['Highlighter', 'Y'], calligraphy: ['Calligraphy pen', 'C'], rubber: ['Rubber: rubs out what it touches', 'E'], lifter: ['Whole-mark eraser: removes entire lines', 'Shift E'], line: ['Line', 'L'], arrow: ['Arrow', 'A'], rect: ['Box', 'R'], ellipse: ['Oval', 'O'], text: ['Words', 'T'] };
