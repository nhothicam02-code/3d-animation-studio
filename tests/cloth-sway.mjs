// Kiểm thử thanh trượt VẪY (sway) cho váy / áo / phụ kiện (ClothGrid). Chạy: node tests/cloth-sway.mjs [thư mục js]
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
// JS bản của clothDisp (vertex shader): trả độ lệch trong không gian center
const _o = {x: 0, y: 0, z: 0};
function disp(g, U, off) {
  const gr = U.uGrid.value, cx = gr.x, cz = gr.y, yMin = gr.z, yMax = gr.w;
  const h = clamp((yMax - g[1]) / Math.max(yMax - yMin, 1e-5), 0, 1), rf = h * (M - 1), r0 = Math.min(Math.floor(rf), M - 2), fr = rf - r0;
  const cf = (Math.atan2(g[2] - cz, g[0] - cx) + Math.PI) / (2 * Math.PI) * N, c0f = Math.floor(cf), fc = cf - c0f, c0 = ((c0f % N) + N) % N, c1 = (c0 + 1) % N;
  const mix = (a, b, t) => a + (b - a) * t;
  for (const k of ['x', 'y', 'z']) {
    const a = mix(off[r0 * N + c0][k], off[r0 * N + c1][k], fc), b = mix(off[(r0 + 1) * N + c0][k], off[(r0 + 1) * N + c1][k], fc);
    _o[k] = mix(a, b, fr);
  }
  return _o;
}
const THRESH = -0.004;
function measure(phys, thL, thR) {
  const U = phys.U, off = phys.off, res = {waist: [0, 0], mid: [0, 0], hem: [0, 0], maxDepth: 0, maxRegion: ''};
  for (let i = 0; i < verts.length; i++) {
    const g = verts[i], d = disp(g, U, off), sd = localSD(g[0] + d.x, g[1] + d.y, g[2] + d.z, thL, thR), s = rowOf[i], reg = s < 0.25 ? 'waist' : s > 0.75 ? 'hem' : 'mid';
    res[reg][1]++; if (sd < THRESH) { res[reg][0]++; if (-sd > res.maxDepth) { res.maxDepth = -sd; res.maxRegion = reg; } }
  }
  return res;
}

function sim(sway, dtv = 1 / 60) {
  const {phys, center} = build({sway});
  let t = 0, maxOff = 0, minOff = Infinity, maxDepth = 0, rms = 0, cnt = 0, hemOff = 0;
  while (t < 6) {
    t += dtv; setPose({yaw: 0, p: [0, 0, 0], swing: 0, swingR: 0}); center.matrixWorld.copy(BODY.M); phys.step(dtv);
    if (t > 1) {
      let m = 0; for (let i = N; i < N * M; i++) { const o = phys.off[i]; m = Math.max(m, Math.hypot(o.x, o.y, o.z)); }
      maxOff = Math.max(maxOff, m); minOff = Math.min(minOff, m); rms += m * m; cnt++;
      const r = measure(phys, 0, 0); maxDepth = Math.max(maxDepth, r.maxDepth);
    }
  }
  return {maxOffCm: +(maxOff * 100).toFixed(2), minOffCm: +(minOff * 100).toFixed(2), rmsCm: +(Math.sqrt(rms / cnt) * 100).toFixed(2), maxDepthCm: +(maxDepth * 100).toFixed(2)};
}
const fails = [];
const base = sim(0), lo = sim(0.3), hi = sim(1), hi30 = sim(1, 1 / 30);
console.log('sway 0   ', JSON.stringify(base)); console.log('sway 0.3 ', JSON.stringify(lo)); console.log('sway 1   ', JSON.stringify(hi)); console.log('sway 1 @30fps', JSON.stringify(hi30));
if (base.maxOffCm - base.minOffCm > 0.05) fails.push('sway = 0 mà vải vẫn dao động ' + (base.maxOffCm - base.minOffCm).toFixed(2) + ' cm (độ võng tĩnh do trọng lực thì được)');
if (!(lo.rmsCm > base.rmsCm + 0.2)) fails.push('sway 0,3 không tạo chuyển động');
if (!(hi.rmsCm > lo.rmsCm)) fails.push('sway lớn hơn phải vẫy mạnh hơn');
if (hi.maxOffCm > 0.3 * 100 * 1.001) fails.push('vẫy vượt biên độ reach: ' + hi.maxOffCm + ' cm');
if (hi.maxDepthCm > 0.4 || hi30.maxDepthCm > 0.4) fails.push('vải xuyên thân khi vẫy');
if (!(hi.maxOffCm - hi.minOffCm > 0.5)) fails.push('vải không dao động (chỉ lệch tĩnh)');
if (fails.length) { console.error('cloth-sway: THẤT BẠI\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('cloth-sway: đạt');
