/* Skin nhân vật = một ảnh texture nền + danh sách biểu cảm (mỗi biểu cảm là một file ảnh cùng khung UV).
   Dữ liệu: library/skins.json  →  {version:1, skins:[{id, name, base, expressions:[{id, name, file}], updatedAt}]}
   Ảnh:     library/skins/<id skin>/<tên file>
   Dùng chung cho trang Kho skin (skins.html), Custom (chọn skin + material) và Studio (clip biểu cảm trên timeline). */
import * as THREE from 'three';
import * as K from './character-kit.js';

export const SKINS_PATH = 'library/skins.json';
export const PRESET_EXPRS = ['Bình thường', 'Vui', 'Buồn', 'Giận', 'Ngạc nhiên', 'Cười lớn', 'Khóc', 'Nhắm mắt'];
export const MAX_TEX = 2048;   // cạnh tối đa của texture ghép (ảnh lớn hơn được thu nhỏ để nhẹ GPU)

export const newId = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export async function loadSkins() {
  const d = await K.readJSON(SKINS_PATH, {version: 1, skins: []});
  return Array.isArray(d && d.skins) ? d.skins : [];
}
export const saveSkins = (skins, message) =>
  K.ghPutText(SKINS_PATH, JSON.stringify({version: 1, updatedAt: new Date().toISOString(), skins}, null, 1), message || 'Update skins');

/* ---------------- Ảnh ---------------- */
const IMG = new Map();
/** Nạp một ảnh trong repo thành ImageBitmap (có cache theo đường dẫn; đường dẫn mới mỗi lần thay ảnh nên không bị cache cũ). */
export function loadImage(path) {
  if (!IMG.has(path)) {
    IMG.set(path, K.fetchRepoBytes(path).then(buf => createImageBitmap(new Blob([buf]))).catch(e => { IMG.delete(path); throw e; }));
  }
  return IMG.get(path);
}

/* ---------------- Material của model ---------------- */
/** Danh sách material (không trùng) của model: [{key, name, hasMap, mats:[...]}]. Gọi khi model còn nguyên, trước khi gắn đồ. */
export function listMaterials(model) {
  const byKey = new Map(); let n = 0;
  model.traverse(o => {
    if (!o.isMesh || o.userData.pieceUid) return;   // bỏ mesh của đồ đã mặc, chỉ lấy model gốc
    for (const m of [].concat(o.material)) {
      if (!m) continue;
      const key = m.name || ('#' + (m.userData.__sk ?? (m.userData.__sk = n++)));
      let e = byKey.get(key);
      if (!e) { e = {key, name: m.name || '(không tên ' + key + ')', hasMap: false, mats: []}; byKey.set(key, e); }
      if (!e.mats.includes(m)) e.mats.push(m);
      if (m.map) e.hasMap = true;
    }
  });
  return [...byKey.values()];
}
/** Material gợi ý khi chưa chọn: tên giống da/mặt/body, nếu không có thì material đầu tiên có texture. */
export function guessMaterial(list) {
  const skin = list.find(e => e.hasMap && /skin|face|head|body|da|mat|mặt/i.test(e.name));
  return (skin || list.find(e => e.hasMap) || list[0] || {key: ''}).key;
}

/* ---------------- Bộ ghép texture ---------------- */
/** cfg = {id: id skin, mat: key material}. Trả null nếu không có skin / material. */
export function createSkinRuntime(model, cfg, skins) {
  const skin = cfg && skins.find(s => s.id === cfg.id);
  if (!skin) return null;
  const all = listMaterials(model);
  const target = all.find(e => e.key === cfg.mat) || all.find(e => e.key === guessMaterial(all));
  if (!target) return null;
  const orig = target.mats.map(m => ({m, map: m.map}));
  const first = orig.find(o => o.map);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.width = cv.height = 8;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = first ? first.map.flipY : false;   // glTF: false
  if (first) { tex.wrapS = first.map.wrapS; tex.wrapT = first.map.wrapT; }
  tex.anisotropy = 4;
  let sig = null, gen = 0, disposed = false, applied = false;
  const bad = new Set(), bmps = new Map(), byId = new Map(skin.expressions.map(e => [e.id, e]));
  const fileOf = id => byId.get(id).file;
  const use = () => { if (applied) return; applied = true; for (const o of orig) { o.m.map = tex; o.m.needsUpdate = true; } };
  const rt = {
    skin, list: skin.expressions, material: target.key,
    /** Nạp ảnh nền + các biểu cảm sẽ dùng (ids; bỏ trống = chỉ nền). */
    async preload(ids) {
      const files = [skin.base, ...(ids || []).filter(id => byId.has(id)).map(fileOf)];
      await Promise.all(files.map(async f => { if (!bmps.has(f) && !bad.has(f)) { try { bmps.set(f, await loadImage(f)); } catch (e) { bad.add(f); } } }));   // ảnh lỗi / không tải được: bỏ qua, không thử lại mỗi khung hình
      const b = bmps.get(skin.base); if (!b) return;
      const sc = Math.min(1, MAX_TEX / Math.max(b.width, b.height));
      const w = Math.max(1, Math.round(b.width * sc)), h = Math.max(1, Math.round(b.height * sc));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; sig = null; }
    },
    /** active = [{id, amt}] theo thứ tự vẽ (cái sau nằm trên). onReady() được gọi khi ảnh cần thêm vừa nạp xong. */
    apply(active, onReady) {
      if (bad.has(skin.base)) return;   // skin không có ảnh nền dùng được → giữ texture gốc
      const act = (active || []).filter(a => byId.has(a.id) && !bad.has(fileOf(a.id)));   // biểu cảm không tồn tại / ảnh lỗi → bỏ qua
      const s = act.map(a => a.id + ':' + (a.amt ?? 1)).join('|');
      if (s === sig) return;
      if (![skin.base, ...act.map(a => fileOf(a.id))].every(f => bmps.has(f))) {
        const my = ++gen;
        rt.preload(act.map(a => a.id)).then(() => { if (!disposed && my === gen) { sig = null; if (onReady) onReady(); } }).catch(() => {});
        return;
      }
      sig = s; use();
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(bmps.get(skin.base), 0, 0, cv.width, cv.height);
      for (const a of act) { ctx.globalAlpha = Math.max(0, Math.min(1, +(a.amt ?? 1))); ctx.drawImage(bmps.get(fileOf(a.id)), 0, 0, cv.width, cv.height); }
      ctx.globalAlpha = 1; tex.needsUpdate = true;
    },
    dispose() { disposed = true; if (applied) for (const o of orig) { o.m.map = o.map; o.m.needsUpdate = true; } tex.dispose(); }
  };
  return rt;
}
