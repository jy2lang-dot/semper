import {openZip} from './zip.js'; import * as db from './db.js';
import {findRefs, titleCtx} from './refs.js';
const OKTAG = new Set('A P H2 H3 H4 H5 H6 UL OL LI STRONG EM B I A DIV TABLE THEAD TBODY TR TH TD BLOCKQUOTE FIGURE FIGCAPTION SECTION HR BR CODE PRE SUP SUB SPAN DL DT DD U DEL'.split(' '));
const LEAF = 'h2,h3,h4,h5,h6,p,li,th,td,figcaption,dt,dd,pre';
/** 허용한 태그만 남기고, 검색 결과에서 찾아갈 수 있게 문단마다 번호를 붙인다. */
export function prepare(html) {
  const d = new DOMParser().parseFromString(html, 'text/html'), blocks = [];
  for (const e of [...d.body.querySelectorAll('*')]) {
    if (!OKTAG.has(e.tagName)) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|SVG|TEMPLATE)$/i.test(e.tagName)) e.remove(); else e.replaceWith(...e.childNodes); continue; }
    for (const a of [...e.attributes]) if (!(a.name === 'class' && /^(tbl|qa|q)$/.test(a.value) || a.name === 'data-img' || /^(col|row)span$/.test(a.name) || a.name === 'start' || a.name === 'href' && /^https?:/.test(a.value))) e.removeAttribute(a.name);
  }
  for (const e of d.body.querySelectorAll(LEAF)) {
    if (e.querySelector('p,li')) continue;
    const t = e.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue;
    e.dataset.k = blocks.length; blocks.push(t);
  }
  return {html: d.body.innerHTML, blocks};
}
const MB = n => n > 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.ceil(n / 1e6) + 'MB';
export async function importPack(file, tell) {
  tell('파일을 확인합니다', 0);
  const z = await openZip(file);
  if (!z.names.includes('manifest.json')) throw new Error('Semper 자료 묶음이 아닙니다.');
  const m = await z.json('manifest.json');
  if (m.format !== 'semper-pack') throw new Error('Semper 자료 묶음이 아닙니다.');
  if (m.v > 1) throw new Error('이 묶음은 더 새로운 앱이 필요합니다. 앱을 먼저 업데이트하십시오.');
  for (const [p, n] of Object.entries(m.files)) if (z.size(p) !== n) throw new Error('묶음 안에 빠진 파일이 있습니다. 다시 받아 주십시오.');
  const est = await navigator.storage.estimate(), need = file.size * 1.6, free = (est.quota || 0) - (est.usage || 0);
  if (est.quota && free < need) throw new Error(`저장 공간이 모자랍니다. ${MB(need)}가 필요한데 ${MB(free)}를 쓸 수 있습니다.`);
  const pack = m.id, R = {packs: [], items: [], docs: [], images: [], books: [], bible: []}, big = [...m.images, ...m.books].map(x => x.file);
  let n = 0; const total = big.length + m.items.length + m.bibles.length * 2 + m.books.length, step = t => tell(t, ++n / total);
  for (const p of big) { if (await db.fileSize(p) !== m.files[p]) await db.writeFile(p, await z.blob(p)); step('그림과 책을 저장합니다'); }
  for (const it of m.items) {
    const ctx = titleCtx(it.title) || (it.sub && titleCtx(it.sub.split(' › ').pop().split('(')[0])), secs = await z.json(it.file);
    const doc = {id: it.id, pack, ctx, sections: [], blocks: []}, ch = new Map(), days = new Set();
    for (const s of secs) {
      const {html, blocks} = prepare(s.html); doc.sections.push({id: s.id, title: s.title, html}); doc.blocks.push(blocks);
      for (const t of blocks) for (const r of findRefs(t, ctx)) {
        if (r.day) { if (r.day !== it.day) days.add(r.day); continue; }
        for (let c = r.c; c <= (r.v ? r.c : r.c2 || r.c); c++) ch.set(`${r.b}:${c}`, (ch.get(`${r.b}:${c}`) || 0) + 1);
      }
    }
    if (ctx) for (let c = ctx.c; c <= (ctx.c2 || ctx.c); c++) ch.set(`${ctx.b}:${c}`, (ch.get(`${ctx.b}:${c}`) || 0) + 50);
    R.docs.push(doc); const {file: _, ...meta} = it; R.items.push({...meta, pack, ch: [...ch], days: [...days].sort((a, b) => a - b)}); step('글을 정리합니다');
  }
  for (const i of m.images) {
    const host = R.items.find(x => x.id === i.item), set = new Set();
    for (const r of findRefs(i.refs || '')) if (r.b) set.add(`${r.b}:${r.c}`);
    const c = titleCtx(host?.title || ''); if (!set.size && c) for (let k = c.c; k <= (c.c2 || c.c); k++) set.add(`${c.b}:${k}`);
    const c2 = host?.sub && titleCtx(host.sub.split(' › ').pop()); if (!set.size && c2) for (let k = c2.c; k <= (c2.c2 || c2.c); k++) set.add(`${c2.b}:${k}`);
    R.images.push({...i, pack, ch: [...set], cat: host?.cat});
  }
  for (const b of m.books) { R.books.push({...b, pack, text: await z.json(b.text)}); step('책 글자를 정리합니다'); }
  for (const b of m.bibles) {
    const t = await z.json(b.file); step('성경을 넣습니다');
    t.forEach((chs, i) => chs.forEach((rows, j) => R.bible.push({id: `${b.id}:${i + 1}:${j + 1}`, pack, ver: b.id, b: i + 1, c: j + 1, rows}))); step('성경을 넣습니다');
  }
  R.packs.push({id: pack, title: m.title, version: m.version, start: m.start, bibles: m.bibles.map(({id, name, lang}) => ({id, name, lang})), files: big, size: file.size, at: Date.now(), n: {items: m.items.length, images: m.images.length, books: m.books.length}});
  tell('마무리합니다', 1);
  await db.swapPack(pack, R);
  await db.keepFiles((await db.all('packs')).flatMap(p => p.files));
  navigator.storage.persist?.();
  return R.packs[0];
}
export async function removePack(id) { await db.swapPack(id, null); await db.keepFiles((await db.all('packs')).flatMap(p => p.files)); }
