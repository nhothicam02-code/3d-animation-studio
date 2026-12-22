/* Hàng chờ tạo xương: trang Tách ghi vào, trang Rig lấy ra từng mô hình. Lưu trong IndexedDB nên đóng trang vẫn còn. */
const open = () => new Promise((res, rej) => { const r = indexedDB.open('3dis-rigq', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', {autoIncrement: true}); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function run(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction('q', mode), out = fn(t.objectStore('q')); t.oncomplete = () => { db.close(); res(out?.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; });
}
/** items: [{name, bytes}] — thay toàn bộ hàng chờ cũ. */
export const fill = items => run('readwrite', s => { s.clear(); items.forEach((x, i) => s.add({...x, no: i + 1, total: items.length})); });
export const count = () => run('readonly', s => s.count());
export async function first() {
  let key, val;
  await run('readonly', s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { key = c.key; val = c.value; } }; });
  return val ? {key, ...val} : null;
}
export const remove = key => run('readwrite', s => { s.delete(key); });
export const clear = () => run('readwrite', s => { s.clear(); });
