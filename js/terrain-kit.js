import * as THREE from 'three';
// Lưới độ cao: h lưu số nguyên (đơn vị 0.1 m), phủ x −30…30, z −45…15
export const TN = 65, TS = 60, X0 = -30, Z0 = -45;
const C = TS / (TN - 1);
export function heightAt(T, x, z) {
  if (!T || !T.h) return 0;
  const u = (x - X0) / C, v = (z - Z0) / C, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= TN - 1 || j >= TN - 1) return 0;
  const a = u - i, b = v - j, g = (i, j) => T.h[j * TN + i];
  return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) / 10;
}
export function sculpt(T, mode, x, z, r) {
  const old = T.h.slice();
  for (let j = 1; j < TN - 1; j++) for (let i = 1; i < TN - 1; i++) {
    const d = Math.hypot(X0 + i * C - x, Z0 + j * C - z); if (d >= r) continue;
    const k = j * TN + i, f = (1 - (d / r) ** 2) ** 2;
    let v = old[k];
    if (mode === 'up') v += 5 * f;
    else if (mode === 'down') v -= 5 * f;
    else if (mode === 'flat') v *= 1 - .6 * f;
    else v += ((old[k - 1] + old[k + 1] + old[k - TN] + old[k + TN]) / 4 - v) * f;
    T.h[k] = Math.max(0, Math.min(150, Math.round(v)));
  }
  T.r = (T.r || 0) + 1;
}
export function createTerrain(scene) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({vertexColors: true}));
  mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
  let sig = '';
  const rock = new THREE.Color('#857a6e'), snow = new THREE.Color('#f4f7fb'), c = new THREE.Color();
  return {
    update(T, ground, show) {
      mesh.visible = !!(show && T && T.h); if (!mesh.visible) return;
      const s = T.h.join() + ground; if (s === sig) return; sig = s;
      const pos = [], col = [], idx = [], g = new THREE.Color(ground);
      for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) {
        const y = T.h[j * TN + i] / 10; pos.push(X0 + i * C, y + .005, Z0 + j * C);
        c.copy(g).lerp(rock, Math.min(1, Math.max(0, (y - 2) / 2))).lerp(snow, Math.min(1, Math.max(0, (y - 7) / 2)));
        col.push(c.r, c.g, c.b);
      }
      for (let j = 0; j < TN - 1; j++) for (let i = 0; i < TN - 1; i++) {
        const a = j * TN + i, b = a + 1, d = a + TN, e = d + 1;
        if (T.h[a] || T.h[b] || T.h[d] || T.h[e]) idx.push(a, d, b, b, d, e);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals(); mesh.geometry.dispose(); mesh.geometry = geo;
    },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
  };
}
