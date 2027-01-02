// Thân giả dùng cho test váy: xương chậu (trụ elip) + hai đùi (capsule) có thể vung trước/sau quanh khớp hông.
// Hệ toạ độ "cục bộ" = hệ toạ độ center = hệ rig.rest (eo váy ở y = 0, mét). Thế giới = M · cục bộ (xoay quanh y + dời).
import * as THREE from './three.mjs';
export const BODY = {yaw: 0, p: [0, 0, 0], swing: 0, swingR: 0, M: new THREE.Matrix4(), Minv: new THREE.Matrix4()};
export function setPose({yaw = 0, p = [0, 0, 0], swing = 0, swingR = swing} = {}) {
  BODY.yaw = yaw; BODY.p = p; BODY.swing = swing; BODY.swingR = swingR;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  BODY.M.elements = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, p[0], p[1], p[2], 1];
  BODY.Minv.copy(BODY.M).invert();
  return BODY.M;
}
setPose();
const PEL = {a: 0.155, b: 0.105, y0: -0.16, y1: 0.12}, THIGH_R = 0.08, THIGH_L = 0.42, HIP_Y = -0.10, HIP_X = 0.085;
function capsule(x, y, z, sx, th) {
  const hx = sx * HIP_X, hy = HIP_Y, hz = 0, kx = hx, ky = hy - THIGH_L * Math.cos(th), kz = hz + THIGH_L * Math.sin(th);
  const ax = kx - hx, ay = ky - hy, az = kz - hz, px = x - hx, py = y - hy, pz = z - hz;
  const t = Math.min(Math.max((px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az), 0), 1);
  return Math.hypot(px - ax * t, py - ay * t, pz - az * t) - THIGH_R;
}
function pelvis(x, y, z) {
  const f = Math.hypot(x / PEL.a, z / PEL.b) || 1e-9, g = Math.hypot(x / (PEL.a * PEL.a * f), z / (PEL.b * PEL.b * f)) || 1e-9;
  const dxz = (f - 1) / g, dy = Math.max(PEL.y0 - y, y - PEL.y1);
  return dxz <= 0 && dy <= 0 ? Math.max(dxz, dy) : Math.hypot(Math.max(dxz, 0), Math.max(dy, 0));
}
/** Khoảng cách có dấu từ điểm cục bộ tới mặt thân (âm = trong thân). th: góc vung đùi trái / phải. */
export function localSD(x, y, z, thL = BODY.swing, thR = BODY.swingR) { return Math.min(pelvis(x, y, z), capsule(x, y, z, -1, thL), capsule(x, y, z, 1, thR)); }
const _v = new THREE.Vector3();
function grad(x, y, z) {
  const e = 1e-3, gx = localSD(x + e, y, z) - localSD(x - e, y, z), gy = localSD(x, y + e, z) - localSD(x, y - e, z), gz = localSD(x, y, z + e) - localSD(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
const col = {
  version: 0, hasRest: true,
  update() { return true; },
  restProbe(x, y, z) { return localSD(x, y, z, 0, 0); },
  hit: 1, nx: 0, ny: 1, nz: 0,
  restContact(x, y, z) { return localSD(x, y, z, 0, 0); },
  contact(x, y, z) {   // bản mượt của probe: ở đây thân giả đã là SDF trơn nên trùng probe; ghi thêm pháp tuyến thế giới
    _v.set(x, y, z).applyMatrix4(BODY.Minv);
    const sd = localSD(_v.x, _v.y, _v.z), n = grad(_v.x, _v.y, _v.z), e = BODY.M.elements;
    col.nx = e[0] * n[0] + e[4] * n[1] + e[8] * n[2]; col.ny = e[1] * n[0] + e[5] * n[1] + e[9] * n[2]; col.nz = e[2] * n[0] + e[6] * n[1] + e[10] * n[2];
    return sd;
  },
  probe(x, y, z) { _v.set(x, y, z).applyMatrix4(BODY.Minv); return localSD(_v.x, _v.y, _v.z); },
  pushVec(v, req, maxPush) {
    _v.copy(v).applyMatrix4(BODY.Minv);
    const sd = localSD(_v.x, _v.y, _v.z);
    if (sd >= req) return false;
    const n = grad(_v.x, _v.y, _v.z), amt = Math.min(req - sd, maxPush), e = BODY.M.elements;
    col.nx = e[0] * n[0] + e[4] * n[1] + e[8] * n[2]; col.ny = e[1] * n[0] + e[5] * n[1] + e[9] * n[2]; col.nz = e[2] * n[0] + e[6] * n[1] + e[10] * n[2];   // như collider thật: pushVec để lại pháp tuyến ở col.nx/ny/nz
    v.x += col.nx * amt; v.y += col.ny * amt; v.z += col.nz * amt;
    return true;
  }
};
col.pushSmooth = col.pushVec;
export const getBodyCollider = () => col;
