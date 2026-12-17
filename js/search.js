import * as db from './db.js'; import {parseQuery} from './refs.js';
// 글자 수를 바꾸지 않고 맞춘다(찾은 자리를 그대로 쓰기 위해).
export const norm = s => s.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/ /g, ' ');
let cache; export const resetSearch = () => { cache = null; };
async function load() {
  return cache ??= (async () => {
    const [items, docs, images, books, bible, packs] = await Promise.all(['items', 'docs', 'images', 'books', 'bible', 'packs'].map(db.all));
    const I = new Map(items.map(i => [i.id, i])), units = [];
    for (const d of docs) if (I.get(d.id)?.kind !== 'old') d.blocks.forEach((bs, si) => bs.forEach((t, k) => units.push({item: I.get(d.id), tab: d.sections[si], k, t, n: norm(t)})));
    const ver = []; for (const c of bible) for (const r of c.rows) if (r[1]) ver.push({ver: c.ver, b: c.b, c: c.c, v: r[0], t: r[1], n: norm(r[1])});
    ver.sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v);
    const pages = books.flatMap(b => b.text.map((t, i) => ({book: b, p: i + 1, t, n: norm(t)})));
    return {units, ver, pages, items, images, names: Object.fromEntries(packs.flatMap(p => p.bibles.map(b => [b.id, b.name])))};
  })().catch(e => { cache = null; throw e; });
}
export async function search(q) {
  const D = await load(), ws = norm(q).trim().split(/\s+/).filter(Boolean), full = norm(q).trim().replace(/\s+/g, ' '); if (!ws.length) return null;
  const hit = n => ws.every(w => n.includes(w)), rank = (a, b) => b.n.includes(full) - a.n.includes(full);
  const titles = D.items.filter(i => i.kind !== 'old' && hit(norm(i.title + ' ' + (i.day ? 'day ' + i.day : '') + ' ' + (i.sub || ''))));
  return {ref: parseQuery(q), words: ws.length > 1 ? [full, ...ws] : ws, titles, text: D.units.filter(u => hit(u.n)).sort(rank), images: D.images.filter(i => hit(norm(i.title))), bible: D.ver.filter(v => hit(v.n)), pages: D.pages.filter(p => hit(p.n)).sort(rank), names: D.names};
}
export function snippet(t, ws, esc, len = 110) {
  const n = norm(t); let i = n.indexOf(ws[0]); if (i < 0) i = Math.min(...ws.map(w => { const x = n.indexOf(w); return x < 0 ? 1e9 : x; })); if (i > 1e8) i = 0;
  const a = Math.max(0, i - 36), s = t.slice(a, a + len); return (a ? '…' : '') + markWords(s, ws, esc) + (a + len < t.length ? '…' : '');
}
export function markWords(s, ws, esc) {
  const n = norm(s); let out = '', p = 0;
  while (p < s.length) { let b = -1, l = 0; for (const w of ws) { const x = n.indexOf(w, p); if (x >= 0 && (b < 0 || x < b || x === b && w.length > l)) { b = x; l = w.length; } } if (b < 0) break; out += esc(s.slice(p, b)) + '<mark>' + esc(s.slice(b, b + l)) + '</mark>'; p = b + l; }
  return out + esc(s.slice(p));
}
