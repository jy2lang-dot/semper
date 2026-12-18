import {$, $$, esc, main, side, go, toast, freeUrls, linkify, verseSheet, num} from './ui.js';
import * as db from './db.js'; import {BOOKS} from './books.js'; import {label} from './refs.js';
import {fillFigures, openImage} from './viewer.js'; import {openPdf, closePdf} from './pdf.js';
import {search, searchBooks, snippet, markWords, norm, resetSearch} from './search.js'; import {importPack, removePack} from './importer.js'; import * as G from './gdrive.js';
export const VERSION = '기본판 1';
export const NATIVE = !!(window.Capacitor?.isNativePlatform?.() || window.__TAURI_INTERNALS__);
const MENU = [['today', '오늘'], ['plan', '커리큘럼'], ['topics', '주제'], ['bible', '성경'], ['library', '서재']];
const CATS = ['구약', '신약', '조직신학', '교회사', '변증학', '통합', '실천신학'];
const day1 = d => new Date(...d.split('-').map((x, i) => i === 1 ? x - 1 : +x));
const today = start => Math.round((new Date(new Date().setHours(0, 0, 0, 0)) - day1(start)) / 864e5) + 1;
const head = (t, m) => `<h2 class="lead">${esc(t)}</h2>` + (m ? `<p class="meta">${m}</p>` : '');
const li = (h, b, s) => `<li><a href="${h}"><b>${b}</b>${s ? `<small>${s}</small>` : ''}</a></li>`;
const ul = a => `<ul class="list">${a.join('')}</ul>`;
const itemLi = i => li(i.kind === 'day' ? `#/day/${i.day}` : `#/item/${i.id}`, (i.day ? `Day ${i.day}. ` : '') + esc(i.title), esc(short(i.sub)));
const short = s => (s || '').split(' › ').slice(0, 2).join(' › ');
const items = async () => (await db.all('items')).sort((a, b) => (a.day || 999) - (b.day || 999));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let title = t => { $('#title').textContent = t; document.title = t === 'Semper' ? t : t + ' – Semper'; };
let seq = 0, posKey = null, posT;

async function empty() {
  if ((await db.all('packs')).length) return false;
  main.innerHTML = head('자료를 넣으면 시작합니다', '이 앱에는 아직 아무 자료도 없습니다. 받아 둔 자료 묶음(zip) 파일을 고르십시오. 파일은 이 기기 안에만 저장됩니다.') + picker(); bindPicker(); return true;
}
const picker = () => `<div class="row"><label class="btn" tabindex="0">자료 묶음 고르기<input type="file" ${NATIVE ? '' : 'accept=".zip,application/zip"'} multiple hidden></label></div><p class="hint">여러 묶음을 한꺼번에 골라도 됩니다. 하나씩 차례로 넣습니다.</p><div id="prog"></div>`;
let busy = false;
function bindPicker() {
  const inp = $('input[type=file]', main), p = $('#prog', main); inp.parentElement.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') inp.click(); };
  inp.onchange = async () => {
    const fs = [...inp.files]; if (!fs.length || busy) return; busy = true; inp.disabled = true; let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    const N = fs.length, done = [], bad = [];
    p.innerHTML = '<progress max="1" value="0"></progress><p class="hint"></p><ul class="list" id="impres"></ul>';
    const note = (ok, f, m) => $('#impres', p)?.insertAdjacentHTML('beforeend', `<li><span class="${ok ? '' : 'warn'}">${ok ? '넣음' : '못 넣음'}: ${esc(f.name)}</span>${m ? `<small>${esc(m)}</small>` : ''}</li>`);
    try {
      for (const [i, f] of fs.entries()) {
        const pre = N > 1 ? `${i + 1}/${N} ${f.name} — ` : '';
        try { await importPack(f, (t, v) => { const g = $('progress', p); if (g) { g.value = (i + v) / N; $('.hint', p).textContent = pre + t; } }); done.push(f); if (N > 1) note(true, f); }
        catch (e) { console.error(e); const m = e.name === 'QuotaExceededError' ? '저장 공간이 모자랍니다. 공간을 비운 뒤 다시 넣으십시오.' : e.message; bad.push(f); f.err = m; note(false, f, m); if (e.name === 'QuotaExceededError') { fs.slice(i + 1).forEach(x => note(false, x, '저장 공간이 모자라 넣지 않았습니다.')); bad.push(...fs.slice(i + 1)); break; } }
      }
      if (done.length) resetSearch();
      if (!bad.length) { toast(N > 1 ? `자료 묶음 ${N}개를 넣었습니다.` : '자료를 넣었습니다.'); go('#/today'); if (location.hash === '#/today') route(); }
      else if (N === 1) p.innerHTML = `<p class="warn">${esc(fs[0].err)}<br>이미 있던 자료는 그대로입니다.</p>`;
      else { const list = $('#impres', p).innerHTML; if (done.length) await route(); const q = $('#prog', main) || p; q.innerHTML = `<p class="hint"><span class="warn">${done.length}개를 넣고 ${bad.length}개는 넣지 못했습니다.</span> 못 넣은 묶음 때문에 이미 있던 자료가 바뀌지는 않습니다.</p><ul class="list" id="impres">${list}</ul>`; }
    }
    finally { busy = false; inp.disabled = false; inp.value = ''; lock?.release().catch(() => {}); }
  };
}
const weekStrip = (ds, cur) => `<div class="week">${ds.map(d => `<a href="#/day/${d.day}" ${d.day === cur ? 'aria-current="page"' : ''}><small>${esc(d.wd || '')}</small><b>${d.day}</b><small>${esc({조직신학: '조직', 실천신학: '실천'}[d.cat] || d.cat || '')}</small></a>`).join('')}</div>`;

const V = {
  async today() {
    title('Semper'); if (await empty()) return;
    const ps = await db.all('packs'), p = ps.find(x => x.start) || ps[0], all = await items(), n = p.start ? today(p.start) : 0, it = all.find(i => i.day === n), last = await db.kv('last'), wn = Math.max(1, Math.ceil(n / 7)), wk = all.find(i => i.kind === 'week' && i.week === wn), days = Array.from({length: 7}, (_, k) => wn * 7 - 6 + k).map(d => all.find(i => i.kind === 'day' && i.day === d) || {day: d});
    let h = it ? head(`Day ${n}`, esc(it.title)) + `<div class="row"><a class="btn" href="#/day/${n}">읽기</a></div>` : head(`Day ${n}`, n < 1 ? '커리큘럼이 아직 시작되지 않았습니다.' : '오늘 강의는 아직 자료에 없습니다.');
    if (last) h += `<p class="sec">이어 읽기</p>` + ul([li(last.h, esc(last.t), esc(last.s))]);
    if (n >= 1) { const intro = wk && await db.get('docs', wk.id); h += `<p class="sec">${esc(wk?.title || `Week ${wn}`)}</p>${weekStrip(days, n)}` + (intro ? `<div class="read theme">${intro.sections[0].html}</div>` : `<p class="hint">Week ${wn} 강의안은 아직 자료에 없습니다. 강의안 묶음을 새로 넣으면 여기에 나옵니다.</p>`); }
    main.innerHTML = h; linkify($('.read', main) || main);
  },
  async plan() {
    title('커리큘럼'); if (await empty()) return; const all = (await items()).filter(i => i.kind === 'day'), W = Map.groupBy ? Map.groupBy(all, i => i.week) : all.reduce((m, i) => m.set(i.week, [...(m.get(i.week) || []), i]), new Map());
    const guide = (await items()).filter(i => i.kind === 'plan');
    main.innerHTML = (guide.length ? ul(guide.map(itemLi)) : '') + head('Year 1') + [...W].sort((a, b) => a[0] - b[0]).map(([w, d]) => `<p class="sec">Week ${w}</p>${ul(d.map(itemLi))}`).join('');
  },
  async day(n, tab, k) {
    const i = (await items()).find(x => x.day === +n);
    if (!i) { title('Day ' + n); if (await empty()) return; main.innerHTML = head(`Day ${esc(n)}`, '이 Day는 지금 넣은 자료 묶음에 없습니다. 아직 쓰지 않았거나 원고를 찾지 못한 Day입니다.') + `<div class="row"><a class="btn" href="#/plan">있는 Day 보기</a></div>`; return; }
    return showDoc(i, tab, k);
  },
  async item(id, tab, k) { const i = await db.get('items', id); if (!i) { main.innerHTML = head('자료를 찾지 못했습니다'); return; } if (i.day && tab !== 'img') return showDoc(i, tab, k); return showDoc(i, tab, k); },
  async topics(cat) {
    title(cat || '주제'); if (await empty()) return; const all = (await items()).filter(i => i.cat && i.kind !== 'old'), img = await db.all('images'), books = await db.all('books');
    if (!cat) { main.innerHTML = head('주제') + ul([...CATS.map(c => { const n = all.filter(i => i.cat === c).length; return li(`#/topics/${c}`, c, n ? `글 ${n}편` : '아직 없음'); }), li('#/images', '그림 모음', `${img.length}점`)]); return; }
    const mine = all.filter(i => i.cat === cat && i.kind === 'day'), ess = all.filter(i => i.cat === cat && i.kind !== 'day'), bk = books.filter(b => b.cat === cat), im = img.filter(i => i.cat === cat);
    main.innerHTML = head(cat) + (ess.length ? `<p class="sec">논고·특별판</p>${ul(ess.map(itemLi))}` : '') + (mine.length ? `<p class="sec">강의 Day</p>${ul(mine.map(itemLi))}` : '') + (mine.length || ess.length ? '' : '<p class="hint">이 묶음에는 해당하는 글이 없습니다.</p>') + (bk.length ? `<p class="sec">관련 도서 <span class="hint">${bk.length}권</span></p>${ul(bk.sort((x, y) => (x.order || 0) - (y.order || 0)).slice(0, 30).map(bookLi))}${bk.length > 30 ? '<p class="hint">나머지는 서재에서 볼 수 있습니다.</p>' : ''}` : '') + (im.length ? `<p class="sec">그림</p>${gallery(im)}` : ''); await fillFigures(main);
  },
  async images() { title('그림 모음'); if (await empty()) return; const im = await db.all('images'); main.innerHTML = head('그림 모음', `${im.length}점`) + gallery(im); await fillFigures(main); },
  async bible(b, c, v) {
    b = +b; c = +c; if (await empty()) return title('성경');
    if (!b) { title('성경'); const last = await db.kv('bible'); const g = (t, a, z) => `<p class="sec">${t}</p><div class="books">${BOOKS.slice(a, z).map((x, i) => `<a href="#/bible/${a + i + 1}">${x.ko}</a>`).join('')}</div>`; main.innerHTML = (last ? `<div class="row"><a class="btn" href="#/bible/${last.b}/${last.c}">${label(last)} 이어 읽기</a></div>` : '') + g('구약', 0, 39) + g('신약', 39, 66); return; }
    const B = BOOKS[b - 1]; if (!B || c && !B.v[c - 1]) return go('#/bible');
    if (!c) { title(B.ko); main.innerHTML = head(B.ko, `${B.v.length}${b === 19 ? '편' : '장'}`) + `<div class="grid">${B.v.map((_, i) => `<a href="#/bible/${b}/${i + 1}">${i + 1}</a>`).join('')}</div>`; return; }
    title(label({b, c})); db.setKv('bible', {b, c});
    const vers = [...new Map((await db.all('packs')).flatMap(p => p.bibles || []).map(x => [x.id, x])).values()], has = id => vers.some(x => x.id === id), en0 = await db.kv('en', 'niv'), en = has(en0) ? en0 : 'niv';
    let mode = await db.kv('ver', 'krv'); if (mode !== 'both' && !has(mode)) mode = 'krv';
    const K = await db.get('bible', `krv:${b}:${c}`), N = await db.get('bible', `${mode === 'both' ? en : mode}:${b}:${c}`) || {rows: []}, enName = vers.find(x => x.id === en)?.name || 'NIV';
    const no = '<span class="none">본문에 없는 절</span>', line = (r, en) => `${r[2] ? `<p class="vh">${esc(r[2])}</p>` : ''}<p class="v" data-v="${r[0]}" data-to="${r[3] || r[0]}"><sup>${num(r)}</sup>${esc(r[1]) || no}${en || ''}</p>`;
    let h = ''; if (mode === 'krv') h = K.rows.map(r => line(r)).join('');
    else if (mode !== 'both') h = N.rows.map(r => line(r)).join('');
    else { const used = new Set(); h = K.rows.map(r => { const e = N.rows.filter(x => x[0] >= r[0] && x[0] <= (r[3] || r[0])); e.forEach(x => used.add(x[0])); return line(r, e.length ? `<span class="en" lang="en">${e.map(x => (e.length > 1 ? x[0] + ' ' : '') + esc(x[1])).join(' ')}</span>` : `<span class="en none">${esc(enName)}에는 이 절 번호가 없습니다</span>`); }).join('') + N.rows.filter(x => !used.has(x[0])).map(x => line([x[0], x[1]])).join(''); }
    const prev = c > 1 ? [b, c - 1] : b > 1 ? [b - 1, BOOKS[b - 2].v.length] : null, next = c < B.v.length ? [b, c + 1] : b < 66 ? [b + 1, 1] : null, a = (x, t) => x ? `<a class="btn sub" href="#/bible/${x[0]}/${x[1]}">${t(label({b: x[0], c: x[1]}))}</a>` : '<span></span>';
    main.innerHTML = `<div class="bar"><div class="seg" role="group" aria-label="역본">${[...vers.map(x => [x.id, x.name]), ['both', `나란히 (${enName})`]].map(([k, t]) => `<button data-m="${k}" aria-pressed="${k === mode}">${esc(t)}</button>`).join('')}</div><a href="#/bible/${b}">장 고르기</a></div><div class="read" lang="${mode === 'krv' || mode === 'both' ? 'ko' : 'en'}">${h}</div><div class="pn">${a(prev, t => '‹ ' + t)}${a(next, t => t + ' ›')}</div><div id="rel"></div>`;
    $$('[data-m]', main).forEach(x => x.onclick = async () => { const y0 = main.getBoundingClientRect().top, e = v ? null : $$('.v', main).find(e => e.getBoundingClientRect().bottom > y0 + 8), n = e?.dataset.v, dy = e && e.getBoundingClientRect().top; await db.setKv('ver', x.dataset.m); if (!['krv', 'both'].includes(x.dataset.m)) await db.setKv('en', x.dataset.m); await V.bible(b, c, v); const f = n && $$('.v', main).find(e => +e.dataset.v <= n && +e.dataset.to >= n); if (f) main.scrollTop += f.getBoundingClientRect().top - dy; });
    const key = `${b}:${c}`, rel = (await items()).map(i => [i, (i.ch || []).find(x => x[0] === key)?.[1] || 0]).filter(x => x[1]).sort((x, y) => y[1] - x[1]).map(x => x[0]), im = (await db.all('images')).filter(i => i.ch.includes(key));
    const bks = (await db.all('books')).filter(x => x.bb === b);
    const relH = (bks.length ? `<p class="sec">이 책 자료</p>${ul(bks.map(bookLi))}` : '') + (rel.length ? `<p class="sec">이 장을 다룬 글</p>${ul(rel.slice(0, 12).map(itemLi))}` : '') + (im.length ? `<p class="sec">이 장과 관련된 그림</p>${gallery(im)}` : '');
    const wide = matchMedia('(min-width:900px)').matches; (wide ? side : $('#rel')).innerHTML = relH || (wide ? '<p class="hint">이 장을 다룬 글은 아직 없습니다.</p>' : ''); await fillFigures(wide ? side : $('#rel'));
    if (v) { const e = $$('.v', main).find(x => +x.dataset.v <= v && +x.dataset.to >= v); if (e) { e.classList.add('on'); e.scrollIntoView({block: 'center'}); } return true; }
  },
  async library() {
    title('서재'); const books = (await db.all('books')).sort((a, b) => (a.order || 0) - (b.order || 0)), C = new Map();
    for (const b of books) { const k = b.coll || '참고도서'; C.set(k, [...(C.get(k) || []), b]); }
    main.innerHTML = head('서재') + (C.size ? ul([...C].map(([k, a]) => li(`#/shelf/${encodeURIComponent(k)}`, esc(k), `${a.length}권, ${[...new Set(a.map(b => b.group).filter(Boolean))].length || 1}묶음`))) : '<p class="hint">아직 넣은 책이 없습니다. 책 묶음(zip)을 설정에서 넣으십시오.</p>') + `<p class="sec">설정</p>${ul([li('#/settings', '화면, 자료 묶음, 기기', '글자 크기, 자료 넣기와 지우기, 저장 공간')])}`;
  },
  async shelf(k, g) {
    k = decodeURIComponent(k || ''); g = g && decodeURIComponent(g); title(k); const books = (await db.all('books')).filter(b => (b.coll || '참고도서') === k).sort((a, b) => (a.order || 0) - (b.order || 0));
    if (!books.length) return go('#/library');
    const G = new Map(); for (const b of books) G.set(b.group || '', [...(G.get(b.group || '') || []), b]);
    if (g != null && G.has(g)) { main.innerHTML = head(g, `${k}, ${G.get(g).length}권`) + ul(G.get(g).map(bookLi)); return; }
    main.innerHTML = head(k, `${books.length}권`) + (G.size > 1 ? [...G].map(([n, a]) => `<p class="sec">${esc(n || '기타')} <span class="hint">${a.length}권</span></p>${ul(a.slice(0, 8).map(bookLi))}${a.length > 8 ? `<div class="row"><a class="btn sub" href="#/shelf/${encodeURIComponent(k)}/${encodeURIComponent(n)}">${a.length}권 모두 보기</a></div>` : ''}`).join('') : ul(books.map(bookLi)));
  },
  async settings() {
    title('설정'); const packs = await db.all('packs'), books = await db.all('books'), e = await navigator.storage.estimate?.() || {}, keep = await navigator.storage.persisted?.();
    const S = {fs: await db.kv('fs', 18), lh: await db.kv('lh', 1.85), theme: await db.kv('theme', ''), font: await db.kv('font', '')}, opt = (k, o) => `<div class="seg" role="group">${o.map(([v, t]) => `<button data-o="${k}" data-v="${v}" aria-pressed="${String(S[k]) === String(v)}">${t}</button>`).join('')}</div>`;
    main.innerHTML = `<p class="sec">화면</p><div class="row">${opt('fs', [[16, '작게'], [18, '보통'], [20, '크게'], [23, '더 크게']])}${opt('lh', [[1.65, '좁게'], [1.85, '보통'], [2.1, '넓게']])}</div><div class="row">${opt('theme', [['', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']])}${opt('font', [['', '고딕'], ['serif', '명조']])}</div>`
      + `<p class="sec">자료 묶음</p>` + (packs.map(p => `<p>${esc(p.title)} <span class="hint">(${esc(p.version)}, 글 ${p.n.items}편, 그림 ${p.n.images}점, 책 ${p.n.books}권)</span> <button data-del="${esc(p.id)}">지우기</button></p>`).join('') || '<p class="hint">아직 넣은 자료가 없습니다.</p>') + picker()
      + `<p class="sec">이 기기</p><p>${(e.usage / 1e6 || 0).toFixed(0)}MB를 쓰고 있고, 최대 ${(e.quota / 1e9 || 0).toFixed(0)}GB까지 쓸 수 있습니다. ${keep || NATIVE ? '기기가 자료를 마음대로 지우지 않습니다.' : '공간이 모자라면 브라우저가 자료를 지울 수 있습니다. 앱으로 설치하면 이 위험이 줄어듭니다.'}</p><p class="hint">${NATIVE ? '설치한 앱이라 인터넷 없이 돌아갑니다' : `오프라인 준비: ${navigator.serviceWorker?.controller ? '되었습니다' : '아직 안 되었습니다. 인터넷에 연결된 채로 앱을 한 번 닫았다가 여십시오'}`}. ${VERSION}${NATIVE ? (window.Capacitor ? ', Android 앱' : ', Windows 앱') : ''}.</p>`
      + (inst ? '<div class="row"><button class="btn" id="inst">이 기기에 설치</button></div>' : '')
      + `<p class="sec">구글 로그인 시험</p><p>동기화를 만들기 전에, 로그인이 되는지와 얼마나 자주 풀리는지를 세 기기에서 확인합니다.</p><p><label>클라이언트 ID<input type="text" id="cid" autocomplete="off" spellcheck="false" placeholder="….apps.googleusercontent.com" value="${esc(await db.kv('cid', ''))}"></label></p><p><label>이 기기 이름<input type="text" id="dev" placeholder="폰, 태블릿, 랩탑" value="${esc(await db.kv('dev', ''))}"></label></p><div class="row"><button class="btn" id="glog">로그인하고 표시 남기기</button><button id="gclr">시험 기록 지우기</button></div><div id="gout"></div>`;
    bindPicker(); $$('[data-o]', main).forEach(x => x.onclick = async () => { await db.setKv(x.dataset.o, x.dataset.v); await look(); $$(`[data-o=${x.dataset.o}]`, main).forEach(y => y.setAttribute('aria-pressed', y === x)); });
    $$('[data-del]', main).forEach(x => x.onclick = async () => { if (x.dataset.sure) { await removePack(x.dataset.del); resetSearch(); toast('지웠습니다.'); route(); } else { x.dataset.sure = 1; x.textContent = '정말 지우기'; setTimeout(() => { delete x.dataset.sure; x.textContent = '지우기'; }, 4000); } });
    const b = $('#inst'); if (b) b.onclick = async () => { inst.prompt(); await inst.userChoice; inst = null; b.remove(); };
    bindGoogle();
  },
  async book(id, p) { const b = await db.get('books', id); if (!b) { main.innerHTML = head('책을 찾지 못했습니다'); return; } title(b.title); await db.setKv('last', {h: `#/book/${id}`, t: b.title, s: b.series}); await openPdf(b, +p || 0); return true; },
  async search(q = '') {
    title('검색'); if (await empty()) return; q = decodeURIComponent(q);
    main.innerHTML = `<input type="search" id="q" placeholder="낱말, 구절(고전 15:14), Day 193" aria-label="검색어" enterkeyhint="search"><div id="res"></div>`; const i = $('#q'); i.value = q; if (!q) i.focus(); let t;
    const run = async () => { const my = ++seq2, s = i.value.trim(); history.replaceState(null, '', '#/search/' + encodeURIComponent(s)); const res = $('#res'); if (!s) { res.innerHTML = ''; return; } const R = await search(s); if (my === seq2 && res.isConnected) results(res, R, s); };
    i.oninput = () => { clearTimeout(t); t = setTimeout(run, 220); }; i.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(t); run(); i.blur(); } }; if (q) await run();
  },
};
let seq2 = 0;
const bookLi = b => li(`#/book/${b.id}`, esc(b.title), esc([b.titleKo, b.group || b.series, b.pages + '쪽'].filter(Boolean).join(', ')));
const gallery = a => `<div class="gallery">${a.map(i => `<figure data-img="${i.id}"><figcaption>${esc(i.title)}</figcaption></figure>`).join('')}</div>`;
function results(res, R, q) {
  const w = R?.words || [], hl = encodeURIComponent(q), sec = (name, a, f, first = 6) => a.length ? `<section data-n="${name}"><p class="sec">${name} ${a.length}</p>${ul(a.slice(0, first).map(f))}${a.length > first ? '<button class="more">더 보기</button>' : ''}</section>` : '';
  const G = [['글 제목', R.titles, itemLi], ['글', R.text, u => li(`#/${u.item.day ? 'day/' + u.item.day : 'item/' + u.item.id}/${u.tab.id}/${u.k}?${hl}`, esc((u.item.day ? `Day ${u.item.day}. ` : '') + u.item.title), snippet(u.t, w, esc) + ` <span class="hint">${esc(u.tab.title)}</span>`)], ['그림', R.images, i => li(`#/item/${i.item}/img/${i.id}`, markWords(i.title, w, esc), esc(i.from))], ['성경 본문', R.bible, v => li(`#/bible/${v.b}/${v.c}/${v.v}`, `${label(v)} <small style="display:inline">${esc(R.names[v.ver] || '')}</small>`, markWords(v.t, w, esc))]];
  res.innerHTML = (R.ref ? `<div class="row"><a class="btn" href="#/bible/${R.ref.b}/${R.ref.c}${R.ref.v ? '/' + R.ref.v : ''}">${label(R.ref)} 열기</a></div>` : '') + G.map(([n, a, f]) => sec(n, a, f)).join('') || `<p class="hint">찾은 것이 없습니다. 낱말을 줄이거나 다르게 써 보십시오.</p>`;
  $$('.more', res).forEach(b => b.onclick = () => { const [n, a, f] = G.find(g => g[0] === b.parentElement.dataset.n), u = $('.list', b.parentElement), k = u.children.length; u.insertAdjacentHTML('beforeend', a.slice(k, k + 40).map(f).join('')); if (u.children.length >= a.length) b.remove(); });
  if (!R.nbooks) return;
  res.insertAdjacentHTML('beforeend', `<section id="bk"><p class="sec">책 <span class="hint">${R.nbooks}권에서 찾습니다</span></p><ul class="list"></ul><p class="hint" id="bkst"></p></section>`);
  const my = seq2, u = $('#bk .list', res), st = $('#bkst', res), alive = () => my === seq2 && res.isConnected; let shown = 0;
  const go1 = async () => { const n = await searchBooks(q, (hits, i, all) => { st.textContent = `${i}/${all}권 찾음`; if (hits.length) { u.insertAdjacentHTML('beforeend', hits.map(p => li(`#/book/${p.book.id}/${p.p}`, `${esc(p.book.title)} ${p.p}쪽`, snippet(p.t, w, esc))).join('')); shown += hits.length; } }, alive); if (alive()) st.textContent = n ? (n >= 300 ? '앞의 300쪽만 보입니다. 낱말을 더 넣어 좁히십시오.' : '') : '책에서는 찾은 쪽이 없습니다.'; };
  go1();
}
async function showDoc(i, tab, k) {
  const d = await db.get('docs', i.id), im = (await db.all('images')).filter(x => x.item === i.id), all = await items(), tabs = d.sections.map(s => [s.id, s.title]); let focusImg;
  if (i.day && im.length) tabs.push(['pics', '그림']);
  if (tab === 'img') { focusImg = k; k = null; tab = d.sections.find(s => s.html.includes(`data-img="${focusImg}"`))?.id; }
  const remembered = await db.kv('tab:' + i.id); if (!tabs.some(t => t[0] === tab)) tab = tabs.some(t => t[0] === remembered) ? remembered : tabs[0][0];
  const s = d.sections.find(x => x.id === tab), base = i.day ? `#/day/${i.day}` : `#/item/${i.id}`; title(i.day ? `Day ${i.day}` : i.title);
  const wk = i.day ? all.filter(x => x.kind === 'day' && x.week === i.week) : [];
  main.innerHTML = (wk.length > 1 ? weekStrip(wk, i.day) : '') + head(i.title, esc([short(i.sub), i.date].filter(Boolean).join(', '))) + (tabs.length > 1 ? `<div class="tabs" role="tablist">${tabs.map(([id, t]) => `<button role="tab" data-t="${id}" aria-selected="${id === tab}">${t}</button>`).join('')}</div>` : '') + (s ? `<div class="read">${s.html}</div>` : gallery(im));
  if (i.day && !tabs.some(t => t[0] === 'lecture')) $('.tabs', main)?.insertAdjacentHTML('afterend', '<p class="hint">이 Day의 강의안 원고는 자료에 없습니다.</p>');
  if (i.kind === 'old') { const p = all.find(x => x.id === i.parent); main.insertAdjacentHTML('afterbegin', `<p class="hint">이전 판입니다.${p ? ` 대표본: <a href="#/item/${p.id}">${esc(p.title)}</a>` : ''}</p>`); }
  if (tab === 'qa' && !tabs.some(t => t[0] === 'deep')) $('.read', main).insertAdjacentHTML('afterbegin', '<p class="hint">이 Day의 심화는 아직 없어 질문만 보입니다.</p>');
  const r = $('.read', main); if (r) linkify(r, d.ctx);
  $$('[data-t]', main).forEach(b => b.onclick = () => { db.setKv('tab:' + i.id, b.dataset.t); const h = `${base}/${b.dataset.t}`; if (location.hash === h) return; history.replaceState(null, '', h); route(); });
  db.setKv('tab:' + i.id, tab); if (i.kind !== 'week') db.setKv('last', {h: `${base}/${tab}`, t: (i.day ? `Day ${i.day}. ` : '') + i.title, s: tabs.find(t => t[0] === tab)[1]});
  const toc = r ? $$('h2,h3', r).filter(h => !h.closest('.q') && !(tab === 'qa' && h.tagName === 'H3')) : [], rel = i.days.filter(n => all.some(x => x.day === n)).map(n => all.find(x => x.day === n)), out = i.days.filter(n => !all.some(x => x.day === n));
  const olds = all.filter(x => x.kind === 'old' && x.parent === i.id);
  side.innerHTML = (toc.length > 2 ? `<p class="sec">목차</p>${ul(toc.map((h, n) => `<li><a href="#" data-toc="${n}" ${h.tagName === 'H3' ? 'style="padding-left:14px;font-size:14px"' : ''}>${esc(h.textContent)}</a></li>`))}` : '') + (rel.length ? `<p class="sec">이어진 Day</p>${ul(rel.map(itemLi))}` : '') + (out.length ? `<p class="hint">이 묶음에 없는 관련 Day: ${out.join(', ')}</p>` : '') + (olds.length ? `<p class="sec">이전 판</p>${ul(olds.map(o => li(`#/item/${o.id}`, esc(o.title), esc(o.src || ''))))}` : '') + (i.ch.length ? `<p class="sec">다룬 성경</p><p>${[...i.ch].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([x]) => { const [b, c] = x.split(':').map(Number); return `<a href="#/bible/${b}/${c}">${label({b, c})}</a>`; }).join(', ')}</p>` : '');
  $$('[data-toc]', side).forEach(a => a.onclick = e => { e.preventDefault(); toc[a.dataset.toc].scrollIntoView({block: 'start'}); });
  await fillFigures(main); posKey = `pos:${i.id}:${tab}`;
  if (focusImg) { await sleep(60); $(`[data-img="${CSS.escape(focusImg)}"]`, main)?.scrollIntoView({block: 'center'}); return true; }
  if (k != null && k !== '') { const e = $(`[data-k="${+k}"]`, main); if (e) { const f = norm(decodeURIComponent(query)).trim(), w = [f, ...f.split(/\s+/)].filter(Boolean); if (w.length) hilite(e, w); await sleep(30); e.scrollIntoView({block: 'center'}); return true; } }
  const y = await db.kv(posKey, 0); main.scrollTop = y; return true;
}
function hilite(e, w) { const t = document.createTreeWalker(e, 4), N = []; while (t.nextNode()) N.push(t.currentNode); for (const n of N) { const h = markWords(n.data, w, esc); if (h.includes('<mark>')) { const s = document.createElement('span'); s.innerHTML = h; n.replaceWith(...s.childNodes); } } }
async function bindGoogle() {
  const out = $('#gout'), fmt = t => new Date(t).toLocaleString('ko-KR', {dateStyle: 'medium', timeStyle: 'short'}), show = async () => { const l = await db.kv('glog', []); out.innerHTML = l.length ? `<p class="sec">이 기기의 로그인 기록</p>${l.slice(0, 8).map(x => `<p class="hint">${fmt(x.at)} ${esc(x.t)}</p>`).join('')}` : ''; }; show();
  const act = fn => async () => { const id = $('#cid').value.trim(), dev = $('#dev').value.trim() || '이름 없는 기기'; await db.setKv('cid', id); await db.setKv('dev', $('#dev').value.trim()); if (!/\.apps\.googleusercontent\.com$/.test(id)) return toast('클라이언트 ID를 먼저 넣으십시오. 안내 문서의 순서를 따르면 받을 수 있습니다.'); try { await G.ready(); if (!G.valid()) { const t0 = Date.now(); await G.login(id); await G.log(Date.now() - t0 < 2500 ? '창을 누르지 않고 이어졌습니다' : '로그인 창에서 다시 확인했습니다'); } await fn(dev); } catch (e) { await G.log('실패: ' + e.message); await show(); out.insertAdjacentHTML('afterbegin', `<p class="warn">${esc(e.message)}</p>`); } };
  $('#glog').onclick = act(async dev => { await G.mark(dev); const l = await G.list(); await show(); out.insertAdjacentHTML('afterbegin', `<p class="sec">숨은 폴더에 남은 표시 ${l.length}</p>${l.slice(0, 12).map(f => `<p>${esc(f.description)} <span class="hint">${fmt(f.createdTime)}</span></p>`).join('')}<p class="hint">다른 기기에서 남긴 표시가 여기 보이면 동기화 길이 열린 것입니다.</p>`); });
  $('#gclr').onclick = act(async () => { await G.clear(); await db.setKv('glog', []); out.innerHTML = ''; toast('시험 기록을 지웠습니다.'); });
}
let query = '';
async function route() {
  const my = ++seq; clearTimeout(posT); let h = location.hash || '#/today'; query = ''; const qi = h.indexOf('?'); if (qi > 0) { query = h.slice(qi + 1); h = h.slice(0, qi); }
  const [, name, ...a] = h.split('/'), v = V[name] ? name : 'today', top = {day: 'plan', item: 'plan', images: 'topics', book: 'library', shelf: 'library', settings: 'library'}[v] || v;
  closePdf(); posKey = null; side.innerHTML = ''; freeUrls(); $$('dialog').forEach(d => d.close());
  $('#nav').innerHTML = MENU.map(([k, t]) => `<a href="#/${k}" ${k === top ? 'aria-current="page"' : ''}>${t}</a>`).join(''); $('#back').hidden = MENU.some(m => m[0] === v) && !a[0]; $('#find').hidden = v === 'search';
  try { const kept = await V[v](...a.map(x => v === 'search' ? x : decodeURIComponent(x))); if (my !== seq) return; if (!kept) main.scrollTop = 0; }
  catch (e) { console.error(e); if (my === seq) main.innerHTML = `<p class="warn">화면을 여는 중 문제가 생겼습니다. ${esc(e.message)}</p>`; }
  main.dataset.ready = h;
}
async function look() { const r = document.documentElement, t = await db.kv('theme', ''), m = matchMedia('(prefers-color-scheme:dark)'); r.dataset.theme = t || (m.matches ? 'dark' : 'light'); r.dataset.font = await db.kv('font', ''); r.style.setProperty('--fs', (await db.kv('fs', 18)) + 'px'); r.style.setProperty('--lh', await db.kv('lh', 1.85)); }
matchMedia('(prefers-color-scheme:dark)').onchange = look;
let inst = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; });
document.addEventListener('click', e => { const a = e.target.closest('a[data-r]'); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); verseSheet(a.dataset.r); } });
main.addEventListener('scroll', () => { if (!posKey) return; clearTimeout(posT); const k = posKey; posT = setTimeout(() => db.setKv(k, main.scrollTop), 250); });
$('#back').onclick = () => history.length > 1 ? history.back() : go('#/today'); $('#find').onclick = () => go('#/search');
addEventListener('keydown', e => { if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); go('#/search'); } });
addEventListener('hashchange', route);
if ('serviceWorker' in navigator && !NATIVE) {
  const had = !!navigator.serviceWorker.controller; let re = false;
  navigator.serviceWorker.register('sw.js').then(r => { const w = s => s && s.addEventListener('statechange', () => { if (s.state === 'installed' && had) toast('새 버전이 있습니다.', '바꾸기', () => s.postMessage('go')); }); w(r.installing); r.addEventListener('updatefound', () => w(r.installing)); if (r.waiting && had) toast('새 버전이 있습니다.', '바꾸기', () => r.waiting.postMessage('go')); }).catch(console.error);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !re) { re = true; location.reload(); } });
}
try { await look(); await route(); } catch (e) { console.error(e); main.innerHTML = '<p class="warn">이 브라우저에서는 저장 기능을 쓸 수 없습니다. 시크릿 창이 아닌 Chrome이나 Edge에서 여십시오.</p>'; }
if (NATIVE) (async () => { // 설치 앱 자가 점검: 기기 로그에서 확인한다
  const r = {ua: navigator.userAgent.slice(-60)};
  try { const d = await navigator.storage.getDirectory(), f = await d.getFileHandle('_check', {create: true}), w = await f.createWritable(); await w.write('ok'); await w.close(); r.opfs = await (await f.getFile()).text(); await d.removeEntry('_check'); } catch (e) { r.opfs = 'ERR ' + e.message; }
  try { await db.kv('x', 0); r.idb = 'ok'; } catch (e) { r.idb = 'ERR ' + e.message; }
  r.persist = await navigator.storage.persist?.().catch(() => 'ERR'); r.multiple = !!$('input[type=file]')?.multiple; r.hash = location.href;
  console.log('SEMPER-CHECK ' + JSON.stringify(r));
})();
