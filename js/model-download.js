/* js/model-download.js — tải model / file trong kho về máy.
   Nhân vật đã tách mảnh (<Tên>.character.json) có 2 cách tải:
     - GLB: ghép xương + mọi mesh + animation thành 1 file (mở được bằng Blender…)
     - ZIP: giữ nguyên các mảnh, đúng cấu trúc characters/ để “Nhập ZIP” lại vào kho */
import * as K from './character-kit.js?v=st1';
import * as P from './character-pack.js';
import {makeZip} from './body-split.js';

export const safeName = s => String(s || '').replace(/[\\/:*?"<>|#%\x00-\x1f]+/g, '_').trim().replace(/^\.+/, '') || 'model';

export function saveBytes(bytes, name, type = 'application/octet-stream') {
  const u = URL.createObjectURL(new Blob([bytes], {type})), a = document.createElement('a');
  a.href = u; a.download = safeName(name);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

async function readManifest(file, read) {
  const raw = await read('characters/' + file), man = JSON.parse(new TextDecoder().decode(raw));
  if (man.format !== P.PACK_FORMAT) throw Error('File json không phải gói nhân vật.');
  return {raw, man};
}

/** Ghép gói nhân vật thành 1 file .glb. */
export async function packToGLB(file, onProgress = () => {}, read = K.fetchRepoBytes) {
  const {man} = await readManifest(file, read);
  onProgress('Đang tải ' + man.meshes.length + ' mảnh…');
  const model = await P.loadPack(man, [], async rel => read('characters/' + rel));
  if (man.animations && !model.animations.length) throw Error('không đọc được ' + man.folder + '/' + man.animations);
  onProgress('Đang ghép thành 1 file .glb…');
  const {GLTFExporter} = await import('three/addons/exporters/GLTFExporter.js');
  return new Promise((res, rej) => new GLTFExporter().parse(model, res, rej, {binary: true, onlyVisible: false, animations: model.animations}));
}

/** Đóng gói nguyên các mảnh thành ZIP. */
export async function packToZip(file, onProgress = () => {}, read = K.fetchRepoBytes) {
  const {raw, man} = await readManifest(file, read);
  const rels = man.meshes.map(m => man.folder + '/' + m.file);
  if (man.animations) rels.push(man.folder + '/' + man.animations);
  const files = [{name: 'characters/' + file, bytes: new Uint8Array(raw)}];
  for (let i = 0; i < rels.length; i++) {
    onProgress('Đang tải ' + (i + 1) + '/' + rels.length + ': ' + rels[i].split('/').pop());
    files.push({name: 'characters/' + rels[i], bytes: new Uint8Array(await read('characters/' + rels[i]))});
  }
  return makeZip(files);
}
