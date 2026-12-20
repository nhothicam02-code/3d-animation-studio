// Gizmo xoay xương trong cảnh: kéo vòng xoay → tham số khớp phải cho đúng phép xoay mong muốn (khi khớp làm được).
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
const dot = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
const qr = (x, y, z, deg) => { const h = deg * Math.PI / 360, s = Math.sin(h); return [x * s, y * s, z * s, Math.cos(h)]; };
// 1) Khôi phục chính xác: d của tham số bất kỳ (trong khoảng) → giải ngược ra phép xoay đó
let worst = 1;
for (const k of AK.BONES) {
  for (let n = 0; n < 12; n++) {
    const p = {}; for (const [nm, [lo, hi]] of Object.entries(AK.PARAMS[k])) p[nm] = lo + (hi - lo) * (.15 + .7 * ((n * 7 + nm.length * 3) % 10) / 10);
    const dT = AK.jointRotation(k, p), s = AK.solveJoint(k, dT, {});
    worst = Math.min(worst, dot(AK.jointRotation(k, s), dT));
  }
}
assert.ok(worst > 0.9999, 'giải ngược khớp kém chính xác: |dot| nhỏ nhất = ' + worst);
// 2) Kéo vòng quanh trục dọc (Y) của đầu / cổ: chỉ đổi twist, giữ nguyên các tham số còn lại
{
  const pose = {}, R = qr(0, 1, 0, 30), d = AK.rotatedJoint(pose, 'head', R), s = AK.solveJoint('head', d, AK.fullPose(pose).head);
  assert.ok(Math.abs(Math.abs(s.twist) - 30) < .5 && Math.abs(s.bend) < .5 && Math.abs(s.side) < .5, 'head twist ' + JSON.stringify(s));
}
// 3) Khớp bản lề (đầu gối): xoay quanh trục không phải trục gập thì bị kẹp, vẫn trả về giá trị hợp lệ trong khoảng
{
  const d = AK.rotatedJoint({}, 'lLeg', qr(0, 1, 0, 40)), s = AK.solveJoint('lLeg', d, {});
  const [lo, hi] = AK.PARAMS.lLeg.bend; assert.ok(s.bend >= lo && s.bend <= hi && Number.isFinite(s.bend));
}
// 4) Liên tục: kéo từng bước nhỏ không nhảy giá trị (cánh tay)
{
  const pose = { lArm: { elev: 60, az: 90, twist: 0 } }; let p = AK.fullPose(pose).lArm, prev = p.elev;
  for (let a = 2; a <= 40; a += 2) {
    const d = AK.rotatedJoint(pose, 'lArm', qr(0, 0, 1, a)), s = AK.solveJoint('lArm', d, p);
    assert.ok(Math.abs(s.elev - prev) < 8, 'nhảy giá trị ở ' + a + '°: ' + prev + ' → ' + s.elev); prev = s.elev; p = s;
  }
}
// 5) Điểm kỳ dị (đùi buông thẳng, elev≈3): kéo quanh trục dọc 5° chỉ đổi az / twist vài độ (trước khi thêm ràng buộc “đổi ít nhất”: az 58°, twist −45°)
{
  const pose = {}, p0 = AK.fullPose(pose).lUp, s = AK.solveJoint('lUp', AK.rotatedJoint(pose, 'lUp', qr(0, 1, 0, 5)), p0);
  assert.ok(Math.abs(s.az - p0.az) < 8 && Math.abs(s.twist - p0.twist) < 8, 'az / twist nhảy: ' + JSON.stringify(s));
}
console.log('gizmo-solve: OK (độ khớp tệ nhất ' + worst.toFixed(6) + ')');
