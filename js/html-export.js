/* 🌐 Xuất viewport hiện tại (đúng dáng, đúng góc máy) thành 1 file HTML 3D. */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const dataUrl = buf => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([buf])); });

export async function exportViewportHtml({ objects, camera, target, bg, pano, name }) {
  const hidden = [];
  objects.forEach(o => o.traverse(n => {   /* bỏ lớp viền nét (mặt sau) vì GLB sẽ tô đè lên nhân vật */
    if (n.visible && n.material && [].concat(n.material).every(m => m.side === THREE.BackSide)) { n.visible = false; hidden.push(n); }
  }));
  let glb;
  try { glb = await new GLTFExporter().parseAsync(objects, { binary: true }); }
  finally { hidden.forEach(n => { n.visible = true; }); }
  const d = JSON.stringify({ glb: await dataUrl(glb), pos: camera.position.toArray(), at: target.toArray(), fov: camera.fov, bg, pano }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cảnh 3D</title>
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{display:block}</style>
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
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
