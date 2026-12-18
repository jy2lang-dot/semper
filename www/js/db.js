// 글과 기록은 IndexedDB, 그림과 PDF는 OPFS에 둔다.
const STORES = ['kv', 'packs', 'items', 'docs', 'images', 'books', 'bible'];
export const DATA = STORES.slice(1);
let dbp;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('semper', 1);
  r.onupgradeneeded = () => STORES.forEach(s => { const o = r.result.createObjectStore(s, s === 'kv' ? undefined : {keyPath: 'id'}); if (s !== 'kv' && s !== 'packs') o.createIndex('pack', 'pack'); });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = async (s, mode) => (await open()).transaction(s, mode).objectStore(s);
export const get = async (s, k) => req((await store(s)).get(k));
export const all = async s => req((await store(s)).getAll());
export const kv = async (k, d) => (await get('kv', k)) ?? d;
export const setKv = async (k, v) => req((await store('kv', 'readwrite')).put(v, k));
/** 묶음 하나를 통째로 바꾼다. 중간에 멈추면 아무것도 바뀌지 않는다. recs가 null이면 지운다. */
export async function swapPack(pack, recs) {
  const t = (await open()).transaction(DATA, 'readwrite');
  const done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('저장하지 못했습니다.')); });
  for (const s of DATA) {
    const o = t.objectStore(s);
    if (s === 'packs') o.delete(pack);
    else for (const k of await req(o.index('pack').getAllKeys(pack))) o.delete(k);
    for (const r of recs?.[s] || []) o.put(r);
  }
  await done;
}
const dir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('files', {create: true});
const fname = p => p.replaceAll('/', '_');
export async function fileSize(p) { try { return (await (await (await dir()).getFileHandle(fname(p))).getFile()).size; } catch { return -1; } }
export async function readFile(p) { return (await (await dir()).getFileHandle(fname(p))).getFile(); }
export async function writeFile(p, blob) { const w = await (await (await dir()).getFileHandle(fname(p), {create: true})).createWritable(); await blob.stream().pipeTo(w); }
export async function keepFiles(keep) { const d = await dir(), k = new Set(keep.map(fname)); for await (const n of d.keys()) if (!k.has(n)) await d.removeEntry(n).catch(() => {}); }
