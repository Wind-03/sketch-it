import { useEffect, useState, type CSSProperties } from 'react';
import { SIZES, sizeKey, type Board } from '../board';
import { PAPER, inkOf } from '../ink';
import { PENS, SHAPES, isColor, type Tool } from '../model';
import { Icon, PenArt, TOOL_NAMES } from './art';

const COLORS: [string, string][] = [['ink', 'Ink'], ['#e5261f', 'Red'], ['#ff7a00', 'Orange'], ['#ffc400', 'Yellow'], ['#17a34a', 'Green'], ['#00a7b5', 'Teal'], ['#1b6cff', 'Blue'], ['#7a3ff2', 'Violet'], ['#f0409b', 'Pink'], ['#8a5a36', 'Brown'], ['#8b949b', 'Grey']];
const readMine = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem('stretch.colours') ?? '[]'); return Array.isArray(v) ? v.filter(isColor).slice(0, 3) : []; } catch { return []; } };

export function Tray({ b }: { b: Board }) {
  const [mine, setMine] = useState(readMine), range = SIZES[sizeKey(b.tool)], rubbing = b.tool === 'rubber' || b.tool === 'lifter', paper = b.sheet.paper, custom = b.color === 'ink' ? PAPER[paper].ink : b.color;
  useEffect(() => { try { localStorage.setItem('stretch.colours', JSON.stringify(mine)); } catch { /* private mode */ } }, [mine]);
  const keepMine = () => { if (b.color !== 'ink' && !COLORS.some(([c]) => c === b.color) && mine[0] !== b.color) setMine([b.color, ...mine.filter((c) => c !== b.color)].slice(0, 3)); };
  const tool = (t: Tool, body: React.ReactNode, cls = 'tool') => <button key={t} type="button" className={cls} aria-pressed={b.tool === t} aria-label={TOOL_NAMES[t][0]} title={`${TOOL_NAMES[t][0]} (${TOOL_NAMES[t][1]})`} onClick={() => b.setTool(t)}>{body}</button>;
  const dot = (c: string, name: string) => <button key={c} type="button" className="dot" style={{ '--c': inkOf(c, paper) } as CSSProperties} aria-pressed={b.color === c} aria-label={name} title={name} onClick={() => b.setColor(c)} />;
  return (
    <div className="tray" style={{ '--c': inkOf(b.color, paper) } as CSSProperties}>
      <div className="mix">
        <div className="dots" role="group" aria-label="Colours">{COLORS.map(([c, n]) => dot(c, n))}{mine.map((c) => dot(c, `Your colour ${c}`))}
          <label className="any" title="Mix your own colour"><input type="color" aria-label="Mix your own colour" value={custom} onChange={(e) => b.setColor(e.target.value.toLowerCase())} onBlur={keepMine} /></label></div>
        {range && <label className="size"><span className="nib" aria-hidden="true"><i style={{ width: Math.min(30, b.size), height: Math.min(30, b.size), background: rubbing ? '#f7b9c1' : undefined }} /></span><span className="sr">Size</span><input type="range" min={range[0]} max={range[1]} step="0.5" value={b.size} onChange={(e) => b.setSize(Number(e.target.value))} /></label>}
      </div>
      <div className="ledge" role="toolbar" aria-label="Tools">
        <div className="pair">{tool('select', <Icon of="select" />)}{tool('hand', <Icon of="hand" />)}</div>
        <div className="pens">{PENS.map((p) => tool(p, <PenArt kind={p} />, 'stand'))}</div>
        <div className="pens">{(['rubber', 'lifter'] as const).map((p) => tool(p, <PenArt kind={p} />, 'stand'))}</div>
        <div className="pair four">{SHAPES.map((s) => tool(s, <Icon of={s} />))}</div>
        <div className="pair one">{tool('text', <Icon of="text" />)}</div>
      </div>
    </div>
  );
}
