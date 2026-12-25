/** Keeps everything in this browser (IndexedDB). Each mark is saved on its own, so big boards save instantly. */
import { readEl, readSheet, type El, type Sheet } from './model';

let open: Promise<IDBDatabase> | null = null;
const base = (): Promise<IDBDatabase> => (open ??= new Promise((ok, no) => {
  const r = indexedDB.open('stretch', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('sheets', { keyPath: 'id' }); r.result.createObjectStore('els', { keyPath: ['sheet', 'id'] }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('Storage is not available'));
}));
const whole = (sheet: string) => IDBKeyRange.bound([sheet], [sheet, []]);
async function write(stores: string[], work: (t: IDBTransaction) => void): Promise<void> {
  const d = await base();
  return new Promise((ok, no) => { const t = d.transaction(stores, 'readwrite'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error('Could not save')); work(t); });
}
async function read(store: string, range?: IDBKeyRange): Promise<unknown[]> {
  const d = await base();
  return new Promise((ok, no) => { const r = d.transaction(store).objectStore(store).getAll(range); r.onsuccess = () => ok(r.result as unknown[]); r.onerror = () => no(r.error ?? new Error('Could not load')); });
}
export const loadSheets = async (): Promise<Sheet[]> => (await read('sheets')).flatMap((s) => readSheet(s) ?? []).sort((a, b) => a.order - b.order);
export const loadEls = async (sheet: string): Promise<El[]> => (await read('els', whole(sheet))).flatMap((r) => readEl((r as { el?: unknown }).el) ?? []);
export const saveSheet = (s: Sheet): Promise<void> => write(['sheets'], (t) => { t.objectStore('sheets').put(s); });
export const saveEls = (sheet: string, put: Iterable<El>, drop: Iterable<string>): Promise<void> => write(['els'], (t) => { const s = t.objectStore('els'); for (const id of drop) s.delete([sheet, id]); for (const el of put) s.put({ sheet, id: el.id, el }); });
export const dropSheet = (id: string): Promise<void> => write(['sheets', 'els'], (t) => { t.objectStore('sheets').delete(id); t.objectStore('els').delete(whole(id)); });
