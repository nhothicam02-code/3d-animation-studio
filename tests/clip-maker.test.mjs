import assert from 'node:assert/strict';
import * as CM from '../js/clip-maker.js';
import * as AK from '../js/action-kit.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('✓', name); };

ok('newDef có 1 key đầu rỗng (không chụp cả người) và dựng được clip', () => {
  const d = CM.newDef('Thử'); assert.equal(d.keys.length, 1); assert.equal(d.keys[0].t, 0);
  assert.equal(Object.keys(d.keys[0].pose).length, 0);
  const c = AK.buildClip(CM.finalize(d).def); assert.ok(c.tracks.length >= 20);
});
ok('setParam tự tạo key (chỉ ghi tham số được chỉnh) và kẹp giới hạn', () => {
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
ok('aiPrompt có mô tả, schema và (tuỳ chọn) clip hiện tại gọn', () => {
  const d = CM.newDef(); CM.setParam(d, 1, 'lArm', 'elev', 120);
  const p0 = CM.aiPrompt('vẫy tay chào', null), p1 = CM.aiPrompt('vẫy tay chào', d);
  assert.ok(p0.includes('vẫy tay chào') && p0.includes('customActions') && p0.includes('QUY ƯỚC GÓC'));
  assert.ok(!p0.includes('CLIP HIỆN TẠI') && p1.includes('CLIP HIỆN TẠI') && p1.includes('"elev":120'));
  const c = CM.compactDef(d); assert.deepEqual(c.keys[0].pose, {}); assert.equal(c.keys[1].pose.lArm.elev, 120);
  assert.ok(Object.keys(c.keys[1].pose).length === 1);   // chỉ liệt kê số đo khác mặc định
});
ok('parseAI: hàng rào ```json, mảng, đối tượng đơn, dấu phẩy thừa', () => {
  const act = { id: 'vay', name: 'Vẫy tay', dur: 2, loop: true, keys: [{ t: 0, pose: {} }, { t: 1, pose: { rArm: { elev: 160, az: 100 }, rFore: { bend: 60 } } }] };
  const a = CM.parseAI('Đây là kết quả:\n```json\n' + JSON.stringify({ customActions: [act] }) + '\n```\nChúc vui!');
  assert.equal(a.def.name, 'Vẫy tay'); assert.equal(a.def.keys.length, 2); assert.equal(a.def.loop, true);
  assert.equal(CM.parseAI(JSON.stringify([act, act])).warnings.length, 1);
  assert.equal(CM.parseAI(JSON.stringify(act)).def.dur, 2);
  assert.equal(CM.parseAI('{"customActions":[{"name":"X","dur":1,"keys":[{"t":0,"pose":{"head":{"bend":10,}}},]}]}').def.keys.length, 1);
  assert.throws(() => CM.parseAI('không có json'), /JSON/);
  assert.throws(() => CM.parseAI('{"customActions":[{"name":"X"}]}'), /keys/);
  const d = CM.parseAI(JSON.stringify({ customActions: [{ name: 'Q', dur: 1, keys: [{ t: 0, pose: { lArm: { elev: 999 } } }] }] }));
  assert.equal(d.def.keys[0].pose.lArm.elev, 180); assert.ok(d.warnings.length);   // kẹp giới hạn + cảnh báo
});
console.log(n + ' test đạt');

// ---- key theo từng xương ----
{
  const ok2 = (name, f) => { f(); console.log('✓', name); };
  ok2('chỉnh một xương chỉ tạo key cho xương đó', () => {
    const d = CM.newDef(); CM.setParam(d, 1, 'lArm', 'elev', 90);
    const k = d.keys.find(x => x.t === 1);
    assert.deepEqual(Object.keys(k.pose), ['lArm']); assert.deepEqual(Object.keys(k.pose.lArm), ['elev']);
    for (const b of AK.BONES) if (b !== 'lArm') assert.ok(!d.keys.some(x => CM.hasBone(x, b)), b + ' không có key');
  });
  ok2('addBoneKey: chỉ xương đang chọn, giữ nguyên số đo, không nhân đôi', () => {
    const d = CM.newDef(); CM.setParam(d, 0, 'head', 'bend', 0); CM.setParam(d, 2, 'head', 'bend', 20);
    const before = CM.valueOf(d, 1, 'head', 'bend');
    const r = CM.addBoneKey(d, 1, 'head'); assert.equal(r.added, true);
    assert.equal(CM.valueOf(d, 1, 'head', 'bend'), before);
    assert.ok(Object.keys(r.key.pose).length === 1 && r.key.pose.head);
    assert.equal(CM.addBoneKey(d, 1, 'head').added, false);
    assert.ok(!CM.hasBone(r.key, 'lArm'));
  });
  ok2('deleteBoneKey: chỉ bỏ xương đó, key còn xương khác thì giữ', () => {
    const d = CM.newDef(); CM.setParam(d, 1, 'lArm', 'elev', 90); CM.setParam(d, 1, 'head', 'bend', 20);
    const k = d.keys.find(x => x.t === 1);
    assert.equal(CM.deleteBoneKey(d, k, 'lArm'), 'bone');
    assert.ok(!CM.hasBone(k, 'lArm') && CM.hasBone(k, 'head') && d.keys.includes(k));
    assert.equal(CM.valueOf(d, 1, 'head', 'bend'), 20);
    assert.equal(CM.valueOf(d, 1, 'lArm', 'elev'), AK.PARAMS.lArm.elev[2]);            // xương đã xóa key quay về mặc định
    assert.equal(CM.deleteBoneKey(d, k, 'lArm'), null);                                 // không có thì không làm gì
    assert.equal(CM.deleteBoneKey(d, k, 'head'), 'key'); assert.ok(!d.keys.includes(k)); // hết số đo → bỏ luôn key rỗng
  });
  ok2('deleteBoneKey: root, và không bỏ key duy nhất', () => {
    const d = CM.newDef(); CM.setParam(d, 0, 'root', 'x', .5);
    assert.equal(CM.deleteBoneKey(d, d.keys[0], 'root'), 'bone'); assert.equal(d.keys.length, 1);
    CM.setParam(d, 1, 'root', 'lift', .3); const k = d.keys.find(x => x.t === 1);
    assert.equal(CM.deleteBoneKey(d, k, 'root'), 'key'); assert.equal(d.keys.length, 1);
  });
  ok2('clip sửa từ bản cũ (key đầy đủ) vẫn xóa riêng được từng xương', () => {
    const d = CM.newDef(); d.keys[0] = CM.snapshot(d, 0); CM.ensureKey(d, 1);
    const k = d.keys[0]; assert.ok(CM.hasBone(k, 'lArm') && CM.hasBone(k, 'head'));
    assert.equal(CM.deleteBoneKey(d, k, 'lArm'), 'bone'); assert.ok(!CM.hasBone(k, 'lArm') && CM.hasBone(k, 'head'));
    assert.ok(AK.buildClip(CM.finalize(d).def).tracks.length >= 20);
  });
}
{
  const d = CM.newDef(); CM.setParam(d, 0, 'head', 'bend', 0); CM.setParam(d, 2, 'head', 'bend', 20); CM.setParam(d, 1, 'lArm', 'elev', 90);
  const hb = CM.valueOf(d, 1, 'head', 'bend'), n0 = d.keys.length;
  const r = CM.addAllKey(d, 1);
  assert.equal(d.keys.length, n0);                                           // dùng lại mốc 1s, không thêm mốc
  assert.equal(r.added, AK.BONES.length + 1 - 1);                            // mọi xương + root, trừ lArm đã có key
  assert.equal(CM.valueOf(d, 1, 'lArm', 'elev'), 90);                        // số đã chỉnh giữ nguyên
  assert.equal(CM.valueOf(d, 1, 'head', 'bend'), hb);                        // hình không đổi
  for (const b of [...AK.BONES, 'root']) assert.ok(CM.hasBone(r.key, b), b);
  assert.equal(CM.addAllKey(d, 1).added, 0);                                 // bấm lại: không có gì thêm
  const e = CM.newDef(); for (let i = 1; i < 60; i++) CM.ensureKey(e, i * .03);
  assert.equal(CM.addAllKey(e, 1.9), null);                                  // hết chỗ
  console.log('✓ addAllKey: key cho toàn bộ xương, giữ số đã chỉnh');
}
