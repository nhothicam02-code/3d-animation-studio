/* Skin nhân vật = một ảnh texture nền + danh sách biểu cảm (mỗi biểu cảm là một file ảnh cùng khung UV).
   Dữ liệu: library/skins.json  →  {version:1, skins:[{id, name, base, expressions:[{id, name, file}], updatedAt}]}
   Ảnh:     library/skins/<id skin>/<tên file>
   Dùng chung cho trang Kho skin (skins.html), Custom (chọn skin + material) và Studio (clip biểu cảm trên timeline). */
import * as THREE from 'three';
import * as K from './character-kit.js';
import {composeFace, spreadFace} from './head-recipe.js?v=6';
import {IOR0, defaultFinish, cleanFinish, defaultItemFinish, cleanItemFinish, applyItemFinish, applyFinishMat} from './finish-kit.js?v=fin6';

export const SKINS_PATH = 'library/skins.json';
export const PRESET_EXPRS = ['Bình thường', 'Vui', 'Buồn', 'Giận', 'Ngạc nhiên', 'Cười lớn', 'Khóc', 'Nhắm mắt'];
export const NO_BASE = '-';   // skin.mat = '-': biểu cảm chỉ chạy trên đồ danh mục “Đầu”, không phủ lên thân gốc
export const MAX_TEX = 2048;   // cạnh tối đa của texture ghép (ảnh lớn hơn được thu nhỏ để nhẹ GPU)

/* ---------------- Nhép miệng ----------------
   Vùng miệng m = {x, y, w, h, a, min, f} (x, y, w, h: 0–1 theo ảnh texture; a = vị trí đường môi khép trong vùng, 0 = mép trên, 1 = mép dưới;
   min = tỉ lệ cao còn lại khi khép hẳn; f = độ mềm viền). Miệng trong ảnh biểu cảm là miệng MỞ; k = 1 giữ nguyên, k = 0 co dọc về đường môi (khép).
   Cùng định dạng này cho vùng MẮT (skin.eye / biểu cảm.eye): mắt trong ảnh biểu cảm là mắt MỞ, nháy = co dọc về đường mi. */
/* Mắt có thể khoanh riêng từng bên: skin.eyeL / skin.eyeR (và eyeL / eyeR của từng biểu cảm) → mỗi mắt co độc lập nên không kéo theo mũi / miệng nằm giữa hai mắt.
   Dữ liệu cũ chỉ có `eye` (một vùng chung cả hai mắt) vẫn chạy như trước khi không có eyeL / eyeR. */
export const eyeRegions = (skin, ex) => {
  if (ex && ex.eye && !ex.eyeL && !ex.eyeR) return [ex.eye];   // biểu cảm khoanh riêng kiểu cũ → thắng mặc định eyeL / eyeR của skin
  const out = [ex && ex.eyeL || skin.eyeL, ex && ex.eyeR || skin.eyeR].filter(Boolean);
  return out.length ? out : [ex && ex.eye || skin.eye].filter(Boolean);
};
export const MOUTH_LV = 24;   // số mức độ mở (mỗi mức đổi là một lần vẽ lại texture)
export const BLINK_LV = 8;    // số mức mở của mắt khi nháy (nháy rất nhanh nên ít mức là đủ mượt)
const clamp01 = v => Math.min(1, Math.max(0, v));
export const mouthRect = (m, W, H) => {
  const x = Math.max(0, Math.round(m.x * W)), y = Math.max(0, Math.round(m.y * H));
  return {x, y, w: Math.max(0, Math.min(W - x, Math.round(m.w * W))), h: Math.max(0, Math.min(H - y, Math.round(m.h * H)))};
};
/** Khôi phục vùng miệng của ctx từ ảnh ghép gốc `src` (chưa co). */
export function restoreMouth(ctx, src, m) {
  const r = mouthRect(m, src.width, src.height); if (r.w < 2 || r.h < 2) return;
  ctx.clearRect(r.x, r.y, r.w, r.h); ctx.drawImage(src, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
}
/** Vẽ miệng co lại lên ctx. src = ảnh ghép (nền + biểu cảm, miệng mở), base = ảnh nền (da, để lấp chỗ miệng bỏ trống), tmp = canvas đệm. */
export function squashMouth(ctx, src, base, m, k, tmp, edge) {   // edge = true (mắt và miệng): vùng trống lấp bằng da kéo giãn từ mép trên / dưới vùng, KHÔNG lấy từ ảnh nền (nền đã có sẵn mắt mở → bị mắt chồng mắt)
  const W = src.width, H = src.height, r = mouthRect(m, W, H); if (r.w < 2 || r.h < 2) return;
  const a = clamp01(m.a ?? 0.4), mn = Math.min(1, Math.max(0.01, m.min ?? 0.06)), f = Math.min(0.45, Math.max(0, m.f ?? 0.18));
  const sc = mn + (1 - mn) * clamp01(k);
  tmp.width = r.w; tmp.height = r.h;
  const t = tmp.getContext('2d');
  t.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  if (f > 0) {   // viền mềm: hoà vào da nền, không để lộ đường cắt
    t.globalCompositeOperation = 'destination-in';
    for (const [x1, y1] of [[r.w, 0], [0, r.h]]) {
      const g = t.createLinearGradient(0, 0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f, '#000'); g.addColorStop(1 - f, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
      t.fillStyle = g; t.fillRect(0, 0, r.w, r.h);
    }
    t.globalCompositeOperation = 'source-over';
  }
  ctx.clearRect(r.x, r.y, r.w, r.h);
  if (edge) {
    const yl = r.y + a * r.h;   // trên đường mi: kéo giãn hàng da trên cùng; dưới đường mi: hàng da dưới cùng
    ctx.drawImage(src, r.x, r.y, r.w, 1, r.x, r.y, r.w, Math.max(1, yl - r.y));
    ctx.drawImage(src, r.x, r.y + r.h - 1, r.w, 1, r.x, yl, r.w, Math.max(1, r.y + r.h - yl));
  } else ctx.drawImage(base, r.x * base.width / W, r.y * base.height / H, r.w * base.width / W, r.h * base.height / H, r.x, r.y, r.w, r.h);
  const y0 = r.y + a * r.h, nh = r.h * sc;
  ctx.drawImage(tmp, 0, 0, r.w, r.h, r.x, y0 - a * nh, r.w, nh);
}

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

/* ---------------- Màu da ----------------
   tone = {color: '#rrggbb', amt: 0–1, mat: '' (tự nhận da) | '*' (mọi material của thân) | key material}. amt = 0 → màu gốc của model.
   Pha màu da vào `color` của material (nhân với texture trên GPU) nên chạy cùng skin / biểu cảm, không phải vẽ lại texture. Gọi lại lúc nào cũng được. */
export const defaultTone = () => ({color: '#f2c9a5', amt: 0, mat: ''});
export const cleanTone = t => (t && /^#[0-9a-f]{6}$/i.test(t.color || '') && +t.amt > 0.004) ? {color: t.color.toLowerCase(), amt: Math.round(Math.min(1, +t.amt) * 100) / 100, mat: t.mat || ''} : null;
export function applyTone(model, tone) {
  const list = listMaterials(model), t = cleanTone(tone);
  const key = t ? (t.mat === '*' ? '*' : (list.some(e => e.key === t.mat) ? t.mat : guessMaterial(list))) : null;
  const col = t ? new THREE.Color(t.color) : null;
  for (const e of list) for (const m of e.mats) {
    if (!m.color) continue;
    if (!m.userData.__toneBase) m.userData.__toneBase = m.color.clone();
    m.color.copy(m.userData.__toneBase);
    if (t && (key === '*' || e.key === key)) m.color.lerp(col, t.amt);
  }
  return list.length;
}

export {IOR0, defaultFinish, cleanFinish, defaultItemFinish, cleanItemFinish, applyItemFinish};
/** Thân gốc: finish chung (mọi material hoặc 1 material). skinCfg = {id, mat, finish} → skin có thông số riêng thì ghi đè lên material của skin. */
export function applyFinish(model, finish, skinCfg) {
  const list = listMaterials(model), f = cleanFinish(finish);
  const key = f && f.mat && list.some(e => e.key === f.mat) ? f.mat : '*';
  for (const e of list) for (const m of e.mats) {
    const on = !!f && (key === '*' || e.key === key);
    applyFinishMat(m, on ? f.gloss : 0, on ? f.metal : 0, on ? f.alpha : 1, on ? f.ior : IOR0, on ? f.contrast : 0);
  }
  if (skinCfg) applySkinFinish(model, skinCfg, list);
  return list.length;
}
/** Thông số riêng của skin (skinCfg.finish) áp lên material mà skin gắn vào; không có thì giữ nguyên thông số thân. */
export function applySkinFinish(model, skinCfg, list) {
  const f = skinCfg && skinCfg.id ? cleanItemFinish(skinCfg.finish) : null;
  if (!f) return 0;
  list = list || listMaterials(model);
  const e = list.find(x => x.key === skinCfg.mat) || list.find(x => x.key === guessMaterial(list));
  if (!e) return 0;
  for (const m of e.mats) applyFinishMat(m, f.gloss, f.metal, f.alpha, f.ior);   // không đụng tương phản (giữ của thân)
  return e.mats.length;
}

/* ---------------- Mesh & UV (biểu cảm theo từng mesh) ----------------
   cfg.meshes = {<tên mesh>: {on, x, y, sx, sy, rot, fx, fy, wrap}}  (mọi số đo trong KHÔNG GIAN ẢNH: x → phải, y ↓ xuống, 0–1 = cả khung UV)
   x, y = dời ảnh · sx, sy = phóng (1 = vừa khung UV) · rot = xoay độ quanh tâm ảnh · fx, fy = lật · wrap = 'clamp' | 'repeat' (phần ngoài ảnh).
   Có ít nhất một mesh bật → biểu cảm CHỈ phủ lên các mesh đó (mỗi mesh một bản material + texture riêng); không có → như cũ, phủ cả material. */
const isItemNode = o => { for (let n = o; n; n = n.parent) if (n.name && n.name.startsWith('holder_')) return true; return false; };
/** Mesh của model gốc (bỏ đồ đã mặc): [{key, name, objs:[mesh], mats:[tên material], hasUv, tris}]. Mesh trùng tên gộp chung một mục. */
export function listMeshes(model) {
  const byKey = new Map(); let n = 0;
  model.traverse(o => {
    if (!o.isMesh || o.userData.pieceUid || isItemNode(o)) return;
    const idx = n++, key = o.name || ('mesh#' + idx);
    let e = byKey.get(key);
    if (!e) { e = {key, name: o.name || '(không tên · #' + idx + ')', objs: [], mats: [], hasUv: false, tris: 0}; byKey.set(key, e); }
    e.objs.push(o);
    const g = o.geometry;
    if (g && g.attributes && g.attributes.uv) e.hasUv = true;
    if (g && g.attributes && g.attributes.position) e.tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    for (const m of [].concat(o.material)) if (m) { const nm = m.name || '(không tên)'; if (!e.mats.includes(nm)) e.mats.push(nm); }
  });
  return [...byKey.values()];
}
/** Các cạnh tam giác trong không gian UV: Float32Array [u0,v0,u1,v1, …] (để vẽ khung UV; tối đa ~max cạnh). */
export function uvEdges(entry, max = 90000) {
  const o = entry && entry.objs[0], g = o && o.geometry, uv = g && g.attributes && g.attributes.uv;
  if (!uv) return new Float32Array(0);
  const idx = g.index, nTri = Math.floor(idx ? idx.count / 3 : uv.count / 3), step = Math.max(1, Math.ceil(nTri * 3 / max));
  const out = new Float32Array(Math.ceil(nTri / step) * 12); let k = 0;
  for (let t = 0; t < nTri; t += step) {
    const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    for (const [i, j] of [[a, b], [b, c], [c, a]]) { out[k++] = uv.getX(i); out[k++] = uv.getY(i); out[k++] = uv.getX(j); out[k++] = uv.getY(j); }
  }
  return out.subarray(0, k);
}
export const defaultUv = () => ({on: true, x: 0, y: 0, sx: 1, sy: 1, rot: 0, fx: false, fy: false, wrap: 'clamp'});
const num = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
export function cleanUv(c) {
  c = c || {};
  return {on: c.on !== false, x: num(c.x, 0, -10, 10), y: num(c.y, 0, -10, 10), sx: num(c.sx, 1, 0.01, 50), sy: num(c.sy, 1, 0.01, 50),
    rot: num(c.rot, 0, -3600, 3600), fx: !!c.fx, fy: !!c.fy, wrap: c.wrap === 'repeat' ? 'repeat' : 'clamp'};
}
/** Chuẩn hoá cấu hình mesh; trả null nếu trống. */
export function cleanMeshes(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  for (const k of Object.keys(m)) if (m[k] && typeof m[k] === 'object') out[k] = cleanUv(m[k]);
  return Object.keys(out).length ? out : null;
}
/** UV riêng theo biểu cảm: cfg.exprUv = {<id biểu cảm>: {<tên mesh>: {x, y, sx, sy, rot, fx, fy, wrap}}}. Biểu cảm nào chưa chỉnh riêng thì dùng thông số chung của mesh (cfg.meshes). */
export function cleanExprUv(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  for (const id of Object.keys(m)) {
    const mm = m[id]; if (!mm || typeof mm !== 'object') continue;
    const o = {}; for (const k of Object.keys(mm)) if (mm[k] && typeof mm[k] === 'object') o[k] = cleanUv(mm[k]);
    if (Object.keys(o).length) out[id] = o;
  }
  return Object.keys(out).length ? out : null;
}
/** Thông số UV thực dùng cho mesh `key` khi biểu cảm `exprId` đang hiện (on lấy từ mesh, phần còn lại ưu tiên bản riêng của biểu cảm). */
export function effectiveUv(meshes, exprUv, key, exprId) {
  const base = (meshes && meshes[key]) || {on: false}, ov = exprId && exprUv && exprUv[exprId] && exprUv[exprId][key];
  return cleanUv({...base, ...(ov || {}), on: base.on});
}
/** Phép đặt ảnh lên khung UV (không gian ảnh): ảnh đơn vị 0–1 → UV. Trả [a,b,c,d,e,f] đúng thứ tự ctx.setTransform(a,b,c,d,e,f). */
export function uvPlacement(c) {
  c = cleanUv(c);
  const th = c.rot * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), sx = c.sx * (c.fx ? -1 : 1), sy = c.sy * (c.fy ? -1 : 1);
  const l11 = cs * sx, l12 = -sn * sy, l21 = sn * sx, l22 = cs * sy;   // L = R(θ)·diag(sx, sy)
  return [l11, l21, l12, l22, 0.5 - (l11 * 0.5 + l12 * 0.5) + c.x, 0.5 - (l21 * 0.5 + l22 * 0.5) + c.y];
}
/** Ma trận uvTransform của texture (UV mesh → toạ độ lấy mẫu ảnh) cho cấu hình c. flipY = texture.flipY. */
export function uvMatrix(c, flipY, out) {
  const [a, b, cc, d, e, f] = uvPlacement(c);
  const P = new THREE.Matrix3().set(a, cc, e, b, d, f, 0, 0, 1).invert();   // UV → ảnh
  const F = flipY ? new THREE.Matrix3().set(1, 0, 0, 0, -1, 1, 0, 0, 1) : new THREE.Matrix3();
  return (out || new THREE.Matrix3()).multiplyMatrices(F, P).multiply(F);
}

/** Mesh của đồ “Đầu” nhận biểu cảm: phải có UV; ưu tiên mesh tên / material giống mặt-đầu-da, không có thì lấy hết (mắt, răng rời cũng cùng khung UV). */
export function pickHeadMeshes(objs) {
  const ok = (objs || []).filter(o => o && o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.uv);
  const face = /face|head|skin|mặt|mat\b|đầu|dau\b|da\b/i;
  const f = ok.filter(o => face.test(o.name || '') || [].concat(o.material).some(m => m && face.test(m.name || '')));
  return f.length ? f : ok;
}

/* ---------------- Bộ ghép texture ---------------- */
/** cfg = {id: id skin, mat: key material}. Trả null nếu không có skin / material. */
export function createSkinRuntime(model, cfg, skins) {
  const skin = cfg && skins.find(s => s.id === cfg.id);
  if (!skin) return null;
  const all = listMaterials(model);
  // cfg.mat === NO_BASE ("-") hoặc thân không có material nào (thân không đầu): không phủ biểu cảm lên thân, chỉ lên đồ "Đầu" (setHeads)
  const target = cfg.mat === NO_BASE ? {key: NO_BASE, mats: []} : (all.find(e => e.key === cfg.mat) || all.find(e => e.key === guessMaterial(all)) || (all.length ? null : {key: NO_BASE, mats: []}));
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
  let sig = null, gen = 0, disposed = false, applied = false, msig = -1, mreg = null, bsig = -1, breg = null, besig = '';   // m* = miệng đang co, b* = mắt đang nháy
  const comp = document.createElement('canvas'), cctx = comp.getContext('2d'), mcv = document.createElement('canvas');   // comp = ảnh ghép chưa co miệng
  const bad = new Set(), bmps = new Map(), byId = new Map(skin.expressions.map(e => [e.id, e])), eyeCache = new Map();   // eyeCache: id biểu cảm → {r: [vùng mắt], sig}
  const fileOf = id => byId.get(id).file;
  // ---- phủ theo từng mesh (cfg.meshes) ----
  const meshList = listMeshes(model), ov = new Map();   // ov: tên mesh → {tex, wrap, objs:[{o, orig}]}
  let mcfg = cleanMeshes(cfg && cfg.meshes) || {}, xcfg = cleanExprUv(cfg && cfg.exprUv) || {}, curExpr = '', legacyOn = false;
  const perMesh = () => Object.values(mcfg).some(c => c.on);
  // ---- đồ "Đầu" (thay đầu thân gốc): mesh của đồ nhận cùng texture ghép như khuôn mặt thân gốc, UV giữ nguyên (cùng khung UV với ảnh skin) ----
  let headObjs = [], headSig = '';
  const headRestore = [], headTex = [];
  const paint = t => {   // đầu dựng từ thông số: giãn + nền da + mờ mép như trang Texture đầu
    const f = t.userData.face; if (!f || cv.width <= 8) return;
    const out = composeFace(spreadFace(cv, f.gap, f.at)), c = t.image;
    if (c.width !== out.width || c.height !== out.height) { c.width = out.width; c.height = out.height; }
    c.getContext('2d').drawImage(out, 0, 0);
  };
  const dropHeads = () => { while (headRestore.length) headRestore.pop()(); for (const t of headTex) t.dispose(); headTex.length = 0; };
  const syncHeads = () => {
    dropHeads();
    if (!applied || !headObjs.length) return;
    for (const o of headObjs) {
      const orig = o.material, arr = [].concat(orig);
      const made = arr.map(m => {
        if (!m) return m;
        const face = o.userData.face, t = new THREE.CanvasTexture(face ? document.createElement('canvas') : cv);
        if (face) { t.userData.face = face; paint(t); }
        t.colorSpace = THREE.SRGBColorSpace; t.flipY = m.map ? m.map.flipY : tex.flipY; t.anisotropy = 4;
        if (m.map) { t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; }
        headTex.push(t);
        if (m._tintClone) { const was = m.map; m.map = t; m.needsUpdate = true; headRestore.push(() => { m.map = was; m.needsUpdate = true; }); return m; }   // bản riêng của đồ (màu / độ bóng vẫn chỉnh được)
        const n = m.clone(); n.userData = m.userData; n.map = t; n.needsUpdate = true; headRestore.push(() => n.dispose()); return n;
      });
      if (made.some((m, i) => m !== arr[i])) { o.material = Array.isArray(orig) ? made : made[0]; headRestore.push(() => { o.material = orig; }); }
    }
  };
  const touch = () => { tex.needsUpdate = true; for (const v of ov.values()) v.tex.needsUpdate = true; for (const t of headTex) { paint(t); t.needsUpdate = true; } };   // canvas vừa vẽ lại → mọi texture dùng chung canvas phải nạp lại
  const wrapOf = c => c.wrap === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  const dropOv = v => {
    for (const {o, orig} of v.objs) { for (const m of [].concat(o.material)) if (m && !([].concat(orig)).includes(m)) m.dispose(); o.material = orig; }
    v.tex.dispose();
  };
  const syncMeshes = () => {
    if (!applied) return;
    for (const [k, v] of [...ov]) if (!(mcfg[k] && mcfg[k].on)) { dropOv(v); ov.delete(k); }   // UV lấy theo biểu cảm đang hiện (curExpr)
    for (const k of Object.keys(mcfg)) {
      const c = effectiveUv(mcfg, xcfg, k, curExpr), entry = meshList.find(e => e.key === k);
      if (!c.on || !entry) continue;
      let v = ov.get(k);
      if (!v) {
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace; t.flipY = tex.flipY; t.anisotropy = 4;
        t.wrapS = t.wrapT = wrapOf(c); t.matrixAutoUpdate = false;
        v = {tex: t, wrap: c.wrap, objs: []};
        for (const o of entry.objs) {
          const orig = o.material;
          const swap = m => { if (!m) return m; const n = m.clone(); n.userData = m.userData; n.map = t; n.needsUpdate = true; return n; };   // userData dùng chung: màu da / độ bóng gốc không bị nhân đôi
          o.material = Array.isArray(orig) ? orig.map(swap) : swap(orig);
          v.objs.push({o, orig});
        }
        ov.set(k, v);
      } else if (v.wrap !== c.wrap) { v.wrap = c.wrap; v.tex.wrapS = v.tex.wrapT = wrapOf(c); v.tex.needsUpdate = true; }
      uvMatrix(c, v.tex.flipY, v.tex.matrix);
    }
  };
  const use = () => {
    if (applied) return; applied = true;
    if (!perMesh()) { legacyOn = true; for (const o of orig) { o.m.map = tex; o.m.needsUpdate = true; } }
    syncMeshes(); syncHeads();
  };
  const unuse = () => {
    dropHeads();
    if (legacyOn) { for (const o of orig) { o.m.map = o.map; o.m.needsUpdate = true; } legacyOn = false; }
    for (const v of ov.values()) dropOv(v);
    ov.clear(); applied = false;
  };
  const rt = {
    skin, list: skin.expressions, material: target.key,
    get hasMouth() { return !!(skin.mouth || skin.expressions.some(e => e.mouth)); },
    /** Có khoanh vùng mắt (skin.eye hoặc eye của biểu cảm nào đó) → mới nháy mắt được. */
    get hasEye() { return !!(skin.eye || skin.eyeL || skin.eyeR || skin.expressions.some(e => e.eye || e.eyeL || e.eyeR)); },
    /** Nạp ảnh nền + các biểu cảm sẽ dùng (ids; bỏ trống = chỉ nền). */
    async preload(ids) {
      const files = [skin.base, ...(ids || []).filter(id => byId.has(id)).map(fileOf)];
      await Promise.all(files.map(async f => { if (!bmps.has(f) && !bad.has(f)) { try { bmps.set(f, await loadImage(f)); } catch (e) { bad.add(f); } } }));   // ảnh lỗi / không tải được: bỏ qua, không thử lại mỗi khung hình
      const b = bmps.get(skin.base); if (!b) return;
      const sc = Math.min(1, MAX_TEX / Math.max(b.width, b.height));
      const w = Math.max(1, Math.round(b.width * sc)), h = Math.max(1, Math.round(b.height * sc));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; sig = null; }
    },
    /** active = [{id, amt, sync}] theo thứ tự vẽ (cái sau nằm trên). onReady() được gọi khi ảnh cần thêm vừa nạp xong.
     *  open (0–1, tuỳ chọn) = độ mở miệng khi nhép: 1 = miệng như ảnh biểu cảm, 0 = khép. Bỏ trống = không nhép. */
    apply(active, onReady, open, blink) {
      if (bad.has(skin.base)) return;   // skin không có ảnh nền dùng được → giữ texture gốc
      const act = (active || []).filter(a => byId.has(a.id) && !bad.has(fileOf(a.id)));   // biểu cảm không tồn tại / ảnh lỗi → bỏ qua
      const topId = act.length ? act[act.length - 1].id : '';
      if (topId !== curExpr) { curExpr = topId; syncMeshes(); }   // đổi biểu cảm → đổi luôn UV riêng của biểu cảm đó
      const s = act.map(a => a.id + ':' + (a.amt ?? 1)).join('|');
      const top = act[act.length - 1], reg = top && top.sync !== false ? (byId.get(top.id).mouth || skin.mouth || null) : null;
      const mq = reg && open != null ? Math.round(clamp01(+open) * MOUTH_LV) : MOUTH_LV, want = mq < MOUTH_LV ? mq : -1;
      // mắt: blink (0–1) = độ nhắm, 0 = mở như ảnh biểu cảm, 1 = nhắm hẳn; vùng mắt tách biệt vùng miệng nên không ảnh hưởng nhép
      let ereg = null, esig = '';   // mảng vùng mắt (trái, phải) của biểu cảm trên cùng
      if (top && top.blink !== false && blink != null) {
        let c = eyeCache.get(top.id);
        if (!c) { const r = eyeRegions(skin, byId.get(top.id)); c = {r: r.length ? r : null, sig: JSON.stringify(r)}; eyeCache.set(top.id, c); }
        ereg = c.r; esig = c.sig;
      }
      const bq = ereg ? Math.round((1 - clamp01(+blink)) * BLINK_LV) : BLINK_LV, bwant = bq < BLINK_LV ? bq : -1;
      if (s === sig && want === msig && (want < 0 || reg === mreg) && bwant === bsig && (bwant < 0 || esig === besig)) return;
      if (![skin.base, ...act.map(a => fileOf(a.id))].every(f => bmps.has(f))) {
        const my = ++gen;
        rt.preload(act.map(a => a.id)).then(() => { if (!disposed && my === gen) { sig = null; if (onReady) onReady(); } }).catch(() => {});
        return;
      }
      use();
      if (s !== sig) {   // đổi biểu cảm → ghép lại toàn bộ (miệng mở)
        if (comp.width !== cv.width || comp.height !== cv.height) { comp.width = cv.width; comp.height = cv.height; }
        cctx.clearRect(0, 0, comp.width, comp.height);
        cctx.drawImage(bmps.get(skin.base), 0, 0, comp.width, comp.height);
        for (const a of act) { cctx.globalAlpha = Math.max(0, Math.min(1, +(a.amt ?? 1))); cctx.drawImage(bmps.get(fileOf(a.id)), 0, 0, comp.width, comp.height); }
        cctx.globalAlpha = 1;
        ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(comp, 0, 0);
        sig = s; mreg = null; msig = -1; breg = null; besig = ''; bsig = -1;
      }
      else { if (mreg) restoreMouth(ctx, comp, mreg); if (breg) for (const r of breg) restoreMouth(ctx, comp, r); }   // chỉ đổi độ mở miệng / mắt → vẽ lại đúng vùng đó
      if (want >= 0) { squashMouth(ctx, comp, bmps.get(skin.base), reg, want / MOUTH_LV, mcv, true); mreg = reg; } else mreg = null;
      if (bwant >= 0) { for (const r of ereg) squashMouth(ctx, comp, bmps.get(skin.base), r, bwant / BLINK_LV, mcv, true); breg = ereg; besig = esig; } else { breg = null; besig = ''; }
      msig = want; bsig = bwant; touch();
    },
    /** Ảnh ghép hiện tại (nền + biểu cảm) — để vẽ khung tham chiếu UV. */
    get canvas() { return cv; },
    get flipY() { return tex.flipY; },
    meshes: meshList,
    get perMesh() { return perMesh(); },
    /** Đồ danh mục “Đầu” đang gắn (mesh lá): biểu cảm / nháy mắt / nhép miệng chạy trên chúng như trên mặt thân gốc. Gọi lại mỗi khi đồ đổi; danh sách y hệt thì bỏ qua. */
    setHeads(objs) {
      const list = pickHeadMeshes(objs), sig = list.map(o => o.uuid).join('|');
      if (sig === headSig) return false;
      headSig = sig; headObjs = list; syncHeads();
      if (applied && list.length) touch();
      return true;
    },
    get hasHead() { return headObjs.length > 0; },
    /** Đổi cấu hình mesh khi đang chạy. Trả true nếu vừa đổi chế độ (phủ cả material ↔ theo mesh): gọi lại apply() để áp ngay. */
    setMeshes(m, x) {
      const was = perMesh(); mcfg = cleanMeshes(m) || {}; if (x !== undefined) xcfg = cleanExprUv(x) || {};
      if (!applied) return false;
      if (was !== perMesh()) { unuse(); sig = null; return true; }
      syncMeshes(); return false;
    },
    dispose() { disposed = true; unuse(); tex.dispose(); }
  };
  return rt;
}
