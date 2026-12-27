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
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{display:block;touch-action:none}#bar{position:fixed;left:8px;right:8px;bottom:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;font:14px sans-serif;color:#fff;text-shadow:0 0 3px #000}button{padding:10px 14px}</style>
<div id="bar"><button id="rl">⟲</button><button id="rr">⟳</button><button id="sv">💾 Lưu bố cục</button><span id="nm">Kéo nhân vật để di chuyển</span></div>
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
const chars=[];new GLTFLoader().load(D.glb,g=>{S.add(g.scene);g.scene.traverse(n=>{if(n.userData.cid)chars.push(n)})});
const ray=new THREE.Raycaster(),m=new THREE.Vector2(),pl=new THREE.Plane(),hit=new THREE.Vector3(),off=new THREE.Vector3();let sel=null,drag=false;
const cast=e=>{m.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);ray.setFromCamera(m,C)};
R.domElement.addEventListener('pointerdown',e=>{cast(e);const h=ray.intersectObjects(chars,true)[0];if(!h)return;let o=h.object;while(o&&!o.userData.cid)o=o.parent;sel=o;drag=true;O.enabled=false;pl.set(new THREE.Vector3(0,1,0),-h.point.y);off.set(o.position.x-h.point.x,0,o.position.z-h.point.z);nm.textContent=o.userData.cname},true);
addEventListener('pointermove',e=>{if(!drag)return;cast(e);if(ray.ray.intersectPlane(pl,hit)){sel.position.x=hit.x+off.x;sel.position.z=hit.z+off.z}});
const end=()=>{drag=false;O.enabled=true};addEventListener('pointerup',end);addEventListener('pointercancel',end);
const turn=d=>{if(sel)sel.rotateOnWorldAxis(new THREE.Vector3(0,1,0),d*Math.PI/12)};rl.onclick=()=>turn(1);rr.onclick=()=>turn(-1);
sv.onclick=()=>{const r=v=>Math.round(v*100)/100,list=chars.map(o=>({id:o.userData.cid,x:r(o.position.x),z:r(o.position.z),rot:Math.round(new THREE.Euler().setFromQuaternion(o.quaternion,'YXZ').y*180/Math.PI)}));
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({type:'3dis-layout',chars:list})],{type:'application/json'}));a.download='bo-cuc.json';a.click()};
const fit=()=>{R.setSize(innerWidth,innerHeight);C.aspect=innerWidth/innerHeight;C.updateProjectionMatrix()};onresize=fit;fit();
R.setAnimationLoop(()=>R.render(S,C));
</script></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
