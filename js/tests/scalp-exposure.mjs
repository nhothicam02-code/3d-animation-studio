// Hồi quy LỘ DA ĐẦU: đầu lắc + quay rất mạnh (≈ 11 rad/s), tóc là chụp cứng ôm đầu + tóc rủ. Chạy: node tests/scalp-exposure.mjs [thư mục js] [lo,hi|off]
// Đạt khi mọi khung (sau 0,25 s khởi động) có < 5% mẫu da đầu không được tóc che (bản cũ: ~34%).
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const jsDir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '../js');
const core = await import(pathToFileURL(path.join(jsDir, 'strand-core.js')).href);
const {fitStrand, makeStrand, setStiffness, resetStrand, refreshLen, substep, strandQuats, deformPoint, rootRange, STRAND_K: K} = core;
const FREE = Number(process.env.FREE || 0);   // độ thoáng vùng gốc (0 = như cũ)
const H = 1 / 60;

// ---------- hình học: đầu bán kính 9 cm (m), chụp tóc dày 1 cm + tóc rủ ----------
const R = 0.09, RH = 0.10, hair = [];
for (let th = 0; th <= 112; th += 4) for (let az = 0; az < 360; az += 6) {   // chỏm: th = góc từ đỉnh đầu
  const t = th * Math.PI / 180, a = az * Math.PI / 180;
  hair.push([RH * Math.sin(t) * Math.cos(a), RH * Math.cos(t), RH * Math.sin(t) * Math.sin(a)]);
}
for (let az = 0; az < 360; az += 6) {   // tóc rủ bob dài tới -0.2 m
  const a = az * Math.PI / 180, back = Math.max(0.3, -Math.sin(a) * 0 + 1);
  for (let y = -0.04; y > -0.2; y -= 0.01) {
    const r = RH + 0.01 * (-y / 0.2);
    hair.push([r * Math.cos(a) * Math.sin(112 * Math.PI / 180), y, r * Math.sin(a) * Math.sin(112 * Math.PI / 180) * 1]);
  }
}
const n = hair.length, flat = new Float64Array(3 * n);
hair.forEach((p, i) => { flat[3 * i] = p[0]; flat[3 * i + 1] = p[1]; flat[3 * i + 2] = p[2]; });
const fit = fitStrand(flat, n, {x: 0, y: 0, z: 0}, K, false);

// ---------- da đầu cần được che: nửa trên + sau, mẫu trên bán kính R ----------
const scalp = [];
for (let th = 5; th <= 112; th += 4) for (let az = 0; az < 360; az += 10) {
  const t = th * Math.PI / 180, a = az * Math.PI / 180;
  scalp.push([R * Math.sin(t) * Math.cos(a), R * Math.cos(t), R * Math.sin(t) * Math.sin(a)]);
}

// ---------- chuyển động đầu: lắc + quay mạnh (hệ thế giới, mét) ----------
function headMat(t) {
  if (process.env.STILL) return {R: [[1,0,0],[0,1,0],[0,0,1]], p: [0,0,0]};
  const yaw = 1.1 * Math.sin(2 * Math.PI * 1.6 * t), pitch = 0.45 * Math.sin(2 * Math.PI * 2.3 * t + 1), roll = 0.35 * Math.sin(2 * Math.PI * 1.9 * t + 2);
  const px = 0.25 * Math.sin(2 * Math.PI * 1.7 * t), py = 0.12 * Math.sin(2 * Math.PI * 2.8 * t), pz = 0.2 * Math.cos(2 * Math.PI * 1.3 * t);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry * Rx * Rz
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]], Rz = [[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]];
  const mul = (A, B) => A.map((r, i) => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return {R: mul(mul(Ry, Rx), Rz), p: [px, py, pz]};
}
const apply = (M, v) => [M.R[0][0] * v[0] + M.R[0][1] * v[1] + M.R[0][2] * v[2] + M.p[0], M.R[1][0] * v[0] + M.R[1][1] * v[1] + M.R[1][2] * v[2] + M.p[1], M.R[2][0] * v[0] + M.R[2][1] * v[1] + M.R[2][2] * v[2] + M.p[2]];
const applyInv = (M, w) => { const d = [w[0] - M.p[0], w[1] - M.p[1], w[2] - M.p[2]]; return [0, 1, 2].map(j => M.R[0][j] * d[0] + M.R[1][j] * d[1] + M.R[2][j] * d[2]); };

// ---------- chạy ----------
const params = {stiff: 0.3, weight: 1, drag: 0.06, reach: 0.5};
const S = makeStrand(K); setStiffness(S, params.stiff, FREE);
const cur = new Float64Array(3 * K), quats = new Float64Array(4 * K), o = {g: 9.8 * params.weight * 0.6 * H * H, drag: params.drag, reach: params.reach, hit: null, sway: null, free: FREE};
let M = headMat(0);
for (let i = 0; i < K; i++) { const w = apply(M, [fit.rest[3 * i], fit.rest[3 * i + 1], fit.rest[3 * i + 2]]); S.T.set(w, 3 * i); }
resetStrand(S);
const COVER = 0.025;   // da đầu coi là lộ nếu không có đỉnh tóc nào trong 2,5 cm
let worstFrac = 0, sumFrac = 0, frames = 0, worstT = 0, worstSlip = 0;
const HOLD = process.argv[3] === undefined ? undefined : (process.argv[3] === "off" ? null : process.argv[3].split(",").map(Number));
const HOLD2 = HOLD === undefined ? rootRange(FREE) : HOLD;
for (let f = 1; f <= 240; f++) {
  const t = f * H; M = headMat(t);
  for (let i = 0; i < K; i++) { const w = apply(M, [fit.rest[3 * i], fit.rest[3 * i + 1], fit.rest[3 * i + 2]]); S.T.set(w, 3 * i); }
  refreshLen(S); substep(S, o);
  // cur = vị trí hạt trong hệ đầu (center)
  for (let i = 0; i < K; i++) { const l = applyInv(M, [S.P[3 * i], S.P[3 * i + 1], S.P[3 * i + 2]]); cur.set(l, 3 * i); }
  strandQuats(fit.rest, cur, K, quats, FREE);
  const def = hair.map(p => deformPoint(fit, cur, quats, K, p, [0, 0, 0], HOLD2));
  // phần da đầu (hệ đầu) không được che
  let bare = 0;
  for (const s of scalp) {
    let ok = false;
    for (const d of def) { const dx = d[0] - s[0], dy = d[1] - s[1], dz = d[2] - s[2]; if (dx * dx + dy * dy + dz * dz < COVER * COVER) { ok = true; break; } }
    if (!ok) bare++;
  }
  const frac = bare / scalp.length; if (f <= 15) continue; sumFrac += frac; frames++;
  if (frac > worstFrac) { worstFrac = frac; worstT = t; }
  // độ trượt tối đa của đỉnh chỏm (u nhỏ) so với đi cứng theo đầu
  for (let i = 0; i < n; i++) { const p = hair[i]; if (p[1] < 0.02) continue; const d = def[i], s = Math.hypot(d[0] - p[0], d[1] - p[1], d[2] - p[2]); if (s > worstSlip) worstSlip = s; }
}
console.log(JSON.stringify({scalpSamples: scalp.length, worstBareFrac: +worstFrac.toFixed(3), meanBareFrac: +(sumFrac / frames).toFixed(3), worstAtT: +worstT.toFixed(2), maxCrownSlipCm: +(worstSlip * 100).toFixed(2)}));
import assert from 'node:assert/strict';
if (!process.argv[2]) { assert.ok(worstFrac < (FREE > 0 ? 0.12 : 0.05), 'lộ da đầu quá nhiều: ' + (worstFrac * 100).toFixed(1) + '%'); console.log('scalp-exposure: đạt'); }
