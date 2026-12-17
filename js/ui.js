import * as db from './db.js'; import {findRefs, label} from './refs.js';
export const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
export const main = $('#main'), side = $('#side');
export const go = h => { location.hash = h; };
let tt; export function toast(t, act, fn) {
  const e = $('#toast'); e.textContent = t; if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = fn; e.append(b); }
  e.classList.add('on'); clearTimeout(tt); if (!act) tt = setTimeout(() => e.classList.remove('on'), 3200);
}
let urls = []; export const freeUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
export async function fileUrl(p) { const u = URL.createObjectURL(await db.readFile(p)); urls.push(u); return u; }
export const refLink = r => `${r.b}.${r.c}.${r.v || 0}.${r.v2 || 0}.${r.c2 || 0}`;
/** 화면에 나온 글의 구절과 Day를 누를 수 있게 바꾼다. */
export function linkify(root, ctx) {
  const w = document.createTreeWalker(root, 4), nodes = []; while (w.nextNode()) if (!w.currentNode.parentElement.closest('a')) nodes.push(w.currentNode);
  for (const n of nodes) {
    const s = n.data; if (!/\d/.test(s)) continue; const rs = findRefs(s, ctx); if (!rs.length) continue;
    const f = document.createDocumentFragment(); let p = 0;
    for (const r of rs) { f.append(s.slice(p, r.i)); const a = document.createElement('a'); a.className = 'ref'; a.textContent = s.slice(r.i, p = r.i + r.n); if (r.day) a.href = '#/day/' + r.day; else { a.href = `#/bible/${r.b}/${r.c}${r.v ? '/' + r.v : ''}`; a.dataset.r = refLink(r); } f.append(a); }
    f.append(s.slice(p)); n.replaceWith(f);
  }
  for (const a of $$('a[href^=http]', root)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
}
export function sheet(html) {
  const d = document.createElement('dialog'); d.innerHTML = html; document.body.append(d);
  d.onclick = e => { if (e.target === d || e.target.closest('[data-x],a')) d.close(); }; d.onclose = () => d.remove(); d.showModal(); return d;
}
/** 절 목록에서 v~v2가 걸치는 줄(합쳐진 절 포함) */
export const pick = (rows, v, v2) => rows.filter(r => !v || r[0] <= (v2 || v) && (r[3] || r[0]) >= v);
export const num = r => r[3] ? `${r[0]}–${r[3]}` : r[0];
export async function verseSheet(code) {
  const [b, c, v, v2, c2] = code.split('.').map(Number), r = {b, c, v: v || undefined, v2: v2 || undefined, c2: c2 || undefined};
  if (!v) return go(`#/bible/${b}/${c}`);
  const out = []; const bibles = [...new Map((await db.all('packs')).flatMap(p => p.bibles || []).map(x => [x.id, x])).values()];
  if (!bibles.length) return toast('성경 본문이 아직 없습니다. 서재의 설정에서 자료를 넣으십시오.');
  for (const x of bibles) {
    let h = ''; for (let k = c; k <= (c2 || c); k++) { const ch = await db.get('bible', `${x.id}:${b}:${k}`); if (ch) h += pick(ch.rows, k === c ? v : 1, c2 ? (k === c2 ? v2 : 999) : v2).map(q => `<p class="v"><sup>${num(q)}</sup>${esc(q[1]) || '<span class="none">본문에 없는 절</span>'}</p>`).join(''); }
    out.push(`<p class="sec">${esc(x.name)}</p><div class="read" lang="${x.lang}">${h || '<p class="none">이 역본에는 이 절 번호가 없습니다.</p>'}</div>`);
  }
  sheet(`<b>${label(r)}</b>${out.join('')}<div class="row"><a class="btn" href="#/bible/${b}/${c}/${v}">이 장 열기</a><button data-x>닫기</button></div>`);
}
