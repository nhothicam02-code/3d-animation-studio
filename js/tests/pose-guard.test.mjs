// Chạy: node tests/pose-guard.test.mjs   (toán three tối giản tự dựng; retarget.js chỉ cần keyOf nên dùng stub three)
import assert from 'node:assert/strict';
import {makeGuard} from '../js/pose-guard.js';

class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } applyMatrix4() { return this; } }
class Q {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  clone() { return new Q(this.x, this.y, this.z, this.w); }
  setFromAxisAngle(a, ang) { const s = Math.sin(ang / 2), l = Math.hypot(a.x, a.y, a.z) || 1; this.x = a.x / l * s; this.y = a.y / l * s; this.z = a.z / l * s; this.w = Math.cos(ang / 2); return this; }
  mul(a, b) { return [a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z]; }
  multiply(b) { [this.x, this.y, this.z, this.w] = this.mul(this, b); return this; }
  premultiply(a) { [this.x, this.y, this.z, this.w] = this.mul(a, this); return this; }
  invert() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
}
const rotv = (q, v) => { const p = new Q(v[0], v[1], v[2], 0), c = new Q(-q.x, -q.y, -q.z, q.w), r = p.clone().premultiply(q).multiply(c); return [r.x, r.y, r.z]; };
class Bone {
  constructor(name, pos) { this.name = name; this.isBone = true; this.pos = pos; this.quaternion = new Q(); this.parent = null; this.children = []; }
  add(c) { c.parent = this; this.children.push(c); return c; }
  wq() { const q = this.quaternion.clone(); return this.parent ? q.premultiply(this.parent.wq()) : q; }
  wp() { if (!this.parent) return [...this.pos]; const p = this.parent.wp(), o = rotv(this.parent.wq(), this.pos); return [p[0] + o[0], p[1] + o[1], p[2] + o[2]]; }
  getWorldPosition(v) { const p = this.wp(); v.set(...p); return v; }
  getWorldQuaternion(q) { return q.copy(this.wq()); }
  updateMatrixWorld() {}
  traverse(f) { f(this); this.children.forEach(c => c.traverse(f)); }
}
// khung xương kiểu Mixamo, T-pose, đơn vị mét (con = vị trí cục bộ so với cha)
function rig() {
  const hips = new Bone('mixamorig:Hips', [0, 1.04, 0]);
  const sp = hips.add(new Bone('mixamorig:Spine', [0, .06, 0])), sp1 = sp.add(new Bone('mixamorig:Spine1', [0, .08, 0])), sp2 = sp1.add(new Bone('mixamorig:Spine2', [0, .09, 0]));
  const neck = sp2.add(new Bone('mixamorig:Neck', [0, .18, 0]));
  const arm = (s, g) => { const sh = sp2.add(new Bone(`mixamorig:${s}Shoulder`, [g * .04, .17, 0])), a = sh.add(new Bone(`mixamorig:${s}Arm`, [g * .12, 0, 0])), f = a.add(new Bone(`mixamorig:${s}ForeArm`, [g * .27, 0, 0])), h = f.add(new Bone(`mixamorig:${s}Hand`, [g * .26, 0, 0])); h.add(new Bone(`mixamorig:${s}HandMiddle1`, [g * .1, 0, 0])); return {a, f, h}; };
  const leg = (s, g) => { const u = hips.add(new Bone(`mixamorig:${s}UpLeg`, [g * .09, -.05, 0])), l = u.add(new Bone(`mixamorig:${s}Leg`, [0, -.44, 0])), f = l.add(new Bone(`mixamorig:${s}Foot`, [0, -.45, 0])); return {u, l, f}; };
  const L = arm('Left', 1), R = arm('Right', -1), LL = leg('Left', 1), RL = leg('Right', -1);
  return {hips, L, R, LL, RL};
}
const rz = deg => new Q().setFromAxisAngle({x: 0, y: 0, z: 1}, deg * Math.PI / 180);
const ry = deg => new Q().setFromAxisAngle({x: 0, y: 1, z: 0}, deg * Math.PI / 180);
const rx = deg => new Q().setFromAxisAngle({x: 1, y: 0, z: 0}, deg * Math.PI / 180);
const G = makeGuard({Vector3: V3, Quaternion: Q});
const snap = r => [r.L.a, r.L.f, r.L.h, r.R.a, r.R.f, r.R.h, r.LL.u, r.RL.u].map(b => b.quaternion.clone());
const same = (a, b) => a.every((q, i) => Math.abs(q.x - b[i].x) + Math.abs(q.y - b[i].y) + Math.abs(q.z - b[i].z) + Math.abs(q.w - b[i].w) < 1e-9);
// khoảng cách theo phương ngang từ điểm tới trục thân (x,z) — chỉ để kiểm tra thô
const nearAxis = (b, rr) => { const p = b.wp(); return Math.hypot(p[0], p[2]); };

// 1) T-pose, tay buông thẳng 75° (tư thế bình thường): không bị đụng tới
{ const r = rig(); r.L.a.quaternion = rz(-75); r.R.a.quaternion = rz(75);
  const before = snap(r); const n = G.guard(r.hips); assert.equal(n, 0, 'tay buông tự nhiên không được chỉnh'); assert.ok(same(before, snap(r))); }
// 2) Cẳng tay chui vào bụng (khuỷu gập 120° vào trong, tay áp sát thân): phải được đẩy ra, và gọi lại không đổi nữa
{ const r = rig(); r.L.a.quaternion = rz(-85); r.R.a.quaternion = rz(85);
  r.L.f.quaternion = rz(-30); r.R.f.quaternion = rz(30);   // cẳng tay gập vào, bàn tay lún vào hông / bụng
  const d0 = nearAxis(r.L.h); if (process.env.DBG) console.log('before', [r.L.a, r.L.f, r.L.h].map(b => b.wp().map(v => v.toFixed(3)).join(',')));
  const n = G.guard(r.hips), d1 = nearAxis(r.L.h); if (process.env.DBG) console.log('after', n, [r.L.a, r.L.f, r.L.h].map(b => b.wp().map(v => v.toFixed(3)).join(',')));
  assert.ok(n > 0, 'phải có chỉnh'); assert.ok(d1 > d0 + 0.02, `bàn tay phải ra xa trục thân hơn (${d0.toFixed(3)} → ${d1.toFixed(3)})`);
  const h1 = r.L.h.wp(); G.guard(r.hips); const h2 = r.L.h.wp(); assert.ok(Math.hypot(h2[0] - h1[0], h2[1] - h1[1], h2[2] - h1[2]) < 0.012, 'gọi lại chỉ nhích dưới 1,2 cm (đã gần hết xuyên)');
  // đối xứng
  assert.ok(Math.abs(nearAxis(r.L.h) - nearAxis(r.R.h)) < 0.01, 'trái / phải đối xứng'); }
// 3) Tay đặt thẳng xuyên qua ngực (cánh tay vắt ngang trước thân)
{ const r = rig(); r.L.a.quaternion = rz(-90); r.R.a.quaternion = rz(90); const e0 = r.L.f.wp()[0]; G.guard(r.hips); assert.ok(r.L.f.wp()[0] > e0 + 0.008, 'tay ép sát thân bị đẩy ra vài cm'); assert.ok(r.L.f.wp()[0] < e0 + 0.08, 'nhưng không đẩy quá tay'); r.L.f.quaternion = rz(-20);
  G.guard(r.hips);
  const ps = [r.L.a, r.L.f, r.L.h].map(b => b.wp()); for (const p of ps) { const rho = Math.hypot(p[0] / 0.2, (p[2]) / 0.14); assert.ok(p[1] > 1.4 || p[1] < 0.9 || rho > 0.55, 'khớp không được nằm sâu trong thân ' + JSON.stringify(p)); } }
// 4) Hai chân bắt chéo xuyên nhau
{ const r = rig(); r.LL.u.quaternion = rz(-25); r.RL.u.quaternion = rz(25);   // chân trái sang phải, chân phải sang trái
  const gap0 = r.LL.f.wp()[0] - r.RL.f.wp()[0]; G.guard(r.hips); const gap1 = r.LL.f.wp()[0] - r.RL.f.wp()[0];
  assert.ok(gap1 > gap0, `chân phải tách ra (${gap0.toFixed(3)} → ${gap1.toFixed(3)})`); }
// 5) Không đủ xương → bỏ qua
{ const x = new Bone('Root', [0, 0, 0]); assert.equal(G.guard(x), 0); }
// 6) Chiều dài xương không đổi sau khi chỉnh
{ const r = rig(); const L0 = r.L.f.wp().map((v, i) => v - r.L.a.wp()[i]); r.L.a.quaternion = rz(-85); r.L.f.quaternion = rz(-30); G.guard(r.hips);
  const a = r.L.a.wp(), f = r.L.f.wp(), h = r.L.h.wp(); assert.ok(Math.abs(Math.hypot(f[0] - a[0], f[1] - a[1], f[2] - a[2]) - 0.27) < 1e-6); assert.ok(Math.abs(Math.hypot(h[0] - f[0], h[1] - f[1], h[2] - f[2]) - 0.26) < 1e-6); }
// 7) Dùng MESH thân: thân mesh dày hơn hình elip → tay bị đẩy ra xa hơn; thân mesh mảnh → tay không bị đẩy
function addBody(r, radius, attach) {
  const pts = [];   // trụ tròn quanh trục thân, y 0.80 → 1.35, gắn cứng vào xương attach (Spine1)
  for (let yi = 0; yi <= 22; yi++) for (let a = 0; a < 24; a++) { const y = 0.8 + 0.55 * yi / 22, th = a / 24 * Math.PI * 2; pts.push([radius * Math.cos(th), y, radius * Math.sin(th)]); }
  const bone = attach, bp = bone.wp(), inv = bone.wq().invert();
  const off = pts.map(p => rotv(inv, [p[0] - bp[0], p[1] - bp[1], p[2] - bp[2]]));
  const bones = [r.hips];
  r.hips.traverse(b => { if (b !== r.hips) bones.push(b); });
  const bi = bones.indexOf(bone);
  const attr = f => ({count: pts.length, version: 1, getX: i => f(i)[0], getY: i => f(i)[1], getZ: i => f(i)[2], getW: i => f(i)[3]});
  const mesh = {isSkinnedMesh: true, name: 'Body', userData: {}, parent: null, material: {name: 'skin'}, matrixWorld: {},
    geometry: {uuid: 'g' + radius, attributes: {position: {count: pts.length, version: 1}, skinIndex: attr(() => [bi, 0, 0, 0]), skinWeight: attr(() => [1, 0, 0, 0])}},
    skeleton: {bones, update() {}},
    applyBoneTransform(i, v) { const p = bone.wp(), o = rotv(bone.wq(), off[i]); return v.set(p[0] + o[0], p[1] + o[1], p[2] + o[2]); }};
  mesh.parent = null;
  const trav = r.hips.traverse.bind(r.hips); r.hips.traverse = f => { trav(f); f(mesh); };
  return mesh;
}
function hug(radius, opt) {
  const r = rig(); addBody(r, radius, r.hips.children[0].children[0]);
  r.L.a.quaternion = rz(-90); r.R.a.quaternion = rz(90);
  const e0 = r.L.f.wp()[0]; G.guard(r.hips, opt); return r.L.f.wp()[0] - e0;
}
{ const fat = hug(0.26), slim = hug(0.07), ell = hug(0.26, {mesh: false});
  assert.ok(fat > ell + 0.02, `thân mesh dày → đẩy ra nhiều hơn hình elip (${fat.toFixed(3)} vs ${ell.toFixed(3)})`);
  assert.ok(slim < ell, `thân mesh mảnh → đẩy ít hơn elip (${slim.toFixed(3)} vs ${ell.toFixed(3)})`); }
console.log('pose-guard: OK');
