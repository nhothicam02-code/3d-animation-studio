// Chạy: node tests/action-kit.test.mjs — kiểm tra js/action-kit.js (hành động tự sáng tạo) và phần nối vào js/script-kit.js.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as AK from '../js/action-kit.js';
import * as SKIT from '../js/script-kit.js';

const near = (a, b, e = .06, m = '') => assert.ok(Math.abs(a - b) <= e, m + ' ' + a + ' ≠ ' + b);
const dir = (pose, a, b) => AK.segmentDir(pose, a, b);
const V = (v, x, y, z, m) => { near(v[0], x, .06, m + ' x'); near(v[1], y, .06, m + ' y'); near(v[2], z, .06, m + ' z'); };

// 1) Quy ước trục: trái +x, trước +z, lên +y — đối xứng hai bên
V(dir({ lArm: { elev: 90, az: 90 } }, 'lArm', 'lFore'), 1, 0, 0, 'tay trái dang ngang');
V(dir({ rArm: { elev: 90, az: 90 } }, 'rArm', 'rFore'), -1, 0, 0, 'tay phải dang ngang');
V(dir({ lArm: { elev: 90, az: 0 } }, 'lArm', 'lFore'), 0, 0, 1, 'tay trái ra trước');
V(dir({ rArm: { elev: 90, az: 0 } }, 'rArm', 'rFore'), 0, 0, 1, 'tay phải ra trước');
V(dir({ lArm: { elev: 180 } }, 'lArm', 'lFore'), 0, 1, 0, 'tay lên trời');
V(dir({ lArm: { elev: 90, az: -90 } }, 'lArm', 'lFore'), -1, 0, 0, 'tay trái vắt chéo qua ngực');
V(dir({ lArm: { elev: 0 }, lFore: { bend: 90 } }, 'lFore', 'lHand'), 0, 0, 1, 'khuỷu trái gập ra trước');
V(dir({ rArm: { elev: 0 }, rFore: { bend: 90 } }, 'rFore', 'rHand'), 0, 0, 1, 'khuỷu phải gập ra trước');
V(dir({ lUp: { elev: 90, az: 0 } }, 'lUp', 'lLeg'), 0, 0, 1, 'đùi giơ ra trước');
V(dir({ lUp: { elev: 45, az: 90 } }, 'lUp', 'lLeg'), .71, -.71, 0, 'chân trái dạng ra ngoài');
V(dir({ rUp: { elev: 45, az: 90 } }, 'rUp', 'rLeg'), -.71, -.71, 0, 'chân phải dạng ra ngoài');
V(dir({ lLeg: { bend: 90 } }, 'lLeg', 'lFoot'), 0, 0, -1, 'gối gập: cẳng chân ra sau');
V(dir({ lUp: { elev: 90 }, lLeg: { bend: 90 } }, 'lLeg', 'lFoot'), 0, -1, 0, 'ngồi: đùi ngang, cẳng chân thẳng xuống');
assert.ok(dir({ spine: { bend: 40 } }, 'spine', 'spine1')[2] > .5, 'bend + = cúi ra trước');
assert.ok(dir({ spine: { side: 30 } }, 'spine', 'spine1')[0] > .4, 'side + = nghiêng sang trái (+x)');

// 2) Dáng mặc định ≈ frame đầu clip thư viện "đứng thở" (kiểm chứng bảng T-pose + quy ước trục)
{
  const clip = JSON.parse(fs.readFileSync(new URL('../library/animations/dung-tho-tay-tha.json', import.meta.url), 'utf8')).clip, loc = AK.poseToLocal({});
  const K = { Hips: 'hips', Spine: 'spine', Spine1: 'spine1', Spine2: 'spine2', Neck: 'neck', Head: 'head', LeftShoulder: 'lSho', LeftArm: 'lArm', LeftForeArm: 'lFore', LeftHand: 'lHand', RightShoulder: 'rSho', RightArm: 'rArm', RightForeArm: 'rFore', RightHand: 'rHand', LeftUpLeg: 'lUp', LeftLeg: 'lLeg', LeftFoot: 'lFoot', RightUpLeg: 'rUp', RightLeg: 'rLeg', RightFoot: 'rFoot' };
  let n = 0;
  for (const tr of clip.tracks) {
    const m = tr.name.match(/^mixamorig(\w+)\.quaternion$/); if (!m) continue;
    const q = tr.values.slice(0, 4), p = loc[K[m[1]]], ang = 2 * Math.acos(Math.min(1, Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]))) * 180 / Math.PI;
    assert.ok(ang < 12, m[1] + ' lệch ' + ang.toFixed(1) + '° so với clip thư viện'); n++;
  }
  assert.equal(n, 20);
}

// 3) Chạm sàn
near(AK.groundShift({}), 0, .002, 'đứng thả lỏng không bị dịch');
{
  const lie = AK.HIPS_H + AK.groundShift({ hips: { bend: -90 } });
  assert.ok(lie > .05 && lie < .25, 'nằm ngửa: hông sát sàn (' + lie.toFixed(2) + ')');
  const sit = AK.HIPS_H + AK.groundShift({ lUp: { elev: 90 }, rUp: { elev: 90 }, lLeg: { bend: 90 }, rLeg: { bend: 90 } });
  assert.ok(sit > .45 && sit < .7, 'ngồi ghế: hông ~0.55 m (' + sit.toFixed(2) + ')');
  const sq = AK.HIPS_H + AK.groundShift({ lUp: { elev: 115 }, rUp: { elev: 115 }, lLeg: { bend: 130 }, rLeg: { bend: 130 }, spine1: { bend: 25 } });
  assert.ok(sq > .25 && sq < .55, 'ngồi xổm (' + sq.toFixed(2) + ')');
  assert.ok(AK.HIPS_H + AK.groundShift({ hips: { bend: 180 }, lArm: { elev: 180 }, rArm: { elev: 180 } }) > .95, 'chống tay lộn ngược: hông cao ≈ chiều dài tay + thân');
}

// 4) sanitizeAction: kẹp góc, bỏ xương / tham số lạ, gộp key trùng, alias tên xương
{
  const { def, warnings } = AK.sanitizeAction({ name: 'Thử Ở Đây', dur: 99, keys: [
    { t: 1, pose: { 'Left Arm': { elev: 999, az: 10, bogus: 1 }, mixamorigHead: { bend: 20 }, canh: { x: 1 } }, root: { lift: 99, z: 1 } },
    { t: 0, pose: { rightForeArm: { bend: -20 } } }, { t: 1, pose: { lArm: { twist: 5 } } },
  ] });
  assert.equal(def.id, 'thu-o-day'); assert.equal(def.dur, AK.MAX_DUR); assert.equal(def.keys.length, 2); assert.equal(def.keys[0].t, 0);
  assert.equal(def.keys[1].pose.lArm.elev, 180); assert.equal(def.keys[1].pose.lArm.twist, 5, 'key trùng giờ được gộp'); assert.equal(def.keys[1].pose.head.bend, 20);
  assert.equal(def.keys[0].pose.rFore.bend, 0); assert.equal(def.keys[1].root.lift, 5);
  assert.ok(warnings.some(w => /kẹp/.test(w)) && warnings.some(w => /xương lạ/.test(w)) && warnings.some(w => /tham số lạ/.test(w)));
  assert.throws(() => AK.sanitizeAction({ name: 'rỗng', keys: [] }), /không có "keys"/);
}

// 5) buildClip: đúng định dạng, quaternion chuẩn, vòng lặp khép, nằm thì hông thấp
{
  const { def } = AK.sanitizeAction({ id: 'vay', name: 'Vẫy tay', dur: 2, loop: true, keys: [
    { t: 0, pose: {} }, { t: .5, pose: { rArm: { elev: 150, az: 100 }, rFore: { bend: 70 } } }, { t: 1, pose: { rArm: { elev: 150, az: 100 }, rFore: { bend: 70, twist: 30 } } }, { t: 1.5, pose: { rArm: { elev: 150, az: 100 }, rFore: { bend: 70, twist: -30 } } } ] });
  const c = AK.buildClip(def);
  assert.equal(c.tracks.length, 21); assert.equal(c.duration, 2); assert.ok(c.tracks[0].name.startsWith('mixamorigHips') && c.tracks[20].name === 'mixamorigHips.position');
  const T = c.tracks[0].times.length; assert.equal(T, 61);
  for (const tr of c.tracks.slice(0, 20)) {
    assert.equal(tr.values.length, T * 4, tr.name);
    for (let i = 0; i < T; i++) near(Math.hypot(...tr.values.slice(i * 4, i * 4 + 4)), 1, .001, tr.name + ' chưa chuẩn');
    for (let j = 0; j < 4; j++) near(tr.values[j], tr.values[(T - 1) * 4 + j], .02, tr.name + ' vòng lặp không khép');
  }
  assert.equal(c.tracks[20].values.length, T * 3); near(c.tracks[20].values[1], 104.27, .1, 'đứng: hông 104.27 cm');
  const lie = AK.buildClip(AK.sanitizeAction({ name: 'Nằm', dur: 1, keys: [{ t: 0, pose: {} }, { t: 1, pose: { hips: { bend: -90 } } }] }).def);
  assert.ok(lie.tracks[20].values[lie.tracks[20].values.length - 2] < 25, 'nằm ngửa: hông sát sàn (cm)');
  const jump = AK.buildClip(AK.sanitizeAction({ name: 'Nhảy', dur: 1, keys: [{ t: 0, pose: {} }, { t: .5, root: { lift: .5 }, pose: {} }, { t: 1, pose: {} }] }).def);
  assert.ok(Math.max(...jump.tracks[20].values.filter((_, i) => i % 3 === 1)) > 150, 'lift nhấc hông lên');
  // nội suy mượt không vọt: giá trị luôn nằm trong khoảng các key
  const g = AK.sanitizeAction({ name: 'g', dur: 2, keys: [{ t: 0, pose: { head: { bend: 0 } } }, { t: 1, pose: { head: { bend: 30 } } }, { t: 2, pose: { head: { bend: 30 } } }] }).def;
  for (let t = 0; t <= 2; t += .05) { const b = AK.sampleAt(g, t).pose.head.bend; assert.ok(b >= -1e-9 && b <= 30 + 1e-9, 'vọt ở t=' + t); }
}

// 6) Nối vào kịch bản: prompt theo chế độ + normalize đăng ký hành động tự tạo
const cat = SKIT.buildCatalog({ characters: { 'Hero.glb': {} }, animations: [{ id: 'walk', name: 'Đi bộ', duration: 2.5, loop: true }, { id: 'gen:cu', name: '✨ Cười cũ', duration: 3, loop: false, gen: true }] });
const ctx = { uid: (n => () => 'u' + (++n))(0), CAMD: { target: '', shot: 'close', mv: 'none', fxk: 'none' }, fxDefaults: id => ({ fx: id }), fxDur: () => 3, estDur: t => Math.max(1, t.length * .08), lang: 'vi' };
{
  const off = SKIT.buildPrompt('Hero đi', cat, {}), auto = SKIT.buildPrompt('Hero đi', cat, { creative: 'auto' }), full = SKIT.buildPrompt('Hero đi', cat, { creative: 'full' });
  assert.ok(!off.includes('customActions'), 'tắt → prompt giữ nguyên như cũ');
  assert.ok(auto.includes('customActions') && auto.includes('walk | Đi bộ | 2.5') && /KHÔNG sáng tạo lại/.test(auto));
  assert.ok(full.includes('customActions') && !full.includes('walk | Đi bộ') && full.includes('gen:cu | ✨ Cười cũ | 3'), 'tự sáng tạo toàn bộ: chỉ liệt kê clip tự tạo cũ');
  assert.ok(SKIT.buildPrompt('x', cat, { creative: 'auto', mode: 'film', scenes: 6 }).includes('MỘT BỘ PHIM HOÀN CHỈNH'));
}
{
  const raw = { title: 'T', customActions: [
    { id: 'ngoi_xo', name: 'Ngồi xổm', dur: 2, keys: [{ t: 0, pose: {} }, { t: 1, pose: { lUp: { elev: 115 }, rUp: { elev: 115 }, lLeg: { bend: 130 }, rLeg: { bend: 130 } } }] },
    { id: 'walk', name: 'Đi bộ riêng', dur: 1, loop: true, keys: [{ t: 0, pose: { lUp: { elev: 20 } } }, { t: .5, pose: { lUp: { elev: -20 } } }] },
    { name: 'hỏng', keys: [] }] ,
  scenes: [{ name: 'C1', chars: [{ ref: 'A', character: 'Hero' }], actions: [
    { who: 'A', clip: 'ngoi_xo', start: 0 }, { who: 'A', clip: 'walk', start: 2, dur: 3 }, { who: 'A', clip: 'Đi bộ', start: 5 },
    { who: 'A', clip: 'cuoi', start: 6, custom: { dur: 1.5, keys: [{ t: 0.7, pose: { head: { bend: 20 } } }] } }, { who: 'A', clip: 'gen:cu', start: 8 }, { who: 'A', clip: 'không có', start: 9 }] }] };
  const r = SKIT.normalize(raw, cat, { ...ctx, genExisting: {} }), c = r.scenes[0].chars[0].clips;
  assert.equal(r.genClips.length, 3, 'ngồi xổm + walk riêng + cười inline (mục hỏng bị bỏ)');
  const ids = r.genClips.map(d => d.id); assert.deepEqual(ids, ['gen:ngoi-xo', 'gen:walk-2', 'gen:cuoi'].map(x => x === 'gen:walk-2' ? 'gen:walk' : x), 'id gen: không đụng clip thư viện');
  assert.equal(c[0].clip, 'gen:ngoi-xo'); assert.equal(c[0].dur, 2, 'thời lượng lấy từ hành động tự tạo');
  assert.equal(c[1].clip, 'gen:walk', 'tham chiếu id AI tự đặt → hành động tự tạo, không phải clip thư viện cùng tên'); assert.equal(c[1].dur, 3);
  assert.equal(c[2].clip, 'walk', 'tên khớp clip thư viện → dùng clip thư viện'); assert.equal(c[3].clip, 'gen:cuoi');
  assert.equal(c[4].clip, 'gen:cu', 'dùng lại hành động đã tạo từ trước (có trong danh mục)');
  assert.equal(c.length, 5); assert.ok(r.warnings.some(w => /không tìm thấy clip “không có”/.test(w)) && r.warnings.some(w => /hỏng/.test(w)));
  assert.ok(r.scenes[0].duration >= 9.2 - 1e-9 || r.scenes[0].duration >= 8);
  // nhập lại cùng kịch bản vào dự án đã có hành động → dùng lại id, đổi nội dung → id mới
  const ex = Object.fromEntries(r.genClips.map(d => [d.id, d]));
  assert.deepEqual(SKIT.normalize(raw, cat, { ...ctx, genExisting: ex }).genClips.map(d => d.id), ids);
  const raw2 = JSON.parse(JSON.stringify(raw)); raw2.customActions[0].keys[1].pose.lUp.elev = 100;
  assert.equal(SKIT.normalize(raw2, cat, { ...ctx, genExisting: ex }).genClips[0].id, 'gen:ngoi-xo-2');
  // def lưu được và dựng lại đúng
  assert.equal(AK.buildClip(JSON.parse(JSON.stringify(r.genClips[0]))).tracks.length, 21);
}
console.log('action-kit: OK');
