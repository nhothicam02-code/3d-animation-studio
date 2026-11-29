// Chạy: node tests/frame-jitter.mjs. Đạt khi: 30/60 fps cho kết quả y hệt cách cũ (xuất video không đổi) và 24 fps ít giật hơn ≥ 15%.
// So sánh độ giật của tóc khi tốc độ khung hình không đúng 60 Hz: bộ cộng dồn bước cố định (CŨ) vs chia đều thời gian khung (MỚI)
import path from 'node:path'; import {pathToFileURL} from 'node:url';
const core = await import(pathToFileURL(process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '../js/strand-core.js')).href);
const {makeStrand, setStiffness, resetStrand, refreshLen, substep, STRAND_K: K} = core, H = 1 / 60;
const rest = Array.from({length: K}, (_, i) => [0, -0.04 * i, 0]);
const head = t => [0.30 * Math.sin(2 * Math.PI * 0.8 * t) + 0.10 * Math.sin(2 * Math.PI * 1.9 * t), 0.06 * Math.sin(2 * Math.PI * 1.3 * t), 0.15 * Math.cos(2 * Math.PI * 0.6 * t)];
function setT(S, t) { const h = head(t); for (let i = 0; i < K; i++) { S.T[3 * i] = rest[i][0] + h[0]; S.T[3 * i + 1] = rest[i][1] + h[1]; S.T[3 * i + 2] = rest[i][2] + h[2]; } refreshLen(S); }
const mk = () => { const S = makeStrand(K); setStiffness(S, 0.3); setT(S, 0); resetStrand(S); return S; };
const O = {g: 9.8 * 0.6 / 3600, drag: 0.06, reach: 0.5, hit: null, sway: null};
const tip = S => [S.P[3 * (K - 1)], S.P[3 * (K - 1) + 1], S.P[3 * (K - 1) + 2]];
// chân lý: chạy mịn 1/480 s
const ref = []; { const S = mk(); const hh = 1 / 480; let lastH = H; for (let t = hh; t < 6; t += hh) { setT(S, t); substep(S, {...O, dt: hh / H, vr: hh / lastH}); lastH = hh; ref.push(tip(S)); } }
const refAt = t => { const f = t * 480 - 1, i = Math.max(0, Math.min(ref.length - 2, Math.floor(f))), a = f - i; return ref[i].map((v, j) => v + (ref[i + 1][j] - v) * a); };
function run(mode, dts) {
  const S = mk(); let t = 0, acc = 0, lastH = H; const err = [], tp = [];
  for (const dt of dts) {
    t += dt; setT(S, t);
    if (mode === 'old') { acc += dt; const n = Math.min(4, Math.floor(acc / H)); acc = n === 4 ? 0 : acc - n * H; for (let k = 0; k < n; k++) substep(S, O); }
    else { const n = Math.min(6, Math.max(1, Math.ceil(dt / H - 1e-6))), h = dt / n; for (let k = 0; k < n; k++) { substep(S, {...O, dt: h / H, vr: h / lastH}); lastH = h; } }
    const a = tip(S), b = refAt(t); tp.push(a); err.push(a.map((v, j) => v - b[j]));
  }
  const rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const e = err.map(v => Math.hypot(...v)), de = err.slice(1).map((v, i) => Math.hypot(v[0] - err[i][0], v[1] - err[i][1], v[2] - err[i][2]));
  // giật = gia tốc đoạn nhịp của chính quỹ đạo ngọn (so với chân lý lấy mẫu cùng thời điểm)
  return {rmsErrCm: +(rms(e) * 100).toFixed(2), frameToFrameJitterCm: +(rms(de) * 100).toFixed(2), maxErrCm: +(Math.max(...e) * 100).toFixed(2)};
}
const rnd = (() => { let s = 7; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; })();
const N = 140;
const cases = {'60fps đều': Array(N * 2).fill(1 / 60), '30fps đều': Array(N).fill(1 / 30), '24fps đều (41,7 ms)': Array(N).fill(1 / 24), '24fps, nhiễu ±8 ms': Array.from({length: N}, () => 1 / 24 + (rnd() - 0.5) * 0.016), 'như video: 24fps + rớt khung mỗi ~5': Array.from({length: N}, (_, i) => (i % 5 === 4 ? 2 / 30 : 1 / 30) + (rnd() - 0.5) * 0.004)};
import assert from 'node:assert/strict';
const res = {};
for (const [n, d] of Object.entries(cases)) { res[n] = [run('old', d), run('new', d)]; }
for (const [n, d] of Object.entries(cases)) console.log(n.padEnd(40), 'CŨ', JSON.stringify(run('old', d)), ' MỚI', JSON.stringify(run('new', d)));
if (!process.argv[2]) {
  for (const k of ['60fps đều', '30fps đều']) assert.deepEqual(res[k][0], res[k][1], k + ': phải y hệt cách cũ');
  for (const k of ['24fps đều (41,7 ms)', '24fps, nhiễu ±8 ms']) assert.ok(res[k][1].frameToFrameJitterCm < 0.85 * res[k][0].frameToFrameJitterCm, k + ' phải mượt hơn ≥ 15%');
  console.log('frame-jitter: đạt');
}
