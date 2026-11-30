// Chạy: node tests/hair-contact.mjs [--quiet]
// So sánh va chạm tóc ↔ mặt áo / vai: CŨ (chiếu vị trí ra mặt, Verlet tự hiểu vận tốc) vs MỚI (contactResolve: giảm tốc trước khi chạm + dội ngược êm).
// Mặt = hình cầu (vai) bán kính 8 cm; gốc tóc vung ngang qua lại làm tóc đập vào mặt. Đạt khi MỚI: (1) không lún quá 3 mm, (2) không bật giật hơn CŨ,
// (3) nằm sát mặt dưới trọng lực thì đứng yên hơn CŨ, (4) thật sự dội ngược (có vận tốc hướng ra sau khi chạm mạnh).
import {STRAND_K as K, makeStrand, setStiffness, resetStrand, refreshLen, substep, strandRods, contactResolve, CONTACT_DEFAULT} from '../js/strand-core.js';

const quiet = process.argv.includes('--quiet'), H = 1 / 60, REQ = 0.015;
const SPH = {c: [0.14, -0.22, 0], r: 0.08};
const rest = Array.from({length: K}, (_, i) => [0, -0.04 * i, 0]);
const sd = (x, y, z) => { const dx = x - SPH.c[0], dy = y - SPH.c[1], dz = z - SPH.c[2], l = Math.hypot(dx, dy, dz) || 1e-9; return {d: l - SPH.r, n: [dx / l, dy / l, dz / l]}; };

function makeHit(mode, opt) {
  const v = [0, 0, 0], out = [0, 0, 0];
  return (S, i) => {
    const P = S.P, Q = S.Q, o = 3 * i, {d, n} = sd(P[o], P[o + 1], P[o + 2]);
    if (i < 3) return;
    if (mode === 'old') {   // như pushVec cũ: đẩy ra tới REQ, tối đa 3 cm / lần, không đụng tới vận tốc
      if (d < REQ) { const k = Math.min(REQ - d, 0.03); P[o] += n[0] * k; P[o + 1] += n[1] * k; P[o + 2] += n[2] * k; }
      return;
    }
    v[0] = P[o] - Q[o]; v[1] = P[o + 1] - Q[o + 1]; v[2] = P[o + 2] - Q[o + 2];
    const k = contactResolve(v, n, d, REQ, opt, out);
    if (k >= 0) { if (k > 0) { P[o] += n[0] * k; P[o + 1] += n[1] * k; P[o + 2] += n[2] * k; } Q[o] = P[o] - out[0]; Q[o + 1] = P[o + 1] - out[1]; Q[o + 2] = P[o + 2] - out[2]; }
  };
}

function run(mode, rootX, secs, bounce = 0.35) {
  const opt = {...CONTACT_DEFAULT, bounce, restV: 0.0004, ...JSON.parse(process.env.OPT || '{}')};
  const S = makeStrand(K); setStiffness(S, 0.3);
  const setT = t => { const x = rootX(t); for (let i = 0; i < K; i++) { S.T[3 * i] = rest[i][0] + x; S.T[3 * i + 1] = rest[i][1]; S.T[3 * i + 2] = rest[i][2]; } refreshLen(S); };
  setT(0); resetStrand(S);
  const hit = makeHit(mode, opt), O = {g: 9.8 * 0.6 * H * H, drag: 0.06, reach: 0.5, hit, sway: null};
  const frames = Math.round(secs / H), hist = [];
  let maxPen = 0, maxOut = 0, maxIn = 0, contactFrames = 0;
  for (let f = 0; f < frames; f++) {
    setT(f * H); substep(S, O);
    if (mode !== 'old') { for (let it = 0; it < 2; it++) { strandRods(S, 2); for (let i = 3; i < K; i++) hit(S, i); } }   // lượt giải cuối khung (như hardResolve)
    let touch = false;
    for (let i = 3; i < K; i++) { const {d, n} = sd(S.P[3 * i], S.P[3 * i + 1], S.P[3 * i + 2]); if (REQ - d > maxPen) maxPen = REQ - d; if (d < REQ + 0.002) touch = true;
      const vn = (S.P[3 * i] - S.Q[3 * i]) * n[0] + (S.P[3 * i + 1] - S.Q[3 * i + 1]) * n[1] + (S.P[3 * i + 2] - S.Q[3 * i + 2]) * n[2]; if (d < REQ + 0.002 && vn > maxOut) maxOut = vn; if (d < REQ + 0.02 && -vn > maxIn) maxIn = -vn; }
    if (touch) contactFrames++;
    hist.push(Array.from(S.P));
  }
  // độ giật: |gia tốc| (sai phân bậc 2) của các hạt ngọn; đo cả jerk (sai phân bậc 3)
  let acc2 = 0, accMax = 0, n = 0, jerkMax = 0;
  for (let f = 3; f < frames; f++) for (let i = 4; i < K; i++) {
    const b = 3 * i; let a = 0, a1 = 0;
    for (let j = 0; j < 3; j++) { const d2 = hist[f][b + j] - 2 * hist[f - 1][b + j] + hist[f - 2][b + j], d2p = hist[f - 1][b + j] - 2 * hist[f - 2][b + j] + hist[f - 3][b + j]; a += d2 * d2; a1 += (d2 - d2p) * (d2 - d2p); }
    a = Math.sqrt(a); a1 = Math.sqrt(a1); acc2 += a * a; n++; if (a > accMax) accMax = a; if (a1 > jerkMax) jerkMax = a1;
  }
  // rung khi nằm yên: dịch chuyển mỗi khung của các hạt ở nửa sau
  let mv = 0, mn = 0; for (let f = Math.round(frames * 0.5); f < frames; f++) for (let i = 4; i < K; i++) { const b = 3 * i; mv += Math.hypot(hist[f][b] - hist[f - 1][b], hist[f][b + 1] - hist[f - 1][b + 1], hist[f][b + 2] - hist[f - 1][b + 2]) ** 2; mn++; }
  return {maxPenMm: +(maxPen * 1000).toFixed(2), contactFrames, accRmsMm: +(Math.sqrt(acc2 / n) * 1000).toFixed(2), accMaxMm: +(accMax * 1000).toFixed(2), jerkMaxMm: +(jerkMax * 1000).toFixed(2), inSpeedMmPerFrame: +(maxIn * 1000).toFixed(2), outSpeedMmPerFrame: +(maxOut * 1000).toFixed(2), outOverIn: +(maxOut / (maxIn || 1)).toFixed(2), lateMoveRmsMm: +(Math.sqrt(mv / mn) * 1000).toFixed(3)};
}

const swing = t => 0.12 * Math.sin(2 * Math.PI * 0.8 * t) + 0.04;       // vung ngang vào mặt rồi ra
const fast = t => 0.16 * Math.sin(2 * Math.PI * 2.2 * t) + 0.04;        // vung nhanh (khung thưa / vai hất tóc)
const lean = () => 0.10;                                                  // gốc đứng yên nhưng lò xo kéo tóc vào mặt → tóc nằm sát mặt dưới trọng lực
const cases = [['vung vừa', swing, 8], ['vung nhanh', fast, 8], ['nằm sát mặt', lean, 8]];
let ok = true; const res = {};
for (const [name, fn, secs] of cases) {
  const a = run('old', fn, secs), b = run('new', fn, secs);
  res[name] = {a, b};
  if (!quiet) console.log(name.padEnd(12), '\n  CŨ  ', JSON.stringify(a), '\n  MỚI ', JSON.stringify(b));
}
const chk = (c, m) => { if (!c) { ok = false; console.log('✗', m); } };
for (const [name, {a, b}] of Object.entries(res)) {
  chk(b.maxPenMm <= 1, `${name}: MỚI vẫn lún ${b.maxPenMm} mm (> 1 mm)`);
  if (name !== 'nằm sát mặt') chk(b.outOverIn <= 1, `${name}: MỚI hất ra nhanh hơn lúc vào (tỉ lệ ${b.outOverIn}) — tự thêm năng lượng`);
}
chk(res['vung nhanh'].a.outOverIn > 1, 'vung nhanh: CŨ đáng lẽ phải bật (tỉ lệ ra / vào > 1) — mô phỏng CŨ không còn đúng?');
chk(res['vung vừa'].b.accMaxMm < res['vung vừa'].a.accMaxMm, 'vung vừa: MỚI phải êm hơn CŨ (gia tốc đỉnh)');
chk(res['nằm sát mặt'].b.lateMoveRmsMm <= res['nằm sát mặt'].a.lateMoveRmsMm + 1e-6, 'nằm sát mặt: MỚI rung hơn CŨ');
chk(res['vung nhanh'].b.outSpeedMmPerFrame > 0.2, 'vung nhanh: không thấy dội ngược');
// thanh bounce: 0 → dính êm (dội ra ít hơn), 1 → dội mạnh hơn
{
  const b0 = run('new', fast, 8, 0), b1 = run('new', fast, 8, 1);
  if (!quiet) console.log('bounce 0 vs 1 (vung nhanh):', JSON.stringify(b0), JSON.stringify(b1));
  chk(b1.outSpeedMmPerFrame > b0.outSpeedMmPerFrame, 'bounce 1 phải dội ra mạnh hơn bounce 0');
  chk(b0.maxPenMm <= 1 && b1.maxPenMm <= 1, 'bounce 0 / 1 đều không được lún > 1 mm');
}
console.log(ok ? 'hair-contact: đạt' : 'hair-contact: KHÔNG đạt');
process.exit(ok ? 0 : 1);
