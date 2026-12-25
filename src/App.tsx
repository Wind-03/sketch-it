import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
} from "react";
import { Board } from "./board";
import { openBoard } from "./files";
import { Foot } from "./ui/Foot";
import { Help } from "./ui/Help";
import { SelectionBar } from "./ui/SelectionBar";
import { Tray } from "./ui/Tray";
import { Words } from "./ui/Words";

const board = new Board();
void board.load();
function useBoard(): Board {
  useSyncExternalStore(board.subscribe, () => board.version);
  return board;
}

export function App() {
  const b = useBoard(),
    area = useRef<HTMLDivElement>(null),
    back = useRef<HTMLCanvasElement>(null),
    ink = useRef<HTMLCanvasElement>(null),
    live = useRef<HTMLCanvasElement>(null),
    [help, setHelp] = useState(false);
  useEffect(() => {
    if (!area.current || !back.current || !ink.current || !live.current) return;
    b.onHelp = () => setHelp(true);
    return b.mount(area.current, back.current, ink.current, live.current);
  }, [b]);
  const run = useCallback(
    (job: () => void | Promise<void>, done?: string) => {
      void (async () => {
        try {
          await job();
          if (done) b.say(done);
        } catch (e) {
          b.say(
            e instanceof Error && !(e instanceof DOMException)
              ? e.message
              : "The browser didn’t allow that here.",
          );
        }
      })();
    },
    [b],
  );
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) run(() => openBoard(b, f));
  };
  const empty = b.ready && b.els().length === 0 && !b.editing && !b.busy;
  return (
    <div
      className={`app ${b.sheet.paper}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={drop}
    >
      <div className="area" ref={area}>
        <canvas ref={back} aria-hidden="true" />
        <canvas
          ref={ink}
          role="img"
          aria-label={`Whiteboard, ${b.sheet.name}, ${b.els().length} marks`}
        />
        <canvas ref={live} aria-hidden="true" />
        {empty && (
          <p className="hint">
            Draw anywhere.
            <br />
            The board keeps going.
          </p>
        )}
        <Words b={b} />
        <SelectionBar b={b} />
        <Tray b={b} />
      </div>
      <Foot b={b} run={run} help={() => setHelp(true)} />
      <div className="note" role="status">
        {b.notice && (
          <p>
            {b.notice.text}
            {b.notice.undo && (
              <button
                type="button"
                onClick={() => {
                  const u = b.notice?.undo;
                  b.notice = null;
                  u?.();
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>
      {help && <Help close={() => setHelp(false)} />}
    </div>
  );
}
