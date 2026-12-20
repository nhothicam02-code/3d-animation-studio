/* IK + công cụ kéo cho gizmo xương trong “Clip hiện trường” (studio.html). Phần thuần (không DOM, không three) để kiểm thử bằng node: tests/ik-kit.test.mjs.
   - solveIK: kéo một điểm cuối (bàn tay, bàn chân, đầu, cổ, ngực, khuỷu, gối…) tới vị trí mới; các khớp phía trên tự gập theo (giảm bình phương tối thiểu có giảm chấn, tính FK bằng AK.skeleton).
   - RingDrag: góc xoay của vòng được CỘNG DỒN từng bước nhỏ (có giới hạn mỗi bước) thay vì cắt tia con trỏ với mặt phẳng vòng → vòng nhìn nghiêng không còn nhảy vọt.
   - scaleAmp: thu phóng biên độ của một xương quanh dáng mặc định. */
import * as AK from './action-kit.js?v=ak8';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/* ---------- IK ---------- */
/** Xương được kéo → các khớp cha sẽ gập theo (w = độ “cứng” của từng khớp: lớn thì ít đổi). Điểm cuối = vị trí khớp của chính xương được chọn. */
export const CHAINS = {
  lHand: { joints: ['lArm', 'lFore'] }, rHand: { joints: ['rArm', 'rFore'] },
  lFore: { joints: ['lArm'] }, rFore: { joints: ['rArm'] },
  lArm: { joints: ['lSho'] }, rArm: { joints: ['rSho'] },
  lFoot: { joints: ['lUp', 'lLeg'] }, rFoot: { joints: ['rUp', 'rLeg'] },
  lLeg: { joints: ['lUp'] }, rLeg: { joints: ['rUp'] },
  head: { joints: ['neck', 'spine2', 'spine1', 'spine'], w: [1, 1.4, 2, 3] },
  neck: { joints: ['spine2', 'spine1', 'spine'], w: [1.4, 2, 3] },
  spine2: { joints: ['spine1', 'spine'], w: [2, 3] },
  spine1: { joints: ['spine'], w: [3] },
};
export const canIK = b => !!CHAINS[b];

/** Vị trí điểm cuối (mét, hệ xương của action-kit) kể cả dịch chuyển gốc và độ nâng do “tự chạm sàn”. */
export function effector(pose, bone, root = {}, opt, ground = true) {
  const p = AK.skeleton(pose, opt).pos[bone], gy = ground === false ? 0 : AK.groundShift(pose, opt);
  return [p[0] + (root.x || 0), p[1] + gy + (root.lift || 0), p[2] + (root.z || 0)];
}

function solveSmall(A, b) {   // Gauss có chọn trụ
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-12;
    for (let j = c; j <= n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r[n]);
}

/** Kéo điểm cuối của `bone` tới `target` (cùng hệ với effector()).
 *  pose: tư thế đủ tham số (hoặc thô); o = { root, opt, ground, iters, prior }  (prior = độ “lười” đổi so với tư thế xuất phát, mặc định 1e-6: kéo liên tục thì tham số đổi êm, nhất là khi tay / chân buông thẳng). Không sửa pose.
 *  Trả { values: { khớp: { tham số: độ } } (chỉ các khớp trong chuỗi), err (m), reached } hoặc null nếu xương không có chuỗi IK. */
export function solveIK(pose, bone, target, o = {}) {
  const ch = CHAINS[bone]; if (!ch) return null;
  const P = AK.fullPose(pose), root = o.root || {}, opt = o.opt, ground = o.ground;
  const vars = [];
  // twist (xoay quanh trục xương) ít ảnh hưởng vị trí điểm cuối nên để “cứng” hơn, tránh trôi
  ch.joints.forEach((j, ji) => { for (const [n, r] of Object.entries(AK.PARAMS[j])) vars.push({ j, n, lo: r[0], hi: r[1], w: (ch.w ? ch.w[ji] : 1) * (n === 'twist' ? 1.5 : 1) }); });
  const x0 = vars.map(v => P[v.j][v.n]), LAM0 = 1e-8, PRI = o.prior ?? 1e-6, H = .5, E = () => effector(P, bone, root, opt, ground);
  let e0 = E(), dist = len(sub(target, e0));
  for (let it = 0; it < (o.iters || 60) && dist > 3e-4; it++) {
    let e = sub(target, e0); if (dist > .12) e = mul(e, .12 / dist);   // đi từng đoạn ngắn cho ổn định
    const J = vars.map(v => {
      const keep = P[v.j][v.n], h = keep + H <= v.hi ? H : -H; P[v.j][v.n] = keep + h;
      const e1 = E(); P[v.j][v.n] = keep; return mul(sub(e1, e0), 1 / h);   // m / độ
    });
    const dc = Math.min(dist, .12), LAM = LAM0 + 2e-4 * dc * dc;   // giảm chấn theo sai số: xa thì thận trọng, gần đích thì để chạy hết thung lũng hẹp
    const A = vars.map((va, a) => vars.map((vb, b) => dot(J[a], J[b]) + (a === b ? (LAM + PRI) * va.w * va.w : 0)));
    const rhs = vars.map((v, a) => dot(J[a], e) - PRI * v.w * v.w * (P[v.j][v.n] - x0[a]));
    const dx = solveSmall(A, rhs); let moved = 0;
    vars.forEach((v, a) => { const nv = clamp(P[v.j][v.n] + clamp(dx[a], -15, 15), v.lo, v.hi); moved = Math.max(moved, Math.abs(nv - P[v.j][v.n])); P[v.j][v.n] = nv; });
    const e1 = E(), d1 = len(sub(target, e1));
    e0 = e1; if (moved < 1e-3 || Math.abs(dist - d1) < 1e-6) { dist = d1; break; } dist = d1;
  }
  const values = {}; for (const v of vars) (values[v.j] ||= {})[v.n] = Math.round(P[v.j][v.n] * 1e4) / 1e4;
  return { values, err: dist, reached: dist < 2e-3 };
}

/* ---------- Thu phóng biên độ ---------- */
/** Nhân biên độ (độ lệch so với dáng mặc định) của MỘT xương với f. f > 1 mạnh hơn, f < 1 nhẹ hơn; kết quả kẹp trong khoảng cho phép. */
export function scaleAmp(bone, p0, f) {
  const out = {};
  for (const [n, [lo, hi, d]] of Object.entries(AK.PARAMS[bone] || {})) { const v = p0[n] ?? d; out[n] = Math.round(clamp(d + (v - d) * f, lo, hi) * 1e4) / 1e4; }
  return out;
}
/** Hệ số thu phóng từ khoảng cách con trỏ tới tâm (px): d / d0, kẹp [0.05, 3]; fine = kéo chậm ~3 lần. */
export function scaleFactor(d, d0, fine = false) {
  let f = clamp(d / Math.max(d0, 20), .05, 3);
  return fine ? 1 + (f - 1) / 3 : f;
}

/* ---------- Kéo vòng xoay ---------- */
const rodrigues = (v, d, rad) => { const c = Math.cos(rad), s = Math.sin(rad); return add(add(mul(v, c), mul(cross(d, v), s)), mul(d, dot(d, v) * (1 - c))); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Góc xoay cộng dồn (độ) quanh trục d khi kéo con trỏ trên một vòng.
 *  proj(p3) → [x, y] pixel; P0 = tâm vòng; grab = điểm vòng bị bấm; cam = vị trí camera; ptr = con trỏ ban đầu [x, y].
 *  Mỗi sự kiện chỉ cộng tối đa `cap` độ (chậm 3 lần nếu fine) nên không bao giờ nhảy vọt:
 *  - vòng nhìn gần chính diện: góc con trỏ quanh tâm vòng trên màn hình;
 *  - vòng nhìn nghiêng / cạnh: kéo theo tiếp tuyến của vòng tại điểm bấm (px mỗi radian được chặn dưới để không phóng đại). */
export class RingDrag {
  constructor({ proj, P0, d, grab, cam, ptr, cap = 12, minPxPerRad = 40 }) {
    this.proj = proj; this.P0 = P0; this.d = unit(d); this.cam = cam; this.cap = cap; this.minPx = minPxPerRad;
    const r = sub(grab, P0); this.r0 = unit(sub(r, mul(this.d, dot(r, this.d))));   // bán kính tại điểm bấm, nằm trong mặt phẳng vòng
    this.th = 0; this.last = ptr.slice();
  }
  move(ptr, fine = false) {
    const { proj, P0, d } = this, rad = this.th * DEG, G = add(P0, rodrigues(this.r0, d, rad)), g = proj(G), c = proj(P0), eps = .05;
    const g2 = proj(add(P0, rodrigues(this.r0, d, rad + eps))), v = [(g2[0] - g[0]) / eps, (g2[1] - g[1]) / eps], L = Math.hypot(v[0], v[1]);
    const facing = Math.abs(dot(unit(sub(this.cam, P0)), d));
    let dth = 0;   // radian
    if (facing > .55 && Math.hypot(ptr[0] - c[0], ptr[1] - c[1]) > 8 && Math.hypot(this.last[0] - c[0], this.last[1] - c[1]) > 8) {
      const da = wrap(Math.atan2(ptr[1] - c[1], ptr[0] - c[0]) - Math.atan2(this.last[1] - c[1], this.last[0] - c[0]));
      dth = ((g[0] - c[0]) * v[1] - (g[1] - c[1]) * v[0] >= 0 ? 1 : -1) * da;
    } else if (L > 1e-6) {
      dth = ((ptr[0] - this.last[0]) * v[0] + (ptr[1] - this.last[1]) * v[1]) / (L * Math.max(L, this.minPx));
    }
    let deg = dth / DEG; if (fine) deg /= 3;
    const cap = fine ? this.cap / 3 : this.cap;
    this.th += clamp(deg, -cap, cap); this.last = ptr.slice();
    return this.th;
  }
}
