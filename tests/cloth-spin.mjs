// Hồi quy LỘ THÂN QUA VÁY khi xoay mạnh / đá chân (ClothGrid). Chạy: node tests/cloth-spin.mjs [thư mục js] [--quiet]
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
// ---------- chuyển động ----------
const SCEN = {
  'đứng yên': t => ({yaw: 0, p: [0, 0, 0], swing: 0, swingR: 0}),
  'xoay mạnh 11 rad/s': t => ({yaw: 11 * t, p: [0.25 * Math.sin(2 * Math.PI * 1.7 * t), 0.06 * Math.sin(2 * Math.PI * 2.8 * t), 0.2 * Math.cos(2 * Math.PI * 1.3 * t)], swing: 0, swingR: 0}),
  'xoay 6 rad/s + đá chân ±40° (1,5 Hz)': t => { const a = 0.7 * Math.sin(2 * Math.PI * 1.5 * t); return {yaw: 6 * t, p: [0.15 * Math.sin(2 * Math.PI * 1.1 * t), 0, 0.1 * Math.cos(2 * Math.PI * 0.9 * t)], swing: a, swingR: -a}; },
  'đá chân CỰC mạnh ±55° (2 Hz)': t => { const a = 0.96 * Math.sin(2 * Math.PI * 2 * t); return {yaw: 6 * t, p: [0.15 * Math.sin(2 * Math.PI * 1.1 * t), 0, 0.1 * Math.cos(2 * Math.PI * 0.9 * t)], swing: a, swingR: -a}; },
  'xoay đổi chiều đột ngột': t => ({yaw: 1.8 * Math.sin(2 * Math.PI * 1.5 * t) * 2, p: [0, 0, 0], swing: 0.5 * Math.sin(2 * Math.PI * 3 * t), swingR: -0.5 * Math.sin(2 * Math.PI * 3 * t)}),
};
const rnd = (() => { let s = 11; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; })();
const FPS = {'60 fps': () => 1 / 60, '60 fps nhiễu ±2ms': () => 1 / 60 + (rnd() - 0.5) * 0.004, '75 fps': () => 1 / 75, '120 fps': () => 1 / 120, '144 fps': () => 1 / 144, '30 fps': () => 1 / 30, '24 fps': () => 1 / 24, '24 fps nhiễu ±8ms': () => 1 / 24 + (rnd() - 0.5) * 0.016, 'rớt khung (30↔15)': (() => { let i = 0; return () => (i++ % 5 === 4 ? 2 / 30 : 1 / 30); })()};
export function run(scen, dtFn, over) {
  const {phys, center} = build(over), f = SCEN[scen];
  let t = 0, frames = 0; const agg = {waist: [0, 0], mid: [0, 0], hem: [0, 0]}; let maxDepth = 0, maxRegion = '', worstFrameFrac = 0;
  const jit = []; let prevOff = null;
  while (t < 4) {
    const dt = dtFn(); t += dt;
    const pose = f(t); setPose(pose); center.matrixWorld.copy(BODY.M);
    phys.step(dt);
    if (t > 0.6) {
      const m = measure(phys, pose.swing, pose.swingR); frames++;
      for (const k of ['waist', 'mid', 'hem']) { agg[k][0] += m[k][0]; agg[k][1] += m[k][1]; }
      if (m.maxDepth > maxDepth) { maxDepth = m.maxDepth; maxRegion = m.maxRegion; }
      worstFrameFrac = Math.max(worstFrameFrac, (m.waist[0] + m.mid[0] + m.hem[0]) / verts.length);
      // giật: thay đổi độ lệch hạt hàng gấu giữa 2 khung liên tiếp, trừ phần do chính chuyển động chuẩn (tính theo vị trí world của hạt gấu)
      const cur = []; for (let i = (M - 1) * N; i < M * N; i++) cur.push([phys.P[i].x, phys.P[i].y, phys.P[i].z]);
      if (prevOff) { let s = 0; for (let i = 0; i < N; i++) s += Math.hypot(cur[i][0] - prevOff[i][0] - 0, cur[i][1] - prevOff[i][1], cur[i][2] - prevOff[i][2]); jit.push([dt, s / N]); }
      prevOff = cur;
    }
  }
  let maxOff = 0; for (let i = N; i < N * M; i++) maxOff = Math.max(maxOff, phys.off[i].length());
  const pct = k => +(100 * agg[k][0] / Math.max(1, agg[k][1])).toFixed(2);
  return {waist: pct('waist'), mid: pct('mid'), hem: pct('hem'), worstFramePct: +(100 * worstFrameFrac).toFixed(2), maxDepthCm: +(maxDepth * 100).toFixed(1), maxRegion, endOffCm: +(maxOff * 100).toFixed(2)};
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = {};
  for (const s of Object.keys(SCEN)) for (const [fn, d] of Object.entries(FPS)) { out[s + ' | ' + fn] = run(s, d); if (!quiet) console.log((s + ' | ' + fn).padEnd(52), JSON.stringify(out[s + ' | ' + fn])); }
  globalThis.__out = out;
}
