/* ============================================================
   js/store.js — Kho dữ liệu KHÔNG cần git.
   Ba chế độ (lưu ở localStorage '3dis.store.mode'):
     'folder'  → đọc/ghi thẳng vào một thư mục trên máy (File System Access API:
                 Chrome/Edge máy tính, Chrome Android). Chọn thư mục dự án là xong.
     'browser' → lưu trong IndexedDB của trình duyệt (chạy được mọi nơi, gồm iPhone);
                 mang đi bằng Xuất ZIP / Nhập ZIP.
     'github'  → như cũ (xử lý trong character-kit.js, store.js không đụng tới).
   Mọi đường dẫn tính từ gốc dữ liệu: 'library/manifest.json', 'characters/x.fbx', 'projects/ab12.json'…
   ============================================================ */
export const MODE_KEY = '3dis.store.mode';
export const hasFolderApi = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

export function mode() {
  let m = null;
  try { m = localStorage.getItem(MODE_KEY); } catch (e) { /* private mode */ }
  if (m === 'folder' && !hasFolderApi) m = 'browser';
  if (m === 'folder' || m === 'browser' || m === 'github') return m;
  // chưa chọn: ai đã có token GitHub thì giữ nguyên hành vi cũ, người mới dùng kho trong trình duyệt
  try { if (localStorage.getItem('3dis.github.token')) return 'github'; } catch (e) { /* bỏ qua */ }
  return 'browser';
}
export function setMode(m) { localStorage.setItem(MODE_KEY, m); }
export const isLocal = () => mode() !== 'github';

const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const clean = p => String(p || '').replace(/\\/g, '/').replace(/^\.?\/+/, '').replace(/\/+$/, '');
const parts = p => clean(p).split('/').filter(Boolean);

/* ---------------- IndexedDB ---------------- */
let _db;
function db() {
  return _db || (_db = new Promise((res, rej) => {
    const r = indexedDB.open('3dis-store', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('files'); d.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function idb(storeName, kind, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(storeName, kind), s = t.objectStore(storeName); let out;
    const q = fn(s);
    if (q && 'onsuccess' in q) q.onsuccess = () => { out = q.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}

/* ---------------- Thư mục (File System Access) ---------------- */
let _bar = null;
/** Khi trình duyệt đã quên quyền thư mục (sau khi mở lại), hiện nút bấm để cấp lại ngay trên trang. */
function permBar(msg) {
  if (_bar || typeof document === 'undefined' || !document.body) return;
  _bar = document.createElement('div');
  _bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;max-width:92vw;background:#2a2740;color:#fff;border:1px solid #6d5df6;border-radius:12px;padding:10px 14px;font:14px system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 6px 24px #0008';
  const t = document.createElement('span'), b = document.createElement('button');
  t.textContent = msg; b.textContent = '🔓 Cấp quyền / Chọn thư mục';
  b.style.cssText = 'background:#6d5df6;color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;font:inherit';
  b.onclick = async () => { try { await grantFolder(); location.reload(); } catch (e) { if (e.name !== 'AbortError') alert(e.message); } };
  _bar.append(t, b); document.body.appendChild(_bar);
}
const NEED = 'Chưa cấp quyền thư mục. Mở ⚙ Kho dữ liệu rồi bấm “Cấp quyền / Chọn thư mục”.';
export const folderName = async () => { const h = await idb('meta', 'readonly', s => s.get('root')); return h ? h.name : ''; };

export async function pickFolder() {
  if (!hasFolderApi) throw Error('Trình duyệt này không hỗ trợ chọn thư mục — dùng chế độ “Trong trình duyệt” + Xuất/Nhập ZIP.');
  const h = await window.showDirectoryPicker({id: '3dis-data', mode: 'readwrite'});
  await idb('meta', 'readwrite', s => s.put(h, 'root'));
  _root = h;
  return h.name;
}
let _root = null;
/** Gọi trong lúc người dùng bấm nút để xin lại quyền sau khi tải lại trang. */
export async function grantFolder() {
  const h = _root || await idb('meta', 'readonly', s => s.get('root'));
  if (!h) return pickFolder();
  if ((await h.queryPermission({mode: 'readwrite'})) !== 'granted' && (await h.requestPermission({mode: 'readwrite'})) !== 'granted') throw Error(NEED);
  _root = h; return h.name;
}
export async function folderStatus() {
  const h = _root || await idb('meta', 'readonly', s => s.get('root')).catch(() => null);
  if (!h) return {state: 'none', name: ''};
  try { return {state: (await h.queryPermission({mode: 'readwrite'})) === 'granted' ? 'ok' : 'prompt', name: h.name}; }
  catch (e) { return {state: 'none', name: ''}; }
}
async function root() {
  let h = _root || await idb('meta', 'readonly', s => s.get('root'));
  if (!h) { permBar('Chưa chọn thư mục dữ liệu.'); throw Error('Chưa chọn thư mục dữ liệu. Mở ⚙ Kho dữ liệu → “Chọn thư mục”.'); }
  if ((await h.queryPermission({mode: 'readwrite'})) !== 'granted') {
    try { if ((await h.requestPermission({mode: 'readwrite'})) !== 'granted') throw 0; } catch (e) { permBar('Cần cấp lại quyền cho thư mục “' + h.name + '”.'); throw Error(NEED); }
  }
  return (_root = h);
}
async function dirOf(ps, create) {
  let d = await root();
  for (const p of ps) {
    try { d = await d.getDirectoryHandle(p, {create: !!create}); }
    catch (e) { if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null; throw e; }
  }
  return d;
}
const notFound = e => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

/* ---------------- Giao diện chung ---------------- */
const blobCache = new Map();
function dropUrl(path) { const u = blobCache.get(path); if (u) { URL.revokeObjectURL(u); blobCache.delete(path); } }

async function getBlob(path) {
  const ps = parts(path); if (!ps.length) return null;
  if (mode() === 'folder') {
    const d = await dirOf(ps.slice(0, -1), false); if (!d) return null;
    try { return await (await d.getFileHandle(ps[ps.length - 1])).getFile(); } catch (e) { if (notFound(e)) return null; throw e; }
  }
  const rec = await idb('files', 'readonly', s => s.get(ps.join('/')));
  return rec ? rec.blob : null;
}
export async function readBytes(path) { const b = await getBlob(path); return b ? b.arrayBuffer() : null; }
export async function readText(path) { const b = await getBlob(path); return b ? b.text() : null; }
export async function readJSON(path, fallback = null) {
  try { const t = await readText(path); return t == null ? fallback : JSON.parse(t); } catch (e) { if (/Chưa (chọn|cấp)/.test(e.message || '')) throw e; return fallback; }
}
export async function exists(path) { return !!(await getBlob(path)); }

export async function writeBytes(path, data) {
  const ps = parts(path); if (!ps.length) throw Error('Đường dẫn rỗng');
  const blob = data instanceof Blob ? data : new Blob([data]);
  dropUrl(ps.join('/'));
  if (mode() === 'folder') {
    const d = await dirOf(ps.slice(0, -1), true);
    const w = await (await d.getFileHandle(ps[ps.length - 1], {create: true})).createWritable();
    try { await w.write(blob); } finally { await w.close(); }
    return;
  }
  await idb('files', 'readwrite', s => s.put({blob, size: blob.size, mtime: Date.now()}, ps.join('/')));
}
export const writeText = (path, text) => writeBytes(path, new Blob([text], {type: 'application/json'}));
export function writeDataUrl(path, dataUrl) {
  const bin = atob(dataUrl.split(',')[1] || ''), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return writeBytes(path, u);
}
export async function remove(path) {
  const ps = parts(path); if (!ps.length) return false;
  dropUrl(ps.join('/'));
  if (mode() === 'folder') {
    const d = await dirOf(ps.slice(0, -1), false); if (!d) return false;
    try { await d.removeEntry(ps[ps.length - 1]); return true; } catch (e) { if (notFound(e)) return false; throw e; }
  }
  const had = await idb('files', 'readonly', s => s.getKey(ps.join('/')));
  if (had === undefined) return false;
  await idb('files', 'readwrite', s => s.delete(ps.join('/')));
  return true;
}
/** Liệt kê một cấp: [{name, path, type:'file'|'dir', size}] (giống kiểu trả về của GitHub). */
export async function list(dir) {
  const ps = parts(dir), base = ps.join('/'), out = [];
  if (mode() === 'folder') {
    const d = await dirOf(ps, false); if (!d) return [];
    for await (const e of d.values()) {
      const path = base ? base + '/' + e.name : e.name;
      if (e.kind === 'directory') out.push({name: e.name, path, type: 'dir', size: 0});
      else { const f = await e.getFile(); out.push({name: e.name, path, type: 'file', size: f.size, mtime: f.lastModified}); }
    }
    return out;
  }
  const pre = base ? base + '/' : '', seen = new Set();
  await idb('files', 'readonly', s => {
    const q = s.openCursor(pre ? IDBKeyRange.bound(pre, pre + '\uffff') : undefined);
    q.onsuccess = () => {
      const c = q.result; if (!c) return;
      const rest = String(c.key).slice(pre.length), i = rest.indexOf('/');
      if (i < 0) out.push({name: rest, path: c.key, type: 'file', size: c.value.size || 0, mtime: c.value.mtime || 0});
      else if (!seen.has(rest.slice(0, i))) { seen.add(rest.slice(0, i)); out.push({name: rest.slice(0, i), path: pre + rest.slice(0, i), type: 'dir', size: 0}); }
      c.continue();
    };
    return null;
  });
  return out;
}
export async function listTree(dir) {
  const out = [];
  for (const x of await list(dir)) { if (x.type === 'dir') out.push(...await listTree(x.path)); else out.push(x.path); }
  return out;
}
/** URL dùng cho <img>/<video>/loader: blob từ kho; không có thì null. */
export async function urlFor(path) {
  const p = clean(path), hit = blobCache.get(p); if (hit) return hit;
  const b = await getBlob(p); if (!b) return null;
  const u = URL.createObjectURL(b); blobCache.set(p, u); return u;
}

/* ---------------- ZIP (không nén, không cần thư viện) ---------------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const CODE_SKIP = /^(js|tests|vendor|node_modules|\.git|\.github)(\/|$)|^[^/]+\.(html|md|js|mjs|bat|command|sh|json5?)$|\/\.trashed-/i;

/** Xuất toàn bộ dữ liệu (bỏ mã nguồn khi đang chọn thư mục dự án) thành file ZIP. */
export async function exportZip(onProgress) {
  const paths = (await listTree('')).filter(p => !CODE_SKIP.test(p) || /^(library|characters|projects|faces)\//.test(p)), enc = new TextEncoder();
  const chunks = [], central = []; let off = 0, n = 0;
  const d = new Date(), dt = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()) & 0xFFFF, tm = (d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1) & 0xFFFF;
  for (const p of paths) {
    if (onProgress) onProgress(++n, paths.length, p);
    const data = new Uint8Array(await readBytes(p)), name = enc.encode(p), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(12, tm, true); c.setUint16(14, dt, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, paths.length, true); e.setUint16(10, paths.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return {blob: new Blob([...chunks, ...central, new Uint8Array(e.buffer)], {type: 'application/zip'}), count: paths.length};
}

async function inflateRaw(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** Đọc ZIP (kể cả ZIP “Download repository” của GitHub) → [{path, read()}] */
export async function readZip(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw Error('Không phải file ZIP hợp lệ.');
  const total = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [], dec = new TextDecoder();
  for (let k = 0; k < total; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw Error('ZIP bị hỏng.');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    out.push({path: name, read: async () => {
      const ln = dv.getUint16(lo + 26, true), lx = dv.getUint16(lo + 28, true), s = lo + 30 + ln + lx, raw = buf.subarray(s, s + csize);
      if (method === 0) return raw;
      if (method === 8) return inflateRaw(raw);
      throw Error('ZIP dùng kiểu nén chưa hỗ trợ (' + method + ').');
    }});
  }
  // ZIP tải từ GitHub có thư mục gốc "<repo>-main/": bỏ đi nếu cả file đều nằm trong đó
  const first = new Set(out.map(x => x.path.split('/')[0]));
  if (first.size === 1 && out.every(x => x.path.includes('/')) && !/^(library|characters|projects|faces)$/.test([...first][0])) for (const x of out) x.path = x.path.slice(x.path.indexOf('/') + 1);
  return out.filter(x => x.path && !/^(__MACOSX\/|\.git\/)/.test(x.path));
}
/** Nhập ZIP vào kho hiện tại (ghi đè file trùng tên). */
export async function importZip(file, onProgress) {
  const entries = (await readZip(file)).filter(x => !CODE_SKIP.test(x.path) || /^(library|characters|projects|faces)\//.test(x.path)); let n = 0;
  for (const x of entries) { if (onProgress) onProgress(++n, entries.length, x.path); await writeBytes(x.path, await x.read()); }
  return entries.length;
}

export { encPath, clean as cleanPath };
