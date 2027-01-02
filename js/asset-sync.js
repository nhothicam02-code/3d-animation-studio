/* js/asset-sync.js — đưa tài nguyên “tại máy” (ghi âm, giọng đọc, ảnh, video, âm thanh, mô hình) đi theo dự án.
   Lưu:  mỗi file dự án đang dùng → projects/media/<id>.<đuôi>, danh sách ghi ở project.assets.
   Mở:   file nào máy này chưa có thì tải về với đúng id cũ, nên timeline / cảnh không phải sửa gì.
   `K` = character-kit (đọc/ghi GitHub hoặc kho cục bộ). */
export const ASSET_DIR = 'projects/media';
export const MAX_ASSET = 45 * 1048576;
const META = ['id', 'name', 'type', 'ext', 'dur', 'mod', 'keep', 'sfx', 'src', 'fx'];

const extOf = r => ((/\.([a-z0-9]{1,8})$/i.exec(r.name || '') || [])[1] || String(r.blob?.type || '').split('/')[1] || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Bản ghi trong `pool` mà dự án đang dùng (kèm bản thu gốc của giọng đã biến đổi). */
export function usedRecords(project, pool) {
  const refs = JSON.stringify({...project, assets: undefined}), byId = new Map(pool.map(r => [r.id, r]));
  const used = new Map(pool.filter(r => refs.includes('"' + r.id + '"')).map(r => [r.id, r]));
  for (const r of used.values()) if (r.src && byId.has(r.src)) used.set(r.src, byId.get(r.src));
  return [...used.values()];
}

/** Đẩy tài nguyên lên kho rồi cập nhật project.assets. Trả về {uploaded, tooBig:[tên], lost:số file không còn ở đâu}. */
export async function pushAssets(project, pool, K, onProgress = () => {}) {
  const old = new Map((project.assets || []).map(a => [a.id, a])), recs = usedRecords(project, pool);
  const have = new Map(recs.length ? (await K.listDir(ASSET_DIR)).map(f => [f.name, f.size]) : []);
  const list = [], tooBig = []; let uploaded = 0, n = 0;
  for (const r of recs) {
    n++;
    if (!r.blob) continue;
    if (r.blob.size > MAX_ASSET) { tooBig.push(r.name); continue; }
    const meta = Object.fromEntries(META.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
    const file = r.id + '.' + extOf(r), path = ASSET_DIR + '/' + file;
    if (have.get(file) !== r.blob.size) {   // id không đổi nội dung → đã có đúng cỡ thì khỏi đẩy lại
      onProgress('Đang đẩy file ' + n + '/' + recs.length + ': ' + r.name);
      await K.ghPutBytes(path, new Uint8Array(await r.blob.arrayBuffer()), 'Lưu tài nguyên: ' + r.name);
      uploaded++;
    }
    list.push({...meta, path, size: r.blob.size, mime: r.blob.type});
  }
  // file đã đẩy từ trước, máy này chưa tải về nhưng dự án vẫn dùng → giữ trong danh sách
  const local = new Set(pool.map(r => r.id)), refs = JSON.stringify({...project, assets: undefined});
  const stale = [...old.values()].filter(a => !local.has(a.id));
  list.push(...stale.filter(a => refs.includes('"' + a.id + '"')));
  const sources = new Set(list.map(a => a.src).filter(Boolean));
  list.push(...stale.filter(a => sources.has(a.id) && !list.includes(a)));
  const listed = new Set(list.map(a => a.id));
  const lost = new Set((project.scenes || []).flatMap(s => (s.tracks || []).flatMap(t => t.items || [])).map(x => x.media)
    .filter(id => id && !id.includes(':') && !local.has(id) && !listed.has(id))).size;
  project.assets = list;
  return {uploaded, tooBig, lost};
}

/** Tải các file trong project.assets mà máy này chưa có. `add(record)` lưu vào máy. */
export async function pullAssets(project, hasId, K, add, onProgress = () => {}) {
  const need = (project.assets || []).filter(a => !hasId(a.id)), failed = []; let n = 0;
  for (const a of need) {
    onProgress('Đang tải file ' + (++n) + '/' + need.length + ': ' + a.name);
    try {
      const bytes = await K.fetchRepoBytes(a.path), {path, size, mime, ...meta} = a;
      await add({...meta, blob: new File([bytes], a.name, {type: mime || ''})});
    } catch (e) { failed.push(a.name); }
  }
  return {loaded: need.length - failed.length, failed};
}

/** File trong projects/media/ mà không tài liệu nào trong `docs` (mọi dự án còn lại) nhắc tới. */
export async function findOrphans(docs, K) {
  const text = JSON.stringify(docs);
  return (await K.listDir(ASSET_DIR))
    .filter(f => f.type !== 'dir' && /^\w+\.\w+$/.test(f.name) && !text.includes('"' + f.name.split('.')[0] + '"'))
    .map(f => ({name: f.name, path: ASSET_DIR + '/' + f.name, size: f.size || 0}));
}
