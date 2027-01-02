import assert from 'node:assert/strict';
import {clusterGrid, makeZip, crc32, splitAxis} from '../js/body-split.js';
import {execFileSync} from 'node:child_process';
import {writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// lưới 3 cột × 2 hàng; mỗi nhân vật gồm 3 mảnh (thân, tay trái, tay phải) có khe hở giữa các nhân vật
let id = 0; const items = [];
const mk = (cx, cy, w, h) => items.push({id: id++, min: [cx - w / 2, cy - h / 2, -0.1], max: [cx + w / 2, cy + h / 2, 0.1]});
for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
  const cx = c * 2.2, cy = (1 - r) * 2.2;                   // hàng 0 ở trên (y lớn)
  mk(cx, cy, 0.5, 1.7); mk(cx - 0.45, cy + 0.5, 0.9, 0.2); mk(cx + 0.45, cy + 0.5, 0.9, 0.2);   // tay dính vào thân nên chồng khoảng x với thân
}
let res = clusterGrid(items, {axes: [0, 1]});
assert.equal(res.groups.length, 6); assert.equal(res.warn.length, 0);
assert.deepEqual(res.groups.map(g => [g.row, g.col]), [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]);
assert.ok(res.groups.every(g => g.ids.length === 3));
assert.deepEqual(res.groups[0].ids.sort((a, b) => a - b), [0, 1, 2]);                // hàng trên trái = 3 mảnh đầu
// ép số cột/hàng + cột trước
res = clusterGrid(items, {axes: [0, 1], rows: 2, cols: 3, order: 'cols'});
assert.equal(res.groups.length, 6); assert.deepEqual(res.groups.map(g => [g.row, g.col]), [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]);
// hai nhân vật gần nhau, tay chạm → tự động gộp; ép cols=2 sẽ cắt ở khe hở lớn nhất của các đoạn chưa chồng nhau
const near = [{id: 'a', min: [0, 0, 0], max: [1, 1, 0]}, {id: 'b', min: [1.05, 0, 0], max: [2, 1, 0]}, {id: 'c', min: [4, 0, 0], max: [5, 1, 0]}];
assert.equal(clusterGrid(near, {tol: 0.1}).groups.length, 2);
assert.equal(clusterGrid(near, {tol: 0}).groups.length, 3);
assert.equal(clusterGrid(near, {cols: 2}).groups.length, 2);
assert.deepEqual(clusterGrid(near, {cols: 2}).groups.map(g => g.ids.sort()), [['a', 'b'], ['c']]);
// yêu cầu nhiều nhóm hơn thực tế → cảnh báo
assert.ok(clusterGrid(near, {cols: 9}).warn.length > 0);
assert.deepEqual(splitAxis([], 0, 3, 0), []);

// ZIP: CRC + đọc lại bằng unzip/python
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
const zip = makeZip([{name: 'Cơ thể 1.glb', bytes: new Uint8Array([1, 2, 3, 4, 5])}, {name: 'b.glb', bytes: new Uint8Array(1000).fill(7)}]);
const dir = mkdtempSync(join(tmpdir(), 'z-')), zp = join(dir, 't.zip'); writeFileSync(zp, zip);
const out = execFileSync('python3', ['-c', "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print('|'.join('%s:%d'%(i.filename,i.file_size) for i in z.infolist()))", zp]).toString().trim();
assert.equal(out, 'Cơ thể 1.glb:5|b.glb:1000');
console.log('body-split: tất cả kiểm thử đạt');
