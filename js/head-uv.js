/* Tự trải UV cho mô hình đầu từ một ảnh khuôn mặt — module thuần toán học (không phụ thuộc three), dùng ở texture-dau.html.
   Quy ước UV = glTF: u từ trái sang phải, v từ TRÊN xuống dưới (v = 0 là hàng ảnh trên cùng), texture flipY = false.
   Hệ trục thế giới: Y hướng lên. Mặt nhân vật hướng theo một trong 4 trục ngang (facing): '+z' | '-z' | '+x' | '-x'.

   Ba kiểu trải:
   - planar   : chiếu phẳng từ phía trước (khuyên dùng cho ảnh mặt vẽ sẵn mắt / mũi / miệng); đỉnh quay lưng được đẩy ra viền da phẳng của ảnh
                nên ảnh mặt KHÔNG bị in lại ở sau gáy.
   - cylinder : quấn quanh đầu theo hình trụ (góc phủ `cover`), hai bên / sau lấy mép ảnh.
   - sphere   : quấn theo hình cầu (góc phủ ngang `cover`, dọc `coverV`).
   Phần ngoài ảnh được kẹp (clamp) vào mép nên ảnh cần có viền là màu da phẳng. */

export const FACINGS = {'+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0]};
export const MODES = ['planar', 'cylinder', 'sphere'];
export const DEFAULTS = {
  mode: 'planar', facing: '+z',
  scale: 1, sx: 1, sy: 1, ox: 0, oy: 0, rot: 0, flipX: false, flipY: false,
  cover: 110, coverV: 100,        // độ phủ ngang / dọc (độ) của kiểu cylinder / sphere
  clamp: true, back: true,        // kẹp UV vào 0–1; kéo mặt sau (planar) về điểm da phẳng
  skinUV: [0.03, 0.03],           // (không còn dùng, giữ để tương thích)
  fadeFrom: 0.2, fadeTo: -0.15,   // n·f ≥ fadeFrom: giữ UV chiếu; n·f ≤ fadeTo: ra hẳn mép ảnh
  margin: 0.002
};

const UP = [0, 1, 0];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rad = d => d * Math.PI / 180;

/** Khung toạ độ của mặt: f = hướng mặt, u = hướng lên, r = bên PHẢI của nhân vật khi người xem nhìn thẳng vào mặt. */
export function frame(facing) {
  const f = FACINGS[facing] || FACINGS['+z'];
  return {f, u: UP, r: cross(UP, f)};
}

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const a = Float32Array.from(arr).sort();
  return a[clamp(Math.round(p / 100 * (a.length - 1)), 0, a.length - 1)];
};

/** Đoán hướng mặt: tâm các mesh “đặc điểm mặt” (mắt, miệng…) lệch về phía nào so với tâm đầu → snap về 1 trục ngang. */
export function detectFacing(featureCenter, headCenter) {
  if (!featureCenter || !headCenter) return '+z';
  const dx = featureCenter[0] - headCenter[0], dz = featureCenter[2] - headCenter[2];
  if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return '+z';
  return Math.abs(dz) >= Math.abs(dx) ? (dz >= 0 ? '+z' : '-z') : (dx >= 0 ? '+x' : '-x');
}

/** list = [{pos: Float32Array xyz thế giới, nrm: Float32Array xyz thế giới | null}] (các mesh được chọn).
    Trả về vùng mặt phía trước (hộp bao theo phân vị 0,5–99,5% của đỉnh hướng ra trước) và tâm / kích thước toàn đầu. */
export function makeFit(list, params) {
  const p = {...DEFAULTS, ...params}, fr = frame(p.facing), {r, u, f} = fr;
  const fx = [], fy = [], allX = [], allY = [], allZ = [];
  let nTot = 0;
  for (const m of list) {
    const P = m.pos, N = m.nrm, n = P.length / 3;
    for (let i = 0; i < n; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
      const lx = x * r[0] + y * r[1] + z * r[2], ly = x * u[0] + y * u[1] + z * u[2], lz = x * f[0] + y * f[1] + z * f[2];
      allX.push(lx); allY.push(ly); allZ.push(lz); nTot++;
      if (N && N[3 * i] * f[0] + N[3 * i + 1] * f[1] + N[3 * i + 2] * f[2] > 0.35) { fx.push(lx); fy.push(ly); }
    }
  }
  if (!nTot) return {fr, cx: 0, cy: 0, w: 1, h: 1, hx: 0, hy: 0, hz: 0, rad: 1, count: 0};
  const mn = a => { let v = Infinity; for (const x of a) if (x < v) v = x; return v; }, mx = a => { let v = -Infinity; for (const x of a) if (x > v) v = x; return v; };
  const hx = (mn(allX) + mx(allX)) / 2, hy = (mn(allY) + mx(allY)) / 2, hz = (mn(allZ) + mx(allZ)) / 2;
  const radius = ((mx(allX) - mn(allX)) + (mx(allZ) - mn(allZ))) / 4 || 1;
  let xs = fx, ys = fy;
  if (xs.length < 8) { xs = allX; ys = allY; }   // không có pháp tuyến → dùng cả đầu
  const x0 = pct(xs, 0.5), x1 = pct(xs, 99.5), y0 = pct(ys, 0.5), y1 = pct(ys, 99.5);
  return {fr, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(x1 - x0, 1e-6), h: Math.max(y1 - y0, 1e-6), hx, hy, hz, rad: radius, count: nTot};
}

/** UV cho một mesh. pos / nrm: toạ độ thế giới. Trả Float32Array(2n). */
export function projectMesh(pos, nrm, fit, params) {
  const p = {...DEFAULTS, ...params}, {r, u, f} = fit.fr, n = pos.length / 3, out = new Float32Array(n * 2);
  const cs = Math.cos(rad(p.rot)), sn = Math.sin(rad(p.rot)), k = 1 / (p.scale || 1);
  const sx = k / (p.sx || 1), sy = k / (p.sy || 1);
  const cov = rad(p.cover) || 1, covV = rad(p.coverV) || 1;
  const phc = Math.atan2(fit.cy - fit.hy, fit.rad);
  const m = p.margin;
  const span = (p.fadeFrom - p.fadeTo) || 1;
  for (let i = 0; i < n; i++) {
    const X = pos[3 * i], Y = pos[3 * i + 1], Z = pos[3 * i + 2];
    const x = X * r[0] + Y * r[1] + Z * r[2], y = X * u[0] + Y * u[1] + Z * u[2], z = X * f[0] + Y * f[1] + Z * f[2];
    let nx, ny;
    if (p.mode === 'cylinder') { nx = Math.atan2(x - fit.hx, z - fit.hz) / cov; ny = (y - fit.cy) / fit.h; }
    else if (p.mode === 'sphere') {
      nx = Math.atan2(x - fit.hx, z - fit.hz) / cov;
      ny = (Math.atan2(y - fit.hy, Math.hypot(x - fit.hx, z - fit.hz)) - phc) / covV;
    } else { nx = (x - fit.cx) / fit.w; ny = (y - fit.cy) / fit.h; }
    if (p.flipX) nx = -nx;
    if (p.flipY) ny = -ny;
    nx *= sx; ny *= sy;
    const rx = nx * cs - ny * sn, ry = nx * sn + ny * cs;
    let U = 0.5 + rx + p.ox, V = 0.5 - ry - p.oy;
    if (p.back && p.mode === 'planar' && nrm) {
      const d = nrm[3 * i] * f[0] + nrm[3 * i + 1] * f[1] + nrm[3 * i + 2] * f[2];
      let t = clamp((p.fadeFrom - d) / span, 0, 1);
      t = t * t * (3 - 2 * t);
      if (t > 0) {   // đẩy THẲNG RA MÉP ảnh theo hướng từ tâm (không kéo về một góc): đường đi chỉ qua vùng viền da phẳng nên không quét ngang lông mày / mi
        let dx = U - 0.5, dy = V - 0.5; const L = Math.max(Math.abs(dx), Math.abs(dy));
        if (L < 1e-3) { dx = 0; dy = 1; }   // trùng tâm (đỉnh sau gáy chiếu đúng giữa) → ra mép dưới
        const s = (0.5 - m) / Math.max(Math.abs(dx), Math.abs(dy));
        U += (0.5 + dx * s - U) * t; V += (0.5 + dy * s - V) * t;
      }
    }
    if (p.clamp) { U = clamp(U, m, 1 - m); V = clamp(V, m, 1 - m); }
    out[2 * i] = U; out[2 * i + 1] = V;
  }
  return out;
}
