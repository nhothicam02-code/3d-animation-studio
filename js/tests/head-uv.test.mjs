// Kiểm thử tự trải UV đầu (js/head-uv.js), không cần trình duyệt: node tests/head-uv.test.mjs
import {makeFit, projectMesh, detectFacing, DEFAULTS} from '../js/head-uv.js';
import assert from 'node:assert/strict';

// đầu = hình cầu bán kính 1 quanh gốc toạ độ (pháp tuyến = vị trí)
function sphere(nu = 48, nv = 24) {
  const P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
    const th = i / nu * 2 * Math.PI, ph = Math.PI * j / nv, y = Math.cos(ph), rr = Math.sin(ph);
    P.push(rr * Math.sin(th), y, rr * Math.cos(th));
  }
  const a = Float32Array.from(P); return {pos: a, nrm: a};
}
const S = sphere();
const at = (x, y, z) => { for (let i = 0; i < S.pos.length / 3; i++) if (Math.hypot(S.pos[3*i]-x, S.pos[3*i+1]-y, S.pos[3*i+2]-z) < 0.06) return i; throw Error('no vertex'); };
const run = (over = {}) => { const p = {...DEFAULTS, ...over}; const fit = makeFit([S], p); return projectMesh(S.pos, S.nrm, fit, p); };
const uvOf = (uv, i) => [uv[2*i], uv[2*i+1]];

// 1) planar, mặt hướng +Z: mũi (0,0,1) ở giữa ảnh; phải nhân vật ở bên phải ảnh; cao hơn thì v nhỏ hơn
{
  const uv = run(), c = uvOf(uv, at(0, 0, 1));
  assert.ok(Math.abs(c[0] - 0.5) < 0.05 && Math.abs(c[1] - 0.5) < 0.06, 'mũi phải ở giữa ảnh: ' + c);
  const R = uvOf(uv, at(0.5, 0, 0.866)), L = uvOf(uv, at(-0.5, 0, 0.866));
  assert.ok(R[0] > 0.5 && L[0] < 0.5 && Math.abs(R[0] + L[0] - 1) < 0.05, 'đối xứng trái phải');
  assert.ok(uvOf(uv, at(0, 0.5, 0.866))[1] < c[1], 'đỉnh cao hơn → v nhỏ hơn (v từ trên xuống)');
  // đối xứng +Z nhìn từ trước: x dương (bên phải người xem) → u > 0.5
  assert.ok(R[0] > c[0]);
}
// 2) sau gáy không được in lại ảnh mặt: kéo về điểm da phẳng
{
  const uv = run(), b = uvOf(uv, at(0, 0, -1));
  assert.ok(Math.hypot(b[0] - DEFAULTS.skinUV[0], b[1] - DEFAULTS.skinUV[1]) < 0.01, 'sau gáy → skinUV: ' + b);
  const back = uvOf(run({back: false}), at(0, 0, -1));
  assert.ok(Math.abs(back[0] - 0.5) < 0.05, 'tắt back thì chiếu xuyên → trùng giữa (chứng tỏ cần back)');
}
// 3) mọi UV nằm trong 0–1 khi clamp bật, mọi chế độ
for (const mode of ['planar', 'cylinder', 'sphere']) {
  const uv = run({mode});
  for (const v of uv) assert.ok(v >= 0 && v <= 1, mode + ' ngoài 0–1: ' + v);
}
// 4) mặt hướng -Z: bên phải nhân vật là -X
{
  const o = {facing: '-z'}, uv = run(o);
  const c = uvOf(uv, at(0, 0, -1)), R = uvOf(uv, at(-0.5, 0, -0.866)), L = uvOf(uv, at(0.5, 0, -0.866));
  assert.ok(Math.abs(c[0] - 0.5) < 0.05, 'mũi -Z ở giữa');
  assert.ok(R[0] > 0.5 && L[0] < 0.5, 'phải nhân vật (−X) ở bên phải ảnh');
}
// 5) cylinder / sphere: mũi ở giữa, hai bên khác nhau, lật ngang đổi chiều
for (const mode of ['cylinder', 'sphere']) {
  const uv = run({mode}), c = uvOf(uv, at(0, 0, 1)), R = uvOf(uv, at(0.5, 0, 0.866));
  assert.ok(Math.abs(c[0] - 0.5) < 0.05 && R[0] > 0.55, mode + ' u');
  const F = uvOf(run({mode, flipX: true}), at(0.5, 0, 0.866));
  assert.ok(F[0] < 0.45, mode + ' flipX');
}
// 6) tham số dịch / phóng
{
  const base = uvOf(run(), at(0, 0, 1)), sh = uvOf(run({ox: 0.1, oy: 0.1}), at(0, 0, 1));
  assert.ok(Math.abs(sh[0] - base[0] - 0.1) < 1e-4 && Math.abs(sh[1] - base[1] + 0.1) < 1e-4, 'dịch ảnh');
  const R1 = uvOf(run(), at(0.5, 0, 0.866)), R2 = uvOf(run({scale: 2}), at(0.5, 0, 0.866));
  assert.ok(Math.abs(R2[0] - 0.5) < Math.abs(R1[0] - 0.5), 'scale lớn → ảnh to hơn → u gần giữa hơn');
}
// 7) dò hướng mặt từ vị trí mắt
assert.equal(detectFacing([0, 0.1, 0.8], [0, 0, 0]), '+z');
assert.equal(detectFacing([0, 0.1, -0.8], [0, 0, 0]), '-z');
assert.equal(detectFacing([0.7, 0.1, 0.1], [0, 0, 0]), '+x');
assert.equal(detectFacing([0, 0, 0], [0, 0, 0]), '+z');
// 8) không có pháp tuyến vẫn chạy
{ const p = {...DEFAULTS}, fit = makeFit([{pos: S.pos, nrm: null}], p), uv = projectMesh(S.pos, null, fit, p); assert.equal(uv.length, S.pos.length / 3 * 2); }
console.log('head-uv: OK');
