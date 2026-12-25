// Viền vàng ôm theo dáng đối tượng đang chọn: vẽ mặt nạ rồi phủ mép của mặt nạ lên khung hình.
import * as THREE from 'three';
const LAYER = 30;
let rt, quad, qScene, qCam, size;
const mats = new Map();
function maskMat(m) {
  let k = mats.get(m.uuid);
  if (!k) { k = new THREE.MeshBasicMaterial({map: m.map || null, alphaMap: m.alphaMap || null, alphaTest: (m.transparent || m.alphaTest) ? .3 : 0, side: m.side}); mats.set(m.uuid, k); }
  return k;
}
function init() {
  size = new THREE.Vector2();
  rt = new THREE.WebGLRenderTarget(1, 1);
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: {tm: {value: rt.texture}, px: {value: new THREE.Vector2()}},
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tm;uniform vec2 px;varying vec2 v;
      float ring(float r){float a=0.;for(int i=0;i<16;i++){float t=float(i)*.3927;a=max(a,texture2D(tm,v+vec2(cos(t),sin(t))*px*r).a);}return a;}
      void main(){float c=texture2D(tm,v).a;if(c>.5)discard;
      float e=max(ring(1.2),ring(2.4)),g=ring(5.);
      float a=max(e,g*.35);if(a<.01)discard;gl_FragColor=vec4(1.,.8,.16,a);}`
  }));
  quad.frustumCulled = false;
  qScene = new THREE.Scene(); qScene.add(quad); qCam = new THREE.Camera();
}
/** Gọi ngay sau khi vẽ cảnh. root = nhóm 3D của đối tượng đang chọn. */
export function drawOutline(renderer, scene, camera, root) {
  if (!root || !root.visible) return;
  if (!rt) init();
  const swapped = [];
  root.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    o.layers.enable(LAYER); swapped.push([o, o.material]);
    o.material = Array.isArray(o.material) ? o.material.map(maskMat) : maskMat(o.material);
  });
  if (!swapped.length) return;
  renderer.getDrawingBufferSize(size);
  if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
  const ratio = renderer.getPixelRatio();
  quad.material.uniforms.px.value.set(ratio / size.x, ratio / size.y);
  const old = {rt: renderer.getRenderTarget(), col: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), auto: renderer.autoClear, sh: renderer.shadowMap.autoUpdate, mask: camera.layers.mask, bg: scene.background};
  try {
    scene.background = null; renderer.shadowMap.autoUpdate = false; camera.layers.set(LAYER);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.autoClear = false; renderer.render(qScene, qCam);
  } finally {
    for (const [o, m] of swapped) { o.material = m; o.layers.disable(LAYER); }
    camera.layers.mask = old.mask; scene.background = old.bg; renderer.shadowMap.autoUpdate = old.sh;
    renderer.autoClear = old.auto; renderer.setClearColor(old.col, old.a); renderer.setRenderTarget(old.rt);
  }
}
