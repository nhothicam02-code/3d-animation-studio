// Kiểm thử Dài / Rộng / Sâu của body-shape.js (không cần trình duyệt): node tests/body-shape.test.mjs
import {applyBodyShape, availableRegions, BODY_REGIONS, cleanShape} from '../js/body-shape.js';
import assert from 'node:assert/strict';

const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const POS = {hips:[0,1,0], spine:[0,1.1,0], spine1:[0,1.2,0], spine2:[0,1.3,0], neck:[0,1.5,0], head:[0,1.6,0], headTop:[0,1.8,0],
  lSho:[0.15,1.45,0], lArm:[0.3,1.45,0], lFore:[0.6,1.45,0], lHand:[0.9,1.45,0], rSho:[-0.15,1.45,0], rArm:[-0.3,1.45,0], rFore:[-0.6,1.45,0], rHand:[-0.9,1.45,0],
  lUp:[0.1,0.9,0], lLeg:[0.1,0.5,0], lFoot:[0.1,0.1,0], lToe:[0.1,0.0,0.15], rUp:[-0.1,0.9,0], rLeg:[-0.1,0.5,0], rFoot:[-0.1,0.1,0], rToe:[-0.1,0.0,0.15]};
const keys = Object.keys(POS);
const bones = Object.fromEntries(keys.map(k => [k, {name: k, parent: null}]));
const rig = {pos: k => POS[k] ? {x: POS[k][0], y: POS[k][1], z: POS[k][2]} : null, bone: k => bones[k] || null};

function makeMesh(verts) {   // verts: [{p:[x,y,z], bone:'lFore'}]
  const n = verts.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), si = new Float32Array(n * 4), sw = new Float32Array(n * 4);
  verts.forEach((v, i) => { pos.set(v.p, i * 3); nor.set(v.n || [0, 0, 1], i * 3); si[i * 4] = keys.indexOf(v.bone); sw[i * 4] = 1; });
  const attr = (arr, sz) => ({array: arr, count: arr.length / sz, needsUpdate: false, getComponent: (i, j) => arr[i * sz + j]});
  const mk = () => ({attributes: {position: attr(pos.slice(), 3), normal: attr(nor.slice(), 3), skinIndex: attr(si, 4), skinWeight: attr(sw, 4)}, clone() { return mk(); }});
  const geo = mk(); geo.attributes.position.array.set(pos); 
  return {isSkinnedMesh: true, geometry: geo, skeleton: {bones: keys.map(k => bones[k])}, bindMode: 'attached', bindMatrix: {elements: I}, matrixWorld: {elements: I}, userData: {}, parent: null, name: 'body'};
}
const model = meshes => ({updateMatrixWorld() {}, matrixWorld: {elements: I}, traverse(cb) { meshes.forEach(cb); }});
const run = (verts, shape) => { const m = makeMesh(verts), mod = model([m]); applyBodyShape(mod, rig, shape); return Array.from(m.geometry.attributes.position.array); };
const near = (a, b, e = 1e-4) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

// mọi vùng đều có đủ xương trong rig thử
assert.equal(availableRegions(rig).length, BODY_REGIONS.length);
assert.ok(BODY_REGIONS.every(r => r.ax === 'xyz'));

// 1) Tay dài 150%: len(vai→tay)=0.6 → bàn tay dời 0.3, cẳng tay giữa dời theo tỉ lệ
let o = run([{p: [0.45, 1.45, 0], bone: 'lArm'}, {p: [0.75, 1.45, 0], bone: 'lFore'}, {p: [0.95, 1.45, 0], bone: 'lHand'}, {p: [0.2, 1.45, 0], bone: 'lSho'}], {arms: {y: 1.5}});
near(o[0], 0.45 + 0.5 * 0.6 * 0.25); near(o[3], 0.75 + 0.5 * 0.6 * 0.75); near(o[6], 0.95 + 0.3); near(o[9], 0.2);
// bàn tay không bị biến dạng (dời cứng): khoảng cách giữa hai điểm trên bàn tay giữ nguyên
o = run([{p: [0.95, 1.45, 0], bone: 'lHand'}, {p: [1.05, 1.45, 0], bone: 'lHand'}], {arms: {y: 1.5}}); near(o[3] - o[0], 0.1);
// phía phải đối xứng, không bị ảnh hưởng bởi tay trái
o = run([{p: [-0.95, 1.45, 0], bone: 'rHand'}, {p: [0.95, 1.45, 0], bone: 'lHand'}], {arms: {y: 1.5}}); near(o[0], -0.95 - 0.3); near(o[3], 0.95 + 0.3);

// 2) Rộng / Sâu của tay (thân tay nằm dọc X → rộng = trục Y, sâu = trục Z)
o = run([{p: [0.6, 1.5, 0], bone: 'lFore'}, {p: [0.6, 1.45, 0.05], bone: 'lFore'}], {arms: {x: 2}});
near(o[1], 1.45 + 0.05 * 2); near(o[2], 0);             // rộng ×2 chỉ giãn theo Y
near(o[4], 1.45); near(o[5], 0.05);                      // sâu giữ nguyên
o = run([{p: [0.6, 1.5, 0], bone: 'lFore'}, {p: [0.6, 1.45, 0.05], bone: 'lFore'}], {arms: {z: 3}});
near(o[1], 1.5); near(o[5], 0.15);                       // sâu ×3 chỉ giãn theo Z
// dữ liệu cũ (k = độ dày) vẫn như trước: cả rộng lẫn sâu
o = run([{p: [0.6, 1.5, 0.05], bone: 'lFore'}], {arms: {k: 2}}); near(o[1], 1.45 + 0.1); near(o[2], 0.1);

// 3) Đùi dài 120% → cẳng chân, bàn chân tụt xuống 0.4 * 0.2 = 0.08
o = run([{p: [0.1, 0.5, 0], bone: 'lLeg'}, {p: [0.1, 0.1, 0.05], bone: 'lFoot'}, {p: [0.1, 0.7, 0], bone: 'lUp'}], {thighs: {y: 1.2}});
near(o[1], 0.5 - 0.08); near(o[4], 0.1 - 0.08); near(o[7], 0.7 - 0.2 * 0.4 * 0.5);

// 4) Ngực dài 150%: len(spine2→neck)=0.2 → đầu / vai / tay dời lên 0.1; hông không đổi; chiều ngang ngực không đổi
o = run([{p: [0, 1.6, 0], bone: 'head'}, {p: [0.9, 1.45, 0], bone: 'lHand'}, {p: [0, 1.0, 0], bone: 'hips'}, {p: [0.1, 1.4, 0], bone: 'spine2'}], {chest: {y: 1.5}});
near(o[1], 1.7); near(o[4], 1.55); near(o[7], 1.0); near(o[9], 0.1); near(o[10], 1.4 + 0.5 * 0.2 * 0.5);
// Eo dài, Cổ dài
o = run([{p: [0, 1.6, 0], bone: 'head'}], {waist: {y: 2}}); near(o[1], 1.6 + 1.0 * 0.2);   // len(spine→spine2)=0.2
o = run([{p: [0, 1.7, 0], bone: 'headTop'}], {neck: {y: 2}}); near(o[1], 1.7 + 0.1);        // len(neck→head)=0.1

// 5) Bàn tay: Dài theo chiều bàn tay (trục X), rộng / sâu theo hai trục còn lại, tâm là cổ tay
o = run([{p: [1.0, 1.45, 0], bone: 'lHand'}], {hands: {y: 2}}); near(o[0], 0.9 + 0.2); near(o[1], 1.45);
o = run([{p: [1.0, 1.45, 0.04], bone: 'lHand'}], {hands: {z: 2}}); near(o[0], 1.0); near(o[2], 0.08);
// Bàn chân: Dài theo hướng mũi chân (Z), Sâu = độ dày (Y), Rộng = X
o = run([{p: [0.1, 0.1, 0.1], bone: 'lFoot'}], {feet: {y: 2}}); near(o[2], 0.2); near(o[0], 0.1);
o = run([{p: [0.15, 0.12, 0.1], bone: 'lFoot'}], {feet: {x: 2}}); near(o[0], 0.1 + 0.1); near(o[1], 0.12);
o = run([{p: [0.15, 0.12, 0.1], bone: 'lFoot'}], {feet: {z: 2}}); near(o[1], 0.1 + 0.04); near(o[0], 0.15);

// 6) Dữ liệu cũ vẫn nguyên: ngực k, đầu k (đều 3 trục)
o = run([{p: [0.1, 1.3, 0.1], bone: 'spine2'}], {chest: {k: 0.5}}); near(o[0], 0.05); near(o[1], 1.3); near(o[2], 0.05);
o = run([{p: [0, 1.7, 0.1], bone: 'headTop'}], {head: {k: 2}}); near(o[1], 1.6 + 0.2); near(o[2], 0.2);
// Bản gốc không đổi khi shape rỗng / trả lại 100 %
const base = [{p: [0.75, 1.45, 0], bone: 'lFore'}];
o = run(base, {}); near(o[0], 0.75);
// Gọi lại nhiều lần vẫn idempotent
{ const m = makeMesh(base), mod = model([m]); applyBodyShape(mod, rig, {arms: {y: 1.5}}); const a = Array.from(m.geometry.attributes.position.array); applyBodyShape(mod, rig, {arms: {y: 1.5}}); assert.deepEqual(Array.from(m.geometry.attributes.position.array), a); applyBodyShape(mod, rig, {}); near(m.geometry.attributes.position.array[0], 0.75); }
// cleanShape giữ trường y
assert.deepEqual(cleanShape({arms: {y: 1.25, x: 1, z: 1.0001}}), {arms: {y: 1.25}});
console.log('body-shape: tất cả kiểm thử đạt');
// Tay thả xuống (A-pose): bàn tay nằm dưới ngực nhưng vẫn dời CỨNG theo khi ngực dài ra
{ const m = makeMesh([{p: [0.5, 0.9, 0], bone: 'lHand'}, {p: [0.5, 0.8, 0], bone: 'lHand'}]); applyBodyShape(model([m]), rig, {chest: {y: 1.5}}); const a = m.geometry.attributes.position.array; near(a[1], 1.0); near(a[4], 0.9); near(a[1] - a[4], 0.1); }

// 13) Đồ GẮN CỨNG vào xương (mũ trên head): co giãn / dời theo tỉ lệ vùng đầu & cổ
{
  const mkFit = () => ({position: {x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; }}, quaternion: {set() {}}, scale: {x: 1, y: 1, z: 1, set(a, b, c) { this.x = a; this.y = b; this.z = c; }},
    matrix: {m: null, set(...a) { this.m = a; }, decompose(p, q, s) { const m = this.m; p.x = m[3]; p.y = m[7]; p.z = m[11]; s.x = Math.hypot(m[0], m[4], m[8]); s.y = Math.hypot(m[1], m[5], m[9]); s.z = Math.hypot(m[2], m[6], m[10]); }}, updateMatrix() {}});
  const fit = mkFit(), hat = {name: 'holder_x', parent: bones.head, userData: {rigid: {c: [0, 1.75, 0], fit}, followBody: true}};
  applyBodyShape(model([hat]), rig, {head: {k: 1.5}});
  near(fit.scale.x, 1.5, 1e-3); near(fit.scale.y, 1.5, 1e-3); near(fit.scale.z, 1.5, 1e-3);   // mũ to 150% như đầu
  near(fit.position.y, (1.75 - 1.6) * 0.5, 1e-3);                                              // tâm mũ dời lên theo đầu to hơn
  const fit2 = mkFit(), hat2 = {name: 'holder_y', parent: bones.head, userData: {rigid: {c: [0, 1.75, 0], fit: fit2}, followBody: false}};
  applyBodyShape(model([hat2]), rig, {head: {k: 1.5}});
  near(fit2.scale.x, 1, 1e-6); near(fit2.position.y, 0, 1e-6);                                  // tắt theo thân → đứng nguyên
  const fit3 = mkFit(), hat3 = {name: 'holder_z', parent: bones.head, userData: {rigid: {c: [0, 1.75, 0], fit: fit3}, followBody: true}};
  applyBodyShape(model([hat3]), rig, {neck: {y: 1.5}});                                          // cổ dài 150% (0.1 → +0.05)
  near(fit3.position.y, 0.05, 1e-3);                                                              // mũ dời theo đầu
}
console.log('rigid ok');
