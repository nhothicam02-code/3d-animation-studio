/* ============================================================
   Lõi thuần (không phụ thuộc three / trình duyệt) của hệ MESH MẶT RỜI.
   Nhân vật có 4 mesh rời ôm sát mặt: mesh_brows, mesh_eyes, mesh_nose, mesh_mouth.
   Mỗi mesh là 1 cửa sổ UV 0..1 → 1 ảnh PNG trong suốt cho cả bộ phận (cả hai mắt / hai mày trong cùng 1 ảnh).

   Thư viện:  facepacks/<bộ phận>/<id kiểu>/<cảm xúc>/01.png, 02.png, …
     <bộ phận> ∈ brows, eyes, nose, mouth
     <id kiểu>  = kiểu dáng (vd. mat-to-xanh, mieng-meo)  → nhân vật chỉ lưu id này
     <cảm xúc>  = binh-thuong, chop, khoc, cuoi, …          → biểu cảm trong Studio chỉ lưu tên này
   Nhân vật (characters/custom/<id>.json):  facePacks: {brows:'<id>', eyes:'<id>', nose:'<id>', mouth:'<id>'}
   Biểu cảm v3:  {v:3, id, name, parts:{eyes:{emo:'cuoi', fps?, loop?, show?}, brows:{…}, nose:{…}, mouth:{…}}}
   ============================================================ */

export const PACKS_DIR = 'facepacks';
export const PACK_PARTS = [
  {id: 'brows', mesh: 'mesh_brows', label: 'Lông mày'},
  {id: 'eyes', mesh: 'mesh_eyes', label: 'Mắt'},
  {id: 'nose', mesh: 'mesh_nose', label: 'Mũi'},
  {id: 'mouth', mesh: 'mesh_mouth', label: 'Miệng'}
];
export const DEFAULT_EMOTION = 'binh-thuong';   // dự phòng khi kiểu chưa có cảm xúc được yêu cầu
export const LIP_EMOTION = 'nhep';              // thư mục khung nhép miệng (khép → mở to)
export const DEFAULT_FPS = 8;
/** Gợi ý cảm xúc cho giao diện (không bắt buộc, thư mục nào có cũng dùng được). */
export const EMOTION_HINTS = {
  eyes: ['binh-thuong', 'chop', 'khoc', 'cuoi', 'buon', 'gian', 'ngac-nhien', 'nham'],
  brows: ['binh-thuong', 'gian', 'buon', 'ngac-nhien'],
  nose: ['binh-thuong', 'nhan'],
  mouth: ['binh-thuong', 'cuoi', 'cuoi-lon', 'buon', 'mo-to', 'nhep']
};

const natural = (a, b) => a.localeCompare(b, 'en', {numeric: true, sensitivity: 'base'});
export const emptyPackLib = () => Object.fromEntries(PACK_PARTS.map(p => [p.id, {}]));

/** Danh sách đường dẫn file → {bộ phận: {kiểu: {cảm xúc: [đường dẫn ảnh đã sắp xếp]}}} */
export function libFromPackPaths(paths) {
  const lib = emptyPackLib(), ids = new Set(PACK_PARTS.map(p => p.id));
  for (const path of paths) {
    const m = path.match(/^facepacks\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+\.png)$/i);
    if (!m) continue;
    const part = m[1].toLowerCase();
    if (!ids.has(part)) continue;
    const packs = lib[part], emos = packs[m[2]] || (packs[m[2]] = {});
    (emos[m[3]] || (emos[m[3]] = [])).push(path);
  }
  for (const part of Object.keys(lib)) {
    const out = {};
    for (const pk of Object.keys(lib[part]).sort(natural)) {
      out[pk] = {};
      for (const em of Object.keys(lib[part][pk]).sort(natural))
        out[pk][em] = lib[part][pk][em].sort((a, b) => natural(a.split('/').pop(), b.split('/').pop()));
    }
    lib[part] = out;
  }
  return lib;
}

/** Các khung hình của (bộ phận, id kiểu, cảm xúc). Thiếu cảm xúc → binh-thuong → fellBack = true. */
export function resolveFrames(lib, part, packId, emotion) {
  const emos = lib && lib[part] && lib[part][packId];
  if (!emos) return {frames: [], fellBack: false, missing: true};
  if (emotion && emos[emotion] && emos[emotion].length) return {frames: emos[emotion], fellBack: false};
  const d = emos[DEFAULT_EMOTION];
  return {frames: d || [], fellBack: !!(d && d.length), missing: !(d && d.length)};
}

/** Tên node trong GLB → id bộ phận ('mesh_eyes', 'mesh_eyes001', 'Mesh-Brow'…) hoặc null. */
export function partOfMeshName(name) {
  const m = /^mesh[_\- ]?(eyes?|brows?|nose|mouth)(?![a-z])/i.exec(String(name || ''));
  if (!m) return null;
  const k = m[1].toLowerCase();
  return k.startsWith('eye') ? 'eyes' : k.startsWith('brow') ? 'brows' : k;
}

/** Chỉ số khung theo thời gian. */
export function frameIdx(n, t, fps, loop) {
  if (n <= 1) return 0;
  const k = Math.floor(Math.max(0, t) * Math.max(0.5, +fps || DEFAULT_FPS));
  return loop === false ? Math.min(n - 1, k) : k % n;
}

/** Nhép miệng: n khung xếp khép → mở to; mức mở 0..1 chia đều (dưới 0,1 coi là khép). */
const LIP_CLOSED = 0.1;
export function lipFrame(n, open) {
  if (n <= 1) return 0;
  const o = Math.max(0, Math.min(1, +open || 0));
  return o < LIP_CLOSED ? 0 : Math.min(n - 1, 1 + Math.floor((o - LIP_CLOSED) / ((1 - LIP_CLOSED) / (n - 1))));
}

/** Tạo biểu cảm v3. emos = {eyes:'cuoi', mouth:'cuoi', …}; bộ phận không nêu thì không đổi (ẩn mesh đó). */
export function makeExpr(id, name, emos = {}, opt = {}) {
  const parts = {};
  for (const p of PACK_PARTS) if (emos[p.id]) parts[p.id] = {emo: emos[p.id], ...(opt[p.id] || {})};
  return {v: 3, id, name, parts};
}
export const isV3 = e => !!e && e.v === 3;

/* ---------------- Cảm xúc theo kiểu đã chọn (không cần lưu biểu cảm riêng) ---------------- */
export const EMO_LABEL = {
  'binh-thuong': 'Bình thường', chop: 'Chớp mắt', khoc: 'Khóc', cuoi: 'Cười', 'cuoi-lon': 'Cười lớn', buon: 'Buồn', gian: 'Giận',
  'ngac-nhien': 'Ngạc nhiên', nham: 'Nhắm mắt', vui: 'Vui', 'mo-to': 'Mở to', nhan: 'Nhăn', nhep: 'Nhép miệng (khi nói)'
};
export const emoLabel = n => EMO_LABEL[n] || String(n).replace(/-/g, ' ');

/** Danh sách cảm xúc có trong các kiểu đã chọn (packs = {eyes:'id', …}); 'binh-thuong' đứng đầu, bỏ 'nhep' (chỉ dùng khi nói). */
export function emotionsOf(lib, packs) {
  const set = new Set();
  for (const p of PACK_PARTS) {
    const emos = packs && packs[p.id] && lib && lib[p.id] && lib[p.id][packs[p.id]];
    if (emos) for (const k of Object.keys(emos)) if (k !== LIP_EMOTION && emos[k].length) set.add(k);
  }
  return [...set].sort((a, b) => (a === DEFAULT_EMOTION ? -1 : b === DEFAULT_EMOTION ? 1 : natural(a, b)));
}

/** Biểu cảm ảo 'emo:<cảm xúc>': mọi bộ phận cùng lấy cảm xúc đó từ kiểu nhân vật đã chọn (thiếu thì về binh-thuong). */
export function virtualExpr(name) {
  return makeExpr('emo:' + name, '😀 ' + emoLabel(name), Object.fromEntries(PACK_PARTS.map(p => [p.id, name])),
    name === DEFAULT_EMOTION ? {eyes: {blink: true}} : {});
}
export const idleExpr = () => virtualExpr(DEFAULT_EMOTION);   // mặt mặc định khi không có biểu cảm nào đang chạy

/** Chớp mắt tự động: trả chỉ số khung của bộ 'chop' (n khung) hoặc -1 nếu đang mở mắt. */
export function blinkFrame(n, t, seed = 0) {
  if (n < 1) return -1;
  const per = 3.4 + (seed % 5) * 0.3, dur = 0.2, ph = (Math.max(0, t) + seed * 1.7) % per;
  return ph >= dur ? -1 : Math.min(n - 1, Math.floor(ph / dur * n));
}
