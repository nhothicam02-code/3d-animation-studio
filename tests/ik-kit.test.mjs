// IK + kéo vòng xoay + thu phóng của gizmo “Clip hiện trường”.
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
import * as IK from '../js/ik-kit.js';
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const qr = (x, y, z, deg) => { const h = deg * Math.PI / 360, s = Math.sin(h); return [x * s, y * s, z * s, Math.cos(h)]; };

const settle = (pose, bone, t, o) => { let s, n = 0; do { s = IK.solveIK(pose, bone, t, o); pose = { ...pose, ...s.values }; n++; } while (!s.reached && n < 12); return s; };   // studio gọi lại mỗi khung hình cho tới khi tới nơi
// 1) IK với mọi chuỗi: kéo điểm cuối tới chỗ với tới được (lấy từ một tư thế khác) → trúng đích, tham số trong khoảng
for (const bone of Object.keys(IK.CHAINS)) {
  const ch = IK.CHAINS[bone], goal = {}, start = {};
  ch.joints.forEach((j, i) => { goal[j] = {}; for (const [n, [lo, hi, d]] of Object.entries(AK.PARAMS[j])) goal[j][n] = Math.min(hi, Math.max(lo, n.length % 2 ? d + (hi - d) * (.25 + .08 * i) : d + (lo - d) * .15)); });
  const tgt = IK.effector(goal, bone), s = IK.solveIK(start, bone, tgt, { prior: 0 });
  assert.ok(s.err < 4e-3, bone + ': IK sai ' + (s.err * 1000).toFixed(1) + ' mm');
  for (const j of ch.joints) for (const [n, v] of Object.entries(s.values[j])) assert.ok(v >= AK.PARAMS[j][n][0] - 1e-6 && v <= AK.PARAMS[j][n][1] + 1e-6, bone + ' vượt khoảng ' + j + '.' + n);
}
// 2) Bàn tay: kéo tay trái ra trước 12 cm và lên 12 cm → xương khác không bị đụng, tay đi đúng hướng
{
  let pose = {}; const e0 = IK.effector(pose, 'lHand'), t = [e0[0], e0[1] + .12, e0[2] + .12]; let s, n = 0;
  do { s = IK.solveIK(pose, 'lHand', t); pose = { ...pose, ...s.values }; n++; } while (!s.reached && n < 12);   // studio gọi lại mỗi khung hình cho tới khi tới nơi
  assert.ok(s.reached, 'tay chưa tới nơi sau ' + n + ' lần: ' + s.err);
  assert.deepEqual(Object.keys(s.values).sort(), ['lArm', 'lFore']);
  assert.ok(dist(IK.effector(pose, 'lHand'), t) < 2e-3);
}
// 3) Ngoài tầm với: tay duỗi thẳng về phía đích, không NaN
{
  const e0 = IK.effector({}, 'lHand'), s = IK.solveIK({}, 'lHand', [e0[0] + 3, e0[1], e0[2]]);
  assert.ok(!s.reached && Object.values(s.values).every(o => Object.values(o).every(Number.isFinite)));
  assert.ok(IK.effector(s.values, 'lHand')[0] > e0[0] + .3, 'tay phải vươn về phía đích');
}
// 4) Bàn chân nhấc lên: gối tự gập; chân kia và thân không đổi tham số
{
  const e0 = IK.effector({}, 'lFoot'), s = settle({}, 'lFoot', [e0[0], e0[1] + .25, e0[2] + .15], { ground: false });
  assert.ok(s.reached && s.values.lLeg.bend > 15, JSON.stringify(s));
  assert.ok(!s.values.rUp && !s.values.rLeg && !s.values.hips);
}
// 5) Kéo từng bước nhỏ (2 mm): tham số đổi liên tục (không nhảy)
{
  let pose = {}, prev = AK.fullPose(pose), e0 = IK.effector(pose, 'rHand');
  for (let i = 1; i <= 30; i++) {
    const s = IK.solveIK(pose, 'rHand', [e0[0], e0[1] + .002 * i, e0[2] + .0016 * i]); pose = { ...pose, ...s.values };
    for (const j of ['rArm', 'rFore']) for (const n of Object.keys(AK.PARAMS[j])) assert.ok(Math.abs(pose[j][n] - prev[j][n]) < 9, `nhảy ${j}.${n} ở bước ${i}: ${prev[j][n]} → ${pose[j][n]}`);
    prev = AK.fullPose(pose);
  }
}
// 6) Đầu: kéo ra trước, thân tự cúi
{
  const e0 = IK.effector({}, 'head'), s = settle({}, 'head', [e0[0], e0[1] - .05, e0[2] + .15]);
  assert.ok(s.err < 5e-3 && (s.values.spine.bend + s.values.spine1.bend + s.values.spine2.bend + s.values.neck.bend) > 15, JSON.stringify(s));
}
// 7) Thu phóng biên độ
{
  const p = { elev: 90, az: 90, twist: 0 }, a = IK.scaleAmp('lArm', p, .5), b = IK.scaleAmp('lArm', p, 2), z = IK.scaleAmp('lArm', p, 1);
  assert.ok(a.elev < 90 && a.elev > 8 && b.elev > 90 && Math.abs(z.elev - 90) < 1e-9);
  assert.ok(Math.abs(IK.scaleAmp('lArm', p, 0).elev - 8) < 1e-9);
  assert.ok(IK.scaleAmp('lArm', { elev: 170 }, 3).elev <= 180);
  assert.ok(IK.scaleFactor(100, 50) === 2 && IK.scaleFactor(1, 50) === .05 && IK.scaleFactor(100, 50, true) < 1.4);
}
// 8) Kéo vòng: camera phối cảnh đơn giản (nhìn về −z, y xuống)
const persp = cam => p => { const x = p[0] - cam[0], y = p[1] - cam[1], z = cam[2] - p[2]; return [400 + x / z * 500, 300 - y / z * 500]; };
{
  const cam = [0, 0, 5], proj = persp(cam);   // vòng chính diện (trục z): kéo con trỏ quanh tâm 30°
  const rd = new IK.RingDrag({ proj, P0: [0, 0, 0], d: [0, 0, 1], grab: [1, 0, 0], cam, ptr: proj([1, 0, 0]) });
  const c = proj([0, 0, 0]); let th = 0;
  for (let a = 3; a <= 30; a += 3) { const r = 100, ang = a * Math.PI / 180; th = rd.move([c[0] + r * Math.cos(ang), c[1] - r * Math.sin(ang)]); }
  assert.ok(Math.abs(th - 30) < 1, 'vòng chính diện: ' + th);   // ngược chiều kim đồng hồ trên màn hình = + quanh +z
}
{
  const cam = [0, .3, 6], proj = persp(cam);   // vòng gần như nằm ngang theo tầm mắt (trục y, nhìn nghiêng ~3°): con trỏ giật mạnh → mỗi bước ≤ 12°
  const rd = new IK.RingDrag({ proj, P0: [0, 0, 0], d: [0, 1, 0], grab: [1, 0, 0], cam, ptr: [500, 300] });
  let prev = 0, mx = 0, th = 0;
  for (let i = 1; i <= 40; i++) { th = rd.move([500 + (i % 2 ? 1 : -1) * 60 * i, 300 + 40 * Math.sin(i)]); mx = Math.max(mx, Math.abs(th - prev)); prev = th; }
  assert.ok(mx <= 12.0001 && Number.isFinite(th), 'bước tối đa ' + mx);
  const fine = new IK.RingDrag({ proj, P0: [0, 0, 0], d: [0, 1, 0], grab: [0, 0, 1], cam, ptr: [400, 300] }), norm = new IK.RingDrag({ proj, P0: [0, 0, 0], d: [0, 1, 0], grab: [0, 0, 1], cam, ptr: [400, 300] });
  const a = fine.move([430, 300], true), b = norm.move([430, 300], false);
  assert.ok(Math.abs(b) > 1e-6 && Math.abs(a) < Math.abs(b) * .5, `Tinh: ${a} vs ${b}`);
}
// 9) Điểm kỳ dị: đùi buông thẳng, kéo quanh trục dọc 5° → az / twist chỉ đổi vài độ (trước khi sửa: az 58°, twist −45°)
{
  const k = 'lUp', pose = {}, p0 = AK.fullPose(pose)[k], s = AK.solveJoint(k, AK.rotatedJoint(pose, k, qr(0, 1, 0, 5)), p0);
  assert.ok(Math.abs(s.az - p0.az) < 8 && Math.abs(s.twist - p0.twist) < 8, JSON.stringify(s));
}
console.log('ik-kit: OK');
