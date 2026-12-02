// Chạy: node tests/pose-gen.test.mjs — kiểm tra js/pose-gen.js (tự sáng tạo hành động từ JSON).
import assert from 'node:assert/strict';
import * as PG from '../js/pose-gen.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, (m || '') + ` ${a} ≉ ${b}`);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180 / Math.PI;
const state = o => { const s = PG.PRESETS.idle(); for (const [k, v] of Object.entries(o)) { if (PG.ANGLE_GROUPS[k]) Object.assign(s[k], v); else s[k] = Array.isArray(v) ? v : PG.parseDir(v, k[0] === 'l' ? 1 : -1); } return s; };

// 1) parseDir: từ khóa, trọng số, out/in đảo theo bên, mảng, lỗi
assert.deepEqual(PG.parseDir('up', 1), [0, 1, 0]);
near(PG.parseDir('out', 1)[0], 1, 1e-9); near(PG.parseDir('out', -1)[0], -1, 1e-9); near(PG.parseDir('in', -1)[0], 1, 1e-9);
{ const d = PG.parseDir('up fwd:0.5', 1); near(d[1], 1 / Math.hypot(1, .5), 1e-9); near(d[2], .5 / Math.hypot(1, .5), 1e-9); }
{ const d = PG.parseDir([0, 3, 4], 1); near(d[1], .6, 1e-9); near(d[2], .8, 1e-9); }
assert.equal(PG.parseDir('sideways', 1), null); assert.equal(PG.parseDir('', 1), null);

// 2) T-pose → quaternion cục bộ đúng bằng tư thế nghỉ của Mixamo (arm dọc ±X, chân thẳng xuống)
{
  const sol = PG.solve(PG.PRESETS.tpose());
  assert.ok(Math.abs(sol.world.hips[3]) > .99);
  near(PG.boneDir(sol, 'lArm')[0], 1, 1e-6); near(PG.boneDir(sol, 'rArm')[0], -1, 1e-6);
  near(PG.boneDir(sol, 'lUp')[1], -1, 1e-6);
  near(sol.hips[1], PG.HIPS_H, 1e-6, 'T-pose đứng thẳng: hông ở độ cao gốc');
}

// 3) Hướng yêu cầu = hướng đạt được (cánh tay và cẳng tay), cả hai bên
for (const [dArm, dFore] of [['up', 'up'], ['fwd', 'fwd'], ['down fwd:0.3', 'up fwd:0.5'], ['out up:0.7', 'up in:0.4'], ['out', 'fwd'], ['back', 'down'], ['up in:0.5', 'down fwd:1']]) {
  const sol = PG.solve(state({ lArm: dArm, lFore: dFore, rArm: dArm, rFore: dFore }));
  for (const [a, f, side] of [['lArm', 'lFore', 1], ['rArm', 'rFore', -1]]) {
    const wa = PG.parseDir(dArm, side), wf = PG.parseDir(dFore, side);
    assert.ok(ang(PG.boneDir(sol, a), wa) < .5, `${a} "${dArm}" lệch ${ang(PG.boneDir(sol, a), wa)}°`);
    assert.ok(ang(PG.boneDir(sol, f), wf) < .5, `${f} "${dFore}" lệch ${ang(PG.boneDir(sol, f), wf)}°`);
  }
}

// 4) Khuỷu / gối luôn gập ĐÚNG chiều giải phẫu với hướng ngẫu nhiên (400 mẫu mỗi loại)
{
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const rv = () => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]), mir = v => [-v[0], v[1], v[2]];
  let overArm = 0, reachedArm = 0, nArm = 0, reachedLeg = 0, nLeg = 0;
  for (let i = 0; i < 400; i++) {
    const a = rv(), f = rv(), l = unit([rnd() - .5, -.4 - rnd(), rnd() * 1.4 - .4]), sh = rv();
    const sol = PG.solve({ ...PG.PRESETS.idle(), lArm: a, lFore: f, rArm: mir(a), rFore: mir(f), lUp: l, lLeg: sh, rUp: mir(l), rLeg: mir(sh), ground: 0 });
    for (const [A, F, side] of [['lArm', 'lFore', 1], ['rArm', 'rFore', -1]]) {
      const d1 = PG.boneDir(sol, A), d2 = PG.boneDir(sol, F), want = Math.min(150, ang(side === 1 ? a : mir(a), side === 1 ? f : mir(f)));
      overArm = Math.max(overArm, ang(d1, d2) - want); nArm++; if (Math.abs(want - ang(d1, d2)) < .6) reachedArm++;
      if (ang(d1, d2) > 2) assert.ok(dot(unit(cross(d1, d2)), PG.hingeAxis(sol, A)) > .999, `${F} gập ngược mặt phẳng bản lề`);
    }
    for (const [U, Lg] of [['lUp', 'lLeg'], ['rUp', 'rLeg']]) {
      const d1 = PG.boneDir(sol, U), d2 = PG.boneDir(sol, Lg);
      if (ang(d1, d2) > 2) assert.ok(dot(unit(cross(d1, d2)), PG.hingeAxis(sol, U)) > .999, `${Lg} gập ngược mặt phẳng bản lề`);
      const want = ang(U === 'lUp' ? l : mir(l), U === 'lUp' ? sh : mir(sh)); nLeg++; if (Math.abs(Math.min(150, want) - ang(d1, d2)) < 1) reachedLeg++;
    }
  }
  assert.ok(overArm < .6, 'góc gập khuỷu vượt yêu cầu ' + overArm + '°');
  assert.ok(reachedArm / nArm > .5, 'quá ít yêu cầu khuỷu khả thi được đáp ứng: ' + reachedArm + '/' + nArm);
  assert.ok(reachedLeg / nLeg > .2, 'quá ít yêu cầu chân đạt được: ' + reachedLeg + '/' + nLeg);
}

// 5) Gối chỉ gập về SAU: đùi thẳng xuống + cẳng yêu cầu lệch ra sau → đạt; yêu cầu lệch ra TRƯỚC (gập ngược) → duỗi thẳng, không gập sai
{
  const back = PG.solve(state({ lUp: 'down', lLeg: 'down back:1', ground: 0 })), bd = PG.boneDir(back, 'lLeg');
  assert.ok(ang(bd, PG.parseDir('down back:1', 1)) < .5 && bd[2] < -.6, 'gối gập ra sau: ' + bd.map(x => x.toFixed(2)));
  const fwd = PG.solve(state({ lUp: 'down', lLeg: 'down fwd:1' })), fd = PG.boneDir(fwd, 'lLeg');
  assert.ok(fd[2] <= .05, 'yêu cầu gập ngược phải bị chặn, nhưng cẳng chân lệch ra trước z=' + fd[2].toFixed(3));
  // Tay buông xuống + cẳng tay "ra sau" cần xoay cả cánh tay > giới hạn vai → không đạt đủ, nhưng tuyệt đối không gập ngược khuỷu
  const bad = PG.solve(state({ lArm: 'down', lFore: 'back' })), d1 = PG.boneDir(bad, 'lArm'), d2 = PG.boneDir(bad, 'lFore');
  assert.ok(dot(unit(cross(d1, d2)), PG.hingeAxis(bad, 'lArm')) > .999, 'khuỷu gập ngược mặt phẳng');
  assert.ok(ang(d2, PG.parseDir('back', 1)) < 80, 'khuỷu vẫn phải tiến gần hướng yêu cầu');
  // Gập chồng 180° (cẳng tay chạm cánh tay): vẫn gập (kẹp 150°) chứ không duỗi thẳng
  const fold = PG.solve(state({ lArm: 'down', lFore: 'up' }));
  near(ang(PG.boneDir(fold, 'lArm'), PG.boneDir(fold, 'lFore')), 150, 1, 'gập chồng bị kẹp 150°');
}

// 6) Giữ chân chạm sàn: đứng → hông cao gốc; ngồi → hông tự hạ ~58 cm; ground:false → không tự hạ
{
  near(PG.solve(PG.PRESETS.idle()).hips[1], PG.HIPS_H, 1.2, 'đứng');
  const sit = PG.solve(state({ lUp: 'fwd down:0.1', rUp: 'fwd down:0.1', lLeg: 'down', rLeg: 'down' })).hips[1];
  assert.ok(sit > 52 && sit < 66, 'hông khi ngồi ' + sit);
  const air = PG.solve({ ...state({ lUp: 'fwd', rUp: 'fwd' }), ground: 0 }).hips[1];
  near(air, PG.HIPS_H, 1e-6, 'ground:false');
  near(PG.solve({ ...PG.PRESETS.idle(), hips: { ...PG.PRESETS.idle().hips, y: .1 } }).hips[1], PG.solve(PG.PRESETS.idle()).hips[1] + 10, 1e-6, 'hips.y cộng thêm (m → cm)');
}

// 7) Đối xứng trái/phải ở tư thế mặc định
{
  const sol = PG.solve(PG.PRESETS.idle());
  for (const [l, r] of [['lArm', 'rArm'], ['lFore', 'rFore'], ['lUp', 'rUp'], ['lLeg', 'rLeg']]) {
    const a = PG.boneDir(sol, l), b = PG.boneDir(sol, r);
    near(a[0], -b[0], 2e-3, l); near(a[1], b[1], 2e-3, l); near(a[2], b[2], 2e-3, l);
  }
}

// 8) Góc thân / đầu: cúi = đẩy phần trên ra trước; xoay +turn = quay sang trái nhân vật
{
  const rest = PG.solve(PG.PRESETS.idle()), bent = PG.solve(state({ torso: { bend: 40 } }));
  // so sánh hướng xương cột sống (xương Spine2 thế giới) bằng chênh lệch quaternion: xoay quanh +X dương (cúi)
  const rel = (a, b) => { const qi = q => [-q[0], -q[1], -q[2], q[3]]; const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; return qm(a, qi(b)); };
  const d = rel(bent.world.head, rest.world.head), sgn = d[3] < 0 ? -1 : 1;
  near(2 * Math.asin(Math.abs(d[0])) * 180 / Math.PI, 40, 1, 'cúi 40° quanh +X'); assert.ok(sgn * d[0] > 0);
  const turned = PG.solve(state({ head: { turn: 30 } })), dt = rel(turned.world.head, rest.world.head);
  near(2 * Math.asin(Math.abs(dt[1])) * 180 / Math.PI, 30, 1, 'xoay đầu 30° quanh +Y'); assert.ok((dt[3] < 0 ? -1 : 1) * dt[1] > 0);
}

// 9) Chuẩn hóa: bí danh xương, kẹp giá trị, cảnh báo, id ổn định
{
  const W = [];
  const d = PG.normalizeDef({ name: 'Thử', dur: 2, keys: [{ t: 0, pose: { rightArm: 'up', LeftForeArm: [0, 1, 0], torso: { bend: 999, yaw: 20 }, head: { nod: 10, yaw: 20 }, bogus: 1, rArm: 'xyz' } }] }, W);
  assert.ok(d); assert.deepEqual(d.keys[0].pose.rArm, [0, 1, 0]); assert.deepEqual(d.keys[0].pose.lFore, [0, 1, 0]);
  assert.equal(d.keys[0].pose.torso.bend, 100, 'kẹp góc'); assert.equal(d.keys[0].pose.torso.turn, 20, 'bí danh yaw → turn'); assert.equal(d.keys[0].pose.head.nod, 10); assert.equal(d.keys[0].pose.head.turn, 20);
  assert.ok(W.some(x => x.includes('bogus')) && W.some(x => x.includes('xyz')), W.join('|'));
  assert.ok(/^ai-thu-[0-9a-z]{6}$/.test(d.id), d.id);
  assert.equal(PG.normalizeDef({ name: 'Thử', dur: 2, keys: JSON.parse(JSON.stringify([{ t: 0, pose: { rightArm: 'up', LeftForeArm: [0, 1, 0], torso: { bend: 999, yaw: 20 }, head: { nod: 10, yaw: 20 }, bogus: 1, rArm: 'xyz' } }])) }).id, d.id, 'id ổn định theo nội dung');
  assert.equal(PG.normalizeDef({ name: 'rỗng', keys: [] }, []), null);
  assert.equal(PG.normalizeDef({ name: 'x', dur: 99999, keys: [{ pose: {} }] }).dur, 30, 'kẹp thời lượng');
}

// 10) buildClip: đủ track, mốc thời gian tăng, quaternion đơn vị, giá trị hữu hạn
for (const ex of PG.EXAMPLES) {
  const W = [], def = PG.normalizeDef(ex, W);
  assert.ok(def, ex.name); assert.deepEqual(W, [], ex.name + ' cảnh báo: ' + W.join('|'));
  const { clip } = PG.buildClip(def);
  assert.equal(clip.tracks.length, 21, ex.name + ': đủ 21 track như clip thư viện (20 xương + hông)');
  const q = clip.tracks.filter(t => t.type === 'quaternion');
  for (const t of clip.tracks) {
    assert.ok(t.values.every(Number.isFinite), t.name);
    for (let i = 1; i < t.times.length; i++) assert.ok(t.times[i] > t.times[i - 1], t.name + ' thời gian không tăng');
    assert.equal(t.values.length, t.times.length * (t.type === 'quaternion' ? 4 : 3));
  }
  for (const t of q) for (let i = 0; i < t.times.length; i++) near(Math.hypot(...t.values.slice(i * 4, i * 4 + 4)), 1, 1e-3, t.name);
  near(clip.duration, def.dur, 1 / 30 + 1e-6, ex.name + ' thời lượng');
  // quaternion liên tục (không lật dấu giữa hai khung): tích vô hướng 4D > 0
  for (const t of q) for (let i = 1; i < t.times.length; i++) { let d = 0; for (let k = 0; k < 4; k++) d += t.values[i * 4 + k] * t.values[(i - 1) * 4 + k]; assert.ok(d > 0, t.name + ' lật bán cầu ở khung ' + i); }
  // hông ở chế độ "lớn" (đơn vị cm, y tuyệt đối ≥ 5) để retarget không coi là mét
  const hp = clip.tracks.find(t => t.name === 'mixamorigHips.position'); assert.ok(hp.values.filter((_, i) => i % 3 === 1).every(y => y > 20 && y < 140), ex.name + ' hông y');
}

// 11) Lặp (repeat) và loop: khung cuối ≈ khung đầu; chu kỳ lặp đúng chu kỳ
{
  const def = PG.normalizeDef(PG.EXAMPLES[0]), { clip } = PG.buildClip(def), t = clip.tracks.find(x => x.name === 'mixamorigRightForeArm.quaternion');
  const fr = i => t.values.slice(i * 4, i * 4 + 4), cyc = Math.round(def.dur / def.repeat * 30);
  for (let k = 0; k < 4; k++) { near(fr(0)[k], fr(cyc)[k], 2e-3, 'đầu chu kỳ 2 = khung 0'); near(fr(0)[k], fr(2 * cyc)[k], 2e-3); }
  assert.ok(fr(Math.round(cyc / 2)).some((v, k) => Math.abs(v - fr(0)[k]) > .02), 'giữa chu kỳ phải khác khung đầu (đang vẫy)');
  const loop = PG.normalizeDef({ name: 'L', dur: 2, loop: true, keys: [{ t: 0, pose: { rArm: 'up' } }, { t: 1, pose: { rArm: 'fwd' } }] }), lt = PG.buildClip(loop).clip.tracks.find(x => x.name === 'mixamorigRightArm.quaternion');
  for (let k = 0; k < 4; k++) near(lt.values[k], lt.values[lt.values.length - 4 + k], 1e-3, 'loop khép kín');
}

// 12) Ngữ nghĩa các ví dụ: vẫy tay → cẳng tay phải hướng lên; cúi chào → thân đổ ra trước; ngồi → hông hạ
{
  const d = PG.normalizeDef(PG.EXAMPLES[0]); const s = PG.PRESETS.idle(); Object.assign(s, { rArm: d.keys[0].pose.rArm, rFore: d.keys[0].pose.rFore });
  const sol = PG.solve(s); assert.ok(PG.boneDir(sol, 'rFore')[1] > .85, 'vẫy: cẳng tay hướng lên'); assert.ok(PG.boneDir(sol, 'rArm')[0] < -.7 && PG.boneDir(sol, 'rArm')[1] > .4, 'vẫy: tay giơ ra bên phải');
}
{
  const { clip } = PG.buildClip(PG.normalizeDef(PG.EXAMPLES[2])), hp = clip.tracks.find(t => t.name === 'mixamorigHips.position').values;
  const y0 = hp[1], y1 = hp[hp.length - 2]; assert.ok(y0 > 100 && y1 < 70, `ngồi: hông ${y0} → ${y1}`);
}

console.log('pose-gen: OK');
