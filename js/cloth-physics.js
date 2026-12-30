import * as THREE from 'three';
console.info('[cloth-physics] build phys15 (chạm thật cho MỌI trang phục: pháp tuyến nội suy mượt, giảm tốc trước khi chạm, trượt dọc bề mặt, dừng hẳn khi gần đứng yên, chỉ dội rất nhẹ)');
import {getBodyCollider} from './body-collider.js?v=col6';
import {STRAND_K, rootRange, makeStrand, setStiffness, resetStrand, refreshLen, substep, strandQuats, fitStrand, contactResolve, strandRods, CONTACT_DEFAULT} from './strand-core.js?v=phys15';

/**
 * Vật lý vải / tóc / đuôi cho đồ mặc (chạy trên CPU, rất nhẹ, hiển thị bằng vertex shader):
 *  - Đồ CỨNG (không skin: váy, áo choàng, khăn, mũ…): lưới hạt hình trụ 16×6 bám vào eo/khớp, mô phỏng Verlet
 *    (lò xo về dáng gốc + ràng buộc khoảng cách + va chạm với MESH THÂN nhân vật). Độ lệch của các hạt được nội suy lên toàn bộ
 *    đỉnh của mesh trong vertex shader → mesh triệu đỉnh vẫn mượt.
 *  - Đồ SKIN có xương riêng (vạt váy, dây, đuôi áo…): spring-bone (kiểu VRM) trên chính các xương đó.
 *  - Đồ SKIN không có xương riêng: chưa có gì để mô phỏng (cần thêm xương vạt trong Blender).
 *  - TÓC / ĐUÔI / DẢI (danh mục hair, tail hoặc chọn kiểu "Chuỗi"): đồ CỨNG được uốn theo một chuỗi 10 hạt chạy dọc trục dài của mesh
 *    (gốc ghim vào xương, ngọn mềm dần, giữ độ dài, va chạm với mesh thân, có thể vẫy tự nhiên). Vertex shader xoay + dời từng đỉnh
 *    theo hạt gần nó nên mesh nặng vẫn mượt. Đồ SKIN có xương riêng dùng spring-bone, ngọn mềm hơn gốc.
 * Gọi stepPhysics(dt) mỗi khung hình (sau khi cập nhật animation, trước khi render).
 */
export const CLOTH_N = 16, CLOTH_M = 6;
export const PHYS_DEFAULT = {on: false, stiff: 0.4, weight: 1, drag: 0.12, reach: 0.3, collide: true, body: 1, sway: 0};   // sway = vẫy / bay nhẹ tự nhiên (0 = tắt, 1 = tối đa); body = hệ số nhân độ dày lớp đệm giữa vải và mesh thân (1 = 1,5 cm)
/** Mặc định cho tóc / đuôi / dải: mềm hơn, cản ít hơn, biên độ lớn hơn; sway = vẫy / bay nhẹ tự nhiên (0 = tắt); flip = đảo đầu gốc. */
export const PHYS_STRAND_DEFAULT = {on: false, stiff: 0.3, weight: 1, drag: 0.06, reach: 0.5, collide: true, sway: 0, flip: false, rootFree: 0.45, bounce: 0.1};   // bounce = độ dội khi tóc chạm áo / thân (0 = chạm là dính êm và trượt dọc mặt, 1 = dội tối đa nhưng vẫn nhẹ: hệ số phản xạ thực tế ≤ 0,25); rootFree = độ thoáng vùng gốc (0 = gốc cứng như cũ; ~0,45 cho tóc mái nhúc nhích nhẹ; 1 = thoáng nhất, dễ lộ da đầu)
export const STRAND_SLOTS = new Set(['hair', 'hairFront', 'hairBack', 'hairSide', 'tail']);
const SWAY_HZ = {tail: 1.3, hair: 0.7, hairFront: 0.7, hairBack: 0.7, hairSide: 0.7};
/** Kiểu mô phỏng của một bộ: 'strand' (tóc, đuôi, dải) hoặc 'cloth' (váy, áo choàng). group.phys.mode = 'auto' | 'cloth' | 'strand'. */
export function resolveMode(group) {
  const m = group && group.phys && group.phys.mode;
  if (m === 'cloth' || m === 'strand') return m;
  return group && STRAND_SLOTS.has(group.slot) ? 'strand' : 'cloth';
}
export const physDefaults = group => (resolveMode(group) === 'strand' ? PHYS_STRAND_DEFAULT : PHYS_DEFAULT);

const K_SHAPE = [1, 0.83, 0.44, 0.17, 0.055];   // hệ số lò xo từ sát eo (1) tới gấu váy (0.055)
const GRAV_REST = 0.3;   // trọng lực hiệu dụng: dáng gốc của váy đã là dáng khi treo, nếu cộng đủ trọng lực thì lúc nghỉ gấu váy bị võng xuống khỏi form (võng = g / độ cứng lò xo)
const SMOOTH = 0.22;   // mức làm mịn độ lệch giữa các hạt vải kề nhau mỗi bước (0 = tắt)
const H = 1 / 60, MAX_STEPS = 4, TELEPORT = 0.35;   // bước cố định; quá TELEPORT mét/khung = nhảy cảnh → thả lại
const ACTIVE = new Set();
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const params = p => ({...PHYS_DEFAULT, ...(p || {})});
const V = () => new THREE.Vector3();

/* ---------------- tiện ích dùng chung ---------------- */
function unitsPerMeter(rig) {
  const h = rig.bone('head'), f = rig.bone('lFoot') || rig.bone('rFoot');
  if (!h || !f) return 1;
  const a = V().setFromMatrixPosition(h.matrixWorld), b = V().setFromMatrixPosition(f.matrixWorld);
  const d = a.distanceTo(b);
  return d > 1e-4 ? d / 1.5 : 1;   // đầu ↔ cổ chân ≈ 1,5 m
}
/* ---------------- Va chạm: dùng CHÍNH MESH THÂN nhân vật (js/body-collider.js) ---------------- */
const MARGIN_M = 0.015;   // lớp đệm giữa mặt thân và trang phục (mét), nhân với `body`
const MAX_PUSH_M = 0.03;  // mỗi lần va chạm trong substep chỉ đẩy tối đa 3 cm (êm, không giật)
const HARD_PUSH_M = 0.12; // lượt giải quyết CUỐI mỗi khung: được đẩy tới 12 cm → thân vung nhanh / khung hình thưa (24–30 fps) / khung bị bỏ qua không còn xuyên vải
const HARD_ITERS = 3;
const SLACK_M = 0.002;    // dung sai so với khoảng cách ở dáng gốc: đồ ôm sát không bị đẩy phồng, nhưng cũng không được lún sâu hơn dáng gốc
let FRAME = 0;
/** Collider của nhân vật, đã skin theo xương khung này; null nếu nhân vật không có mesh skin nào. */
function colliderOf(rig, uPM) { const c = getBodyCollider(rig); return c.update(uPM, FRAME) ? c : null; }
/** Gốc của hệ toạ độ `center` ở dáng gốc, trong hệ toạ độ rig.rest (vị trí xương gắn + center.position). null nếu không rõ. */
function restOrigin(rt, rig) { const hb = rt.holder && rt.holder.parent, hp = hb && rig.rest && rig.rest.get(hb); return hp ? V().copy(hp.pos).add(rt.center.position) : null; }
/** Độ sâu tối thiểu (thế giới) so với mặt thân cho một điểm có khoảng cách gốc `gap` (đơn vị center; Infinity = xa / không đo được → chỉ giữ lớp đệm). */
const STRAND_SLACK_M = 0.005;   // tóc / đuôi: đường tâm của mesh nằm trong khối tóc nên cho lún sâu hơn dáng gốc tới 1,5 cm
const needGap = (gap, sc, uPM, body, slack = SLACK_M) => Math.min(MARGIN_M * uPM * body, gap * sc - slack * uPM);
/** Tóc / đuôi: lớp đệm = max(đệm chuẩn, ~60% bán kính khối tóc quanh hạt, tối đa 4 cm) — mặt tóc nhô ra khỏi đường tâm đúng bằng bán kính nên không còn ló vào áo / thân; vẫn bị chặn trên bởi khoảng cách ở dáng gốc (tóc ôm sát không bị đẩy phồng). */
const STRAND_THICK = 0.6, STRAND_THICK_MAX_M = 0.04;
const needGapStrand = (gap, sc, uPM, body, rad = 0) => Math.min(Math.max(MARGIN_M * uPM * body, Math.min(STRAND_THICK * rad * sc, STRAND_THICK_MAX_M * uPM)), gap * sc - STRAND_SLACK_M * uPM);
const REST_MAX = 0.25, CLOTH_E = 0.03, CLOTH_FRIC = 0.04, CLOTH_VN_M = 0.003;   // hệ số phản xạ tối đa của thanh bounce (tóc); phản xạ / ma sát trượt của vải lưới; vận tốc đâm vào (mét / bước) để phản xạ đạt đủ CLOTH_E
const CONTACT_SKIN_M = 0.02, CONTACT_REST_M = 0.0004, STRAND_HARD_ITERS = 2;   // vùng đệm 2 cm phía ngoài lớp đệm va chạm (tóc chậm dần trước khi chạm); vận tốc vào < 0,4 mm / bước coi như nằm yên; số lượt giải va chạm cuối khung cho tóc
/** Tuỳ chọn va chạm mượt cho tóc / đuôi theo khung hiện tại (đơn vị thế giới). bounce (0..1) từ thanh "Độ nảy khi chạm". */
function fillContactOpt(c, p, uPM, maxPush) {
  const bn = clamp(p.bounce === undefined ? PHYS_STRAND_DEFAULT.bounce : p.bounce, 0, 1);
  c.maxPush = maxPush; c.skin = uPM * CONTACT_SKIN_M; c.restV = uPM * CONTACT_REST_M; c.carryMax = uPM * CONTACT_DEFAULT.carryMax;
  c.bounce = bn * REST_MAX; c.carry = CONTACT_DEFAULT.carry * (0.4 + 0.6 * bn);
  c.cushion = CONTACT_DEFAULT.cushion * (0.6 + 0.4 * bn);   // bounce thấp → hãm thêm trước khi chạm (dính êm), cao → chạm dứt khoát hơn
  c.friction = CONTACT_DEFAULT.friction;
}
const centerScale = cw => { const e = cw.elements; return Math.hypot(e[0], e[1], e[2]); };
const _m = V(), _m0 = V(), _d = V();
const EDGE_H = [0.25, 0.5, 0.75], EDGE_V = [0.5];
const CELL_PTS = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]];   // điểm kiểm tra trong ô lưới (u: ngang, v: dọc)

/* ---------------- 1) Lưới hạt cho đồ cứng ---------------- */
const GLSL_DECL = `
#define CLOTH_N ${CLOTH_N}
#define CLOTH_M ${CLOTH_M}
uniform mat4 uCenterW;
uniform mat4 uCenterInv;
uniform vec4 uGrid;
uniform vec3 uOff[${CLOTH_N * CLOTH_M}];
vec3 clothDisp(vec3 p) {
  vec3 g = (uCenterInv * modelMatrix * vec4(p, 1.0)).xyz;
  float h = clamp((uGrid.w - g.y) / max(uGrid.w - uGrid.z, 1e-5), 0.0, 1.0);
  float rf = h * float(CLOTH_M - 1);
  int r0 = int(min(floor(rf), float(CLOTH_M - 2)));
  float fr = rf - float(r0);
  float ang = atan(g.z - uGrid.y, g.x - uGrid.x);
  float cf = (ang + 3.14159265) / 6.28318531 * float(CLOTH_N);
  int c0 = int(floor(cf));
  float fc = cf - float(c0);
  c0 = c0 - (c0 / CLOTH_N) * CLOTH_N;
  int c1 = c0 + 1; c1 = c1 - (c1 / CLOTH_N) * CLOTH_N;
  vec3 a = mix(uOff[r0 * CLOTH_N + c0], uOff[r0 * CLOTH_N + c1], fc);
  vec3 b = mix(uOff[(r0 + 1) * CLOTH_N + c0], uOff[(r0 + 1) * CLOTH_N + c1], fc);
  vec3 w = (uCenterW * vec4(mix(a, b, fr), 0.0)).xyz;
  return inverse(mat3(modelMatrix)) * w;
}
`;

class ClothGrid {
  constructor(rt, rig, hz = 0.9) {
    this.kind = 'grid'; this.rt = rt; this.rig = rig; this.p = params(); this.hz = hz; this.time = 0; this.side = V().set(1, 0, 0);
    this.meshes = [];
    rt.content.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position) this.meshes.push({mesh: o, rel: new THREE.Matrix4(), sig: ''}); });
    if (!this.meshes.length) { this.ok = false; return; }
    const n = CLOTH_N * CLOTH_M;
    this.off = Array.from({length: n}, V);
    this.U = {uCenterW: {value: new THREE.Matrix4()}, uCenterInv: {value: new THREE.Matrix4()}, uGrid: {value: new THREE.Vector4(0, 0, 0, 1)}, uOff: {value: this.off}};
    this.rest = Array.from({length: n}, V); this.P = Array.from({length: n}, V); this.Q = Array.from({length: n}, V); this.T = Array.from({length: n}, V);
    this.k = new Array(CLOTH_M).fill(0); this.col = null; this.colV = -1;
    this.gap = new Float32Array(n).fill(Infinity); this.req = new Float32Array(n);   // gap: khoảng cách gốc hạt ↔ mặt thân (đơn vị center); req: độ sâu tối thiểu hiện tại (thế giới)
    this.D = Array.from({length: n}, V);   // đệm cho bước làm mịn độ lệch
    this.acc = 0; this.fresh = true; this.anchor = V(); this.ready = false; this.dirtyAt = 0; this.ok = true;
    this.relUpdate(true);
    this.scan();
    this.install();
  }
  setParams(p) {
    this.p = params(p);
    // lò xo kéo về dáng gốc. Hàng sát eo giữ nguyên như bản cũ (0.12 + 0.6·stiff) để cạp váy không hở da,
    // nhưng đi xuống gấu thì giảm nhanh hơn nhiều (bản cũ chỉ giảm 80% tuyến tính → cả tà váy cứng như cái chuông).
    const kb = 0.12 + 0.6 * clamp(this.p.stiff, 0, 1);
    for (let j = 1; j < CLOTH_M; j++) {
      const f = (j - 1) / (CLOTH_M - 2) * (K_SHAPE.length - 1), i0 = Math.min(Math.floor(f), K_SHAPE.length - 2);
      this.k[j] = kb * (K_SHAPE[i0] + (K_SHAPE[i0 + 1] - K_SHAPE[i0]) * (f - i0));
    }
  }
  /** Ma trận mesh → không gian `center` (tính theo chuỗi node cục bộ, không phụ thuộc xương). Trả về true nếu đổi. */
  relUpdate(force) {
    let changed = false;
    for (const e of this.meshes) {
      const m = new THREE.Matrix4();
      for (let o = e.mesh; o && o !== this.rt.center; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
      const sig = m.elements.map(x => x.toPrecision(6)).join(',');
      if (sig !== e.sig) { e.sig = sig; e.rel.copy(m); changed = true; }
    }
    return changed || !!force;
  }
  /** Quét đỉnh (lấy mẫu ≤ 80k) → hộp bao + bán kính theo (góc, hàng) để dựng lưới hạt. */
  scan() {
    const N = CLOTH_N, M = CLOTH_M, v = V();
    const lo = V().set(Infinity, Infinity, Infinity), hi = V().set(-Infinity, -Infinity, -Infinity);
    const each = fn => {
      for (const {mesh, rel} of this.meshes) {
        const pos = mesh.geometry.attributes.position, st = Math.max(1, Math.floor(pos.count / 80000));
        for (let i = 0; i < pos.count; i += st) { v.fromBufferAttribute(pos, i).applyMatrix4(rel); fn(v); }
      }
    };
    each(p => { lo.min(p); hi.max(p); });
    if (!Number.isFinite(lo.x) || hi.y - lo.y < 1e-6) { this.ready = false; return; }
    const cx = (lo.x + hi.x) / 2, cz = (lo.z + hi.z) / 2, yMax = hi.y, yMin = lo.y, hgt = yMax - yMin;
    const R = new Float32Array(N * M);
    each(p => {
      const h = clamp((yMax - p.y) / hgt, 0, 1), j = Math.round(h * (M - 1));
      const ang = Math.atan2(p.z - cz, p.x - cx), i = Math.round(((ang + Math.PI) / (2 * Math.PI)) * N) % N;
      const r = Math.hypot(p.x - cx, p.z - cz), idx = j * N + i;
      if (r > R[idx]) R[idx] = r;
    });
    const fallback = Math.max(hi.x - lo.x, hi.z - lo.z) / 2;
    let prevAvg = fallback;
    for (let j = 0; j < M; j++) {
      let s = 0, c = 0; for (let i = 0; i < N; i++) if (R[j * N + i] > 0) { s += R[j * N + i]; c++; }
      const avg = c ? s / c : prevAvg; prevAvg = avg;
      for (let i = 0; i < N; i++) if (!(R[j * N + i] > 0)) R[j * N + i] = avg;
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const ang = -Math.PI + i * 2 * Math.PI / N, r = Math.max(R[j * N + i], 1e-3);
      this.rest[j * N + i].set(cx + r * Math.cos(ang), yMax - j * hgt / (M - 1), cz + r * Math.sin(ang));
    }
    this.U.uGrid.value.set(cx, cz, yMin, yMax);
    this.calibrate();
    this.ready = true; this.fresh = true; this.setParams(this.p);
  }
  /** Đo khoảng cách THẬT giữa từng hạt váy và mặt mesh thân ở tư thế gốc (rig.rest): váy ôm sát không bị đẩy phồng, váy xoè vẫn được giữ cách thân một lớp mỏng,
   *  và không hạt nào được lún sâu hơn dáng gốc. Không đo được (không có rig.rest / mesh thân) → chỉ giữ lớp đệm. */
  calibrate() {
    const col = getBodyCollider(this.rig), o = restOrigin(this.rt, this.rig), R = this.rest;
    this.colV = col.version; this.gap.fill(Infinity);
    if (!o || !col.hasRest) return;
    for (let i = CLOTH_N; i < CLOTH_N * CLOTH_M; i++) this.gap[i] = col.restContact(R[i].x + o.x, R[i].y + o.y, R[i].z + o.z, false);   // cùng cách nội suy mượt với contact() lúc chạy → so được với khoảng cách hiện tại
  }
  install() {
    const U = this.U, seen = new Set();   // vật liệu có thể dùng chung giữa nhiều mesh: chỉ gắn shader một lần
    this.saved = [];
    for (const e of this.meshes) {
      const mesh = e.mesh, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const prevR = Object.prototype.hasOwnProperty.call(mesh, 'onBeforeRender') ? mesh.onBeforeRender : null;
      mesh.onBeforeRender = (...a) => {
        U.uCenterW.value.copy(this.rt.center.matrixWorld);
        U.uCenterInv.value.copy(this.rt.center.matrixWorld).invert();
        if (prevR) prevR(...a);
      };
      this.saved.push({kind: 'mesh', o: mesh, prevR});
      for (const m of mats) {
        if (!m || seen.has(m)) continue; seen.add(m);
        const sv = {kind: 'mat', o: m, own: Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), obc: m.onBeforeCompile, ownK: Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey'), key: m.customProgramCacheKey};
        this.saved.push(sv);
        m.onBeforeCompile = (shader, r) => {
          if (sv.obc) sv.obc.call(m, shader, r);
          Object.assign(shader.uniforms, U);
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\n' + GLSL_DECL)
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += clothDisp(position);');
        };
        m.customProgramCacheKey = () => 'clothgrid' + CLOTH_N + 'x' + CLOTH_M;
        m.needsUpdate = true;
      }
    }
  }
  alive() { let o = this.rt.holder; while (o.parent) o = o.parent; return !!o.isScene; }
  reset() { this.fresh = true; }
  step(dt) {
    if (!this.ok) return;
    const now = performance.now();
    if (this.relUpdate()) this.dirtyAt = now || 1;
    if (this.dirtyAt && now - this.dirtyAt > 250) { this.dirtyAt = 0; this.scan(); }
    if (!this.ready) return;
    const N = CLOTH_N, M = CLOTH_M, {rest, P, Q, T, rt, p} = this;
    const cw = rt.center.matrixWorld, uPM = unitsPerMeter(this.rig);
    this.uPM = uPM;
    const col = this.col = p.collide ? colliderOf(this.rig, uPM) : null;
    if (col && col.version !== this.colV) { this.calibrate(); this.fresh = true; }   // thân vừa đổi (Body Shape) → đo lại
    for (let i = 0; i < N * M; i++) T[i].copy(rest[i]).applyMatrix4(cw);
    // nhảy cảnh (kéo thanh thời gian, đổi cảnh…) → đặt lại thay vì kéo vải bay theo
    if (!this.fresh && this.anchor.distanceTo(T[0]) > TELEPORT * uPM) this.fresh = true;
    this.anchor.copy(T[0]);
    if (this.fresh) {
      for (let i = 0; i < N * M; i++) { P[i].copy(T[i]); Q[i].copy(T[i]); }
      if (col && !col.hasRest) { const sc = centerScale(cw); for (let i = N; i < N * M; i++) { const d = col.contact(T[i].x, T[i].y, T[i].z, false); this.gap[i] = d / sc; } }   // không có dáng gốc đáng tin → đo khoảng cách ở khung này
      this.fresh = false; this.acc = 0;
    }
    else {
      // Chia ĐỀU dt cho n bước con (mỗi bước ≈ 1/60 s) thay vì cộng dồn bước cố định: dt = 1/fps của video (24, 25, 30…) → mỗi khung luôn đúng n bước như nhau, không xen kẽ 2–3 bước (giật).
      this.acc += dt;
      const total = this.acc, n = total < 0.25 * H ? 0 : Math.min(MAX_STEPS + 2, Math.max(1, Math.round(total / H)));
      if (n) this.acc = 0;
      const hS = n ? total / n : H;
      if (col) {   // độ sâu tối thiểu của từng hạt so với mặt thân: đơn vị center → thế giới (tính MỖI khung, kể cả khung không có substep)
        const sc = centerScale(cw), body = clamp(p.body === undefined ? 1 : p.body, 0.5, 2);
        for (let q = 0; q < N * M; q++) this.req[q] = needGap(this.gap[q], sc, uPM, body);
      }
      if (col) { if (!this.cOpt) { this.cOpt = {...CONTACT_DEFAULT}; this._cn = [0, 0, 0]; this._cv = [0, 0, 0]; this._co = [0, 0, 0]; } fillContactOpt(this.cOpt, p, uPM, uPM * MAX_PUSH_M); }
      if (p.sway > 0) this.side.setFromMatrixColumn(cw, 0).normalize();
      for (let s = 0; s < n; s++) { this.time += hS; this.sub(uPM, hS); }
      if (col) this.resolve();   // khung nào cũng kết thúc bằng một lượt va chạm với thân Ở TƯ THẾ HIỆN TẠI
    }
    // độ lệch (thế giới) → không gian center → uniform cho shader
    const inv = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(cw).invert());
    for (let i = 0; i < N; i++) this.off[i].set(0, 0, 0);
    for (let i = N; i < N * M; i++) this.off[i].subVectors(P[i], T[i]).applyMatrix3(inv);
  }
  sub(uPM, h = H) {
    const N = CLOTH_N, M = CLOTH_M, {P, Q, T, k, p} = this;
    const g = 9.8 * uPM * clamp(p.weight, 0, 4) * 0.6 * GRAV_REST * h * h, drag = clamp(p.drag, 0, 0.9), maxR = Math.max(p.reach, 0.02) * uPM, sw = clamp(p.sway || 0, 0, 1);
    for (let j = 1; j < M; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i, a = P[idx], q = Q[idx];
      const vx = (a.x - q.x) * (1 - drag), vy = (a.y - q.y) * (1 - drag), vz = (a.z - q.z) * (1 - drag);
      q.copy(a); a.x += vx; a.y += vy - g; a.z += vz;
      if (sw) {   // vẫy / bay nhẹ: sóng ngang (trái-phải) + sóng hướng tâm lan quanh vòng váy, nhân k[j] để độ lệch cân bằng ≈ sway·0,25·reach bất kể độ cứng
        const fj = (j - 1) / (M - 2), amp = sw * 0.25 * maxR * k[j] * (0.35 + 0.65 * fj), ph = 2 * Math.PI * this.hz * this.time - j * 0.55;
        const side = amp * Math.sin(ph + i * 0.4), rad = amp * 0.5 * Math.sin(ph * 1.27 + i * 2 * Math.PI * 2 / N);
        a.addScaledVector(this.side, side);
        const rx = T[idx].x - T[i].x, rz = T[idx].z - T[i].z, rl = Math.hypot(rx, rz);   // hướng tâm nằm ngang (từ hạt cạp váy cùng cột)
        if (rl > 1e-9) { a.x += rx / rl * rad; a.z += rz / rl * rad; }
      }
      a.lerp(T[idx], k[j]);   // lò xo kéo về dáng gốc: đáy mềm hơn, sát eo cứng hơn
    }
    for (let i = 0; i < N; i++) { P[i].copy(T[i]); Q[i].copy(T[i]); }   // hàng trên cùng ghim vào eo
    for (let it = 0; it < 3; it++) {
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        this.link(j * N + i, j * N + (i + 1) % N);                // vòng ngang
        if (j < M - 1) this.link(j * N + i, (j + 1) * N + i);     // dọc
      }
    }
    this.smooth();   // trải chỗ bị đẩy ra các hạt kề → không còn "cục" nhọn ở mông / đùi
    this.collide(true);
    // lần 2: một vòng ràng buộc nhẹ rồi va chạm lại → va chạm luôn là bước CUỐI nên hông / đùi / tay khi cử động mạnh không còn bị kéo ngược vào trong
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      this.link(j * N + i, j * N + (i + 1) % N);
      if (j < M - 1) this.link(j * N + i, (j + 1) * N + i);
    }
    this.collide(false);
  }
  /** Một lượt va chạm: giới hạn biên độ → đẩy hạt ra khỏi mặt mesh thân → (lượt 1) giữ hàng sát eo không hở cạp → đẩy điểm giữa cạnh lưới.
   *  Va chạm luôn là bước CUỐI của substep (lượt 2) nên hông / đùi / tay khi cử động mạnh không còn bị kéo ngược vào trong. */
  collide(waistClamp, pushM = MAX_PUSH_M) {
    const N = CLOTH_N, M = CLOTH_M, {P, T, p, col, req} = this;
    const maxR = Math.max(p.reach, 0.02) * (this.uPM || 1);
    for (let j = 1; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const idx = j * N + i, a = P[idx];
        _d.subVectors(a, T[idx]); const l = _d.length();
        const lim = maxR * (0.2 + 0.8 * (j - 1) / (M - 2));
        if (l > lim && waistClamp) a.copy(T[idx]).addScaledVector(_d, lim / l);
        if (col) this.touch(idx, pushM);
        if (waistClamp && j <= 2) {
          _d.subVectors(a, T[idx]); const l2 = _d.length(), lim2 = lim * (j === 1 ? 0.5 : 0.8);
          if (l2 > lim2) a.copy(T[idx]).addScaledVector(_d, lim2 / l2);
        }
      }
    }
    if (col) for (let j = 1; j < M; j++) for (let i = 0; i < N; i++) {
      const a = j * N + i;
      this.edge(a, j * N + (i + 1) % N, EDGE_H, pushM);
      if (j < M - 1) this.edge(a, (j + 1) * N + i, EDGE_V, pushM);
      if (j < M - 1) this.cell(a, j * N + (i + 1) % N, (j + 1) * N + i, (j + 1) * N + (i + 1) % N, pushM);
    }
  }
  /** Lượt giải quyết cuối khung: thân đã dịch / vung xa hơn 3 cm so với khung trước (khung thưa, xoay mạnh, đá chân) thì lượt va chạm êm trong substep không đẩy kịp → lộ da.
   *  Ở đây cho đẩy xa hơn và lặp vài lần; hạt chỉ bị đẩy khi thực sự lún vào thân nên lúc bình thường không đổi gì. */
  resolve() { for (let it = 0; it < HARD_ITERS; it++) this.collide(false, HARD_PUSH_M); }
  /** Làm mịn độ lệch (P − T) giữa các hạt kề nhau (ngang + dọc; hàng 0 ghim có độ lệch 0). Chạy TRƯỚC va chạm nên không làm vải lún vào người. */
  smooth() {
    const N = CLOTH_N, M = CLOTH_M, {P, T, D} = this, s = SMOOTH;
    for (let j = 1; j < M; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i, l = j * N + (i + N - 1) % N, r = j * N + (i + 1) % N, u = idx - N, d = j < M - 1 ? idx + N : -1;
      let cnt = 3;
      _d.set(0, 0, 0);
      _d.x += P[l].x - T[l].x + P[r].x - T[r].x + P[u].x - T[u].x; _d.y += P[l].y - T[l].y + P[r].y - T[r].y + P[u].y - T[u].y; _d.z += P[l].z - T[l].z + P[r].z - T[r].z + P[u].z - T[u].z;
      if (d >= 0) { cnt = 4; _d.x += P[d].x - T[d].x; _d.y += P[d].y - T[d].y; _d.z += P[d].z - T[d].z; }
      _d.multiplyScalar(1 / cnt);
      D[idx].set(P[idx].x - T[idx].x, P[idx].y - T[idx].y, P[idx].z - T[idx].z).lerp(_d, s).add(T[idx]);
    }
    for (let j = 1; j < M; j++) for (let i = 0; i < N; i++) P[j * N + i].copy(D[j * N + i]);
  }
  /** Các điểm giữa cạnh lưới cũng không được lọt vào thân (mesh nằm giữa hai hạt được nội suy nên nếu chỉ xét hạt thì thịt vẫn lòi ra giữa hai hạt).
   *  Cạnh ngang (rộng nhất ở gấu váy) xét 3 điểm 1/4, 1/2, 3/4; cạnh dọc xét điểm giữa. */
  edge(a, b, ts, pushM = MAX_PUSH_M) {
    const {P, col, req} = this, rq = Math.min(req[a], req[b]), mp = this.uPM * pushM;
    for (const t of ts) {
      _m.lerpVectors(P[a], P[b], t); _m0.copy(_m);
      if (!col.pushSmooth(_m, rq, mp)) continue;
      _m.sub(_m0).multiplyScalar(0.9);
      P[a].add(_m); P[b].add(_m);
      const ex = _m.x, ey = _m.y, ez = _m.z; this.slide(a, ex, ey, ez); this.slide(b, ex, ey, ez);
    }
  }
  /** Tâm ô lưới (nội suy song tuyến của 4 hạt): đùi vung xuyên qua giữa ô thì cả 4 hạt góc và điểm giữa cạnh đều nằm ngoài thân nhưng mặt vải ở giữa ô vẫn lọt vào thịt.
   *  Kiểm tra tâm ô và 4 điểm 1/4 trong ô, đẩy 4 hạt góc theo cùng một vectơ. Hàng 0 (ghim vào eo) không bị đẩy. */
  cell(a, b, c, d, pushM = MAX_PUSH_M) {
    const {P, col, req} = this, rq = Math.min(req[a], req[b], req[c], req[d]), mp = this.uPM * pushM;
    for (const [u, v] of CELL_PTS) {
      const wa = (1 - u) * (1 - v), wb = u * (1 - v), wc = (1 - u) * v, wd = u * v;
      _m.set(P[a].x * wa + P[b].x * wb + P[c].x * wc + P[d].x * wd, P[a].y * wa + P[b].y * wb + P[c].y * wc + P[d].y * wd, P[a].z * wa + P[b].z * wb + P[c].z * wc + P[d].z * wd);
      _m0.copy(_m);
      if (!col.pushSmooth(_m, rq, mp)) continue;
      _m.sub(_m0);
      const fa = a < CLOTH_N ? 0 : 1, fb = b < CLOTH_N ? 0 : 1, fc = c < CLOTH_N ? 0 : 1, fd = d < CLOTH_N ? 0 : 1;   // hàng 0 đứng yên → phần đẩy dồn cho các hạt còn lại
      const s = wa * fa + wb * fb + wc * fc + wd * fd;
      if (s < 1e-6) continue;
      const k = 0.9 / s;   // chia theo trọng số: tâm ô dời đúng bằng vectơ đẩy
      const cx = _m.x * k, cy = _m.y * k, cz = _m.z * k;
      if (fa) { P[a].addScaledVector(_m, k); this.slide(a, cx, cy, cz); } if (fb) { P[b].addScaledVector(_m, k); this.slide(b, cx, cy, cz); } if (fc) { P[c].addScaledVector(_m, k); this.slide(c, cx, cy, cz); } if (fd) { P[d].addScaledVector(_m, k); this.slide(d, cx, cy, cz); }
    }
  }
  /** Tiếp xúc của MỘT hạt với mặt thân (cùng contactResolve với tóc): pháp tuyến nội suy mượt, chậm dần trong vùng đệm trước khi chạm, chạm thì dời ra
   *  đúng độ lún, bỏ vận tốc đâm vào (phản xạ rất nhẹ), giữ vận tốc trượt (ma sát nhỏ + ma sát tĩnh để dừng hẳn khi gần như đứng yên). */
  touch(idx, pushM) {
    const c = this.col, P = this.P[idx], Q = this.Q[idx], n = this._cn, v = this._cv, out = this._co, op = this.cOpt;
    const d = c.contact(P.x, P.y, P.z, false);
    if (c.hit < 0) return;
    n[0] = c.nx; n[1] = c.ny; n[2] = c.nz; v[0] = P.x - Q.x; v[1] = P.y - Q.y; v[2] = P.z - Q.z;
    op.maxPush = this.uPM * pushM;
    const k = contactResolve(v, n, d, this.req[idx], op, out);
    if (k < 0) return;
    if (k > 0) { P.x += n[0] * k; P.y += n[1] * k; P.z += n[2] * k; }
    Q.x = P.x - out[0]; Q.y = P.y - out[1]; Q.z = P.z - out[2];
  }
  /** Chạm như thật: hạt idx vừa bị đẩy ra khỏi mặt thân một đoạn (dx,dy,dz); pháp tuyến ở col.nx/ny/nz.
   *  (1) Dời Q cùng P → phần bị đẩy ra KHÔNG biến thành vận tốc (Verlet cũ hiểu nó là xung hất ngược → vải nảy).
   *  (2) Bỏ thành phần vận tốc đâm VÀO mặt (chỉ phản xạ rất nhẹ, CLOTH_E, nhỏ dần khi vào chậm).
   *  (3) Giữ thành phần dọc mặt (ma sát nhỏ CLOTH_FRIC) → vải trượt theo bề mặt thay vì dính hay bật. */
  slide(idx, dx, dy, dz) {
    const P = this.P[idx], Q = this.Q[idx], c = this.col, nx = c.nx, ny = c.ny, nz = c.nz;
    Q.x += dx; Q.y += dy; Q.z += dz;
    const vx = P.x - Q.x, vy = P.y - Q.y, vz = P.z - Q.z, vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return;   // đang rời mặt / chạy song song: giữ nguyên vận tốc
    const a = -vn, t = Math.min(1, a / (CLOTH_VN_M * (this.uPM || 1))), e = CLOTH_E * t * t * (3 - 2 * t), fr = 1 - CLOTH_FRIC;
    const wx = (vx - nx * vn) * fr + nx * a * e, wy = (vy - ny * vn) * fr + ny * a * e, wz = (vz - nz * vn) * fr + nz * a * e;
    Q.x = P.x - wx; Q.y = P.y - wy; Q.z = P.z - wz;
  }
  /** Ràng buộc không giãn quá 4% độ dài gốc (độ dài gốc lấy theo vị trí đích hiện tại). */
  link(a, b) {
    const {P, T} = this, A = P[a], B = P[b];
    const L = T[a].distanceTo(T[b]) * 1.04;
    _d.subVectors(B, A); const len = _d.length();
    if (len <= L || len < 1e-9) return;
    const wa = a < CLOTH_N ? 0 : 1, wb = b < CLOTH_N ? 0 : 1, s = wa + wb;
    if (!s) return;
    const f = (len - L) / len * 0.8;
    A.addScaledVector(_d, f * wa / s); B.addScaledVector(_d, -f * wb / s);
  }
  dispose() {
    ACTIVE.delete(this);
    for (const s of this.saved || []) {
      if (s.kind === 'mesh') { if (s.prevR) s.o.onBeforeRender = s.prevR; else delete s.o.onBeforeRender; }
      else {
        if (s.own) s.o.onBeforeCompile = s.obc; else delete s.o.onBeforeCompile;
        if (s.ownK) s.o.customProgramCacheKey = s.key; else delete s.o.customProgramCacheKey;
        s.o.needsUpdate = true;
      }
    }
    this.saved = [];
  }
}

/* ---------------- 1b) Chuỗi hạt cho TÓC / ĐUÔI / DẢI (đồ cứng) ---------------- */
const SK = STRAND_K;
const STRAND_DECL = `
#define STR_K ${SK}
uniform mat4 uCenterW;
uniform mat4 uCenterInv;
uniform vec4 uOrigin;
uniform vec3 uDir;
uniform vec2 uHold;
uniform vec3 uRest[STR_K];
uniform vec3 uCur[STR_K];
uniform vec4 uQ[STR_K];
vec3 strandRot(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec3 strandDisp(vec3 p) {
  vec3 g = (uCenterInv * modelMatrix * vec4(p, 1.0)).xyz;
  float u = clamp(dot(g - uOrigin.xyz, uDir) * uOrigin.w, 0.0, 1.0);
  float f = u * float(STR_K - 1);
  int i0 = int(min(floor(f), float(STR_K - 2)));
  float t = f - float(i0);
  vec3 c = mix(uRest[i0], uRest[i0 + 1], t);
  vec3 pc = mix(uCur[i0], uCur[i0 + 1], t);
  vec4 q = normalize(mix(uQ[i0], uQ[i0 + 1], t));
  float rootHold = smoothstep(uHold.x, uHold.y, u);   // vùng gốc (chỏm, sát da đầu) đi cứng theo đầu, mềm dần xuống dưới → không lộ da đầu (khớp rootBlend trong strand-core.js; uHold = rootRange(rootFree))
  vec3 w = (uCenterW * vec4((pc + strandRot(q, g - c) - g) * rootHold, 0.0)).xyz;
  return inverse(mat3(modelMatrix)) * w;
}
`;
const _sv = V(), _sInv = new THREE.Matrix4(), _sSide = V();
class StrandChain {
  constructor(rt, rig, hz = 0.9) {
    this.kind = 'strand'; this.rt = rt; this.rig = rig; this.hz = hz; this.p = {...PHYS_STRAND_DEFAULT};
    this.meshes = [];
    rt.content.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position) this.meshes.push({mesh: o, rel: new THREE.Matrix4(), sig: ''}); });
    if (!this.meshes.length) { this.ok = false; return; }
    this.S = makeStrand(SK); this.cur = new Float64Array(3 * SK); this.quats = new Float64Array(4 * SK);
    this.U = {
      uCenterW: {value: new THREE.Matrix4()}, uCenterInv: {value: new THREE.Matrix4()}, uOrigin: {value: new THREE.Vector4(0, 0, 0, 1)}, uHold: {value: new THREE.Vector2(0.3, 0.7)}, uDir: {value: new THREE.Vector3(0, -1, 0)},
      uRest: {value: Array.from({length: SK}, V)}, uCur: {value: Array.from({length: SK}, V)}, uQ: {value: Array.from({length: SK}, () => new THREE.Vector4(0, 0, 0, 1))}
    };
    this.col = null; this.colV = -1; this.gap = new Float64Array(SK).fill(Infinity); this.req = new Float64Array(SK);   // gap: khoảng cách gốc hạt ↔ mặt thân (đơn vị center); req: độ sâu tối thiểu hiện tại (thế giới)
    this._p = V(); this._m2 = V(); this.maxPush = 0;
    this.o = {g: 0, drag: 0, reach: 0, hit: null, sway: {amp: 0, dir: [1, 0, 0], ph: 0, lag: 0.55}};
    this.cOpt = {...CONTACT_DEFAULT}; this._v = [0, 0, 0]; this._o = [0, 0, 0]; this._o2 = [0, 0, 0]; this._n = [0, 0, 0]; this.vOut = [0, 0, 0];
    /** Đặt vận tốc Verlet của hạt b (chỉ số mảng ×3) = vel: Q = P − vel. */
    const setVel = (S, b, vel) => { S.Q[b] = S.P[b] - vel[0]; S.Q[b + 1] = S.P[b + 1] - vel[1]; S.Q[b + 2] = S.P[b + 2] - vel[2]; };
    this.hit = (S, i) => {   // va chạm mesh thân + áo cho hạt i (gọi từ strand-core.substep): pháp tuyến nội suy mượt, vùng đệm giảm tốc, chạm thì dời ra + dội theo hệ số bounce
      if (i < 3) return;   // 3 hạt sát gốc ôm da đầu / thân: không va chạm
      const P = S.P, Q = S.Q, col = this.col, o = 3 * i, op = this.cOpt, v = this._v, n = this._n, out = this._o;
      const d = col.contact(P[o], P[o + 1], P[o + 2], true);
      if (col.hit >= 0) {
        n[0] = col.nx; n[1] = col.ny; n[2] = col.nz; v[0] = P[o] - Q[o]; v[1] = P[o + 1] - Q[o + 1]; v[2] = P[o + 2] - Q[o + 2];
        const k = contactResolve(v, n, d, this.req[i], op, out);
        if (k >= 0) { if (k > 0) { P[o] += n[0] * k; P[o + 1] += n[1] * k; P[o + 2] += n[2] * k; } setVel(S, o, out); }
      }
      // điểm giữa đoạn (i-1 → i): tóc nằm vắt giữa hai hạt không còn xuyên áo / vai; đẩy cả hai hạt đầu đoạn
      if (i >= 2) {
        const q = 3 * (i - 1), mx = (P[q] + P[o]) * 0.5, my = (P[q + 1] + P[o + 1]) * 0.5, mz = (P[q + 2] + P[o + 2]) * 0.5, r = Math.min(this.req[i], this.req[i - 1]);
        const dm = col.contact(mx, my, mz, true);
        if (col.hit >= 0) {
          n[0] = col.nx; n[1] = col.ny; n[2] = col.nz;
          v[0] = P[o] - Q[o]; v[1] = P[o + 1] - Q[o + 1]; v[2] = P[o + 2] - Q[o + 2];
          const k = contactResolve(v, n, dm, r, op, out);
          if (k >= 0) {
            if (k > 0) { P[o] += n[0] * k; P[o + 1] += n[1] * k; P[o + 2] += n[2] * k; }
            setVel(S, o, out);
            if (i - 1 >= 3) {   // 3 hạt sát gốc vẫn ghim theo đầu
              const w = this._o2; v[0] = P[q] - Q[q]; v[1] = P[q + 1] - Q[q + 1]; v[2] = P[q + 2] - Q[q + 2];
              const k2 = contactResolve(v, n, dm, r, op, w);
              if (k > 0) { P[q] += n[0] * k; P[q + 1] += n[1] * k; P[q + 2] += n[2] * k; }
              if (k2 >= 0) setVel(S, q, w);
            }
          }
        }
      }
    };
    this.acc = 0; this.lastH = H; this.time = 0; this.fresh = true; this.anchor = V(); this.ready = false; this.compact = false; this.dirtyAt = 0; this.flip = false; this.ok = true;
    this.relUpdate(true);
    this.scan();
    this.install();
  }
  setParams(p) {
    this.p = {...PHYS_STRAND_DEFAULT, ...(p || {})};
    setStiffness(this.S, this.p.stiff, this.p.rootFree);
    const h = rootRange(this.p.rootFree); this.U.uHold.value.set(h[0], h[1]);
    if (!!this.p.flip !== this.flip) { this.flip = !!this.p.flip; if (this.ok) this.scan(); }
  }
  relUpdate(force) {   // ma trận mesh → không gian center (giống ClothGrid)
    let changed = false;
    for (const e of this.meshes) {
      const m = new THREE.Matrix4();
      for (let o = e.mesh; o && o !== this.rt.center; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
      const sig = m.elements.map(x => x.toPrecision(6)).join(',');
      if (sig !== e.sig) { e.sig = sig; e.rel.copy(m); changed = true; }
    }
    return changed || !!force;
  }
  /** Lấy mẫu đỉnh (≤ 60k) → fitStrand → trục, đường tâm lúc nghỉ, uniform cho shader. */
  scan() {
    let total = 0; for (const {mesh} of this.meshes) total += mesh.geometry.attributes.position.count;
    const st = Math.max(1, Math.floor(total / 60000)), arr = new Float32Array(3 * Math.ceil(total / st) + 3), v = V();
    let n = 0;
    for (const {mesh, rel} of this.meshes) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += st) { v.fromBufferAttribute(pos, i).applyMatrix4(rel); arr[3 * n] = v.x; arr[3 * n + 1] = v.y; arr[3 * n + 2] = v.z; n++; }
    }
    const cp = this.rt.center.position;   // xương gắn nằm ở −center.position trong không gian center
    const fit = fitStrand(arr, n, {x: -cp.x, y: -cp.y, z: -cp.z}, SK, this.flip);
    this.compact = !!fit && fit.aspect < 1.25;   // mảnh gần tròn (mũ tóc ôm đầu, pompom): uốn dọc trục chẳng có nghĩa
    if (!fit || this.compact) { this.ready = false; return; }
    this.fit = fit;
    const U = this.U;
    this.calibrate();
    U.uOrigin.value.set(fit.O[0], fit.O[1], fit.O[2], 1 / fit.L); U.uDir.value.set(fit.dir[0], fit.dir[1], fit.dir[2]);
    for (let i = 0; i < SK; i++) { U.uRest.value[i].set(fit.rest[3 * i], fit.rest[3 * i + 1], fit.rest[3 * i + 2]); U.uCur.value[i].copy(U.uRest.value[i]); U.uQ.value[i].set(0, 0, 0, 1); }
    this.ready = true; this.fresh = true; this.setParamsKeep();
  }
  setParamsKeep() { setStiffness(this.S, this.p.stiff, this.p.rootFree); }
  /** Khoảng cách gốc từng hạt trên chuỗi tới mặt mesh thân ở dáng gốc (xem ClothGrid.calibrate). */
  calibrate() {
    const col = getBodyCollider(this.rig), o = restOrigin(this.rt, this.rig), r = this.fit.rest;
    this.colV = col.version; this.gap.fill(Infinity);
    if (!o || !col.hasRest) return;
    for (let i = 1; i < SK; i++) this.gap[i] = col.restContact(r[3 * i] + o.x, r[3 * i + 1] + o.y, r[3 * i + 2] + o.z, true);
  }
  install() {   // gắn shader vào vật liệu (giống ClothGrid, khác hàm uốn)
    const U = this.U, seen = new Set();
    this.saved = [];
    for (const e of this.meshes) {
      const mesh = e.mesh, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const prevR = Object.prototype.hasOwnProperty.call(mesh, 'onBeforeRender') ? mesh.onBeforeRender : null;
      mesh.onBeforeRender = (...a) => {
        U.uCenterW.value.copy(this.rt.center.matrixWorld);
        U.uCenterInv.value.copy(this.rt.center.matrixWorld).invert();
        if (prevR) prevR(...a);
      };
      this.saved.push({kind: 'mesh', o: mesh, prevR});
      for (const m of mats) {
        if (!m || seen.has(m)) continue; seen.add(m);
        const sv = {kind: 'mat', o: m, own: Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), obc: m.onBeforeCompile, ownK: Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey'), key: m.customProgramCacheKey};
        this.saved.push(sv);
        m.onBeforeCompile = (shader, r) => {
          if (sv.obc) sv.obc.call(m, shader, r);
          Object.assign(shader.uniforms, U);
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\n' + STRAND_DECL)
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += strandDisp(position);');
        };
        m.customProgramCacheKey = () => 'strandchain' + SK + '_uhold';
        m.needsUpdate = true;
      }
    }
  }
  /** Lượt giải va chạm CUỐI khung (như ClothGrid.resolve): vai / tay / áo vung nhanh hơn 3 cm / khung thì lượt êm trong substep không đẩy kịp → tóc lọt vào áo.
   *  Ở đây cho đẩy xa hơn (12 cm) nhưng phần vận tốc cộng thêm bị chặn (carryMax) nên tóc chỉ bị hất đi êm, không bật. Hạt chỉ bị đẩy khi thực sự lún nên lúc bình thường không đổi gì. */
  hardResolve(uPM) {
    const S = this.S, c = this.cOpt, keep = c.maxPush;
    c.maxPush = uPM * HARD_PUSH_M;
    refreshLen(S);
    for (let it = 0; it < STRAND_HARD_ITERS; it++) { strandRods(S, 2); for (let i = 3; i < SK; i++) this.hit(S, i); }   // va chạm là lượt CUỐI: không để ràng buộc độ dài kéo tóc ngược vào áo
    c.maxPush = keep;
  }
  alive() { let o = this.rt.holder; while (o.parent) o = o.parent; return !!o.isScene; }
  reset() { this.fresh = true; this.time = 0; }
  step(dt) {
    if (!this.ok) return;
    const now = performance.now();
    if (this.relUpdate()) this.dirtyAt = now || 1;
    if (this.dirtyAt && now - this.dirtyAt > 250) { this.dirtyAt = 0; this.scan(); }
    if (!this.ready) return;
    const S = this.S, {T, P} = S, rest = this.fit.rest, cw = this.rt.center.matrixWorld, uPM = unitsPerMeter(this.rig), p = this.p;
    for (let i = 0; i < SK; i++) { _sv.set(rest[3 * i], rest[3 * i + 1], rest[3 * i + 2]).applyMatrix4(cw); T[3 * i] = _sv.x; T[3 * i + 1] = _sv.y; T[3 * i + 2] = _sv.z; }
    _sv.set(T[0], T[1], T[2]);
    if (!this.fresh && this.anchor.distanceTo(_sv) > TELEPORT * uPM) this.fresh = true;   // nhảy cảnh → thả lại
    this.anchor.copy(_sv);
    if (this.fresh) {
      resetStrand(S); this.fresh = false; this.acc = 0; this.lastH = H;
      const col = p.collide ? colliderOf(this.rig, uPM) : null;
      if (col && !col.hasRest) { const sc = centerScale(cw); for (let i = 3; i < SK; i++) this.gap[i] = col.contact(T[3 * i], T[3 * i + 1], T[3 * i + 2], true) / sc; }   // không có dáng gốc đáng tin → đo ở khung này
    }
    else {
      // Chia ĐỀU thời gian khung hình cho n bước con (mỗi bước ≤ 1/60 s) thay vì cộng dồn bước cố định: tóc luôn đi đúng bằng thời gian thực như xương / thân,
      // không còn xen kẽ 2–3 bước mỗi khung (giật khi trang chạy ~24–45 fps). dt đúng 1/60, 1/30… (xuất video) → y hệt cách cũ.
      this.acc += dt;
      const total = this.acc, n = total < 0.25 * H ? 0 : Math.min(MAX_STEPS + 2, Math.max(1, Math.ceil(total / H - 1e-6)));
      if (n) this.acc = 0;
      if (n) {
        const hStep = total / n;
        const col = this.col = p.collide ? colliderOf(this.rig, uPM) : null;
        if (col && col.version !== this.colV) { this.calibrate(); this.fresh = true; }
        if (col) {
          const sc = centerScale(cw), body = clamp(p.body === undefined ? 1 : p.body, 0.5, 2);
          for (let i = 0; i < SK; i++) this.req[i] = i < 3 ? -1e9 : needGapStrand(this.gap[i], sc, uPM, body, this.fit.rad[i]);   // 3 hạt sát gốc ôm da đầu / thân: không va chạm
          this.maxPush = uPM * MAX_PUSH_M;
          fillContactOpt(this.cOpt, p, uPM, this.maxPush);
        }
        refreshLen(S);
        const o = this.o, sw = o.sway;
        o.g = 9.8 * uPM * clamp(p.weight, 0, 4) * 0.6 * H * H; o.drag = clamp(p.drag, 0, 0.9); o.reach = Math.max(p.reach, 0.02) * uPM;
        o.hit = col ? this.hit : null; o.free = clamp(p.rootFree, 0, 1);
        sw.amp = clamp(p.sway, 0, 1) * 0.012 * uPM;   // CHỈ thanh "Vẫy" quyết định tự vẫy (Vẫy = 0 → tóc không tự động đung đưa, dù Độ thoáng gốc cao). Độ thoáng gốc chỉ nới vùng gốc được phép phản ứng với chuyển động của đầu / trọng lực / lực vẫy.
        if (sw.amp) { _sSide.setFromMatrixColumn(cw, 0).normalize(); sw.dir[0] = _sSide.x; sw.dir[1] = _sSide.y; sw.dir[2] = _sSide.z; }
        for (let k = 0; k < n; k++) {
          this.time += hStep; sw.ph = 2 * Math.PI * this.hz * this.time;
          o.dt = hStep / H; o.vr = hStep / this.lastH; this.lastH = hStep;   // quy đổi lực theo độ dài bước + giữ vận tốc Verlet
          substep(S, o);
        }
        if (!Number.isFinite(P[3 * SK - 1] + P[0])) { resetStrand(S); this.time = 0; }
        else if (col) this.hardResolve(uPM);
      }
    }
    // Luôn ghim gốc theo đầu, kể cả khung không chạy bước mô phỏng nào (màn không đúng 60Hz, rớt khung):
    // nếu không, gốc tóc đứng yên trong khi đầu lắc → cả mảng tóc quanh đỉnh đầu lệch đi 1 khung → lòi da đầu thoáng qua.
    for (let j = 0; j < 3; j++) { P[j] = T[j]; S.Q[j] = T[j]; }
    // vị trí hạt (thế giới) → không gian center → uniform cho shader
    _sInv.copy(cw).invert();
    for (let i = 0; i < SK; i++) {
      _sv.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).applyMatrix4(_sInv);
      this.cur[3 * i] = _sv.x; this.cur[3 * i + 1] = _sv.y; this.cur[3 * i + 2] = _sv.z;
      this.U.uCur.value[i].copy(_sv);
    }
    strandQuats(rest, this.cur, SK, this.quats, p.rootFree);
    for (let i = 0; i < SK; i++) this.U.uQ.value[i].set(this.quats[4 * i], this.quats[4 * i + 1], this.quats[4 * i + 2], this.quats[4 * i + 3]);
  }
  dispose() {
    ACTIVE.delete(this);
    for (const s of this.saved || []) {
      if (s.kind === 'mesh') { if (s.prevR) s.o.onBeforeRender = s.prevR; else delete s.o.onBeforeRender; }
      else {
        if (s.own) s.o.onBeforeCompile = s.obc; else delete s.o.onBeforeCompile;
        if (s.ownK) s.o.customProgramCacheKey = s.key; else delete s.o.customProgramCacheKey;
        s.o.needsUpdate = true;
      }
    }
    this.saved = [];
  }
}

/* ---------------- 2) Spring-bone cho xương riêng của đồ skin ---------------- */
class SpringBones {
  /** strand = true (tóc, đuôi, dải): ngọn mềm hơn gốc, thêm va chạm đầu/thân/tay và vẫy tự nhiên. */
  constructor(rt, rig, strand = false, hz = 0.9) {
    this.kind = 'bones'; this.rt = rt; this.rig = rig; this.p = params(); this.strand = strand; this.hz = hz; this.time = 0; this.side = V().set(1, 0, 0);
    this.col = null; this.cOpt = {...CONTACT_DEFAULT}; this._cv = [0, 0, 0]; this._cn = [0, 0, 0]; this._co = [0, 0, 0];
    this.acc = 0; this.ok = true;
    const ex = rt.extra || [];
    const depthOf = b => { let d = 0; for (let o = b.parent; o && ex.includes(o); o = o.parent) d++; return d; };
    const maxD = Math.max(1, ...ex.map(depthOf));
    this.joints = ex.map(b => {
      const child = ex.find(c => c.parent === b), restQ = b.quaternion.clone();
      let tail;
      if (child && child.position.lengthSq() > 1e-12) tail = child.position.clone();
      else {   // xương cuối: kéo dài theo hướng từ xương cha tới nó
        const dir = b.position.lengthSq() > 1e-12 ? b.position.clone().normalize() : V().set(0, -1, 0);
        tail = dir.applyQuaternion(restQ.clone().invert()).multiplyScalar(Math.max(b.position.length(), 1e-3));
      }
      const depth = depthOf(b);
      return {b, restQ, tail, cur: V(), prev: V(), len: 0, init: false, depth, f: depth / maxD};
    });
    this.fresh = true;
  }
  setParams(p) { this.p = params(p); }
  alive() { let o = this.rt.holder; while (o.parent) o = o.parent; return !!o.isScene; }
  reset() { this.fresh = true; }
  step(dt) {
    if (!this.joints.length) return;
    const uPM = unitsPerMeter(this.rig), p = this.p;
    if (this.fresh) { for (const j of this.joints) { j.b.quaternion.copy(j.restQ); j.b.updateMatrixWorld(true); j.init = false; } this.fresh = false; this.acc = 0; }
    this.acc += dt;
    const total = this.acc, n = total < 0.25 * H ? 0 : Math.min(MAX_STEPS + 2, Math.max(1, Math.round(total / H)));   // chia đều dt cho n bước con (xem ClothGrid.step)
    if (n) this.acc = 0;
    this.h = n ? total / n : H;
    const steps = Math.max(n, this.joints.some(j => !j.init) ? 1 : 0);
    if (!steps) return;
    this.col = p.collide ? colliderOf(this.rig, uPM) : null;
    if (this.col) fillContactOpt(this.cOpt, p, uPM, uPM * MAX_PUSH_M);   // mọi spring-bone (tóc lẫn váy / áo) dùng cùng cách phản xạ mượt
    if (p.sway > 0 || this.strand) { this.time += n * this.h; this.side.setFromMatrixColumn(this.rig.model.matrixWorld, 0).normalize(); }
    for (let s = 0; s < steps; s++) for (const j of this.joints) this.joint(j, uPM, s < n);
  }
  joint(j, uPM, simulate) {
    const b = j.b, par = b.parent, p = this.p;
    if (!par) return;
    const pq = new THREE.Quaternion(), ps = V(), pp = V();
    par.matrixWorld.decompose(pp, pq, ps);
    const head = V().setFromMatrixPosition(b.matrixWorld);
    const rest = j.tail.clone().applyQuaternion(j.restQ).applyQuaternion(pq);   // hướng đuôi ở pose gốc (thế giới)
    const restLen = rest.length();
    rest.normalize();
    if (!j.init) { j.len = restLen * ps.x; j.cur.copy(head).addScaledVector(rest, j.len); j.prev.copy(j.cur); j.init = true; j.req = undefined; }
    if (!simulate) return;
    const h = this.h || H, stiffN = (0.3 + 3 * clamp(p.stiff, 0, 1)) * h * uPM * 0.5 * (this.strand ? 1 - 0.65 * j.f : 1), grav = 0.15 * clamp(p.weight, 0, 4) * h * uPM * 0.5;
    const drag = clamp(p.drag, 0, 0.9), next = V();
    next.copy(j.cur).addScaledVector(V().subVectors(j.cur, j.prev), 1 - drag).addScaledVector(rest, stiffN);
    next.y -= grav;
    if (p.sway > 0) next.addScaledVector(this.side, clamp(p.sway, 0, 1) * 0.5 * stiffN * Math.sin(2 * Math.PI * this.hz * this.time - j.depth * 0.6));   // vẫy: lực ngang theo sin, tỉ lệ với độ cứng nên góc vẫy ~ 25° ở sway = 100%
    const fix = () => { _d.subVectors(next, head); if (_d.lengthSq() < 1e-14) _d.copy(rest); next.copy(head).addScaledVector(_d.normalize(), j.len); };
    fix();
    let hv = null;   // vận tốc mới sau va chạm (tóc / đuôi): phản xạ mượt thay cho "chiếu ra rồi để Verlet tự hiểu"
    if (this.col) {   // va chạm mesh thân + áo: độ sâu tối thiểu đo một lần từ vị trí đích lúc khởi tạo (đồ ôm sát không bị đẩy phồng, đồ rộng giữ lớp đệm)
      const body = clamp(p.body === undefined ? 1 : p.body, 0.5, 2);
      const nh = this.strand;   // tóc / đuôi bỏ qua mesh đầu (noHead); đồ khác thì tính cả đầu
      if (j.req === undefined) { const t = V().copy(head).addScaledVector(rest, j.len), d = this.col.contact(t.x, t.y, t.z, nh); j.req = Math.min(MARGIN_M * uPM * body, d - SLACK_M * uPM); }
      const d = this.col.contact(next.x, next.y, next.z, nh);
      if (this.col.hit >= 0) {
        const n = this._cn, v = this._cv, out = this._co;
        n[0] = this.col.nx; n[1] = this.col.ny; n[2] = this.col.nz; v[0] = next.x - j.cur.x; v[1] = next.y - j.cur.y; v[2] = next.z - j.cur.z;
        const k = contactResolve(v, n, d, j.req, this.cOpt, out);
        if (k >= 0) { if (k > 0) { next.x += n[0] * k; next.y += n[1] * k; next.z += n[2] * k; fix(); } hv = out; }
      }
    }
    j.prev.copy(j.cur); j.cur.copy(next);
    if (hv) j.prev.set(j.cur.x - hv[0], j.cur.y - hv[1], j.cur.z - hv[2]);
    // áp góc quay: xoay hướng đuôi pose gốc → hướng mới (trong không gian xương cha)
    const dirP = V().subVectors(next, head).normalize().applyQuaternion(pq.clone().invert());
    const restP = j.tail.clone().normalize().applyQuaternion(j.restQ);
    b.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(restP, dirP)).multiply(j.restQ);
    b.updateMatrixWorld(true);
  }
  dispose() {
    ACTIVE.delete(this);
    for (const j of this.joints) { j.b.quaternion.copy(j.restQ); j.b.updateMatrixWorld(true); }
  }
}

/* ---------------- API ---------------- */
function create(rt, rig, group) {
  if (!rt || !rig) return null;
  const strand = resolveMode(group) === 'strand', hz = SWAY_HZ[group && group.slot] || 0.9;
  if (rt.skinned) return (rt.extra && rt.extra.length) ? new SpringBones(rt, rig, strand, hz) : null;
  const o = strand ? new StrandChain(rt, rig, hz) : new ClothGrid(rt, rig, hz);
  return o.ok ? o : null;
}
/** Bật/tắt/cập nhật vật lý cho một piece theo group.phys. Gọi từ applyPiece. */
export function syncPhysics(group, piece) {
  const rt = piece._rt;
  if (!rt) return;
  const want = !!(group.phys && group.phys.on);
  if (!want) { if (rt.phys) { rt.phys.dispose(); rt.phys = null; } return; }
  const mode = resolveMode(group);
  if (rt.phys && rt.phys.mode !== mode) { rt.phys.dispose(); rt.phys = null; }   // đổi kiểu mô phỏng → dựng lại
  if (!rt.phys) { rt.phys = create(rt, rt.rig, group); if (rt.phys) { rt.phys.mode = mode; ACTIVE.add(rt.phys); } }
  if (rt.phys) rt.phys.setParams({...physDefaults(group), ...group.phys});
}
export function disposePhysics(rt) { if (rt && rt.phys) { rt.phys.dispose(); rt.phys = null; } }
/** Mô tả cho giao diện: cách mô phỏng của các mảnh trong bộ (grid = lưới vải, strand = chuỗi tóc/đuôi, bones = xương riêng, compact = mảnh quá tròn/ngắn nên đứng yên). */
export function physInfo(group) {
  const info = {grid: 0, strand: 0, bones: 0, none: 0, boneCount: 0, compact: 0}, strand = resolveMode(group) === 'strand';
  for (const p of group.pieces || []) {
    const rt = p._rt; if (!rt) continue;
    if (!rt.skinned) { if (strand) { info.strand++; if (rt.phys && rt.phys.compact) info.compact++; } else info.grid++; }
    else if (rt.extra && rt.extra.length) { info.bones++; info.boneCount += rt.extra.length; }
    else info.none++;
  }
  return info;
}
/** Thả lại vải (đặt về dáng gốc) cho mọi mảnh của bộ. */
export function resetPhysics(group) { for (const p of group.pieces || []) if (p._rt && p._rt.phys) p._rt.phys.reset(); }
/** Đặt mọi vật lý (tóc, váy, đuôi…) về đúng dáng gốc theo tư thế / vị trí hiện tại của nhân vật — gọi mỗi khung khi studio đang dừng, để khi kéo nhân vật thì tóc, váy đi theo ngay (không bị bỏ lại chỗ cũ). */
export function snapPhysics() { for (const s of ACTIVE) s.reset(); }
/** Mỗi khung hình: dt = giây trôi qua (0 khi tạm dừng — vẫn cập nhật hiển thị theo tư thế hiện tại). */
export function stepPhysics(dt = 0) {
  dt = clamp(dt || 0, 0, 0.1); FRAME++;
  const models = new Set(), live = [], now = performance.now();
  for (const s of [...ACTIVE]) {
    if (!s.born) s.born = now;
    if (s.alive()) s.seen = true;
    else {
      // Studio gắn đồ vào nhân vật TRƯỚC khi nhân vật được thêm vào scene (còn phải tải thêm file giữa chừng) → chưa gắn thì chỉ bỏ qua,
      // đừng huỷ: huỷ ở đây làm rt.phys trỏ tới vật lý đã chết và syncPhysics không bao giờ dựng lại. Chỉ huỷ khi đã từng ở trong scene rồi bị gỡ, hoặc chờ quá lâu.
      if (s.seen || now - s.born > 30000) { s.dispose(); if (s.rt && s.rt.phys === s) s.rt.phys = null; }
      continue;
    }
    if (s.rt.holder.visible) { models.add(s.rig.model); live.push(s); }
  }
  for (const m of models) m.updateWorldMatrix(true, true);
  for (const s of live) s.step(dt);
}
