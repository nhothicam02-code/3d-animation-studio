import assert from 'node:assert/strict';
import * as K from '../js/ai-image-kit.js';
import * as SH from '../js/sheet-kit.js';

// 1. Tên 36 biểu cảm khớp sheet-kit.NAME_SETS (thứ tự + chính tả)
assert.equal(K.EXPRESSIONS.length, 4);
K.EXPRESSIONS.forEach((set, i) => { assert.equal(set.length, 9); assert.deepEqual(set.map(e => e[0]), SH.NAME_SETS[i]); set.forEach(e => e.forEach(s => assert.ok(s.length > 2))); });
assert.equal(new Set(K.EXPRESSIONS.flat().map(e => e[2])).size, 36);

// 2. Hình học: camera 1.5 m, vùng 4×4 m cách 2 m
const b = K.stageBox(1.5, 4, 2);
assert.ok(Math.abs(b.x0 - 0.375) < 1e-6 && Math.abs(b.x1 - 0.625) < 1e-6, JSON.stringify(b));
assert.ok(Math.abs(b.y1 - (0.5 + Math.atan(1.5 / 2) / Math.PI)) < 1e-6 && b.y0 > 0.5 && b.y0 < b.y1);
const f = K.groundToUV(0, 10, 1.5); assert.ok(Math.abs(f.x - 0.5) < 1e-9 && f.y > 0.5);   // phía trước = giữa ảnh, dưới chân trời
assert.ok(K.stageQuad(1.5, 4, 2).every(p => p.x > 0 && p.x < 1 && p.y > 0.5 && p.y < 1));

// 3. Prompt
for (const lang of ['en', 'vi']) {
  const p = K.buildPano({lang, scene: 'phòng học', place: 'indoor', front: 'bảng đen'});
  assert.ok(p.includes('2:1') && p.includes('1.5') && p.includes('38%') && p.includes('bảng đen'), p.slice(0, 200));
  for (let n = 1; n <= 4; n++) { const e = K.buildExpression({lang, atlas: n, bg: '#f5cfb3'}); assert.ok(e.includes('#f5cfb3') && e.includes(`${n}`) && (n > 1) === /Atlas 01/.test(e.split('FIXED')[1] || e.split('CỐ ĐỊNH')[1] || '') ); }
  assert.ok(K.buildNormal({lang, desc: 'x'}).includes('16:9') && K.buildNormal({lang, purpose: 'object', bg: 'xanh'}).includes('xanh'));
}
assert.ok(!K.buildNormal({stage: false, desc: 'x'}).includes('STANDING AREA'));
assert.equal(K.build('pano', {}), K.buildPano({}));

// 4. Mép nối: ảnh 64×32, trái tối / phải sáng
const w = 64, h = 32, d = new Uint8ClampedArray(w * h * 4);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = 60 + x * 2; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
const s0 = K.seamScore(d, w, h); assert.equal(s0.verdict, 'bad');
K.blendSeam(d, w, h, 0.1);
const s1 = K.seamScore(d, w, h); assert.ok(s1.edge < 1.5 && s1.ratio < s0.ratio / 5, JSON.stringify([s0, s1]));
for (let y = 0; y < h; y++) assert.ok(Math.abs(d[(y * w + w - 1) * 4] - d[(y * w) * 4]) <= 1);
// ảnh đã liền mạch thì không bị phá
const g = new Uint8ClampedArray(w * h * 4).fill(120); K.blendSeam(g, w, h); assert.ok(g.every(v => v === 120));

// 5. Cực: hàng trên cùng thành màu đơn
const p = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < p.length; i++) p[i] = (i * 37) % 256;
K.smoothPoles(p, w, h, 0.1);
for (let x = 1; x < w; x++) assert.ok(Math.abs(p[x * 4] - p[0]) <= 1 && Math.abs(p[((h - 1) * w + x) * 4] - p[((h - 1) * w) * 4]) <= 1);
console.log('ai-image-kit: OK');
