import assert from 'node:assert/strict';
import * as C from '../js/face-packs-core.js';

const lib = C.libFromPackPaths([
  'facepacks/eyes/mat-to/binh-thuong/01.png', 'facepacks/eyes/mat-to/chop/10.png', 'facepacks/eyes/mat-to/chop/02.png',
  'facepacks/eyes/mat-to/cuoi/01.png', 'facepacks/mouth/m1/nhep/01.png', 'facepacks/mouth/m1/nhep/02.png',
  'facepacks/mouth/m1/nhep/03.png', 'facepacks/mouth/m1/binh-thuong/01.png', 'facepacks/xxx/a/b/01.png', 'faces/eyeL/chop/01.png'
]);
assert.deepEqual(Object.keys(lib.eyes['mat-to']), ['binh-thuong', 'chop', 'cuoi']);
assert.deepEqual(lib.eyes['mat-to'].chop.map(p => p.split('/').pop()), ['02.png', '10.png']);   // sắp theo số
assert.equal(lib.xxx, undefined);

assert.equal(C.resolveFrames(lib, 'eyes', 'mat-to', 'cuoi').fellBack, false);
const fb = C.resolveFrames(lib, 'eyes', 'mat-to', 'khoc');          // thiếu → binh-thuong
assert.equal(fb.fellBack, true); assert.equal(fb.frames.length, 1);
assert.equal(C.resolveFrames(lib, 'eyes', 'khong-co', 'cuoi').missing, true);

for (const [n, p] of [['mesh_eyes', 'eyes'], ['mesh_eyes001', 'eyes'], ['Mesh_Brows', 'brows'], ['mesh-brow', 'brows'], ['mesh_nose', 'nose'], ['mesh_mouth', 'mouth'], ['mesh_eyesL', null], ['Head', null]])
  assert.equal(C.partOfMeshName(n), p, n);

assert.equal(C.lipFrame(4, 0), 0); assert.equal(C.lipFrame(4, 0.05), 0);
assert.equal(C.lipFrame(4, 0.2), 1); assert.equal(C.lipFrame(4, 0.5), 2); assert.equal(C.lipFrame(4, 1), 3);
assert.equal(C.lipFrame(1, 1), 0);

assert.equal(C.frameIdx(5, 0.5, 8, true), 4); assert.equal(C.frameIdx(5, 10, 8, false), 4); assert.equal(C.frameIdx(5, 10, 8, true), 0);
const e = C.makeExpr('x', 'Cười', {eyes: 'cuoi', mouth: 'cuoi'});
assert.equal(e.v, 3); assert.deepEqual(Object.keys(e.parts), ['eyes', 'mouth']);
console.log('face-packs-core: OK');

// --- cảm xúc theo kiểu đã chọn ---
const lib2 = C.libFromPackPaths([
  'facepacks/eyes/e1/binh-thuong/01.png', 'facepacks/eyes/e1/chop/01.png', 'facepacks/eyes/e1/chop/02.png', 'facepacks/eyes/e1/khoc/01.png',
  'facepacks/mouth/m1/binh-thuong/01.png', 'facepacks/mouth/m1/cuoi/01.png', 'facepacks/mouth/m1/nhep/01.png', 'facepacks/mouth/m1/nhep/02.png'
]);
assert.deepEqual(C.emotionsOf(lib2, {eyes: 'e1', mouth: 'm1'}), ['binh-thuong', 'chop', 'cuoi', 'khoc']);   // không có 'nhep'
assert.deepEqual(C.emotionsOf(lib2, {}), []);
const v = C.virtualExpr('khoc');
assert.equal(v.id, 'emo:khoc'); assert.equal(v.parts.mouth.emo, 'khoc'); assert.equal(v.parts.eyes.blink, undefined);
assert.equal(C.virtualExpr('binh-thuong').parts.eyes.blink, true);
assert.equal(C.resolveFrames(lib2, 'mouth', 'm1', 'khoc').fellBack, true);   // miệng chưa có 'khoc' → binh-thuong
assert.equal(C.blinkFrame(2, 0.05, 0), 0); assert.equal(C.blinkFrame(2, 0.15, 0), 1); assert.equal(C.blinkFrame(2, 1, 0), -1); assert.equal(C.blinkFrame(0, 0.05), -1);
console.log('face-packs-core (emotions): OK');
