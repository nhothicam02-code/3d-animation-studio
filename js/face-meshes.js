import * as THREE from 'three';
import {auth, readJSON, repoRaw, ghPutText, setSrc} from './character-kit.js';
import * as C from './face-packs-core.js';
export * from './face-packs-core.js';

/* ---------------- Thư viện facepacks/ (quét git-tree, dự phòng manifest) ---------------- */
let LIBP = null;
export async function scanPacks() {
  const {repo, token} = auth();
  try {
    const r = await fetch('https://api.github.com/repos/' + repo + '/git/trees/main?recursive=1', {
      cache: 'no-store', headers: {Accept: 'application/vnd.github+json', ...(token ? {Authorization: 'Bearer ' + token} : {})}
    });
    if (r.ok) {
      const j = await r.json();
      const lib = C.libFromPackPaths((j.tree || []).filter(x => x.type === 'blob').map(x => x.path));
      if (Object.values(lib).some(p => Object.keys(p).length)) return {lib, source: 'git'};
    }
  } catch (e) { /* thử manifest */ }
  const m = await readJSON(C.PACKS_DIR + '/manifest.json', null);
  if (m && m.parts) {
    const lib = C.emptyPackLib();
    for (const p of C.PACK_PARTS) lib[p.id] = m.parts[p.id] || {};
    return {lib, source: 'manifest'};
  }
  return {lib: C.emptyPackLib(), source: 'none'};
}
export const packLib = (force = false) => (force || !LIBP) ? (LIBP = scanPacks().then(r => r.lib).catch(() => C.emptyPackLib())) : LIBP;
export async function syncPackManifest(lib) {
  const old = await readJSON(C.PACKS_DIR + '/manifest.json', null);
  if (old && JSON.stringify(old.parts) === JSON.stringify(lib)) return false;
  await ghPutText(C.PACKS_DIR + '/manifest.json', JSON.stringify({version: 1, updatedAt: new Date().toISOString(), parts: lib}, null, 2), 'Update facepacks manifest');
  return true;
}

/* ---------------- Texture: UV glTF nên flipY = false ---------------- */
const TEX = new Map();
export function packTex(path) {
  let e = TEX.get(path);
  if (e) return e;
  e = {tex: null, failed: false, ready: null};
  TEX.set(path, e);
  const im = new Image();
  im.crossOrigin = 'anonymous';
  e.ready = new Promise(res => {
    im.onload = () => {
      const t = new THREE.Texture(im);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; e.tex = t; res(true);
    };
    setSrc(im, path, () => { e.failed = true; res(false); });
  });
  return e;
}

/** Kiểm tra mesh rời trong model: bộ phận nào có, thiếu gì, lỗi gì (cho trang Custom báo khi import). */
export function inspectFaceMeshes(model) {
  const found = {}, issues = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    const part = C.partOfMeshName(o.name);
    if (!part) return;
    (found[part] || (found[part] = [])).push(o.name);
    if (!o.geometry || !o.geometry.attributes.uv) { issues.push(o.name + ': thiếu UV'); return; }
    const uv = o.geometry.attributes.uv; let lo = 1e9, hi = -1e9;
    for (let i = 0; i < uv.count; i++) for (const v of [uv.getX(i), uv.getY(i)]) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo < -0.001 || hi > 1.001) issues.push(o.name + ': UV nằm ngoài 0..1 (' + lo.toFixed(2) + '…' + hi.toFixed(2) + ')');
    if (!o.isSkinnedMesh) issues.push(o.name + ': chưa skin → sẽ không chạy theo đầu nếu đầu nghiêng/gật');
  });
  const missing = C.PACK_PARTS.map(p => p.id).filter(id => !found[id]);
  return {found, missing, issues};
}

/* ---------------- Bộ điều khiển: gán ảnh vào các mesh rời ---------------- */
export function createPackDriver(model, packs = {}) {
  const targets = Object.fromEntries(C.PACK_PARTS.map(p => [p.id, []]));
  const order = {brows: 21, eyes: 22, nose: 23, mouth: 24};
  model.traverse(o => {
    if (!o.isMesh) return;
    const part = C.partOfMeshName(o.name);
    if (!part) return;
    const mat = new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2 - order[part] * 0.01, polygonOffsetUnits: -2
    });
    targets[part].push({part, mesh: o, orig: o.material, vis: o.visible, ro: o.renderOrder, mat});
  });
  let cur = {...packs};
  const seed = (model.id || 0) % 11;
  const restore = part => { for (const tg of targets[part]) { tg.mesh.material = tg.orig; tg.mesh.visible = tg.vis; tg.mesh.renderOrder = tg.ro; } };
  const hide = list => { for (const tg of list) tg.mesh.visible = false; };

  return {
    has: part => targets[part].length > 0,
    found: () => Object.fromEntries(C.PACK_PARTS.map(p => [p.id, targets[p.id].length > 0])),
    /** Thay TOÀN BỘ lựa chọn kiểu. Bộ phận không còn kiểu → trả mesh về material gốc. */
    setPacks(p) { for (const part in targets) if (cur[part] && !(p && p[part])) restore(part); cur = {...(p || {})}; },
    getPacks: () => ({...cur}),
    /** e = biểu cảm v3 · t giây · alpha 0..1 · lib thư viện · lip {open, set?} khi đang nói.
     *  Bộ phận chưa chọn kiểu thì giữ nguyên mesh gốc. */
    update(e, t, alpha, lib, lip = null) {
      for (const p of C.PACK_PARTS) {
        const list = targets[p.id]; if (!list.length) continue;
        const pack = cur[p.id]; if (!pack) continue;
        const cfg = C.isV3(e) && e.parts ? e.parts[p.id] : null;
        if (!cfg || cfg.show === false) { hide(list); continue; }
        let {frames} = C.resolveFrames(lib, p.id, pack, cfg.emo), k;
        if (lip && p.id === 'mouth') {
          if (frames.length < 2) frames = (lib.mouth && lib.mouth[pack] && lib.mouth[pack][lip.set || C.LIP_EMOTION]) || frames;
          k = C.lipFrame(frames.length, lip.open);
        } else k = C.frameIdx(frames.length, t, cfg.fps, cfg.loop);
        if (cfg.blink && p.id === 'eyes') {
          const bf = C.resolveFrames(lib, 'eyes', pack, 'chop').frames, bi = C.blinkFrame(bf.length, t, seed);
          if (bi >= 0) { frames = bf; k = bi; }
        }
        if (!frames.length) { hide(list); continue; }
        const te = packTex(frames[k]);
        if (!te.tex) { if (te.failed) hide(list); continue; }   // đang tải: giữ khung cũ
        for (const tg of list) {
          tg.mesh.material = tg.mat; tg.mesh.renderOrder = order[p.id];
          if (tg.mat.map !== te.tex) { const first = !tg.mat.map; tg.mat.map = te.tex; if (first) tg.mat.needsUpdate = true; }
          tg.mat.opacity = alpha; tg.mesh.visible = true;
        }
      }
    },
    async preload(e, lib) {
      const ps = [];
      for (const p of C.PACK_PARTS) {
        const cfg = C.isV3(e) && e.parts && e.parts[p.id], pack = cur[p.id];
        if (!cfg || !pack || cfg.show === false) continue;
        for (const f of C.resolveFrames(lib, p.id, pack, cfg.emo).frames) ps.push(packTex(f).ready);
        const x = lib[p.id] && lib[p.id][pack];
        if (p.id === 'mouth' && x && x[C.LIP_EMOTION]) for (const f of x[C.LIP_EMOTION]) ps.push(packTex(f).ready);
        if (p.id === 'eyes' && cfg.blink && x && x.chop) for (const f of x.chop) ps.push(packTex(f).ready);
      }
      await Promise.all(ps);
    },
    dispose() { for (const part in targets) { restore(part); for (const tg of targets[part]) tg.mat.dispose(); } }
  };
}
