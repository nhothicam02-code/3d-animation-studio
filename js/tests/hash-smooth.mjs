// Chạy: node tests/hash-smooth.mjs — kiểm tra Hash.smooth (js/body-collider.js) trên hình cầu lấy mẫu ~1,5 cm như collider thật.
// Đạt khi: (1) khoảng cách nội suy sai < 2 mm so với thật ở 0–3 cm ngoài mặt; (2) khi điểm trượt dọc mặt, pháp tuyến đổi liên tục hơn hẳn cách cũ (nearest).
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const src = fs.readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), '../js/body-collider.js'), 'utf8');
const m = src.match(/const TS = 1 << 15;[\s\S]*?\nclass Hash \{[\s\S]*?\n\}\n/);   // lấy nguyên class Hash từ file thật
assert.ok(m, 'không tìm thấy class Hash');
const Hash = new Function(m[0] + '\nreturn Hash;')();
// Fibonacci sphere ~ khoảng cách 1,5 cm, R = 10 cm
const R = 0.10, sp = 0.015, N = Math.round(4 * Math.PI * R * R / (sp * sp)), pos = new Float32Array(3 * N), nrm = new Float32Array(3 * N), ga = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), t = ga * i, nx = r * Math.cos(t), nz = r * Math.sin(t); nrm.set([nx, y, nz], 3 * i); pos.set([nx * R, y * R, nz * R], 3 * i); }
const h = new Hash(); h.build(pos, N, 0.06, null);
const sg = 0.06 / 6, s2 = sg * sg, out = [0, 0, 0, 0];
let worst = 0;
for (let k = 0; k < 400; k++) {
  const th = k * 0.37, ph = Math.acos(1 - 2 * ((k * 0.618) % 1)), off = -0.005 + 0.035 * ((k * 0.13) % 1), rr = R + off;
  const x = rr * Math.sin(ph) * Math.cos(th), y = rr * Math.cos(ph), z = rr * Math.sin(ph) * Math.sin(th);
  const s = h.smooth(pos, nrm, x, y, z, s2, out); assert.ok(s >= 0);
  worst = Math.max(worst, Math.abs(out[0] - off));
}
console.log('sai số khoảng cách tối đa (mm):', (worst * 1000).toFixed(2)); assert.ok(worst < 0.002, 'khoảng cách nội suy sai quá 2 mm');
// trượt một điểm cách mặt 1 cm dọc kinh tuyến; đo bước nhảy pháp tuyến giữa hai bước liên tiếp (góc)
const ang = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
let prevS = null, prevN = null, maxS = 0, maxN = 0;
for (let k = 0; k <= 2000; k++) {
  const ph = 0.4 + 2.2 * k / 2000, rr = R + 0.01, x = rr * Math.sin(ph), y = rr * Math.cos(ph), z = 0;
  h.smooth(pos, nrm, x, y, z, s2, out); const ns = [out[1], out[2], out[3]];
  const j = h.nearest(pos, x, y, z), nn = [nrm[3 * j], nrm[3 * j + 1], nrm[3 * j + 2]];
  if (prevS) { maxS = Math.max(maxS, ang(ns, prevS)); maxN = Math.max(maxN, ang(nn, prevN)); }
  prevS = ns; prevN = nn;
}
console.log('bước nhảy pháp tuyến tối đa / bước trượt 0,1 mm (độ): mượt', (maxS * 57.3).toFixed(3), '— cũ (nearest)', (maxN * 57.3).toFixed(3));
assert.ok(maxS < maxN * 0.5, 'pháp tuyến nội suy phải liên tục hơn cách cũ ít nhất 2 lần');
// ngoài tầm: không có mẫu → −1
assert.equal(h.smooth(pos, nrm, 1, 1, 1, s2, out), -1);
console.log('hash-smooth: đạt');
