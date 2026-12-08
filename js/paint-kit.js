/* Trình vẽ lên texture (canvas 2D) — module độc lập, không phụ thuộc three / GitHub.
   openPainter({
     title,                 // tiêu đề thanh trên
     image,                 // ImageBitmap | canvas | img: ảnh đang vẽ (kích thước giữ nguyên khi lưu)
     ref,                   // (tuỳ chọn) ảnh tham chiếu nằm DƯỚI, chỉ để nhìn (vd ảnh nền khi vẽ biểu cảm), không bị sửa
     refLabel,              // (tuỳ chọn) nhãn ô bật / tắt lớp tham chiếu
     saveLabel,             // (tuỳ chọn) chữ trên nút lưu
     fileName,              // (tuỳ chọn) tên file khi bấm “Tải PNG”
     onSave: async (blob, {width, height}) => {},   // ném lỗi nếu thất bại (đặt err.silent = true nếu lỗi đã được báo ở nơi khác)
     onClose: () => {}
   }) → {close(), el}
   Cọ: Tròn · Vuông (pixel) · Bút dẹt · Phun sơn · Phấn / cọ khô · Bọt biển (+ Tẩy dùng cùng bộ cọ), Chọn màu (pipette), Đổ màu.
   Màu, cỡ, độ trong suốt (theo từng nét, nét đè lên nhau không đậm dần), độ cứng, làm mượt, đối xứng, hoàn tác / làm lại, zoom / kéo / pinch. */

export const BRUSHES = [
  {id: 'round',  name: 'Tròn',          icon: '●', spacing: 0.08, hard: true},
  {id: 'pixel',  name: 'Vuông (pixel)', icon: '▪', spacing: 0.2},
  {id: 'flat',   name: 'Bút dẹt',       icon: '▬', spacing: 0.06, angle: true},
  {id: 'spray',  name: 'Phun sơn',      icon: '⁘', spacing: 0.18, hard: true},
  {id: 'chalk',  name: 'Phấn / cọ khô', icon: '▒', spacing: 0.12, hard: true},
  {id: 'sponge', name: 'Bọt biển',      icon: '☁', spacing: 0.25, hard: true}
];
const PALETTE = ['#000000', '#ffffff', '#7f7f7f', '#ff4d6d', '#ff8c42', '#ffd23f', '#66d6a3', '#3bb2e8', '#5a67ff', '#9a83ff', '#c85cff',
  '#f8d9c4', '#f2c9a5', '#e0a982', '#c68863', '#9b6a4a', '#6f4630', '#3b2418'];
const LS_KEY = 'paintkit.v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return {r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255}; };
const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const isHex = s => /^#[0-9a-f]{6}$/i.test(s);
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; } },
  set(o) { try { localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch (e) { /* không lưu được thì thôi */ } }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const CSS = `
.pk-root{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:var(--bg,#101116);color:var(--text,#f4f5f8);font:13px Inter,system-ui,Segoe UI,sans-serif;-webkit-user-select:none;user-select:none}
.pk-root *{box-sizing:border-box}
.pk-root button{font:inherit;border:1px solid var(--line,#303442);border-radius:9px;padding:6px 10px;background:var(--panel2,#222531);color:inherit;cursor:pointer;font-weight:650;width:auto}
.pk-root button:hover:not(:disabled){border-color:var(--accent,#9a83ff)}.pk-root button:disabled{opacity:.4;cursor:not-allowed}
.pk-root button.on{border-color:var(--accent,#9a83ff);background:#2a2740}
.pk-root button.pri{background:var(--accent,#9a83ff);border-color:var(--accent,#9a83ff);color:#171322}
.pk-root button.dng{color:var(--red,#ff8585)}
.pk-top{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 10px;border-bottom:1px solid var(--line,#303442);background:#14151c}
.pk-top .ttl{font-weight:800;font-size:14px;margin-right:6px;max-width:34vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pk-top .sp{flex:1}.pk-top .sep{width:1px;height:22px;background:var(--line,#303442);margin:0 2px}
.pk-top .zl{min-width:48px;text-align:center;color:var(--muted,#9da3b4);font-variant-numeric:tabular-nums}
.pk-body{flex:1;min-height:0;display:grid;grid-template-columns:54px minmax(0,1fr) 290px}
.pk-tools{display:flex;flex-direction:column;gap:6px;padding:8px 6px;border-right:1px solid var(--line,#303442);background:var(--panel,#191b24);overflow:auto}
.pk-tools button{padding:8px 0;font-size:18px;line-height:1;position:relative}
.pk-tools button small{display:block;font-size:9px;font-weight:600;color:var(--muted,#9da3b4);margin-top:3px}
.pk-stage{position:relative;overflow:hidden;background:#0b0c10;touch-action:none;cursor:crosshair;min-width:0}
.pk-world{position:absolute;left:0;top:0;transform-origin:0 0;background:repeating-conic-gradient(#2a2d3a 0 25%,#1c1e28 0 50%) 0 0/var(--cb2,32px) var(--cb2,32px);box-shadow:0 0 0 1px #000,0 8px 30px #0008}
.pk-world canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.pk-cur{position:absolute;left:0;top:0;border:1px solid #fff;box-shadow:0 0 0 1px #000a,inset 0 0 0 1px #000a;border-radius:50%;pointer-events:none;display:none;transform:translate(-50%,-50%)}
.pk-cur.sq{border-radius:0}
.pk-side{border-left:1px solid var(--line,#303442);background:var(--panel,#191b24);overflow:auto;padding:10px}
.pk-side h4{margin:12px 0 6px;font-size:12px;color:var(--muted,#9da3b4);font-weight:700;letter-spacing:.04em;text-transform:uppercase}.pk-side h4:first-child{margin-top:0}
.pk-col{display:flex;gap:8px;align-items:center}
.pk-col input[type=color]{width:52px;height:40px;padding:0;border:1px solid var(--line,#303442);border-radius:9px;background:none;cursor:pointer;flex:none}
.pk-col input[type=text]{flex:1;min-width:0;width:auto;background:var(--panel2,#222531);color:inherit;border:1px solid var(--line,#303442);border-radius:9px;padding:8px;font:inherit;font-family:ui-monospace,Menlo,monospace;outline:none}
.pk-sw{display:grid;grid-template-columns:repeat(9,1fr);gap:4px;margin-top:8px}
.pk-sw i{aspect-ratio:1;border-radius:5px;border:1px solid #0008;cursor:pointer;display:block}
.pk-sw i:hover{outline:2px solid var(--accent,#9a83ff)}
.pk-bg{display:grid;grid-template-columns:1fr 1fr;gap:6px}.pk-bg button{text-align:left;display:flex;gap:6px;align-items:center;padding:7px 8px}.pk-bg button b{font-size:16px;width:18px;text-align:center}
.pk-sl{margin:8px 0}.pk-sl label{display:flex;justify-content:space-between;color:var(--muted,#9da3b4);font-size:12px;margin:0 0 3px}.pk-sl label b{color:var(--text,#f4f5f8);font-variant-numeric:tabular-nums}
.pk-sl input[type=range]{width:100%;padding:0;margin:0;accent-color:var(--accent,#9a83ff)}
.pk-ck{display:flex;gap:8px;align-items:center;margin:8px 0;color:var(--text,#f4f5f8);cursor:pointer}.pk-ck input{width:auto;margin:0;accent-color:var(--accent,#9a83ff)}
.pk-note{color:var(--muted,#9da3b4);font-size:11px;line-height:1.45;margin-top:10px}
.pk-st{padding:6px 12px;border-top:1px solid var(--line,#303442);background:#14151c;color:var(--muted,#9da3b4);font-size:12px;min-height:30px;display:flex;justify-content:space-between;gap:12px}
.pk-st.good #pkMsg,.pk-st .good{color:var(--green,#66d6a3)}.pk-st .bad{color:var(--red,#ff8585)}
.pk-hide{display:none!important}
@media(max-width:820px){
 .pk-body{grid-template-columns:48px minmax(0,1fr);grid-template-rows:minmax(0,1fr) 44%}
 .pk-side{grid-column:1/3;border-left:0;border-top:1px solid var(--line,#303442)}
 .pk-top .ttl{max-width:30vw}
}`;

function ensureStyle() {
  if (document.getElementById('pk-style')) return;
  const s = document.createElement('style'); s.id = 'pk-style'; s.textContent = CSS; document.head.appendChild(s);
}

export function openPainter(opts) {
  ensureStyle();
  const img = opts.image, W = img.width, H = img.height;
  if (!W || !H) throw Error('Ảnh rỗng, không mở được trình vẽ.');
  const saved = store.get();
  const S = {
    tool: 'brush', brush: saved.brush || 'round', color: isHex(saved.color || '') ? saved.color : '#ff4d6d',
    size: clamp(+saved.size || 40, 1, 600), opacity: clamp(+saved.opacity || 100, 1, 100), hard: clamp(saved.hard ?? 80, 0, 100),
    smooth: clamp(saved.smooth ?? 20, 0, 95), angle: clamp(saved.angle ?? 45, 0, 180), tol: clamp(saved.tol ?? 32, 0, 255),
    mirror: false, pressure: saved.pressure !== false, showRef: true, recent: Array.isArray(saved.recent) ? saved.recent.filter(isHex).slice(0, 18) : []
  };
  const persist = () => store.set({brush: S.brush, color: S.color, size: S.size, opacity: S.opacity, hard: S.hard, smooth: S.smooth, angle: S.angle, tol: S.tol, pressure: S.pressure, recent: S.recent});

  /* ---------- DOM ---------- */
  const root = document.createElement('div'); root.className = 'pk-root';
  root.innerHTML =
    '<div class="pk-top"><span class="ttl" id="pkTtl"></span>' +
    '<button id="pkUndo" title="Hoàn tác (Ctrl+Z)">↶</button><button id="pkRedo" title="Làm lại (Ctrl+Shift+Z)">↷</button><span class="sep"></span>' +
    '<button id="pkZo" title="Thu nhỏ">−</button><span class="zl" id="pkZl">100%</span><button id="pkZi" title="Phóng to">＋</button><button id="pkFit" title="Vừa khung (0)">Vừa</button><button id="pk11" title="100% (1)">1:1</button>' +
    '<span class="sp"></span><button id="pkRevert" title="Bỏ mọi nét vẽ chưa lưu, về bản đã lưu gần nhất (hoàn tác được)">↺ Hoàn nguyên</button><button id="pkDl">⬇ Tải PNG</button>' +
    '<button class="pri" id="pkSave"></button><button id="pkClose">✕ Đóng</button></div>' +
    '<div class="pk-body"><div class="pk-tools" id="pkTools"></div>' +
    '<div class="pk-stage" id="pkStage"><div class="pk-world" id="pkWorld"><canvas id="pkRef"></canvas><canvas id="pkArt"></canvas></div><div class="pk-cur" id="pkCur"></div></div>' +
    '<div class="pk-side" id="pkSide"></div></div>' +
    '<div class="pk-st"><span id="pkMsg"></span><span id="pkInfo"></span></div>';
  document.body.appendChild(root);
  const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
  const $ = id => root.querySelector('#' + id);
  $('pkTtl').textContent = opts.title || 'Vẽ texture';
  $('pkSave').textContent = opts.saveLabel || '💾 Ghi đè bản cũ';

  const stage = $('pkStage'), world = $('pkWorld'), refCv = $('pkRef'), artCv = $('pkArt'), cursor = $('pkCur');
  world.style.width = W + 'px'; world.style.height = H + 'px';
  artCv.width = W; artCv.height = H; refCv.width = W; refCv.height = H;
  const art = artCv.getContext('2d');
  art.drawImage(img, 0, 0, W, H);
  if (opts.ref) { const rc = refCv.getContext('2d'); rc.drawImage(opts.ref, 0, 0, W, H); } else refCv.classList.add('pk-hide');
  const strokeCv = mk(W, H), sctx = strokeCv.getContext('2d');
  let original = mk(W, H); original.getContext('2d').drawImage(artCv, 0, 0);   // “bản đã lưu” để Hoàn nguyên
  let dirty = false, busy = false, closed = false;

  /* ---------- Lịch sử (ảnh chụp toàn canvas trước mỗi thao tác) ---------- */
  const MAXSTEPS = clamp(Math.floor(320e6 / (W * H * 4)), 3, 40);
  const undoS = [], redoS = [];
  const snapshot = () => { const c = mk(W, H); c.getContext('2d').drawImage(artCv, 0, 0); return c; };
  const pushUndo = snap => { undoS.push(snap); while (undoS.length > MAXSTEPS) undoS.shift(); redoS.length = 0; syncUI(); };
  const restore = c => { art.clearRect(0, 0, W, H); art.drawImage(c, 0, 0); };
  function undo() { if (stroke || !undoS.length) return; redoS.push(snapshot()); restore(undoS.pop()); markDirty(); syncUI(); }
  function redo() { if (stroke || !redoS.length) return; undoS.push(snapshot()); restore(redoS.pop()); markDirty(); syncUI(); }
  const markDirty = () => { dirty = true; syncUI(); };

  /* ---------- Hiển thị: zoom / kéo ---------- */
  const V = {x: 0, y: 0, z: 1};
  function applyView() {
    world.style.transform = 'translate(' + V.x + 'px,' + V.y + 'px) scale(' + V.z + ')';
    world.style.setProperty('--cb2', (32 / V.z) + 'px');
    artCv.style.imageRendering = refCv.style.imageRendering = V.z >= 2 ? 'pixelated' : 'auto';
    $('pkZl').textContent = Math.round(V.z * 100) + '%'; updateCursorSize();
  }
  const stageRect = () => stage.getBoundingClientRect();
  function fit() { const r = stageRect(); V.z = clamp(Math.min((r.width - 40) / W, (r.height - 40) / H), 0.02, 32); V.x = (r.width - W * V.z) / 2; V.y = (r.height - H * V.z) / 2; applyView(); }
  function zoomAt(cx, cy, nz) { nz = clamp(nz, 0.02, 32); const ix = (cx - V.x) / V.z, iy = (cy - V.y) / V.z; V.z = nz; V.x = cx - ix * nz; V.y = cy - iy * nz; applyView(); }
  const zoomCenter = f => { const r = stageRect(); zoomAt(r.width / 2, r.height / 2, V.z * f); };
  const toImg = (cx, cy) => { const r = stageRect(); return {x: (cx - r.left - V.x) / V.z, y: (cy - r.top - V.y) / V.z}; };

  /* ---------- Bộ cọ ---------- */
  const brushDef = () => BRUSHES.find(b => b.id === S.brush) || BRUSHES[0];
  let stampCache = {key: '', cv: null};
  function roundStamp(size, hard, color) {
    const sz = Math.max(0.5, Math.round(size * 2) / 2), key = sz + '|' + hard + '|' + color;
    if (stampCache.key === key) return stampCache.cv;
    const d = Math.max(2, Math.ceil(sz) + 2), cv = mk(d, d), c = cv.getContext('2d'), r = sz / 2, m = d / 2;
    if (hard >= 0.99) { c.fillStyle = color; c.beginPath(); c.arc(m, m, r, 0, 6.2832); c.fill(); }
    else {
      const {r: R, g: G, b: B} = hexRgb(color), col = a => 'rgba(' + R + ',' + G + ',' + B + ',' + a + ')', g = c.createRadialGradient(m, m, 0, m, m, Math.max(0.5, r));
      g.addColorStop(0, col(1)); g.addColorStop(clamp(hard, 0, 0.98), col(1)); g.addColorStop(1, col(0)); c.fillStyle = g; c.fillRect(0, 0, d, d);
    }
    stampCache = {key, cv}; return cv;
  }
  const grains = {};
  function grain(kind) {   // hạt phấn (nhỏ, mịn) và hạt bọt biển (mảng lớn) — hoạ tiết cố định theo toạ độ ảnh nên các nét đè lên nhau không đậm dần
    if (grains[kind]) return grains[kind];
    const T = 256, cv = mk(T, T), c = cv.getContext('2d');
    if (kind === 'chalk') {
      const id = c.createImageData(T, T);
      for (let i = 0; i < T * T; i++) { const v = Math.random(); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = v < 0.6 ? 255 * (0.55 + 0.45 * Math.random()) : 0; }
      c.putImageData(id, 0, 0);
    } else {
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * T, y = Math.random() * T, r = 2 + Math.random() * 5; c.fillStyle = 'rgba(255,255,255,' + (0.55 + Math.random() * 0.45) + ')';
        for (const [ox, oy] of [[0, 0], [-T, 0], [0, -T], [-T, -T]]) { c.beginPath(); c.arc(x + ox, y + oy, r, 0, 6.2832); c.fill(); }
      }
    }
    return grains[kind] = {cv, pat: null};
  }
  let tmp = null, tmpCtx = null;
  const getTmp = d => { if (!tmp || tmp.width < d || tmp.height < d) { tmp = mk(Math.max(d, 64), Math.max(d, 64)); tmpCtx = tmp.getContext('2d'); } return tmpCtx; };

  /** Vẽ một dấu cọ lên lớp nét (màu đặc; độ trong suốt áp khi ghép). */
  function plot(x, y, size, mirrored, col, seed) {
    const id = S.brush;
    if (id === 'round') { const st = roundStamp(size, S.hard / 100, col); sctx.drawImage(st, x - st.width / 2, y - st.height / 2); }
    else if (id === 'pixel') { const s = Math.max(1, Math.round(size)); sctx.fillStyle = col; sctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s); }
    else if (id === 'flat') {
      const a = S.angle * Math.PI / 180; sctx.fillStyle = col; sctx.beginPath();
      sctx.ellipse(x, y, Math.max(0.6, size / 2), Math.max(0.6, size * 0.12), mirrored ? Math.PI - a : a, 0, 6.2832); sctx.fill();
    } else if (id === 'spray') {
      const n = clamp(Math.round(size * size * 0.03), 2, 320), R = size / 2, ex = 0.5 + (1 - S.hard / 100) * 1.5, dot = Math.max(0.6, size * 0.012 + 0.4);
      sctx.fillStyle = col;
      for (let i = 0; i < n; i++) {
        const r = R * Math.pow(Math.random(), ex), a = Math.random() * 6.2832; sctx.globalAlpha = 0.35 + Math.random() * 0.65;
        if (dot <= 1.2) sctx.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, 1, 1); else { sctx.beginPath(); sctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, dot, 0, 6.2832); sctx.fill(); }
      }
      sctx.globalAlpha = 1;
    } else {   // chalk | sponge
      const st = roundStamp(size, S.hard / 100, col), d = st.width, x0 = Math.round(x - d / 2), y0 = Math.round(y - d / 2), g = grain(id), t = getTmp(d);
      t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, tmp.width, tmp.height); t.drawImage(st, 0, 0);
      t.globalCompositeOperation = 'destination-in'; if (!g.pat) g.pat = t.createPattern(g.cv, 'repeat');
      t.setTransform(1, 0, 0, 1, -x0 - seed.x, -y0 - seed.y); t.fillStyle = g.pat; t.fillRect(x0 + seed.x, y0 + seed.y, d, d); t.setTransform(1, 0, 0, 1, 0, 0);
      sctx.drawImage(tmp, 0, 0, d, d, x0, y0, d, d);
    }
  }

  /* ---------- Nét vẽ ---------- */
  let stroke = null;   // {snap, last, raw, next, rect, seed, sm, pid}
  const effSize = p => { const base = S.size; return S.pressure && p != null && p > 0 && stroke && stroke.pen ? Math.max(1, base * (0.2 + 0.8 * p)) : base; };
  const strokeColor = () => S.tool === 'erase' ? '#000000' : S.color;
  function grow(r, x, y, pad) { r.x0 = Math.min(r.x0, x - pad); r.y0 = Math.min(r.y0, y - pad); r.x1 = Math.max(r.x1, x + pad); r.y1 = Math.max(r.y1, y + pad); }
  function stampAt(x, y, p, seg) {
    const size = effSize(p), col = strokeColor(), pad = size / 2 * 1.6 + 4;
    plot(x, y, size, false, col, stroke.seed); grow(seg, x, y, pad);
    if (S.mirror) { plot(W - x, y, size, true, col, stroke.seed); grow(seg, W - x, y, pad); }
  }
  function segment(a, b, seg) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy); let d = stroke.next;
    while (d <= len) {
      const t = len ? d / len : 0, p = a.p == null ? null : a.p + ((b.p ?? a.p) - a.p) * t;
      stampAt(a.x + dx * t, a.y + dy * t, p, seg);
      d += Math.max(0.5, effSize(p) * (brushDef().spacing));
    }
    stroke.next = d - len;
  }
  function refreshRect(r) {   // ghép lớp nét lên ảnh (theo bản chụp lúc bắt đầu nét) chỉ trong vùng thay đổi
    const x0 = clamp(Math.floor(r.x0), 0, W), y0 = clamp(Math.floor(r.y0), 0, H), x1 = clamp(Math.ceil(r.x1), 0, W), y1 = clamp(Math.ceil(r.y1), 0, H), w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    art.save(); art.clearRect(x0, y0, w, h); art.drawImage(stroke.snap, x0, y0, w, h, x0, y0, w, h);
    art.globalAlpha = S.opacity / 100; art.globalCompositeOperation = S.tool === 'erase' ? 'destination-out' : 'source-over'; art.drawImage(strokeCv, x0, y0, w, h, x0, y0, w, h); art.restore();
    const R = stroke.dirty; R.x0 = Math.min(R.x0, x0); R.y0 = Math.min(R.y0, y0); R.x1 = Math.max(R.x1, x1); R.y1 = Math.max(R.y1, y1);
  }
  function strokeStart(ev) {
    const p = toImg(ev.clientX, ev.clientY), pen = ev.pointerType === 'pen';
    stroke = {snap: snapshot(), last: null, next: 0, seed: {x: Math.floor(Math.random() * 256), y: Math.floor(Math.random() * 256)}, pid: ev.pointerId, pen, dirty: {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9}, raw: {x: p.x, y: p.y, p: pen ? ev.pressure : null}};
    stroke.last = {...stroke.raw};
    const seg = {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9}; segment(stroke.last, stroke.last, seg); refreshRect(seg);
  }
  function strokeMove(ev) {
    if (!stroke) return;
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev], list = evs.length ? evs : [ev], seg = {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9}, k = 1 - S.smooth / 100 * 0.92;
    for (const e of list) {
      const p = toImg(e.clientX, e.clientY); stroke.raw = {x: p.x, y: p.y, p: stroke.pen ? e.pressure : null};
      const a = stroke.last, b = {x: a.x + (p.x - a.x) * k, y: a.y + (p.y - a.y) * k, p: stroke.raw.p};
      segment(a, b, seg); stroke.last = b;
    }
    refreshRect(seg);
  }
  function strokeEnd() {
    if (!stroke) return;
    if (S.smooth > 0) {   // theo kịp con trỏ (nét làm mượt bị trễ)
      const seg = {x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9}; segment(stroke.last, stroke.raw, seg); refreshRect(seg);
    }
    pushUndo(stroke.snap);
    const R = stroke.dirty; if (R.x1 > R.x0) sctx.clearRect(R.x0 - 2, R.y0 - 2, R.x1 - R.x0 + 4, R.y1 - R.y0 + 4); else sctx.clearRect(0, 0, W, H);
    stroke = null; if (S.tool !== 'erase') addRecent(S.color); markDirty();
  }
  function strokeAbort() {
    if (!stroke) return;
    restore(stroke.snap); sctx.clearRect(0, 0, W, H); stroke = null;
  }

  /* ---------- Pipette / Đổ màu ---------- */
  function sample(ix, iy) {
    ix = Math.floor(ix); iy = Math.floor(iy); if (ix < 0 || iy < 0 || ix >= W || iy >= H) return null;
    const c = mk(1, 1), x = c.getContext('2d');
    if (opts.ref && S.showRef) x.drawImage(refCv, ix, iy, 1, 1, 0, 0, 1, 1);
    x.drawImage(artCv, ix, iy, 1, 1, 0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data; return d[3] === 0 ? null : {r: d[0], g: d[1], b: d[2]};
  }
  function pickAt(cx, cy) {
    const p = toImg(cx, cy), c = sample(p.x, p.y);
    if (!c) { msg('Ô trong suốt — không có màu để lấy.'); return; }
    setColor(rgbHex(c.r, c.g, c.b), false);
  }
  function floodFill(cx, cy) {
    const p = toImg(cx, cy), sx = Math.floor(p.x), sy = Math.floor(p.y); if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
    const snap = snapshot(), id = art.getImageData(0, 0, W, H), d = id.data, tol = S.tol, i0 = (sy * W + sx) * 4, sr = d[i0], sg = d[i0 + 1], sb = d[i0 + 2], sa = d[i0 + 3];
    const match = i => Math.abs(d[i] - sr) <= tol && Math.abs(d[i + 1] - sg) <= tol && Math.abs(d[i + 2] - sb) <= tol && Math.abs(d[i + 3] - sa) <= tol;
    const seen = new Uint8Array(W * H), stack = [sx, sy], {r: cr, g: cg, b: cb} = hexRgb(S.color), a = S.opacity / 100; let n = 0;
    while (stack.length) {
      const y = stack.pop(), x = stack.pop(); let l = x;
      while (l >= 0 && !seen[y * W + l] && match((y * W + l) * 4)) l--; l++;
      let up = false, dn = false;
      for (let xx = l; xx < W && !seen[y * W + xx] && match((y * W + xx) * 4); xx++) {
        seen[y * W + xx] = 1; n++;
        if (y > 0) { const ok = !seen[(y - 1) * W + xx] && match(((y - 1) * W + xx) * 4); if (ok && !up) { stack.push(xx, y - 1); up = true; } else if (!ok) up = false; }
        if (y < H - 1) { const ok = !seen[(y + 1) * W + xx] && match(((y + 1) * W + xx) * 4); if (ok && !dn) { stack.push(xx, y + 1); dn = true; } else if (!ok) dn = false; }
      }
    }
    for (let i = 0; i < W * H; i++) {
      if (!seen[i]) continue; const o = i * 4, da = d[o + 3] / 255, oa = a + da * (1 - a);
      d[o] = (cr * a + d[o] * da * (1 - a)) / oa; d[o + 1] = (cg * a + d[o + 1] * da * (1 - a)) / oa; d[o + 2] = (cb * a + d[o + 2] * da * (1 - a)) / oa; d[o + 3] = oa * 255;
    }
    art.putImageData(id, 0, 0); pushUndo(snap); addRecent(S.color); markDirty(); msg('Đã đổ màu ' + n.toLocaleString('vi-VN') + ' điểm ảnh.');
  }

  /* ---------- Con trỏ & sự kiện ---------- */
  const ptrs = new Map(); let pan = null, gest = null, space = false, tempPick = false;
  function updateCursorSize() {
    const circle = (S.tool === 'brush' || S.tool === 'erase'); cursor.classList.toggle('sq', S.brush === 'pixel');
    if (!circle) { cursor.style.display = 'none'; return; }
    const d = Math.max(6, S.size * V.z); cursor.style.width = cursor.style.height = d + 'px';
  }
  function moveCursor(ev) {
    const circle = (S.tool === 'brush' || S.tool === 'erase') && !space && !tempPick && ev.pointerType !== 'touch';
    stage.style.cursor = space || S.tool === 'pan' ? 'grab' : circle ? 'none' : S.tool === 'pick' || tempPick ? 'copy' : 'crosshair';
    if (!circle) { cursor.style.display = 'none'; return; }
    const r = stageRect(); cursor.style.display = 'block'; cursor.style.left = (ev.clientX - r.left) + 'px'; cursor.style.top = (ev.clientY - r.top) + 'px';
  }
  function startGesture() {
    const [a, b] = [...ptrs.values()], r = stageRect(), cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
    gest = {d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: V.z, ax: (cx - V.x) / V.z, ay: (cy - V.y) / V.z};
  }
  stage.addEventListener('pointerdown', ev => {
    if (busy) return;
    const ae = document.activeElement; if (ae && ae !== document.body && root.contains(ae)) ae.blur();   // preventDefault bên dưới chặn đổi focus → bỏ focus ô nhập để phím tắt dùng lại được
    try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* bỏ qua */ }
    ptrs.set(ev.pointerId, {x: ev.clientX, y: ev.clientY, type: ev.pointerType});
    if (ptrs.size >= 2) { strokeAbort(); pan = null; startGesture(); ev.preventDefault(); return; }
    if (ev.button === 1 || ev.button === 2 || space || S.tool === 'pan') { pan = {x: ev.clientX, y: ev.clientY, vx: V.x, vy: V.y}; stage.style.cursor = 'grabbing'; ev.preventDefault(); return; }
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const t = (ev.altKey && S.tool !== 'pick') ? 'pick' : S.tool; tempPick = ev.altKey;
    if (t === 'pick') { pick = true; pickAt(ev.clientX, ev.clientY); }
    else if (t === 'fill') floodFill(ev.clientX, ev.clientY);
    else strokeStart(ev);
    ev.preventDefault();
  });
  let pick = false;
  stage.addEventListener('pointermove', ev => {
    if (ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId, {x: ev.clientX, y: ev.clientY, type: ev.pointerType});
    moveCursor(ev);
    if (gest && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], r = stageRect(), cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      V.z = clamp(gest.z0 * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / gest.d0, 0.02, 32); V.x = cx - gest.ax * V.z; V.y = cy - gest.ay * V.z; applyView(); return;
    }
    if (pan) { V.x = pan.vx + ev.clientX - pan.x; V.y = pan.vy + ev.clientY - pan.y; applyView(); return; }
    if (pick && (ev.buttons & 1)) { pickAt(ev.clientX, ev.clientY); return; }
    if (stroke && ev.pointerId === stroke.pid) strokeMove(ev);
  });
  const up = ev => {
    ptrs.delete(ev.pointerId);
    if (ptrs.size < 2) gest = null;
    if (stroke && ev.pointerId === stroke.pid) { if (ev.type === 'pointercancel') strokeAbort(); else strokeEnd(); }
    pan = null; pick = false; tempPick = false; moveCursor(ev);
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('pointerleave', () => { if (!stroke) cursor.style.display = 'none'; });
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('wheel', ev => {
    ev.preventDefault(); const r = stageRect(); zoomAt(ev.clientX - r.left, ev.clientY - r.top, V.z * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0016)));
  }, {passive: false});

  /* ---------- Bảng điều khiển ---------- */
  const TOOLS = [['brush', '🖌', 'Cọ', 'B'], ['erase', '◌', 'Tẩy', 'E'], ['pick', '💧', 'Chọn màu', 'I'], ['fill', '🪣', 'Đổ màu', 'G'], ['pan', '✋', 'Kéo', 'H']];
  $('pkTools').innerHTML = TOOLS.map(t => '<button data-tool="' + t[0] + '" title="' + t[2] + ' (' + t[3] + ')">' + t[1] + '<small>' + t[2] + '</small></button>').join('');
  const side = $('pkSide');
  const slider = (id, label, min, max, step) => '<div class="pk-sl" id="row_' + id + '"><label>' + label + ' <b id="v_' + id + '"></b></label><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '"></div>';
  side.innerHTML =
    '<h4>Màu</h4><div class="pk-col"><input type="color" id="pkColor"><input type="text" id="pkHex" maxlength="7" spellcheck="false"><button id="pkEye" title="Lấy màu bất kỳ trên màn hình">🎯</button></div>' +
    '<div class="pk-sw" id="pkPal"></div><div class="pk-sw" id="pkRec" style="margin-top:4px"></div>' +
    '<h4>Loại cọ</h4><div class="pk-bg" id="pkBrushes"></div>' +
    '<h4>Thông số</h4>' +
    slider('pkSize', 'Độ to', 0, 1000) + slider('pkOp', 'Độ đậm (opacity)', 1, 100) + slider('pkHard', 'Độ cứng', 0, 100) + slider('pkAngle', 'Góc bút', 0, 180) + slider('pkSmooth', 'Làm mượt nét', 0, 95) + slider('pkTol', 'Dung sai (đổ màu)', 0, 255) +
    '<label class="pk-ck"><input type="checkbox" id="pkMir"> Đối xứng trái – phải</label>' +
    '<label class="pk-ck" id="row_pr"><input type="checkbox" id="pkPr"> Cảm ứng lực bút (kích thước theo lực nhấn)</label>' +
    '<label class="pk-ck" id="row_ref"><input type="checkbox" id="pkRefOn" checked> <span id="pkRefLbl"></span></label>' +
    '<div class="pk-note">• Giữ <b>Alt</b> để chọn màu tạm thời · giữ <b>Space</b> hoặc chuột giữa để kéo · lăn chuột để zoom · 2 ngón tay để zoom / kéo.<br>• <b>[</b> <b>]</b> đổi độ to · Ctrl+Z hoàn tác.<br>• Độ đậm áp cho cả nét: nét tự đè lên chính nó không bị đậm dần.</div>';
  $('pkPal').innerHTML = PALETTE.map(c => '<i data-c="' + c + '" style="background:' + c + '" title="' + c + '"></i>').join('');
  $('pkBrushes').innerHTML = BRUSHES.map(b => '<button data-brush="' + b.id + '"><b>' + b.icon + '</b>' + esc(b.name) + '</button>').join('');
  $('pkRefLbl').textContent = opts.refLabel || 'Hiện ảnh bên dưới';
  if (!opts.ref) $('row_ref').classList.add('pk-hide');

  const sizeFromSlider = v => Math.round(Math.exp(v / 1000 * Math.log(600)));
  const sliderFromSize = s => Math.round(Math.log(s) / Math.log(600) * 1000);
  function msg(t, cls) { const m = $('pkMsg'); m.textContent = t || ''; m.className = cls || ''; }
  function addRecent(c) { c = c.toLowerCase(); S.recent = [c, ...S.recent.filter(x => x !== c)].slice(0, 18); drawRecent(); persist(); }
  function drawRecent() { $('pkRec').innerHTML = S.recent.map(c => '<i data-c="' + c + '" style="background:' + c + '" title="' + c + '"></i>').join(''); }
  function setColor(c, push) { S.color = c.toLowerCase(); $('pkColor').value = S.color; if (document.activeElement !== $('pkHex')) $('pkHex').value = S.color; if (push) addRecent(S.color); persist(); if (S.tool === 'erase' || S.tool === 'pan') setTool('brush'); }
  function syncUI() {
    const b = brushDef(), eraser = S.tool === 'erase';
    root.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === S.tool));
    root.querySelectorAll('[data-brush]').forEach(x => x.classList.toggle('on', x.dataset.brush === S.brush));
    $('pkSize').value = sliderFromSize(S.size); $('v_pkSize').textContent = S.size + ' px';
    $('pkOp').value = S.opacity; $('v_pkOp').textContent = S.opacity + '%';
    $('pkHard').value = S.hard; $('v_pkHard').textContent = S.hard + '%';
    $('pkAngle').value = S.angle; $('v_pkAngle').textContent = S.angle + '°';
    $('pkSmooth').value = S.smooth; $('v_pkSmooth').textContent = S.smooth + '%';
    $('pkTol').value = S.tol; $('v_pkTol').textContent = S.tol;
    $('pkPr').checked = S.pressure;
    const paintTool = S.tool === 'brush' || eraser;
    $('row_pkHard').classList.toggle('pk-hide', !(paintTool && b.hard)); $('row_pkAngle').classList.toggle('pk-hide', !(paintTool && b.angle));
    $('row_pkSmooth').classList.toggle('pk-hide', !paintTool); $('row_pkTol').classList.toggle('pk-hide', S.tool !== 'fill');
    $('row_pkSize').classList.toggle('pk-hide', !paintTool); $('pkBrushes').classList.toggle('pk-hide', !paintTool); $('pkBrushes').previousElementSibling.classList.toggle('pk-hide', !paintTool);
    $('row_pkOp').classList.toggle('pk-hide', !(paintTool || S.tool === 'fill'));
    $('pkUndo').disabled = !undoS.length || busy; $('pkRedo').disabled = !redoS.length || busy; $('pkRevert').disabled = !dirty || busy;
    $('pkSave').disabled = busy; $('pkDl').disabled = busy;
    $('pkInfo').textContent = W + '×' + H + ' px' + (dirty ? ' · chưa lưu ●' : '');
    updateCursorSize();
  }
  function setTool(t) { S.tool = t; syncUI(); }
  const setSize = v => { S.size = clamp(Math.round(v), 1, 600); persist(); syncUI(); };

  $('pkTools').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('pkBrushes').onclick = e => { const b = e.target.closest('[data-brush]'); if (b) { S.brush = b.dataset.brush; stampCache.key = ''; if (S.tool !== 'erase') S.tool = 'brush'; persist(); syncUI(); } };
  const swatch = e => { const i = e.target.closest('[data-c]'); if (i) setColor(i.dataset.c, false); };
  $('pkPal').onclick = swatch; $('pkRec').onclick = swatch;
  $('pkColor').oninput = e => setColor(e.target.value, false);
  $('pkColor').onchange = e => addRecent(e.target.value);
  $('pkHex').oninput = e => { let v = e.target.value.trim(); if (v && v[0] !== '#') v = '#' + v; if (isHex(v)) setColor(v, false); };
  $('pkHex').onblur = e => { e.target.value = S.color; };
  $('pkEye').onclick = async () => {
    if (!window.EyeDropper) return msg('Trình duyệt này chưa hỗ trợ lấy màu từ màn hình — dùng công cụ 💧 Chọn màu để lấy màu trên ảnh.', 'bad');
    try { const r = await new window.EyeDropper().open(); setColor(r.sRGBHex, true); } catch (e) { /* người dùng huỷ */ }
  };
  $('pkSize').oninput = e => setSize(sizeFromSlider(+e.target.value));
  $('pkOp').oninput = e => { S.opacity = +e.target.value; persist(); syncUI(); };
  $('pkHard').oninput = e => { S.hard = +e.target.value; persist(); syncUI(); };
  $('pkAngle').oninput = e => { S.angle = +e.target.value; persist(); syncUI(); };
  $('pkSmooth').oninput = e => { S.smooth = +e.target.value; persist(); syncUI(); };
  $('pkTol').oninput = e => { S.tol = +e.target.value; persist(); syncUI(); };
  $('pkMir').onchange = e => { S.mirror = e.target.checked; };
  $('pkPr').onchange = e => { S.pressure = e.target.checked; persist(); };
  $('pkRefOn').onchange = e => { S.showRef = e.target.checked; refCv.style.visibility = S.showRef ? 'visible' : 'hidden'; };
  $('pkUndo').onclick = undo; $('pkRedo').onclick = redo;
  $('pkZi').onclick = () => zoomCenter(1.25); $('pkZo').onclick = () => zoomCenter(0.8); $('pkFit').onclick = fit;
  $('pk11').onclick = () => { const r = stageRect(); zoomAt(r.width / 2, r.height / 2, 1); };
  $('pkRevert').onclick = () => { if (!dirty) return; if (!confirm('Bỏ mọi nét vẽ chưa lưu và quay về bản đã lưu gần nhất?')) return; pushUndo(snapshot()); restore(original); dirty = false; syncUI(); };

  function toBlob() { return new Promise((res, rej) => artCv.toBlob(b => b ? res(b) : rej(Error('Không xuất được PNG (ảnh quá lớn?).')), 'image/png')); }
  $('pkDl').onclick = async () => {
    try {
      const b = await toBlob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (opts.fileName || 'texture') .replace(/\.[^.]+$/, '') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { msg('Lỗi: ' + e.message, 'bad'); }
  };
  $('pkSave').onclick = async () => {
    if (busy) return;
    if (!opts.onSave) return msg('Chưa gắn chức năng lưu.', 'bad');
    busy = true; syncUI(); msg('Đang lưu…');
    try {
      const blob = await toBlob(); await opts.onSave(blob, {width: W, height: H});
      original = snapshot(); dirty = false; msg('Đã ghi đè bản cũ.', 'good');
    } catch (e) { if (!e || !e.silent) msg('Lỗi: ' + ((e && e.message) || e), 'bad'); }
    finally { busy = false; syncUI(); }
  };
  function close(force) {
    if (closed) return; if (!force && dirty && !confirm('Có nét vẽ chưa lưu. Đóng và bỏ các thay đổi?')) return;
    closed = true; document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); window.removeEventListener('beforeunload', onUnload); window.removeEventListener('resize', onResize);
    document.body.style.overflow = prevOverflow; root.remove(); if (opts.onClose) opts.onClose();
  }
  $('pkClose').onclick = () => close(false);

  /* ---------- Phím tắt ---------- */
  const typing = e => { const t = e.target; return t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|number)$/.test(t.type))); };
  function onKey(e) {
    if (typing(e) || busy) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (k === 'z' || k === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (ctrl && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (ctrl && (k === 's' || k === 'S')) { e.preventDefault(); $('pkSave').click(); return; }
    if (ctrl || e.altKey && k !== 'Alt') return;
    if (k === ' ') { if (!space) { space = true; stage.style.cursor = 'grab'; cursor.style.display = 'none'; } e.preventDefault(); return; }
    const key = k.toLowerCase();
    if (key === 'b') setTool('brush'); else if (key === 'e') setTool('erase'); else if (key === 'i') setTool('pick'); else if (key === 'g') setTool('fill'); else if (key === 'h') setTool('pan');
    else if (k === '[') setSize(S.size > 10 ? S.size * 0.88 : S.size - 1); else if (k === ']') setSize(S.size >= 10 ? S.size * 1.14 : S.size + 1);
    else if (k === '0') fit(); else if (k === '1') $('pk11').click();
    else if (k === 'Escape') close(false);
  }
  function onKeyUp(e) { if (e.key === ' ') { space = false; stage.style.cursor = 'crosshair'; } }
  const onUnload = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  const onResize = () => { if (V.z < 0.02) fit(); };
  document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp); window.addEventListener('beforeunload', onUnload); window.addEventListener('resize', onResize);

  setColor(S.color, false); drawRecent(); syncUI(); fit();
  msg('Sẵn sàng. Chọn màu, cỡ cọ rồi vẽ; bấm “' + ($('pkSave').textContent.replace(/^\S+\s/, '')) + '” khi xong.');
  return {el: root, close: () => close(true), state: S, art: artCv, view: V};
}
