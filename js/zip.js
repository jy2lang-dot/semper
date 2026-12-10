// 큰 zip을 통째로 메모리에 올리지 않고 필요한 부분만 읽는다.
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
async function crc32(blob) {
  let c = 0xffffffff;
  for (const r = blob.stream().getReader(); ;) { const {done, value} = await r.read(); if (done) break; for (let i = 0; i < value.length; i++) c = TABLE[(c ^ value[i]) & 255] ^ (c >>> 8); }
  return (c ^ 0xffffffff) >>> 0;
}
const view = async (b, s, e) => new DataView(await b.slice(s, e).arrayBuffer());
export async function openZip(file) {
  const bad = () => new Error('자료 묶음 파일이 아니거나 끝까지 받아지지 않았습니다.');
  const from = Math.max(0, file.size - 65557), tail = await view(file, from, file.size);
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  const size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
  if (start + size > file.size) throw bad();
  const d = await view(file, start, start + size), E = new Map(), td = new TextDecoder();
  for (let p = 0; p + 46 <= size;) {
    if (d.getUint32(p, true) !== 0x02014b50) throw bad();
    const n = d.getUint16(p + 28, true), name = td.decode(new Uint8Array(d.buffer, p + 46, n));
    E.set(name, {m: d.getUint16(p + 10, true), crc: d.getUint32(p + 16, true), cs: d.getUint32(p + 20, true), us: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true)});
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  async function blob(name) {
    const x = E.get(name); if (!x) throw new Error('묶음 안에 빠진 파일이 있습니다: ' + name);
    const h = await view(file, x.at, x.at + 30), s = x.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let b = file.slice(s, s + x.cs);
    try { if (x.m === 8) b = await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); } catch { b = new Blob(); }
    if (b.size !== x.us || await crc32(b) !== x.crc) throw new Error('손상된 파일이 있습니다. 묶음을 다시 받아 주십시오.');
    return b;
  }
  return {names: [...E.keys()], size: n => E.get(n)?.us, blob, json: async n => JSON.parse(await (await blob(n)).text())};
}
