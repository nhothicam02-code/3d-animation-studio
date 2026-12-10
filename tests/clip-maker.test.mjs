import assert from 'node:assert/strict';
import * as CM from '../js/clip-maker.js';
import * as AK from '../js/action-kit.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('✓', name); };

ok('newDef có 1 key đầy đủ tham số và dựng được clip', () => {
  const d = CM.newDef('Thử'); assert.equal(d.keys.length, 1); assert.equal(d.keys[0].t, 0);
  assert.equal(Object.keys(d.keys[0].pose).length, AK.BONES.length);
  const c = AK.buildClip(CM.finalize(d).def); assert.ok(c.tracks.length >= 20);
});
ok('setParam tự tạo key (chụp tư thế) và kẹp giới hạn', () => {
  const d = CM.newDef(); const k = CM.setParam(d, 1, 'lArm', 'elev', 500);
  assert.equal(d.keys.length, 2); assert.equal(k.t, 1); assert.equal(k.pose.lArm.elev, 180);
  assert.equal(CM.valueOf(d, 1, 'lArm', 'elev'), 180);
  assert.ok(CM.valueOf(d, .5, 'lArm', 'elev') > AK.PARAMS.lArm.elev[2] && CM.valueOf(d, .5, 'lArm', 'elev') < 180);   // nội suy giữa 2 key
});
ok('chỉnh lại tại key có sẵn không tạo key mới', () => {
  const d = CM.newDef(); CM.setParam(d, 1, 'head', 'twist', 30); CM.setParam(d, 1.005, 'head', 'bend', 10);
  assert.equal(d.keys.length, 2);
});
ok('root: nhấc người và dựng clip', () => {
  const d = CM.newDef(); CM.setParam(d, 1, 'root', 'lift', .5); assert.equal(CM.valueOf(d, 1, 'root', 'lift'), .5);
  const c = AK.buildClip(CM.finalize(d).def), pos = c.tracks.find(t => t.name.endsWith('Hips.position'));
  assert.ok(pos.values[(pos.values.length / 3 - 1) * 3 + 1] > pos.values[1] + 10);   // cm
});
ok('mirrorBone chép sang bên kia, xương giữa thì không', () => {
  const d = CM.newDef(); CM.setParam(d, 1, 'lArm', 'elev', 90); CM.mirrorBone(d, 1, 'lArm');
  assert.equal(CM.valueOf(d, 1, 'rArm', 'elev'), 90); assert.equal(CM.mirrorBone(d, 1, 'head'), null);
});
ok('resetBone về mặc định', () => {
  const d = CM.newDef(); CM.setParam(d, 1, 'lFore', 'bend', 100); CM.resetBone(d, 1, 'lFore');
  assert.equal(CM.valueOf(d, 1, 'lFore', 'bend'), AK.PARAMS.lFore.bend[2]);
});
ok('moveKey / deleteKey / duplicateKey / giới hạn', () => {
  const d = CM.newDef(); const a = CM.ensureKey(d, 1); CM.ensureKey(d, 1.5);
  assert.equal(CM.moveKey(d, a, 1.5), false); assert.equal(CM.moveKey(d, a, 1.2), true); assert.equal(a.t, 1.2);
  assert.ok(CM.duplicateKey(d, a, 1.9)); assert.equal(d.keys.length, 4);
  assert.equal(CM.deleteKey(d, a), true);
  const e = CM.newDef(); assert.equal(CM.deleteKey(e, e.keys[0]), false);
  for (let i = 1; i < 60; i++) CM.ensureKey(e, i * .03); assert.equal(e.keys.length, AK.MAX_KEYS);
  assert.equal(CM.setParam(e, 1.9, 'head', 'bend', 5), null);
});
ok('setDur kẹp key về cuối, gộp trùng', () => {
  const d = CM.newDef(); CM.ensureKey(d, 1.5); CM.ensureKey(d, 1.9); CM.setDur(d, 1);
  assert.equal(d.dur, 1); assert.ok(d.keys.every(k => k.t <= 1)); assert.equal(new Set(d.keys.map(k => k.t)).size, d.keys.length);
});
ok('ease và hasParam', () => {
  const d = CM.newDef(); const k = CM.setParam(d, 1, 'head', 'tilt', 5) || CM.setParam(d, 1, 'head', 'side', 5); k.ease = 'hold';
  assert.equal(CM.finalize(d).def.keys.find(x => x.t === 1).ease, 'hold');
  assert.ok(CM.hasBone(k, 'head')); assert.ok(CM.hasParam(k, 'head', 'side'));
});
ok('History hoàn tác / làm lại, gộp thao tác kéo', () => {
  const d = CM.newDef(), h = new CM.History(); h.push(d, 'x'); CM.setParam(d, 1, 'head', 'bend', 20); h.push(d, 'x');
  assert.equal(h.u.length, 1);
  const u = h.undo(d); assert.equal(u.keys.length, 1); const r = h.redo(u); assert.equal(r.keys.length, 2);
});
ok('nhãn tiếng Việt đủ cho mọi tham số', () => {
  for (const b of [...AK.BONES, 'root']) { assert.ok(CM.boneLabel(b)); for (const p of Object.keys(CM.paramsOf(b))) assert.ok(CM.paramLabel(b, p), b + '.' + p); }
});
console.log(n + ' test đạt');
