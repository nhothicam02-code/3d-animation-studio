// IK cho gizmo "Di chuyển" + thu phóng biên độ (js/action-kit.js)
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('✓', name); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const apply = (pose, sol) => { const P = JSON.parse(JSON.stringify(AK.fullPose(pose))); for (const [b, v] of Object.entries(sol || {})) P[b] = { ...P[b], ...v }; return P; };
const inRange = P => { for (const [b, ps] of Object.entries(P)) for (const [p, v] of Object.entries(ps)) { const r = AK.PARAMS[b][p]; assert.ok(v >= r[0] - 1e-6 && v <= r[1] + 1e-6, b + '.' + p + '=' + v); } };

ok('chuỗi IK: tay / chân / thân có, hông và đùi không', () => {
  assert.deepEqual(AK.ikChain('lHand'), ['lSho', 'lArm', 'lFore']); assert.deepEqual(AK.ikChain('rFoot'), ['rUp', 'rLeg']);
  assert.equal(AK.ikChain('hips'), null); assert.equal(AK.ikChain('lUp'), null);
});
ok('kéo cổ tay trái trong tầm với: tới đúng điểm (< 5 mm), tham số trong khoảng', () => {
  const p0 = AK.jointPos({}, 'lHand'), t = [p0[0] - .05, p0[1] + .45, p0[2] + .30];
  const sol = AK.solveIK({}, 'lHand', t), P = apply({}, sol);
  assert.ok(dist(AK.jointPos(P, 'lHand'), t) < .005, 'sai số ' + dist(AK.jointPos(P, 'lHand'), t)); inRange(P);
  for (const b of ['lHip', 'rArm', 'lUp', 'rUp', 'hips']) assert.ok(!(b in sol));
});
ok('ngoài tầm với: kẹp về gần nhất, không NaN, không vọt', () => {
  const p0 = AK.jointPos({}, 'lHand'), sol = AK.solveIK({}, 'lHand', [p0[0] + 3, p0[1], p0[2]]), P = apply({}, sol); inRange(P);
  const pe = AK.jointPos(P, 'lHand'); assert.ok(Number.isFinite(pe[0]) && pe[0] > p0[0], 'tay phải vươn ra');
  const sh = AK.jointPos(P, 'lArm'); assert.ok(dist(pe, sh) <= .285 + .265 + .02, 'không dài hơn cánh tay');
});
ok('liên tục: kéo từng bước nhỏ, mỗi bước khớp xoay < 15° thật sự (tham số az / twist gần điểm kỳ dị có thể đổi nhiều nhưng hình không nhảy)', () => {
  const p0 = AK.jointPos({}, 'lHand'); let from = null, prev = null, worst = 0;
  const ang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI;
  for (let i = 1; i <= 40; i++) {
    const t = [p0[0] - .15 * i / 40, p0[1] + .5 * i / 40, p0[2] + .35 * i / 40], sol = AK.solveIK({}, 'lHand', t, undefined, from);
    const cur = apply({}, sol); if (prev) for (const b of ['lSho', 'lArm', 'lFore']) worst = Math.max(worst, ang(AK.jointRotation(b, cur[b]), AK.jointRotation(b, prev[b])));
    prev = cur; from = cur;
  }
  assert.ok(worst < 15, 'bước xoay lớn nhất ' + worst);
});
ok('chân: kéo mắt cá chân nhấc lên, gối gập, chân kia không đổi', () => {
  const p0 = AK.jointPos({}, 'lFoot'), t = [p0[0], p0[1] + .25, p0[2] + .25], sol = AK.solveIK({}, 'lFoot', t), P = apply({}, sol);
  assert.ok(dist(AK.jointPos(P, 'lFoot'), t) < .005); assert.ok(P.lLeg.bend > 20); assert.ok(!('rUp' in sol) && !('rLeg' in sol));
});
ok('khóa chân (lockW) vẫn giải đúng khi hông đã xoay', () => {
  const pose = { hips: { twist: 40 } }, opt = { lockLegs: true }, p0 = AK.jointPos(pose, 'lFoot', opt), t = [p0[0], p0[1] + .2, p0[2] + .2];
  const P = apply(pose, AK.solveIK(pose, 'lFoot', t, opt)); assert.ok(dist(AK.jointPos(P, 'lFoot', opt), t) < .005);
});
ok('khớp không có IK trả null; đầu / cổ dùng được chuỗi thân', () => {
  assert.equal(AK.solveIK({}, 'hips', [0, 1, 0]), null);
  const p0 = AK.jointPos({}, 'head'), P = apply({}, AK.solveIK({}, 'head', [p0[0], p0[1] - .05, p0[2] + .1]));
  assert.ok(dist(AK.jointPos(P, 'head'), [p0[0], p0[1] - .05, p0[2] + .1]) < .01);
});
ok('rotatedJoint nhận opt khóa chân và vẫn tương thích gọi cũ', () => {
  const R = [0, 0, Math.sin(.1), Math.cos(.1)], a = AK.rotatedJoint({}, 'lArm', R), b = AK.rotatedJoint({}, 'lArm', R, { lockLegs: true });
  assert.ok(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) > .99999);
});
ok('scaleBoneParams: ×0 về mặc định, ×1 giữ nguyên, ×0.5 nửa, kẹp khoảng', () => {
  const v = { elev: 80, az: 90, twist: 20 }, d = AK.PARAMS.lArm;
  assert.deepEqual(AK.scaleBoneParams('lArm', v, 0), { elev: d.elev[2], az: d.az[2], twist: d.twist[2] });
  assert.deepEqual(AK.scaleBoneParams('lArm', v, 1), v);
  assert.equal(AK.scaleBoneParams('lArm', v, .5).elev, 44);
  assert.equal(AK.scaleBoneParams('lArm', v, 10).elev, 180);
});
console.log('ik: OK (' + n + ' phép thử)');
