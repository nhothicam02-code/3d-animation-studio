// Khối "NGUYÊN TẮC DIỄN XUẤT" trong actionGuide: mẫu JSON hợp lệ + công thức thật sự đúng trên khung xương.
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
const sub = (a, b) => a.map((x, i) => x - b[i]), len = v => Math.hypot(...v);
const palm = (pose, S) => { const { pos } = AK.skeleton(pose); const f = sub(pos[S + 'Hand'], pos[S + 'Fore']), l = len(f); return pos[S + 'Hand'].map((x, i) => x + .07 * f[i] / l); };

// 1) prompt có đủ các nguyên tắc chính
const g = AK.actionGuide('full');
for (const w of ['NGUYÊN TẮC DIỄN XUẤT', 'CHUẨN BỊ', 'CHỒNG CHÉO', 'DƯ CHẤN', 'HƠI THỞ', 'BẤT ĐỐI XỨNG', 'Ngượng ngùng chắp tay', 'Cúi người / cúi chào', 'xoa má']) assert.ok(g.includes(w), 'thiếu: ' + w);
assert.ok(AK.actionGuide('auto').includes('NGUYÊN TẮC DIỄN XUẤT'));

// 2) mẫu JSON trong prompt chạy được, không cảnh báo, dựng clip được
const sample = JSON.parse('{' + AK.ACTION_SCHEMA + '}').customActions[0];
const { def, warnings } = AK.sanitizeAction(sample);
assert.deepEqual(warnings, [], 'mẫu không được bị kẹp / bỏ tham số');
assert.ok(def.keys.length <= 12, 'mẫu 3–12 key');
assert.ok(AK.buildClip(def).tracks.length > 0);

// 3) mẫu thể hiện đúng kỹ thuật: chuẩn bị ngược chiều → tới đích lệch nhau → dư chấn → thở
const at = (bone, param) => def.keys.filter(k => k.pose[bone] && k.pose[bone][param] !== undefined).map(k => [k.t, k.pose[bone][param], k.ease]);
const sp1 = at('spine1', 'bend'), head = at('head', 'bend'), neck = at('neck', 'bend');
assert.ok(sp1[0][1] < 0 && sp1[1][1] > 0, 'chuẩn bị: spine1 ngẩng (−) trước khi cúi (+)');
const first = (arr, f) => arr.find(([, v]) => f(v))[0];
assert.ok(first(head, v => v >= 4) > first(sp1, v => v >= 5), 'đầu tới đích trễ hơn lưng');
assert.ok(first(at('lArm', 'elev'), v => v > 5) > first(head, v => v >= 4), 'tay tới trễ hơn đầu');
assert.ok(head.some(([, , e]) => e === 'back'), 'có key dư chấn ease back');
assert.ok(at('spine2', 'bend').filter(([t]) => t > 1.8 && t < 3.2).length >= 2, 'giữ dáng có thở');
const bendSum = ['hips', 'spine', 'spine1', 'spine2', 'neck', 'head'].reduce((a, b) => { const v = at(b, 'bend').filter(([t]) => t <= 1.8).pop(); return a + (v ? v[1] : 0); }, 0);
assert.ok(bendSum >= 25 && bendSum <= 36, 'cúi lịch sự ~30° (đang ' + bendSum + ')');

// 4) công thức chắp tay trước bụng: hai bàn tay gặp nhau giữa người, ngang bụng
const clasp = { lArm: { elev: 10, az: 45 }, rArm: { elev: 10, az: 45 }, lFore: { bend: 70 }, rFore: { bend: 70 } };
const L = palm(clasp, 'l'), R = palm(clasp, 'r');
assert.ok(len(sub(L, R)) < .03, 'hai bàn tay chạm nhau');
assert.ok(Math.abs(L[0]) < .03 && L[1] > .95 && L[1] < 1.2 && L[2] > .1 && L[2] < .35, 'ngang bụng, trước người');
assert.ok(g.includes('lArm / rArm { elev 10, az 45 }') && g.includes('bend 70'));

// 5) công thức ngượng chắp tay nằm trong giới hạn khớp (không bị kẹp)
const shy = { head: { bend: 14, side: 7, twist: 6 }, neck: { bend: 6 }, lSho: { up: 5, fwd: 8 }, rSho: { up: 5, fwd: 8 }, spine1: { bend: 6 }, spine2: { bend: 4 }, lUp: { az: -2, twist: -5 }, rUp: { az: -2, twist: -5 }, hips: { side: 2 }, ...clasp };
const r = AK.sanitizeAction({ id: 'ngung', dur: 3, keys: [{ t: 1, pose: shy }] });
assert.deepEqual(r.warnings, []);
console.log('acting-guide: OK');

// ---- Cảm xúc giận: bước 0 + công thức chống nạnh / dậm chân / giận nén / giận bùng ----
for (const w of ['BƯỚC 0', 'Gợi ý hành vi theo cảm xúc', 'Chống nạnh', 'Dậm chân', 'Thở hắt ra', 'Giận nén', 'Giận bùng']) assert.ok(g.includes(w), 'thiếu: ' + w);
assert.ok(!g.includes('hai tay nắm chặt'), 'công thức giận cũ đã được thay');
// chống nạnh: cổ tay ngang eo, khuỷu dạng rộng, đối xứng hai bên
const hip = { lArm: { elev: 45, az: 90, twist: -60 }, rArm: { elev: 45, az: 90, twist: -60 }, lFore: { bend: 90 }, rFore: { bend: 90 } };
const hs = AK.skeleton(hip).pos;
for (const [S, sx] of [['l', 1], ['r', -1]]) {
  const w = hs[S + 'Hand'], e = hs[S + 'Fore'];
  assert.ok(sx * w[0] > .17 && sx * w[0] < .27 && w[1] > 1.03 && w[1] < 1.17 && w[2] < .2, S + ' cổ tay ngang eo');
  assert.ok(sx * e[0] > .33 && e[2] < .05, S + ' khuỷu dạng ra hai bên');
}
// dậm chân: nhấc cao 0.1–0.3 m, không kéo thân lên / lún
const up = { lUp: { elev: 30 }, lLeg: { bend: 35 }, rLeg: { bend: 6 } };
const fy = AK.skeleton(up).pos.lFoot[1];
assert.ok(fy > .1 && fy < .3 && Math.abs(AK.groundShift(up)) < .02, 'dậm chân: chân nhấc ' + fy.toFixed(2));
// mọi số trong công thức giận nằm trong giới hạn khớp (không bị kẹp) — giận bùng dựng thành hành động
const bung = {
  id: 'gian-bung', name: 'Giận bùng', dur: 4.2, lockLegs: true, keys: [
    { t: 0, pose: {} },
    { t: .5, ease: 'smooth', pose: { spine2: { bend: -4 }, lSho: { up: 6 }, rSho: { up: 6 }, head: { bend: -3 } } },
    { t: .8, ease: 'out', pose: { hips: { bend: 10 }, spine: { bend: 10 }, spine1: { bend: 10 }, head: { bend: 8 }, spine2: { bend: 4 }, lSho: { up: 8, fwd: 6 }, rSho: { up: 8, fwd: 6 }, rArm: { elev: 90, az: 0 }, rFore: { bend: 5 }, lArm: { elev: 45, az: 90, twist: -60 }, lFore: { bend: 90 } } },
    { t: 1.0, ease: 'out', pose: { lUp: { elev: 30 }, lLeg: { bend: 35 }, rLeg: { bend: 6 } } },
    { t: 1.1, ease: 'in', pose: { lUp: { elev: 3 }, lLeg: { bend: 3 }, rLeg: { bend: 0 } } },
    { t: 1.25, ease: 'back', pose: { spine2: { bend: 7 }, head: { bend: 12 }, lSho: { up: -3 }, rSho: { up: -3 } } },
    { t: 1.7, ease: 'linear', pose: { lFore: { bend: 93 }, head: { side: 1.5 } } },
    { t: 1.85, ease: 'linear', pose: { lFore: { bend: 87 }, head: { side: -1.5 } } },
    { t: 2.4, ease: 'out', pose: { lSho: { up: -3 }, rSho: { up: -3 }, spine2: { bend: -3 }, head: { bend: 6 } } },
    { t: 3.6, ease: 'smooth', pose: {} },
  ],
};
const br = AK.sanitizeAction(bung);
assert.deepEqual(br.warnings, [], 'giận bùng không bị kẹp / bỏ tham số');
assert.ok(AK.buildClip(br.def).tracks.length > 0);
const calm = { lArm: { elev: 10, az: 70 }, rArm: { elev: 10, az: 70 }, lFore: { bend: 30 }, rFore: { bend: 30 }, lHand: { bend: 15 }, rHand: { bend: 15 }, lSho: { up: 8, fwd: 6 }, rSho: { up: 8, fwd: 6 }, spine: { bend: 4 }, spine1: { bend: 8 }, neck: { bend: 4 }, head: { bend: 10 } };
assert.deepEqual(AK.sanitizeAction({ id: 'nen', dur: 3, keys: [{ t: 1, pose: calm }] }).warnings, []);
console.log('acting-guide (giận): OK');

// ---- Xoay một vòng vui vẻ + đi xoay vòng tròn ----
for (const w of ['Xoay một vòng vui vẻ', 'Đi / chạy xoay vòng tròn', 'hips.twist', '12–24 key']) assert.ok(AK.actionGuide('full').includes(w), 'thiếu: ' + w);
// hướng thân (yaw) lấy từ đường nối hai khớp háng: twist dương = quay trái
const yaw = pose => { const { pos } = AK.skeleton(pose, { lockLegs: false }); const v = sub(pos.lUp, pos.rUp); return Math.atan2(-v[2], v[0]) * 180 / Math.PI; };
assert.ok(Math.abs(yaw({ hips: { twist: 90 } }) - 90) < 1 && Math.abs(yaw({ hips: { twist: -60 } }) + 60) < 1);
const nap = a => a.map(([t, pose, ease]) => ({ t, ...(ease ? { ease } : {}), pose }));
const LF = { lUp: { elev: 22 }, lLeg: { bend: 40 } }, RF = { rUp: { elev: 22 }, rLeg: { bend: 40 } }, D = s => ({ [s + 'Up']: { elev: 3 }, [s + 'Leg']: { bend: 3 } });
const twirl = {
  id: 'xoay-vui-ve', name: 'Xoay vui vẻ', dur: 4, lockLegs: false, keys: nap([
    [0, {}],
    [.4, { lUp: { elev: 12 }, rUp: { elev: 12 }, lLeg: { bend: 25 }, rLeg: { bend: 25 }, lArm: { elev: 20, az: 110 }, rArm: { elev: 20, az: 110 }, head: { bend: -3 } }, 'smooth'],
    [.75, { ...D('l'), ...D('r'), lFoot: { point: 25 }, rFoot: { point: 25 }, lArm: { elev: 95, az: 90 }, rArm: { elev: 105, az: 92 }, spine2: { bend: -4 }, head: { bend: -4, side: 6 }, hips: { twist: 0 } }, 'out'],
    [1.1, { ...RF }, 'out'], [1.5, { ...D('r'), ...LF }, 'out'], [1.9, { ...D('l'), ...RF, hips: { twist: 180 } }, 'in'], [1.93, { hips: { twist: -180 } }, 'hold'],
    [2.3, { ...D('r'), ...LF }, 'out'], [2.7, { ...D('l'), ...RF }, 'out'], [3.1, { ...D('r'), hips: { twist: 0 }, lUp: { elev: 12 }, rUp: { elev: 12 }, lLeg: { bend: 25 }, rLeg: { bend: 25 }, lFoot: { point: 0 }, rFoot: { point: 0 } }, 'out'],
    [3.4, { lArm: { elev: 8, az: 90 }, rArm: { elev: 8, az: 90 }, spine2: { bend: 0 }, head: { bend: 0, side: 0 }, lUp: { elev: 3 }, rUp: { elev: 3 }, lLeg: { bend: 3 }, rLeg: { bend: 3 } }, 'back'],
  ]),
};
const tw = AK.sanitizeAction(twirl);
assert.deepEqual(tw.warnings, []);
const spin = (def, n = 120) => {   // dựng lại hướng thân từng khung, gỡ vòng ±180
  const out = []; let prev = null, acc = 0;
  for (let i = 0; i <= n; i++) {
    const t = def.dur * i / n, { pose, root } = AK.sampleAt(def, t), y = yaw(pose);
    if (prev !== null) { let d = y - prev; while (d > 180) d -= 360; while (d < -180) d += 360; acc += d; }
    prev = y; out.push({ t, acc, root, pose });
  }
  return out;
};
const sp = spin(tw.def);
const steps = sp.slice(1).map((s, i) => Math.abs(s.acc - sp[i].acc));
assert.ok(Math.abs(sp[sp.length - 1].acc - 360) < 6, 'xoay đủ 360° (đang ' + sp[sp.length - 1].acc.toFixed(1) + ')');
assert.ok(Math.max(...steps) < 14, 'không giật hướng giữa hai khung (max ' + Math.max(...steps).toFixed(1) + '°)');
const liftMax = Math.max(...sp.map(s => AK.skeleton(s.pose, { lockLegs: false }).pos).map(p => Math.max(p.lFoot[1], p.rFoot[1])));
assert.ok(liftMax > .15, 'có nhấc chân bước (cao nhất ' + liftMax.toFixed(2) + ')');
assert.ok(AK.buildClip(tw.def).tracks.length > 0);
// đi xoay vòng tròn: về đúng chỗ xuất phát, hướng quay đủ 360°
const RAD = .45, th = [0, 90, 180, 270, 360], tt = [0, 1, 2, 3, 4];
const circ = { id: 'xoay-vong', name: 'Đi vòng', dur: 4, lockLegs: false, keys: th.map((a, i) => ({ t: tt[i] === 2 ? 2 : tt[i], ease: 'linear', root: { x: RAD * (1 - Math.cos(a * Math.PI / 180)), z: RAD * Math.sin(a * Math.PI / 180) }, pose: { hips: { twist: a > 180 ? a - 360 : a } } })) };
circ.keys.splice(3, 0, { t: 2.02, ease: 'hold', pose: { hips: { twist: -180 } }, root: { x: 2 * RAD, z: 0 } });
circ.keys[2].pose.hips.twist = 180;
const cr = AK.sanitizeAction(circ); assert.deepEqual(cr.warnings, []);
const cp = spin(cr.def, 200);
assert.ok(Math.abs(cp[cp.length - 1].acc - 360) < 8, 'đi vòng quay đủ 360° (đang ' + cp[cp.length - 1].acc.toFixed(1) + ')');
const last = cp[cp.length - 1].root; assert.ok(Math.hypot(last.x, last.z) < .02, 'về đúng chỗ xuất phát');
console.log('acting-guide (xoay): OK');

// ---- Cảnh báo tự động sau khi AI sinh clip (lintAction + aiNotes) ----
import { aiNotes } from '../js/clip-maker.js';
const SZ = o => AK.sanitizeAction(o).def;
const has = (arr, w) => arr.some(x => x.includes(w));
// clip tốt không bị cảnh báo
assert.deepEqual(AK.lintAction(def, 'cúi chào lịch sự'), [], 'mẫu cúi chào sạch');
assert.deepEqual(AK.lintAction(tw.def, 'Nhân vật vui vẻ xoay một vòng'), [], 'xoay vui vẻ (đúng công thức) sạch');
// xoay kém: khóa chân + chân đứng yên + chưa đủ 360°
const badSpin = SZ({ id: 'bad', dur: 4, lockLegs: true, keys: [{ t: 0, pose: {} }, { t: 1, ease: 'smooth', pose: { hips: { twist: 170 }, lArm: { elev: 95, az: 90 }, rArm: { elev: 95, az: 90 } } }, { t: 3, pose: { hips: { twist: 170 } } }] });
const h1 = AK.lintAction(badSpin, 'Nhân vật vui vẻ xoay một vòng');
assert.ok(has(h1, 'Khóa chân') && has(h1, 'xoay tối đa') && has(h1, 'chân gần như đứng yên') && has(h1, 'đứng yên hoàn toàn'));
// ngã quá nhanh + còn khóa chân
const fastFall = SZ({ id: 'f', dur: 3, lockLegs: true, keys: [{ t: 0, pose: { hips: { bend: 0 } } }, { t: 1, pose: { hips: { bend: 0 } } }, { t: 1.3, ease: 'smooth', pose: { hips: { bend: -90 } } }, { t: 2.9, pose: { hips: { bend: -90 } } }] });
const h2 = AK.lintAction(fastFall, 'trượt ngã');
assert.ok(has(h2, 'chỉ trong 0.4 s') && has(h2, 'chỉ thân trên nằm xuống'));
// ngã chậm, đủ key trung gian, bỏ khóa chân: không còn cảnh báo chuyển pha / khóa chân
const okFall = SZ({ id: 'f2', dur: 3, lockLegs: false, keys: [{ t: 0, pose: { hips: { bend: 0 } } }, { t: .8, pose: { hips: { bend: -35 } } }, { t: 1.4, pose: { hips: { bend: -90 } } }, { t: 2.9, pose: { hips: { bend: -90 }, spine2: { bend: 3 } } }] });
const h3 = AK.lintAction(okFall, 'ngã'); assert.ok(!has(h3, 'chuyển pha') && !has(h3, 'Khóa chân'));
// twist nhảy 180 → −170 không hold: thân quay ngược
const wrongWrap = SZ({ id: 'w', dur: 4, lockLegs: false, keys: [{ t: 0, pose: { hips: { twist: 0 } } }, { t: 1.5, pose: { hips: { twist: 180 } } }, { t: 3, pose: { hips: { twist: -170 } } }, { t: 4, pose: { hips: { twist: 0 } } }] });
assert.ok(has(AK.lintAction(wrongWrap, 'xoay một vòng'), 'NGƯỢC'));
// đi / chạy mà không dịch chuyển
const walkStill = SZ({ id: 'walk', dur: 3, lockLegs: false, keys: [{ t: 0, pose: { lUp: { elev: 22 }, rUp: { elev: -18 } } }, { t: 1, pose: { lUp: { elev: -18 }, rUp: { elev: 22 } } }, { t: 2, pose: { lUp: { elev: 22 }, rUp: { elev: -18 } } }, { t: 3, pose: { lUp: { elev: -18 }, rUp: { elev: 22 } } }] });
assert.ok(has(AK.lintAction(walkStill, 'nhân vật đi bộ'), 'không dịch chuyển'));
// aiNotes: gộp cảnh báo dựng + gợi ý, không ném lỗi khi dữ liệu xấu
const notes = aiNotes(badSpin, ['1 góc vượt giới hạn'], 'xoay một vòng');
assert.equal(notes[0], '1 góc vượt giới hạn'); assert.ok(notes.length > h1.length);
assert.deepEqual(aiNotes(null, [], ''), []);
console.log('acting-guide (cảnh báo): OK');
