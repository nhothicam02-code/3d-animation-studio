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
  return opt && opt.lockLegs && LEG_ROOTS.includes(k) ? qm(qi(jointD('hips', P.hips)), d) : d;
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
    if (p && Math.abs(p.t - k.t) < 1e-4) { for (const b of Object.keys(k.pose)) p.pose[b] = { ...(p.pose[b] || {}), ...k.pose[b] }; p.root = { ...p.root, ...k.root }; if (k.ease) p.ease = k.ease; }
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
    const t = def.dur * i / (n - 1), { pose, root } = sampleAt(def, t, cv), loc = poseToLocal(pose, def);
    times.push(r5(t));
    for (const b of BONES) {
      let q = loc[b], p = prev[b];
      if (p && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]];   // giữ cùng nửa cầu → nội suy không quay vòng dài
      prev[b] = q; Q[b].push(...q.map(r5));
    }
    const gy = def.ground === false ? 0 : groundShift(pose, def);
    pv.push(r5(root.x * 100), r5((HIPS_H + gy + root.lift) * 100), r5(root.z * 100));
  }
  const tracks = BONES.map(b => ({ name: mixamoName(b) + '.quaternion', times, values: Q[b], type: 'quaternion' }));
  tracks.push({ name: mixamoName('hips') + '.position', times, values: pv, type: 'vector' });
  return { name: def.name, duration: r5(def.dur), tracks, uuid: 'gen-' + def.id, blendMode: 2500 };
}

/* ---------- Phần prompt cho AI ---------- */
export const CREATIVE = ['off', 'auto', 'full'];
export const CREATIVE_LABELS = {
  off: '📚 Chỉ dùng clip có sẵn (như cũ)',
  auto: '✨ Ưu tiên clip có sẵn · thiếu thì AI tự sáng tạo',
  full: '🎨 AI tự sáng tạo toàn bộ hành động',
};

export const ACTION_SCHEMA = `"customActions": [
  {
    "id": "cuoi-ngat-nghieu",
    "name": "Cười ngả nghiêng",
    "dur": 3,
    "loop": false,
    "keys": [
      { "t": 0, "pose": {} },
      { "t": 0.8, "root": { "x": 0, "z": 0, "lift": 0 }, "pose": {
          "hips": { "bend": 8 }, "spine1": { "bend": 14, "side": -6 }, "head": { "bend": -18, "side": 8 },
          "lArm": { "elev": 35, "az": 60 }, "lFore": { "bend": 95 }, "rArm": { "elev": 20, "az": 80 }, "rFore": { "bend": 40 } } },
      { "t": 1.6, "ease": "smooth", "pose": { "hips": { "bend": 18 }, "spine1": { "bend": 22, "side": 6 }, "head": { "bend": -25, "side": -8 } } }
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
- Mỗi hành động gồm các KEY (tư thế quan trọng) theo thời gian \"t\" (giây, từ 0). Mỗi key ghi góc (độ) của các khớp cần đổi; Studio tự nội suy mượt giữa các key, tự đặt chân / thân chạm sàn (không bay, không lún) và chống xuyên thịt. Khớp / tham số không ghi = giữ mặc định (đứng thả lỏng) ở key đầu, rồi giữ nguyên giá trị gần nhất. Key t = 0 có thể để \"pose\": {} (bắt đầu từ dáng đứng thả lỏng).
- Hành động dài 1–30 giây, 3–12 key là đủ; \"loop\": true cho động tác lặp (thở, đi, vẫy…) — Studio tự khép vòng cho liền mạch. Một hành động dùng lại được ở nhiều cảnh / nhân vật qua cùng \"id\" (id chỉ gồm chữ thường, số, gạch ngang). Có thể đặt thẳng khối \"customActions\" ở cùng cấp với \"scenes\".
- Phân tích như một diễn viên: động tác lớn trước (thân, hông, chân), rồi vai, tay, đầu; thêm chuyển động phụ (đầu nghiêng, thân lắc nhẹ, tay trễ hơn thân một nhịp) để tự nhiên. Dáng mạnh → key gần nhau + \"ease\": \"out\" / \"back\"; dáng nhẹ → key thưa.
- \"ease\" (cách tới key này): \"flow\" (mặc định, mượt liên tục) · \"smooth\" · \"linear\" · \"in\" · \"out\" · \"back\" (vọt nhẹ rồi về) · \"hold\" (giữ dáng cũ tới key này rồi bật sang).

QUY ƯỚC GÓC (nhân vật nhìn về +z; \"trái / phải\" là của NHÂN VẬT; tiền tố l = trái, r = phải):
• \"root\": { \"x\": mét sang trái(+)/phải(−), \"z\": mét tiến(+)/lùi(−) so với chỗ đứng đầu clip, \"lift\": mét nhấc khỏi sàn (chỉ dùng khi nhảy / bay) }.
• hips · spine · spine1 · spine2 · neck · head: { \"bend\": + cúi / gập ra TRƯỚC, − ngả ra SAU · \"side\": + nghiêng sang TRÁI · \"twist\": + xoay sang TRÁI }.
  \"hips\" xoay CẢ cơ thể quanh hông: bend −90 = nằm ngửa · bend +90 = nằm sấp · side 90 = nằm nghiêng bên trái · bend ±180 = lộn ngược. Gập người: chia đều bend cho hips / spine / spine1 / spine2 thay vì dồn một khớp.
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
• Buồn / thất vọng: head { bend 28 } + spine1 { bend 12 } + vai lSho / rSho { up -10 } + tay buông. Giận dữ: head { bend 10 } + hai tay nắm chặt (Fore bend 100, Arm { elev 30, az 70 }) + thân nghiêng tới.

MẪU \"customActions\" (đặt cùng cấp với \"scenes\"):
${ACTION_SCHEMA}`;
}
