/* 🦴 Tự tạo xương (bộ xương kiểu Mixamo) cho cơ thể T-pose không đầu.
   Hàm thuần (không cần three.js): analyze() tìm mốc cơ thể → khớp xương; computeWeights() tính skin weight.
   Quy ước: Y hướng lên, cơ thể T-pose, tay dọc trục X, mặt quay +Z hoặc -Z (tự đoán từ bàn chân). */
export const PAR = (() => {
  const p = {Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck', HeadTop_End: 'Head'};
  for (const s of ['Left', 'Right']) Object.assign(p, {
    [s + 'Shoulder']: 'Spine2', [s + 'Arm']: s + 'Shoulder', [s + 'ForeArm']: s + 'Arm', [s + 'Hand']: s + 'ForeArm',
    [s + 'UpLeg']: 'Hips', [s + 'Leg']: s + 'UpLeg', [s + 'Foot']: s + 'Leg', [s + 'ToeBase']: s + 'Foot', [s + 'Toe_End']: s + 'ToeBase'
  });
  return p;
})();
export const FNAMES = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
export const FINGER_BONES = ['Left', 'Right'].flatMap(s => FNAMES.flatMap(f => [1, 2, 3, 4].map(i => s + 'Hand' + f + i)));
for (const b of FINGER_BONES) { const m = /^(Left|Right)Hand([A-Za-z]+)(\d)$/.exec(b); PAR[b] = +m[3] === 1 ? m[1] + 'Hand' : m[1] + 'Hand' + m[2] + (m[3] - 1); }
export const ORDER = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End',
  ...['Left', 'Right'].flatMap(s => [s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand', s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase', s + 'Toe_End'])];

/** pos: Float32Array xyz của TOÀN BỘ đỉnh cơ thể.
 *  o: {fingers:có xương ngón?, fz:0|1|-1 (0=tự đoán), crotch:% chỉnh đáy chậu, sh:% chỉnh vai, elb:0.35..0.65, headTop:Y đỉnh đầu (nếu đã gắn đầu)} */
export const boneOrder = (fingers = true) => fingers ? [...ORDER, ...FINGER_BONES] : ORDER;

export function analyze(pos, o = {}) {
  const n = pos.length / 3, X = i => pos[3 * i], Y = i => pos[3 * i + 1], Z = i => pos[3 * i + 2];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) { const x = X(i), y = Y(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const H = y1 - y0, cx = (x0 + x1) / 2, half = (x1 - x0) / 2;
  if (!(H > 0) || !(half > 0)) throw Error('Cơ thể rỗng hoặc lỗi kích thước.');
  const avg = (cond, val) => { let s = 0, c = 0; for (let i = 0; i < n; i++) if (cond(i)) { s += val(i); c++; } return c ? s / c : null; };

  // 1) đáy chậu: thấp nhất mà vùng giữa người không còn trống (hai chân dính nhau)
  const cnt = new Int32Array(100);
  for (let i = 0; i < n; i++) if (Y(i) < y0 + .65 * H && Math.abs(X(i) - cx) < .02 * H) cnt[Math.min(99, Math.floor((Y(i) - y0) / H * 100))]++;
  let cb = -1; for (let b = 0; b < 60; b++) if (cnt[b] >= 3 && cnt[b + 1] >= 3 && cnt[b + 2] >= 3) { cb = b; break; }
  const crotch = (cb >= 8 ? y0 + (cb + .5) / 100 * H : y0 + .46 * H) + (o.crotch || 0) * .01 * H;

  // 2) tâm hai chân + hướng mặt (đầu bàn chân dài hơn gót)
  const lb = i => Y(i) > crotch - .12 * H && Y(i) < crotch - .03 * H;
  const px = avg(i => lb(i) && X(i) > cx, X) ?? cx + .08 * H, nx = avg(i => lb(i) && X(i) < cx, X) ?? cx - .08 * H;
  const pz = avg(i => lb(i) && X(i) > cx, Z) ?? 0, nz = avg(i => lb(i) && X(i) < cx, Z) ?? 0;
  let zmax = -1e9, zmin = 1e9;
  for (let i = 0; i < n; i++) if (Y(i) < y0 + .07 * H) { if (Z(i) > zmax) zmax = Z(i); if (Z(i) < zmin) zmin = Z(i); }
  const zc = (pz + nz) / 2, fz = o.fz || ((zmax - zc) >= (zc - zmin) ? 1 : -1), fl = Math.max(zmax - zc, zc - zmin, .05 * H);

  // 3) tay: độ cao trục tay = trung bình Y của vùng bàn tay; chỗ tay bắt đầu = nơi tiết diện đứng mỏng dần ra ngoài
  //    Nếu bàn tay thấp hơn vai nhiều (dáng chữ A, tay buông chéo) → trục tay là đường chéo từ vai tới bàn tay (m = độ dốc dY/dX).
  const hand = i => Math.abs(X(i) - cx) > .8 * half;
  const hy0 = avg(hand, Y) ?? y0 + .78 * H, az = avg(hand, Z) ?? zc, hxc = avg(hand, i => Math.abs(X(i) - cx)) ?? .9 * half;
  let ay = hy0, armStart, m = 0, tilt = false;
  if (!o.noTilt && hy0 < y1 - .12 * H) {
    const sy = y1 - .07 * H; let xs = 0;                      // mép ngoài vai: bề rộng ở độ cao vai (tay còn buông thấp hơn)
    for (let i = 0; i < n; i++) if (Math.abs(Y(i) - sy) < .02 * H) xs = Math.max(xs, Math.abs(X(i) - cx));
    const sx0 = Math.min(.3 * H, Math.max(.08 * H, xs * .8));
    if (hxc - sx0 > .05 * H) { tilt = true; ay = sy; armStart = sx0; m = Math.min(0, (hy0 - sy) / (hxc - sx0)); }
  }
  if (!tilt) {
    const NB = 60, w = half / NB, mn = new Float32Array(NB).fill(1e9), mx = new Float32Array(NB).fill(-1e9);
    for (let i = 0; i < n; i++) { if (Math.abs(Y(i) - ay) > .2 * H) continue; const b = Math.min(NB - 1, Math.floor(Math.abs(X(i) - cx) / w)); if (Y(i) < mn[b]) mn[b] = Y(i); if (Y(i) > mx[b]) mx[b] = Y(i); }
    let b = NB - 1; while (b >= 0 && (mx[b] < mn[b] || mx[b] - mn[b] < .16 * H)) b--;
    armStart = Math.max((b + 1) * w, .08 * H);
  }

  // 4) khớp xương. "Left" = bên trái nhân vật: +X nếu mặt quay +Z, -X nếu quay -Z
  const sName = sg => (sg > 0) === (fz > 0) ? 'Left' : 'Right', P3 = (x, y, z) => ({x, y, z});
  const sx = armStart + (o.sh || 0) * .01 * H, wr = half - .09 * H, el = sx + (wr - sx) * (o.elb || .5), J = {};
  const ayAt = X => ay + (X - sx) * m;   // độ cao trục tay tại khoảng cách ngang X so với tâm
  for (const sg of [1, -1]) {
    const s = sName(sg), lx = sg > 0 ? px : nx, lz = sg > 0 ? pz : nz, hy = crotch + .04 * H, ky = y0 + .05 * H;
    J[s + 'Shoulder'] = P3(cx + sg * armStart * .45, ay + .02 * H, az);
    J[s + 'Arm'] = P3(cx + sg * sx, ayAt(sx), az); J[s + 'ForeArm'] = P3(cx + sg * el, ayAt(el), az);
    J[s + 'Hand'] = P3(cx + sg * wr, ayAt(wr), az); J[s + 'HandEnd'] = P3(cx + sg * half, ayAt(half), az);
    J[s + 'UpLeg'] = P3(lx, hy, lz); J[s + 'Leg'] = P3(lx, (hy + ky) / 2, lz); J[s + 'Foot'] = P3(lx, ky, lz);
    J[s + 'ToeBase'] = P3(lx, y0 + .025 * H, lz + fz * .62 * fl); J[s + 'Toe_End'] = P3(lx, y0 + .015 * H, lz + fz * fl);
  }
  if (o.fingers) {   // ngón tay: 4 ngón dàn đều theo bề rộng bàn tay (từ ngón út → ngón trỏ), ngón cái chếch ra trước
    const hl = half - wr, zoneX = wr + .6 * hl; let zlo = 1e9, zhi = -1e9, ys = 0, xa = 0, c = 0;
    for (let i = 0; i < n; i++) if (Math.abs(X(i) - cx) > zoneX) { const z = Z(i); if (z < zlo) zlo = z; if (z > zhi) zhi = z; ys += Y(i); xa += Math.abs(X(i) - cx); c++; }
    if (c < 10) { zlo = az - .3 * hl; zhi = az + .3 * hl; ys = ayAt(zoneX); xa = zoneX; c = 1; }
    const fyo = ys / c - ayAt(xa / c), wd = Math.max(zhi - zlo, .02 * H), kx = wr + .42 * hl, FS = {Pinky: [.78, 0], Ring: [.93, 1], Middle: [1, 2], Index: [.92, 3]};
    for (const sg of [1, -1]) {
      const s = sName(sg);
      for (const [f, [sc, k]] of Object.entries(FS)) {
        const zf = fz > 0 ? zlo + wd * (.12 + .253 * k) : zhi - wd * (.12 + .253 * k), L = (half - kx) * sc;
        [0, .45, .75, 1].forEach((u, m) => { J[s + 'Hand' + f + (m + 1)] = P3(cx + sg * (kx + L * u), ayAt(kx + L * u) + fyo, zf); });
      }
      let p = [cx + sg * (wr + .1 * hl), ayAt(wr + .1 * hl) + fyo, (fz > 0 ? zhi : zlo) - fz * .12 * wd]; const d = [.65 * sg, m * .65, .76 * fz];
      J[s + 'HandThumb1'] = P3(...p);
      [.28, .2, .17].forEach((len, m) => { p = [p[0] + d[0] * len * hl, p[1] + d[1] * len * hl, p[2] + d[2] * len * hl]; J[s + 'HandThumb' + (m + 2)] = P3(...p); });
    }
  }
  const zAt = y => avg(i => Math.abs(Y(i) - y) < .015 * H && Math.abs(X(i) - cx) < .15 * H, Z) ?? zc;
  const hipsY = crotch + .07 * H, nb = Math.min(ay + .02 * H, y1 - .04 * H);
  J.Hips = P3(cx, hipsY, zAt(hipsY));
  for (const [k, t] of [['Spine', .28], ['Spine1', .58], ['Spine2', .86]]) { const y = hipsY + (nb - hipsY) * t; J[k] = P3(cx, y, zAt(y)); }
  J.Neck = P3(cx, nb, zAt(nb));
  const hz = zAt(y1 - .01 * H);
  J.Head = P3(cx, y1 - .02 * H, hz);                       // thấp hơn đỉnh cổ một chút để vòng đỉnh cổ bám hẳn vào xương đầu
  J.HeadTop_End = P3(cx, Math.max(o.headTop || 0, y1 + .08 * H), hz);

  // điểm nối đầu: tâm + bề rộng đỉnh cổ
  const top = i => Y(i) > y1 - .02 * H; let t0 = 1e9, t1 = -1e9;
  for (let i = 0; i < n; i++) if (top(i)) { if (X(i) < t0) t0 = X(i); if (X(i) > t1) t1 = X(i); }
  const nt = {x: avg(top, X) ?? cx, y: y1, z: avg(top, Z) ?? zc, w: Math.max(t1 - t0, .02 * H)};
  return {J, meta: {fingers: !!o.fingers, tilt, m, wr, H, cx, y0, y1, crotch, fz, armStart, ay, half, nt, sName}};
}

/** parts: [{pos:Float32Array, index:ArrayLike<number>}] → [{skinIndex:Uint16Array(4n), skinWeight:Float32Array(4n)}]
 *  Trọng số theo khoảng cách tới đoạn xương, giới hạn theo vùng (chân/tay/thân) để không nhiễm chéo, rồi làm mượt theo lưới. */
export function computeWeights(parts, A, {smooth = 6, lambda = .6, spatial = 3, radius = .02, kneeSoft = 0, kneePow = 6, loosePull = .6} = {}) {
  const {J, meta: M} = A, H = M.H, ORDER = boneOrder(M.fingers), NBN = ORDER.length, bid = new Map(ORDER.map((n, i) => [n, i]));
  const SEG = [['Hips', 'Hips', 'Spine'], ['Spine', 'Spine', 'Spine1'], ['Spine1', 'Spine1', 'Spine2'], ['Spine2', 'Spine2', 'Neck'], ['Neck', 'Neck', 'Head'], ['Head', 'Head', 'HeadTop_End']];
  for (const s of ['Left', 'Right']) SEG.push([s + 'Shoulder', s + 'Shoulder', s + 'Arm'], [s + 'Arm', s + 'Arm', s + 'ForeArm'], [s + 'ForeArm', s + 'ForeArm', s + 'Hand'], [s + 'Hand', s + 'Hand', M.fingers ? s + 'HandMiddle1' : s + 'HandEnd'],
    [s + 'UpLeg', s + 'UpLeg', s + 'Leg'], [s + 'Leg', s + 'Leg', s + 'Foot'], [s + 'Foot', s + 'Foot', s + 'ToeBase'], [s + 'ToeBase', s + 'ToeBase', s + 'Toe_End']);
  if (M.fingers) for (const s of ['Left', 'Right']) for (const f of FNAMES) for (let i = 1; i <= 3; i++) SEG.push([s + 'Hand' + f + i, s + 'Hand' + f + i, s + 'Hand' + f + (i + 1)]);
  const si = nm => SEG.findIndex(s => s[0] === nm), set = names => names.map(si);
  const TORSO = set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']), HIP = set(['Hips', 'Spine']), LEG = {}, ARM = {};
  for (const s of ['Left', 'Right']) { LEG[s] = set(['UpLeg', 'Leg', 'Foot', 'ToeBase'].map(x => s + x)); ARM[s] = set(['Shoulder', 'Arm', 'ForeArm', 'Hand'].map(x => s + x)); if (M.fingers) ARM[s] = ARM[s].concat(set(FINGER_BONES.filter(b => b.startsWith(s) && !b.endsWith('4')))); }
  const LIMB = new Set(); for (const s of ['Left', 'Right']) for (const b of ['UpLeg', 'Leg', 'Arm', 'ForeArm']) LIMB.add(si(s + b));
  const soft_e = kneeSoft * H, soft_p = kneePow, LEGS = new Set([...LEG.Left, ...LEG.Right]);
  const segBone = SEG.map(s => bid.get(s[0])), A_ = SEG.map(s => J[s[1]]), B_ = SEG.map(s => J[s[2]]);
  const dseg = (x, y, z, k) => {
    const a = A_[k], b = B_[k], bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
    let t = ((x - a.x) * bx + (y - a.y) * by + (z - a.z) * bz) / (bx * bx + by * by + bz * bz || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(x - a.x - t * bx, y - a.y - t * by, z - a.z - t * bz);
  };

  // hàn các đỉnh trùng vị trí (đường nối UV) để chúng có cùng trọng số
  const q = H * 2e-5, map = new Map(), U = [], uid = parts.map(p => {
    const u = new Uint32Array(p.pos.length / 3);
    for (let i = 0; i < u.length; i++) {
      const x = p.pos[3 * i], y = p.pos[3 * i + 1], z = p.pos[3 * i + 2], k = Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q);
      let id = map.get(k); if (id === undefined) { id = U.length / 3; map.set(k, id); U.push(x, y, z); } u[i] = id;
    } return u;
  });
  const nU = U.length / 3, W = new Float32Array(nU * NBN), e = .012 * H;
  // hình học tay lấy từ CÁC KHỚP THỰC TẾ (kể cả điểm người dùng đã kéo tay), không dùng số đo tự động ban đầu
  const half2 = (a, b) => (Math.abs(J[a].x - M.cx) + Math.abs(J[b].x - M.cx)) / 2;
  const armX = half2('LeftArm', 'RightArm'), handX = half2('LeftHand', 'RightHand'), armY = (J.LeftArm.y + J.RightArm.y) / 2;
  for (let u = 0; u < nU; u++) {
    const x = U[3 * u], y = U[3 * u + 1], z = U[3 * u + 2], dx = x - M.cx, a = Math.abs(dx), s = M.sName(dx >= 0 ? 1 : -1);
    let st, ls = 0, band = false;      // ls ∈ [0,1]: mức "vải rộng" (váy, áo dài loe) — chuyển DẦN, không bật/tắt đột ngột
    const ramp = (v, lo, hi) => v <= lo ? 0 : v >= hi ? 1 : (v - lo) / (hi - lo);
    if (y < M.crotch + .1 * H) {
      st = y < M.crotch - .02 * H ? LEG[s] : LEG[s].concat(HIP); band = true;
      // đồ rộng (váy, ống quần loe) nằm xa trục chân → chịu ảnh hưởng của CẢ HAI chân + hông, không chia cứng trái/phải
      let dOwn = 1e9; for (const k of LEG[s]) dOwn = Math.min(dOwn, dseg(x, y, z, k)); ls = ramp(dOwn, .04 * H, .10 * H);
    } else if (a > armX + .05 * H) st = ARM[s];
    else {
      st = TORSO; if (a > armX * .85 && y > armY - .16 * H) st = st.concat(ARM[s]);
      // váy / áo dài loe: gấu nằm CAO hơn đáy chậu nhưng vẫn xa trục thân → cũng nhận weight từ hai chân (eo vẫn bám thân)
      if (y < M.crotch + .34 * H && !st.some(k => ARM[s].includes(k))) {
        let dAx = 1e9; for (const k of TORSO) dAx = Math.min(dAx, dseg(x, y, z, k));
        ls = ramp(dAx, .06 * H, .14 * H) * (1 - ramp(y, M.crotch + .24 * H, M.crotch + .34 * H));
      }
    }
    if (a > .5 * armX) {      // đỉnh gần trục tay (vai→khuỷu→cổ tay) hơn thân/chân thì thuộc tay: đúng cả khi tay chéo hoặc điểm vai bị kéo
      let da = 1e9, dr = 1e9; for (const k of ARM[s]) da = Math.min(da, dseg(x, y, z, k)); for (const k of TORSO.concat(LEG[s])) dr = Math.min(dr, dseg(x, y, z, k));
      if (da < .7 * dr) { st = ARM[s]; ls = 0; }
    }
    const ee = M.fingers && a > handX ? .004 * H : e;   // vùng bàn tay: ngón sát nhau nên cho vùng chuyển rất hẹp
    const ext = ls > 0 ? (band ? LEG.Left.concat(LEG.Right, HIP) : LEG.Left.concat(LEG.Right)).filter(k => !st.includes(k)) : [], base = st.length;
    if (ext.length) st = st.concat(ext);
    let dm = 1e9; const d = st.map((k, i) => {
      let v = dseg(x, y, z, k);
      if (ls > 0) { if (i >= base) v += (1 - ls) * (1 - ls) * .5 * H; if (LEGS.has(k)) v *= 1 - ls * (1 - loosePull); }   // chân/hông chỉ "vào cuộc" dần theo ls; vải rộng bị kéo gần chân hơn
      if (v < dm) dm = v; return v;
    });
    let kn = -1; d.forEach((v, i) => { if (v === dm) kn = st[i]; });
    const soft = LIMB.has(kn), e2 = ls > 0 ? ee + ls * (.04 * H - ee) : soft ? Math.max(ee, soft_e) : ee, pw = ls > 0 ? 6 - 3 * ls : soft ? soft_p : 6;   // vải rộng: vùng chuyển rộng + mềm để váy cong theo chân thay vì gãy
    let sum = 0; st.forEach((k, i) => { const r = (dm + e2) / (d[i] + e2), w = Math.pow(r, pw); W[u * NBN + segBone[k]] = w; sum += w; });
    for (let j = 0; j < NBN; j++) W[u * NBN + j] /= sum;
  }
  // làm mượt trọng số dọc theo cạnh lưới
  const E = []; parts.forEach((p, k) => { const ix = p.index, u = uid[k]; for (let i = 0; i + 2 < ix.length; i += 3) E.push(u[ix[i]], u[ix[i + 1]], u[ix[i + 1]], u[ix[i + 2]], u[ix[i + 2]], u[ix[i]]); });
  if (E.length) {
    const acc = new Float32Array(nU * NBN), c = new Float32Array(nU);
    for (let it = 0; it < smooth; it++) {
      acc.fill(0); c.fill(0);
      for (let k = 0; k < E.length; k += 2) { const a = E[k] * NBN, b = E[k + 1] * NBN; for (let j = 0; j < NBN; j++) { acc[a + j] += W[b + j]; acc[b + j] += W[a + j]; } c[E[k]]++; c[E[k + 1]]++; }
      for (let u = 0; u < nU; u++) if (c[u]) for (let j = 0; j < NBN; j++) W[u * NBN + j] = (1 - lambda) * W[u * NBN + j] + lambda * acc[u * NBN + j] / c[u];
    }
  }
  // làm mượt theo KHÔNG GIAN: các mảnh rời nhau (tay áo, váy, áo khoác lớp ngoài…) không nối cạnh lưới với thân nên
  // phép làm mượt trên không bắt được chúng → trọng số nhảy đột ngột ở chỗ giáp nhau, mesh bị rách / vỡ khi xoay xương.
  if (spatial > 0 && nU > 1) {
    const R = radius * H, R2 = R * R, cell = new Map(), key = (i, j, k) => i * 73856093 ^ j * 19349663 ^ k * 83492791, cc = new Int32Array(nU * 3);
    for (let u = 0; u < nU; u++) {
      const i = Math.floor(U[3 * u] / R), j = Math.floor(U[3 * u + 1] / R), k = Math.floor(U[3 * u + 2] / R); cc[3 * u] = i; cc[3 * u + 1] = j; cc[3 * u + 2] = k;
      const kk = key(i, j, k); let a = cell.get(kk); if (!a) cell.set(kk, a = []); a.push(u);
    }
    const nb = new Array(nU);
    for (let u = 0; u < nU; u++) {
      const l = [], x = U[3 * u], y = U[3 * u + 1], z = U[3 * u + 2];
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
        const a = cell.get(key(cc[3 * u] + di, cc[3 * u + 1] + dj, cc[3 * u + 2] + dk)); if (!a) continue;
        for (const v of a) if (v !== u) { const dx = U[3 * v] - x, dy = U[3 * v + 1] - y, dz = U[3 * v + 2] - z; if (dx * dx + dy * dy + dz * dz <= R2) l.push(v); }
        if (l.length > 48) break;
      }
      nb[u] = l;
    }
    const nw = new Float32Array(nU * NBN);
    for (let it = 0; it < spatial; it++) {
      for (let u = 0; u < nU; u++) {
        const l = nb[u], o = u * NBN;
        if (!l.length) { for (let j = 0; j < NBN; j++) nw[o + j] = W[o + j]; continue; }
        for (let j = 0; j < NBN; j++) nw[o + j] = 0;
        for (const v of l) { const q = v * NBN; for (let j = 0; j < NBN; j++) nw[o + j] += W[q + j]; }
        const inv = .5 / l.length; for (let j = 0; j < NBN; j++) nw[o + j] = .5 * W[o + j] + inv * nw[o + j];
      }
      W.set(nw);
    }
  }
  // giữ 4 trọng số lớn nhất
  return parts.map((p, k) => {
    const n = p.pos.length / 3, skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), u = uid[k];
    for (let i = 0; i < n; i++) {
      const top = [[0, 0], [0, 0], [0, 0], [0, 0]];
      for (let j = 0; j < NBN; j++) { const w = W[u[i] * NBN + j]; if (w > top[3][0]) { top[3] = [w, j]; top.sort((p1, p2) => p2[0] - p1[0]); } }
      const s = top.reduce((a, t) => a + t[0], 0) || 1;
      for (let m = 0; m < 4; m++) { skinIndex[i * 4 + m] = top[m][1]; skinWeight[i * 4 + m] = top[m][0] / s; }
    }
    return {skinIndex, skinWeight};
  });
}
