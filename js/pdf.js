import {main, $, esc} from './ui.js'; import * as db from './db.js';
let lib, cur;
const base = new URL('../vendor/pdfjs/', import.meta.url).href;
export function closePdf() { cur?.(); cur = null; main.classList.remove('pdf'); document.body.classList.remove('wide'); }
export async function openPdf(book, want) {
  const {file} = book; main.classList.add('pdf'); document.body.classList.add('wide');
  main.innerHTML = `<div class="pdfbar"><input type="text" inputmode="numeric" aria-label="쪽"><span>/ ${book.pages}</span><span class="g"></span><button data-z="-1" aria-label="축소">−</button><button data-z="0">너비 맞춤</button><button data-z="1" aria-label="확대">+</button></div><div class="pages" tabindex="0" aria-label="${esc(book.title)}"></div>`;
  const box = $('.pages'), inp = $('.pdfbar input'); let dead = false, doc, task; cur = () => { dead = true; task?.destroy(); };
  if (!lib) { lib = await import('../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; if ('rendererSrc' in lib.GlobalWorkerOptions) lib.GlobalWorkerOptions.rendererSrc = base + 'pdf.renderer.min.mjs'; }
  const url = URL.createObjectURL(await db.readFile(file)); if (dead) return;
  task = lib.getDocument({url, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false});
  try { doc = await task.promise; } catch (e) { if (!dead) { main.classList.remove('pdf'); main.innerHTML = '<p class="warn">이 책을 열지 못했습니다. 서재의 설정에서 자료 묶음을 다시 넣어 보십시오.</p>'; } return; } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  if (dead) return;
  const v1 = (await doc.getPage(1)).getViewport({scale: 1}); let zoom = 1, now = 1; const R = new Map(), L = [];
  const width = () => Math.min(box.clientWidth - 16, 900) * zoom;
  for (let i = 1; i <= doc.numPages; i++) { const p = document.createElement('div'); p.className = 'pg'; p.dataset.p = i; box.append(p); L.push(p); }
  const layout = () => { const w = width(); for (const p of L) { p.style.width = w + 'px'; p.style.height = w * (p.ratio || v1.height / v1.width) + 'px'; } };
  const drop = p => { R.get(p)?.cancel?.(); R.delete(p); p.replaceChildren(); };
  async function draw(p) {
    if (R.has(p)) return; R.set(p, {}); const page = await doc.getPage(+p.dataset.p); if (dead || !R.has(p)) return;
    const v = page.getViewport({scale: 1}); p.ratio = v.height / v.width; p.style.height = p.clientWidth * p.ratio + 'px';
    const s = Math.min(p.clientWidth / v.width * Math.min(devicePixelRatio || 1, 2.5), 4096 / v.width), vp = page.getViewport({scale: s}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const t = page.render({canvas: c, viewport: vp}); R.set(p, t); try { await t.promise; if (R.get(p) === t) p.replaceChildren(c); } catch (e) { if (e?.name !== 'RenderingCancelledException') console.error(e); }
  }
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? draw(e.target) : drop(e.target)), {root: box, rootMargin: '100% 0px'});
  const jump = n => { n = Math.min(doc.numPages, Math.max(1, n || 1)); box.scrollTop = L[n - 1].offsetTop - box.offsetTop - 6; now = n; inp.value = n; };
  layout(); jump(want || await db.kv('page:' + book.id, 1)); L.forEach(p => io.observe(p));
  let st; box.onscroll = () => { const y = box.scrollTop + box.clientHeight / 3 + box.offsetTop; let a = 0, b = L.length - 1; while (a < b) { const m = a + b + 1 >> 1; L[m].offsetTop <= y ? a = m : b = m - 1; } if (now !== a + 1) { now = a + 1; if (document.activeElement !== inp) inp.value = now; } clearTimeout(st); st = setTimeout(() => dead || db.setKv('page:' + book.id, now), 400); };
  inp.onchange = () => { jump(parseInt(inp.value)); inp.blur(); };
  const re = () => { const n = now; L.forEach(drop); layout(); jump(n); L.forEach(p => { io.unobserve(p); io.observe(p); }); };
  main.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { const z = +b.dataset.z; zoom = z ? Math.min(4, Math.max(.5, zoom * (z > 0 ? 1.25 : .8))) : 1; re(); });
  let w = box.clientWidth, rt; const ro = new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 20) { w = box.clientWidth; clearTimeout(rt); rt = setTimeout(re, 150); } }); ro.observe(box);
  cur = () => { dead = true; io.disconnect(); ro.disconnect(); task.destroy(); };
}
