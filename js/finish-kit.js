/* Độ bóng / kim loại / IOR / độ đục / tương phản cho material — dùng chung cho thân gốc, skin và từng món đồ.
   Tách riêng (chỉ phụ thuộc three) để character-kit (đồ mặc) và skin-kit (thân + skin) cùng gọi, không import vòng. */
import * as THREE from 'three';

/* ---------------- Độ bóng & tương phản ----------------
   finish = {gloss: -1…1, contrast: -1…1, mat: '' (mọi material của thân) | key material}. 0 = giữ nguyên như model gốc.
   gloss > 0: giảm roughness (bóng hơn, thêm phản chiếu môi trường); gloss < 0: tăng roughness và giảm phản chiếu / kim loại / clearcoat / specular (lì hơn, −1 = hết bóng).
   metal: −1 = không kim loại, 0 = gốc, +1 = kim loại hoàn toàn (metalness tối đa 1, model gốc đã =1 thì chỉ giảm được).
   ior: chiết suất (1.00…2.33, 1.50 = như gốc). Chỉ ảnh hưởng phần phản xạ của vật liệu không kim loại (F0 = ((ior−1)/(ior+1))²: 1.5 → 4%, 2.0 → 11%, 2.33 → 16%); vật liệu kim loại gần như không đổi.
   alpha: 1 = như gốc, 0 = trong suốt hoàn toàn (đặt transparent + opacity; vật trong suốt chồng nhau có thể sắp xếp lớp chưa hoàn hảo).
   contrast: kéo giãn / co màu albedo (texture × màu) quanh xám trung bình; chạy trên GPU qua uniform nên kéo thanh trượt không biên dịch lại shader. */
export const IOR0 = 1.5, cIor = v => Math.round(Math.min(2.333, Math.max(1, +v || IOR0)) * 100) / 100, iorOn = v => Math.abs(v - IOR0) >= 0.005;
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

/** Áp thông số lên MỘT material. g/mt: −1…1, al: 0…1, io: IOR (1.5 = gốc), c: tương phản −1…1 (undefined = không đụng tới tương phản).
    Giá trị gốc của material được nhớ lần đầu; gọi lại với (0,0,1,1.5) là về đúng như gốc. */
export function applyFinishMat(m, g, mt, al, io, c) {
  {   // alpha: 1 = như model gốc, 0 = trong suốt hoàn toàn (nhân với opacity gốc)
    const b = m.userData.__finA || (m.userData.__finA = {o: m.opacity, t: m.transparent});
    const t = al < 0.995 ? true : b.t;
    m.opacity = b.o * al;
    if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
    m.userData.o0 = m.opacity; m.userData.t0 = m.transparent;   // Studio nhân độ mờ cảnh với (o0, t0): giữ độ đục đã chỉnh thay vì ghi đè về 1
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
  if (c !== undefined && (c !== 0 || m.userData.__finU) && m.color !== undefined) installContrast(m).value = Math.pow(3, c);
}

/* ---------------- Thông số riêng cho từng món đồ / skin ----------------
   {gloss, metal, alpha, ior} (không có tương phản, không có mat). null = không chỉnh, giữ như gốc. */
export const defaultItemFinish = () => ({gloss: 0, metal: 0, alpha: 1, ior: IOR0});
export const cleanItemFinish = f => {
  const r = f ? cleanFinish({...f, contrast: 0}) : null;
  return r ? {gloss: r.gloss, metal: r.metal, alpha: r.alpha, ior: r.ior} : null;
};
/** Áp lên mọi material của một object (món đồ). finish rỗng thì trả về như gốc (chỉ với material đã từng bị chỉnh). */
export function applyItemFinish(root, finish) {
  if (!root) return;
  const f = cleanItemFinish(finish), seen = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (!f && !(m.userData.__finA || m.userData.__finBase || m.userData.__finIor || m.userData.__finI)) continue;
      applyFinishMat(m, f ? f.gloss : 0, f ? f.metal : 0, f ? f.alpha : 1, f ? f.ior : IOR0);
    }
  });
}
