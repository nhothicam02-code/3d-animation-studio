/* Đầu lưu bằng THÔNG SỐ (ext "headjson"): file JSON nhỏ ghi đầu gốc, ảnh mặt, cách đặt ảnh và phần nặn mặt.
   Custom / Studio dựng lại từ đầu gốc khi tải. texture-dau.html dùng chung composeFace / faceUV ở đây. */
import * as THREE from 'three';
import * as K from './character-kit.js';
import * as M from './model-loader.js';

export const RECIPE_EXT = 'headjson';
const FACINGS = {'+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0]};

/** Ảnh mặt → canvas nền màu da, ảnh mờ dần 12% ở mỗi mép. */
export function composeFace(src, W = src.width, H = src.height) {
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const img = make(), ig = img.getContext('2d', {willReadFrequently: true}); ig.drawImage(src, 0, 0, W, H);
  const d = ig.getImageData(Math.min(2, W - 1), Math.min(2, H - 1), 1, 1).data;
  const skin = d[3] > 200 ? 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')' : '#ffffff';
  ig.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[W, 0], [0, H]]) {
    const gr = ig.createLinearGradient(0, 0, x, y);
    for (let i = 0; i <= 6; i++) { const t = i / 6, a = 'rgba(0,0,0,' + t * t * (3 - 2 * t) + ')'; gr.addColorStop(0.002 + t * 0.118, a); gr.addColorStop(0.998 - t * 0.118, a); }
    ig.fillStyle = gr; ig.fillRect(0, 0, W, H);
  }
  const out = make(), g = out.getContext('2d'); g.fillStyle = skin; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0);
  return out;
}

/** Hàng ít chi tiết nhất giữa mắt và miệng (tỉ lệ theo chiều cao ảnh). */
export function findGapRow(img) {
  const W = img.width, H = img.height, a = document.createElement('canvas'); a.width = W; a.height = H;
  const ax = a.getContext('2d', {willReadFrequently: true}); ax.drawImage(img, 0, 0);
  const d = ax.getImageData(0, 0, W, H).data, y0 = Math.floor(H * .35), cost = [];
  for (let y = y0; y < H * .75; y++) { let c = 0; for (let x = 1; x < W; x++) { const i = (y * W + x) * 4; for (let k = 0; k < 4; k++) c += Math.abs(d[i + k] - d[i - 4 + k]); } cost.push(c); }
  const lim = Math.min(...cost) * 1.1 + W; let best = 0, len = 0, run = 0;
  cost.forEach((c, i) => { run = c <= lim ? run + 1 : 0; if (run > len) { len = run; best = i - (run >> 1); } });
  return (y0 + best) / H;
}

/** Nối dài hàng "at" thêm gap × bề rộng ảnh: mắt và miệng xa nhau mà không bị méo. */
export function spreadFace(img, gap, at) {
  if (!gap) return img;
  const W = img.width, H = img.height, y = Math.round(H * at), add = Math.round(W * gap), o = document.createElement('canvas'); o.width = W; o.height = H + add;
  const x = o.getContext('2d');
  x.drawImage(img, 0, 0, W, y, 0, 0, W, y);
  x.drawImage(img, 0, y, W, 1, 0, y, W, add);
  x.drawImage(img, 0, y, W, H - y, 0, y + add, W, H - y);
  return o;
}

/** UV chiếu từ phía trước (hình học đã tách đỉnh theo tam giác). c, h = tâm và nửa kích thước đầu; w, ht = cỡ ảnh. */
export function faceUV(world, c, h, w, ht, fpos) {
  const n = world.length / 3, uv = new Float32Array(n * 2), cl = v => Math.min(1, Math.max(0, v));
  for (let t = 0; t + 2 < n; t += 3) {
    const front = ((world[3 * t + 2] + world[3 * t + 5] + world[3 * t + 8]) / 3 - c.z) / h.z > 0.15;
    for (let i = t; i < t + 3; i++) {
      uv[2 * i] = front ? cl((world[3 * i] - c.x) / h.y / w + 0.5) : 0;
      uv[2 * i + 1] = front ? cl(0.5 - ((world[3 * i + 1] - c.y) / h.y - fpos) / ht) : 0;
    }
  }
  return uv;
}

const LV = [.15, -.1, -.35, -.6, -.8, -.93, -1];
const SHAPE = {'Vuông': [1, .99, .96, .91, .82, .64, .3], 'Tròn': [1, 1.01, .99, .9, .73, .5, .24], 'Thon V-line': [1, .95, .85, .7, .5, .3, .13], 'Dài': [1, .95, .89, .78, .6, .39, .17], 'Trái tim': [1, .97, .87, .67, .45, .25, .1], 'Kim cương': [.95, 1.01, .94, .74, .5, .3, .13]};
const SEX = {'Nam': [1, 1, 1.02, 1.08, 1.14, 1.18, 1.18], 'Nữ': [1, .99, .97, .94, .91, .9, .9]};
const at = (a, v) => { if (v >= LV[0]) return a[0]; for (let i = 1; i < LV.length; i++) if (v >= LV[i]) return a[i] + (a[i - 1] - a[i]) * (v - LV[i]) / (LV[i - 1] - LV[i]); return a[6]; };
const g = (v, c, s) => Math.exp(-(((v - c) / s) ** 2));
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

/** Hộp đầu + đường bề rộng viền mặt (giống trang Texture đầu). */
function measure(meshes, box, headPct, neckZ) {
  const cut = box.max.y - (box.max.y - box.min.y) * headPct / 100, head = new THREE.Box3(), v = new THREE.Vector3();
  for (const m of meshes) for (let j = 0; j < m.world.length; j += 3) if (m.world[j + 1] >= cut) head.expandByPoint(v.fromArray(m.world, j));
  const c = head.getCenter(new THREE.Vector3()), h = head.getSize(new THREE.Vector3()).multiplyScalar(.5), W = Array(40).fill(0), s0 = h.z * .08;
  for (const m of meshes) for (let j = 0; j < m.world.length; j += 3) {
    const b = Math.floor(((m.world[j + 1] - c.y) / h.y + 1) * 20);
    if (b >= 0 && b <= 40 && (m.world[j + 2] - c.z) / h.z > .2 && (neckZ === null || b > 9 || m.world[j + 2] > neckZ + s0)) { const k = Math.min(39, b); W[k] = Math.max(W[k], Math.abs(m.world[j] - c.x)); }
  }
  const H = [];
  for (let i = 0; i < 40; i++) { if (!W[i]) continue; while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b - a) * (W[i] - W[a]) - (W[b] - W[a]) * (i - a) >= 0) H.pop(); else break; } H.push(i); }
  for (let i = 0, k = 0; i < 40 && H.length; i++) { while (k < H.length - 2 && i > H[k + 1]) k++; const a = H[k], b = H[Math.min(k + 1, H.length - 1)], t = b > a ? Math.min(1, Math.max(0, (i - a) / (b - a))) : 0; W[i] = W[a] + (W[b] - W[a]) * t; }
  const widthAt = v => { const t = Math.min(39, Math.max(0, (v + 1) * 20 - .5)), i = Math.floor(t), j = Math.min(39, i + 1); return W[i] + (W[j] - W[i]) * (t - i); };
  return {c, h, widthAt};
}

/** Cắt vai, chừa trụ cổ. cut = độ cao cắt (0–1 chiều cao mô hình, 0 = không cắt), r = bán kính cổ (theo nửa bề rộng đầu). */
export function neckInfo(meshes, box, c, h, cut, r = .55, ext = 0) {
  if (!cut) return null;
  const H = box.max.y - box.min.y, y = box.min.y + H * cut, rad = h.x * r;
  let z0 = Infinity, z1 = -Infinity;
  for (const {world: w} of meshes) for (let j = 0; j < w.length; j += 3)
    if (w[j + 1] >= y && w[j + 1] < y + H * .04 && Math.abs(w[j] - c.x) < rad) { z0 = Math.min(z0, w[j + 2]); z1 = Math.max(z1, w[j + 2]); }
  return {x: c.x, y, z: z1 >= z0 ? (z0 + z1) / 2 : c.z, r: rad, ext: H * ext, band: H * .08};
}
/** Tam giác bị cắt được gom về 1 điểm (không đổi số đỉnh nên UV và điểm kéo giữ nguyên). */
export function cutNeck(pos, m, n) {
  if (!n) return;
  const w = m.world, d = new THREE.Vector3();
  if (n.ext) for (let i = 0; i < pos.count; i++) {   // kéo vành cổ xuống, vùng phía trên chuyển tiếp dần
    if (Math.hypot(w[3 * i] - n.x, w[3 * i + 2] - n.z) > n.r * 1.15) continue;
    const k = Math.min(1, Math.max(0, (n.y + n.band - w[3 * i + 1]) / n.band));
    if (!k) continue;
    d.set(0, -n.ext * k * k * (3 - 2 * k), 0).applyMatrix3(m.inv);
    pos.setXYZ(i, pos.getX(i) + d.x, pos.getY(i) + d.y, pos.getZ(i) + d.z);
  }
  for (let t = 0; t + 2 < pos.count; t += 3) {
    const avg = k => (w[3 * t + k] + w[3 * t + 3 + k] + w[3 * t + 6 + k]) / 3;
    if (avg(1) >= n.y || Math.hypot(avg(0) - n.x, avg(2) - n.z) <= n.r) continue;
    for (let i = t; i < t + 3; i++) {
      d.set(n.x - w[3 * i], n.y - w[3 * i + 1], n.z - w[3 * i + 2]).applyMatrix3(m.inv);
      pos.setXYZ(i, m.orig[3 * i] + d.x, m.orig[3 * i + 1] + d.y, m.orig[3 * i + 2] + d.z);
    }
  }
}

/** Áp công thức lên object vừa parse (chưa qua fitImported). image = ImageBitmap / canvas của ảnh mặt. */
export function applyRecipe(obj, rc, image) {
  obj.updateMatrixWorld(true);
  const list = []; obj.traverse(o => { if (o.isMesh && o.geometry?.attributes?.position && !o.isPoints) list.push(o); });
  const f = new THREE.Vector3(...(FACINGS[rc.facing] || FACINGS['+z'])), r = new THREE.Vector3(0, 1, 0).cross(f);
  const basis = new THREE.Matrix3().set(r.x, r.y, r.z, 0, 1, 0, f.x, f.y, f.z), box = new THREE.Box3(), v = new THREE.Vector3();
  const meshes = list.map((mesh, n) => {
    const index = mesh.geometry.index ? mesh.geometry.index.array : null;
    let geo = mesh.geometry;
    if (!geo.attributes.normal) { geo = geo.clone(); geo.computeVertexNormals(); }
    geo = index ? geo.toNonIndexed() : geo.clone(); mesh.geometry = geo;
    const p = geo.attributes.position, orig = new Float32Array(p.count * 3), world = new Float32Array(p.count * 3), drag = new Float32Array(p.count * 3);
    const saved = new Map(); const d = (rc.drag && rc.drag[n]) || []; for (let i = 0; i < d.length; i += 4) saved.set(d[i], [d[i + 1], d[i + 2], d[i + 3]]);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); v.toArray(orig, i * 3);
      v.applyMatrix4(mesh.matrixWorld).applyMatrix3(basis); v.toArray(world, i * 3); box.expandByPoint(v);
      const s = saved.get(index ? index[i] : i); if (s) drag.set(s, i * 3);
    }
    const inv = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert().multiply(basis.clone().transpose());
    return {mesh, orig, world, drag, inv};
  });
  if (!meshes.length) return obj;
  const neckZ = rc.neckZ ?? null, {c, h, widthAt} = measure(meshes, box, rc.headPct ?? 100, neckZ);
  const P = {jaw: 0, cheek: 0, fore: 0, sharp: 0, chin: 0, face: 0, top: 0, high: 0, ...rc.p}, style = {shape: 'Gốc', sex: 'Gốc', ...rc.style};
  const scaleAt = y => {
    const w = widthAt(y); let s = 1;
    if (SHAPE[style.shape] && w > 0) { const t = widthAt(LV[0]) * at(SHAPE[style.shape], y); s = 1 + (Math.min(1.8, Math.max(.55, t / w)) - 1) * (rc.amt ?? .8); }
    if (SEX[style.sex]) s *= at(SEX[style.sex], y);
    return 1 + (s - 1) * (1 - sm(-.1, .45, y));
  };
  const neck = neckInfo(meshes, box, c, h, rc.neckCut, rc.neckR, rc.neckExt);
  for (const m of meshes) {
    const p = m.mesh.geometry.attributes.position, d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const j = i * 3, x = m.world[j] - c.x, y = (m.world[j + 1] - c.y) / h.y, z = (m.world[j + 2] - c.z) / h.z;
      const k = (.4 + .6 * sm(-.4, .5, z)) * sm(-1.25, -1, y) * (neckZ === null ? 1 : 1 - (1 - sm(-.05, .3, (m.world[j + 2] - neckZ) / h.z)) * sm(-.35, -.7, y));
      const core = Math.sign(x) * Math.min(Math.abs(x), widthAt(y) || Math.abs(x));
      const dx = k * core * (scaleAt(y) - 1 + P.jaw * .15 * g(y, -.62, .26) + P.cheek * .13 * g(y, -.3, .28) + P.fore * .15 * g(y, .5, .35) - P.sharp * (P.sharp < 0 ? .38 : .22) * g(y, -.87, .25));
      const dy = k * h.y * (P.face * .14 * y - P.chin * .18 * sm(-.4, -.9, y) + Math.max(0, -P.sharp) * .06 * g(y, -1, .14) * g(x / h.y, 0, .22));
      const u = Math.max(0, y - .15), lift = P.high * .3 * h.y * u * u / (u + .2);   // trán cao / thấp
      const t = Math.max(0, y - .1), tt = P.top * sm(0, .6, t);   // thu phần trên tai
      d.set(dx - tt * .18 * x + m.drag[j], dy + lift - P.top * .4 * h.y * t * t / (t + .2) + m.drag[j + 1], m.drag[j + 2] - tt * .18 * z * h.z).applyMatrix3(m.inv);
      p.setXYZ(i, m.orig[j] + d.x, m.orig[j + 1] + d.y, m.orig[j + 2] + d.z);
    }
    p.needsUpdate = true; m.mesh.geometry.computeBoundingBox(); m.mesh.geometry.computeBoundingSphere();
  }
  if (neck) {
    obj.userData.fitBox = new THREE.Box3().setFromObject(obj);
    for (const m of meshes) { const g = m.mesh.geometry; cutNeck(g.attributes.position, m, neck); g.computeBoundingBox(); g.computeBoundingSphere(); }
  }
  if (image) {
    const canvas = composeFace(image), tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const w = 1.9 * widthAt(-.2) / h.y * (rc.fsize ?? 1), ht = w * canvas.height / canvas.width;
    for (const n of rc.on || []) {
      const m = meshes[n]; if (!m) continue;
      m.mesh.userData.face = {gap: rc.gap || 0, at: rc.gapAt || .6};   // skin-kit đọc để giãn ảnh biểu cảm giống hệt
      m.mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(faceUV(m.world, c, h, w, ht, rc.fpos ?? -.15), 2));
      const made = [].concat(m.mesh.material).map(a => { const b = a.clone(); if ('map' in b) { b.map = tex; b.color?.set(0xffffff); b.vertexColors = false; } return b; });
      m.mesh.material = Array.isArray(m.mesh.material) ? made : made[0];
    }
  }
  return obj;
}

export const decodeRecipe = buf => JSON.parse(new TextDecoder().decode(buf));

/** Thay cho M.parseModel ở Custom / Studio: file thường parse như cũ, "headjson" thì dựng lại đầu. */
const bitmap = async path => createImageBitmap(new Blob([await K.fetchRepoBytes(path)]));

/** head = thông số lưu ngay trong món đồ của nhân vật (p.head). */
export async function parseItem(ext, buf, head) {
  if (ext !== RECIPE_EXT) {
    const obj = await M.parseModel(ext, buf);
    return head ? applyRecipe(obj, head, await bitmap(head.image)) : obj;
  }
  const rc = decodeRecipe(buf);
  const obj = await M.parseModel(rc.base.ext, await K.fetchRepoBytes(rc.base.path));
  const image = await createImageBitmap(new Blob([await K.fetchRepoBytes(rc.image)]));
  return applyRecipe(obj, rc, image);
}
