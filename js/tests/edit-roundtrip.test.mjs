// Sửa clip đã lưu: khối "action" trong file clip nạp lại được vào bộ tạo clip và dựng lại đúng.
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
import * as CM from '../js/clip-maker.js';
const saved = { format: '3DiS-AnimationClip-1.0', action: CM.finalize({ ...CM.newDef('Cúi chào'), keys: [{ t: 0, pose: {}, root: {} }, { t: 1, pose: { hips: { bend: 40 } }, root: {} }] }).def };
const file = JSON.parse(JSON.stringify(saved));                       // như khi lưu rồi tải lại từ GitHub
const re = CM.finalize(file.action);                                  // chính là bước bộ tạo clip làm khi lưu lại
assert.equal(re.def.lockLegs, true);
assert.equal(re.def.keys.length, 2);
assert.deepEqual(AK.buildClip(re.def).tracks.map(t => t.name), AK.buildClip(saved.action).tracks.map(t => t.name));
// tên nhân vật tách từ "source" của mục manifest
const src = 'Tạo thủ công (chỉnh từng xương) — thieu_nu_anime.character.json';
assert.equal(src.split(' — ').pop(), 'thieu_nu_anime.character.json');
console.log('edit-roundtrip: OK');
