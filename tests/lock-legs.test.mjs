// Khóa chân: hông cúi / xoay chỉ kéo thân trên, hai chân giữ hướng như khi đứng.
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';

const dir = (pose, a, b, opt) => { const { pos } = AK.skeleton(pose, opt); const v = [0, 1, 2].map(i => pos[b][i] - pos[a][i]), l = Math.hypot(...v); return v.map(x => x / l); };
const close = (a, b, e = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < e);
const lock = { lockLegs: true };

for (const hips of [{ bend: 60 }, { bend: -40 }, { twist: 70 }, { side: 30, bend: 45 }]) {
  const pose = { hips };
  assert.ok(!close(dir(pose, 'lUp', 'lFoot'), dir({}, 'lUp', 'lFoot')), 'không khóa: chân bị kéo theo hông');
  for (const [a, b] of [['lUp', 'lLeg'], ['lLeg', 'lFoot'], ['rUp', 'rLeg'], ['rLeg', 'rFoot']])
    assert.ok(close(dir(pose, a, b, lock), dir({}, a, b)), 'khóa: ' + a + '→' + b + ' giữ nguyên với ' + JSON.stringify(hips));
}
// thân trên vẫn cúi
const bent = { hips: { bend: 60 } };
assert.ok(dir(bent, 'hips', 'spine2', lock)[2] > .5, 'ngực phải nghiêng ra trước');
// chân tự điều khiển vẫn cộng được: nâng đùi + cúi hông
const mix = { hips: { bend: 50 }, lUp: { elev: 40 } };
assert.ok(close(dir(mix, 'lUp', 'lLeg', lock), dir({ lUp: { elev: 40 } }, 'lUp', 'lLeg')));
// không bật khóa → hành vi cũ (nằm ngửa: chân theo thân)
assert.ok(!close(dir({ hips: { bend: -90 } }, 'lUp', 'lLeg'), dir({}, 'lUp', 'lLeg')));
// chạm sàn tính theo khung đã khóa: cúi gập khi khóa không bị nâng/lún kỳ lạ
const gs = AK.groundShift(bent, lock); assert.ok(Number.isFinite(gs) && Math.abs(gs) < .6, 'groundShift hợp lý: ' + gs);
// sanitize giữ cờ, buildClip dùng cờ
const raw = { name: 't', dur: 1, lockLegs: true, keys: [{ t: 0 }, { t: 1, pose: { hips: { bend: 60 } } }] };
const { def } = AK.sanitizeAction(raw); assert.equal(def.lockLegs, true);
assert.equal(AK.sanitizeAction({ ...raw, lockLegs: undefined }).def.lockLegs, undefined);
const qOf = (c, b) => c.tracks.find(t => t.name === AK.mixamoName(b) + '.quaternion').values.slice(-4);
const on = AK.buildClip(def), off = AK.buildClip({ ...def, lockLegs: false });
assert.ok(!close(qOf(on, 'lUp'), qOf(off, 'lUp'), 1e-3), 'quaternion đùi khác khi khóa');
assert.ok(close(qOf(on, 'hips'), qOf(off, 'hips'), 1e-6), 'quaternion hông không đổi');
console.log('lock-legs: OK');
