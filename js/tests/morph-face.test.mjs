import assert from 'node:assert/strict';
import {createMorphRuntime} from '../js/morph-face.js';
const mk = names => { const o = {isMesh: true, morphTargetDictionary: Object.fromEntries(names.map((n, i) => [n, i])), morphTargetInfluences: names.map(() => 0)}; return {o, model: {traverse: f => f(o)}, get: n => o.morphTargetInfluences[o.morphTargetDictionary[n]]}; };

for (const names of [['Blink', 'Blink_L', 'Blink_R', 'Eye_Happy', 'Eye_Sad', 'Mouth_A', 'Mouth_O', 'Mouth_Smile', 'Mouth_Frown'], ['Blink', 'A', 'O', 'MouthSmile', 'Joy', 'Sorrow']]) {
  const t = mk(names), r = createMorphRuntime(t.model), A = names.includes('A') ? 'A' : 'Mouth_A';
  assert.ok(r.hasMouth && r.hasEye);
  assert.ok(r.list.some(e => e.name === 'Vui') && r.list.some(e => e.name === 'Buồn'));
  r.apply([{id: 'morph:binhthuong'}], null, .6, 1);
  assert.equal(t.get(A), .6); assert.equal(t.get('Blink'), 1);
  r.apply([{id: 'morph:binhthuong'}], null, 0, 0);
  assert.equal(t.get(A), 0); assert.equal(t.get('Blink'), 0);
  // clip animation đặt giá trị → giữ khi mặt “Bình thường”, kể cả sau khi mình vừa ghi đè
  t.o.morphTargetInfluences[names.indexOf(A)] = .3;
  r.apply([{id: 'morph:binhthuong'}], null, 0, 0); assert.equal(t.get(A), .3);
  r.apply([{id: 'morph:binhthuong'}], null, .9, 0); assert.equal(t.get(A), .9);
  r.apply([{id: 'morph:binhthuong'}], null, 0, 0); assert.equal(t.get(A), .3);
}
assert.equal(createMorphRuntime({traverse: () => {}}), null);
console.log('morph-face: OK');
