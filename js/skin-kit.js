/* Skin nhân vật = một ảnh texture nền + danh sách biểu cảm (mỗi biểu cảm là một file ảnh cùng khung UV).
   Dữ liệu: library/skins.json  →  {version:1, skins:[{id, name, base, expressions:[{id, name, file}], updatedAt}]}
   Ảnh:     library/skins/<id skin>/<tên file>
   Dùng chung cho trang Kho skin (skins.html), Custom (chọn skin + material) và Studio (clip biểu cảm trên timeline). */
import * as THREE from 'three';
import * as K from './character-kit.js';

export const SKINS_PATH = 'library/skins.json';
export const PRESET_EXPRS = ['Bình thường', 'Vui', 'Buồn', 'Giận', 'Ngạc nhiên', 'Cười lớn', 'Khóc', 'Nhắm mắt'];
export const MAX_TEX = 2048;   // cạnh tối đa của texture ghép (ảnh lớn hơn được thu nhỏ để nhẹ GPU)

/* ---------------- Nhép miệng ----------------
   Vùng miệng m = {x, y, w, h, a, min, f} (x, y, w, h: 0–1 theo ảnh texture; a = vị trí đường môi khép trong vùng, 0 = mép trên, 1 = mép dưới;
   min = tỉ lệ cao còn lại khi khép hẳn; f = độ mềm viền). Miệng trong ảnh biểu cảm là miệng MỞ; k = 1 giữ nguyên, k = 0 co dọc về đường môi (khép).
   Cùng định dạng này cho vùng MẮT (skin.eye / biểu cảm.eye): mắt trong ảnh biểu cảm là mắt MỞ, nháy = co dọc về đường mi. */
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
export function squashMouth(ctx, src, base, m, k, tmp, edge) {   // edge = true (mắt): vùng trống lấp bằng da kéo giãn từ mép trên / dưới vùng, KHÔNG lấy từ ảnh nền (nền đã có sẵn mắt mở → bị mắt chồng mắt)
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

/* ---------------- Độ bóng & tương phản ----------------
   finish = {gloss: -1…1, contrast: -1…1, mat: '' (mọi material của thân) | key material}. 0 = giữ nguyên như model gốc.
   gloss > 0: giảm roughness (bóng hơn, thêm phản chiếu môi trường); gloss < 0: tăng roughness và giảm phản chiếu / kim loại / clearcoat / specular (lì hơn, −1 = hết bóng).
   metal: −1 = không kim loại, 0 = gốc, +1 = kim loại hoàn toàn (metalness tối đa 1, model gốc đã =1 thì chỉ giảm được).
   ior: chiết suất (1.00…2.33, 1.50 = như gốc). Chỉ ảnh hưởng phần phản xạ của vật liệu không kim loại (F0 = ((ior−1)/(ior+1))²: 1.5 → 4%, 2.0 → 11%, 2.33 → 16%); vật liệu kim loại gần như không đổi.
   alpha: 1 = như gốc, 0 = trong suốt hoàn toàn (đặt transparent + opacity; vật trong suốt chồng nhau có thể sắp xếp lớp chưa hoàn hảo).
   contrast: kéo giãn / co màu albedo (texture × màu) quanh xám trung bình; chạy trên GPU qua uniform nên kéo thanh trượt không biên dịch lại shader. */
const IOR0 = 1.5, cIor = v => Math.round(Math.min(2.333, Math.max(1, +v || IOR0)) * 100) / 100, iorOn = v => Math.abs(v - IOR0) >= 0.005;
export const defaultFinish = () => ({gloss: 0, contrast: 0, metal: 0, alpha: 1, ior: IOR0, mat: ''});
const c11 = v => Math.round(Math.min(1, Math.max(-1, +v || 0)) * 100) / 100;
export const cleanFinish = f => {
  if (!f) return null;
  const gloss = c11(f.gloss), contrast = c11(f.contrast), metal = c11(f.metal), alpha = f.alpha == null ? 1 : Math.round(Math.min(1, Math.max(0, +f.alpha)) * 100) / 100, ior = f.ior == null ? IOR0 : cIor(f.ior);
  return (Math.abs(gloss) >= 0.01 || Math.abs(contrast) >= 0.01 || Math.abs(metal) >= 0.01 || alpha < 0.995 || iorOn(ior)) ? {gloss, contrast, metal, alpha, ior, mat: f.mat || ''} : null;
};
function installContrast(m) {
  if (m.userData.__finU) return m.userData.__finU;
  const u = m.userData.__finU = {value: 1}, prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uFinContrast = u;
    sh.fragmentShader = 'uniform float uFinContrast;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n{ vec3 g_ = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2)); g_ = clamp((g_ - 0.5) * uFinContrast + 0.5, 0.0, 1.0); diffuseColor.rgb = pow(g_, vec3(2.2)); }');
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|fincon1';
  m.needsUpdate = true;
  return u;
}
/* IOR cho MeshStandardMaterial (không có thuộc tính ior): thay hằng F0 = 0.04 trong shader bằng uniform, kéo thanh trượt không biên dịch lại shader.
   MeshPhysicalMaterial (glTF có KHR_materials_ior / clearcoat…) thì đặt thẳng m.ior. */
const f0FromIor = n => Math.pow((n - 1) / (n + 1), 2);
function installIor(m) {
  if (m.userData.__finI) return m.userData.__finI;
  const u = m.userData.__finI = {value: 0.04}, prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.uniforms.uFinF0 = u;
    sh.fragmentShader = 'uniform float uFinF0;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>',
      THREE.ShaderChunk.lights_physical_fragment.replace(/vec3\(\s*0\.04\s*\)/g, 'vec3( uFinF0 )'));
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|finior1';
  m.needsUpdate = true;
  return u;
}
export function applyFinish(model, finish) {
  const list = listMaterials(model), f = cleanFinish(finish);
  const key = f && f.mat && list.some(e => e.key === f.mat) ? f.mat : '*';
  for (const e of list) for (const m of e.mats) {
    const on = !!f && (key === '*' || e.key === key);
    const g = on ? f.gloss : 0, c = on ? f.contrast : 0, mt = on ? f.metal : 0, al = on ? f.alpha : 1, io = on ? f.ior : IOR0;
    {   // alpha: 1 = như model gốc, 0 = trong suốt hoàn toàn (nhân với opacity gốc)
      const b = m.userData.__finA || (m.userData.__finA = {o: m.opacity, t: m.transparent});
      const t = al < 0.995 ? true : b.t;
      m.opacity = b.o * al;
      if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
    }
    if (m.roughness !== undefined) {
      const b = m.userData.__finBase || (m.userData.__finBase = {r: m.roughness, e: m.envMapIntensity ?? 1, m: m.metalness, cc: m.clearcoat, sp: m.specularIntensity});
      m.roughness = g >= 0 ? b.r * (1 - 0.95 * g) : b.r + (1 - b.r) * -g;
      const k = g < 0 ? 1 + g : 1;   // phía lì: giảm luôn phản chiếu môi trường, kim loại, clearcoat, specular → về 0 thì hết bóng hẳn
      if (m.envMapIntensity !== undefined) m.envMapIntensity = b.e * k * (1 + Math.max(0, g));
      if (b.m !== undefined) m.metalness = (mt >= 0 ? b.m + (1 - b.m) * mt : b.m * (1 + mt)) * k;   // metal: −1 → 0, 0 → gốc, +1 → 1 (three.js giới hạn 0–1)
      if (b.cc !== undefined) m.clearcoat = b.cc * k;
      if (b.sp !== undefined) m.specularIntensity = b.sp * k;
    }
    if (m.isMeshPhysicalMaterial) {   // đã có ior sẵn: nhớ giá trị gốc, về 1.50 thì trả lại giá trị gốc của model
      const b = m.userData.__finIor || (m.userData.__finIor = {i: m.ior});
      m.ior = iorOn(io) ? io : b.i;
    } else if (m.isMeshStandardMaterial && (iorOn(io) || m.userData.__finI)) {
      installIor(m).value = iorOn(io) ? f0FromIor(io) : 0.04;
    }
    if (c !== 0 || m.userData.__finU) { if (m.color !== undefined) installContrast(m).value = Math.pow(3, c); }
  }
  return list.length;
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
  let sig = null, gen = 0, disposed = false, applied = false, msig = -1, mreg = null, bsig = -1, breg = null;   // m* = miệng đang co, b* = mắt đang nháy
  const comp = document.createElement('canvas'), cctx = comp.getContext('2d'), mcv = document.createElement('canvas');   // comp = ảnh ghép chưa co miệng
  const bad = new Set(), bmps = new Map(), byId = new Map(skin.expressions.map(e => [e.id, e]));
  const fileOf = id => byId.get(id).file;
  const use = () => { if (applied) return; applied = true; for (const o of orig) { o.m.map = tex; o.m.needsUpdate = true; } };
  const rt = {
    skin, list: skin.expressions, material: target.key,
    get hasMouth() { return !!(skin.mouth || skin.expressions.some(e => e.mouth)); },
    /** Có khoanh vùng mắt (skin.eye hoặc eye của biểu cảm nào đó) → mới nháy mắt được. */
    get hasEye() { return !!(skin.eye || skin.expressions.some(e => e.eye)); },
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
      const s = act.map(a => a.id + ':' + (a.amt ?? 1)).join('|');
      const top = act[act.length - 1], reg = top && top.sync !== false ? (byId.get(top.id).mouth || skin.mouth || null) : null;
      const mq = reg && open != null ? Math.round(clamp01(+open) * MOUTH_LV) : MOUTH_LV, want = mq < MOUTH_LV ? mq : -1;
      // mắt: blink (0–1) = độ nhắm, 0 = mở như ảnh biểu cảm, 1 = nhắm hẳn; vùng mắt tách biệt vùng miệng nên không ảnh hưởng nhép
      const ereg = top && top.blink !== false && blink != null ? (byId.get(top.id).eye || skin.eye || null) : null;
      const bq = ereg ? Math.round((1 - clamp01(+blink)) * BLINK_LV) : BLINK_LV, bwant = bq < BLINK_LV ? bq : -1;
      if (s === sig && want === msig && (want < 0 || reg === mreg) && bwant === bsig && (bwant < 0 || ereg === breg)) return;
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
        sig = s; mreg = null; msig = -1; breg = null; bsig = -1;
      }
      else { if (mreg) restoreMouth(ctx, comp, mreg); if (breg) restoreMouth(ctx, comp, breg); }   // chỉ đổi độ mở miệng / mắt → vẽ lại đúng vùng đó
      if (want >= 0) { squashMouth(ctx, comp, bmps.get(skin.base), reg, want / MOUTH_LV, mcv); mreg = reg; } else mreg = null;
      if (bwant >= 0) { squashMouth(ctx, comp, bmps.get(skin.base), ereg, bwant / BLINK_LV, mcv, true); breg = ereg; } else breg = null;
      msig = want; bsig = bwant; tex.needsUpdate = true;
    },
    dispose() { disposed = true; if (applied) for (const o of orig) { o.m.map = o.map; o.m.needsUpdate = true; } tex.dispose(); }
  };
  return rt;
}
