/**
 * Lõi mô phỏng TÓC / ĐUÔI / DẢI: một chuỗi K hạt (Verlet) chạy dọc theo trục dài của mesh.
 * File này thuần toán học (không import three.js) nên chạy được cả trong Node để kiểm thử.
 *
 * Quy ước: vector là Float64Array phẳng [x0,y0,z0, x1,y1,z1, …]; điểm dùng {x,y,z}.
 *
 * Luồng dùng (xem StrandChain trong cloth-physics.js):
 *   1) fitStrand(điểm đỉnh trong không gian `center`, vị trí xương gắn) → trục + K điểm tâm lúc nghỉ (rest)
 *   2) mỗi khung: gán S.T (mục tiêu thế giới) → refreshLen → substep × n → đổi sang không gian center
 *   3) strandQuats(rest, cur) → góc xoay từng hạt; shader dùng (rest, cur, quat) để uốn mesh (deformPoint là bản JS của shader)
 */
export const STRAND_K = 10;
export const STRAND_H = 1 / 60;
/** Vùng gốc của mesh tóc (u = vị trí dọc trục / chiều dài): u ≤ LO đỉnh đi hoàn toàn theo đầu (chỏm, sát da đầu), u ≥ HI uốn đủ theo chuỗi, ở giữa chuyển mượt (smoothstep). Chống lộ da đầu khi đầu quay / lắc mạnh. */
export const STRAND_ROOT_LO = 0.3, STRAND_ROOT_HI = 0.7;
/**
 * free ∈ [0,1] = độ "thoáng" của vùng gốc (0 = như cũ, cứng nhất; 1 = thoáng nhất) — để tóc mái / mảnh sát trán có vật lý nhẹ.
 * Kéo vùng giữ cứng lên sát gốc hơn, nới biên độ + lò xo + góc xoay ở gốc; hạt 0 vẫn ghim cứng vào xương nên không bong khỏi đầu.
 */
export const rootRange = (free = 0) => { const f = clamp(free, 0, 1); return [STRAND_ROOT_LO - 0.25 * f, STRAND_ROOT_HI - 0.45 * f]; };
/** Hệ số siết biên độ ở vùng gốc: 0 ở gốc → 1 từ f ≥ 0,45 (free = 1: từ f ≥ 0,15). Ngọn không đổi. */
const ROOT_REACH = (f, free = 0) => { const t = Math.min(f / (0.45 - 0.3 * clamp(free, 0, 1)), 1); return t * t; };
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
export const rootBlend = (lo, hi, u) => { const t = Math.min(Math.max((u - lo) / (hi - lo), 0), 1); return t * t * (3 - 2 * t); };

/* ---------------- 1) Dựng đường tâm của mesh ---------------- */
/**
 * @param pts    Float32Array|Float64Array phẳng xyz (không gian center)
 * @param n      số điểm
 * @param anchor {x,y,z} vị trí xương gắn trong không gian center — đầu gần xương hơn là GỐC (hạt 0, ghim cứng)
 * @param flip   true = đảo đầu gốc
 * @returns {O:[x,y,z], dir:[x,y,z], L, rest:Float64Array(3K), rad:Float64Array(K), aspect} hoặc null nếu mesh rỗng / suy biến
 *   aspect = chiều dài / đường kính trung bình: nhỏ (< ~1.25) nghĩa là mảnh gần tròn (mũ tóc ôm đầu, pompom) → không đáng mô phỏng.
 */
export function fitStrand(pts, n, anchor, K = STRAND_K, flip = false) {
  if (!n) return null;
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < n; i++) { mx += pts[3 * i]; my += pts[3 * i + 1]; mz += pts[3 * i + 2]; }
  mx /= n; my /= n; mz /= n;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let i = 0; i < n; i++) {
    const dx = pts[3 * i] - mx, dy = pts[3 * i + 1] - my, dz = pts[3 * i + 2] - mz;
    xx += dx * dx; xy += dx * dy; xz += dx * dz; yy += dy * dy; yz += dy * dz; zz += dz * dz;
  }
  // trục chính (PCA) bằng power iteration; khởi đầu hơi lệch hướng "xuống" để kết quả ổn định
  let ax = 0.01, ay = -1, az = 0.02;
  for (let it = 0; it < 40; it++) {
    const nx = xx * ax + xy * ay + xz * az, ny = xy * ax + yy * ay + yz * az, nz = xz * ax + yz * ay + zz * az;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-18) break;
    ax = nx / l; ay = ny / l; az = nz / l;
  }
  const l0 = Math.hypot(ax, ay, az); ax /= l0; ay /= l0; az /= l0;
  let smin = Infinity, smax = -Infinity, rad2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = pts[3 * i] - mx, dy = pts[3 * i + 1] - my, dz = pts[3 * i + 2] - mz, s = dx * ax + dy * ay + dz * az;
    if (s < smin) smin = s; if (s > smax) smax = s;
    rad2 += dx * dx + dy * dy + dz * dz - s * s;
  }
  let L = smax - smin;
  if (!(L > 1e-4)) return null;
  // gốc = đầu gần xương gắn hơn
  const tA = (anchor.x - mx) * ax + (anchor.y - my) * ay + (anchor.z - mz) * az;
  let rootIsLow = Math.abs(tA - smin) <= Math.abs(tA - smax);
  if (flip) rootIsLow = !rootIsLow;
  if (!rootIsLow) { ax = -ax; ay = -ay; az = -az; const t = smin; smin = -smax; smax = -t; }
  const O = [mx + ax * smin, my + ay * smin, mz + az * smin];
  // đường tâm: trung bình có trọng số "hình mũ" quanh từng hạt
  const sum = new Float64Array(3 * K), w = new Float64Array(K);
  for (let i = 0; i < n; i++) {
    const px = pts[3 * i], py = pts[3 * i + 1], pz = pts[3 * i + 2];
    const u = clamp(((px - O[0]) * ax + (py - O[1]) * ay + (pz - O[2]) * az) / L, 0, 1), f = u * (K - 1);
    const i0 = Math.min(Math.floor(f), K - 2), t = f - i0;
    sum[3 * i0] += px * (1 - t); sum[3 * i0 + 1] += py * (1 - t); sum[3 * i0 + 2] += pz * (1 - t); w[i0] += 1 - t;
    const i1 = i0 + 1;
    sum[3 * i1] += px * t; sum[3 * i1 + 1] += py * t; sum[3 * i1 + 2] += pz * t; w[i1] += t;
  }
  const rest = new Float64Array(3 * K);
  for (let i = 0; i < K; i++) {
    const s = L * i / (K - 1);   // vị trí dọc trục của hạt i là cố định; chỉ lấy độ lệch NGANG từ trọng tâm (tránh lệch ở hai đầu vì trọng số một phía)
    let cx = O[0] + ax * s, cy = O[1] + ay * s, cz = O[2] + az * s;
    if (w[i] > 1e-9) {
      const gx = sum[3 * i] / w[i], gy = sum[3 * i + 1] / w[i], gz = sum[3 * i + 2] / w[i], ga = (gx - O[0]) * ax + (gy - O[1]) * ay + (gz - O[2]) * az;
      cx = gx + ax * (s - ga); cy = gy + ay * (s - ga); cz = gz + az * (s - ga);
    }
    rest[3 * i] = cx; rest[3 * i + 1] = cy; rest[3 * i + 2] = cz;
  }
  // bán kính khối tóc quanh từng hạt: trung bình khoảng cách NGANG từ đỉnh tới đường tâm (đơn vị center) — dùng làm lớp đệm va chạm, vì va chạm chỉ xét hạt trên đường tâm còn mặt tóc nhô ra ngoài đúng bằng bán kính này
  const rsum = new Float64Array(K), rw = new Float64Array(K);
  for (let i = 0; i < n; i++) {
    const px = pts[3 * i], py = pts[3 * i + 1], pz = pts[3 * i + 2];
    const u = clamp(((px - O[0]) * ax + (py - O[1]) * ay + (pz - O[2]) * az) / L, 0, 1), f = u * (K - 1), i0 = Math.min(Math.floor(f), K - 2), t = f - i0;
    const cx = rest[3 * i0] * (1 - t) + rest[3 * i0 + 3] * t, cy = rest[3 * i0 + 1] * (1 - t) + rest[3 * i0 + 4] * t, cz = rest[3 * i0 + 2] * (1 - t) + rest[3 * i0 + 5] * t;
    const dx = px - cx, dy = py - cy, dz = pz - cz, al = dx * ax + dy * ay + dz * az, r = Math.sqrt(Math.max(dx * dx + dy * dy + dz * dz - al * al, 0));
    rsum[i0] += r * (1 - t); rw[i0] += 1 - t; rsum[i0 + 1] += r * t; rw[i0 + 1] += t;
  }
  const rad = new Float64Array(K);
  for (let i = 0; i < K; i++) rad[i] = rw[i] > 1e-9 ? rsum[i] / rw[i] : 0;
  return {O, dir: [ax, ay, az], L, rest, rad, aspect: L / (2 * Math.sqrt(rad2 / n) + 1e-9)};
}

/* ---------------- 2) Mô phỏng ---------------- */
export function makeStrand(K = STRAND_K) {
  return {K, P: new Float64Array(3 * K), Q: new Float64Array(3 * K), T: new Float64Array(3 * K), k: new Float64Array(K), len: new Float64Array(K - 1)};
}
/** Lò xo kéo về dáng gốc: sát gốc cứng, ngọn mềm. stiff ∈ [0,1]. free ∈ [0,1] (độ thoáng gốc): nới lò xo của vài hạt sát gốc để tóc mái / mảnh sát trán lắc nhẹ được. */
export function setStiffness(s, stiff, free = 0) {
  const K = s.K, st = clamp(stiff, 0, 1), fr = clamp(free, 0, 1), kRoot = (0.12 + 0.5 * st) * (1 - 0.75 * fr), kTip = 0.01 + 0.18 * st;   // free = 1: lò xo gốc còn ~50% → hạt 2-4 (vùng tóc mái) theo đầu có độ trễ, đung đưa được
  s.k[0] = 1;
  for (let i = 1; i < K; i++) {
    const k = kRoot + (kTip - kRoot) * (i - 1) / Math.max(K - 2, 1), boost = clamp(1 - (i - 1) / (3 - 1.5 * fr), 0, 1) * (1 - 0.5 * fr * (i > 1 ? 1 : 0));   // vài hạt sát gốc bám đầu chặt (free = 1: gần như chỉ hạt 1): không trễ quá → không kéo chỏm tóc lệch khỏi da đầu
    s.k[i] = k + (0.85 - k) * boost;
  }
}
export function resetStrand(s) { s.P.set(s.T); s.Q.set(s.T); }
/** Độ dài từng đoạn lấy theo mục tiêu hiện tại (mesh cứng → độ dài không đổi). */
export function refreshLen(s) {
  const {K, T, len} = s;
  for (let i = 0; i < K - 1; i++) len[i] = Math.hypot(T[3 * i + 3] - T[3 * i], T[3 * i + 4] - T[3 * i + 1], T[3 * i + 5] - T[3 * i + 2]);
}
function constrain(P, a, b, L, wa, wb) {
  const ia = 3 * a, ib = 3 * b, dx = P[ib] - P[ia], dy = P[ib + 1] - P[ia + 1], dz = P[ib + 2] - P[ia + 2], len = Math.hypot(dx, dy, dz), w = wa + wb;
  if (len < 1e-12 || !w) return;
  const f = (len - L) / len;
  P[ia] += dx * f * wa / w; P[ia + 1] += dy * f * wa / w; P[ia + 2] += dz * f * wa / w;
  P[ib] -= dx * f * wb / w; P[ib + 1] -= dy * f * wb / w; P[ib + 2] -= dz * f * wb / w;
}
/**
 * Một bước con (1/60 s). o = {
 *   g: độ rơi mỗi bước (đơn vị thế giới), drag: 0..0.9, reach: biên độ tối đa ở ngọn (đơn vị thế giới),
 *   hit: null | (s, i) => void — va chạm do bên ngoài lo (mesh thân nhân vật): đẩy hạt i của s.P ra khỏi thân,
 *   sway: null | {amp, dir:[x,y,z], ph, lag}  — lực ngang theo sin (vẫy đuôi / tóc bay nhẹ)
 * }
 */
/** Trọng số lực vẫy theo hạt: tuyến tính theo i (gốc ≈ 0) → free càng cao càng lan về phía gốc (căn bậc hai), để tóc mái cũng bay nhẹ. */
const swayW = (i, K, fr) => { const u = i / (K - 1); return u + (Math.pow(u, 0.3) - u) * fr; };   // free = 1: u^0,3 (hạt 2 ≈ 0,64 thay vì 0,22)
export function substep(s, o) {
  // o.dt = h / STRAND_H: bước con có thể dài / ngắn hơn 1/60 s (chia đều thời gian khung hình, xem StrandChain.step) → quy đổi lực theo thời gian.
  // o.vr = h / h_trước: vận tốc Verlet (P − Q) lưu theo bước trước nên phải nhân tỉ lệ.
  const {K, P, Q, T, k, len} = s, sc = o.dt === undefined ? 1 : o.dt, vr = o.vr === undefined ? 1 : o.vr, keep = (sc === 1 ? 1 - o.drag : Math.pow(1 - o.drag, sc)) * vr, g = o.g * sc * sc, sw = o.sway && o.sway.amp ? o.sway : null, fr = clamp(o.free || 0, 0, 1);
  for (let i = 1; i < K; i++) {
    const b = 3 * i, vx = (P[b] - Q[b]) * keep, vy = (P[b + 1] - Q[b + 1]) * keep, vz = (P[b + 2] - Q[b + 2]) * keep, ki = sc === 1 ? k[i] : 1 - Math.pow(1 - k[i], sc);
    Q[b] = P[b]; Q[b + 1] = P[b + 1]; Q[b + 2] = P[b + 2];
    P[b] += vx; P[b + 1] += vy - g; P[b + 2] += vz;
    if (sw) { const f = sw.amp * sc * sc * Math.sin(sw.ph - i * sw.lag) * swayW(i, K, fr); P[b] += sw.dir[0] * f; P[b + 1] += sw.dir[1] * f; P[b + 2] += sw.dir[2] * f; }
    P[b] += (T[b] - P[b]) * ki; P[b + 1] += (T[b + 1] - P[b + 1]) * ki; P[b + 2] += (T[b + 2] - P[b + 2]) * ki;
  }
  const pin = () => { for (let j = 0; j < 3; j++) { P[j] = T[j]; Q[j] = T[j]; } };
  pin();
  const rods = n => { for (let it = 0; it < n; it++) for (let i = 0; i < K - 1; i++) constrain(P, i, i + 1, len[i], i === 0 ? 0 : 1, 1); };
  rods(6);
  if (fr > 0) {   // làm mượt: kéo độ lệch (P − T) của mỗi hạt về trung bình hai hạt kề → đường cong tóc trơn, hết gấp khúc / giật ở vùng gốc
    const w = 0.12 * fr * Math.min(sc, 2);
    for (let it = 0; it < 2; it++) for (let i = 2; i < K - 1; i++) { const b = 3 * i; for (let j = 0; j < 3; j++) P[b + j] += ((P[b - 3 + j] - T[b - 3 + j] + P[b + 3 + j] - T[b + 3 + j]) * 0.5 + T[b + j] - P[b + j]) * w; }
    rods(3);
  }
  if (o.hit) { for (let i = 1; i < K; i++) o.hit(s, i); rods(3); }
  for (let i = 1; i < K; i++) {   // biên độ tối đa: nhỏ ở gốc, lớn dần về ngọn
    const b = 3 * i, f = i / (K - 1), lim = o.reach * (0.3 + 0.7 * f) * ROOT_REACH(f, o.free), dx = P[b] - T[b], dy = P[b + 1] - T[b + 1], dz = P[b + 2] - T[b + 2], l = Math.hypot(dx, dy, dz);
    if (l > lim) { const f = lim / l; P[b] = T[b] + dx * f; P[b + 1] = T[b + 1] + dy * f; P[b + 2] = T[b + 2] + dz * f; }
  }
  pin();
}

/** Chạy n lượt ràng buộc độ dài (không giãn) cho chuỗi — dùng sau khi va chạm đẩy hạt đi (hạt 0 ghim cứng). */
export function strandRods(s, n = 3) { const {K, P, len} = s; for (let it = 0; it < n; it++) for (let i = 0; i < K - 1; i++) constrain(P, i, i + 1, len[i], i === 0 ? 0 : 1, 1); }

/* ---------------- 2b) Va chạm mượt: giảm tốc trước khi chạm + dội ngược khi chạm ---------------- */
/** Mặc định (đơn vị thế giới do nơi gọi nhân theo uPM): skin = bề dày vùng đệm phía ngoài mặt; cushion = mức giảm tốc tối đa của thành phần vận tốc đi VÀO mặt trong vùng đệm;
 *  bounce = hệ số dội (0 = dính, 1 = nảy hoàn toàn); friction = mức hãm vận tốc trượt dọc mặt; restV = vận tốc vào nhỏ hơn mức này coi như đang nằm yên (không nảy, tránh rung li ti);
 *  stick / stickV = ma sát tĩnh: vận tốc trượt dọc mặt dưới stickV (mỗi bước) bị hãm thêm tới `stick` → vật dừng hẳn trên mặt thay vì lăn tăn; trượt nhanh hơn thì trôi bình thường (chuyển dần, không có ngưỡng gãy).
 *  carry = phần dịch chuyển do bị đẩy ra được cộng vào vận tốc (mặt di chuyển hất tóc đi theo); carryMax = trần của phần cộng thêm. */
export const CONTACT_DEFAULT = {maxPush: 0.03, skin: 0.02, cushion: 0.55, bounce: 0.05, friction: 0.04, restV: 0.0004, carry: 0.08, carryMax: 0.003, stick: 0.35, stickV: 0.0012};   // chạm thật: gần như không dội (bounce nhỏ), ít ma sát để trượt dọc mặt, carry nhỏ để phần bị đẩy ra không biến thành xung hất ngược
const smooth01 = t => { t = Math.min(Math.max(t, 0), 1); return t * t * (3 - 2 * t); };
/**
 * Phản xạ cho MỘT hạt Verlet chạm bề mặt. Thay cho kiểu cũ "chiếu vị trí ra mặt rồi để Verlet tự hiểu" (vận tốc bị hất ra ngoài → bật giật, cứ ép vào là rung).
 *  v = [vx,vy,vz] vận tốc Verlet của bước này (P − Q), n = [nx,ny,nz] pháp tuyến đơn vị hướng RA NGOÀI mặt, d = khoảng cách có dấu tới mặt (dương = bên ngoài), req = khoảng cách tối thiểu phải giữ.
 *  out = [vx,vy,vz] ghi vận tốc mới. Trả về −1: không chạm (không đổi gì); 0: đang ở vùng đệm (chỉ giảm tốc, KHÔNG dời); > 0: phải dời hạt ra theo n đúng chừng đó (đã giới hạn maxPush).
 *  Người gọi: nếu k > 0 thì P += n·k; sau đó đặt Q = P − out để Verlet dùng đúng vận tốc mới.
 */
export function contactResolve(v, n, d, req, o, out) {
  const gap = d - req;
  if (!(gap < o.skin)) return -1;
  const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  if (gap >= 0) {   // vùng đệm: càng gần mặt càng hãm thành phần đi vào (smoothstep) → tóc chậm dần rồi mới chạm, không đập vào mặt
    if (vn >= 0) return -1;
    const c = o.cushion * smooth01(1 - gap / o.skin);
    out[0] = v[0] - n[0] * vn * c; out[1] = v[1] - n[1] * vn * c; out[2] = v[2] - n[2] * vn * c;
    return 0;
  }
  const k = Math.min(-gap, o.maxPush);
  const vt = Math.sqrt(Math.max(v[0] * v[0] + v[1] * v[1] + v[2] * v[2] - vn * vn, 0)), st = o.stick ? o.stick * (1 - smooth01(vt / o.stickV)) : 0, fr = (1 - o.friction) * (1 - st);
  let vn2 = vn;
  if (vn < 0) { const a = -vn, e = o.bounce * smooth01(a / (3 * o.restV)); vn2 = a * e; }   // vào chậm → dính êm; vào nhanh → dội ra theo hệ số bounce (chuyển dần, không có ngưỡng gãy)
  vn2 += Math.min(o.carry * k, o.carryMax);
  out[0] = (v[0] - n[0] * vn) * fr + n[0] * vn2; out[1] = (v[1] - n[1] * vn) * fr + n[1] * vn2; out[2] = (v[2] - n[2] * vn) * fr + n[2] * vn2;
  return k;
}

/* ---------------- 3) Góc xoay từng hạt + bản JS của shader ---------------- */
function unitArc(out, o, ax, ay, az, bx, by, bz) {   // quaternion xoay ngắn nhất a → b (a, b đã chuẩn hoá)
  const d = ax * bx + ay * by + az * bz;
  let x, y, z, w;
  if (d < -0.999999) {   // ngược hướng: xoay 180° quanh một trục vuông góc
    if (Math.abs(ax) < 0.9) { x = 0; y = az; z = -ay; } else { x = -az; y = 0; z = ax; }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; w = 0;
  } else {
    x = ay * bz - az * by; y = az * bx - ax * bz; z = ax * by - ay * bx; w = 1 + d;
    const l = Math.hypot(x, y, z, w); x /= l; y /= l; z /= l; w /= l;
  }
  out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
}
const unit = (out, x, y, z) => { const l = Math.hypot(x, y, z) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l; };
/**
 * quats[4i..] = xoay từ hướng tiếp tuyến lúc nghỉ → hướng hiện tại tại hạt i (cả hai trong không gian center).
 * Gần gốc xoay được giảm dần về 0 để phần mũ tóc / chỗ buộc không bị bong khỏi đầu.
 */
export function strandQuats(rest, cur, K, quats, free = 0) {
  const a = [0, 0, 0], b = [0, 0, 0];
  for (let i = 0; i < K; i++) {
    const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, K - 1);
    unit(a, rest[3 * i1] - rest[3 * i0], rest[3 * i1 + 1] - rest[3 * i0 + 1], rest[3 * i1 + 2] - rest[3 * i0 + 2]);
    unit(b, cur[3 * i1] - cur[3 * i0], cur[3 * i1 + 1] - cur[3 * i0 + 1], cur[3 * i1 + 2] - cur[3 * i0 + 2]);
    unitArc(quats, 4 * i, a[0], a[1], a[2], b[0], b[1], b[2]);
    const m = clamp(i / (0.25 * (1 - 0.6 * clamp(free, 0, 1)) * (K - 1)), 0, 1), o = 4 * i;   // nlerp với quaternion đơn vị
    const x = quats[o] * m, y = quats[o + 1] * m, z = quats[o + 2] * m, w = 1 - m + quats[o + 3] * m, l = Math.hypot(x, y, z, w);
    quats[o] = x / l; quats[o + 1] = y / l; quats[o + 2] = z / l; quats[o + 3] = w / l;
  }
}
function qrot(q, v, out) {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]), ty = 2 * (q[2] * v[0] - q[0] * v[2]), tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  out[0] = v[0] + q[3] * tx + (q[1] * tz - q[2] * ty); out[1] = v[1] + q[3] * ty + (q[2] * tx - q[0] * tz); out[2] = v[2] + q[3] * tz + (q[0] * ty - q[1] * tx);
}
/** Bản JS của strandDisp trong shader: đỉnh p (không gian center) → vị trí sau khi uốn theo chuỗi hạt. */
export function deformPoint(fit, cur, quats, K, p, out = [0, 0, 0], hold = [STRAND_ROOT_LO, STRAND_ROOT_HI]) {
  const {O, dir, L, rest} = fit;
  const u = clamp(((p[0] - O[0]) * dir[0] + (p[1] - O[1]) * dir[1] + (p[2] - O[2]) * dir[2]) / L, 0, 1), f = u * (K - 1);
  const i0 = Math.min(Math.floor(f), K - 2), t = f - i0, i1 = i0 + 1;
  const c = [0, 0, 0], pc = [0, 0, 0], q = [0, 0, 0, 0], r = [0, 0, 0];
  for (let j = 0; j < 3; j++) { c[j] = rest[3 * i0 + j] * (1 - t) + rest[3 * i1 + j] * t; pc[j] = cur[3 * i0 + j] * (1 - t) + cur[3 * i1 + j] * t; }
  for (let j = 0; j < 4; j++) q[j] = quats[4 * i0 + j] * (1 - t) + quats[4 * i1 + j] * t;
  const ql = Math.hypot(q[0], q[1], q[2], q[3]); for (let j = 0; j < 4; j++) q[j] /= ql;
  qrot(q, [p[0] - c[0], p[1] - c[1], p[2] - c[2]], r);
  const s = hold ? rootBlend(hold[0], hold[1], u) : 1;   // giữ cứng vùng gốc: độ dời × s
  out[0] = p[0] + (pc[0] + r[0] - p[0]) * s; out[1] = p[1] + (pc[1] + r[1] - p[1]) * s; out[2] = p[2] + (pc[2] + r[2] - p[2]) * s;
  return out;
}
