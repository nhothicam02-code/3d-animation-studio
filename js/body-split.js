/* ============================================================
   Tách nhiều cơ thể gốc nằm chung trong 1 file (mesh liền) thành từng nhân vật.
   Lõi thuần số liệu — không phụ thuộc three, kiểm thử độc lập được.

   items: [{id, min:[x,y,z], max:[x,y,z]}]  — mỗi item là 1 mảnh liên thông (đã tính hộp bao trong toạ độ thế giới).
   Các nhân vật thường xếp thành lưới (hàng × cột) với khoảng hở giữa chúng, nên ta tách theo
   "khoảng hở": chiếu hộp bao các mảnh lên 1 trục, gộp các đoạn chồng nhau; chỗ nào còn khe hở = ranh giới.
   ============================================================ */

/** Gộp các đoạn chồng nhau (cho phép hở ≤ tol) trên trục a. Trả về [{lo, hi, items}] tăng dần theo lo. */
export function mergeIntervals(items, a, tol = 0) {
  const sorted = items.slice().sort((p, q) => p.min[a] - q.min[a]), out = [];
  for (const it of sorted) {
    const k = out[out.length - 1];
    if (k && it.min[a] <= k.hi + tol) { k.hi = Math.max(k.hi, it.max[a]); k.items.push(it); }
    else out.push({lo: it.min[a], hi: it.max[a], items: [it]});
  }
  return out;
}

/** Tách list theo trục a thành các nhóm (tăng dần). n>0: ép đúng n nhóm bằng cách cắt ở n−1 khe hở lớn nhất. */
export function splitAxis(list, a, n, tol, warn) {
  if (!list.length) return [];
  if (!(n > 0)) return mergeIntervals(list, a, tol).map(g => g.items);
  const iv = mergeIntervals(list, a, 0);
  if (iv.length < n) { warn && warn('Chỉ tìm thấy ' + iv.length + ' nhóm theo trục ' + 'XYZ'[a] + ' (yêu cầu ' + n + ') — các nhân vật đang dính nhau, thử tăng/giảm cấu hình.'); return iv.map(g => g.items); }
  if (iv.length === n) return iv.map(g => g.items);
  const gaps = []; for (let i = 0; i + 1 < iv.length; i++) gaps.push({i, g: iv[i + 1].lo - iv[i].hi});
  const cut = new Set(gaps.sort((p, q) => q.g - p.g).slice(0, n - 1).map(x => x.i));
  const out = []; let cur = [];
  iv.forEach((g, i) => { cur = cur.concat(g.items); if (cut.has(i)) { out.push(cur); cur = []; } });
  if (cur.length) out.push(cur);
  return out;
}

const boundsOf = items => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const it of items) for (let k = 0; k < 3; k++) { if (it.min[k] < min[k]) min[k] = it.min[k]; if (it.max[k] > max[k]) max[k] = it.max[k]; }
  return {min, max};
};

/**
 * Nhóm các mảnh thành từng nhân vật theo lưới.
 * @param {{axes?:[number,number], rows?:number, cols?:number, tol?:number, order?:'rows'|'cols'}} o
 *   axes [u,v]: trục ngang, trục dọc của mặt phẳng xếp (0=X,1=Y,2=Z). rows/cols = 0 → tự nhận theo khe hở (cho phép hở ≤ tol).
 * @returns {{groups:{ids:any[], row:number, col:number, min:number[], max:number[]}[], warn:string[]}}
 *   Thứ tự: hàng trên cùng trước, trong hàng từ trái sang phải.
 */
export function clusterGrid(items, o = {}) {
  const [u, v] = o.axes || [0, 1], rows = o.rows | 0, cols = o.cols | 0, tol = o.tol || 0, warn = [];
  const w = m => warn.includes(m) || warn.push(m);
  const cells = [];
  if (o.order === 'cols') {
    splitAxis(items, u, cols, tol, w).forEach((colItems, c) => {
      splitAxis(colItems, v, rows, tol, w).reverse().forEach((cell, r) => cells.push({items: cell, row: r, col: c}));
    });
    cells.sort((p, q) => p.row - q.row || p.col - q.col);
  } else {
    splitAxis(items, v, rows, tol, w).reverse().forEach((rowItems, r) => {
      splitAxis(rowItems, u, cols, tol, w).forEach((cell, c) => cells.push({items: cell, row: r, col: c}));
    });
  }
  return {groups: cells.map(c => ({ids: c.items.map(i => i.id), row: c.row, col: c.col, ...boundsOf(c.items)})), warn};
}

/* ---------------- ZIP (không nén — GLB vốn đã nén sẵn texture) ---------------- */
let CRC = null;
export function crc32(b) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/** files: [{name, bytes:Uint8Array}] → Uint8Array (.zip, method 0 = lưu nguyên). */
export function makeZip(files, now = new Date()) {
  const enc = new TextEncoder(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const ent = files.map(f => ({nm: enc.encode(f.name), data: f.bytes, crc: crc32(f.bytes)}));
  let size = 22; for (const e of ent) size += 30 + e.nm.length + e.data.length + 46 + e.nm.length;
  const out = new Uint8Array(size), dv = new DataView(out.buffer); let p = 0;
  const u16 = x => { dv.setUint16(p, x, true); p += 2; }, u32 = x => { dv.setUint32(p, x, true); p += 4; };
  for (const e of ent) {
    e.off = p; u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(time); u16(date); u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.nm.length); u16(0);
    out.set(e.nm, p); p += e.nm.length; out.set(e.data, p); p += e.data.length;
  }
  const cd = p;
  for (const e of ent) {
    u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(time); u16(date); u32(e.crc); u32(e.data.length); u32(e.data.length);
    u16(e.nm.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(e.off); out.set(e.nm, p); p += e.nm.length;
  }
  const cdSize = p - cd;
  u32(0x06054b50); u16(0); u16(0); u16(ent.length); u16(ent.length); u32(cdSize); u32(cd); u16(0);
  return out;
}
