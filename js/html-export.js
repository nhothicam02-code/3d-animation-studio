/* 🌐 Xuất viewport hiện tại (đúng dáng, đúng góc máy) thành 1 file HTML 3D. */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const dataUrl = buf => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([buf])); });

export async function exportViewportHtml({ objects, camera, target, bg, pano, name }) {
  const hidden = [];
  objects.forEach(o => o.traverse(n => {   /* bỏ lớp viền nét (mặt sau) vì GLB sẽ tô đè lên nhân vật */
    if (n.visible && n.material && [].concat(n.material).every(m => m.side === THREE.BackSide)) { n.visible = false; hidden.push(n); }
  }));
  /* ảnh đặc → JPEG; ảnh cần trong suốt giữ PNG */
  const tex = new Map();
  objects.forEach(o => o.traverse(n => [].concat(n.material || []).forEach(m => {
    const alpha = m.transparent || m.alphaTest > 0 || !!m.alphaMap;
    Object.values(m).forEach(v => { if (v?.isTexture) tex.set(v, tex.get(v) || alpha); });
  })));
  const oldUD = [...tex].map(([t, alpha]) => { const u = t.userData; t.userData = { ...u, mimeType: alpha ? 'image/png' : 'image/jpeg' }; return [t, u]; });
  let glb;
  try { glb = await new GLTFExporter().parseAsync(objects, { binary: true, maxTextureSize: 512 }); }
  finally { hidden.forEach(n => { n.visible = true; }); oldUD.forEach(([t, u]) => { t.userData = u; }); }
  if (pano) { const img = new Image(); img.src = pano; await img.decode(); const c = document.createElement('canvas'); c.width = Math.min(2048, img.width); c.height = Math.round(c.width * img.height / img.width); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); pano = c.toDataURL('image/jpeg', .72); }
  const d = JSON.stringify({ glb: await dataUrl(glb), pos: camera.position.toArray(), at: target.toArray(), fov: camera.fov, bg, pano }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cảnh 3D</title>
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{display:block;touch-action:none}</style>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const D=${d};
const R=new THREE.WebGLRenderer({antialias:true});R.setPixelRatio(devicePixelRatio);document.body.appendChild(R.domElement);
const S=new THREE.Scene();S.background=new THREE.Color(D.bg);
if(D.pano)new THREE.TextureLoader().load(D.pano,t=>{t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;S.background=t});
const sun=new THREE.DirectionalLight(0xffffff,1.8);sun.position.set(2,5,4);S.add(new THREE.HemisphereLight(0xffffff,0x666666,1.8),sun);
const C=new THREE.PerspectiveCamera(D.fov,1,.05,500);C.position.fromArray(D.pos);
const O=new OrbitControls(C,R.domElement);O.target.fromArray(D.at);O.update();
new GLTFLoader().load(D.glb,g=>S.add(g.scene));
const fit=()=>{R.setSize(innerWidth,innerHeight);C.aspect=innerWidth/innerHeight;C.updateProjectionMatrix()};onresize=fit;fit();
R.setAnimationLoop(()=>R.render(S,C));
</script></html>`;
  showSave(new File([html], name, { type: 'text/html' }));
}

/* Người dùng tự bấm nút → trình duyệt điện thoại mới chịu lưu/chia sẻ */
function showSave(file) {
  const url = URL.createObjectURL(file);
  const box = document.createElement('dialog');
  box.style.cssText = 'padding:16px;border:0;border-radius:12px;background:#222;color:#fff;width:min(280px,90vw)';
  const css = 'display:block;box-sizing:border-box;width:100%;margin-top:10px;padding:12px;border:0;border-radius:8px;background:#444;color:#fff;font:16px sans-serif;text-align:center;text-decoration:none';
  const add = (tag, text) => { const e = document.createElement(tag); e.textContent = text; e.style.cssText = css; box.appendChild(e); return e; };
  box.append('File ' + file.name + ' đã sẵn sàng (' + (file.size / 1048576).toFixed(1) + ' MB)');
  const a = add('a', '⬇ Tải về'); a.href = url; a.download = file.name;
  if (navigator.canShare?.({ files: [file] })) {
    add('button', '📤 Lưu / Chia sẻ').onclick = () => navigator.share({ files: [file] })
      .catch(e => { if (e.name !== 'AbortError') alert('Không chia sẻ được, hãy bấm "Tải về".'); });
  }
  add('button', 'Đóng').onclick = () => box.close();
  box.onclose = () => { box.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  document.body.appendChild(box);
  box.showModal();
}
