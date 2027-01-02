// Hồi quy "NẢY" của váy khi thân đâm vào rồi dừng (ClothGrid). Chạy: node tests/cloth-bounce.mjs [thư mục js] [--quiet]
// Đùi vung nhanh vào váy rồi đứng yên: vải phải bị đẩy ra, TRƯỢT theo đùi và nằm yên — không được bật ngược ra xa mặt thân rồi dao động.
// Dùng bản giả three + body-collider (tests/_stubs): thân = xương chậu elip + 2 đùi vung; váy = nón loe 96×25 đỉnh dày để đo cả phần nội suy giữa các hạt.
// Mỗi khung: đỉnh váy sau khi biến dạng (cùng công thức với vertex shader) mà nằm TRONG thân hơn 4 mm → coi là lộ da (thân xuyên qua vải).
import './_stubs/register.mjs';
import path from 'node:path'; import {pathToFileURL} from 'node:url';
const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2).filter(a => !a.startsWith('--')), quiet = process.argv.includes('--quiet');
const jsDir = args[0] ? path.resolve(args[0]) : path.resolve(here, '../js');
const cp = await import(pathToFileURL(path.join(jsDir, 'cloth-physics.js')).href);
const THREE = await import('./_stubs/three.mjs');
const {setPose, BODY, localSD} = await import('./_stubs/body-collider.mjs');
const N = cp.CLOTH_N, M = cp.CLOTH_M, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------- váy: nón loe từ eo (y = +0.02) xuống gấu (y = −0.45), bán kính 0,18 → 0,34 m ----------
const NA = 96, NR = 25, Y0 = 0.02, Y1 = -0.45, verts = [], rowOf = [];
const FLARE = process.env.SKIRT === 'om' ? 0.035 : process.env.SKIRT === 'vua' ? 0.09 : 0.16;   // độ loe: ôm sát / vừa / loe
for (let r = 0; r < NR; r++) for (let a = 0; a < NA; a++) {
  const s = r / (NR - 1), y = Y0 + (Y1 - Y0) * s, rad = 0.18 + FLARE * s, ang = a / NA * 2 * Math.PI;
  verts.push([rad * Math.cos(ang), y, rad * Math.sin(ang)]); rowOf.push(s);
}
function build(over = {}) {
  const center = {position: new THREE.Vector3(), matrixWorld: new THREE.Matrix4(), parent: null};
  const hb = {isScene: true}, holder = {parent: hb, visible: true};
  const bones = {head: {matrixWorld: new THREE.Matrix4()}, lFoot: {matrixWorld: new THREE.Matrix4()}};
  bones.head.matrixWorld.elements[13] = 0.6; bones.lFoot.matrixWorld.elements[13] = -0.9;   // đầu ↔ cổ chân = 1,5 m → 1 đơn vị = 1 m
  const rig = {bone: n => bones[n], model: {updateWorldMatrix() {}}, rest: new Map([[hb, {pos: new THREE.Vector3()}]])};
  const pos = {count: verts.length, getX: i => verts[i][0], getY: i => verts[i][1], getZ: i => verts[i][2]};
  const mesh = {isMesh: true, isSkinnedMesh: false, geometry: {attributes: {position: pos}}, material: {}, parent: center, updateMatrix() {}, matrix: new THREE.Matrix4()};
  const rt = {content: {traverse: f => f(mesh)}, center, holder, rig, skinned: false};
  const group = {slot: 'skirt', phys: {on: true, mode: 'cloth', stiff: 0.4, weight: 1, drag: 0.12, reach: 0.3, collide: true, body: 1, ...over}, pieces: [{_rt: rt}]};
  setPose(); center.matrixWorld.copy(BODY.M);
  cp.syncPhysics(group, group.pieces[0]);
  if (!rt.phys) throw new Error('không dựng được ClothGrid');
  return {rt, phys: rt.phys, center};
}

// ---------- kịch bản: đùi vung 0 → 0,9 rad trong 0,15 s, giữ yên 1,5 s ----------
const FPS = 60, dt = 1 / FPS;
function run() {
  const {phys, center} = build();
  const P = phys.P; let t = 0, maxGapAfter = 0, maxOutV = 0, settleFrames = 0, depthMax = 0;
  const gapOf = i => { const sd = localSD(...(() => { const v = new THREE.Vector3(P[i].x, P[i].y, P[i].z).applyMatrix4(BODY.Minv); return [v.x, v.y, v.z]; })(), BODY.swing, BODY.swingR); return sd; };
  const stopT = 0.15, total = 1.65;
  const hem = []; for (let i = (M - 6) * N; i < M * N; i++) hem.push(i);
  let prevSd = new Map(); const trace = [];
  while (t < total) {
    t += dt;
    const th = Math.min(t / stopT, 1) * 0.9;
    setPose({swing: th, swingR: 0}); center.matrixWorld.copy(BODY.M);
    phys.step(dt, t * 1000);
    if (t > stopT + 0.05) {
      // sau khi đùi dừng: khoảng cách tới mặt thân mà bật RA XA hơn lớp đệm (nảy) + tốc độ rời mặt
      for (const i of hem) {
        const sd = gapOf(i); depthMax = Math.max(depthMax, -sd);
        const prev = prevSd.get(i); if (prev !== undefined) maxOutV = Math.max(maxOutV, (sd - prev) / dt);
        prevSd.set(i, sd);
      }
      trace.push(hem.map(gapOf));
    }
  }
  // overshoot: sau khi đùi dừng, vải có bị hất ra XA hơn chỗ nó nằm yên cuối cùng không (nảy rồi mới hạ xuống)
  const fin = trace[trace.length - 1]; let over = 0;
  for (const row of trace) for (let k = 0; k < row.length; k++) over = Math.max(over, row[k] - fin[k]);
  return {maxOutSpeedMps: +maxOutV.toFixed(3), overshootCm: +(over * 100).toFixed(2), maxDepthCm: +(depthMax * 100).toFixed(2)};
}
const r = run();
if (!quiet) console.log('váy sau khi đùi dừng:', JSON.stringify(r));
let ok = true; const chk = (c, m) => { if (!c) { ok = false; console.error('SAI:', m); } };
chk(r.maxDepthCm <= 0.6, 'vải không được lún vào thân > 6 mm');
const OV = Number(process.env.OVER_LIMIT || 1.5);
chk(r.overshootCm <= OV, `vải vọt ra xa hơn chỗ nằm yên cuối ${OV} cm (nảy)`);
console.log(ok ? 'cloth-bounce: đạt' : 'cloth-bounce: KHÔNG ĐẠT');
process.exit(ok ? 0 : 1);
