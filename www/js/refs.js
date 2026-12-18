import {BOOKS} from './books.js';
// 글에서 성경 구절과 Day 표기를 찾는다.
const FULL = new Map(), SHORT = new Map();
BOOKS.forEach((b, i) => { FULL.set(b.ko, i + 1); FULL.set(b.en.toLowerCase(), i + 1); SHORT.set(b.ab, i + 1); });
for (const [n, b] of [['계시록', 66], ['예레미야 애가', 25], ['애가', 25], ['요한1서', 62], ['요한2서', 63], ['요한3서', 64], ['psalm', 19], ['song of solomon', 22]]) FULL.set(n, b);
const alt = m => [...m.keys()].sort((a, b) => b.length - a.length).join('|');
const D = '\\s*[–—~-]\\s*';
const HEAD = new RegExp(`(?<![가-힣A-Za-z0-9])(?:(${alt(FULL)})|(${alt(SHORT)}))\\s?(?=\\d)`, 'gi');
const CV = new RegExp(`(\\d{1,3}):(\\d{1,3})[상하]?(?:${D}(?:(\\d{1,3}):)?(\\d{1,3})[상하]?)?`, 'y');
const CHAP = new RegExp(`(\\d{1,3})(?:${D}(\\d{1,3}))?\\s?[장편](?:\\s?(\\d{1,3})(?:${D}(\\d{1,3}))?절)?`, 'y');
const MOREV = new RegExp(`(\\d{1,3})(?:${D}(\\d{1,3}))?(?![\\d:장편]|\\s?[장편년월일개권쪽명])`, 'y');
const SEP = /\s*([,;])\s*/y, DAY = /\bDay\s?(\d{1,3})(?!\d)/g, DAYMORE = /,\s*(\d{1,3})(?![\d:]|\s?[가-힣])/y;

const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
const ok = (b, c, v) => { const n = BOOKS[b - 1].v[c - 1]; return n && (!v || v <= n); };
function fromCV(m, b) {
  const c = +m[1], v = +m[2]; if (!ok(b, c, v)) return null;
  const r = {i: m.index, n: m[0].length, b, c, v};
  if (m[4]) { if (m[3] && +m[3] !== c) { r.c2 = +m[3]; r.v2 = +m[4]; } else if (+m[4] > v) r.v2 = +m[4]; }
  return r;
}
function fromChap(m, b) {
  const c = +m[1]; if (!ok(b, c, +m[3] || 0)) return null;
  const r = {i: m.index, n: m[0].length, b, c};
  if (m[2] && +m[2] > c && ok(b, +m[2])) r.c2 = +m[2];
  if (m[3]) { r.v = +m[3]; if (+m[4] > r.v) r.v2 = +m[4]; }
  return r;
}
/** ctx: 글 제목에서 얻은 {b,c,c2}. 책 이름 없이 쓴 "16:7"은 이 범위 안일 때만 잇는다. */
export function findRefs(s, ctx) {
  const out = []; let m, used = 0;
  HEAD.lastIndex = 0;
  while ((m = HEAD.exec(s))) {
    const b = m[1] ? FULL.get(m[1].toLowerCase()) : SHORT.get(m[2]);
    let p = m.index + m[0].length, x = at(CV, s, p), r = x && fromCV(x, b);
    if (!r && m[1]) { x = at(CHAP, s, p); r = x && fromChap(x, b); }
    if (!r) continue;
    r.n += r.i - m.index; r.i = m.index; out.push(r);
    let last = r; p = r.i + r.n;
    for (;;) {
      const sep = at(SEP, s, p); if (!sep) break;
      const q = p + sep[0].length;
      let y = at(CV, s, q), t = y && fromCV(y, b);
      if (!t && sep[1] === ',' && last.v && !last.c2 && (y = at(MOREV, s, q)) && ok(b, last.c, +y[1])) {
        t = {i: q, n: y[0].length, b, c: last.c, v: +y[1]}; if (+y[2] > t.v) t.v2 = +y[2];
      }
      if (!t) break;
      out.push(t); last = t; p = t.i + t.n;
    }
    HEAD.lastIndex = used = p;
  }
  const free = (i, n) => !out.some(r => i < r.i + r.n && r.i < i + n);
  if (ctx?.b) {
    const bare = new RegExp(`(?<![\\d:.,])${CV.source}|(?<![가-힣\\d]\\s?)${CHAP.source}`, 'g');
    while ((m = bare.exec(s))) {
      const r = m[1] ? fromCV(m, ctx.b) : fromChap(Object.assign([m[0], ...m.slice(5)], {index: m.index}), ctx.b);
      if (r && free(r.i, r.n) && r.c >= ctx.c && r.c <= (ctx.c2 || ctx.c)) out.push(r);
    }
  }
  DAY.lastIndex = 0;
  while ((m = DAY.exec(s))) {
    out.push({i: m.index, n: m[0].length, day: +m[1]});
    let p = DAY.lastIndex, y;
    while ((y = at(DAYMORE, s, p))) { out.push({i: p + y[0].length - y[1].length, n: y[1].length, day: +y[1]}); p += y[0].length; }
    DAY.lastIndex = p;
  }
  return out.sort((a, b) => a.i - b.i);
}
/** 검색창 입력 전체가 구절이면 {b,c,v,v2} */
export function parseQuery(q) {
  q = q.trim().replace(/\s+/g, ' ');
  const m = q.match(new RegExp(`^(${alt(FULL)}|${alt(SHORT)}) ?(\\d{1,3})(?: ?(?:[장편:]) ?(?:(\\d{1,3})(?:${D}(\\d{1,3}))?절?)?)?$`, 'i'));
  if (!m) return null;
  const b = FULL.get(m[1].toLowerCase()) || SHORT.get(m[1]);
  if (!ok(b, +m[2], +m[3] || 0)) return null;
  return {b, c: +m[2], v: +m[3] || undefined, v2: +m[4] || undefined};
}
export function titleCtx(t) { const r = findRefs(t).filter(r => r.b); return r.length && r.every(x => x.b === r[0].b) ? r[0] : null; }
export function label(r) {
  return BOOKS[r.b - 1].ko + ' ' + r.c + (r.v ? ':' + r.v + (r.c2 ? '–' + r.c2 + ':' + r.v2 : r.v2 ? '–' + r.v2 : '') : (r.c2 ? '–' + r.c2 : '') + (r.b === 19 ? '편' : '장'));
}
