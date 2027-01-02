// Chạy: cd /tmp && npm i fake-indexeddb && NODE_PATH=... node tests/store.test.mjs   (bỏ qua nếu thiếu fake-indexeddb)
import assert from 'node:assert/strict';
try { await import('fake-indexeddb/auto'); } catch (e) { console.log('SKIP store.test (thiếu fake-indexeddb)'); process.exit(0); }

/* ---- môi trường trình duyệt giả ---- */
const ls = new Map();
globalThis.localStorage = {getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k)};

/* thư mục giả theo File System Access API */
const nf = n => Object.assign(new Error(n), {name: 'NotFoundError'});
class MFile { kind = 'file'; constructor(name) { this.name = name; this.blob = new Blob([]); this.mt = Date.now(); }
  async getFile() { return new File([this.blob], this.name, {lastModified: this.mt}); }
  async createWritable() { const self = this, parts = []; return {async write(b) { parts.push(b); }, async close() { self.blob = new Blob(parts); self.mt = Date.now(); }}; } }
class MDir { kind = 'directory'; m = new Map(); constructor(name) { this.name = name; }
  async queryPermission() { return 'granted'; } async requestPermission() { return 'granted'; }
  async getDirectoryHandle(n, o = {}) { let e = this.m.get(n); if (!e) { if (!o.create) throw nf(n); e = new MDir(n); this.m.set(n, e); } if (e.kind !== 'directory') throw Object.assign(new Error(n), {name: 'TypeMismatchError'}); return e; }
  async getFileHandle(n, o = {}) { let e = this.m.get(n); if (!e) { if (!o.create) throw nf(n); e = new MFile(n); this.m.set(n, e); } if (e.kind !== 'file') throw Object.assign(new Error(n), {name: 'TypeMismatchError'}); return e; }
  async removeEntry(n) { if (!this.m.delete(n)) throw nf(n); }
  async *values() { yield* this.m.values(); } }
const fsRoot = new MDir('proj');
globalThis.window = {showDirectoryPicker: async () => fsRoot};

const S = await import('../js/store.js');
const dec = b => new TextDecoder().decode(b);

async function suite(label) {
  console.log('==', label);
  await S.writeText('library/manifest.json', JSON.stringify({a: 1}));
  await S.writeBytes('characters/Ao Dai.fbx', new Uint8Array([1, 2, 3, 4]));
  await S.writeDataUrl('library/thumbs/x.png', 'data:image/png;base64,AAECAw==');
  await S.writeText('projects/p1.json', '{"scenes":[]}');
  assert.deepEqual(await S.readJSON('library/manifest.json'), {a: 1});
  assert.deepEqual([...new Uint8Array(await S.readBytes('characters/Ao Dai.fbx'))], [1, 2, 3, 4]);
  assert.deepEqual([...new Uint8Array(await S.readBytes('library/thumbs/x.png'))], [0, 1, 2, 3]);
  assert.equal(await S.readBytes('nope/none.bin'), null);
  assert.equal(await S.readJSON('nope.json', 'fb'), 'fb');
  const top = (await S.list('')).map(x => x.name + ':' + x.type).sort();
  assert.deepEqual(top, ['characters:dir', 'library:dir', 'projects:dir']);
  const ch = await S.list('characters'); assert.equal(ch.length, 1); assert.equal(ch[0].size, 4); assert.ok(ch[0].mtime > 0);
  assert.deepEqual((await S.listTree('library')).sort(), ['library/manifest.json', 'library/thumbs/x.png']);
  assert.ok((await S.urlFor('library/manifest.json')).startsWith('blob:'));
  assert.equal(await S.urlFor('nope.x'), null);
  // ghi đè + xóa
  await S.writeText('projects/p1.json', '{"scenes":[1]}'); assert.deepEqual(await S.readJSON('projects/p1.json'), {scenes: [1]});
  assert.equal(await S.remove('projects/p1.json'), true); assert.equal(await S.remove('projects/p1.json'), false);
  // ZIP vòng tròn
  const {blob, count} = await S.exportZip(); assert.equal(count, 3);
  for (const p of await S.listTree('')) await S.remove(p);
  assert.deepEqual(await S.listTree(''), []);
  const n = await S.importZip(blob); assert.equal(n, 3);
  assert.deepEqual(await S.readJSON('library/manifest.json'), {a: 1});
  assert.deepEqual([...new Uint8Array(await S.readBytes('characters/Ao Dai.fbx'))], [1, 2, 3, 4]);
  return blob;
}

localStorage.setItem(S.MODE_KEY, 'browser'); assert.equal(S.mode(), 'browser');
const zip1 = await suite('browser (IndexedDB)');
const {writeFileSync} = await import('node:fs'); writeFileSync('/tmp/store-test.zip', Buffer.from(await zip1.arrayBuffer()));

localStorage.setItem(S.MODE_KEY, 'folder'); assert.equal(S.mode(), 'folder');
await assert.rejects(() => S.writeText('a.json', '{}'), /Chưa chọn thư mục/);
assert.equal(await S.pickFolder(), 'proj'); assert.equal((await S.folderStatus()).state, 'ok');
await suite('folder (File System Access giả lập)');
assert.ok(fsRoot.m.get('library').m.get('thumbs').m.has('x.png'));   // thật sự nằm trong cây thư mục

// ZIP kiểu GitHub: thư mục gốc "repo-main/" + file nguồn code phải bị bỏ qua
localStorage.setItem(S.MODE_KEY, 'browser');
const {execSync} = await import('node:child_process');
execSync('rm -rf /tmp/gz && mkdir -p /tmp/gz/repo-main/library /tmp/gz/repo-main/characters /tmp/gz/repo-main/js && echo \'{"b":2}\' > /tmp/gz/repo-main/library/manifest.json && head -c 5000 /dev/zero > /tmp/gz/repo-main/characters/z.glb && echo x > /tmp/gz/repo-main/index.html && echo y > /tmp/gz/repo-main/js/a.js && cd /tmp/gz && rm -f g.zip && zip -qr g.zip repo-main');
const {readFileSync} = await import('node:fs');
for (const p of await S.listTree('')) await S.remove(p);
const gn = await S.importZip(new Blob([readFileSync('/tmp/gz/g.zip')])); assert.equal(gn, 2);
assert.deepEqual(await S.readJSON('library/manifest.json'), {b: 2});     // giải nén deflate + bỏ "repo-main/"
assert.equal((await S.readBytes('characters/z.glb')).byteLength, 5000);
assert.equal(await S.readBytes('index.html'), null);
console.log('OK store.test');
