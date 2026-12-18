import {esc, fileUrl} from './ui.js'; import * as db from './db.js';
/** 그림 전체 화면. 두 손가락, 휠, 두 번 누르기로 확대한다. */
export async function openImage(id) {
  const i = await db.get('images', id); if (!i) return;
  const d = document.createElement('dialog'); d.className = 'img';
  d.innerHTML = `<div class="stage"><img alt="${esc(i.title)}" draggable="false"></div><footer><span>${esc(i.title)}<br><a href="#/item/${i.item}/img/${i.id}">${esc(i.from)}</a></span><button data-s>파일로 저장</button><button data-x>닫기</button></footer>`;
  const img = d.querySelector('img'), st = d.querySelector('.stage'), url = URL.createObjectURL(await db.readFile(i.file)); img.src = url;
  document.body.append(d); d.onclose = () => { URL.revokeObjectURL(url); d.remove(); }; d.showModal();
  d.onclick = e => { if (e.target.closest('[data-x],a')) d.close(); if (e.target.closest('[data-s]')) { const a = document.createElement('a'); a.href = url; a.download = i.title.replace(/[^가-힣\w .-]/g, '') + '.png'; a.click(); } };
  let k = 1, x = 0, y = 0, last = 0; const P = new Map();
  const set = () => { const r = st.getBoundingClientRect(), w = img.offsetWidth * k, h = img.offsetHeight * k, ox = img.offsetLeft, oy = img.offsetTop; const lim = (p, o, s, box) => s <= box ? (box - s) / 2 - o : Math.min(-o, Math.max(box - s - o, p)); x = lim(x, ox, w, r.width); y = lim(y, oy, h, r.height); img.style.transform = `translate(${x}px,${y}px) scale(${k})`; };
  const zoom = (f, cx, cy) => { const r = st.getBoundingClientRect(), n = Math.min(8, Math.max(1, k * f)), px = cx - r.left - img.offsetLeft, py = cy - r.top - img.offsetTop; x = px - (px - x) * n / k; y = py - (py - y) * n / k; k = n; set(); };
  st.onwheel = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY / 300), e.clientX, e.clientY); };
  st.onpointerdown = e => { st.setPointerCapture(e.pointerId); P.set(e.pointerId, e); if (P.size === 1) { if (e.timeStamp - last < 300) zoom(k > 1 ? .01 : 2.5, e.clientX, e.clientY); last = e.timeStamp; } };
  st.onpointermove = e => { const o = P.get(e.pointerId); if (!o) return;
    if (P.size === 1) { x += e.clientX - o.clientX; y += e.clientY - o.clientY; set(); }
    else { const q = [...P.entries()].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(o.clientX - q.clientX, o.clientY - q.clientY), b = Math.hypot(e.clientX - q.clientX, e.clientY - q.clientY); if (a) zoom(b / a, (e.clientX + q.clientX) / 2, (e.clientY + q.clientY) / 2); }
    P.set(e.pointerId, e); };
  st.onpointerup = st.onpointercancel = e => P.delete(e.pointerId);
}
export async function fillFigures(root) {
  for (const f of root.querySelectorAll('figure[data-img]')) {
    const i = await db.get('images', f.dataset.img); if (!i) continue;
    const b = document.createElement('button'); b.setAttribute('aria-label', i.title + ' 크게 보기'); b.onclick = () => openImage(i.id);
    const im = new Image(); im.alt = i.title; im.width = i.w; im.height = i.h; im.loading = 'lazy'; im.src = await fileUrl(i.file); b.append(im); f.prepend(b);
    if (!f.querySelector('figcaption')) { const c = document.createElement('figcaption'); c.textContent = i.title; f.append(c); }
  }
}
