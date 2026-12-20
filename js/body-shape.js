/* ============================================================
   body-shape.js — chỉnh tỉ lệ cơ thể: đầu, cổ, vai, ngực, eo, hông, mông, tay, đùi, cẳng chân, bàn tay, bàn chân.

   Cách hoạt động
   - Chỉ biến dạng ĐỈNH (mesh) theo trọng số skin của từng nhóm xương. Xương và animation KHÔNG bị đổi.
   - Thân gốc của nhân vật luôn bị biến dạng. Đồ mặc (mesh có userData.pieceUid hoặc nằm trong holder_*) mặc định giữ nguyên →
     muốn "ngực to bị lòi ra khỏi áo" thì thu nhỏ vùng ngực của thân, áo vẫn giữ nguyên.
   - Đồ mặc là SkinnedMesh đã bind vào xương nhân vật (áo, quần, váy…) mà có userData.followBody = true (character-kit đặt theo
     group.followBody, tick "Co giãn theo cơ thể" ở trang Custom) thì bị biến dạng GIỐNG HỆT thân: tay to → tay áo to, ngực nhỏ → ngực áo nhỏ.
     Đồ gắn cứng vào 1 xương (không skin) được co giãn / dời theo vùng xương nó gắn vào (mặc định bật; tắt bằng bỏ tick “Co giãn theo cơ thể gốc”).
   - Đồ skin KHÔNG bật followBody mà có userData.ownShape (character-kit đặt theo group.shape) thì chỉ bị biến dạng theo shape RIÊNG của món đó:
     thân gốc và các đồ khác không đổi ("chỉ co giãn xương ở item đó").
   - Gọi lại lúc nào cũng được: mỗi lần gọi đều khôi phục đỉnh gốc rồi áp lại từ đầu (idempotent). Đồ tắt followBody được trả về nguyên bản.
   - Không phụ thuộc three.js (chỉ đọc mảng số), dùng được ở Custom, Studio, hoặc bất kỳ trang nào.

   Dữ liệu lưu: shape = { chest: {k: 0.9, y: 1.2, z: 0.85}, arms: {y: 1.15, x: 1.1}, ... }   (1 = 100 %, trường nào bằng 1 thì có thể bỏ)
     k = kích thước chung (thân: nhân vào rộng + sâu; tay/chân/vai: độ dày) · y = DÀI (dọc theo xương; thân thì là chiều cao)
     x = RỘNG (ngang) · z = SÂU (trước–sau, tính ở pose gốc). Mọi vùng đều có đủ dài / rộng / sâu.
   Dài của vùng có "đoạn" (vai, tay, đùi, cẳng chân, cổ, ngực, eo): kéo dãn đoạn đó và DỜI phần phía sau (bàn tay, bàn chân, đầu, vai…) theo,
     nên không hở ở khớp. Chỉ sửa đỉnh mesh — xương và animation vẫn nguyên (bàn tay xoay quanh cổ tay gốc nên kéo dài tay quá nhiều thì khớp cổ tay hơi lệch khi gập mạnh).

   Cách dùng
     import {applyBodyShape, availableRegions, mountBodyPanel} from './body-shape.js';
     const rig = buildRig(model);                  // model đang ở rest pose
     applyBodyShape(model, rig, shape);            // gọi NGAY sau buildRig, trước khi gắn đồ (lần gọi đầu ghi nhớ khung toạ độ)
     mountBodyPanel(div, shape, {avail: availableRegions(rig), onInput: s => applyBodyShape(model, rig, s), onChange: save});
   ============================================================ */

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clampS = v => Math.min(4, Math.max(0.01, v));   // thanh kéo 1–200 %; k × ngang/dày/cao có thể nhân lên tới 4 lần

/* ---------- ma trận 4x4 (cột trước, như three.js) ---------- */
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
function inv4(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!d) return null; d = 1 / d;
  return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
}

/* ---------- Các nhóm xương dùng để lấy trọng số ---------- */
const KEYS = ['head', 'headTop', 'neck', 'lSho', 'rSho', 'spine', 'spine1', 'spine2', 'hips', 'lArm', 'rArm', 'lFore', 'rFore', 'lHand', 'rHand', 'lUp', 'rUp', 'lLeg', 'rLeg', 'lFoot', 'rFoot', 'lToe', 'rToe'];
const KI = Object.fromEntries(KEYS.map((k, i) => [k, i]));

const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const avg = (...p) => [0, 1, 2].map(i => p.reduce((s, q) => s + q[i], 0) / p.length);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Hai trục vuông góc với trục xương `a`: [Rộng, Sâu]. Sâu = hướng trước–sau (trục Z thế giới); xương nằm dọc Z (bàn chân) thì Sâu = hướng lên (Y). */
function perpBasis(a) { const r = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], d = a[0] * r[0] + a[1] * r[1] + a[2] * r[2], D = nrm([r[0] - d * a[0], r[1] - d * a[1], r[2] - d * a[2]]); return [nrm(cross(a, D)), D]; }
const LR = ['l', 'r'], UP = [0, 1, 0];
const armKeys = s => [s + 'Arm', s + 'Fore', s + 'Hand'];
const upperKeys = ['neck', 'head', 'headTop', 'lSho', 'rSho', ...armKeys('l'), ...armKeys('r')];   // mọi xương phía trên ngực: dời theo khi ngực / eo dài ra
const H_LIMB = 'Thanh chính = độ dày (rộng + sâu). “Dài” kéo dài / rút ngắn; phần phía sau (bàn tay, bàn chân…) tự dời theo.';
const H_TORSO = '“Dài” kéo dài / rút ngắn đoạn này; phần phía trên (cổ, đầu, vai, tay) tự dời theo.';
const limbSt = (g, s, kcKeys, a0, a1, ds) => ({kc: Object.fromEntries(kcKeys.map(k => [s + k, 1])), ds: ds.map(k => s + k), a: g.p(s + a0), axis: nrm(sub(g.p(s + a1), g.p(s + a0))), len: dist3(g.p(s + a1), g.p(s + a0))});

/**
 * Mỗi vùng: kind 'free' (co giãn quanh một điểm theo 3 trục: rộng · dài · sâu — mặc định trục thế giới X · Y · Z, hoặc u.basis = [rộng, dài, sâu])
 * hoặc 'limb' (độ dày vuông góc trục xương, mờ dần ở hai đầu theo env).
 * ax = các trục có thanh chỉnh riêng (luôn 'xyz'); k luôn có. mask(p) giới hạn vùng theo vị trí (0..1).
 * ky: k có nhân vào chiều dài (y) không (head / bầu ngực / mông / bàn tay / bàn chân: có; hông: không).
 * stretch(g): vùng có \"đoạn\" — trường Dài kéo dãn đoạn rồi dời các xương ds phía sau theo, trả về [{kc, ds, a, axis, len}].
 * units(g) trả về danh sách đơn vị (trái/phải tách riêng nếu cần) hoặc null nếu nhân vật thiếu xương.
 */
export const BODY_REGIONS = [
  {id: 'head', label: 'Đầu', icon: '🗣️', kind: 'free', ax: 'xyz', ky: true, units: g => g.has('head') && [{kc: {head: 1, headTop: 1}, piv: g.p('head')}]},
  {id: 'neck', label: 'Cổ', icon: '🦒', kind: 'free', ax: 'xyz', hint: '“Dài” kéo dài / rút ngắn cổ; đầu dời theo.', units: g => g.has('neck') && [{kc: {neck: 1}, piv: g.p('neck')}],
    stretch: g => g.has('head') ? [{kc: {neck: 1}, ds: ['head', 'headTop'], a: g.p('neck'), axis: UP, len: g.p('head')[1] - g.p('neck')[1]}] : []},
  {id: 'shoulders', label: 'Vai', icon: '🤷', kind: 'limb', ax: 'xyz', hint: H_LIMB, units: g => LR.every(s => g.has(s + 'Sho', s + 'Arm')) && LR.map(s => ({kc: {[s + 'Sho']: 1}, piv: g.p(s + 'Sho'), axis: nrm(sub(g.p(s + 'Arm'), g.p(s + 'Sho'))), len: dist3(g.p(s + 'Arm'), g.p(s + 'Sho')), env: [0, 0.2, 0.6, 1]})),
    stretch: g => LR.map(s => limbSt(g, s, ['Sho'], 'Sho', 'Arm', ['Arm', 'Fore', 'Hand']))},
  {id: 'chest', label: 'Ngực / thân trên', icon: '👕', kind: 'free', ax: 'xyz', hint: H_TORSO, units: g => g.has('spine2') && [{kc: {spine2: 1, spine1: 0.35}, piv: g.p('spine2')}],
    stretch: g => { const top = g.has('neck') ? g.p('neck') : g.has('head') ? g.p('head') : null; return top ? [{kc: {spine2: 1, spine1: 0.35}, ds: upperKeys, a: g.p('spine2'), axis: UP, len: top[1] - g.p('spine2')[1]}] : []; }},
  {id: 'bust', label: 'Bầu ngực', icon: '🍈', kind: 'free', ax: 'xyz', ky: true, hint: 'Chỉ phần phía trước ngực — dùng khi ngực lòi ra khỏi áo',
    units: g => g.has('spine2') && [{kc: {spine2: 1, spine1: 0.6}, piv: p => [g.cx + (p[0] >= g.cx ? 1 : -1) * g.halfW * 0.4, g.p('spine2')[1] + 0.04, g.p('spine2')[2]],
      mask: p => { const s = g.p('spine2'); return sm(0.0, 0.05, p[2] - s[2]) * (1 - sm(0.1, 0.18, Math.abs(p[1] - (s[1] + 0.04)))); }}]},
  {id: 'waist', label: 'Eo', icon: '⏳', kind: 'free', ax: 'xyz', hint: H_TORSO, units: g => g.has('spine') && [{kc: {spine: 1, spine1: 0.65}, piv: g.has('spine1') ? avg(g.p('spine'), g.p('spine1')) : g.p('spine')}],
    stretch: g => g.has('spine2') ? [{kc: {spine: 1, spine1: 0.65}, ds: ['spine2', ...upperKeys], a: g.p('spine'), axis: UP, len: g.p('spine2')[1] - g.p('spine')[1]}] : []},
  {id: 'hips', label: 'Hông', icon: '🍐', kind: 'free', ax: 'xyz', units: g => g.has('hips') && [{kc: {hips: 1}, piv: g.p('hips')}]},
  {id: 'butt', label: 'Mông', icon: '🍑', kind: 'free', ax: 'xyz', ky: true, hint: 'Chỉ phần phía sau hông / đùi trên',
    units: g => g.has('hips') && [{kc: {hips: 1, lUp: 0.8, rUp: 0.8}, piv: p => [g.cx + (p[0] >= g.cx ? 1 : -1) * g.halfT, g.p('hips')[1] - 0.07, g.p('hips')[2]],
      mask: p => { const h = g.p('hips'), dy = p[1] - h[1]; return sm(0.0, 0.05, h[2] - p[2]) * sm(-0.22, -0.14, dy) * (1 - sm(0.02, 0.09, dy)); }}]},
  {id: 'arms', label: 'Tay', icon: '💪', kind: 'limb', ax: 'xyz', hint: H_LIMB, units: g => LR.every(s => g.has(s + 'Arm', s + 'Hand')) && LR.map(s => ({kc: {[s + 'Arm']: 1, [s + 'Fore']: 1}, piv: g.p(s + 'Arm'), axis: nrm(sub(g.p(s + 'Hand'), g.p(s + 'Arm'))), len: dist3(g.p(s + 'Hand'), g.p(s + 'Arm')), env: [-1, -0.5, 0.5, 1]})),
    stretch: g => LR.map(s => limbSt(g, s, ['Arm', 'Fore'], 'Arm', 'Hand', ['Hand']))},
  {id: 'hands', label: 'Bàn tay', icon: '✋', kind: 'free', ax: 'xyz', ky: true, hint: '“Dài” theo chiều bàn tay (từ cổ tay ra đầu ngón).',
    units: g => LR.every(s => g.has(s + 'Hand') && (g.has(s + 'Fore') || g.has(s + 'Arm'))) && LR.map(s => { const f = g.p(g.has(s + 'Fore') ? s + 'Fore' : s + 'Arm'), a = nrm(sub(g.p(s + 'Hand'), f)), [w, d] = perpBasis(a); return {kc: {[s + 'Hand']: 1}, piv: g.p(s + 'Hand'), basis: [w, a, d]}; })},
  {id: 'thighs', label: 'Đùi', icon: '🦵', kind: 'limb', ax: 'xyz', hint: H_LIMB, units: g => LR.every(s => g.has(s + 'Up', s + 'Leg')) && LR.map(s => ({kc: {[s + 'Up']: 1}, piv: g.p(s + 'Up'), axis: nrm(sub(g.p(s + 'Leg'), g.p(s + 'Up'))), len: dist3(g.p(s + 'Leg'), g.p(s + 'Up')), env: [0, 0.25, 0.75, 1]})),
    stretch: g => LR.map(s => limbSt(g, s, ['Up'], 'Up', 'Leg', ['Leg', 'Foot', 'Toe']))},
  {id: 'calves', label: 'Cẳng chân', icon: '🦶', kind: 'limb', ax: 'xyz', hint: H_LIMB, units: g => LR.every(s => g.has(s + 'Leg', s + 'Foot')) && LR.map(s => ({kc: {[s + 'Leg']: 1}, piv: g.p(s + 'Leg'), axis: nrm(sub(g.p(s + 'Foot'), g.p(s + 'Leg'))), len: dist3(g.p(s + 'Foot'), g.p(s + 'Leg')), env: [0, 0.2, 0.7, 1]})),
    stretch: g => LR.map(s => limbSt(g, s, ['Leg'], 'Leg', 'Foot', ['Foot', 'Toe']))},
  {id: 'feet', label: 'Bàn chân', icon: '👣', kind: 'free', ax: 'xyz', ky: true, hint: '“Dài” theo chiều bàn chân (gót → mũi), “Sâu” = độ dày bàn chân.',
    units: g => LR.every(s => g.has(s + 'Foot')) && LR.map(s => { const f = g.p(s + 'Foot'), t = g.has(s + 'Toe') ? g.p(s + 'Toe') : null, hx = t ? t[0] - f[0] : 0, hz = t ? t[2] - f[2] : 0, h = Math.hypot(hx, hz), a = h > 1e-3 ? [hx / h, 0, hz / h] : [0, 0, 1]; return {kc: {[s + 'Foot']: 1, [s + 'Toe']: 1}, piv: f, basis: [nrm(cross(UP, a)), a, UP]}; })}
];
const RID = Object.fromEntries(BODY_REGIONS.map(r => [r.id, r]));

/* ---------- Bối cảnh rig: vị trí rest (thế giới) + các mốc phụ ---------- */
function makeCtx(rig) {
  const g = {
    p: k => { const v = rig.pos(k); return v ? [v.x, v.y, v.z] : null; },
    has: (...ks) => ks.every(k => !!rig.bone(k))
  };
  const L = g.p('lArm') || g.p('lSho'), R = g.p('rArm') || g.p('rSho'), U1 = g.p('lUp'), U2 = g.p('rUp'), H = g.p('hips');
  g.cx = L && R ? (L[0] + R[0]) / 2 : H ? H[0] : 0;
  g.halfW = L && R ? Math.abs(L[0] - R[0]) / 2 : 0.2;
  g.halfT = U1 && U2 ? Math.abs(U1[0] - U2[0]) / 2 : 0.09;
  return g;
}
/** Ghi nhớ khung toạ độ ngay sau buildRig (gọi khi model chưa bị dời/co giãn) — để các lần chỉnh sau vẫn đúng dù model đã được đặt vào cảnh. */
export function bindBodyFrame(model, rig) { model.updateMatrixWorld(true); FRAME.set(rig, Array.from(model.matrixWorld.elements)); }
/** Danh sách id vùng dùng được với nhân vật này (đủ xương). */
export function availableRegions(rig) {
  const g = makeCtx(rig);
  return BODY_REGIONS.filter(r => { try { const u = r.units(g); return Array.isArray(u) && u.length && u.every(Boolean); } catch (e) { return false; } }).map(r => r.id);
}

/* ---------- Dữ liệu shape ---------- */
const FIELDS = ['k', 'x', 'y', 'z'];
export function cleanShape(shape) {
  const out = {};
  for (const [id, v] of Object.entries(shape || {})) {
    if (!RID[id] || !v) continue;
    const o = {}; for (const f of FIELDS) if (Number.isFinite(+v[f]) && Math.abs(+v[f] - 1) >= 0.005) o[f] = Math.round(+v[f] * 1000) / 1000;
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}
export const isShapeEmpty = shape => !Object.keys(cleanShape(shape)).length;
const getF = (v, f) => (v && Number.isFinite(+v[f]) && +v[f] > 0 ? +v[f] : 1);
function scalesOf(r, v) {
  const k = getF(v, 'k'), x = getF(v, 'x'), y = getF(v, 'y'), z = getF(v, 'z');
  if (r.kind === 'limb') return {w: clampS(k * x), d: clampS(k * z), L: clampS(y)};   // w = rộng, d = sâu (độ dày theo k), L = dài
  // vùng có đoạn (stretch): chiều dài do bước kéo dãn lo, phần co giãn quanh điểm chỉ lo rộng + sâu
  return {s: [clampS(k * x), clampS(r.stretch ? 1 : r.ky ? k * y : y), clampS(k * z)], L: clampS(y)};
}

/* ---------- Áp dụng lên mesh ---------- */
const STATE = new WeakMap();   // mesh -> {geo, pos0, nor0}
const FRAME = new WeakMap();   // rig  -> ma trận thế giới của model lúc dựng rig
const WX = [1, 0, 0], WY = [0, 1, 0], WZ = [0, 0, 1];

/** 0 = không xử lý · 1 = mesh thân gốc · 2 = SkinnedMesh của đồ mặc (chỉ biến dạng khi userData.followBody) */
function meshKind(m) {
  if (!m.isSkinnedMesh || !m.geometry || !m.skeleton) return 0;
  if (!m.geometry.attributes.skinIndex || !m.geometry.attributes.skinWeight) return 0;
  for (let o = m; o; o = o.parent) if (o.userData && o.userData.pieceUid || /^holder_/.test(o.name || '')) return 2;
  return 1;
}
/** Trả đỉnh về nguyên bản (đồ vừa tắt "co giãn theo cơ thể"). Mesh chưa từng bị sửa thì không làm gì. */
function restoreMesh(m) {
  const st = STATE.get(m); if (!st) return;
  const P = st.geo.attributes.position, N = st.geo.attributes.normal;
  P.array.set(st.pos0); if (N && st.nor0) N.array.set(st.nor0);
  P.needsUpdate = true; if (N) N.needsUpdate = true;
  st.geo.boundingBox = null; st.geo.boundingSphere = null;
}
function stateOf(m) {
  let st = STATE.get(m);
  if (st && m.geometry !== st.geo) { STATE.delete(m); st = null; }   // geometry vừa bị thay (làm mượt riêng món…) → nhân bản lại từ geometry mới
  if (!st) {
    const geo = m.geometry.clone();   // geometry có thể đang dùng chung giữa các bản clone nhân vật → luôn sửa trên bản riêng
    m.geometry = geo;
    st = {geo, pos0: Float32Array.from(geo.attributes.position.array), nor0: geo.attributes.normal ? Float32Array.from(geo.attributes.normal.array) : null};
    STATE.set(m, st);
    m.userData.bsBase = {pos0: st.pos0, nor0: st.nor0};   // đỉnh nguyên bản (chưa biến dạng) cho character-kit dựng lại geometry
  }
  return st;
}

/** Biến dạng MỘT điểm (toạ độ thế giới lúc dựng rig) theo danh sách units và trọng số xương acc — cùng công thức với vòng lặp đỉnh bên dưới, bỏ phần pháp tuyến. */
function warpPoint(units, acc, p0) {
  const p = p0.slice();
  for (const u of units) {
    if (u.str) continue;
    let w = 0; for (const [k, c] of u.kc) w += c * acc[k];
    if (w <= 1e-4) continue;
    w = Math.min(1, w); if (u.mask) w *= u.mask(p);
    if (w <= 1e-4) continue;
    const piv = typeof u.piv === 'function' ? u.piv(p) : u.piv, d = [p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]];
    const [e0, e1, e2] = u.e;
    let s0, s1, s2;
    if (u.limb) {
      const t = (d[0] * e0[0] + d[1] * e0[1] + d[2] * e0[2]) / u.len, ev = u.env;
      w *= sm(ev[0], ev[1], t) * (1 - sm(ev[2], ev[3], t));
      if (w <= 1e-4) continue;
      s0 = 1; s1 = 1 + w * (u.s1 - 1); s2 = 1 + w * (u.s2 - 1);
    } else { s0 = 1 + w * (u.s[0] - 1); s1 = 1 + w * (u.s[1] - 1); s2 = 1 + w * (u.s[2] - 1); }
    const d0 = d[0] * e0[0] + d[1] * e0[1] + d[2] * e0[2], d1 = d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d2 = d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2];
    for (let q = 0; q < 3; q++) p[q] += (s0 - 1) * d0 * e0[q] + (s1 - 1) * d1 * e1[q] + (s2 - 1) * d2 * e2[q];
  }
  for (const u of units) {
    if (!u.str) continue;
    let wk = 0, wd = 0; for (const [k, c] of u.kc) wk += c * acc[k]; for (const k of u.ds) wd += acc[k];
    if (wk + wd <= 1e-4) continue;
    const ax = u.axis, t = ((p0[0] - u.a[0]) * ax[0] + (p0[1] - u.a[1]) * ax[1] + (p0[2] - u.a[2]) * ax[2]) / u.len, tc = Math.min(1, Math.max(0, t));
    const dl = (u.L - 1) * u.len * (wk * tc + wd);
    if (dl) { p[0] += dl * ax[0]; p[1] += dl * ax[1]; p[2] += dl * ax[2]; }
  }
  return p;
}
const FIT_H = 0.05;   // bước lấy vi phân (mét) để suy ra phép co giãn cục bộ tại tâm món đồ
/** Đồ GẮN CỨNG vào xương (mũ, kính, giày, phụ kiện…) không có đỉnh skin nên không bị biến dạng như thân. Thay vào đó, lấy phép biến dạng của thân tại TÂM món đồ
 *  (vị trí mới + ma trận co giãn cục bộ) rồi đặt vào nhóm `fit` của đồ → đồ to / nhỏ / dời đúng theo vùng xương nó gắn vào. */
function fitRigid(h, units, acc, keyOf) {
  const rg = h.userData.rigid, fit = rg && rg.fit; if (!fit) return;
  const reset = () => { fit.position.set(0, 0, 0); fit.quaternion.set(0, 0, 0, 1); fit.scale.set(1, 1, 1); fit.updateMatrix(); };
  const k = h.parent ? keyOf(h.parent) : -1;
  if (!units || !units.length || k < 0) { reset(); return; }
  acc.fill(0); acc[k] = 1;
  const c = rg.c, D = warpPoint(units, acc, c), cols = [];
  for (let i = 0; i < 3; i++) {
    const a = c.slice(), b = c.slice(); a[i] += FIT_H; b[i] -= FIT_H;
    const pa = warpPoint(units, acc, a), pb = warpPoint(units, acc, b);
    cols.push([0, 1, 2].map(q => (pa[q] - pb[q]) / (2 * FIT_H)));
  }
  // toạ độ trong không gian `center` (gốc = tâm đồ): x' = (D(c) − c) + L·x
  fit.matrix.set(cols[0][0], cols[1][0], cols[2][0], D[0] - c[0], cols[0][1], cols[1][1], cols[2][1], D[1] - c[1], cols[0][2], cols[1][2], cols[2][2], D[2] - c[2], 0, 0, 0, 1);
  fit.matrix.decompose(fit.position, fit.quaternion, fit.scale);
  for (const q of ['x', 'y', 'z']) if (!(fit.scale[q] > 0.01)) fit.scale[q] = 0.01;
  fit.updateMatrix();
}

/**
 * Áp tỉ lệ cơ thể lên mọi mesh thân của `model`. Gọi lần đầu ngay sau buildRig (model chưa bị dời/co giãn thêm so với lúc dựng rig),
 * các lần sau gọi lại thoải mái. Trả về {meshes, regions} (số mesh đã xử lý, id các vùng đã áp).
 */
export function applyBodyShape(model, rig, shape, opts = {}) {
  model.updateMatrixWorld(true);
  if (opts.frame) FRAME.set(rig, Array.from(opts.frame));
  else if (!FRAME.has(rig)) FRAME.set(rig, Array.from(model.matrixWorld.elements));
  const frame = FRAME.get(rig), modelInv = inv4(Array.from(model.matrixWorld.elements));
  const g = makeCtx(rig);
  /** Dựng danh sách đơn vị biến dạng cho một shape (thân gốc, hoặc shape riêng của từng món đồ). */
  const buildUnits = sh => {
    const clean = cleanShape(sh), out = [], one = v => Math.abs(v - 1) < 1e-6;
    const keyList = kc => Object.entries(kc).filter(([k]) => k in KI && g.has(k)).map(([k, c]) => [KI[k], c]);
    for (const r of BODY_REGIONS) {
      const v = clean[r.id]; if (!v) continue;
      let us; try { us = r.units(g); } catch (e) { us = null; }
      if (!Array.isArray(us) || !us.length || !us.every(Boolean)) continue;
      const sc = scalesOf(r, v);
      for (const u of us) {
        const kc = keyList(u.kc);
        if (!kc.length) continue;
        if (r.kind === 'limb' ? one(sc.w) && one(sc.d) : sc.s.every(one)) continue;   // chỉ đổi chiều dài → không cần bước co giãn quanh điểm
        const unit = {id: r.id, kc, piv: u.piv, mask: u.mask, limb: r.kind === 'limb'};
        if (unit.limb) { const a = u.axis, [b, c] = perpBasis(a); unit.e = [a, b, c]; unit.s1 = sc.w; unit.s2 = sc.d; unit.len = u.len || 1; unit.env = u.env; }
        else { unit.e = u.basis || [WX, WY, WZ]; unit.s = sc.s; }
        out.push(unit);
      }
      if (r.stretch && !one(sc.L)) {   // chiều dài: kéo dãn đoạn rồi dời các xương phía sau
        let ss; try { ss = r.stretch(g) || []; } catch (e) { ss = []; }
        for (const u of ss) {
          const kc = keyList(u.kc), ds = (u.ds || []).filter(k => k in KI && g.has(k)).map(k => KI[k]);
          if (!kc.length || !(u.len > 0.01)) continue;
          out.push({id: r.id, str: true, kc, ds, a: u.a, axis: u.axis, len: u.len, L: sc.L});
        }
      }
    }
    return out;
  };
  const bodyUnits = buildUnits(shape), ownCache = new Map();   // ownCache: shape riêng của từng món → units (mỗi shape dựng một lần mỗi lượt gọi)
  const unitsFor = sh => { let u = ownCache.get(sh); if (!u) { u = buildUnits(sh); ownCache.set(sh, u); } return u; };
  const usedIds = new Set(bodyUnits.map(u => u.id));
  // xương → khoá trọng số: xương không có tên chuẩn đi theo xương cha gần nhất có tên chuẩn (ngón tay → bàn tay, xương tóc → đầu…)
  const own = new Map(); for (const k of KEYS) { const b = rig.bone(k); if (b) own.set(b, KI[k]); }
  const keyOf = b => { for (let o = b; o; o = o.parent) if (own.has(o)) return own.get(o); return -1; };
  const acc = new Float32Array(KEYS.length);
  let meshes = 0, items = 0;
  model.traverse(m => {
    const kind = meshKind(m);
    if (!kind) return;
    // đồ skin: theo thân gốc (followBody) · hoặc theo shape RIÊNG của món (ownShape, khi không tick followBody) · còn lại giữ nguyên
    let units = bodyUnits;
    if (kind === 2 && !m.userData.followBody) {
      const own = m.userData.ownShape;
      if (own && !isShapeEmpty(own)) { units = unitsFor(own); for (const u of units) usedIds.add(u.id); }
      else { restoreMesh(m); return; }
    }
    const st = stateOf(m), geo = st.geo, P = geo.attributes.position, N = geo.attributes.normal, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
    P.array.set(st.pos0); if (N && st.nor0) N.array.set(st.nor0);
    if (kind === 2) items++; else meshes++;
    if (units.length) {
      const bk = m.skeleton.bones.map(keyOf);
      const local = m.bindMode === 'detached' ? m.bindMatrix.elements : m.matrixWorld.elements;
      // Thân: matrixWorld (đổi theo model) · Đồ skin (attached): bindMatrix đã gồm cả dời/xoay/co giãn của người dùng; khung = ma trận model lúc dựng rig
      const M = (kind === 2 && m.bindMode !== 'detached') ? mul(frame, Array.from(m.bindMatrix.elements)) : mul(frame, mul(modelInv, Array.from(local))), Mi = inv4(M);   // toạ độ đỉnh → toạ độ thế giới lúc dựng rig
      if (Mi) {
        const pa = P.array, na = N ? N.array : null;
        for (let i = 0, n = P.count; i < n; i++) {
          acc.fill(0); let any = false;
          for (let j = 0; j < 4; j++) { const w = SW.getComponent(i, j); if (w > 0) { const k = bk[SI.getComponent(i, j)]; if (k >= 0) { acc[k] += w; any = true; } } }
          if (!any) continue;
          const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
          let p = [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
          const p0 = p.slice();   // vị trí gốc: bước kéo dãn chiều dài tính theo toạ độ gốc nên cộng dồn được với bước co giãn quanh điểm
          let nv = null;
          if (na) { const a = na[i * 3], b = na[i * 3 + 1], c = na[i * 3 + 2]; nv = [Mi[0] * a + Mi[1] * b + Mi[2] * c, Mi[4] * a + Mi[5] * b + Mi[6] * c, Mi[8] * a + Mi[9] * b + Mi[10] * c]; }
          let moved = false;
          for (const u of units) {
            if (u.str) continue;
            let w = 0; for (const [k, c] of u.kc) w += c * acc[k];
            if (w <= 1e-4) continue;
            w = Math.min(1, w); if (u.mask) w *= u.mask(p);
            if (w <= 1e-4) continue;
            const piv = typeof u.piv === 'function' ? u.piv(p) : u.piv, d = [p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]];
            const [e0, e1, e2] = u.e;
            let s0, s1, s2;
            if (u.limb) {
              const t = (d[0] * e0[0] + d[1] * e0[1] + d[2] * e0[2]) / u.len, ev = u.env;
              w *= sm(ev[0], ev[1], t) * (1 - sm(ev[2], ev[3], t));
              if (w <= 1e-4) continue;
              s0 = 1; s1 = 1 + w * (u.s1 - 1); s2 = 1 + w * (u.s2 - 1);
            } else { s0 = 1 + w * (u.s[0] - 1); s1 = 1 + w * (u.s[1] - 1); s2 = 1 + w * (u.s[2] - 1); }
            const d0 = d[0] * e0[0] + d[1] * e0[1] + d[2] * e0[2], d1 = d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d2 = d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2];
            for (let q = 0; q < 3; q++) p[q] += (s0 - 1) * d0 * e0[q] + (s1 - 1) * d1 * e1[q] + (s2 - 1) * d2 * e2[q];
            if (nv) { const n0 = nv[0] * e0[0] + nv[1] * e0[1] + nv[2] * e0[2], n1 = nv[0] * e1[0] + nv[1] * e1[1] + nv[2] * e1[2], n2 = nv[0] * e2[0] + nv[1] * e2[1] + nv[2] * e2[2]; for (let q = 0; q < 3; q++) nv[q] = n0 / s0 * e0[q] + n1 / s1 * e1[q] + n2 / s2 * e2[q]; }
            moved = true;
          }
          // Dài: vertex của chính đoạn xương (kc) được kéo dãn theo vị trí dọc trục (t: 0 → 1);
          // vertex thuộc xương phía sau (ds: bàn tay, đầu, vai…) dời CỨNG đúng bằng phần dài thêm — dù nằm ở đâu (tay chống hông / thả xuống vẫn không méo)
          for (const u of units) {
            if (!u.str) continue;
            let wk = 0, wd = 0; for (const [k, c] of u.kc) wk += c * acc[k]; for (const k of u.ds) wd += acc[k];
            if (wk + wd <= 1e-4) continue;
            const ax = u.axis, t = ((p0[0] - u.a[0]) * ax[0] + (p0[1] - u.a[1]) * ax[1] + (p0[2] - u.a[2]) * ax[2]) / u.len, tc = Math.min(1, Math.max(0, t));
            const dl = (u.L - 1) * u.len * (wk * tc + wd);
            if (!dl) continue;
            p[0] += dl * ax[0]; p[1] += dl * ax[1]; p[2] += dl * ax[2];
            if (nv && t > 0 && t < 1 && wk > 0) { const sa = 1 + wk * (u.L - 1), na0 = nv[0] * ax[0] + nv[1] * ax[1] + nv[2] * ax[2], f = na0 / sa - na0; nv[0] += f * ax[0]; nv[1] += f * ax[1]; nv[2] += f * ax[2]; }
            moved = true;
          }
          if (!moved) continue;
          pa[i * 3] = Mi[0] * p[0] + Mi[4] * p[1] + Mi[8] * p[2] + Mi[12]; pa[i * 3 + 1] = Mi[1] * p[0] + Mi[5] * p[1] + Mi[9] * p[2] + Mi[13]; pa[i * 3 + 2] = Mi[2] * p[0] + Mi[6] * p[1] + Mi[10] * p[2] + Mi[14];
          if (nv) {
            const a = M[0] * nv[0] + M[1] * nv[1] + M[2] * nv[2], b = M[4] * nv[0] + M[5] * nv[1] + M[6] * nv[2], c = M[8] * nv[0] + M[9] * nv[1] + M[10] * nv[2], l = Math.hypot(a, b, c) || 1;
            na[i * 3] = a / l; na[i * 3 + 1] = b / l; na[i * 3 + 2] = c / l;
          }
        }
      }
    }
    P.needsUpdate = true; if (N) N.needsUpdate = true;
    geo.boundingBox = null; geo.boundingSphere = null;
  });
  // đồ gắn cứng vào xương: theo thân (mặc định) hoặc theo shape riêng của món
  let rigid = 0;
  model.traverse(h => {
    if (!h.userData || !h.userData.rigid || !/^holder_/.test(h.name || '')) return;
    const ud = h.userData;
    let units = null;
    if (ud.followBody !== false) units = bodyUnits;
    else if (ud.ownShape && !isShapeEmpty(ud.ownShape)) { units = unitsFor(ud.ownShape); for (const u of units) usedIds.add(u.id); }
    fitRigid(h, units, acc, keyOf); rigid++;
  });
  return {meshes, items, rigid, regions: [...usedIds]};
}

/* ============================================================
   Giao diện: danh sách vùng, mỗi vùng 1 thanh "Kích thước" + (tuỳ chọn) ngang / cao / dày
   ============================================================ */
const CSS = `.bs{font-size:12px}.bs-top{display:flex;gap:6px;align-items:center;justify-content:space-between;margin:2px 0 8px;color:var(--muted,#9da3b4);font-size:11px}
.bs-top button,.bs-rs{padding:2px 8px;font-size:11px}.bs-row{border:1px solid var(--line,#303442);border-radius:8px;padding:6px 8px;margin-bottom:6px;background:var(--p2,#222531)}
.bs-row.on{border-color:var(--ac,#9a83ff)}.bs-h{display:flex;align-items:center;gap:6px}.bs-h b{flex:1;font-weight:650}.bs-v{min-width:42px;text-align:right;color:var(--muted,#9da3b4);font-variant-numeric:tabular-nums}
.bs-row input[type=range]{width:100%;margin:6px 0 0}.bs-row details{margin-top:4px}.bs-row summary{cursor:pointer;color:var(--muted,#9da3b4);font-size:11px}.bs-sub{display:grid;grid-template-columns:54px 1fr 40px;gap:6px;align-items:center;margin-top:4px}
.bs-sub span:last-child{text-align:right;color:var(--muted,#9da3b4)}.bs-hint{color:var(--muted,#9da3b4);font-size:11px;margin-top:2px}.bs-note{color:var(--muted,#9da3b4);font-size:11px;margin-top:6px}`;
const AXL = {y: 'Dài', x: 'Rộng', z: 'Sâu'}, AXO = ['y', 'x', 'z'];
const pct = v => Math.round(getF({v}, 'v') * 100) + '%';

/**
 * Dựng giao diện vào `host`. `shape` được sửa trực tiếp.
 * opts: avail (mảng id vùng dùng được; mặc định tất cả) · hint / note (chữ đầu / cuối bảng, tuỳ chọn) · onInput(shape) khi đang kéo · onChange(shape) khi thả/lưu · min, max (%, mặc định 1–200)
 * Trả về {refresh(), destroy()}.
 */
export function mountBodyPanel(host, shape, opts = {}) {
  if (!document.getElementById('bs-css')) { const st = document.createElement('style'); st.id = 'bs-css'; st.textContent = CSS; document.head.appendChild(st); }
  const avail = new Set(opts.avail || BODY_REGIONS.map(r => r.id)), min = opts.min || 1, max = opts.max || 200;
  const rows = BODY_REGIONS.filter(r => avail.has(r.id));
  const slider = (rid, f, val) => `<input type="range" data-bs-r="${rid}" data-bs-f="${f}" min="${min}" max="${max}" step="1" value="${Math.round(val * 100)}">`;
  const html = () => `<div class="bs"><div class="bs-top"><span>${opts.hint || 'Kéo thanh để thu / phóng từng vùng của thân; mở “Chỉnh riêng dài / rộng / sâu” để chỉnh từng chiều. Đồ mặc giữ nguyên, trừ đồ bật “Co giãn theo cơ thể”.'}</span><button type="button" data-bs-all>↺ Đặt lại hết</button></div>` +
    rows.map(r => {
      const v = shape[r.id] || {}, sub = AXO.filter(a => r.ax.includes(a));
      return `<div class="bs-row${shape[r.id] && Object.keys(cleanShape({[r.id]: v})).length ? ' on' : ''}" data-bs-row="${r.id}"><div class="bs-h"><span>${r.icon}</span><b>${r.label}</b><span class="bs-v" data-bs-val="${r.id}">${pct(v.k)}</span><button type="button" class="bs-rs" data-bs-rs="${r.id}" title="Đặt lại vùng này">↺</button></div>` +
        `<div class="bs-hint"${r.hint ? '' : ' hidden'}>${r.hint || ''}</div>` + slider(r.id, 'k', getF(v, 'k')) +
        (sub.length ? `<details${sub.some(a => getF(v, a) !== 1) ? ' open' : ''}><summary>Chỉnh riêng dài / rộng / sâu</summary>${sub.map(a => `<div class="bs-sub"><span>${AXL[a]}</span>${slider(r.id, a, getF(v, a))}<span data-bs-sv="${r.id}.${a}">${pct(v[a])}</span></div>`).join('')}</details>` : '') + '</div>';
    }).join('') + (rows.length ? '' : '<div class="bs-note">Nhân vật này thiếu xương chuẩn nên chưa chỉnh được tỉ lệ.</div>') +
    `<div class="bs-note">${opts.note || 'Thân gốc (và đồ bật “Co giãn theo cơ thể”) bị biến dạng; xương và animation không đổi. Dài = dọc theo xương (thân: chiều cao), Rộng = ngang, Sâu = trước–sau (tính ở pose gốc).'}</div></div>`;
  let raf = 0;
  const fire = (final) => { if (final) { cancelAnimationFrame(raf); raf = 0; if (opts.onInput) opts.onInput(shape); if (opts.onChange) opts.onChange(shape); return; } if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (opts.onInput) opts.onInput(shape); }); };
  const mark = rid => { const row = host.querySelector(`[data-bs-row="${rid}"]`); if (row) row.classList.toggle('on', !!Object.keys(cleanShape({[rid]: shape[rid]})).length); };
  const onIn = e => {
    const t = e.target; if (!t.dataset || !t.dataset.bsR) return;
    const rid = t.dataset.bsR, f = t.dataset.bsF, v = Math.round(+t.value) / 100;
    (shape[rid] = shape[rid] || {})[f] = v;
    if (f === 'k') host.querySelector(`[data-bs-val="${rid}"]`).textContent = Math.round(v * 100) + '%';
    else host.querySelector(`[data-bs-sv="${rid}.${f}"]`).textContent = Math.round(v * 100) + '%';
    mark(rid); fire(false);
  };
  const onCh = e => { if (e.target.dataset && e.target.dataset.bsR) fire(true); };
  const onClk = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.bsRs) { delete shape[b.dataset.bsRs]; render(); fire(true); }
    else if ('bsAll' in b.dataset) { for (const k of Object.keys(shape)) delete shape[k]; render(); fire(true); }
  };
  const render = () => { host.innerHTML = html(); };
  render();
  host.addEventListener('input', onIn); host.addEventListener('change', onCh); host.addEventListener('click', onClk);
  return {refresh: render, destroy() { cancelAnimationFrame(raf); host.removeEventListener('input', onIn); host.removeEventListener('change', onCh); host.removeEventListener('click', onClk); host.innerHTML = ''; }};
}
