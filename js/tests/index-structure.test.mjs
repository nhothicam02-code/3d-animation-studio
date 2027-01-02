// Các cửa sổ phủ toàn màn hình (modal, trình chỉnh clip) phải nằm NGOÀI nhau.
// Lỗi cũ: thiếu một </div> nên #detailModal và #cmOv nằm lọt trong #importModal (display:none) → bấm Chi tiết / Sửa không thấy gì
// cho tới khi bấm "Thêm clip" (mở #importModal) thì mới hiện.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const depth = {}; let d = 0;
for (const m of html.matchAll(/<div\b[^>]*>|<\/div>/g)) {
  if (m[0] === '</div>') { d--; continue; }
  const id = (m[0].match(/\bid="([^"]+)"/) || [])[1];
  if (id) depth[id] = d;
  d++;
}
assert.equal(d, 0, 'số <div> mở và đóng phải bằng nhau (lệch ' + d + ')');
for (const id of ['settingsModal', 'importModal', 'detailModal', 'cmOv']) {
  assert.ok(id in depth, 'thiếu #' + id);
  assert.equal(depth[id], 0, '#' + id + ' đang nằm lọt trong một thẻ div khác (độ sâu ' + depth[id] + ')');
}
console.log('index-structure: OK');
