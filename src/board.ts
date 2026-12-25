
import * as db from "./db";
import { PAPER, draw, measure } from "./ink";
import {
  FAR,
  MAX_ZOOM,
  MIN_ZOOM,
  boxAll,
  boxOf,
  clamp,
  hits,
  isPen,
  isShape,
  join,
  makeStroke,
  overlaps,
  rub,
  scale,
  shift,
  tidy,
  uid,
  type Box,
  type Camera,
  type El,
  type Pen,
  type Sheet,
  type ShapeEl,
  type TextEl,
  type Tool,
} from "./model";

interface Op {
  del: El[];
  add: El[];
}
interface Page {
  els: Map<string, El>;
  undo: Op[];
  redo: Op[];
}
export interface Editing {
  id: string | null;
  x: number;
  y: number;
  size: number;
  color: string;
  text: string;
}
interface Point {
  x: number;
  y: number;
}
type Action =
  | { do: "pan"; x: number; y: number }
  | {
      do: "draw";
      pen: Pen;
      pts: number[];
      ox: number;
      oy: number;
      raw: Point;
      time: number;
      pressure: number;
      still: Point;
      since: number;
      tidy: number[] | null;
    }
  | { do: "shape"; el: ShapeEl }
  | { do: "erase"; last: Point; before: Map<string, El>; made: Set<string> }
  | { do: "box"; from: Point; to: Point; keep: ReadonlySet<string> }
  | { do: "move"; from: Point; dx: number; dy: number }
  | { do: "size"; ox: number; oy: number; start: number; s: number };

export const SIZES: Record<string, [number, number, number]> = {
  pen: [1, 30, 6],
  fineliner: [1, 16, 3],
  pencil: [2, 40, 8],
  marker: [6, 60, 16],
  highlighter: [10, 80, 28],
  calligraphy: [4, 60, 16],
  rubber: [8, 160, 36],
  lifter: [4, 60, 14],
  shape: [1, 30, 4],
  text: [12, 140, 34],
};
export const sizeKey = (t: Tool): string => (isShape(t) ? "shape" : t);
const HOLD = 520,
  EDGE = 20;
const coarse = (n: number): number => Math.round(n * 1e4) / 1e4;

export class Board {
  sheets: Sheet[] = [];
  sheet: Sheet = {
    id: "loading",
    name: "Sheet 1",
    order: 0,
    paper: "white",
    grid: "dots",
    cam: { x: 0, y: 0, k: 1 },
  };
  tool: Tool = "pen";
  color = "ink";
  sizes: Record<string, number> = Object.fromEntries(
    Object.entries(SIZES).map(([k, v]) => [k, v[2]]),
  );
  sel: ReadonlySet<string> = new Set();
  editing: Editing | null = null;
  pointer: Point | null = null;
  ready = false;
  /** Set when the browser refuses to keep things, so people know to save a file. */
  unsaved = false;
  notice: { text: string; undo?: () => void } | null = null;

  private pages = new Map<string, Page>();
  private page: Page = { els: new Map(), undo: [], redo: [] };
  private order: El[] | null = null;
  private clip: El[] = [];
  private action: Action | null = null;
  private space = false;
  private penSeen = false;
  private touches = new Map<number, Point>();
  private pinch: { d: number; x: number; y: number } | null = null;
  private lead: number | null = null;
  private roamed = false; // has the pointer been clear of the edges since it went down?
  private screen: Point = { x: 0, y: 0 };
  private listeners = new Set<() => void>();
  private viewers = new Set<() => void>();
  version = 0;

  private el!: HTMLElement;
  private back!: CanvasRenderingContext2D;
  private ink!: CanvasRenderingContext2D;
  private live!: CanvasRenderingContext2D;
  private spare = document.createElement("canvas");
  w = 1;
  h = 1;
  private dpr = 1;
  private shown: Camera | null = null; // the camera the ink canvas currently shows
  private dirty: Box | null = null; // part of the board to repaint
  private cost = 0;
  private settle = 0;
  private stretched = false;
  private raf = 0;
  private noticeTimer = 0;
  private camTimer = 0;

  /* ---------- telling others ---------- */
  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  };
  onView = (f: () => void): (() => void) => {
    this.viewers.add(f);
    return () => {
      this.viewers.delete(f);
    };
  };
  private emit(): void {
    this.version++;
    for (const f of this.listeners) f();
    this.wake();
  }
  say(text: string, undo?: () => void): void {
    this.notice = undo ? { text, undo } : { text };
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(
      () => {
        this.notice = null;
        this.emit();
      },
      undo ? 8000 : 3200,
    );
    this.emit();
  }
  private keep(p: Promise<void>): void {
    p.catch(() => {
      if (!this.unsaved) {
        this.unsaved = true;
        this.emit();
      }
    });
  }

  /* ---------- starting up ---------- */
  async load(): Promise<void> {
    try {
      this.sheets = await db.loadSheets();
    } catch {
      this.unsaved = true;
    }
    if (!this.sheets.length) {
      this.sheets = [this.blank("Sheet 1")];
      this.keep(db.saveSheet(this.sheets[0]!));
    }
    let last = "";
    try {
      last = localStorage.getItem("stretch.sheet") ?? "";
      const c = JSON.parse(
        localStorage.getItem("stretch.sizes") ?? "{}",
      ) as Record<string, unknown>;
      for (const [k, r] of Object.entries(SIZES)) {
        const v = c[k];
        if (typeof v === "number") this.sizes[k] = clamp(v, r[0], r[1]);
      }
    } catch {
      /* start fresh */
    }
    await this.show(
      (this.sheets.find((s) => s.id === last) ?? this.sheets[0]!).id,
    );
    this.ready = true;
    this.emit();
  }
  private blank(name: string): Sheet {
    return {
      id: uid(),
      name,
      order: Math.max(0, ...this.sheets.map((s) => s.order)) + 1,
      paper: this.sheet.paper,
      grid: this.sheet.grid,
      cam: { x: -60, y: -60, k: 1 },
    };
  }
  mount(
    el: HTMLElement,
    back: HTMLCanvasElement,
    ink: HTMLCanvasElement,
    live: HTMLCanvasElement,
  ): () => void {
    this.el = el;
    const pen = (c: HTMLCanvasElement) => {
      const x = c.getContext("2d");
      if (!x) throw new Error("Canvas is not available");
      return x;
    };
    this.back = pen(back);
    this.ink = pen(ink);
    this.live = pen(live);
    const size = new ResizeObserver(() => {
      const d = Math.min(devicePixelRatio || 1, 3),
        w = el.clientWidth,
        h = el.clientHeight;
      if (w === this.w && h === this.h && d === this.dpr) return;
      this.w = w;
      this.h = h;
      this.dpr = d;
      for (const c of [back, ink, live, this.spare]) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      this.shown = null;
      this.view();
    });
    size.observe(el);
    const off = new AbortController(),
      on = <K extends keyof HTMLElementEventMap>(
        t: EventTarget,
        k: K,
        f: (e: HTMLElementEventMap[K]) => void,
      ) =>
        t.addEventListener(k, f as EventListener, {
          signal: off.signal,
          passive: false,
        });
    on(el, "pointerdown", (e) => this.down(e));
    on(el, "pointermove", (e) => this.move(e));
    on(el, "pointerup", (e) => this.up(e));
    on(el, "pointercancel", (e) => this.up(e, true));
    on(el, "pointerleave", () => {
      if (!this.action) {
        this.pointer = null;
        this.view();
      }
    });
    on(el, "wheel", (e) => this.wheel(e));
    on(el, "dblclick", (e) => this.twice(e));
    on(el, "contextmenu", (e) => e.preventDefault());
    for (const k of ["touchstart", "touchmove"] as const)
      on(el, k, (e) => {
        if (e.target instanceof HTMLCanvasElement) e.preventDefault();
      });
    // Safari on a Mac reports trackpad pinches this way.
    let z = 1;
    el.addEventListener(
      "gesturestart",
      (e) => {
        e.preventDefault();
        z = this.sheet.cam.k;
      },
      { signal: off.signal },
    );
    el.addEventListener(
      "gesturechange",
      (e) => {
        e.preventDefault();
        const s = (e as Event & { scale?: number }).scale;
        if (s && !this.touches.size)
          this.zoomAt(z * s, this.screen.x, this.screen.y);
      },
      { signal: off.signal },
    );
    on(window, "keydown", (e) => this.key(e));
    on(window, "keyup", (e) => {
      if (e.code === "Space") {
        this.space = false;
        this.cursor();
      }
    });
    window.addEventListener(
      "blur",
      () => {
        this.space = false;
        this.cursor();
      },
      { signal: off.signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) this.saveCam();
      },
      { signal: off.signal },
    );
    void document.fonts?.ready.then(() => {
      this.shown = null;
      this.wake();
    });
    this.cursor();
    return () => {
      off.abort();
      size.disconnect();
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    };
  }

  /* ---------- the camera ---------- */
  private view(): void {
    for (const f of this.viewers) f();
    this.wake();
    clearTimeout(this.camTimer);
    this.camTimer = window.setTimeout(() => this.saveCam(), 500);
  }
  private saveCam(): void {
    if (this.ready) this.keep(db.saveSheet(this.sheet));
  }
  toBoard = (sx: number, sy: number): Point => {
    const c = this.sheet.cam;
    return { x: c.x + sx / c.k, y: c.y + sy / c.k };
  };
  look(x: number, y: number, k = this.sheet.cam.k): void {
    this.sheet.cam = {
      x: clamp(x, -FAR, FAR),
      y: clamp(y, -FAR, FAR),
      k: clamp(k, MIN_ZOOM, MAX_ZOOM),
    };
    this.view();
  }
  pan(dx: number, dy: number): void {
    const c = this.sheet.cam;
    this.look(c.x + dx / c.k, c.y + dy / c.k);
  }
  zoomAt(k: number, sx = this.w / 2, sy = this.h / 2): void {
    const p = this.toBoard(sx, sy),
      z = clamp(k, MIN_ZOOM, MAX_ZOOM);
    this.look(p.x - sx / z, p.y - sy / z, z);
  }
  showBox(b: Box | null, max = 1.5): void {
    if (!b) {
      this.look(-60, -60, 1);
      return;
    }
    const w = Math.max(b.x1 - b.x0, 1e-6),
      h = Math.max(b.y1 - b.y0, 1e-6),
      side = Math.min(60, this.w * 0.08),
      k = clamp(
        Math.min((this.w - side * 2) / w, (this.h - side - 200) / h),
        MIN_ZOOM,
        Math.max(max, this.sheet.cam.k > max && w * max < 20 ? MAX_ZOOM : max),
      );
    this.look(
      (b.x0 + b.x1) / 2 - this.w / 2 / k,
      (b.y0 + b.y1) / 2 - (this.h - 130) / 2 / k,
      k,
    );
  }
  fit(): void {
    this.showBox(boxAll(this.sel.size ? this.chosen() : this.els()));
  }
  viewBox(): Box {
    const a = this.toBoard(0, 0),
      b = this.toBoard(this.w, this.h);
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  }

  /* ---------- what's on the sheet ---------- */
  els(): readonly El[] {
    return (this.order ??= [...this.page.els.values()].sort(
      (a, b) => a.z - b.z,
    ));
  }
  chosen(): El[] {
    return this.els().filter((e) => this.sel.has(e.id));
  }
  get canUndo(): boolean {
    return this.page.undo.length > 0;
  }
  get canRedo(): boolean {
    return this.page.redo.length > 0;
  }
  private top(): number {
    return (this.els().at(-1)?.z ?? 0) + 1;
  }
  private swap(del: Iterable<El>, add: Iterable<El>): void {
    for (const e of del) {
      this.page.els.delete(e.id);
      this.dirty = join(this.dirty, boxOf(e));
    }
    for (const e of add) {
      this.page.els.set(e.id, e);
      this.dirty = join(this.dirty, boxOf(e));
    }
    this.order = null;
  }
  private store(op: Op): void {
    const now = new Set(op.add.map((e) => e.id));
    this.keep(
      db.saveEls(
        this.sheet.id,
        op.add,
        op.del.filter((e) => !now.has(e.id)).map((e) => e.id),
      ),
    );
  }
  /** Makes a change that can be undone. */
  commit(op: Op, applied = false): void {
    if (!op.del.length && !op.add.length) return;
    if (!applied) this.swap(op.del, op.add);
    this.page.undo.push(op);
    if (this.page.undo.length > 500) this.page.undo.shift();
    this.page.redo = [];
    this.store(op);
    this.emit();
  }
  undo(): void {
    this.stop();
    const op = this.page.undo.pop();
    if (!op) return;
    this.page.redo.push(op);
    this.apply({ del: op.add, add: op.del });
  }
  redo(): void {
    this.stop();
    const op = this.page.redo.pop();
    if (!op) return;
    this.page.undo.push(op);
    this.apply(op);
  }
  private apply(op: Op): void {
    this.swap(op.del, op.add);
    this.store(op);
    this.sel = new Set([...this.sel].filter((id) => this.page.els.has(id)));
    this.emit();
  }

  /* ---------- editing the selection ---------- */
  select(ids: Iterable<string>): void {
    this.sel = new Set(ids);
    this.emit();
  }
  private change(f: (e: El) => El): void {
    const del = this.chosen();
    this.commit({ del, add: del.map(f) });
  }
  remove(): void {
    const del = this.chosen();
    this.sel = new Set();
    this.commit({ del, add: [] });
    this.emit();
  }
  clear(): void {
    const del = [...this.els()];
    if (!del.length) return;
    this.sel = new Set();
    this.commit({ del, add: [] });
    this.say("Sheet cleared", () => this.undo());
  }
  copy(): void {
    const c = this.chosen();
    if (c.length) {
      this.clip = c;
      this.say(c.length === 1 ? "Copied" : `Copied ${c.length} things`);
    }
  }
  paste(els: readonly El[] = this.clip, near = true): void {
    const b = boxAll(els);
    if (!b) return;
    const v = this.viewBox(),
      at = this.pointer ?? { x: (v.x0 + v.x1) / 2, y: (v.y0 + v.y1) / 2 },
      d = 24 / this.sheet.cam.k;
    let z = this.top();
    const dx = near ? at.x - (b.x0 + b.x1) / 2 : d,
      dy = near ? at.y - (b.y0 + b.y1) / 2 : d,
      add = els.map((e) => ({ ...shift(e, dx, dy), id: uid(), z: z++ }));
    this.sel = new Set(add.map((e) => e.id));
    this.tool = "select";
    this.cursor();
    this.commit({ del: [], add });
  }
  duplicate(): void {
    this.paste(this.chosen(), false);
  }
  toFront(): void {
    let z = this.top();
    this.change((e) => ({ ...e, z: z++ }));
  }
  toBack(): void {
    const c = this.chosen();
    let z = (this.els()[0]?.z ?? 0) - c.length;
    this.change((e) => ({ ...e, z: z++ }));
  }

  /* ---------- tools ---------- */
  setTool(t: Tool): void {
    this.stop();
    this.tool = t;
    if (t !== "select") this.sel = new Set();
    this.cursor();
    this.emit();
  }
  setColor(c: string): void {
    this.color = c;
    if (this.sel.size) this.change((e) => ({ ...e, color: c }));
    else if (["select", "hand", "rubber", "lifter"].includes(this.tool)) {
      this.tool = "pen";
      this.cursor();
    }
    this.emit();
  }
  setSize(v: number): void {
    const k = sizeKey(this.tool),
      r = SIZES[k];
    if (!r) return;
    this.sizes[k] = clamp(v, r[0], r[1]);
    try {
      localStorage.setItem("stretch.sizes", JSON.stringify(this.sizes));
    } catch {
      /* private mode */
    }
    this.emit();
  }
  get size(): number {
    return this.sizes[sizeKey(this.tool)] ?? 4;
  }
  private cursor(): void {
    if (!this.el) return;
    const t = this.tool;
    this.el.style.cursor =
      this.action?.do === "pan"
        ? "grabbing"
        : this.space || t === "hand"
          ? "grab"
          : t === "select"
            ? "default"
            : t === "text"
              ? "text"
              : t === "rubber" || t === "lifter"
                ? "none"
                : "crosshair";
  }

  /* ---------- pointer ---------- */
  private spot(e: { clientX: number; clientY: number }): Point {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private down(e: PointerEvent): void {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    e.preventDefault();
    const s = this.spot(e),
      p = this.toBoard(s.x, s.y);
    this.screen = s;
    this.pointer = p;
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      const writing = !!this.editing;
      document.activeElement.blur();
      if (writing) return;
    }
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer has already gone */
    }
    if (e.pointerType === "pen") this.penSeen = true;
    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, s);
      if (this.touches.size === 2) {
        this.stop();
        this.pinch = this.grip();
        return;
      }
      if (this.touches.size > 2) return;
    }
    if (this.action) return;
    this.lead = e.pointerId;
    this.roamed = false;
    if (
      e.button === 1 ||
      this.space ||
      this.tool === "hand" ||
      (e.pointerType === "touch" && this.penSeen && this.tool !== "select")
    ) {
      this.action = { do: "pan", ...s };
      this.cursor();
      return;
    }
    if (e.button !== 0) return;
    const t = this.tool,
      k = this.sheet.cam.k,
      size = this.size / k;
    if (e.pointerType === "pen" && e.buttons & 32)
      this.startRub(p); // the eraser end of a stylus
    else if (isPen(t)) {
      const pr = e.pointerType === "pen" ? e.pressure : 0.5;
      this.action = {
        do: "draw",
        pen: t,
        ox: p.x,
        oy: p.y,
        pts: [0, 0, pr],
        raw: p,
        time: e.timeStamp,
        pressure: pr,
        still: s,
        since: performance.now(),
        tidy: null,
      };
    } else if (isShape(t))
      this.action = {
        do: "shape",
        el: {
          t: "shape",
          shape: t,
          id: uid(),
          z: this.top(),
          color: this.color,
          size,
          x: p.x,
          y: p.y,
          w: 0,
          h: 0,
        },
      };
    else if (t === "rubber" || t === "lifter") this.startRub(p);
    else if (t === "text") {
      this.write({
        id: null,
        x: p.x,
        y: p.y - size * 0.6,
        size,
        color: this.color,
        text: "",
      });
      return;
    } else if (t === "select") this.startSelect(p, e.shiftKey);
    this.wake();
  }
  private startRub(p: Point): void {
    this.action = { do: "erase", last: p, before: new Map(), made: new Set() };
    this.rubTo(p);
  }
  private startSelect(p: Point, add: boolean): void {
    const k = this.sheet.cam.k,
      b = this.selBox();
    if (b) {
      const c = this.corners(b).findIndex(
        ([x, y]) => Math.hypot(x - p.x, y - p.y) < 14 / k,
      );
      if (c >= 0) {
        const [ox, oy] = this.corners(b)[(c + 2) % 4]!;
        this.action = {
          do: "size",
          ox,
          oy,
          start: Math.hypot(p.x - ox, p.y - oy) || 1,
          s: 1,
        };
        return;
      }
    }
    const hit = this.at(p, 7 / k);
    if (hit && add) {
      const s = new Set(this.sel);
      if (!s.delete(hit.id)) s.add(hit.id);
      this.select(s);
      return;
    }
    if (hit && !this.sel.has(hit.id)) this.select([hit.id]);
    if (
      hit ||
      (b &&
        p.x > b.x0 &&
        p.x < b.x1 &&
        p.y > b.y0 &&
        p.y < b.y1 &&
        this.sel.size > 1)
    ) {
      this.action = { do: "move", from: p, dx: 0, dy: 0 };
      return;
    }
    if (!add) this.select([]);
    this.action = { do: "box", from: p, to: p, keep: this.sel };
  }
  private at(p: Point, r: number): El | undefined {
    return this.els().findLast((e) => hits(e, p.x, p.y, r));
  }
  private corners = (b: Box): [number, number][] => [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x1, b.y1],
    [b.x0, b.y1],
  ];
  selBox(): Box | null {
    const b = this.sel.size ? boxAll(this.chosen()) : null,
      a = this.action;
    if (!b) return null;
    const pad = 6 / this.sheet.cam.k,
      o = { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
    if (a?.do === "move")
      return {
        x0: o.x0 + a.dx,
        y0: o.y0 + a.dy,
        x1: o.x1 + a.dx,
        y1: o.y1 + a.dy,
      };
    if (a?.do === "size") {
      const x = (v: number) => a.ox + (v - a.ox) * a.s,
        y = (v: number) => a.oy + (v - a.oy) * a.s;
      return { x0: x(o.x0), y0: y(o.y0), x1: x(o.x1), y1: y(o.y1) };
    }
    return o;
  }
  get busy(): boolean {
    return this.action !== null;
  }

  private grip(): { d: number; x: number; y: number } {
    const [a, b] = [...this.touches.values()] as [Point, Point];
    return {
      d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }
  private move(e: PointerEvent): void {
    const s = this.spot(e);
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, s);
      if (this.pinch && this.touches.size === 2) {
        const g = this.grip(),
          was = this.pinch;
        this.pinch = g;
        this.pan(was.x - g.x, was.y - g.y);
        this.zoomAt(this.sheet.cam.k * (g.d / was.d), g.x, g.y);
        return;
      }
    }
    if (this.action && e.pointerId !== this.lead) return;
    const a = this.action;
    if (a?.do === "pan") {
      this.pan(a.x - s.x, a.y - s.y);
      a.x = s.x;
      a.y = s.y;
      this.screen = s;
      return;
    }
    this.screen = s;
    this.pointer = this.toBoard(s.x, s.y);
    if (s.x > EDGE && s.y > EDGE && s.x < this.w - EDGE && s.y < this.h - EDGE)
      this.roamed = true;
    if (a?.do === "draw") {
      const all = e.getCoalescedEvents?.() ?? [];
      for (const q of all.length ? all : [e])
        this.trace(
          this.spot(q),
          q.pointerType === "pen" ? q.pressure : null,
          q.timeStamp,
        );
    } else if (a) this.drag(this.pointer, e.shiftKey);
    for (const f of this.viewers) f();
    this.wake();
  }
  /** Adds a point to the line being drawn. Mouse and finger have no pressure, so quick strokes are made thinner instead. */
  private trace(s: Point, pressure: number | null, time: number): void {
    const a = this.action;
    if (a?.do !== "draw") return;
    const k = this.sheet.cam.k,
      p = this.toBoard(s.x, s.y),
      moved = Math.hypot(p.x - a.raw.x, p.y - a.raw.y) * k;
    if (Math.hypot(s.x - a.still.x, s.y - a.still.y) > 5) {
      a.still = s;
      a.since = performance.now();
      a.tidy = null;
    }
    if (moved < 0.8) return;
    const speed = moved / Math.max(1, time - a.time),
      aim = pressure ?? clamp(0.85 - speed * 0.22, 0.2, 0.85);
    a.pressure += (aim - a.pressure) * (pressure == null ? 0.18 : 0.6);
    const i = a.pts.length,
      lx = a.pts[i - 3]!,
      ly = a.pts[i - 2]!,
      soft = a.pen === "highlighter" ? 0.4 : 0.6;
    a.pts.push(
      lx + (p.x - a.ox - lx) * soft,
      ly + (p.y - a.oy - ly) * soft,
      coarse(a.pressure),
    );
    a.raw = p;
    a.time = time;
  }
  private drag(p: Point, square: boolean): void {
    const a = this.action;
    if (a?.do === "shape") {
      let w = p.x - a.el.x,
        h = p.y - a.el.y;
      if (square) {
        if (a.el.shape === "line" || a.el.shape === "arrow") {
          const l = Math.hypot(w, h),
            g = Math.round(Math.atan2(h, w) / (Math.PI / 12)) * (Math.PI / 12);
          w = Math.cos(g) * l;
          h = Math.sin(g) * l;
        } else {
          const m = Math.max(Math.abs(w), Math.abs(h));
          w = m * (Math.sign(w) || 1);
          h = m * (Math.sign(h) || 1);
        }
      }
      a.el = { ...a.el, w, h };
    } else if (a?.do === "erase") this.rubTo(p);
    else if (a?.do === "move") {
      a.dx = p.x - a.from.x;
      a.dy = p.y - a.from.y;
    } else if (a?.do === "size")
      a.s = clamp(Math.hypot(p.x - a.ox, p.y - a.oy) / a.start, 0.02, 100);
    else if (a?.do === "box") {
      a.to = p;
      const b = this.marquee(a),
        s = new Set(a.keep);
      for (const e of this.els()) {
        const q = boxOf(e);
        if (q.x0 >= b.x0 && q.x1 <= b.x1 && q.y0 >= b.y0 && q.y1 <= b.y1)
          s.add(e.id);
      }
      if (s.size !== this.sel.size) this.sel = s;
    }
  }
  private marquee = (a: { from: Point; to: Point }): Box => ({
    x0: Math.min(a.from.x, a.to.x),
    y0: Math.min(a.from.y, a.to.y),
    x1: Math.max(a.from.x, a.to.x),
    y1: Math.max(a.from.y, a.to.y),
  });
  private rubTo(p: Point): void {
    const a = this.action;
    if (a?.do !== "erase") return;
    const r =
        this.sizes[this.tool === "lifter" ? "lifter" : "rubber"]! /
        2 /
        this.sheet.cam.k,
      near = {
        x0: Math.min(a.last.x, p.x) - r,
        y0: Math.min(a.last.y, p.y) - r,
        x1: Math.max(a.last.x, p.x) + r,
        y1: Math.max(a.last.y, p.y) + r,
      };
    for (const e of [...this.els()]) {
      if (!overlaps(boxOf(e), near)) continue;
      const left = rub(e, a.last.x, a.last.y, p.x, p.y, r);
      if (!left) continue;
      const add = this.tool === "lifter" ? [] : left;
      if (a.made.has(e.id)) a.made.delete(e.id);
      else a.before.set(e.id, e);
      for (const n of add) a.made.add(n.id);
      this.swap([e], add);
    }
    a.last = p;
  }
  private up(e: PointerEvent, cancel = false): void {
    if (e.pointerType === "touch") {
      this.touches.delete(e.pointerId);
      if (this.pinch) {
        if (this.touches.size < 2) this.pinch = null;
        return;
      }
    }
    if (e.pointerId !== this.lead) return;
    this.lead = null;
    if (cancel) {
      this.stop();
      return;
    }
    this.finish();
  }
  private finish(): void {
    const a = this.action,
      z = this.top();
    this.action = null;
    this.cursor();
    if (!a) return;
    const add = (el: El) => this.commit({ del: [], add: [el] });
    if (a.do === "draw") {
      if (!a.tidy && a.pts.length > 3)
        a.pts.push(a.raw.x - a.ox, a.raw.y - a.oy, a.pressure);
      add(this.stroke(a, z));
    } else if (a.do === "shape") {
      if (Math.hypot(a.el.w, a.el.h) * this.sheet.cam.k > 4) {
        const { x, y, w, h } = a.el,
          box = a.el.shape === "rect" || a.el.shape === "ellipse";
        add(
          box
            ? {
                ...a.el,
                x: Math.min(x, x + w),
                y: Math.min(y, y + h),
                w: Math.abs(w),
                h: Math.abs(h),
              }
            : a.el,
        );
      }
    } else if (a.do === "erase")
      this.commit(
        {
          del: [...a.before.values()],
          add: [...a.made].flatMap((id) => this.page.els.get(id) ?? []),
        },
        true,
      );
    else if (a.do === "move" && (a.dx || a.dy))
      this.change((el) => shift(el, a.dx, a.dy));
    else if (a.do === "size" && a.s !== 1)
      this.change((el) => scale(el, a.ox, a.oy, a.s));
    this.emit();
    this.view();
  }
  private stroke(a: Extract<Action, { do: "draw" }>, z: number): El {
    return makeStroke(
      {
        id: "live",
        z,
        color: this.color,
        size: this.sizes[a.pen]! / this.sheet.cam.k,
        ...(z && { id: uid() }),
      },
      a.pen,
      a.tidy ?? a.pts,
      a.ox,
      a.oy,
    );
  }
  /** Drops whatever is in progress and puts things back. */
  private stop(): void {
    const a = this.action;
    this.action = null;
    if (a?.do === "erase")
      this.swap(
        [...a.made].flatMap((id) => this.page.els.get(id) ?? []),
        a.before.values(),
      );
    if (a) {
      if (a.do === "move" || a.do === "size")
        this.dirty = boxAll(this.chosen());
      this.cursor();
      this.wake();
    }
  }
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const s = this.spot(e),
      unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1,
      dx = e.deltaX * unit,
      dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey)
      this.zoomAt(
        this.sheet.cam.k * Math.exp(-clamp(dy, -60, 60) * 0.008),
        s.x,
        s.y,
      );
    else if (e.shiftKey && !dx) this.pan(dy, 0);
    else this.pan(dx, dy);
    this.pointer = this.toBoard(s.x, s.y);
  }
  private twice(e: MouseEvent): void {
    if (this.tool !== "select" || !(e.target instanceof HTMLCanvasElement))
      return;
    const s = this.spot(e),
      p = this.toBoard(s.x, s.y),
      hit = this.at(p, 7 / this.sheet.cam.k);
    if (hit?.t === "text")
      this.write({
        id: hit.id,
        x: hit.x,
        y: hit.y,
        size: hit.size,
        color: hit.color,
        text: hit.text,
      });
  }

  /* ---------- words ---------- */
  private write(w: Editing): void {
    this.stop();
    this.lead = null;
    this.editing = w;
    if (w.id) {
      this.dirty = join(this.dirty, boxOf(this.page.els.get(w.id)!));
      this.sel = new Set();
    }
    this.emit();
  }
  typed(text: string): void {
    const w = this.editing;
    if (!w) return;
    this.editing = null;
    const old = w.id ? this.page.els.get(w.id) : undefined,
      clean = text.replace(/\s+$/, "").slice(0, 20_000),
      del = old ? [old] : [];
    if (old) this.dirty = join(this.dirty, boxOf(old));
    if (old?.t === "text" && old.text === clean) {
      this.emit();
      return;
    }
    const el: TextEl = {
      t: "text",
      id: old?.id ?? uid(),
      z: old?.z ?? this.top(),
      color: w.color,
      size: w.size,
      x: w.x,
      y: w.y,
      text: clean,
      ...measure(clean, w.size),
    };
    if (clean) this.commit({ del, add: [el] });
    else if (del.length) this.commit({ del, add: [] });
    else this.emit();
  }

  /* ---------- sheets ---------- */
  async show(id: string): Promise<void> {
    const s = this.sheets.find((x) => x.id === id);
    if (!s) return;
    this.stop();
    if (this.editing) {
      this.editing = null;
    }
    if (this.ready) this.saveCam();
    let page = this.pages.get(id);
    if (!page) {
      let els: El[] = [];
      try {
        els = await db.loadEls(id);
      } catch {
        this.unsaved = true;
      }
      page = this.pages.get(id) ?? {
        els: new Map(els.map((e) => [e.id, e])),
        undo: [],
        redo: [],
      };
      this.pages.set(id, page);
    }
    this.sheet = s;
    this.page = page;
    this.order = null;
    this.sel = new Set();
    this.shown = null;
    this.pointer = null;
    try {
      localStorage.setItem("stretch.sheet", id);
    } catch {
      /* private mode */
    }
    this.emit();
    this.view();
  }
  addSheet(): void {
    let n = this.sheets.length + 1;
    while (this.sheets.some((s) => s.name === `Sheet ${n}`)) n++;
    const s = this.blank(`Sheet ${n}`);
    this.sheets = [...this.sheets, s];
    this.pages.set(s.id, { els: new Map(), undo: [], redo: [] });
    this.keep(db.saveSheet(s));
    void this.show(s.id);
  }
  edit(
    c: Partial<Pick<Sheet, "name" | "paper" | "grid">>,
    id = this.sheet.id,
  ): void {
    const s = this.sheets.find((x) => x.id === id);
    if (!s) return;
    Object.assign(s, c);
    this.shown = null;
    this.keep(db.saveSheet(s));
    this.emit();
  }
  async dropSheet(id: string): Promise<void> {
    const i = this.sheets.findIndex((s) => s.id === id),
      s = this.sheets[i];
    if (!s || this.sheets.length < 2) return;
    if (!this.pages.has(id)) {
      const els = await db.loadEls(id).catch(() => []);
      this.pages.set(id, {
        els: new Map(els.map((e) => [e.id, e])),
        undo: [],
        redo: [],
      });
    }
    this.sheets = this.sheets.filter((x) => x.id !== id);
    if (this.sheet.id === id)
      await this.show(this.sheets[Math.max(0, i - 1)]!.id);
    this.keep(db.dropSheet(id));
    this.say(`${s.name} deleted`, () => {
      this.sheets = [...this.sheets, s].sort((a, b) => a.order - b.order);
      this.keep(db.saveSheet(s));
      this.keep(db.saveEls(id, this.pages.get(id)?.els.values() ?? [], []));
      void this.show(id);
    });
  }
  async everything(): Promise<(Sheet & { els: readonly El[] })[]> {
    const out = [];
    for (const s of this.sheets)
      out.push({
        ...s,
        els: this.pages.has(s.id)
          ? [...this.pages.get(s.id)!.els.values()]
          : await db.loadEls(s.id),
      });
    return out;
  }
  /** Adds the sheets from a file beside the ones already here. */
  async bring(list: { sheet: Sheet; els: El[] }[]): Promise<void> {
    let order = Math.max(0, ...this.sheets.map((s) => s.order)),
      first = "";
    for (const { sheet, els } of list) {
      const s = { ...sheet, id: uid(), order: ++order };
      first ||= s.id;
      this.sheets = [...this.sheets, s];
      this.pages.set(s.id, {
        els: new Map(els.map((e) => [e.id, e])),
        undo: [],
        redo: [],
      });
      this.keep(db.saveSheet(s));
      this.keep(db.saveEls(s.id, this.pages.get(s.id)!.els.values(), []));
    }
    if (first) {
      await this.show(first);
      this.say(
        list.length === 1
          ? "Opened as a new sheet"
          : `Opened ${list.length} sheets`,
      );
    }
  }

  /* ---------- keys ---------- */
  onHelp: () => void = () => {};
  private key(e: KeyboardEvent): void {
    const t = e.target;
    if (
      t instanceof HTMLElement &&
      (t.isContentEditable ||
        /^(TEXTAREA|SELECT)$/.test(t.tagName) ||
        (t instanceof HTMLInputElement && t.type !== "range") ||
        t.closest("dialog"))
    )
      return;
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase(),
      go = (f: () => void) => {
        e.preventDefault();
        f();
      };
    if (e.code === "Space") {
      if (t instanceof HTMLButtonElement) return;
      e.preventDefault();
      this.space = true;
      this.cursor();
      return;
    }
    if (mod) {
      if (k === "z") go(() => (e.shiftKey ? this.redo() : this.undo()));
      else if (k === "y") go(() => this.redo());
      else if (k === "a")
        go(() => {
          this.tool = "select";
          this.cursor();
          this.select(this.els().map((x) => x.id));
        });
      else if (k === "c" && this.sel.size) go(() => this.copy());
      else if (k === "x" && this.sel.size)
        go(() => {
          this.copy();
          this.remove();
        });
      else if (k === "v" && this.clip.length) go(() => this.paste());
      else if (k === "d" && this.sel.size) go(() => this.duplicate());
      else if (k === "0") go(() => this.zoomAt(1));
      else if (k === "=" || k === "+")
        go(() => this.zoomAt(this.sheet.cam.k * 1.25));
      else if (k === "-") go(() => this.zoomAt(this.sheet.cam.k / 1.25));
      return;
    }
    if (e.altKey) return;
    if (k === "escape") {
      this.stop();
      this.select([]);
      return;
    }
    if ((k === "delete" || k === "backspace") && this.sel.size) {
      go(() => this.remove());
      return;
    }
    const arrow = (
      {
        arrowleft: [-1, 0],
        arrowright: [1, 0],
        arrowup: [0, -1],
        arrowdown: [0, 1],
      } as Record<string, [number, number]>
    )[k];
    if (arrow) {
      if (t instanceof HTMLInputElement) return;
      go(() => {
        const [x, y] = arrow;
        if (this.sel.size) {
          const d = (e.shiftKey ? 10 : 1) / this.sheet.cam.k;
          this.change((el) => shift(el, x * d, y * d));
        } else this.pan(x * 80, y * 80);
      });
      return;
    }
    if (k === "[" || k === "]") {
      go(() => {
        const r = SIZES[sizeKey(this.tool)];
        if (r)
          this.setSize(
            this.size + (k === "]" ? 1 : -1) * Math.max(1, (r[1] - r[0]) / 14),
          );
      });
      return;
    }
    if (k === "?") {
      go(this.onHelp);
      return;
    }
    if (k === "0") {
      go(() => this.fit());
      return;
    }
    if (k === "e") {
      this.setTool(e.shiftKey ? "lifter" : "rubber");
      return;
    }
    const tool = KEYS[k];
    if (tool) this.setTool(tool);
  }

  /* ---------- drawing the screen ---------- */
  wake(): void {
    if (!this.raf && this.back)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.frame();
      });
  }
  private frame(): void {
    const a = this.action,
      d = this.dpr;
    // Keep going when a line reaches the edge: the board slides along underneath it.
    if (a && this.roamed && a.do !== "pan" && a.do !== "erase") {
      const push = (v: number, max: number) =>
          v < EDGE
            ? (v - EDGE) / EDGE
            : v > max - EDGE
              ? (v - max + EDGE) / EDGE
              : 0,
        px = clamp(push(this.screen.x, this.w), -1.6, 1.6),
        py = clamp(push(this.screen.y, this.h), -1.6, 1.6);
      if (px || py) {
        this.pan(px * 9, py * 9);
        this.pointer = this.toBoard(this.screen.x, this.screen.y);
        if (a.do === "draw") {
          a.since = performance.now();
          this.trace(this.screen, null, performance.now());
        } else this.drag(this.pointer, false);
        this.wake();
      }
    }
    if (a?.do === "draw") {
      if (!a.tidy && performance.now() - a.since > HOLD) {
        const neat = tidy(a.pts);
        if (neat) a.tidy = neat;
        a.since = neat ? a.since : Infinity;
      }
      this.wake();
    }
    // The camera is held to whole pixels so sliding never blurs the ink.
    const c = this.sheet.cam,
      s = c.k * d,
      cam = { x: Math.round(c.x * s) / s, y: Math.round(c.y * s) / s, k: c.k };
    this.paper(cam, s);
    this.paint(cam, s);
    this.over(cam, s);
  }
  private hidden(e: El): boolean {
    return (
      this.editing?.id === e.id ||
      ((this.action?.do === "move" || this.action?.do === "size") &&
        this.sel.has(e.id))
    );
  }
  private lifted = false;
  private paint(cam: Camera, s: number): void {
    const x = this.ink,
      W = x.canvas.width,
      H = x.canvas.height,
      was = this.shown,
      lift = this.action?.do === "move" || this.action?.do === "size";
    if (lift !== this.lifted) {
      this.lifted = lift;
      const b = boxAll(this.chosen());
      if (b) this.dirty = join(this.dirty, b);
    }
    const region = (px: number, py: number, w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      x.save();
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.beginPath();
      x.rect(px, py, w, h);
      x.clip();
      x.clearRect(px, py, w, h);
      const b = {
        x0: cam.x + px / s,
        y0: cam.y + py / s,
        x1: cam.x + (px + w) / s,
        y1: cam.y + (py + h) / s,
      };
      for (const e of this.els())
        if (overlaps(boxOf(e), b) && !this.hidden(e))
          draw(x, e, cam.x, cam.y, s, this.sheet.paper);
      x.restore();
    };
    const all = () => {
      const t = performance.now();
      region(0, 0, W, H);
      this.cost = performance.now() - t;
      this.shown = cam;
      this.dirty = null;
      this.stretched = false;
    };
    if (!was) {
      all();
      return;
    }
    if (was.k !== cam.k || this.stretched) {
      if (this.cost < 10) {
        all();
        return;
      }
      // A very full board: stretch the last picture while zooming, then redraw it sharp.
      const q = this.spare.getContext("2d");
      if (!q) {
        all();
        return;
      }
      if (!this.stretched) {
        q.setTransform(1, 0, 0, 1, 0, 0);
        q.clearRect(0, 0, W, H);
        q.drawImage(x.canvas, 0, 0);
        this.stretched = true;
        this.base = was;
      }
      const b = this.base ?? was,
        r = cam.k / b.k;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, W, H);
      x.drawImage(
        this.spare,
        (b.x - cam.x) * s,
        (b.y - cam.y) * s,
        W * r,
        H * r,
      );
      this.shown = cam;
      clearTimeout(this.settle);
      this.settle = window.setTimeout(() => {
        this.shown = null;
        this.wake();
      }, 130);
      return;
    }
    const dx = Math.round((was.x - cam.x) * s),
      dy = Math.round((was.y - cam.y) * s);
    if (dx || dy) {
      if (Math.abs(dx) >= W || Math.abs(dy) >= H) {
        all();
        return;
      }
      // Sliding: move what's there and draw only the strips that came into view.
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = "copy";
      x.drawImage(x.canvas, dx, dy);
      x.globalCompositeOperation = "source-over";
      this.shown = cam;
      region(dx > 0 ? 0 : W + dx, 0, Math.abs(dx), H);
      region(0, dy > 0 ? 0 : H + dy, W, Math.abs(dy));
    }
    if (this.dirty) {
      const b = this.dirty,
        x0 = clamp(Math.floor((b.x0 - cam.x) * s) - 2, 0, W),
        y0 = clamp(Math.floor((b.y0 - cam.y) * s) - 2, 0, H),
        x1 = clamp(Math.ceil((b.x1 - cam.x) * s) + 2, 0, W),
        y1 = clamp(Math.ceil((b.y1 - cam.y) * s) + 2, 0, H);
      this.dirty = null;
      region(x0, y0, x1 - x0, y1 - y0);
    }
  }
  private base: Camera | null = null;
  private paper(cam: Camera, s: number): void {
    const x = this.back,
      W = x.canvas.width,
      H = x.canvas.height,
      p = PAPER[this.sheet.paper],
      g = this.sheet.grid;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = p.bg;
    x.fillRect(0, 0, W, H);
    if (g === "plain") return;
    const [cw, ch] = g === "cells" ? [100, 25] : [25, 25],
      min = 14 * this.dpr,
      step = Math.pow(4, Math.ceil(Math.log(min / (ch * s)) / Math.log(4))),
      fine = g === "cells" ? Math.max(1, step) : step;
    x.fillStyle = p.grid;
    for (const [mult, alpha] of [
      [fine, clamp((ch * fine * s) / min / 4, 0.25, 1)],
      [fine * 4, 1],
    ] as const) {
      const gx = cw * mult * s,
        gy = ch * mult * s,
        ox = -(((cam.x * s) % gx) + gx) % gx,
        oy = -(((cam.y * s) % gy) + gy) % gy;
      x.globalAlpha = alpha;
      if (g === "dots") {
        const r = this.dpr * (mult === fine ? 1.1 : 1.6);
        for (let a = ox; a < W + r; a += gx)
          for (let b = oy; b < H + r; b += gy)
            x.fillRect(
              Math.round(a - r / 2),
              Math.round(b - r / 2),
              Math.ceil(r),
              Math.ceil(r),
            );
      } else {
        const l = Math.max(1, Math.round(this.dpr * (mult === fine ? 0.5 : 1)));
        if (mult === fine) x.globalAlpha = alpha * 0.6;
        for (let a = ox; a < W + l; a += gx) x.fillRect(Math.round(a), 0, l, H);
        for (let b = oy; b < H + l; b += gy) x.fillRect(0, Math.round(b), W, l);
      }
      if (g === "cells") break;
    }
    x.globalAlpha = 1;
  }
  private over(cam: Camera, s: number): void {
    const x = this.live,
      a = this.action,
      d = this.dpr,
      blue = "#1b6cff",
      paper = this.sheet.paper;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.clearRect(0, 0, x.canvas.width, x.canvas.height);
    const at = (bx: number, by: number): [number, number] => [
        (bx - cam.x) * s,
        (by - cam.y) * s,
      ],
      flat = () => x.setTransform(1, 0, 0, 1, 0, 0);
    if (a?.do === "draw") draw(x, this.stroke(a, 0), cam.x, cam.y, s, paper);
    if (a?.do === "shape") draw(x, a.el, cam.x, cam.y, s, paper);
    if (a?.do === "move")
      for (const e of this.chosen())
        draw(x, shift(e, a.dx, a.dy), cam.x, cam.y, s, paper);
    if (a?.do === "size")
      for (const e of this.chosen()) {
        const [ox, oy] = [a.ox - (a.ox - e.x) * a.s, a.oy - (a.oy - e.y) * a.s];
        draw(
          x,
          { ...e, x: 0, y: 0 },
          (cam.x - ox) / a.s,
          (cam.y - oy) / a.s,
          s * a.s,
          paper,
        );
      }
    flat();
    const b = this.selBox();
    if (b) {
      const [x0, y0] = at(b.x0, b.y0),
        [x1, y1] = at(b.x1, b.y1);
      x.strokeStyle = blue;
      x.lineWidth = 1.5 * d;
      x.strokeRect(x0, y0, x1 - x0, y1 - y0);
      if (a?.do !== "move")
        for (const [cx, cy] of [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ] as const) {
          x.beginPath();
          x.arc(cx, cy, 5.5 * d, 0, 7);
          x.fillStyle = "#fff";
          x.fill();
          x.stroke();
        }
    }
    if (a?.do === "box") {
      const m = this.marquee(a),
        [x0, y0] = at(m.x0, m.y0),
        [x1, y1] = at(m.x1, m.y1);
      x.fillStyle = "#1b6cff22";
      x.fillRect(x0, y0, x1 - x0, y1 - y0);
      x.strokeStyle = blue;
      x.lineWidth = d;
      x.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    if (
      (this.tool === "rubber" || this.tool === "lifter") &&
      this.pointer &&
      !this.space
    ) {
      const [px, py] = at(this.pointer.x, this.pointer.y);
      x.beginPath();
      x.arc(px, py, (this.size / 2) * d, 0, 7);
      x.fillStyle = this.tool === "lifter" ? "#ff5a4d55" : "#ffffffaa";
      x.fill();
      x.strokeStyle = PAPER[paper].dark ? "#fff" : "#111";
      x.lineWidth = 1.5 * d;
      x.stroke();
    }
  }
}
export const KEYS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  p: "pen",
  f: "fineliner",
  n: "pencil",
  m: "marker",
  y: "highlighter",
  c: "calligraphy",
  l: "line",
  a: "arrow",
  r: "rect",
  o: "ellipse",
  t: "text",
};
