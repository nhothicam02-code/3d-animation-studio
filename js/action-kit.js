/* ✨ Hành động tự sáng tạo: AI mô tả tư thế bằng GÓC KHỚP → Studio dựng thành clip xương cho cả cơ thể.
   Phần thuần (không đụng DOM / three) để kiểm thử bằng node: tests/action-kit.test.mjs.

   Luồng: AI viết "customActions" trong kịch bản JSON  →  sanitizeAction()  →  def gọn (lưu trong dự án: P.genClips)
          →  buildClip(def)  →  clip JSON đúng định dạng THREE.AnimationClip với tên xương Mixamo
          →  đi qua mapClip() như mọi clip thư viện (retarget sang mọi nhân vật).

   Cách tính (vì sao chạy đúng trên mọi rig):
     • Mỗi khớp có một phép xoay d (trục quy ước theo NHÂN VẬT: +x trái, +y lên, +z ra trước), đặt RELATIVE so với khớp cha đã xoay.
     • Quaternion cục bộ của xương Mixamo  =  inv(Rs_cha) · d · Rs_xương   (Rs = quaternion thế giới của dáng T-pose Mixamo, cùng bảng với js/retarget.js).
       d = 0 ⇒ đúng T-pose Mixamo, nên clip này retarget y hệt clip thư viện.
     • Chạm sàn: dựng lại khung xương (FK) bằng tỉ lệ Mixamo, lấy điểm thấp nhất của thân / chân / tay rồi tịnh tiến hông cho vừa chạm sàn
       (đứng, ngồi, quỳ, nằm, chống tay… đều không bay / không lún; muốn nhảy thì khai "lift"). */

const DEG = Math.PI / 180;
const r5 = v => Math.round(v * 1e5) / 1e5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(+v) ? +v : d);

/* ---------- Toán quaternion [x, y, z, w] ---------- */
const qm = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qi = a => [-a[0], -a[1], -a[2], a[3]];
const qn = a => { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; };
const qr = (x, y, z, deg) => { const h = deg * DEG / 2, s = Math.sin(h); return [x * s, y * s, z * s, Math.cos(h)]; };
const RX = d => qr(1, 0, 0, d), RY = d => qr(0, 1, 0, d), RZ = d => qr(0, 0, 1, d);
const qv = (q, v) => {   // xoay vector
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/* ---------- Dáng T-pose Mixamo (trùng MIXAMO_REST của js/retarget.js) + khung xương xấp xỉ để tính chạm sàn ---------- */
/* khóa: [cha, quaternion thế giới của T-pose, độ lệch so với khớp cha (mét, hệ thế giới T-pose), tên xương Mixamo] */
const SP = [0.00646, 0, 0, 0.99998], S0 = [-0.07372, 0, 0, 0.99728], S2 = [-0.06086, 0, 0, 0.99815];
const LA = [0.5, 0.5, -0.5, 0.5], RA = [0.5, -0.5, 0.5, 0.5];
const REST = {
  hips: [null, SP, [0, 1.0427, 0], 'Hips'],
  spine: ['hips', S0, [0, .089, 0], 'Spine'],
  spine1: ['spine', S0, [0, .105, 0], 'Spine1'],
  spine2: ['spine1', S2, [0, .12, 0], 'Spine2'],
  neck: ['spine2', S2, [0, .135, 0], 'Neck'],
  head: ['neck', S2, [0, .085, 0], 'Head'],
  lSho: ['spine2', [-0.45899, -0.53789, 0.55994, -0.43182], [.04, .112, 0], 'LeftShoulder'],
  lArm: ['lSho', LA, [.135, 0, 0], 'LeftArm'], lFore: ['lArm', LA, [.285, 0, 0], 'LeftForeArm'], lHand: ['lFore', LA, [.265, 0, 0], 'LeftHand'],
  rSho: ['spine2', [0.459, -0.53788, 0.55994, 0.43182], [-.04, .112, 0], 'RightShoulder'],
  rArm: ['rSho', RA, [-.135, 0, 0], 'RightArm'], rFore: ['rArm', RA, [-.285, 0, 0], 'RightForeArm'], rHand: ['rFore', RA, [-.265, 0, 0], 'RightHand'],
  lUp: ['hips', [0, 0.00391, 0.99999, 0], [.085, -.07, 0], 'LeftUpLeg'], lLeg: ['lUp', [0, -0.03421, 0.99941, 0], [0, -.455, 0], 'LeftLeg'], lFoot: ['lLeg', [0, 0.4291, 0.90326, 0], [0, -.42, 0], 'LeftFoot'],
  rUp: ['hips', [0, 0.0039, 0.99999, 0], [-.085, -.07, 0], 'RightUpLeg'], rLeg: ['rUp', [0, -0.0342, 0.99942, 0], [0, -.455, 0], 'RightLeg'], rFoot: ['rLeg', [0, 0.4291, 0.90326, 0], [0, -.42, 0], 'RightFoot'],
};
export const BONES = Object.keys(REST);               // 20 xương, cha đứng trước con
export const HIPS_H = REST.hips[2][1];                // độ cao hông khi đứng (m), khớp MIXAMO_HIPS_H = 104.27 cm
export const mixamoName = k => 'mixamorig' + REST[k][3];

/* Điểm chạm sàn: [khớp, độ lệch cục bộ (hệ thế giới T-pose, xoay theo khớp), bán kính (m)] */
const CONTACT = [
  ['hips', [0, 0, 0], .11], ['spine', [0, 0, 0], .1], ['spine2', [0, 0, 0], .11], ['neck', [0, 0, 0], .05], ['head', [0, .1, 0], .095],
  ['lSho', [0, 0, 0], .06], ['rSho', [0, 0, 0], .06], ['lFore', [0, 0, 0], .045], ['rFore', [0, 0, 0], .045],
  ['lHand', [0, 0, 0], .045], ['rHand', [0, 0, 0], .045], ['lHand', [.09, 0, 0], .04], ['rHand', [-.09, 0, 0], .04],
  ['lUp', [0, 0, 0], .09], ['rUp', [0, 0, 0], .09], ['lLeg', [0, 0, 0], .06], ['rLeg', [0, 0, 0], .06],
  ['lFoot', [0, 0, 0], .07], ['rFoot', [0, 0, 0], .07], ['lFoot', [0, -.07, .15], .025], ['rFoot', [0, -.07, .15], .025], ['lFoot', [0, -.03, -.06], .0667], ['rFoot', [0, -.03, -.06], .0667],
];

/* ---------- Khớp: tham số · [min, max, mặc định] (độ) ---------- */
const AX = (b, s, t) => ({ bend: b, side: s, twist: t });
const ARM = { elev: [0, 180, 8], az: [-150, 180, 90], twist: [-100, 100, 0] }, FORE = { bend: [0, 150, 12], twist: [-90, 90, 0] }, HAND = { bend: [-70, 70, 6], side: [-30, 30, 0] };
const SHO = { up: [-15, 45, 0], fwd: [-30, 35, 0] }, UP = { elev: [-40, 160, 3], az: [-60, 180, 0], twist: [-45, 45, 0] }, LEG = { bend: [0, 150, 3] }, FOOT = { point: [-45, 60, 0], tilt: [-25, 25, 0] };
export const PARAMS = {
  hips: AX([-180, 180, 0], [-120, 120, 0], [-180, 180, 0]),
  spine: AX([-35, 50, 0], [-30, 30, 0], [-40, 40, 0]), spine1: AX([-35, 50, 0], [-30, 30, 0], [-40, 40, 0]), spine2: AX([-30, 40, 0], [-25, 25, 0], [-40, 40, 0]),
  neck: AX([-45, 55, 0], [-40, 40, 0], [-75, 75, 0]), head: AX([-40, 45, 0], [-40, 40, 0], [-70, 70, 0]),
  lSho: SHO, rSho: SHO, lArm: ARM, rArm: ARM, lFore: FORE, rFore: FORE, lHand: HAND, rHand: HAND, lUp: UP, rUp: UP, lLeg: LEG, rLeg: LEG, lFoot: FOOT, rFoot: FOOT,
};
const ROOT_P = { x: [-30, 30, 0], z: [-30, 30, 0], lift: [0, 5, 0] };

/* Tên gọi khác của xương mà AI hay viết (không phân biệt hoa-thường, bỏ ký tự lạ) */
const ALIAS = {};
{
  const add = (k, ...names) => { ALIAS[k.toLowerCase()] = k; for (const n of names) ALIAS[n] = k; };
  add('hips', 'hip', 'pelvis', 'root'); add('spine', 'spine0', 'lowerback', 'abdomen'); add('spine1', 'chest'); add('spine2', 'upperchest');
  add('neck'); add('head');
  for (const [p, W] of [['l', 'left'], ['r', 'right']]) {
    add(p + 'Sho', W + 'shoulder', p + 'shoulder', W + 'clavicle'); add(p + 'Arm', W + 'arm', W + 'upperarm', p + 'upperarm');
    add(p + 'Fore', W + 'forearm', W + 'lowerarm', p + 'forearm', p + 'lowerarm', W + 'elbow'); add(p + 'Hand', W + 'hand', W + 'wrist', p + 'wrist');
    add(p + 'Up', W + 'upleg', W + 'thigh', W + 'upperleg', p + 'thigh', p + 'upperleg', p + 'upleg'); add(p + 'Leg', W + 'leg', W + 'lowerleg', W + 'shin', W + 'calf', W + 'knee', p + 'shin', p + 'calf', p + 'lowerleg');
    add(p + 'Foot', W + 'foot', W + 'ankle', p + 'ankle');
  }
}
export const canonBone = s => { const f = String(s ?? '').toLowerCase().replace(/^.*:/, '').replace(/^mixamorig/, '').replace(/[^a-z0-9]/g, ''); return ALIAS[f] || null; };

/* ---------- Phép xoay d của từng khớp theo tham số ---------- */
const isL = k => k[0] === 'l';
function axial(p) { return qm(qm(RX(p.bend), RZ(-p.side)), RY(p.twist)); }     // twist (quanh trục thân) trong cùng, bend ngoài cùng
function jointD(k, p) {
  switch (k) {
    case 'hips': case 'spine': case 'spine1': case 'spine2': case 'neck': case 'head': return axial(p);
    case 'lSho': return qm(RY(-p.fwd), RZ(p.up));
    case 'rSho': return qm(RY(p.fwd), RZ(-p.up));
    case 'lArm': return qm(qm(RY(p.az - 90), RZ(p.elev - 90)), RX(-p.twist));      // cánh tay: rơi theo elev, quay quanh người theo az, twist trong cùng
    case 'rArm': return qm(qm(RY(90 - p.az), RZ(90 - p.elev)), RX(-p.twist));
    case 'lFore': return qm(RY(-p.bend), RX(-p.twist));
    case 'rFore': return qm(RY(p.bend), RX(-p.twist));
    case 'lHand': return qm(RZ(-p.bend), RY(-p.side));
    case 'rHand': return qm(RZ(p.bend), RY(p.side));
    case 'lUp': return qm(qm(RY(p.az), RX(-p.elev)), RY(p.twist));
    case 'rUp': return qm(qm(RY(-p.az), RX(-p.elev)), RY(-p.twist));
    case 'lLeg': case 'rLeg': return RX(p.bend);
    case 'lFoot': return qm(RX(p.point), RZ(p.tilt));
    case 'rFoot': return qm(RX(p.point), RZ(-p.tilt));
  }
  return [0, 0, 0, 1];
}

/** Khóa chân (opt.lockLegs): hông là xương gốc nên phép xoay của nó kéo theo cả hai đùi (cúi gập → chân nhổng ra sau).
 *  Bù ngược phép xoay hông lên đùi để hướng đùi (và cả cẳng, bàn chân phía dưới) giữ như khi hông đứng yên;
 *  hông / lưng / đầu / tay vẫn xoay bình thường. Thân và chân nối nhau ở khớp háng nên vẫn liền, không rời. */
export const LEG_ROOTS = ['lUp', 'rUp'];
function jointD2(k, P, opt) {
  const d = jointD(k, P[k]);
  const w = opt ? (opt.lockW ?? (opt.lockLegs ? 1 : 0)) : 0;
  if (!w || !LEG_ROOTS.includes(k)) return d;
  const c = qm(qi(jointD('hips', P.hips)), d);
  if (w >= 1) return c;
  const sg = d[0] * c[0] + d[1] * c[1] + d[2] * c[2] + d[3] * c[3] < 0 ? -1 : 1;
  return qn(d.map((v, j) => v * (1 - w) + sg * c[j] * w));
}

/** Tư thế đủ tham số: lấy mặc định rồi ghi đè bằng pose (đã sanitize hoặc thô). */
export function fullPose(pose = {}) {
  const out = {};
  for (const k of BONES) { out[k] = {}; for (const [n, r] of Object.entries(PARAMS[k])) out[k][n] = num(pose[k] && pose[k][n], r[2]); }
  return out;
}

/** Quaternion cục bộ (hệ Mixamo) của 20 xương cho một tư thế: inv(Rs_cha) · d · Rs. */
export function poseToLocal(pose, opt) {
  const P = fullPose(pose), out = {};
  for (const k of BONES) { const par = REST[k][0]; out[k] = qn(qm(qm(par ? qi(REST[par][1]) : [0, 0, 0, 1], jointD2(k, P, opt)), REST[k][1])); }
  return out;
}

/** Khung xương (FK): trả { A: xoay tích lũy từng khớp, pos: vị trí (m, gốc dưới chân, hông ở 1.0427) } cho một tư thế. */
export function skeleton(pose, opt) {
  const P = fullPose(pose), A = {}, pos = {};
  for (const k of BONES) {
    const par = REST[k][0], d = jointD2(k, P, opt);
    if (!par) { A[k] = d; pos[k] = REST[k][2].slice(); continue; }
    pos[k] = vadd(pos[par], qv(A[par], REST[k][2]));
    A[k] = qm(A[par], d);
  }
  return { A, pos };
}

/** Hướng (đơn vị) của đoạn xương từ khớp cha tới khớp con trong tư thế. */
export function segmentDir(pose, from, to) {
  const { pos } = skeleton(pose), v = [pos[to][0] - pos[from][0], pos[to][1] - pos[from][1], pos[to][2] - pos[from][2]], l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const minContact = (pose, opt) => {
  const { A, pos } = skeleton(pose, opt); let m = Infinity;
  for (const [k, off, rad] of CONTACT) { const p = vadd(pos[k], qv(A[k], off)); m = Math.min(m, p[1] - rad); }
  return m;
};
const NEUTRAL_MIN = minContact({});
/** Độ tịnh tiến theo trục đứng (m) để điểm thấp nhất chạm sàn; đứng thả lỏng ⇒ 0. */
export function groundShift(pose, opt) { return NEUTRAL_MIN - minContact(pose, opt); }

/* ---------- Nội suy ---------- */
const EASE = {
  smooth: u => u * u * (3 - 2 * u), linear: u => u, in: u => u * u, out: u => 1 - (1 - u) * (1 - u), hold: u => (u >= 1 ? 1 : 0),
  back: u => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); },
};
export const EASES = ['flow', ...Object.keys(EASE)];

/** Chuẩn bị một đường cong tham số: thêm điểm đầu (mặc định) / cuối (khép vòng hoặc giữ), tính độ dốc PCHIP (mượt, không vọt). */
function prep(pts, def, dur, loop) {
  pts = pts.slice().sort((a, b) => a.t - b.t);
  if (!pts.length || pts[0].t > 1e-6) pts.unshift({ t: 0, v: def, ease: 'flow' });
  const last = pts[pts.length - 1];
  if (loop) { if (last.t < dur - 1e-6) pts.push({ t: dur, v: pts[0].v, ease: 'flow' }); else last.v = pts[0].v; }
  else if (last.t < dur - 1e-6) pts.push({ t: dur, v: last.v, ease: 'flow' });
  let ext = pts;
  const n = pts.length, cyc = loop && n >= 3;
  if (cyc) ext = [{ t: pts[n - 2].t - dur, v: pts[n - 2].v }, ...pts, { t: pts[1].t + dur, v: pts[1].v }];
  const m = ext.map(() => 0);
  for (let i = 1; i < ext.length - 1; i++) {
    const h0 = ext[i].t - ext[i - 1].t, h1 = ext[i + 1].t - ext[i].t, d0 = (ext[i].v - ext[i - 1].v) / (h0 || 1), d1 = (ext[i + 1].v - ext[i].v) / (h1 || 1);
    if (d0 * d1 <= 0) m[i] = 0;
    else { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d0 + w2 / d1); }
  }
  return { ext, m, off: cyc ? 1 : 0 };
}
function evalCurve(c, t) {
  const { ext, m, off } = c, n = ext.length - 2 * off;
  if (t <= ext[off].t) return ext[off].v;
  if (t >= ext[off + n - 1].t) return ext[off + n - 1].v;
  let i = off; while (i < off + n - 2 && t >= ext[i + 1].t) i++;
  const a = ext[i], b = ext[i + 1], h = b.t - a.t || 1, u = (t - a.t) / h, e = b.ease || 'flow';
  if (e !== 'flow' && EASE[e]) return a.v + (b.v - a.v) * EASE[e](u);
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a.v + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * b.v + (u3 - u2) * h * m[i + 1];
}

/* ---------- Kiểm tra / chuẩn hóa định nghĩa hành động ---------- */
export const MAX_KEYS = 48, MAX_DUR = 30, MAX_ACTIONS = 24;
const slug = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/**
 * Chuẩn hóa một hành động AI viết. raw: { id, name, dur, loop, ground, keys: [{ t, ease, root:{x,z,lift}, pose:{ bone:{ param:số } } }] }
 * Trả { def, warnings }: def chỉ chứa số hợp lệ đã kẹp giới hạn; warnings là tiếng Việt. Ném lỗi nếu không có key nào dùng được.
 */
export function sanitizeAction(raw, idx = 0) {
  const W = [];
  if (!raw || typeof raw !== 'object') throw new Error('hành động không phải đối tượng');
  const name = String(raw.name || raw.id || 'Hành động ' + (idx + 1)).slice(0, 60), tag = '“' + name + '”: ';
  const rk = Array.isArray(raw.keys) ? raw.keys : Array.isArray(raw.frames) ? raw.frames : Array.isArray(raw.keyframes) ? raw.keyframes : [];
  if (!rk.length) throw new Error(tag + 'không có "keys".');
  const dur = clamp(num(raw.dur ?? raw.duration, Math.max(2, ...rk.map(k => num(k && k.t, 0)))), .5, MAX_DUR);
  let clipped = 0, unknownB = new Set(), unknownP = new Set();
  const cl = (v, [a, b]) => { const x = clamp(v, a, b); if (x !== v) clipped++; return x; };
  const keys = [];
  for (const k of rk.slice(0, MAX_KEYS)) {
    if (!k || typeof k !== 'object') continue;
    const t = clamp(num(k.t ?? k.time, 0), 0, dur), key = { t: r5(t), pose: {} };
    const e = String(k.ease || '').toLowerCase(); if (EASES.includes(e) && e !== 'flow') key.ease = e;
    if (typeof k.lock === 'boolean') key.lock = k.lock;
    const root = k.root || {}; key.root = {};
    for (const [n, r] of Object.entries(ROOT_P)) if (root[n] !== undefined && Number.isFinite(+root[n])) key.root[n] = r5(cl(+root[n], r));
    for (const [bn, val] of Object.entries(k.pose || k.joints || k.bones || {})) {
      const b = canonBone(bn);
      if (!b) { unknownB.add(bn); continue; }
      if (!val || typeof val !== 'object') continue;
      for (const [pn, pv] of Object.entries(val)) {
        const r = PARAMS[b][pn];
        if (!r) { unknownP.add(bn + '.' + pn); continue; }
        if (!Number.isFinite(+pv) || pv === null || pv === '') continue;
        (key.pose[b] ||= {})[pn] = r5(cl(+pv, r));
      }
    }
    keys.push(key);
  }
  if (!keys.length) throw new Error(tag + 'không có key hợp lệ.');
  keys.sort((a, b) => a.t - b.t);
  const merged = [];                                      // gộp các key trùng thời điểm (key sau ghi đè key trước)
  for (const k of keys) {
    const p = merged[merged.length - 1];
    if (p && Math.abs(p.t - k.t) < 1e-4) { for (const b of Object.keys(k.pose)) p.pose[b] = { ...(p.pose[b] || {}), ...k.pose[b] }; p.root = { ...p.root, ...k.root }; if (k.lock !== undefined) p.lock = k.lock; if (k.ease) p.ease = k.ease; }
    else merged.push(k);
  }
  if (clipped) W.push(tag + clipped + ' góc vượt giới hạn cơ thể → đã kẹp lại.');
  if (unknownB.size) W.push(tag + 'bỏ qua xương lạ: ' + [...unknownB].slice(0, 6).join(', ') + '.');
  if (unknownP.size) W.push(tag + 'bỏ qua tham số lạ: ' + [...unknownP].slice(0, 6).join(', ') + '.');
  if (rk.length > MAX_KEYS) W.push(tag + 'quá nhiều key, chỉ dùng ' + MAX_KEYS + ' key đầu.');
  const id = slug(raw.id || raw.name) || 'hanh-dong-' + (idx + 1);
  return { def: { id, name, dur: r5(dur), loop: !!raw.loop, ground: raw.ground !== false, ...(raw.lockLegs ? { lockLegs: true } : {}), keys: merged }, warnings: W };
}

/* ---------- Dựng clip ---------- */
const FPS = 30;
function curves(def) {
  const dur = def.dur, loop = def.loop, byPath = new Map();
  const put = (path, t, v, ease) => { (byPath.get(path) || byPath.set(path, []).get(path)).push({ t, v, ease: ease || 'flow' }); };
  for (const k of def.keys) {
    for (const [b, ps] of Object.entries(k.pose || {})) for (const [pn, v] of Object.entries(ps)) put(b + '.' + pn, k.t, v, k.ease);
    for (const [n, v] of Object.entries(k.root || {})) put('root.' + n, k.t, v, k.ease);
  }
  const out = {};
  for (const b of BONES) for (const [pn, r] of Object.entries(PARAMS[b])) { const p = b + '.' + pn; if (byPath.has(p)) out[p] = prep(byPath.get(p), r[2], dur, loop); }
  for (const [n, r] of Object.entries(ROOT_P)) { const p = 'root.' + n; if (byPath.has(p)) out[p] = prep(byPath.get(p), r[2], dur, loop); }
  return out;
}

/** Tư thế (đủ tham số + root) của hành động tại thời điểm t giây. */
export function sampleAt(def, t, cv = curves(def)) {
  const P = {};
  for (const b of BONES) { P[b] = {}; for (const [pn, r] of Object.entries(PARAMS[b])) { const c = cv[b + '.' + pn]; P[b][pn] = c ? evalCurve(c, t) : r[2]; } }
  const root = {}; for (const [n, r] of Object.entries(ROOT_P)) { const c = cv['root.' + n]; root[n] = c ? evalCurve(c, t) : r[2]; }
  return { pose: P, root };
}

/** Dựng clip JSON (THREE.AnimationClip.parse) từ def đã sanitize. Vị trí hông tính bằng cm (tuyệt đối theo chiều cao) để mapClip giữ đúng độ cao nằm / ngồi. */
export function buildClip(def, fps = FPS) {
  const cv = curves(def), n = Math.max(2, Math.round(def.dur * fps) + 1), times = [], Q = {}, pv = [];
  for (const b of BONES) Q[b] = [];
  const prev = {};
  for (let i = 0; i < n; i++) {
    const t = def.dur * i / (n - 1), { pose, root } = sampleAt(def, t, cv), opt = { ...def, lockW: lockWeight(def, t) }, loc = poseToLocal(pose, opt);
    times.push(r5(t));
    for (const b of BONES) {
      let q = loc[b], p = prev[b];
      if (p && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];   // giữ cùng nửa cầu → nội suy không quay vòng dài
      prev[b] = q; Q[b].push(...q.map(r5));
    }
    const gy = def.ground === false ? 0 : groundShift(pose, opt);
    pv.push(r5(root.x * 100), r5((HIPS_H + gy + root.lift) * 100), r5(root.z * 100));
  }
  const tracks = BONES.map(b => ({ name: mixamoName(b) + '.quaternion', times, values: Q[b], type: 'quaternion' }));
  tracks.push({ name: mixamoName('hips') + '.position', times, values: pv, type: 'vector' });
  return { name: def.name, duration: r5(def.dur), tracks, uuid: 'gen-' + def.id, blendMode: 2500 };
}

/* ---------- Cảnh báo chất lượng chuyển động (chỉ gợi ý, không chặn) ---------- */
const WORD = (re) => new RegExp('(?:^|[^\\p{L}])(?:' + re + ')(?![\\p{L}])', 'iu');
const RE_SPIN = /(xoay|quay)\s+(\S+\s+)?(một\s+)?(vòng|tròn)|một\s+vòng|vòng\s+tròn|xoay\s+tròn/iu;
const RE_MOVE = WORD('xoay|quay|đi|chạy|bước|nhảy|dậm|múa|khiêu vũ|phi|lăn|trượt|ngã|nhún');
const RE_TRAVEL = WORD('đi|chạy|bước|phi');
const ang = (a, b) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / DEG;
/**
 * Soi một hành động đã sanitize và trả về danh sách gợi ý tiếng Việt (mảng rỗng = ổn). desc = mô tả người dùng gõ (không bắt buộc).
 * Chỉ nhìn hình học chuyển động: đổi dáng quá nhanh, xoay mà khóa chân, xoay ±180 bị ngược, thiếu bước chân / di chuyển, đứng đơ, quá ít key.
 */
export function lintAction(def, desc = '') {
  const out = [], T = x => (+x).toFixed(1), d = String(desc || '');
  if (!def || !Array.isArray(def.keys) || !def.keys.length) return out;
  const dur = def.dur, N = Math.max(2, Math.round(dur * FPS)), cv = curves(def), fr = [];
  for (let i = 0; i <= N; i++) {
    const t = dur * i / N, { pose, root } = sampleAt(def, t, cv), { A } = skeleton(pose, { lockLegs: false });
    fr.push({ t, pose, root, up: qv(A.hips, [0, 1, 0]), fwd: qv(A.hips, [0, 0, 1]) });
  }
  // 1) thân đổi nghiêng / gập quá nhanh (đứng ↔ nằm, ngã, bật dậy) mà thiếu key trung gian
  const W = Math.max(2, Math.round(.4 * FPS)); let reports = 0;
  for (let i = 0; i + W < fr.length && reports < 2; i++) {
    const a = ang(fr[i].up, fr[i + W].up);
    if (a > 60) { out.push('Từ ' + T(fr[i].t) + ' s đến ' + T(fr[i + W].t) + ' s thân đổi nghiêng / gập ' + Math.round(a) + '° chỉ trong 0.4 s (đứng ↔ nằm, ngã, bật dậy…) — chuyển pha quá nhanh, dễ trông như bật thẳng. Nhờ AI thêm 2 key trung gian hoặc kéo dài đoạn này.'); reports++; i += W; }
  }
  // 2) xoay quanh trục đứng mà vẫn khóa chân
  const tw = fr.map(f => f.pose.hips.twist), twMax = Math.max(...tw.map(Math.abs));
  if (def.lockLegs && !def.keys.some(k => k.lock === false) && twMax >= 45) out.push('hips.twist tới ' + Math.round(twMax) + '° nhưng "Khóa chân" đang bật nên chân không xoay theo (hai bàn chân lệch khỏi chỗ). Bỏ tick "Khóa chân" / đặt "lockLegs": false.');
  const bd = Math.max(...fr.map(f => Math.max(Math.abs(f.pose.hips.bend), Math.abs(f.pose.hips.side))));
  if (def.lockLegs && !def.keys.some(k => k.lock === false) && bd >= 60) out.push('hips nghiêng / gập tới ' + Math.round(bd) + '° nhưng "Khóa chân" đang bật nên chỉ thân trên nằm xuống, hai chân vẫn đứng thẳng (không ra dáng nằm / ngã / lộn). Bỏ tick "Khóa chân" / đặt "lockLegs": false.');
  // 3) hips.twist nhảy > 200° giữa hai key liền nhau mà không có "hold"
  const tk = def.keys.filter(k => k.pose && k.pose.hips && k.pose.hips.twist !== undefined);
  for (let i = 1; i < tk.length; i++) {
    const a = tk[i - 1].pose.hips.twist, b = tk[i].pose.hips.twist;
    if (Math.abs(b - a) > 200 && tk[i].ease !== 'hold') { out.push('hips.twist nhảy từ ' + Math.round(a) + '° sang ' + Math.round(b) + '° (t = ' + T(tk[i - 1].t) + ' → ' + T(tk[i].t) + ' s): thân sẽ quay NGƯỢC về qua 0° chứ không xoay tiếp. Muốn xoay trọn vòng: key +180, rồi key sát sau (0.03 s) −180 với ease "hold", rồi tiếp về 0.'); break; }
  }
  // 4) mô tả có xoay một vòng mà thân chưa xoay đủ
  let acc = 0, accMax = 0, prev = null;
  for (const f of fr) {
    if (Math.abs(f.fwd[1]) > .7) { prev = null; continue; }                 // đang nằm / lộn: hướng không còn nghĩa
    const y = Math.atan2(f.fwd[0], f.fwd[2]) / DEG;
    if (prev !== null) { let dd = y - prev; while (dd > 180) dd -= 360; while (dd < -180) dd += 360; acc += dd; accMax = Math.max(accMax, Math.abs(acc)); }
    prev = y;
  }
  if (RE_SPIN.test(d) && accMax < 300) out.push('Mô tả có xoay / đi một vòng nhưng thân chỉ xoay tối đa ' + Math.round(accMax) + '° (cần ≈ 360°). Xem công thức "Xoay một vòng" / "Đi xoay vòng tròn".');
  // 5) mô tả có di chuyển / xoay mà hai chân gần như đứng yên
  const rng = f => { const v = fr.map(f); return Math.max(...v) - Math.min(...v); };
  const legRange = Math.max(rng(f => f.pose.lUp.elev), rng(f => f.pose.rUp.elev), rng(f => f.pose.lLeg.bend), rng(f => f.pose.rLeg.bend));
  const mv = d.match(RE_MOVE);
  if (mv && legRange < 12) out.push('Mô tả có "' + mv[0].replace(/^[^\p{L}]/u, '') + '" nhưng hai chân gần như đứng yên (đùi / gối chỉ đổi ' + Math.round(legRange) + '°) — thêm key lUp / rUp / lLeg / rLeg để bước luân phiên, nhún, kiễng gót.');
  // 6) mô tả có đi / chạy mà nhân vật không dịch chuyển
  const travel = Math.max(rng(f => f.root.x), rng(f => f.root.z));
  if (RE_TRAVEL.test(d) && travel < .15) out.push('Mô tả có đi / chạy nhưng nhân vật gần như không dịch chuyển (root.x / root.z chỉ đổi ' + Math.round(travel * 100) + ' cm) nên chân bước tại chỗ. Thêm root.z tăng dần (bỏ qua nếu bạn định dịch chuyển bằng timeline).');
  // 7) đứng đơ: một đoạn ≥ 1.5 s mà không khớp nào đổi quá 1°
  const vec = f => { const v = []; for (const b of BONES) for (const pn of Object.keys(PARAMS[b])) v.push(f.pose[b][pn]); for (const n of Object.keys(ROOT_P)) v.push(f.root[n] * 100); return v; };
  const V = fr.map(vec); let best = { len: 0, s: 0 };
  for (let s = 0; s < V.length; s++) {
    let e = s; while (e + 1 < V.length && V[e + 1].every((x, k) => Math.abs(x - V[s][k]) < 1)) e++;
    if (e - s > best.len) best = { len: e - s, s };
  }
  const stillT = best.len / FPS;
  if (stillT >= 1.5) out.push('Từ ' + T(fr[best.s].t) + ' s đến ' + T(fr[best.s + best.len].t) + ' s (' + T(stillT) + ' s) nhân vật đứng yên hoàn toàn nên dễ trông như tượng. Thêm hơi thở / dồn trọng tâm nhẹ (spine2.bend ±1.5, vai up ±2, hips.side ±2).');
  // 8) quá ít key so với độ dài
  if (dur >= 3 && def.keys.length < dur) out.push('Clip dài ' + T(dur) + ' s mà chỉ có ' + def.keys.length + ' key — chuyển động dễ đơn điệu / trôi. Nhờ AI thêm key cho từng động tác (chuẩn bị, tới đích, dư chấn).');
  return out.map(s => 'Gợi ý: ' + s);
}

/* ---------- Phần prompt cho AI ---------- */
/** Khóa chân: 'on' luôn khóa · 'off' không khóa · 'auto' mở khóa riêng các key có hips xoay / gập lớn (và key kề bên). Trả true nếu vừa mở khóa. */
export function applyLock(def, mode = 'auto') {
  const big = k => { const h = (k && k.pose && k.pose.hips) || {}; return Math.abs(h.twist || 0) >= 45 || Math.abs(h.bend || 0) >= 60 || Math.abs(h.side || 0) >= 60; };
  if (mode !== 'auto') { for (const k of def.keys) delete k.lock; if (mode === 'on') def.lockLegs = true; else delete def.lockLegs; return false; }
  let opened = false;
  def.keys.forEach((k, i, a) => { if (k.lock === undefined && def.lockLegs && [a[i - 1], k, a[i + 1]].some(big)) { k.lock = false; opened = true; } });
  return opened;
}
/** Độ khóa chân tại thời điểm t (0 = mở, 1 = khóa): key.lock ghi đè def.lockLegs, chuyển êm giữa hai key. */
export function lockWeight(def, t) {
  const w = k => ((k.lock ?? !!def.lockLegs) ? 1 : 0), K = def.keys, i = K.findIndex(k => k.t >= t);
  if (i < 0) return w(K[K.length - 1]);
  if (i === 0) return w(K[0]);
  const u = (t - K[i - 1].t) / (K[i].t - K[i - 1].t || 1), s = u * u * (3 - 2 * u);
  return w(K[i - 1]) * (1 - s) + w(K[i]) * s;
}

export const CREATIVE = ['off', 'auto', 'full'];
export const CREATIVE_LABELS = {
  off: '📚 Chỉ dùng clip có sẵn (như cũ)',
  auto: '✨ Ưu tiên clip có sẵn · thiếu thì AI tự sáng tạo',
  full: '🎨 AI tự sáng tạo toàn bộ hành động',
};

export const ACTION_SCHEMA = `"customActions": [
  {
    "id": "cui-chao-lich-su",
    "name": "Cúi chào lịch sự",
    "dur": 4.4,
    "loop": false,
    "lockLegs": true,
    "keys": [
      { "t": 0, "pose": {} },
      { "t": 0.35, "ease": "smooth", "pose": { "spine1": { "bend": -3 }, "head": { "bend": -3 }, "lSho": { "up": 3 }, "rSho": { "up": 3 } } },
      { "t": 1.1, "ease": "smooth", "pose": { "hips": { "bend": 5 }, "spine": { "bend": 5 }, "spine1": { "bend": 5 }, "lSho": { "up": 0 }, "rSho": { "up": 0 } } },
      { "t": 1.3, "ease": "smooth", "pose": { "spine2": { "bend": 5 }, "neck": { "bend": 5, "twist": 2 }, "head": { "bend": 4, "side": 3 } } },
      { "t": 1.55, "ease": "smooth", "pose": { "lArm": { "elev": 12, "az": 25 }, "lFore": { "bend": 18 }, "rArm": { "elev": 10, "az": 30 }, "rFore": { "bend": 22 } } },
      { "t": 1.75, "ease": "back", "pose": { "neck": { "bend": 6 }, "head": { "bend": 6, "side": 2 } } },
      { "t": 2.5, "ease": "smooth", "pose": { "spine2": { "bend": 4.2 }, "lSho": { "up": 1.5 }, "rSho": { "up": 1.5 }, "head": { "bend": 5.5, "side": 1, "twist": -2 } } },
      { "t": 3.0, "ease": "smooth", "pose": { "spine2": { "bend": 5 }, "lSho": { "up": 0 }, "rSho": { "up": 0 } } },
      { "t": 3.5, "ease": "smooth", "pose": { "hips": { "bend": 0 }, "spine": { "bend": 0 }, "spine1": { "bend": 0 }, "spine2": { "bend": 0 } } },
      { "t": 3.7, "ease": "smooth", "pose": { "neck": { "bend": 0, "twist": 0 }, "head": { "bend": 0, "side": 0, "twist": 0 } } },
      { "t": 4.0, "ease": "smooth", "pose": { "lArm": { "elev": 8, "az": 90 }, "lFore": { "bend": 12 }, "rArm": { "elev": 8, "az": 90 }, "rFore": { "bend": 12 } } }
    ]
  }
]`;

/** Hướng dẫn tạo hành động (ghép vào buildPrompt khi creative = 'auto' | 'full'). */
export function actionGuide(mode = 'auto') {
  const full = mode === 'full';
  const how = full
    ? '- CHẾ ĐỘ TỰ SÁNG TẠO TOÀN BỘ: KHÔNG dùng clip có sẵn. Với mỗi hành động cần diễn, hãy thiết kế một mục trong \"customActions\" rồi trỏ tới nó bằng \"clip\" (= id của mục đó) trong \"actions\".'
    : '- QUY TRÌNH CHO MỖI HÀNH ĐỘNG: (1) phân tích nội dung cảnh để biết nhân vật cần làm gì, với cảm xúc / tính cách ra sao; (2) tìm trong DANH SÁCH CLIP một clip THẬT SỰ khớp (đúng loại chuyển động, thời lượng gần đúng) → dùng luôn clip đó, KHÔNG sáng tạo lại; (3) chỉ khi không có clip nào khớp (hoặc danh sách trống) mới tự thiết kế trong \"customActions\" và trỏ tới bằng \"clip\".';
  return `HÀNH ĐỘNG TỰ SÁNG TẠO (\"customActions\") — Studio đọc rồi chạy thẳng, không cần clip có sẵn:
${how}
- Mỗi key có thể thêm \"lock\": true (giữ chân) hoặc false (chân theo hông) để đổi khóa chân theo từng đoạn; không ghi thì theo \"lockLegs\". VD: đoạn cúi chào lock true, đoạn xoay người lock false.
- Mỗi hành động gồm các KEY (tư thế quan trọng) theo thời gian \"t\" (giây, từ 0). Mỗi key ghi góc (độ) của các khớp cần đổi; Studio tự nội suy mượt giữa các key, tự đặt chân / thân chạm sàn (không bay, không lún) và chống xuyên thịt. Khớp / tham số không ghi = giữ mặc định (đứng thả lỏng) ở key đầu, rồi giữ nguyên giá trị gần nhất. Key t = 0 có thể để \"pose\": {} (bắt đầu từ dáng đứng thả lỏng).
- Hành động dài 1–30 giây, 3–12 key cho động tác đơn giản; động tác nhiều bước chân / nhiều pha (xoay vòng, chạy, ngã rồi đứng dậy…) cần 12–24 key (tối đa 48), và mỗi lần đổi pha phải có ít nhất 2 key trung gian cách nhau 0.15–0.3 s chứ không nhảy thẳng từ dáng này sang dáng kia; \"loop\": true cho động tác lặp (thở, đi, vẫy…) — Studio tự khép vòng cho liền mạch. Một hành động dùng lại được ở nhiều cảnh / nhân vật qua cùng \"id\" (id chỉ gồm chữ thường, số, gạch ngang). Có thể đặt thẳng khối \"customActions\" ở cùng cấp với \"scenes\".
- Phân tích như một diễn viên: động tác lớn trước (thân, hông, chân), rồi vai, tay, đầu; thêm chuyển động phụ (đầu nghiêng, thân lắc nhẹ, tay trễ hơn thân một nhịp) để tự nhiên. Làm theo mục "NGUYÊN TẮC DIỄN XUẤT" ở cuối: chuẩn bị trước khi làm, các khớp tới đích lệch nhau, dư chấn sau khi dừng, giữ dáng vẫn thở. Dáng mạnh → key gần nhau + \"ease\": \"out\" / \"back\"; dáng nhẹ → key thưa.
- \"ease\" (cách tới key này): \"flow\" (mặc định, mượt liên tục) · \"smooth\" · \"linear\" · \"in\" · \"out\" · \"back\" (vọt nhẹ rồi về) · \"hold\" (giữ dáng cũ tới key này rồi bật sang).

QUY ƯỚC GÓC (nhân vật nhìn về +z; \"trái / phải\" là của NHÂN VẬT; tiền tố l = trái, r = phải):
• \"root\": { \"x\": mét sang trái(+)/phải(−), \"z\": mét tiến(+)/lùi(−) so với chỗ đứng đầu clip, \"lift\": mét nhấc khỏi sàn (chỉ dùng khi nhảy / bay) }.
• hips · spine · spine1 · spine2 · neck · head: { \"bend\": + cúi / gập ra TRƯỚC, − ngả ra SAU · \"side\": + nghiêng sang TRÁI · \"twist\": + xoay sang TRÁI }.
  \"hips\" xoay CẢ cơ thể quanh hông: bend −90 = nằm ngửa · bend +90 = nằm sấp · side 90 = nằm nghiêng bên trái · bend ±180 = lộn ngược. "twist" của hips xoay cả người quanh trục đứng nhưng chỉ tới ±180: muốn xoay trọn 360° phải dùng key chuyển +180 → −180 với ease "hold" (xem công thức "Xoay một vòng"), và PHẢI đặt "lockLegs": false để chân xoay theo. Gập người: chia đều bend cho hips / spine / spine1 / spine2 thay vì dồn một khớp.
• lSho · rSho (vai): { \"up\": + nhún lên · \"fwd\": + đưa ra trước }.
• lArm · rArm (cánh tay trên): { \"elev\": 0 buông thẳng xuống · 90 giơ ngang · 180 thẳng lên trời; \"az\": hướng quanh người: 0 ra TRƯỚC · 90 dạng sang bên (ra ngoài) · 180 ra SAU · −90 vắt chéo qua ngực; \"twist\": + ngửa lòng bàn tay (ra trước / lên) }. Mặc định elev 8, az 90. Khi tay buông thẳng (elev ≈ 0), az còn xoay lòng bàn tay.
• lFore · rFore (cẳng tay): { \"bend\": 0 duỗi thẳng … 90 gập vuông … 150 gập hết khuỷu (cẳng tay gập về phía TRƯỚC); \"twist\": + ngửa lòng bàn tay }. Mặc định bend 12.
• lHand · rHand (cổ tay): { \"bend\": + gập về phía lòng bàn tay, − ưỡn ra sau; \"side\": lắc ngang cổ tay }.
• lUp · rUp (đùi): { \"elev\": 0 thẳng xuống · 90 đùi nằm ngang (đá / ngồi) · âm = đưa ra SAU; \"az\": 0 ra trước · 90 dạng ra ngoài sườn; \"twist\": + mũi chân xoay ra ngoài }.
• lLeg · rLeg (cẳng chân): { \"bend\": 0 duỗi · 90 gập gối vuông (cẳng chân ra SAU đùi) · 150 gập hết }.
• lFoot · rFoot (bàn chân): { \"point\": + duỗi mũi chân xuống (kiễng gót), − gập mũi chân lên; \"tilt\": + lòng bàn chân hướng ra ngoài }.
• Giới hạn: tay / chân / cột sống bị kẹp theo giới hạn cơ thể người; vượt quá sẽ bị cắt.

CÔNG THỨC TƯ THẾ THƯỜNG GẶP (cả hai bên cho đối xứng, hoặc một bên cho bất đối xứng):
• Giơ tay chào / hỏi: rArm { elev 160, az 100 } + rFore { bend 60 } (lắc nhẹ rFore.twist ±25 hoặc rHand.side ±20 qua các key để vẫy).
• Chỉ tay ra trước: rArm { elev 90, az 0 } + rFore { bend 5 }.  Khoanh tay: cả hai lArm { elev 40, az -40 } + lFore { bend 120 }.
• Đưa tay lên má / xoa má / úp mặt / chạm mặt: mỗi bên lArm / rArm { elev 80–100, az 0–30, twist 60 } + lFore / rFore { bend 140 } (cả hai bên dùng CÙNG số). BẮT BUỘC có twist ≈ 60 và khuỷu nâng cao (elev ≥ 80): thiếu twist thì cẳng tay gập xuống ngực thay vì lên mặt; elev quanh 48 hay az quanh 78 chỉ chạm tới ngực. Muốn xoa: lắc nhẹ lFore.bend 130–150 hoặc lHand.side ±15 qua các key; kèm head { side ±8 } nghiêng nhẹ vào tay.
• Ngồi ghế / ngồi bệt thả chân: cả hai Up { elev 90, az 5 } + Leg { bend 90 } + spine { bend 5 } (hông tự hạ xuống đúng độ cao).
• Ngồi xổm: Up { elev 115 } + Leg { bend 130 } + spine1 { bend 25 } + neck { bend -15 } (kiễng gót: Foot { point 25 }).
• Quỳ một gối: lUp { elev 90 } + lLeg { bend 90 } ; rUp { elev -5 } + rLeg { bend 120 } + spine { bend 10 }.
• Nằm ngửa: hips { bend -90 } (tay chân giữ nguyên); nằm nghiêng: hips { bend -90, twist 90 }.
• Bước đi: hai chân đối nhau ở các key: lUp { elev 22 } + lLeg { bend 8 } khi rUp { elev -18 } + rLeg { bend 35 }, tay đối chân (lArm { elev 20, az 0 } khi rArm { elev 8, az 180 }), root { z } tăng đều theo thời gian.
• Nhảy: key 1 nhún (Up elev 60, Leg bend 80, hips bend 10), key 2 bật (Up elev 5, Leg bend 5, root.lift 0.45, tay lên), key 3 đáp xuống lift 0.
• Cúi nhặt đồ: hips { bend 45 } + spine { bend 20 } + lArm { elev 20, az 10 } (chân hơi gập: Up { elev 20 } + Leg { bend 30 }).
• Buồn / thất vọng: head { bend 28 } + spine1 { bend 12 } + vai lSho / rSho { up -10 } + tay buông. Giận dữ: xem "giận nén" / "giận bùng" ở mục CÔNG THỨC DIỄN XUẤT MẪU.

BƯỚC 0 — NGHĨ NHƯ DIỄN VIÊN TRƯỚC KHI DỰNG KEY (nghĩ thầm, không in ra): (a) với cảm xúc / hành động trong mô tả, nghĩ 3–5 hành vi người thật hay làm (hơi thở, ánh nhìn, tay, chân, thân) rồi chọn 2–3 hành vi hợp tính cách và hoàn cảnh; (b) xếp thành một CHUỖI có đầu – giữa – cuối (vd tích tụ → bùng → dư chấn → hạ xuống); (c) rồi mới đổi từng hành vi thành key theo các công thức bên dưới. Đừng dừng ở một dáng tĩnh duy nhất.
Gợi ý hành vi theo cảm xúc (chọn và phối, không cần dùng hết):
• Giận: hít vào sâu, vai gồng / nhún lên, cằm hạ + nhìn thẳng, thân ép tới, nắm tay, chống nạnh, chỉ tay, dậm chân, quay phắt đi, thở hắt ra; giận nén thì run nhẹ.
• Ngượng: cúi đầu né ánh nhìn, chắp / xoắn tay, vai co, mũi chân chụm hoặc cọ chân, đưa tay che mặt hoặc gãi gáy, nghiêng đầu, cười thu mình.
• Buồn: thở dài (thở hắt dài), vai sụp, đầu cúi, tay buông trễ hoặc ôm lấy tay, nhìn xuống, mọi thứ chậm.
• Vui: nảy người, bước nhún, vỗ tay / giơ tay, quay người, cười ngả, thở nhanh.
• Sợ / giật mình: hít gấp, giật lùi (thân ngả sau), tay co lên che ngực / che mặt, vai nhún sát cổ, rồi run nhẹ.

NGUYÊN TẮC DIỄN XUẤT — 12 nguyên tắc hoạt hình áp vào góc khớp (để chuyển động như người thật quay phim, không như robot):
• Mẹo kỹ thuật: mỗi tham số có đường cong RIÊNG, một key chỉ cần ghi khớp muốn đổi ⇒ các khớp có thể tới đích ở những thời điểm "t" KHÁC NHAU. Hãy lệch t giữa các nhóm khớp (làm kiểu pose-to-pose: dáng chính trước, rồi key phụ chen vào).
1) CHUẨN BỊ (anticipation): trước động tác chính thêm 1 key ngắn (0.2–0.35 s) đi NGƯỢC chiều chừng 15–25% biên độ: sắp cúi thì hơi ưỡn / ngẩng (spine1, head bend −3…−5) kèm vai nhún lên (lSho / rSho up 3–5) như hít vào; sắp giơ tay thì tay hạ / đưa ra sau một chút; sắp nhảy thì nhún gối. Động tác nhẹ hoặc e thẹn chỉ cần chuẩn bị rất nhỏ.
2) CHỒNG CHÉO & KÉO THEO (overlapping / follow-through): đừng cho mọi khớp tới đích cùng lúc. Thứ tự dẫn: hông → lưng (spine, spine1, spine2) trễ 0.05–0.1 s → cổ → đầu trễ 0.1–0.2 s → vai → cánh tay → cẳng tay → cổ tay trễ 0.15–0.3 s. Khi nhìn / quay đầu thì ngược lại: đầu đi TRƯỚC thân khoảng 0.1 s.
3) DƯ CHẤN (settle): sau khi tới dáng chính, thêm 1 key sau 0.2–0.4 s vượt / lùi nhẹ (≈10% biên độ, ease "back" hoặc "out") rồi nằm lại dáng cuối. Tay và đầu dừng sau thân.
4) VÀO CHẬM – RA CHẬM & NHỊP (slow in-out, timing, spacing): mặc định "flow" đã mượt. Dáng mạnh / nhanh: key cách 0.15–0.35 s + ease "out" / "back". Ngượng, buồn, lịch sự, nhẹ nhàng: key thưa 0.6–1.2 s + "smooth" / "flow". Đừng đặt các khoảng cách key bằng nhau; ngẩng lên chậm hơn lúc cúi xuống.
5) CUNG CHUYỂN ĐỘNG (arcs): không đi đường thẳng. Phối 2–3 trục cùng lúc: đầu cúi (bend) + nghiêng (side) + xoay (twist) vài độ; tay đổi elev VÀ az cùng lúc để đi vòng.
6) HÀNH ĐỘNG PHỤ & HƠI THỞ (secondary action): khi GIỮ dáng quá 0.8 s đừng để đứng đơ, chen 2–3 key nhỏ: thở (spine2 bend ±1.5, lSho / rSho up ±2, chu kỳ 3–4 s), dồn trọng tâm (hips side ±2, spine side ngược ±1.5), đầu trôi nhẹ (head twist ±2–3, side ±2). Clip "loop" thì thở xuyên suốt.
7) BẤT ĐỐI XỨNG & TRỌNG LƯỢNG (solid drawing): người thật không đối xứng: hai tay lệch 5–20° và lệch pha 0.1–0.2 s, vai lệch nhau, đầu nghiêng một bên, trọng tâm dồn một chân (hips side ±3; một chân Up { elev 4 } + Leg { bend 6 }, chân kia thẳng). Chỉ để hai bên y hệt khi hành động thật sự đối xứng (chắp tay, úp hai má).
8) CƯỜNG ĐIỆU (exaggeration) vừa đủ: diễn lớn hơn đời thường khoảng 20–30% để đọc được cảm xúc, nhưng đừng vượt giới hạn cơ thể.
9) TẠO DÁNG RÕ & TÍNH CÁCH (staging, appeal): mỗi dáng chính phải đọc ra ý nghĩa và giữ thăng bằng. Cảm xúc quyết định dáng: ngượng / tự ti → thu nhỏ (vai nhún lSho / rSho up 4–6, fwd 5–10, đầu cúi 10–15, chân khép, mũi chân hơi chụm); tự tin → ngực mở (spine2 bend −5), cằm ngẩng, vai thả.
10) ĐẦU – CUỐI: key đầu là dáng đứng thả lỏng ("pose": {}); hành động không lặp thì kết thúc bằng dáng giữ có hơi thở hoặc về thả lỏng từ từ, không khựng; hành động lặp thì key cuối = key đầu.
(Squash & stretch và straight-ahead không áp dụng cho khung xương này.)

CÔNG THỨC DIỄN XUẤT MẪU (đã dò bằng khung xương, dùng làm điểm xuất phát rồi tinh chỉnh theo cảm xúc):
• Cúi người / cúi chào: tổng bend của hips + spine + spine1 + spine2 + neck + head ≈ 15° (cúi nhẹ), 30° (lịch sự), 45° (cúi sâu); chia gần đều (30° = mỗi khớp 5°). Trình tự: chuẩn bị (hít vào, ngẩng nhẹ) → hông / lưng đi xuống trước → cổ, đầu trễ chút (kèm head twist 2–4, side 2–3) → tay buông ra trước nhẹ, trễ hơn thân (lArm { elev 10–12, az 20–25 } + lFore { bend 15–20 }, hai bên lệch nhau vài độ) → dư chấn → giữ 0.5–0.8 s có thở → ngẩng lên chậm hơn lúc cúi. Chân đứng yên: để "lockLegs": true.
• Chắp tay trước bụng (hai bàn tay gặp nhau giữa người, ngang bụng): cả hai bên CÙNG số: lArm / rArm { elev 10, az 45 } + lFore / rFore { bend 70 }.
• Ngượng ngùng chắp tay cúi đầu: đầu dẫn trước (t≈0.6: head { bend 14, side 7, twist 6 } + neck { bend 6 }) → vai co lại (t≈0.9: lSho / rSho { up 5, fwd 8 } + spine1 { bend 6 } + spine2 { bend 4 }) → tay chắp theo công thức trên (t≈1.2, trễ nhất) → chân khép: lUp / rUp { az −2, twist −5 }, hips { side 2 } dồn trọng tâm → giữ dáng có thở, thân xoay qua lại nhẹ (spine1 twist ±3), đầu nghiêng đổi bên một chút. Nhịp chậm, key thưa.
• Ngượng che mặt: dùng công thức "đưa tay lên má" nhưng đầu cúi / nghiêng và vai nhún lên TRƯỚC, hai tay tới trễ hơn đầu 0.2–0.3 s (tay trái / phải lệch nhau khoảng 0.1 s), key tay đặt ease "back" để vọt nhẹ rồi nằm lại; sau đó giữ dáng với thở + lFore.bend 130–150 lắc rất nhẹ.
• Chống nạnh (đã kiểm: cổ tay ở ngang eo, khuỷu dạng ra hai bên ~0.38 m; cả hai bên dùng CÙNG số): lArm / rArm { elev 45, az 90, twist -60 } + lFore / rFore { bend 90 }. Chống nạnh một tay thì tay kia buông (elev 8, az 90) và hips { side 3 } dồn trọng tâm.
• Dậm chân (đã kiểm: chân nhấc ~0.18 m, thân không bị kéo lên / lún): nhấc 0.2–0.3 s ease "out": lUp { elev 30 } + lLeg { bend 35 }; hạ 0.08–0.12 s ease "in" về lUp { elev 3 } + lLeg { bend 3 } (thả mạnh, KHÔNG nhẹ nhàng); chân kia chịu thân: rLeg { bend 6 }. Ngay lúc chạm đất thêm dư chấn: spine2 { bend +3 }, head { bend +4 }, lSho / rSho { up -3 } (giật xuống) rồi về lại với ease "back". Dậm 2–3 nhịp thì lặp key, nhịp sau mạnh hơn một chút. Chân dậm dùng lUp / lLeg trực tiếp, nên đặt "lockLegs": true khi thân trên cúi / ép tới.
• Thở hắt ra (sau khi nén hoặc sau khi bùng): vai hạ nhanh (lSho / rSho up từ 6 xuống -3, ease "out"), spine2 bend từ -3 sang +4, head bend +6, kéo dài 0.4–0.6 s, rồi về dáng thả lỏng thật chậm.
• Giận nén (nén cơn giận, ít cử động): hít vào 0.5 s (spine2 { bend -4 }, lSho / rSho { up 6 }, head { bend -3 }) → dồn xuống 0.4 s (spine { bend 4 }, spine1 { bend 8 }, neck { bend 4 }, head { bend 10 }, vai { up 8, fwd 6 }) → tay căng: gồng trước ngực (lArm / rArm { elev 30, az 70 } + lFore / rFore { bend 100 }) hoặc buông căng (lArm / rArm { elev 10, az 70 } + lFore / rFore { bend 30 } + lHand / rHand { bend 15 }); chưa có ngón nên "nắm tay" thể hiện bằng cẳng tay gập và cổ tay hơi gập. Giữ 1–2 s kèm RUNG: các key cách 0.1–0.15 s ease "linear", lFore.bend ±3, head.side ±1.5, vai up ±1 → kết bằng thở hắt ra.
• Giận bùng (bùng nổ): hít vào 0.4 s như giận nén → bùng 0.2–0.3 s ease "out" (hips / spine / spine1 bend 8–12 ép tới, head { bend 8 }, tay chỉ ra trước rArm { elev 90, az 0 } + rFore { bend 5 }, tay kia chống nạnh hoặc vung) → dậm chân 1–2 nhịp → dư chấn ease "back" → thở hắt ra. Tính cách quyết định kiểu: người nóng bùng ngay (bỏ bước nén), người kiềm chế nén lâu rồi mới bùng nhỏ.
• Xoay một vòng vui vẻ (tại chỗ, chân bước, tay dang; BẮT BUỘC "lockLegs": false, dur ≈ 4 s). hips.twist đi 0 → 180 (ease "in", tăng tốc) → key sát sau 0.03 s đặt -180 với ease "hold" (hướng 180 và -180 là MỘT hướng nên mắt không thấy giật) → 0 (ease "out", giảm tốc). Thứ tự: (1) 0–0.4 s chuẩn bị: nhún gối (lUp / rUp { elev 12 } + lLeg / rLeg { bend 25 }), hai tay hạ ra sau (lArm / rArm { elev 20, az 110 }), head { bend -3 }; (2) ~0.75 s bật lên kiễng gót (Up { elev 3 }, Leg { bend 3 }, lFoot / rFoot { point 25 }), hai tay dang ngang lệch nhau (lArm { elev 95, az 90 } + rArm { elev 105, az 92 }, Fore { bend 10–15 }), spine2 { bend -4 }, head { bend -4, side 6 }, vai { up 3 } (ngực mở, ngẩng, vui); (3) 0.75 → 3.1 s xoay: twist 0 tại 0.75, 180 tại ≈1.9, -180 tại ≈1.93 (hold), 0 tại ≈3.1; trong lúc xoay hai chân BƯỚC LUÂN PHIÊN mỗi ~0.4 s: nhấc gối (Up { elev 22 } + Leg { bend 40 }, ease "out") rồi hạ (Up { elev 3 } + Leg { bend 3 }) trong khi chân kia kiễng; tay đung đưa lệch pha, đầu nghiêng; (4) ~3.1–3.4 s gối nhún đỡ (Up { elev 12 } + Leg { bend 25 }), tay đi tiếp rồi hạ trễ hơn thân, dư chấn ease "back"; (5) 3.4–4 s về thả lỏng có thở. Vui thì nhịp nhanh, biên độ rộng, ngực mở.
• Đi / chạy xoay vòng tròn (vừa bước vừa quay; "lockLegs": false): hips.twist = góc hướng θ đi 0 → 360 (chuyển ±180 bằng key "hold" như trên), root đi theo vòng tròn bán kính R (0.3–0.6 m) quay TRÁI: root.x = R·(1 − cos θ), root.z = R·sin θ, đặt key root cùng thời điểm với các key θ = 0°, 90°, 180°, 270°, 360° (quay phải thì đổi dấu cả twist lẫn x). Chân bước luân phiên theo công thức "Bước đi" (chạy thì gối nâng cao hơn, thân ngả tới), tay đối chân, thêm nhún nhảy cho vui.

MẪU \"customActions\" (đặt cùng cấp với \"scenes\"):
${ACTION_SCHEMA}`;
}

/* ---------- Gizmo xoay xương trong cảnh: phép xoay → tham số khớp ---------- */
/** Phép xoay d của khớp k theo tham số p (p chỉ cần các tham số của khớp đó; thiếu thì lấy mặc định). */
export const jointRotation = (k, p = {}) => jointD(k, fullPose({ [k]: p })[k]);
/** Xoay tích lũy của cha và của chính khớp (hệ T-pose Mixamo) tại một tư thế: A[k] = A[cha] · d[k]. */
export function boneFrame(pose, k, opt) {
  const { A } = skeleton(pose, opt), par = REST[k][0];
  return { par: par ? A[par] : [0, 0, 0, 1], acc: A[k] };
}
/** d mới của khớp k khi người dùng xoay xương đó một phép xoay R (quaternion [x,y,z,w], trong hệ T-pose Mixamo) từ tư thế pose. */
export function rotatedJoint(pose, k, R, opt) {
  const f = boneFrame(pose, k, opt), d = jointRotation(k, fullPose(pose)[k]);
  return qn(qm(qi(f.par), qm(R, qm(f.par, d))));
}
const rotvec = q => {
  if (q[3] < 0) q = q.map(v => -v);
  const s = Math.hypot(q[0], q[1], q[2]); if (s < 1e-9) return [0, 0, 0];
  const a = 2 * Math.atan2(s, q[3]); return [q[0] / s * a, q[1] / s * a, q[2] / s * a];
};
function solveLin(A, b) {   // Gauss có chọn trụ, ma trận nhỏ (≤ 3×3)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-12;
    for (let j = c; j <= n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r[n]);
}
/** Tìm tham số (độ) của khớp k sao cho phép xoay jointRotation(k, p) gần nhất với dT (bình phương tối thiểu, Gauss–Newton, kẹp theo khoảng cho phép).
 *  Xuất phát từ p0 nên chuyển động liền mạch khi kéo gizmo. Trả về { tên tham số: độ }. */
export function solveJoint(k, dT, p0 = {}, o = {}) {
  const damp = o.damp || 0;   // > 0: phạt đổi tham số (độ²) → gần điểm kỳ dị (tay / chân buông thẳng) không vọt az / twist chỉ vì kéo vòng vài độ; chấp nhận lệch nhỏ
  const names = Object.keys(PARAMS[k]), err = p => rotvec(qm(qi(jointD(k, p)), dT)), H = .25;
  const start = {}; for (const n of names) start[n] = clamp(num(p0[n], PARAMS[k][n][2]), PARAMS[k][n][0], PARAMS[k][n][1]);
  const gn = from => {
    const P = { ...from };
    for (let it = 0; it < 24; it++) {
      const r = err(P); if (Math.hypot(...r) < 1e-5) break;
      const J = names.map(nm => err({ ...P, [nm]: P[nm] + H }).map((v, i) => (v - r[i]) / H));   // J[j][i] = ∂r_i/∂p_j (rad / độ)
      const A = names.map((_, a) => names.map((_, b) => J[a].reduce((s, v, i) => s + v * J[b][i], 0) + (a === b ? 1e-7 + damp : 0)));
      const dx = solveLin(A, J.map((Ja, j) => -Ja.reduce((s, v, i) => s + v * r[i], 0) - damp * (P[names[j]] - start[names[j]])));
      let mv = 0;
      names.forEach((nm, j) => { const nv = clamp(P[nm] + clamp(dx[j], -30, 30), PARAMS[k][nm][0], PARAMS[k][nm][1]); mv = Math.max(mv, Math.abs(nv - P[nm])); P[nm] = nv; });
      if (mv < 1e-3) break;
    }
    return { P, e: Math.hypot(...err(P)) };
  };
  let best = gn(start);
  if (best.e > 1e-3 && !damp) {   // kẹt cực tiểu cục bộ (thường ở cánh tay khi nhảy xa): thử thêm vài điểm xuất phát, lấy nghiệm khớp mà gần giá trị hiện tại nhất
    const dist = P => names.reduce((s, n) => s + (P[n] - start[n]) ** 2, 0), seeds = [{}];
    for (const n of names) { const [lo, hi] = PARAMS[k][n]; for (const sd of seeds.splice(0)) for (const f of [.2, .5, .8]) seeds.push({ ...sd, [n]: lo + (hi - lo) * f }); }
    for (const sd of seeds) {
      const c = gn(sd);
      if (c.e <= 1e-3 ? (best.e > 1e-3 || dist(c.P) < dist(best.P)) : c.e < best.e - 1e-6 && best.e > 1e-3) best = c;
    }
  }
  return best.P;
}

/* ---------- IK cho gizmo "Di chuyển": kéo khớp cuối chuỗi (cổ tay, mắt cá, khuỷu, đầu…) tới một điểm, tự giải góc các khớp phía trên ---------- */
/** Chuỗi khớp được phép xoay khi kéo khớp k (k = xương có chấm bấm). null = không hỗ trợ IK (hông dùng dịch chuyển cả người). */
export const IK_CHAINS = {
  lHand: ['lSho', 'lArm', 'lFore'], lFore: ['lSho', 'lArm'], lArm: ['lSho'],
  rHand: ['rSho', 'rArm', 'rFore'], rFore: ['rSho', 'rArm'], rArm: ['rSho'],
  lFoot: ['lUp', 'lLeg'], lLeg: ['lUp'], rFoot: ['rUp', 'rLeg'], rLeg: ['rUp'],
  head: ['spine', 'spine1', 'spine2', 'neck'], neck: ['spine', 'spine1', 'spine2'], spine2: ['spine', 'spine1'], spine1: ['spine'],
};
export const ikChain = k => IK_CHAINS[k] || null;
const IK_W = { lSho: 3, rSho: 3, spine: 2.5, spine1: 2.5, spine2: 2, neck: 1.5 };   // khớp càng "cứng" càng ít được dùng
/** Vị trí khớp k (m, hệ nhân vật, hông 1.0427 khi đứng) tại tư thế pose. */
export function jointPos(pose, k, opt) { return skeleton(pose, opt).pos[k]; }
const qArc = (u, v) => { const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; if (c < -.999999) { const ax = Math.abs(u[0]) < .9 ? [1, 0, 0] : [0, 1, 0], w = [u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]], l = Math.hypot(...w); return [w[0] / l, w[1] / l, w[2] / l, 0]; }
  return qn([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0], 1 + c]); };
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], vlen = a => Math.hypot(a[0], a[1], a[2]), vun = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const LIMB = { lArm: ['lFore', 'lHand'], rArm: ['rFore', 'rHand'], lUp: ['lLeg', 'lFoot'], rUp: ['rLeg', 'rFoot'] };
/** Điểm xuất phát "ngắm": xoay xương đầu chi (cánh tay / đùi) hướng thẳng tới đích rồi gập khuỷu / gối theo định lý cos — tránh kẹt ở điểm kỳ dị (tay buông thẳng). */
function aimStart(base, chain, k, target, opt) {
  const limb = chain.find(b => LIMB[b]); if (!limb) return null;
  const [mid, end] = LIMB[limb], P = skeleton(base, opt).pos, out = {}; for (const b of chain) out[b] = { ...base[b] };
  const L1 = vlen(vsub(P[mid], P[limb])), L2 = vlen(vsub(P[end], P[mid])), D = vlen(vsub(target, P[limb]));
  const reach = k === end ? clamp(D, Math.abs(L1 - L2) + .02, L1 + L2 - .005) : k === mid ? L1 : D;
  const u = vun(vsub(P[mid], P[limb])), v = vun(vsub(target, P[limb]));
  out[limb] = solveJoint(limb, rotatedJoint(base, limb, qArc(u, v), opt), base[limb]);
  if (k === end && chain.includes(mid)) {
    const cosE = clamp((L1 * L1 + L2 * L2 - reach * reach) / (2 * L1 * L2), -1, 1), bend = 180 - Math.acos(cosE) / DEG, r = PARAMS[mid].bend;
    out[mid] = { ...out[mid], bend: clamp(bend, r[0], r[1]) };
  }
  return out;
}
/**
 * IK giảm chấn (Levenberg–Marquardt): tìm tham số các khớp trong chuỗi để khớp k tới `target` ([x,y,z], hệ nhân vật), kẹp theo khoảng cho phép.
 * Neo vào tư thế gốc `pose` (phạt thay đổi) nên khuỷu / gối không xoắn bậy; xuất phát từ `from` (nghiệm bước trước) nên chuyển động liền mạch khi kéo,
 * và thử thêm điểm xuất phát "ngắm" khi lần giải đó chưa tới đích (tay buông thẳng là điểm kỳ dị của góc elev / az).
 * Trả { bone: { param: độ } } cho các khớp trong chuỗi (chỉ khớp có đổi khi chưa có `from`), hoặc null nếu k không có IK.
 */
export function solveIK(pose, k, target, opt, from) {
  const chain = ikChain(k); if (!chain) return null;
  const base = fullPose(pose), cur = fullPose(from || pose);
  const names = []; for (const b of chain) for (const n of Object.keys(PARAMS[b])) names.push([b, n]);
  const MU = 4e-4, H = .3;                        // MU: phạt lệch khỏi tư thế gốc (m² mỗi rad²) · H: bước đạo hàm (độ)
  const build = V => { const P = {}; for (const b of BONES) P[b] = chain.includes(b) ? V[b] : base[b]; return P; };
  const pos = V => jointPos(build(V), k, opt), cost = V => {
    const pp = pos(V); let c = (pp[0] - target[0]) ** 2 + (pp[1] - target[1]) ** 2 + (pp[2] - target[2]) ** 2;
    for (const [b, n] of names) c += MU * (IK_W[b] || 1) * ((V[b][n] - base[b][n]) * DEG) ** 2; return c;
  };
  const run = start => {
    let V = {}; for (const b of chain) V[b] = { ...start[b] };
    for (const [b, n] of names) { const r = PARAMS[b][n]; V[b][n] = clamp(V[b][n], r[0], r[1]); }
    let lam = 1e-3, c0 = cost(V);
    for (let it = 0; it < 40; it++) {
      const p0 = pos(V), e = vsub(p0, target); if (vlen(e) < 1e-4) break;
      const J = names.map(([b, n]) => { const p1 = pos({ ...V, [b]: { ...V[b], [n]: V[b][n] + H } }); return [(p1[0] - p0[0]) / (H * DEG), (p1[1] - p0[1]) / (H * DEG), (p1[2] - p0[2]) / (H * DEG)]; });   // m / rad
      const A = names.map(([b1], a) => names.map((_, c) => J[a].reduce((s2, v, i) => s2 + v * J[c][i], 0) + (a === c ? MU * (IK_W[b1] || 1) + lam : 0)));
      const g = names.map(([b, n], a) => -(J[a].reduce((s2, v, i) => s2 + v * e[i], 0) + MU * (IK_W[b] || 1) * (V[b][n] - base[b][n]) * DEG));
      let dx = solveLinN(A, g), ok = false;
      for (let pass = 0; pass < 2; pass++) {   // tập hoạt động: tham số đang chạm giới hạn mà bước muốn đi ra ngoài → khóa lại, giải lại phần còn lại
        const fixed = names.map(([b, n], j) => { const r = PARAMS[b][n], v = V[b][n]; return (v <= r[0] + 1e-9 && dx[j] < 0) || (v >= r[1] - 1e-9 && dx[j] > 0); });
        if (!fixed.some(Boolean)) break;
        const fr = names.map((_, j) => j).filter(j => !fixed[j]); dx = names.map(() => 0); if (!fr.length) break;
        const sub = solveLinN(fr.map(a => fr.map(c => A[a][c])), fr.map(a => g[a])); fr.forEach((j, q) => { dx[j] = sub[q]; });
      }
      for (let tr = 0; tr < 6 && !ok; tr++) {
        const W = {}; for (const b of chain) W[b] = { ...V[b] };
        names.forEach(([b, n], j) => { const r = PARAMS[b][n]; W[b][n] = clamp(V[b][n] + clamp(dx[j] / DEG, -25, 25), r[0], r[1]); });
        const c1 = cost(W); if (c1 < c0 - 1e-12) { V = W; c0 = c1; lam = Math.max(1e-6, lam * .5); ok = true; } else lam *= 4;
      }
      if (!ok) break;
    }
    const pe = pos(V); return { V, c: c0, err: vlen(vsub(pe, target)) };
  };
  let best = run(cur);
  if (best.err > 4e-3) {
    const seeds = [aimStart(base, chain, k, target, opt), from ? aimStart(cur, chain, k, target, opt) : null];
    for (const sd of seeds) if (sd) { const c = run(sd); if (c.c < best.c) best = c; }
  }
  const out = {};
  for (const b of chain) { const d = {}; let ch = false; for (const n of Object.keys(PARAMS[b])) { d[n] = r5(best.V[b][n]); if (Math.abs(best.V[b][n] - base[b][n]) > 1e-4) ch = true; } if (ch || from) out[b] = d; }
  return out;
}
function solveLinN(A, b) {   // Gauss có chọn trụ cho ma trận vuông bất kỳ (≤ 12×12)
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-12;
    for (let j = c; j <= n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r[n]);
}
/** Thu phóng biên độ: nhân độ lệch khỏi tư thế mặc định của khớp k với hệ số f (0 = về mặc định, 1 = giữ nguyên, >1 = mạnh hơn), kẹp theo khoảng cho phép. */
export function scaleBoneParams(k, vals, f) {
  const out = {}; for (const [n, r] of Object.entries(PARAMS[k] || {})) { const v = num(vals && vals[n], r[2]); out[n] = r5(clamp(r[2] + (v - r[2]) * f, r[0], r[1])); }
  return out;
}
