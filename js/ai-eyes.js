/* 👁 Cho chatbot bên ngoài "thấy" tài nguyên: ảnh lưới + số đo, đóng gói zip. */
import * as THREE from 'three';
import { makeZip } from './body-split.js';

const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const txt = s => new TextEncoder().encode(s);
const jpg = c => new Promise((ok, no) => c.toBlob(b => b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), no) : no(Error('trình duyệt không tạo được ảnh')), 'image/jpeg', .82));
const limit = (p, s = 25) => new Promise((ok, no) => { const t = setTimeout(() => no(Error('quá ' + s + ' giây')), s * 1000); p.then(ok, no).finally(() => clearTimeout(t)); });
const r2 = v => Math.round(v * 100) / 100;

async function sheets(files, prefix, items, w, h, cols, rows, draw) {
  for (let p = 0; p * cols * rows < items.length; p++) {
    const part = items.slice(p * cols * rows, (p + 1) * cols * rows);
    const c = cv(cols * w, Math.ceil(part.length / cols) * (h + 20)), g = c.getContext('2d');
    g.fillStyle = '#888'; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < part.length; i++) {
      const x = (i % cols) * w, y = Math.floor(i / cols) * (h + 20);
      try { await draw(part[i], g, x, y + 20); } catch (e) { console.warn('[ai-eyes]', part[i].id, e); }
      g.fillStyle = '#000'; g.fillRect(x, y, w, 20);
      g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(part[i].id + ' | ' + part[i].name, x + 4, y + 15, w - 8);
    }
    files.push({ name: `anh/${prefix}-${p + 1}.jpg`, bytes: await jpg(c) });
  }
}

/* load(char) → {r, free}; getClip(r,id) → AnimationClip; bgUrl(bg) → url */
export async function directorZip({ prompt, chars, anims, bgs, load, getClip, bgUrl, progress }) {
  const files = [], info = { nhanVat: {}, clip: {} };
  const ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#9aa3ad');
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 2), sun, new THREE.GridHelper(6, 6));
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 50);
  const shot = (w, h) => { ren.setSize(w, h, false); cam.aspect = w / h; cam.position.set(0, 1.1, 5); cam.lookAt(0, .9, 0); cam.updateProjectionMatrix(); ren.render(scene, cam); return ren.domElement; };
  let base = null;
  try {
    await sheets(files, 'nhan-vat', chars, 256, 320, 5, 4, async (c, g, x, y) => {
      progress('Chụp nhân vật ' + c.name);
      const a = await limit(load(c), 60); scene.add(a.r.g); a.r.g.updateMatrixWorld(true);
      const s = new THREE.Box3().setFromObject(a.r.g).getSize(new THREE.Vector3());
      info.nhanVat[c.id] = { cao_m: r2(s.y), ngang_m: r2(s.x), day_m: r2(s.z) };
      g.drawImage(shot(256, 320), x, y);
      if (!base) base = a; else { scene.remove(a.r.g); a.free(); }
    });
    if (base) {
      const r = base.r, bone = re => { let b; r.o.traverse(n => { if (!b && n.isBone && re.test(n.name)) b = n; }); return b; };
      const B = { hips: bone(/hips$/i), head: bone(/head$/i), l: bone(/lefthand$/i), r: bone(/righthand$/i) };
      const pos = b => b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
      r.g.updateMatrixWorld(true); const hip0 = pos(B.hips).y || 1;
      await sheets(files, 'clip', anims, 384, 160, 4, 8, async (a, g, x, y) => {
        progress('Chụp clip ' + a.name);
        const clip = await limit(getClip(r, a.id)); if (!clip) return;
        r.mx.stopAllAction(); r.mx.clipAction(clip).play();
        let first, move = 0, low = 9, up = false;
        for (let i = 0; i < 9; i++) {
          r.mx.setTime(clip.duration * i / 9); r.g.updateMatrixWorld(true);
          const h = pos(B.hips); first ||= h; move = Math.max(move, Math.hypot(h.x - first.x, h.z - first.z));
          low = Math.min(low, h.y / hip0); if (B.head) up ||= Math.max(pos(B.l).y, pos(B.r).y) > pos(B.head).y;
          if (i % 3 === 0) g.drawImage(shot(128, 160), x + i / 3 * 128, y);
        }
        info.clip[a.id] = { giay: r2(clip.duration), di_chuyen_m: r2(move), hong_thap_nhat: r2(low), tay_cao_qua_dau: up };
      });
    }
    await sheets(files, 'nen', bgs, 384, 192, 4, 6, async (b, g, x, y) => {
      progress('Thu nhỏ nền ' + b.name);
      const img = new Image(); img.crossOrigin = 'anonymous'; img.src = bgUrl(b); await limit(img.decode()); g.drawImage(img, x, y, 384, 192);
    });
  } finally { if (base) { scene.remove(base.r.g); base.free(); } ren.dispose(); ren.forceContextLoss(); }
  files.push({ name: 'prompt.txt', bytes: txt(prompt) }, { name: 'du-lieu.json', bytes: txt(JSON.stringify(info)) });
  return new Blob([makeZip(files)], { type: 'application/zip' });
}

/* 🎥 Đạo diễn tự do: máy quay theo keyframe, đèn, đường đi nhân vật (toạ độ mét). */
export const FREE_GUIDE = `

=== TỰ DO NHƯ BLENDER (ưu tiên hơn luật camera ở trên) ===
Toạ độ mét: x ngang, y cao, z về phía trước; nhân vật rot 0 nhìn +z. Dùng chiều cao trong du-lieu.json để đặt máy. Trong MỖI cảnh, thêm:
"shots": [{"start":0,"dur":4,"shake":"none|handheld|shake","keys":[{"t":0,"pos":[0,1.4,4],"look":[0,1.1,0],"fov":35},{"t":4,"pos":[2,1.6,2],"look":[0,1.3,0],"fov":28}]}]  (máy tự do, t tính từ đầu shot; phủ kín cảnh; thay cho "camera")
"moves": [{"who":"A","keys":[{"t":0,"pos":[-2,0,0],"rot":90},{"t":3,"pos":[-0.7,0,0],"rot":90}]}]  (t tính từ đầu cảnh; nhớ kèm clip đi/chạy)
"lights": [{"type":"point|spot|dir|hemi|amb","color":"#ffd9a0","intensity":25,"pos":[2,3,2],"yaw":20,"pitch":-50,"angle":35}]  (intensity gợi ý: point 25, spot 60, dir 2.2, hemi 1.5, amb 0.6; đã thêm đèn thì phải đủ sáng)
Đừng để máy xuyên người hay chui xuống sàn.
Cảnh dùng nền 360° thì thêm "bg360": {"xoay":0,"zoom":1,"cao_may_chup":1.5,"nang":0}. xoay (-180..180 độ) chọn hướng nền; zoom (0.5..3) >1 làm đồ vật trong nền to lên; cao_may_chup (mét, 0 = tắt) gắn sàn ảnh vào sàn nhân vật; nang (-3..3 m) dời nền lên / xuống. Nhân vật lơ lửng, chìm sàn hoặc lệch cỡ so với bàn ghế thì chỉnh các số này.
Bắt buộc dùng "shots", không dùng "camera". Mỗi shot có ít nhất 2 keys và máy phải di chuyển rõ (đẩy vào, vòng quanh, lia theo nhân vật); chỉ giữ tĩnh khi cần nhấn cảm xúc.`;

const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d;
const v3 = (a, d) => d.map((x, i) => num(a?.[i], x));
const nid = () => 'ai' + Math.random().toString(36).slice(2, 10);

export function applyFree(raw, scenes) {
  const list = Array.isArray(raw) ? raw : raw?.scenes || [];
  scenes.forEach((s, i) => {
    const rs = list[i] || {};
    for (const m of rs.moves || []) {
      const k = (rs.chars || []).findIndex(c => c.ref === m.who), ch = s.chars[k];
      const keys = [...(m.keys || [])].sort((a, b) => a.t - b.t);
      if (!ch || !keys.length) continue;
      ch.kf = { ...ch.kf,
        pos: keys.map(q => ({ t: num(q.t, 0), v: v3(q.pos, [ch.x, 0, ch.z]) })),
        rot: keys.map(q => ({ t: num(q.t, 0), v: [0, num(q.rot, ch.rot), 0] })) };
    }
    if (rs.lights?.length) s.lights = rs.lights.slice(0, 8).map((l, n) => {
      const [x, y, z] = v3(l.pos, [2, 3, 2]);
      return { id: nid(), name: 'Đèn AI ' + (n + 1), lt: ['point', 'spot', 'dir', 'hemi', 'amb'].includes(l.type) ? l.type : 'point', on: true,
        color: l.color || '#ffffff', color2: '#666070', intensity: num(l.intensity, 2), x, y, z, rot: num(l.yaw, 0), rx: num(l.pitch, -50), angle: num(l.angle, 35), penumbra: .4 };
    });
    if (rs.bg360) {
      const b = rs.bg360, lim = (v, d, lo, hi) => Math.max(lo, Math.min(hi, num(v, d)));
      s.env = { preset: 'sky', ...s.env, rot: lim(b.xoay, 0, -180, 180), pzoom: lim(b.zoom, 1, .5, 3), pgh: lim(b.cao_may_chup, 0, 0, 5), poff: lim(b.nang, 0, -3, 3) };
    }
    const shots = (rs.shots || []).filter(h => h.keys?.length);
    if (!shots.length) return;
    /* shots → keyframe thật của Camera (tab Keyframe); 'hold' ở mốc cuối = cắt cảnh */
    for (const tr of s.tracks) tr.items = tr.items.filter(x => x.type !== 'cam');
    const kf = { pos: [], rot: [], scl: [] };
    const sorted = [...shots].sort((a, b) => num(a.start, 0) - num(b.start, 0));
    sorted.forEach((h, n) => {
      const start = Math.max(0, num(h.start, 0)), dur = Math.max(.3, num(h.dur, 3));
      const next = sorted[n + 1] ? num(sorted[n + 1].start, start + dur) : Infinity;
      const keys = [...h.keys].sort((a, b) => a.t - b.t);
      if (keys.length === 1) keys.push({ ...keys[0], t: dur });
      keys.forEach((q, j) => {
        const t = Math.min(start + num(q.t, 0), next - 1 / 30), e = j === keys.length - 1 ? 'hold' : 'ease';
        const put = (g, v) => kf[g].push({ id: nid(), t, v, e });
        put('pos', v3(q.pos, [0, 1.4, 4])); put('rot', v3(q.look, [0, 1, 0])); put('scl', [num(q.fov, 35)]);
      });
      s.duration = Math.max(s.duration, Math.ceil(start + dur));
    });
    s.camk = { id: nid(), name: 'Camera', isCam: true, kf };
  });
}

/* 🔁 Ảnh cảnh đã dựng + JSON hiện tại → chatbot tự soát và sửa. */
export async function reviewZip(rows, json) {
  const files = [];
  for (let p = 0; p * 4 < rows.length; p++) {
    const part = rows.slice(p * 4, p * 4 + 4), w = part[0].cells[0].c.width, h = part[0].cells[0].c.height;
    const c = cv(w * 5, part.length * (h + 24)), g = c.getContext('2d');
    part.forEach((row, i) => {
      const y = i * (h + 24);
      g.fillStyle = '#000'; g.fillRect(0, y, c.width, 24);
      g.font = '14px sans-serif'; g.fillStyle = '#fff'; g.fillText(row.label, 6, y + 17);
      row.cells.forEach((x, j) => { g.drawImage(x.c, j * w, y + 24); g.fillStyle = '#ff0'; g.fillText(x.cap, j * w + 6, y + 42); });
    });
    files.push({ name: `canh-${p + 1}.jpg`, bytes: await jpg(c) });
  }
  files.push({ name: 'kich-ban.json', bytes: txt(json) }, { name: 'prompt.txt', bytes: txt(`Đây là ảnh các cảnh đã dựng từ kịch bản của bạn (mỗi hàng 1 cảnh: 4 thời điểm + ảnh nhìn từ trên). Xem HẾT ảnh rồi soát: tay chân xuyên người / tư thế gãy (sửa customActions), đứng chồng hoặc quay lưng nhau, máy xuyên người / cắt đầu / lệch khung, quá tối hoặc cháy sáng. Chỉ sửa chỗ lỗi, rồi trả lại TOÀN BỘ JSON.${FREE_GUIDE}`) });
  return new Blob([makeZip(files)], { type: 'application/zip' });
}
