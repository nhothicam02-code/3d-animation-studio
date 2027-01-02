import assert from 'node:assert/strict';
import {pushAssets, pullAssets} from '../js/asset-sync.js';
const repo = new Map();
const K = {
  listDir: async d => [...repo].filter(([p]) => p.startsWith(d + '/')).map(([p, b]) => ({name: p.split('/').pop(), size: b.length})),
  ghPutBytes: async (p, b) => { repo.set(p, b); },
  fetchRepoBytes: async p => { if (!repo.has(p)) throw Error('404'); return repo.get(p); }
};
const rec = (id, name, type, extra) => ({id, name, type, blob: new Blob([id], {type: 'audio/wav'}), ...extra});
const pool = [rec('a1', 'goc.wav', 'aud', {keep: 1}), rec('a2', 'chinh.wav', 'aud', {src: 'a1'}), rec('m1', 'ghe.glb', 'mdl'), rec('x9', 'thua.wav', 'aud')];
const p = {scenes: [{tracks: [{items: [{media: 'a2'}, {media: 'synth:ding'}, {media: 'mat'}]}], props: [{src: 'loc', ref: 'm1'}]}]};

let r = await pushAssets(p, pool, K);
assert.deepEqual(p.assets.map(a => a.id).sort(), ['a1', 'a2', 'm1']);   // gồm bản gốc, bỏ file không dùng
assert.equal(r.uploaded, 3); assert.equal(r.lost, 1);
assert.equal((await pushAssets(p, pool, K)).uploaded, 0);               // lưu lại không đẩy trùng

const got = [];
assert.deepEqual(await pullAssets(p, () => false, K, x => got.push(x)), {loaded: 3, failed: []});
assert.equal(await got.find(x => x.id === 'a2').blob.text(), 'a2');
assert.equal(got.find(x => x.id === 'a1').keep, 1);

await pushAssets(p, [], K);                                              // máy khác chưa tải về vẫn không mất danh sách
assert.deepEqual(p.assets.map(a => a.id).sort(), ['a1', 'a2', 'm1']);
console.log('asset-sync: OK');

const {findOrphans} = await import('../js/asset-sync.js');
const L = {listDir: async () => ['a1.wav', 'a2.wav', 'cu.mp3'].map(name => ({name, size: 5, type: 'file'}))};
assert.deepEqual((await findOrphans([{assets: [{id: 'a1'}]}, {scenes: [{media: 'a2'}]}], L)).map(f => f.name), ['cu.mp3']);
console.log('asset-sync orphans: OK');
