import * as THREE from 'three';

/**
 * Collider = CHÍNH MESH THÂN của nhân vật (thay cho các capsule đùi / hông / tay xấp xỉ của bản cũ).
 *
 * Cách làm:
 *  - Lấy mọi SkinnedMesh của nhân vật (không phải đồ mặc), kể cả mesh đang bị ẩn vì bị áo che.
 *  - Chọn ~9.000 đỉnh rải đều trên bề mặt (mỗi ô ~1,5 cm một đỉnh) kèm pháp tuyến + trọng số xương.
 *  - Mỗi khung hình: skin các đỉnh mẫu này theo xương hiện tại (rất nhẹ, không đụng tới GPU / geometry),
 *    xếp vào lưới băm không gian → hỏi "điểm này cách mặt thân bao xa, về phía nào" trong O(1).
 *  - Cũng dựng sẵn một bản mẫu ở DÁNG GỐC (rest) để biết trang phục vốn cách thân bao xa ở pose gốc:
 *    đồ ôm sát không bị đẩy phồng, đồ rộng được giữ cách thân một lớp mỏng, và không món nào được lún sâu hơn dáng gốc.
 * Sửa Body Shape (đổi đỉnh trực tiếp) được nhận ra qua version của attribute → tự dựng lại sau 0,25 s.
 */
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const SKIP_NAME = /eye|lash|brow|hair|teeth|tooth|tongue|cornea|iris|pupil/i;   // mắt, lông mi, tóc… không phải "thịt"
const SPACING = 0.015;      // khoảng cách mẫu trên bề mặt (mét)
const MAX_SAMPLES = 9000;
const REACH = 0.06;         // bán kính tìm mặt thân gần nhất (mét): sâu hơn mức này coi như không xét
const TS = 1 << 15;

const LEG_ONLY = true;          // true = VẢI trang phục chỉ va chạm với CHÂN (đùi, cẳng, bàn chân); thân / tay / đầu / bàn tay bị bỏ qua. Tóc / đuôi không đổi. false = hành vi cũ
const PELVIS_TOO = true;        // true = tính cả xương hông (mông / xương chậu) vào vùng chân, để váy không bị lún vào mông và không có mép cắt cụt ở đùi trên
const LEG_NAME = /up_?per_?leg|thigh|calf|shin|knee|leg|foot|toe/i;   // dự phòng theo tên xương nếu không suy được từ xương hông → bàn chân
const SKIP_HAND_OFF = false;   // true = vải lại va chạm với cả bàn tay (hành vi cũ)
const OUTFIT_SKIP_SLOT = /^(head|hair|hairFront|hairBack|hairSide|tail|hat|mask|ear)$/;   // tóc / đuôi là thứ đang va chạm; đầu, mũ, mặt nạ, hoa tai nằm ở đầu — không dùng làm collider
const isPieceMesh = m => { for (let o = m; o; o = o.parent) if ((o.userData && o.userData.pieceUid) || /^holder_/.test(o.name || '')) return true; return false; };

/** Lưới băm không gian: ô vuông cạnh = bán kính tìm kiếm nên chỉ cần xét 27 ô quanh điểm hỏi. */
class Hash {
  constructor() { this.head = new Int32Array(TS); this.next = new Int32Array(0); this.cell = 1; this.n = 0; }
  static key(ix, iy, iz) { return ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & (TS - 1); }
  build(pos, n, cell, skip) {
    this.cell = cell; this.n = n;
    if (this.next.length < n) this.next = new Int32Array(n);
    this.head.fill(-1);
    const inv = 1 / cell;
    for (let i = 0; i < n; i++) {
      if (skip && skip[i]) continue;
      const h = Hash.key(Math.floor(pos[3 * i] * inv), Math.floor(pos[3 * i + 1] * inv), Math.floor(pos[3 * i + 2] * inv));
      this.next[i] = this.head[h]; this.head[h] = i;
    }
  }
  /** Mẫu gần (x,y,z) nhất trong bán kính `cell`; −1 nếu không có. */
  nearest(pos, x, y, z) {
    if (!this.n) return -1;
    const inv = 1 / this.cell, cx = Math.floor(x * inv), cy = Math.floor(y * inv), cz = Math.floor(z * inv), head = this.head, next = this.next;
    let best = -1, bd = this.cell * this.cell;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (let s = head[Hash.key(cx + dx, cy + dy, cz + dz)]; s >= 0; s = next[s]) {
        const ex = pos[3 * s] - x, ey = pos[3 * s + 1] - y, ez = pos[3 * s + 2] - z, d2 = ex * ex + ey * ey + ez * ez;
        if (d2 < bd) { bd = d2; best = s; }
      }
    }
    return best;
  }
  /** Như nearest nhưng NỘI SUY: khoảng cách có dấu + pháp tuyến lấy trung bình có trọng số (Gauss, s2 = σ²) của các mẫu quanh điểm hỏi, chỉ tính mẫu cùng phía với mẫu gần nhất (cos > 0,35)
   *  → pháp tuyến / khoảng cách đổi liên tục khi tóc trượt trên mặt (không nhảy giữa các mẫu cách nhau ~1,5 cm). Ghi out = [d, nx, ny, nz]; trả mẫu gần nhất (−1 nếu không có). */
  smooth(pos, nrm, x, y, z, s2, out) {
    const near = this.nearest(pos, x, y, z);
    if (near < 0) return -1;
    const n0x = nrm[3 * near], n0y = nrm[3 * near + 1], n0z = nrm[3 * near + 2];
    const e0x = pos[3 * near] - x, e0y = pos[3 * near + 1] - y, e0z = pos[3 * near + 2] - z, bd = e0x * e0x + e0y * e0y + e0z * e0z;
    const inv = 1 / this.cell, cx = Math.floor(x * inv), cy = Math.floor(y * inv), cz = Math.floor(z * inv), head = this.head, next = this.next, c2 = this.cell * this.cell, cut = 9 * s2, k = -0.5 / s2;
    let sw = 0, sd = 0, sx = 0, sy = 0, sz = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (let s = head[Hash.key(cx + dx, cy + dy, cz + dz)]; s >= 0; s = next[s]) {
        const ex = pos[3 * s] - x, ey = pos[3 * s + 1] - y, ez = pos[3 * s + 2] - z, d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= c2 || d2 - bd > cut) continue;
        const nx = nrm[3 * s], ny = nrm[3 * s + 1], nz = nrm[3 * s + 2];
        if (nx * n0x + ny * n0y + nz * n0z < 0.35) continue;
        const w = Math.exp((d2 - bd) * k);
        sw += w; sd -= w * (ex * nx + ey * ny + ez * nz); sx += w * nx; sy += w * ny; sz += w * nz;   // (p − s)·n = −e·n
      }
    }
    const l = Math.hypot(sx, sy, sz);
    if (!(sw > 0) || l < 1e-6) { out[0] = -(e0x * n0x + e0y * n0y + e0z * n0z); out[1] = n0x; out[2] = n0y; out[3] = n0z; return near; }
    out[0] = sd / sw; out[1] = sx / l; out[2] = sy / l; out[3] = sz / l;
    return near;
  }
}

export class BodyCollider {
  constructor(rig) {
    this.rig = rig; this.ok = false; this.hasRest = false; this.version = 0;
    this.sets = []; this.n = 0; this.sig = ''; this.frame = -1; this.dirtyAt = 0;
    this.wp = new Float32Array(0); this.wn = new Float32Array(0);   // vị trí / pháp tuyến thế giới (cập nhật mỗi khung)
    this.rp = null; this.rn = null; this.restUpm = 1;               // mẫu ở dáng gốc (hệ toạ độ rig.rest)
    this.hash = new Hash(); this.hashNH = new Hash(); this.rhash = new Hash(); this.rhashNH = new Hash(); this.isHead = new Uint8Array(0);   // hashNH: lưới không có mẫu thuộc đầu (tóc / đuôi không va chạm với đầu)
    this.hit = -1; this.nx = 0; this.ny = 1; this.nz = 0;          // kết quả của probe() gần nhất
    this._sm = new Float64Array(4); this.upm = 1;                   // đệm cho contact() (nội suy mượt); upm = đơn vị thế giới / mét của khung gần nhất
    this.build();
  }
  collect() {
    const out = [];
    this.rig.model.traverse(o => {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry || isPieceMesh(o)) return;
      const g = o.geometry.attributes;
      if (!g.position || !g.skinIndex || !g.skinWeight) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (SKIP_NAME.test(o.name || '') || mats.some(m => m && SKIP_NAME.test(m.name || ''))) return;
      out.push(o);
    });
    return out;
  }
  /** Đồ MẶC dạng skin (áo, váy, quần…) — chỉ tóc / đuôi dùng (xem hashNH): tóc rủ lên áo không còn lọt vào trong vải. Đồ không skin (gắn cứng vào 1 xương) chưa xét. */
  collectOutfit() {
    const out = [];
    this.rig.model.traverse(o => {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry || !isPieceMesh(o) || !o.visible) return;
      if (OUTFIT_SKIP_SLOT.test((o.userData && o.userData.pieceSlot) || '')) return;
      const g = o.geometry.attributes;
      if (!g.position || !g.skinIndex || !g.skinWeight) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (SKIP_NAME.test(o.name || '') || mats.some(m => m && SKIP_NAME.test(m.name || ''))) return;
      out.push(o);
    });
    return out;
  }
  osigWant() { return this.osig; }
  signature(ms) { return ms.map(m => m.geometry.uuid + ':' + m.geometry.attributes.position.count + ':' + m.geometry.attributes.position.version).join('|'); }
  build() {
    const ms = this.collect(), os = ms.length ? this.collectOutfit() : [];
    this.sig = this.signature(ms); this.osig = this.signature(os);
    this.sets = []; this.ok = false; this.hasRest = false; this.n = 0; this.version++;
    if (!ms.length) return;
    const tmp = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    const bindPos = (mesh, bone) => { const i = bone ? mesh.skeleton.bones.indexOf(bone) : -1; if (i < 0 || !mesh.skeleton.boneInverses[i]) return null; tmp.copy(mesh.skeleton.boneInverses[i]).invert(); return new THREE.Vector3().setFromMatrixPosition(tmp); };
    const rig = this.rig, boneHead = rig.bone('head'), boneFoot = rig.bone('lFoot') || rig.bone('rFoot'), boneHips = rig.bone('hips') || rig.bone('spine');
    // 1) đỉnh ở không gian bind + pháp tuyến của từng mesh; bpm = đơn vị bind / mét (đầu ↔ cổ chân ≈ 1,5 m)
    const data = [];
    let bpm = 0, ref = null;
    for (const mesh of ms.concat(os)) {
      const outfit = os.includes(mesh);
      const pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal, sw = mesh.geometry.attributes.skinWeight, cnt = pos.count;
      const bp = new Float32Array(3 * cnt), bn = new Float32Array(3 * cnt);
      nm.getNormalMatrix(mesh.bindMatrix);
      for (let k = 0; k < cnt; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(mesh.bindMatrix); bp[3 * k] = v.x; bp[3 * k + 1] = v.y; bp[3 * k + 2] = v.z;
        if (nor) { v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); bn[3 * k] = v.x; bn[3 * k + 1] = v.y; bn[3 * k + 2] = v.z; }
      }
      if (!nor) this.faceNormals(mesh.geometry, bp, bn);
      const h = bindPos(mesh, boneHead), f = bindPos(mesh, boneFoot);
      if (!outfit && !bpm && h && f && h.distanceTo(f) > 1e-4) { bpm = h.distanceTo(f) / 1.5; ref = mesh; }
      data.push({mesh, bp, bn, sw, cnt, outfit});
    }
    if (!bpm) {   // không có đầu / chân trong xương: ước theo chiều cao hộp bao
      let lo = Infinity, hi = -Infinity;
      for (const d of data) for (let k = 1; k < d.bp.length; k += 3) { if (d.bp[k] < lo) lo = d.bp[k]; if (d.bp[k] > hi) hi = d.bp[k]; }
      bpm = hi > lo ? (hi - lo) / 1.7 : 1;
    }
    // đồ mặc phải cùng hệ toạ độ bind với thân (cùng armature, cùng pose gốc): xương hông lệch xa → bỏ món đó (đo sai còn tệ hơn không đo)
    if (ref && os.length) {
      const aB = bindPos(ref, boneHips);
      for (let i = data.length - 1; i >= 0; i--) {
        const d = data[i]; if (!d.outfit) continue;
        const a = aB && bindPos(d.mesh, boneHips);
        if (!a || a.distanceTo(aB) > 0.03 * bpm) data.splice(i, 1);
      }
    }
    // 2) chọn đỉnh rải đều: mỗi ô SPACING chỉ giữ 1 đỉnh, pháp tuyến = trung bình các đỉnh trong ô; quá nhiều thì tăng ô
    let sp = SPACING * bpm, picked = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      picked = this.decimate(data, sp);
      if (picked.total <= MAX_SAMPLES) break;
      sp *= 1.25;
    }
    for (const d of data) {
      const pk = picked.per.get(d); if (!pk || !pk.idx.length) continue;
      const n = pk.idx.length, si = d.mesh.geometry.attributes.skinIndex, sw = d.sw;
      const s = {mesh: d.mesh, outfit: !!d.outfit, n, off: this.n, bp: new Float32Array(3 * n), bn: new Float32Array(3 * n), bi: new Uint16Array(4 * n), bw: new Float32Array(4 * n), nb: d.mesh.skeleton.bones.length, outer: new THREE.Matrix4()};
      s.mats = new Float32Array(16 * s.nb);
      for (let q = 0; q < n; q++) {
        const k = pk.idx[q];
        s.bp[3 * q] = d.bp[3 * k]; s.bp[3 * q + 1] = d.bp[3 * k + 1]; s.bp[3 * q + 2] = d.bp[3 * k + 2];
        const nx = pk.nx[q], ny = pk.ny[q], nz = pk.nz[q], l = Math.hypot(nx, ny, nz) || 1;
        s.bn[3 * q] = nx / l; s.bn[3 * q + 1] = ny / l; s.bn[3 * q + 2] = nz / l;
        const ws = [sw.getX(k), sw.getY(k), sw.getZ(k), sw.getW(k)], is = [si.getX(k), si.getY(k), si.getZ(k), si.getW(k)];
        let tot = ws[0] + ws[1] + ws[2] + ws[3]; if (tot < 1e-6) tot = 1;
        for (let c = 0; c < 4; c++) { s.bi[4 * q + c] = Math.min(is[c], s.nb - 1); s.bw[4 * q + c] = ws[c] / tot; }
      }
      this.sets.push(s); this.n += n;
    }
    if (!this.n) { this.sets = []; return; }
    this.wp = new Float32Array(3 * this.n); this.wn = new Float32Array(3 * this.n);
    // mẫu thuộc ĐẦU (xương đầu và mọi xương con của nó): tóc / đuôi bỏ qua vì tóc vốn ôm da đầu — chạm vào đầu là tóc bị đẩy lệch
    this.isHead = new Uint8Array(this.n); this.isOutfit = new Uint8Array(this.n);
    for (const st of this.sets) if (st.outfit) this.isOutfit.fill(1, st.off, st.off + st.n);
    for (const st of this.sets) {
      const bones = st.mesh.skeleton.bones, hb = boneHead, flag = bones.map(b => { for (let o = b; o; o = o.parent) if (o === hb) return 1; return 0; });
      for (let q = 0; q < st.n; q++) { let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (st.bw[4 * q + c] > bw) { bw = st.bw[4 * q + c]; bi = st.bi[4 * q + c]; } this.isHead[st.off + q] = hb ? flag[bi] : 0; }
    }
    // mẫu thuộc BÀN TAY (xương bàn tay + xương ngón): vải / váy bỏ qua. Bàn tay + ngón rất mỏng nên mặt "trong / ngoài" của pháp tuyến không đáng tin: hạt váy lọt ra sau ngón tay bị coi là "đang ở trong" rồi bị đẩy XUYÊN qua tay về phía mặt trước → váy rung và bị hút dính vào tay như nam châm.
    // Cẳng tay / thân vẫn va chạm bình thường (đủ dày). Tóc / đuôi giữ nguyên (dùng mặt nạ isHead riêng).
    this.isHand = new Uint8Array(this.n); this.isCloth = new Uint8Array(this.n);
    const hands = [this.rig.bone('lHand'), this.rig.bone('rHand')].filter(Boolean);
    if (hands.length && !SKIP_HAND_OFF) for (const st of this.sets) {
      const bones = st.mesh.skeleton.bones, flag = bones.map(b => { for (let o = b; o; o = o.parent) if (hands.includes(o)) return 1; return 0; });
      for (let q = 0; q < st.n; q++) { let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (st.bw[4 * q + c] > bw) { bw = st.bw[4 * q + c]; bi = st.bi[4 * q + c]; } this.isHand[st.off + q] = flag[bi]; }
    }
    for (let i = 0; i < this.n; i++) this.isCloth[i] = this.isOutfit[i] | this.isHand[i];
    // CHỈ CHÂN (chỉ áp dụng cho VẢI trang phục): mẫu thân mà xương chủ đạo KHÔNG thuộc chân thì vải bỏ qua. Tóc / đuôi giữ nguyên như cũ (hashNH).
    if (LEG_ONLY) {
      const legRoots = new Set();
      for (const f of [this.rig.bone('lFoot'), this.rig.bone('rFoot')]) {   // leo từ bàn chân lên tới xương ngay dưới hông = gốc đùi
        const chain = []; for (let o = f; o; o = o.parent) { if (o === boneHips) break; chain.push(o); }
        if (chain.length && chain[chain.length - 1].parent === boneHips) legRoots.add(chain[chain.length - 1]);
      }
      let legN = 0;
      for (const st of this.sets) {
        if (st.outfit) continue;
        const bones = st.mesh.skeleton.bones, flag = bones.map(b => { if (PELVIS_TOO && b === boneHips) return 1; for (let o = b; o; o = o.parent) { if (o === boneHips) return 0; if (legRoots.has(o)) return 1; } return LEG_NAME.test(b.name || '') ? 1 : 0; });
        for (let q = 0; q < st.n; q++) {
          let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (st.bw[4 * q + c] > bw) { bw = st.bw[4 * q + c]; bi = st.bi[4 * q + c]; }
          if (flag[bi]) legN++; else this.isCloth[st.off + q] = 1;
        }
      }
      if (!legN) { console.warn('[body-collider] không tìm thấy xương chân → tắt LEG_ONLY cho lần dựng này'); for (let i = 0; i < this.n; i++) this.isCloth[i] = this.isOutfit[i] | this.isHand[i]; }
    }
    this.ok = true;
    // 3) bản ở dáng gốc (hệ toạ độ rig.rest): đồng dạng bind → rest, neo ở xương hông
    try { this.buildRest(bindPos, ref || ms[0], bpm, boneHead, boneFoot, boneHips); } catch (e) { console.warn('[body-collider] rest', e); this.hasRest = false; }
  }
  faceNormals(geo, bp, bn) {
    const idx = geo.index, cnt = bp.length / 3, tri = idx ? idx.count / 3 : cnt / 3;
    for (let t = 0; t < tri; t++) {
      const a = idx ? idx.getX(3 * t) : 3 * t, b = idx ? idx.getX(3 * t + 1) : 3 * t + 1, c = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      const ux = bp[3 * b] - bp[3 * a], uy = bp[3 * b + 1] - bp[3 * a + 1], uz = bp[3 * b + 2] - bp[3 * a + 2];
      const wx = bp[3 * c] - bp[3 * a], wy = bp[3 * c + 1] - bp[3 * a + 1], wz = bp[3 * c + 2] - bp[3 * a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const i of [a, b, c]) { bn[3 * i] += nx; bn[3 * i + 1] += ny; bn[3 * i + 2] += nz; }
    }
    for (let i = 0; i < cnt; i++) { const l = Math.hypot(bn[3 * i], bn[3 * i + 1], bn[3 * i + 2]) || 1; bn[3 * i] /= l; bn[3 * i + 1] /= l; bn[3 * i + 2] /= l; }
  }
  decimate(data, sp) {
    const per = new Map(); let total = 0;
    const inv = 1 / sp;
    for (const d of data) {
      const cell = new Map(), pk = {idx: [], nx: [], ny: [], nz: []};
      for (let k = 0; k < d.cnt; k++) {
        if (d.sw.getX(k) + d.sw.getY(k) + d.sw.getZ(k) + d.sw.getW(k) < 0.01) continue;   // đỉnh không skin: bỏ
        const ix = Math.floor(d.bp[3 * k] * inv) + 2048, iy = Math.floor(d.bp[3 * k + 1] * inv) + 2048, iz = Math.floor(d.bp[3 * k + 2] * inv) + 2048;
        const key = ix + 4096 * (iy + 4096 * iz);
        let q = cell.get(key);
        if (q === undefined) { q = pk.idx.length; cell.set(key, q); pk.idx.push(k); pk.nx.push(0); pk.ny.push(0); pk.nz.push(0); }
        pk.nx[q] += d.bn[3 * k]; pk.ny[q] += d.bn[3 * k + 1]; pk.nz[q] += d.bn[3 * k + 2];
      }
      per.set(d, pk); total += pk.idx.length;
    }
    return {per, total};
  }
  buildRest(bindPos, refMesh, bpm, boneHead, boneFoot, boneHips) {
    const rest = this.rig.rest, rig = this.rig;
    if (!rest || !boneHead || !boneFoot || !boneHips || !rest.get(boneHead) || !rest.get(boneFoot) || !rest.get(boneHips)) return;
    const hB = bindPos(refMesh, boneHead), fB = bindPos(refMesh, boneFoot), aB = bindPos(refMesh, boneHips);
    if (!hB || !fB || !aB) return;
    const hR = rest.get(boneHead).pos, fR = rest.get(boneFoot).pos, aR = rest.get(boneHips).pos;
    const dB = hB.distanceTo(fB), dR = hR.distanceTo(fR);
    if (!(dB > 1e-4) || !(dR > 1e-4)) return;
    const k = dR / dB, rp = new Float32Array(3 * this.n), rn = new Float32Array(3 * this.n);
    for (const s of this.sets) for (let q = 0; q < s.n; q++) {
      const o = 3 * (s.off + q);
      rp[o] = aR.x + k * (s.bp[3 * q] - aB.x); rp[o + 1] = aR.y + k * (s.bp[3 * q + 1] - aB.y); rp[o + 2] = aR.z + k * (s.bp[3 * q + 2] - aB.z);
      rn[o] = s.bn[3 * q]; rn[o + 1] = s.bn[3 * q + 1]; rn[o + 2] = s.bn[3 * q + 2];
    }
    this.rp = rp; this.rn = rn; this.restUpm = dR / 1.5;
    this.rhash.build(rp, this.n, REACH * this.restUpm, this.isCloth);   // lưới thường: chỉ thân (váy / vải không va chạm với áo)
    this.restNH = true;
    // kiểm tra phép đổi bind → rest: xương hông / thân / đầu phải nằm TRONG thân. Lệch hệ toạ độ thì bỏ bản rest (vải quay về cách đo ở khung đầu tiên)
    let good = 0;
    const chk = new Hash(); chk.build(rp, this.n, REACH * this.restUpm, null);   // lưới đủ mọi mẫu (lưới rhash có thể đã bỏ thân / đầu)
    for (const b of [boneHips, rig.bone('spine1') || rig.bone('spine'), boneHead]) {
      const r = b && rest.get(b); if (!r) continue;
      const s = chk.nearest(rp, r.pos.x, r.pos.y, r.pos.z);
      const d = s < 0 ? Infinity : (r.pos.x - rp[3 * s]) * rn[3 * s] + (r.pos.y - rp[3 * s + 1]) * rn[3 * s + 1] + (r.pos.z - rp[3 * s + 2]) * rn[3 * s + 2];
      if (Number.isFinite(d) && d < 0.02 * this.restUpm) good++;
    }
    this.hasRest = good >= 2;
    if (!this.hasRest) console.warn('[body-collider] không khớp dáng gốc với mesh thân → dùng khoảng cách đo ở khung đầu');
  }
  /** Cập nhật mẫu thân theo xương hiện tại. Mỗi khung chỉ làm một lần (nhiều món đồ dùng chung). uPM = đơn vị thế giới / mét. */
  update(uPM, frame) {
    if (this.frame === frame && this.ok) return true;
    this.frame = frame; this.upm = uPM || 1;
    if (this.ok) {   // Body Shape vừa sửa đỉnh? → dựng lại khi hết kéo 0,25 s
      const now = performance.now(), dirty = this.sets.some(s => s.mesh.geometry.attributes.position.version !== s.ver && s.ver !== undefined);
      for (const s of this.sets) if (s.ver === undefined) s.ver = s.mesh.geometry.attributes.position.version;
      if (dirty) { if (!this.dirtyAt) this.dirtyAt = now || 1; }
      if (this.dirtyAt && now - this.dirtyAt > 250) { this.dirtyAt = 0; this.build(); for (const s of this.sets) s.ver = s.mesh.geometry.attributes.position.version; }
      else if (!this.dirtyAt && now - (this.osigAt || 0) > 250) {   // mặc / cởi / ẩn đồ → dựng lại collider (4 lần/giây là đủ)
        this.osigAt = now;
        if (this.signature(this.collectOutfit()) !== this.osigWant()) { this.build(); for (const s of this.sets) s.ver = s.mesh.geometry.attributes.position.version; }
      }
    }
    if (!this.ok) return false;
    const m = new THREE.Matrix4(), wp = this.wp, wn = this.wn;
    for (const s of this.sets) {
      const sk = s.mesh.skeleton, mesh = s.mesh;
      for (let b = 0; b < s.nb; b++) { const bone = sk.bones[b], bi = sk.boneInverses[b]; if (!bone || !bi) { m.identity(); } else m.multiplyMatrices(bone.matrixWorld, bi); m.toArray(s.mats, 16 * b); }
      s.outer.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
      const O = s.outer.elements, M = s.mats;
      for (let q = 0; q < s.n; q++) {
        const px = s.bp[3 * q], py = s.bp[3 * q + 1], pz = s.bp[3 * q + 2], nx = s.bn[3 * q], ny = s.bn[3 * q + 1], nz = s.bn[3 * q + 2];
        let sx = 0, sy = 0, sz = 0, tx = 0, ty = 0, tz = 0;
        for (let c = 0; c < 4; c++) {
          const w = s.bw[4 * q + c]; if (w <= 0) continue;
          const o = 16 * s.bi[4 * q + c];
          sx += w * (M[o] * px + M[o + 4] * py + M[o + 8] * pz + M[o + 12]);
          sy += w * (M[o + 1] * px + M[o + 5] * py + M[o + 9] * pz + M[o + 13]);
          sz += w * (M[o + 2] * px + M[o + 6] * py + M[o + 10] * pz + M[o + 14]);
          tx += w * (M[o] * nx + M[o + 4] * ny + M[o + 8] * nz);
          ty += w * (M[o + 1] * nx + M[o + 5] * ny + M[o + 9] * nz);
          tz += w * (M[o + 2] * nx + M[o + 6] * ny + M[o + 10] * nz);
        }
        const i = 3 * (s.off + q);
        wp[i] = O[0] * sx + O[4] * sy + O[8] * sz + O[12]; wp[i + 1] = O[1] * sx + O[5] * sy + O[9] * sz + O[13]; wp[i + 2] = O[2] * sx + O[6] * sy + O[10] * sz + O[14];
        const ax = O[0] * tx + O[4] * ty + O[8] * tz, ay = O[1] * tx + O[5] * ty + O[9] * tz, az = O[2] * tx + O[6] * ty + O[10] * tz, l = Math.hypot(ax, ay, az) || 1;
        wn[i] = ax / l; wn[i + 1] = ay / l; wn[i + 2] = az / l;
      }
    }
    this.hash.build(wp, this.n, REACH * uPM, this.isCloth);   // vải: chỉ thân
    this.hashNH.build(wp, this.n, REACH * uPM, this.isHead);   // tóc / đuôi: thân (không đầu) + đồ mặc
    return true;
  }
  /** Khoảng cách CÓ DẤU từ (x,y,z) tới mặt thân gần nhất (dương = bên ngoài, âm = đã lọt vào trong). Infinity nếu không có mặt thân nào trong ~6 cm.
   *  Pháp tuyến của mẫu gần nhất để ở this.nx/ny/nz, chỉ số mẫu ở this.hit. */
  probe(x, y, z, noHead) {
    const s = (noHead ? this.hashNH : this.hash).nearest(this.wp, x, y, z);
    this.hit = s;
    if (s < 0) return Infinity;
    const wn = this.wn, wp = this.wp;
    this.nx = wn[3 * s]; this.ny = wn[3 * s + 1]; this.nz = wn[3 * s + 2];
    return (x - wp[3 * s]) * this.nx + (y - wp[3 * s + 1]) * this.ny + (z - wp[3 * s + 2]) * this.nz;
  }
  /** Nếu v cách mặt thân gần hơn `req` thì đẩy ra theo pháp tuyến đúng tới `req`. Trả về true nếu có đẩy. req âm = cho phép lún tới độ sâu đó. */
  pushVec(v, req, maxPush = Infinity, noHead = false) {
    const d = this.probe(v.x, v.y, v.z, noHead);
    if (this.hit < 0 || !(d < req)) return false;
    const k = Math.min(req - d, maxPush);   // giới hạn mỗi lần đẩy: lệch đo đạc cũng không hất vải / tóc đi xa
    v.x += this.nx * k; v.y += this.ny * k; v.z += this.nz * k;
    return true;
  }
  /** Như pushVec nhưng đo bằng contact() (nội suy mượt): khoảng cách + pháp tuyến đổi LIÊN TỤC khi vải trượt trên mặt thân → không còn rung lên xuống ở ranh giới giữa hai mẫu.
   *  Dùng với khoảng cách gốc đo bằng restContact (cùng cách nội suy). Pháp tuyến để ở this.nx/ny/nz. */
  pushSmooth(v, req, maxPush = Infinity, noHead = false) {
    const d = this.contact(v.x, v.y, v.z, noHead);
    if (this.hit < 0 || !(d < req)) return false;
    const k = Math.min(req - d, maxPush);
    v.x += this.nx * k; v.y += this.ny * k; v.z += this.nz * k;
    return true;
  }
  /** Như probe nhưng NỘI SUY MƯỢT giữa các mẫu lân cận (σ ≈ 1/6 bán kính tìm = 1 cm): khoảng cách + pháp tuyến đổi liên tục khi tóc trượt / dội trên mặt thân hoặc áo.
   *  Pháp tuyến (đã chuẩn hoá) để ở this.nx/ny/nz, mẫu gần nhất ở this.hit. Infinity nếu không có mặt nào trong ~6 cm. */
  contact(x, y, z, noHead) {
    const h = noHead ? this.hashNH : this.hash, sg = h.cell / 6, o = this._sm;
    const s = h.smooth(this.wp, this.wn, x, y, z, sg * sg, o);
    this.hit = s;
    if (s < 0) return Infinity;
    this.nx = o[1]; this.ny = o[2]; this.nz = o[3];
    return o[0];
  }
  /** Như contact nhưng ở DÁNG GỐC (cùng cách nội suy để khoảng cách gốc và khoảng cách hiện tại so được với nhau). Infinity nếu không đo được. */
  restContact(x, y, z, noHead) {
    if (!this.hasRest || !this.rp) return Infinity;
    if (noHead && this.restNH) { this.rhashNH.build(this.rp, this.n, REACH * this.restUpm, this.isHead); this.restNH = false; }
    const h = noHead ? this.rhashNH : this.rhash, sg = h.cell / 6;
    const s = h.smooth(this.rp, this.rn, x, y, z, sg * sg, this._sm);
    return s < 0 ? Infinity : this._sm[0];
  }
  /** Như probe nhưng ở DÁNG GỐC (hệ toạ độ rig.rest, đơn vị rest). Infinity nếu không đo được. */
  restProbe(x, y, z, noHead) { return this.hasRest ? this.restProbeRaw(x, y, z, noHead) : Infinity; }
  restProbeRaw(x, y, z, noHead) {
    if (!this.rp) return Infinity;
    if (noHead && this.restNH) { this.rhashNH.build(this.rp, this.n, REACH * this.restUpm, this.isHead); this.restNH = false; }   // dựng lưới rest không đầu một lần khi cần
    const s = (noHead ? this.rhashNH : this.rhash).nearest(this.rp, x, y, z);
    if (s < 0) return Infinity;
    return (x - this.rp[3 * s]) * this.rn[3 * s] + (y - this.rp[3 * s + 1]) * this.rn[3 * s + 1] + (z - this.rp[3 * s + 2]) * this.rn[3 * s + 2];
  }
}

const CACHE = new WeakMap();
/** Mỗi nhân vật (rig) dùng chung một collider. */
export function getBodyCollider(rig) {
  let c = CACHE.get(rig);
  if (!c) { c = new BodyCollider(rig); CACHE.set(rig, c); }
  return c;
}
