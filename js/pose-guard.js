import * as THREE from 'three';
import {keyOf} from './retarget.js';

/**
 * Chống XUYÊN THỊT cho mọi clip (hiện có và sau này) bằng CHÍNH MESH THÂN của nhân vật.
 * Chạy SAU khi mixer đã đặt xương của khung hình, đẩy tay / chân ra khỏi thân bằng cách XOAY xương (không đổi độ dài, không đụng mesh).
 *
 *  - Thân: lấy các đỉnh mẫu của mesh thân (không phải đồ mặc), skin theo xương hiện tại, gom những đỉnh thuộc hông / cột sống / cổ (và đùi, cho vùng hông xuống) thành
 *    BẢN ĐỒ BÁN KÍNH quanh trục thân: với mỗi độ cao × góc → bán kính ngoài cùng của thân. Dựng lại mỗi khung (thân cúi / nghiêng vẫn đúng).
 *  - Tay / chân: bán kính từng đoạn (cánh tay, cẳng tay, bàn tay, đùi, cẳng chân) đo từ chính các đỉnh bị xương đó chi phối (đo một lần, lưu theo model).
 *  - Điểm mẫu dọc tay nằm trong bán kính thân + bán kính đoạn tay → xoay xương đẩy ra; hai chân thì đẩy nhau ra. Lực tỉ lệ độ lún → liên tục, không bật nhảy.
 *  - Model không có mesh thân có skin (hoặc thiếu xương): dùng hình trụ elip dựng từ xương hông / vai thay thế.
 * Mỗi khung tính lại từ pose gốc của clip nên deterministic: tua / xuất video giống hệt xem trước.
 * makeGuard(T) nhận lớp toán (three) để test được ngoài trình duyệt; `guardPose` dùng three thật.
 */
const NEED = ['hips', 'lArm', 'lFore', 'lHand', 'rArm', 'rFore', 'rHand', 'lUp', 'rUp'];
const KEYS = NEED.concat(['spine', 'spine1', 'spine2', 'neck', 'head', 'lSho', 'rSho', 'lLeg', 'lFoot', 'rLeg', 'rFoot']);
const SKIP_NAME = /eye|lash|brow|hair|teeth|tooth|tongue|cornea|iris|pupil/i;
const G = {torso: 1, lArm: 2, lFore: 3, lHand: 4, rArm: 5, rFore: 6, rHand: 7, lUp: 8, lLeg: 9, lFoot: 10, rUp: 11, rLeg: 12, rFoot: 13};
const MAX_SAMPLES = 7000, NT = 28, NA = 36, T0 = -1.6, T1 = 1.35;
const MAX_ARM = 0.5, MAX_FORE = 0.7, MAX_HAND = 0.6, MAX_LEG = 0.2;   // TỔNG góc tối đa (rad) được lệch khỏi pose gốc của clip: ~29° / 40° / 34° / 11°
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const segDist = (p, a, b) => { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1); return len(sub(p, add(a, mul(ab, t)))); };

export function makeGuard(T) {
  const cache = new WeakMap(), tv = new T.Vector3(), tq = new T.Quaternion(), pq = new T.Quaternion(), dq = new T.Quaternion(), ax = new T.Vector3();
  const wpos = b => { b.getWorldPosition(tv); return [tv.x, tv.y, tv.z]; };

  function bonesOf(root) {
    let c = cache.get(root);
    if (c) return c;
    c = {};
    root.traverse(o => { if (!o.isBone) return; const k = keyOf(o.name); if (KEYS.includes(k) && !c[k]) c[k] = o; });
    c.ok = NEED.every(k => c[k]);
    c.codeOf = new Map();
    for (const [k, code] of [['hips', G.torso], ['spine', G.torso], ['spine1', G.torso], ['spine2', G.torso], ['neck', G.torso], ['lArm', G.lArm], ['lFore', G.lFore], ['lHand', G.lHand], ['rArm', G.rArm], ['rFore', G.rFore], ['rHand', G.rHand],
      ['lUp', G.lUp], ['lLeg', G.lLeg], ['lFoot', G.lFoot], ['rUp', G.rUp], ['rLeg', G.rLeg], ['rFoot', G.rFoot], ['head', 0], ['lSho', 0], ['rSho', 0]]) if (c[k]) c.codeOf.set(c[k], code);
    cache.set(root, c);
    return c;
  }
  const isPiece = m => { for (let o = m; o; o = o.parent) if ((o.userData && o.userData.pieceUid) || /^holder_/.test(o.name || '')) return true; return false; };
  /** Các mesh thân có skin + đỉnh mẫu (chỉ số + nhóm xương chi phối chính). Dựng một lần, dựng lại khi hình học đổi (Body Shape). */
  function bodyOf(root, B) {
    const meshes = [];
    root.traverse(o => {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry || isPiece(o)) return;
      const g = o.geometry.attributes, mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!g || !g.position || !g.skinIndex || !g.skinWeight) return;
      if (SKIP_NAME.test(o.name || '') || mats.some(m => m && SKIP_NAME.test(m.name || ''))) return;
      meshes.push(o);
    });
    const key = meshes.map(m => m.geometry.uuid + ':' + m.geometry.attributes.position.count + ':' + m.geometry.attributes.position.version).join('|');
    let d = B.body;
    if (d && d.key === key) return d;
    d = {key, sets: [], radii: null};
    let total = 0; for (const m of meshes) total += m.geometry.attributes.position.count;
    const stride = Math.max(1, Math.ceil(total / MAX_SAMPLES));
    for (const m of meshes) {
      const bones = m.skeleton.bones, code = bones.map(b => { for (let o = b; o; o = o.parent) { const c = B.codeOf.get(o); if (c !== undefined) return c; } return 0; });
      const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, n = m.geometry.attributes.position.count, idx = [], grp = [];
      for (let i = 0; i < n; i++) {
        if (stride > 1 && (Math.imul(i, 2654435761) >>> 0) % stride) continue;
        const w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], ix = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
        let bi = 0; for (let c = 1; c < 4; c++) if (w[c] > w[bi]) bi = c;
        const g = code[ix[bi]] || 0;
        if (g) { idx.push(i); grp.push(g); }
      }
      if (idx.length && typeof m.applyBoneTransform === 'function') d.sets.push({mesh: m, idx: Int32Array.from(idx), grp: Uint8Array.from(grp)});
    }
    B.body = d;
    return d;
  }
  const sv = new T.Vector3();
  /** Gọi f(code, x, y, z) cho mọi đỉnh mẫu ở pose hiện tại (thế giới). */
  function eachSample(d, f) {
    for (const s of d.sets) {
      s.mesh.skeleton.update();
      for (let q = 0; q < s.idx.length; q++) { s.mesh.applyBoneTransform(s.idx[q], sv); sv.applyMatrix4(s.mesh.matrixWorld); f(s.grp[q], sv.x, sv.y, sv.z); }
    }
  }
  function limbRadii(d, B, La, Lt) {   // bán kính từng đoạn = trung vị khoảng cách từ đỉnh tới đoạn xương
    if (d.radii) return d.radii;
    const seg = {};
    const tip = (h, f) => { const ph = wpos(h), pf = wpos(f); return [ph, add(ph, mul(sub(ph, pf), 0.4))]; };
    for (const s of ['l', 'r']) {
      seg[G[s + 'Arm']] = [wpos(B[s + 'Arm']), wpos(B[s + 'Fore'])]; seg[G[s + 'Fore']] = [wpos(B[s + 'Fore']), wpos(B[s + 'Hand'])]; seg[G[s + 'Hand']] = tip(B[s + 'Hand'], B[s + 'Fore']);
      if (B[s + 'Leg'] && B[s + 'Foot']) { seg[G[s + 'Up']] = [wpos(B[s + 'Up']), wpos(B[s + 'Leg'])]; seg[G[s + 'Leg']] = [wpos(B[s + 'Leg']), wpos(B[s + 'Foot'])]; }
    }
    const acc = {};
    eachSample(d, (g, x, y, z) => { const sg = seg[g]; if (!sg) return; (acc[g] = acc[g] || []).push(segDist([x, y, z], sg[0], sg[1])); });
    const fb = {[G.lArm]: 0.14 * La, [G.lFore]: 0.125 * La, [G.lHand]: 0.15 * La, [G.lUp]: 0.19 * Lt, [G.lLeg]: 0.13 * Lt};
    const R = {};
    for (const g of Object.values(G)) {
      const a = acc[g], base = g > 7 && g < 11 ? g : g > 10 ? g - 3 : g > 4 ? g - 3 : g;
      if (a && a.length >= 8) { a.sort((p, q) => p - q); R[g] = a[Math.floor(a.length * 0.5)]; } else R[g] = fb[base] || 0.04;
    }
    d.radii = R;
    return R;
  }
  function rotateBone(b, axis, ang) {   // xoay xương quanh gốc của nó theo trục THẾ GIỚI
    b.getWorldQuaternion(tq);
    ax.set(axis[0], axis[1], axis[2]);
    dq.setFromAxisAngle(ax, ang);
    tq.premultiply(dq);
    if (b.parent) { b.parent.getWorldQuaternion(pq); tq.premultiply(pq.invert()); }
    b.quaternion.copy(tq);
    b.updateMatrixWorld(true);
  }
  /** Giới hạn TỔNG độ lệch của `bone` so với pose gốc của clip (q0 = {x,y,z,w} cục bộ) ≤ max (rad): chống bẻ quái dị khi nhiều vòng chỉnh cộng dồn. */
  function limitTotal(bone, q0, max) {
    const q = bone.quaternion;
    // d = q0⁻¹ · q  (xoay cục bộ đã thêm vào)
    let dx = -q0.x * q.w + q0.w * q.x - q0.y * q.z + q0.z * q.y, dy = -q0.y * q.w + q0.w * q.y - q0.z * q.x + q0.x * q.z,
        dz = -q0.z * q.w + q0.w * q.z - q0.x * q.y + q0.y * q.x, dw = q0.w * q.w + q0.x * q.x + q0.y * q.y + q0.z * q.z;
    if (dw < 0) { dx = -dx; dy = -dy; dz = -dz; dw = -dw; }
    const s = Math.hypot(dx, dy, dz), ang = 2 * Math.atan2(s, dw);
    if (ang <= max || s < 1e-9) return;
    const sn = Math.sin(max / 2) / s, cx = dx * sn, cy = dy * sn, cz = dz * sn, cw = Math.cos(max / 2);   // cùng trục, góc = max
    bone.quaternion.copy({x: q0.w * cx + q0.x * cw + q0.y * cz - q0.z * cy, y: q0.w * cy - q0.x * cz + q0.y * cw + q0.z * cx, z: q0.w * cz + q0.x * cy - q0.y * cx + q0.z * cw, w: q0.w * cw - q0.x * cx - q0.y * cy - q0.z * cz});
    bone.updateMatrixWorld(true);
  }
  /** Xoay `bone` quanh gốc để ĐẨY RA CÁC điểm mẫu đang lún. pts = [{p, r}], pen(p, r) → vectơ đẩy hoặc null.
   *  Trước đây chỉ lấy điểm lún sâu nhất (argmax) → khi điểm sâu nhất đổi chỗ giữa hai khung, trục xoay đổi hẳn → cánh tay giật / bị bẻ.
   *  Nay lấy bình phương tối thiểu có trọng số theo độ lún: ω = Σ w·(v × d) / Σ w·|v|², w = |d| → liên tục theo pose (điểm mới lún có w≈0 nên không làm nhảy). */
  function step(bone, pts, pen, maxAng, lim) {
    const J = wpos(bone);
    let ox = 0, oy = 0, oz = 0, den = 0;
    for (const s of pts) {
      const d = pen(s.p, s.r); if (!d) continue;
      const v = sub(s.p, J), l2 = dot(v, v); if (l2 < 1e-10) continue;
      const vh = mul(v, 1 / Math.sqrt(l2)), dp = sub(d, mul(vh, dot(d, vh))), w = len(dp); if (w < 1e-6) continue;
      const c = cross(v, dp);   // (v × d)/|v|² = góc cần xoay của riêng điểm này
      ox += w * c[0] / l2; oy += w * c[1] / l2; oz += w * c[2] / l2; den += w;
    }
    if (den < 1e-9) return false;
    const om = [ox / den, oy / den, oz / den], m = len(om);
    if (m < 1e-6) return false;
    rotateBone(bone, mul(om, 1 / m), Math.min(Math.asin(Math.min(1, m)), maxAng) * 0.9);
    if (lim) limitTotal(bone, lim.q0, lim.max);
    return true;
  }
  const along = (a, b, fr) => fr.map(f => lerp3(a, b, f));

  /** Chỉnh pose hiện tại của `root` (đối tượng chứa xương). opt.k nhân độ dày thân (1 = chuẩn), opt.mesh=false để dùng hình trụ elip thay vì mesh. Trả số vòng chỉnh đã áp. */
  function guard(root, opt) {
    const B = bonesOf(root);
    if (!B.ok) return 0;
    const k = (opt && +opt.k) || 1;
    root.updateMatrixWorld(true);
    const H = wpos(B.hips), C = wpos(B.spine2 || B.neck || B.lArm), lU = wpos(B.lUp), rU = wpos(B.rUp), lA = wpos(B.lArm), rA = wpos(B.rArm);
    let u = sub(C, H); const ulen = len(u);
    if (ulen < 1e-5) return 0;
    u = mul(u, 1 / ulen);
    let rv = add(sub(lU, rU), sub(lA, rA)); rv = unit(sub(rv, mul(u, dot(rv, u))));
    const f = unit(cross(rv, u)), hipD = len(sub(lU, rU)), shoD = len(sub(lA, rA));
    const a0 = hipD * 0.8 * k, a1 = shoD * 0.44 * k, b0 = a0 * 0.78, b1 = a1 * 0.72;
    const La = len(sub(wpos(B.lFore), lA)) || 0.25, Lt = B.lLeg ? len(sub(wpos(B.lLeg), lU)) : 0.4;
    const ellR = (t, th) => { const tt = clamp(t, 0, 1), a = a0 + (a1 - a0) * tt, b = b0 + (b1 - b0) * tt, c = Math.cos(th) / a, s = Math.sin(th) / b; return 1 / Math.hypot(c, s); };
    // bản đồ bán kính quanh trục thân: ellipse làm nền, đè bằng mesh thân nếu có
    const map = new Float32Array(NT * NA), hit = new Uint8Array(NT * NA);
    const body = !(opt && opt.mesh === false) ? bodyOf(root, B) : null, useMesh = !!(body && body.sets.length);
    let R = null;
    if (useMesh) {
      R = limbRadii(body, B, La, Lt);
      eachSample(body, (g, x, y, z) => {
        if (g !== G.torso && g !== G.lUp && g !== G.rUp && g !== G.lLeg && g !== G.rLeg) return;
        const d = [x - H[0], y - H[1], z - H[2]], t = dot(d, u) / ulen;
        if (g !== G.torso && t > 0.1) return;   // đùi chỉ góp cho vùng hông trở xuống
        const bi = Math.floor((t - T0) / (T1 - T0) * NT); if (bi < 0 || bi >= NT) return;
        const px = dot(d, rv), pz = dot(d, f), th = Math.atan2(pz, px), ai = Math.min(NA - 1, Math.floor((th + Math.PI) / (2 * Math.PI) * NA)), rho = Math.hypot(px, pz), i = bi * NA + ai;
        if (rho > map[i]) map[i] = rho; hit[i] = 1;
      });
    }
    for (let bi = 0; bi < NT; bi++) for (let ai = 0; ai < NA; ai++) {
      const i = bi * NA + ai;
      if (!hit[i]) map[i] = ellR(T0 + (bi + 0.5) / NT * (T1 - T0), (ai + 0.5) / NA * 2 * Math.PI - Math.PI);
    }
    const mapAt = (t, th) => {
      const tf = clamp((t - T0) / (T1 - T0) * NT - 0.5, 0, NT - 1), af = (th + Math.PI) / (2 * Math.PI) * NA - 0.5, t0 = Math.floor(tf), t1 = Math.min(NT - 1, t0 + 1), ft = tf - t0;
      let a0i = Math.floor(af); const fa = af - a0i; a0i = (a0i + NA) % NA; const a1i = (a0i + 1) % NA;
      const m = (r, c) => map[r * NA + c];
      return (m(t0, a0i) * (1 - fa) + m(t0, a1i) * fa) * (1 - ft) + (m(t1, a0i) * (1 - fa) + m(t1, a1i) * fa) * ft;
    };
    const skin = 0.006 * (La / 0.27);   // lớp áo mỏng
    const penTorso = (p, r, side) => {
      const d = sub(p, H), t = dot(d, u) / ulen;
      if (t < T0 || t > T1) return null;
      let x = dot(d, rv); const z = dot(d, f);
      x = side * Math.abs(x);   // điểm vắt qua đường giữa thân vẫn bị đẩy về phía vai của chính tay đó
      if (Math.abs(x) < 1e-4 && Math.abs(z) < 1e-4) x = side * 1e-3;
      const rho = Math.hypot(x, z), th = Math.atan2(z, x), need = mapAt(t, th) + skin + r;
      if (rho >= need) return null;
      const cap = 0.15 * ulen, push = Math.min(need - rho, cap);
      return add(mul(rv, x / rho * push), mul(f, z / rho * push));
    };
    const rad = (code, fb) => (R && R[code]) || fb;
    let n = 0;
    const q0 = new Map(), keep = b => { if (b) q0.set(b, {x: b.quaternion.x, y: b.quaternion.y, z: b.quaternion.z, w: b.quaternion.w}); };
    for (const k2 of ['lArm', 'lFore', 'lHand', 'rArm', 'rFore', 'rHand', 'lUp', 'lLeg', 'rUp', 'rLeg']) keep(B[k2]);   // pose gốc của clip (cục bộ)
    const LIM = b => ({q0: q0.get(b), max: b === B.lArm || b === B.rArm ? MAX_ARM : b === B.lFore || b === B.rFore ? MAX_FORE : b === B.lHand || b === B.rHand ? MAX_HAND : MAX_LEG});
    for (const s of ['l', 'r']) {
      const arm = B[s + 'Arm'], fore = B[s + 'Fore'], hand = B[s + 'Hand'], side = s === 'l' ? 1 : -1;
      const pen = (p, r) => penTorso(p, r, side), rA_ = rad(G[s + 'Arm'], 0.14 * La), rF = rad(G[s + 'Fore'], 0.125 * La), rH = rad(G[s + 'Hand'], 0.15 * La);
      for (let it = 0; it < 4; it++) {
        let moved = false;
        const pa = wpos(arm), pf = wpos(fore);
        moved = step(arm, along(pa, pf, [0.3, 0.55, 0.8]).map(p => ({p, r: rA_})), pen, 0.6, LIM(arm)) || moved;
        const pf2 = wpos(fore), ph2 = wpos(hand), tip = add(ph2, mul(sub(ph2, pf2), 0.4));
        moved = step(fore, along(pf2, ph2, [0.35, 0.65, 0.95]).map(p => ({p, r: rF})).concat(along(ph2, tip, [0.6, 1]).map(p => ({p, r: rH}))), pen, 0.6, LIM(fore)) || moved;
        const ph3 = wpos(hand), pf3 = wpos(fore), tip3 = add(ph3, mul(sub(ph3, pf3), 0.4));
        moved = step(hand, along(ph3, tip3, [0.6, 1]).map(p => ({p, r: rH})), pen, 0.5, LIM(hand)) || moved;
        if (!moved) break;
        n++;
      }
    }
    if (B.lLeg && B.rLeg && B.lFoot && B.rFoot) {
      const rU1 = rad(G.lUp, 0.19 * Lt), rL1 = rad(G.lLeg, 0.13 * Lt), rU2 = rad(G.rUp, 0.19 * Lt), rL2 = rad(G.rLeg, 0.13 * Lt);
      const rr = {l: [rU1, rL1], r: [rU2, rL2]};
      const segs = s => { const a = wpos(B[s + 'Up']), b = wpos(B[s + 'Leg']), c = wpos(B[s + 'Foot']); return [[a, b, rr[s][0]], [b, c, rr[s][1]]]; };
      const penLeg = other => (p, r) => {
        let best = null, bd = 0;
        for (const [a, b, q] of other) {
          const ab = sub(b, a), tt = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1), c = add(a, mul(ab, tt)), dv = sub(p, c), dist = len(dv), need = (r + q) * 0.85 - dist - 0.004 * (Lt / 0.44);
          if (need > bd && dist > 1e-6) { bd = need; best = mul(dv, 0.5 * need / dist); }   // mỗi chân tự lùi nửa đoạn
        }
        return best;
      };
      for (let it = 0; it < 3; it++) {
        let moved = false;
        for (const s of ['l', 'r']) {
          const o = s === 'l' ? 'r' : 'l', pen = penLeg(segs(o)), up = B[s + 'Up'], lg = B[s + 'Leg'], ft = B[s + 'Foot'];
          moved = step(up, along(wpos(up), wpos(lg), [0.35, 0.65, 0.95]).map(p => ({p, r: rr[s][0]})), pen, 0.12, LIM(up)) || moved;
          moved = step(lg, along(wpos(lg), wpos(ft), [0.35, 0.65, 0.95]).map(p => ({p, r: rr[s][1]})), pen, 0.12, LIM(lg)) || moved;
        }
        if (!moved) break;
        n++;
      }
    }
    return n;
  }
  return {guard, bonesOf};
}
const real = makeGuard(THREE);
/** Chống xuyên thịt cho pose hiện tại của model (gọi sau mixer.update). */
export const guardPose = (root, opt) => real.guard(root, opt);
