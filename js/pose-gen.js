/**
 * Tự sáng tạo hành động (pose) từ mô tả trong kịch bản JSON — không cần clip có sẵn.
 *
 * AI mô tả một hành động bằng vài KHUNG TƯ THẾ (keys). Mỗi tư thế nói:
 *   • tay / chân: HƯỚNG của từng đoạn xương (vd. cánh tay chỉ lên-ra ngoài, cẳng tay chỉ lên) — dễ nghĩ hơn góc xoay;
 *   • thân / đầu / hông: góc (độ) cúi, xoay, nghiêng.
 * Module này dựng thành clip xương Mixamo (quaternion cục bộ, cùng quy ước với clip thư viện) nên đi qua đúng đường retarget
 * của Studio và chạy được cho mọi nhân vật. Không phụ thuộc three.js → test được bằng node.
 *
 * Hệ trục nhân vật: +X = bên TRÁI nhân vật, +Y = lên, +Z = phía trước (nhân vật nhìn về +Z).
 * Khuỷu / đầu gối luôn gập đúng chiều giải phẫu (tự tính độ xoay cánh tay / đùi để bản lề đúng mặt phẳng), không bao giờ gập ngược.
 */

/* ---------- quaternion [x,y,z,w] ---------- */
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qi = a => [-a[0], -a[1], -a[2], a[3]];
const qa = (ax, ang) => { const h = ang / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const qn = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const qv = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = vlen(a); return l < 1e-9 ? [0, -1, 0] : [a[0] / l, a[1] / l, a[2] / l]; };
const qfu = (a, b) => {   // cung ngắn nhất a → b (đơn vị)
  const d = dot(a, b);
  if (d < -0.999999) { let ax = cross([1, 0, 0], a); if (vlen(ax) < 1e-6) ax = cross([0, 1, 0], a); return qa(unit(ax), Math.PI); }
  const c = cross(a, b); return qn([c[0], c[1], c[2], 1 + d]);
};
const sang = (a, b, ax) => Math.atan2(dot(cross(a, b), ax), dot(a, b));
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r4 = v => Math.round(v * 1e4) / 1e4;

/* ---------- xương Mixamo: [quaternion thế giới lúc nghỉ (T-pose), của xương cha] — khớp MIXAMO_REST trong retarget.js ---------- */
const REST8 = {
  hips: [0.00646,0,0,0.99998,0,0,0,1],
  spine: [-0.07372,0,0,0.99728,0.00646,0,0,0.99998],
  spine1: [-0.07372,0,0,0.99728,-0.07372,0,0,0.99728],
  spine2: [-0.06086,0,0,0.99815,-0.07372,0,0,0.99728],
  neck: [-0.06086,0,0,0.99815,-0.06086,0,0,0.99815],
  head: [-0.06086,0,0,0.99815,-0.06086,0,0,0.99815],
  lSho: [-0.45899,-0.53789,0.55994,-0.43182,-0.06086,0,0,0.99815],
  lArm: [0.5,0.5,-0.5,0.5,-0.45899,-0.53789,0.55994,-0.43182],
  lFore: [0.5,0.5,-0.5,0.5,0.5,0.5,-0.5,0.5],
  lHand: [0.5,0.5,-0.5,0.5,0.5,0.5,-0.5,0.5],
  rSho: [0.459,-0.53788,0.55994,0.43182,-0.06086,0,0,0.99815],
  rArm: [0.5,-0.5,0.5,0.5,0.459,-0.53788,0.55994,0.43182],
  rFore: [0.5,-0.5,0.5,0.5,0.5,-0.5,0.5,0.5],
  rHand: [0.5,-0.5,0.5,0.5,0.5,-0.5,0.5,0.5],
  lUp: [0,0.00391,0.99999,0,0.00646,0,0,0.99998],
  lLeg: [0,-0.03421,0.99941,0,0,0.00391,0.99999,0],
  lFoot: [0,0.4291,0.90326,0,0,-0.03421,0.99941,0],
  rUp: [0,0.0039,0.99999,0,0.00646,0,0,0.99998],
  rLeg: [0,-0.0342,0.99942,0,0,0.0039,0.99999,0],
  rFoot: [0,0.4291,0.90326,0,0,-0.0342,0.99942,0]
};
const NAME = { hips: 'Hips', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2', neck: 'Neck', head: 'Head', lSho: 'LeftShoulder', lArm: 'LeftArm', lFore: 'LeftForeArm', lHand: 'LeftHand', rSho: 'RightShoulder', rArm: 'RightArm', rFore: 'RightForeArm', rHand: 'RightHand', lUp: 'LeftUpLeg', lLeg: 'LeftLeg', lFoot: 'LeftFoot', rUp: 'RightUpLeg', rLeg: 'RightLeg', rFoot: 'RightFoot' };
const PARENT = { hips: null, spine: 'hips', spine1: 'spine', spine2: 'spine1', neck: 'spine2', head: 'neck', lSho: 'spine2', lArm: 'lSho', lFore: 'lArm', lHand: 'lFore', rSho: 'spine2', rArm: 'rSho', rFore: 'rArm', rHand: 'rFore', lUp: 'hips', lLeg: 'lUp', lFoot: 'lLeg', rUp: 'hips', rLeg: 'rUp', rFoot: 'rLeg' };
const ORDER = ['hips', 'spine', 'spine1', 'spine2', 'neck', 'head', 'lSho', 'lArm', 'lFore', 'lHand', 'rSho', 'rArm', 'rFore', 'rHand', 'lUp', 'lLeg', 'lFoot', 'rUp', 'rLeg', 'rFoot'];
const Rs = {}, Ps = {};
for (const k of ORDER) { Rs[k] = REST8[k].slice(0, 4); Ps[k] = REST8[k].slice(4, 8); }
const L0 = {}; for (const k of ORDER) L0[k] = qm(qi(Ps[k]), Rs[k]);

export const HIPS_H = 104.27;          // cm, chiều cao hông Mixamo lúc đứng (MIXAMO_HIPS_H trong retarget.js)
const THIGH = 46, SHIN = 44, ANKLE = HIPS_H - THIGH - SHIN;   // chiều dài xấp xỉ để giữ bàn chân chạm sàn
const FPS = 30;

/* ---------- ngôn ngữ tư thế ---------- */
export const LIMBS = ['lArm', 'rArm', 'lFore', 'rFore', 'lUp', 'rUp', 'lLeg', 'rLeg'];
export const ANGLE_GROUPS = { hips: ['bend', 'turn', 'lean', 'x', 'y', 'z'], torso: ['bend', 'turn', 'lean'], head: ['nod', 'turn', 'tilt'] };
const LIM = { bend: [-100, 100], turn: [-120, 120], lean: [-60, 60], nod: [-70, 70], tilt: [-60, 60], x: [-1.5, 1.5], z: [-1.5, 1.5], y: [-1, 1.2] };
export const EASES = ['smooth', 'linear', 'hold'];
const DIR_WORDS = { up: [0, 1, 0], down: [0, -1, 0], fwd: [0, 0, 1], forward: [0, 0, 1], front: [0, 0, 1], back: [0, 0, -1], backward: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0] };

/** Bí danh tên xương AI hay viết → tên chuẩn. */
const ALIAS = (() => {
  const m = {}, add = (k, ...ns) => { m[k.toLowerCase()] = k; for (const n of ns) m[n.toLowerCase()] = k; };
  add('hips', 'hip', 'pelvis'); add('torso', 'spine', 'chest', 'body', 'trunk'); add('head', 'neck');
  add('lArm', 'leftArm', 'l_arm', 'larm', 'leftUpperArm', 'lUpperArm'); add('rArm', 'rightArm', 'r_arm', 'rarm', 'rightUpperArm', 'rUpperArm');
  add('lFore', 'leftForeArm', 'leftForearm', 'lForeArm', 'lForearm', 'l_fore', 'leftLowerArm', 'lLowerArm'); add('rFore', 'rightForeArm', 'rightForearm', 'rForeArm', 'rForearm', 'r_fore', 'rightLowerArm', 'rLowerArm');
  add('lUp', 'leftUpLeg', 'leftThigh', 'lThigh', 'lUpLeg', 'leftUpperLeg'); add('rUp', 'rightUpLeg', 'rightThigh', 'rThigh', 'rUpLeg', 'rightUpperLeg');
  add('lLeg', 'leftLeg', 'leftShin', 'lShin', 'leftCalf', 'lCalf', 'leftLowerLeg'); add('rLeg', 'rightLeg', 'rightShin', 'rShin', 'rightCalf', 'rCalf', 'rightLowerLeg');
  add('lFoot', 'leftFoot'); add('rFoot', 'rightFoot');
  return m;
})();
const canonBone = k => ALIAS[String(k).replace(/[\s-]/g, '').toLowerCase()] || null;

/** Chuỗi hướng ("up fwd:0.5", "out down", "in") hoặc mảng [x,y,z] → vector đơn vị trong hệ nhân vật. "out" = ra xa thân (tự đảo theo bên trái/phải), "in" = vào phía thân. */
export function parseDir(v, side /* 1 = bên trái, -1 = bên phải */) {
  let d = null;
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(x => Number.isFinite(+x))) d = [+v[0], +v[1], +v[2]];
  else if (typeof v === 'string' && v.trim()) {
    d = [0, 0, 0];
    for (const tok of v.toLowerCase().split(/[\s,+]+/).filter(Boolean)) {
      const [w, ws] = tok.split(':'), k = Number.isFinite(+ws) && ws !== undefined && ws !== '' ? +ws : 1;
      let a = DIR_WORDS[w];
      if (w === 'out') a = [side, 0, 0]; else if (w === 'in') a = [-side, 0, 0];
      if (!a) return null;
      d[0] += a[0] * k; d[1] += a[1] * k; d[2] += a[2] * k;
    }
  }
  return d && vlen(d) > 1e-6 ? unit(d) : null;
}

const baseState = () => ({
  hips: { x: 0, y: 0, z: 0, turn: 0, bend: 0, lean: 0 }, torso: { bend: 0, turn: 0, lean: 0 }, head: { nod: 0, turn: 0, tilt: 0 },
  lArm: unit([.12, -1, .03]), rArm: unit([-.12, -1, .03]), lFore: unit([.1, -.85, .45]), rFore: unit([-.1, -.85, .45]),
  lUp: unit([.04, -1, 0]), rUp: unit([-.04, -1, 0]), lLeg: unit([.04, -1, -.03]), rLeg: unit([-.04, -1, -.03]), lFoot: 0, rFoot: 0, ground: 1,
});
export const PRESETS = {
  idle: () => baseState(),
  tpose: () => ({ ...baseState(), lArm: [1, 0, 0], rArm: [-1, 0, 0], lFore: [1, 0, 0], rFore: [-1, 0, 0], lUp: [0, -1, 0], rUp: [0, -1, 0], lLeg: [0, -1, 0], rLeg: [0, -1, 0] }),
};
PRESETS.dung = PRESETS.idle;

const cp = s => JSON.parse(JSON.stringify(s));
/** Ghi đè một phần tư thế (đã chuẩn hóa) lên state. */
function applyPose(state, pose) {
  for (const [k, v] of Object.entries(pose || {})) {
    if (ANGLE_GROUPS[k]) Object.assign(state[k], v);
    else state[k] = Array.isArray(v) ? v.slice() : v;
  }
  return state;
}

/* ---------- chuẩn hóa định nghĩa hành động do AI viết ---------- */
export const slug = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'hanh-dong';
const hash6 = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36).slice(0, 6).padStart(6, '0'); };

/** Một "pose" thô của AI → pose số đã kẹp giá trị. Trả thêm cảnh báo. */
export function normalizePose(raw, tag, W) {
  const out = {};
  if (typeof raw === 'string') raw = { preset: raw };
  if (!raw || typeof raw !== 'object') return out;
  for (const [k0, v] of Object.entries(raw)) {
    if (k0 === 'preset') continue;
    const k = canonBone(k0);
    if (k0 === 'ground') { out.ground = v === false || v === 0 || v === 'false' ? 0 : 1; continue; }
    if (!k) { W && W.push(tag + 'bỏ khóa không nhận ra “' + k0 + '”.'); continue; }
    if (ANGLE_GROUPS[k]) {
      if (!v || typeof v !== 'object') { W && W.push(tag + '“' + k0 + '” cần dạng {bend,turn,lean}.'); continue; }
      const o = {}, A = k === 'head' ? { bend: 'nod', pitch: 'nod', yaw: 'turn', lean: 'tilt', roll: 'tilt', side: 'tilt' } : { nod: 'bend', pitch: 'bend', yaw: 'turn', roll: 'lean', side: 'lean', tilt: 'lean' };
      for (const [f0, x] of Object.entries(v)) {
        const f = A[String(f0).toLowerCase()] || String(f0).toLowerCase();
        if (!ANGLE_GROUPS[k].includes(f) || !Number.isFinite(+x)) { W && W.push(tag + 'bỏ “' + k0 + '.' + f0 + '”.'); continue; }
        const [a, b] = LIM[f]; o[f] = r4(clamp(+x, a, b));
      }
      if (Object.keys(o).length) out[k] = o;
    } else if (LIMBS.includes(k)) {
      const d = parseDir(v, k[0] === 'l' ? 1 : -1);
      if (!d) { W && W.push(tag + 'hướng “' + JSON.stringify(v) + '” của ' + k0 + ' không hiểu được — bỏ.'); continue; }
      out[k] = d.map(r4);
    } else if (k === 'lFoot' || k === 'rFoot') {
      const x = typeof v === 'object' && v ? v.pitch : v; if (Number.isFinite(+x)) out[k] = clamp(+x, -60, 60);
    }
  }
  return out;
}

/** Định nghĩa thô → { def, warnings } | null. def là dạng số, gọn, lưu được vào dự án. */
export function normalizeDef(raw, W = []) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || raw.id || 'Hành động').slice(0, 60), tag = 'hành động “' + name + '”: ';
  const keysRaw = Array.isArray(raw.keys) ? raw.keys : Array.isArray(raw.poses) ? raw.poses : [];
  if (!keysRaw.length) { W.push(tag + 'không có khung tư thế (keys) — bỏ.'); return null; }
  const nv = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(+v) ? d : +v);
  const dur = r4(clamp(nv(raw.dur ?? raw.duration, 2), .3, 30)), repeat = Math.round(clamp(nv(raw.repeat, 1), 1, 16));
  const cycle = dur / repeat, keys = [];
  keysRaw.slice(0, 24).forEach((k, i) => {
    const isObj = k && typeof k === 'object', src = isObj && (typeof k.pose === 'string' || (k.pose && typeof k.pose === 'object')) ? k.pose : (isObj ? Object.fromEntries(Object.entries(k).filter(([x]) => !['t', 'time', 'at', 'pose'].includes(x))) : k);
    const pose = normalizePose(src, tag + 'khung ' + (i + 1) + ': ', W);
    const t = r4(clamp(nv(isObj && (k.t ?? k.time ?? k.at), i * cycle / Math.max(1, keysRaw.length - 1)), 0, cycle));
    const pre = typeof src === 'string' ? src : src && src.preset;
    keys.push({ t, ...(pre && PRESETS[String(pre).toLowerCase()] ? { preset: String(pre).toLowerCase() } : {}), pose });
  });
  keys.sort((a, b) => a.t - b.t);
  const def = { name, dur, loop: raw.loop === undefined ? repeat > 1 : !!raw.loop, repeat, ease: EASES.includes(raw.ease) ? raw.ease : 'smooth', keys };
  if (raw.from && PRESETS[String(raw.from).toLowerCase()]) def.from = String(raw.from).toLowerCase();
  def.id = 'ai-' + slug(raw.id || name) + '-' + hash6(JSON.stringify([def.name, def.dur, def.loop, def.repeat, def.ease, def.from, def.keys]));
  return def;
}

/* ---------- nội suy tư thế ---------- */
const lerp = (a, b, t) => a + (b - a) * t;
function slerpDir(a, b, t) {
  const d = clamp(dot(a, b), -1, 1);
  if (d > .9995) return unit([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
  if (d < -.9995) return qv(qa(unit(cross(a, Math.abs(a[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), Math.PI * t), a);
  const th = Math.acos(d), s = Math.sin(th); return unit([0, 1, 2].map(i => (Math.sin((1 - t) * th) * a[i] + Math.sin(t * th) * b[i]) / s));
}
function mix(a, b, t) {
  const o = {};
  for (const k of Object.keys(a)) {
    if (ANGLE_GROUPS[k]) { o[k] = {}; for (const f of Object.keys(a[k])) o[k][f] = lerp(a[k][f], b[k][f], t); }
    else if (Array.isArray(a[k])) o[k] = slerpDir(a[k], b[k], t);
    else o[k] = lerp(a[k], b[k], t);
  }
  return o;
}
const ease = (m, t) => m === 'linear' ? t : m === 'hold' ? (t < 1 ? 0 : 1) : t * t * (3 - 2 * t);

/** Dãy trạng thái đầy đủ tại các khung (mỗi khung kế thừa khung trước). */
function stateKeys(def) {
  let cur = (PRESETS[def.from] || PRESETS.idle)(); const out = [];
  for (const k of def.keys) { if (k.preset) cur = PRESETS[k.preset](); cur = applyPose(cp(cur), k.pose); out.push({ t: k.t, s: cur }); }
  return out;
}
function stateAt(ks, t, mode) {
  if (t <= ks[0].t) return cp(ks[0].s);
  for (let i = 1; i < ks.length; i++) if (t <= ks[i].t) { const a = ks[i - 1], b = ks[i], u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1; return mix(a.s, b.s, ease(mode, clamp(u, 0, 1))); }
  return cp(ks[ks.length - 1].s);
}

/* ---------- giải tư thế → quaternion cục bộ từng xương ---------- */
const WEIGHT = { spine: .3, spine1: .3, spine2: .4, neck: .4, head: .6 };
const rotAng = (bend, turn, lean) => qm(qa([0, 1, 0], turn * D2R), qm(qa([0, 0, 1], -lean * D2R), qa([1, 0, 0], bend * D2R)));
const HINGE = { arm: s => [0, -s, 0], leg: () => [1, 0, 0] };

/** state → { local: {xương: quaternion}, world: {xương: quaternion}, hipsY (cm) }. */
export function solve(st) {
  const L = {}, W = {};
  const put = (k, q) => { L[k] = q; W[k] = PARENT[k] ? qm(W[PARENT[k]], q) : q; };
  const rel = (k, d) => put(k, qm(qi(Ps[k]), qm(d, Rs[k])));        // xoay tương đối so với xương cha (hệ nhân vật)
  const h = st.hips, t = st.torso, hd = st.head, I = [0, 0, 0, 1];
  put('hips', qm(rotAng(h.bend, h.turn, h.lean), Rs.hips));
  rel('spine', rotAng(t.bend * WEIGHT.spine, t.turn * WEIGHT.spine, t.lean * WEIGHT.spine));
  rel('spine1', rotAng(t.bend * WEIGHT.spine1, t.turn * WEIGHT.spine1, t.lean * WEIGHT.spine1));
  rel('spine2', rotAng(t.bend * WEIGHT.spine2, t.turn * WEIGHT.spine2, t.lean * WEIGHT.spine2));
  rel('neck', rotAng(hd.nod * WEIGHT.neck, hd.turn * WEIGHT.neck, hd.tilt * WEIGHT.neck));
  rel('head', rotAng(hd.nod * WEIGHT.head, hd.turn * WEIGHT.head, hd.tilt * WEIGHT.head));
  rel('lSho', I); rel('rSho', I);
  const yaw = qa([0, 1, 0], h.turn * D2R);

  const chain = (a, f, side, kind, maxTw) => {       // a: cánh tay / đùi; f: cẳng tay / cẳng chân
    const par = PARENT[a], restDir = kind === 'arm' ? [side, 0, 0] : [0, -1, 0];
    const d1 = unit(qv(yaw, st[a])), d2raw = unit(qv(yaw, st[f] || st[a]));
    const theta = clamp(Math.acos(clamp(dot(d1, d2raw), -1, 1)), 0, 150 * D2R);  // góc gập tối đa 150°
    const S = qfu(restDir, d1), axRest = HINGE[kind](side);
    let psi = 0, k = 1;
    let n = cross(d1, d2raw);
    const flat = vlen(n) < 1e-3;   // hai đoạn song song / đối nhau (gập chồng 180°): không xác định được mặt phẳng → dùng mặt phẳng bản lề tự nhiên
    n = flat ? qv(S, axRest) : unit(n);
    if (theta > 2 * D2R && !flat) psi = clamp(sang(qv(S, axRest), n, d1), -maxTw * D2R, maxTw * D2R);
    const D = qm(qa(d1, psi), S), Qa = qm(D, Rs[a]);
    /* Xoay đùi / tay bị kẹp mà bản lề vẫn lệch mặt phẳng yêu cầu → giảm độ gập (yêu cầu gập ngược thì duỗi thẳng), không bao giờ gập sai chiều. */
    if (theta > 2 * D2R) k = Math.max(0, dot(qv(D, axRest), n));
    put(a, qm(qi(W[par]), Qa));
    put(f, qm(L0[f], qa(qv(qi(Rs[f]), axRest), theta * k)));
  };
  chain('lArm', 'lFore', 1, 'arm', 120); chain('rArm', 'rFore', -1, 'arm', 120);
  put('lHand', L0.lHand); put('rHand', L0.rHand);
  chain('lUp', 'lLeg', 1, 'leg', 50); chain('rUp', 'rLeg', -1, 'leg', 50);
  const foot = (k, pitch) => { const target = qm(qa([1, 0, 0], -pitch * D2R), Rs[k]); put(k, qm(qi(W[PARENT[k]]), target)); };
  foot('lFoot', st.lFoot || 0); foot('rFoot', st.rFoot || 0);

  /* Hông tự hạ / nâng để chân thấp hơn vẫn chạm sàn (tắt bằng ground:false). */
  let hy = HIPS_H + (h.y || 0) * 100;
  if (st.ground) {
    const ankleRel = (u, l) => { const du = qv(qm(W[u], qi(Rs[u])), [0, -1, 0]), dl = qv(qm(W[l], qi(Rs[l])), [0, -1, 0]); return THIGH * du[1] + SHIN * dl[1]; };
    hy = ANKLE - Math.min(ankleRel('lUp', 'lLeg'), ankleRel('rUp', 'rLeg')) + (h.y || 0) * 100;
  }
  return { local: L, world: W, hips: [(h.x || 0) * 100, hy, (h.z || 0) * 100] };
}

/** Trục bản lề thế giới của khuỷu / gối thuộc cánh tay / đùi `a` (chỉ để test). */
export const hingeAxis = (sol, a) => qv(qm(sol.world[a], qi(Rs[a])), a === 'lUp' || a === 'rUp' ? [1, 0, 0] : [0, a === 'lArm' ? -1 : 1, 0]);

/** Hướng thế giới của một đoạn xương sau khi giải (chỉ để test / kiểm tra). */
export const boneDir = (sol, k) => {
  const rest = { lArm: [1, 0, 0], lFore: [1, 0, 0], rArm: [-1, 0, 0], rFore: [-1, 0, 0] }[k] || [0, -1, 0];
  return qv(qm(sol.world[k], qi(Rs[k])), rest);
};

/** Định nghĩa đã chuẩn hóa → clip JSON (cùng dạng library/animations/*.json: { clip:{ name, duration, tracks } }). */
export function buildClip(def) {
  const ks = stateKeys(def), end = def.repeat > 1 ? def.dur / def.repeat : def.dur;
  if (ks[0].t > 0) ks.unshift({ t: 0, s: cp(ks[0].s) });
  if (def.loop && def.repeat === 1 && ks[ks.length - 1].t < end - 1e-6) ks.push({ t: end, s: cp(ks[0].s) });
  else if (def.repeat > 1 && ks[ks.length - 1].t < end - 1e-6) ks.push({ t: end, s: cp(ks[0].s) });   // lặp: cuối chu kỳ = đầu chu kỳ
  const n = Math.max(2, Math.round(def.dur * FPS) + 1), times = [], tr = {};
  for (const k of ORDER) if (k !== 'lSho' && k !== 'rSho' && k !== 'lHand' && k !== 'rHand') tr[k] = [];
  const pos = [], prev = {};
  for (let i = 0; i < n; i++) {
    const tt = Math.min(def.dur, i / FPS); times.push(r4(tt));
    let tl = tt; if (def.repeat > 1) { tl = tt % end; if (tt > 0 && tl < 1e-9) tl = end; }
    const sol = solve(stateAt(ks, tl, def.ease));
    for (const k of Object.keys(tr)) {
      let q = sol.local[k]; const p = prev[k]; if (p && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0) q = q.map(x => -x);   // giữ cùng bán cầu → nội suy mượt
      prev[k] = q; tr[k].push(...q.map(r4));
    }
    pos.push(r4(sol.hips[0]), r4(sol.hips[1]), r4(sol.hips[2]));
  }
  const tracks = Object.keys(tr).map(k => ({ name: 'mixamorig' + NAME[k] + '.quaternion', type: 'quaternion', times, values: tr[k] }));
  /* Vai / bàn tay giữ nguyên tư thế nghỉ — vẫn có track (như clip thư viện) để không kế thừa tư thế của clip trước trên cùng nhân vật. */
  const t0 = [0, r4(times[times.length - 1])];
  for (const k of ['lSho', 'rSho', 'lHand', 'rHand']) tracks.push({ name: 'mixamorig' + NAME[k] + '.quaternion', type: 'quaternion', times: t0, values: [...L0[k].map(r4), ...L0[k].map(r4)] });
  tracks.push({ name: 'mixamorigHips.position', type: 'vector', times, values: pos });
  return { clip: { name: def.name, duration: r4(times[times.length - 1] || def.dur), tracks, blendMode: 2500 }, keyframes: tracks.length * n };
}

export const BONES_DOC = 'hips, torso, head, lArm, rArm, lFore, rFore, lUp, rUp, lLeg, rLeg';

/** Ví dụ mẫu (dạng AI viết) — dùng trong prompt và được test kiểm tra nên luôn hợp lệ. */
export const EXAMPLES = [
  { id: 'vay-tay', name: 'Vẫy tay chào', dur: 2, repeat: 3, keys: [{ t: 0, pose: { rArm: 'out up:0.7', rFore: 'up out:0.3', head: { tilt: 6 } } }, { t: 0.33, pose: { rFore: 'up in:0.4' } }] },
  { id: 'cui-chao', name: 'Cúi chào', dur: 2.4, keys: [{ t: 0, pose: 'idle' }, { t: 0.9, pose: { hips: { bend: 35 }, torso: { bend: 25 }, head: { nod: 15 }, lArm: 'down fwd:0.3', rArm: 'down fwd:0.3', lFore: 'down fwd:0.3', rFore: 'down fwd:0.3', lUp: 'down', rUp: 'down', lLeg: 'down', rLeg: 'down' } }, { t: 1.5, pose: {} }, { t: 2.4, pose: 'idle' }] },
  { id: 'ngoi-xuong', name: 'Ngồi xuống ghế', dur: 1.5, keys: [{ t: 0, pose: 'idle' }, { t: 1, pose: { lUp: 'fwd down:0.1', rUp: 'fwd down:0.1', lLeg: 'down', rLeg: 'down', lArm: 'down fwd:0.5', rArm: 'down fwd:0.5', lFore: 'fwd down:0.5', rFore: 'fwd down:0.5' } }] },
  { id: 'di-bo', name: 'Đi bộ tại chỗ', dur: 2, repeat: 2, keys: [{ t: 0, pose: { lUp: 'down fwd:0.5', lLeg: 'down', rUp: 'down back:0.5', rLeg: 'down back:0.7', lArm: 'down back:0.4', rArm: 'down fwd:0.4', lFore: 'down fwd:0.2', rFore: 'down fwd:0.5', hips: { y: -0.02 } } }, { t: 0.5, pose: { rUp: 'down fwd:0.5', rLeg: 'down', lUp: 'down back:0.5', lLeg: 'down back:0.7', rArm: 'down back:0.4', lArm: 'down fwd:0.4', rFore: 'down fwd:0.2', lFore: 'down fwd:0.5' } }] },
];
