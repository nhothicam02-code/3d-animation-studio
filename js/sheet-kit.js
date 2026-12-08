/* Nhập ảnh gộp biểu cảm (sprite sheet): cắt lưới cols × rows → xóa nền → căn lên ảnh nền của skin → tạo mỗi ô thành một ảnh biểu cảm PNG trong suốt cùng cỡ ảnh nền.
   openSheetImporter({
     base,        // ImageBitmap | canvas: ảnh nền của skin (cỡ ảnh biểu cảm tạo ra = cỡ ảnh này)
     sheet,       // ImageBitmap | canvas: ảnh gộp
     title,
     onImport: async items => {}   // items = [{name, file: File(PNG)}]; ném lỗi nếu thất bại (đóng cửa sổ khi xong)
   }) → {close(), el}
   Mọi ô dùng chung một phép căn (vị trí + cỡ) vì chúng chung bố cục khuôn mặt. Xóa nền: chỉ xóa phần nền NỐI LIỀN với viền ô (tròng trắng, bên trong miệng… nằm trong nét viền nên được giữ), phần chuyển màu mềm (má hồng) giữ lại dạng bán trong suốt. */

/** Bộ tên theo prompt “36 biểu cảm”: mỗi Atlas 9 ô, thứ tự trái → phải, trên → dưới. Tên "Bình thường" được Studio dùng làm biểu cảm mặc định. */
export const NAME_SETS = [
  ['Bình thường', 'Mỉm cười', 'Cười lớn', 'Cười nhắm mắt', 'Vui phấn khích', 'Tinh nghịch', 'Tự mãn', 'Xấu hổ', 'Cười gian'],
  ['Buồn bã', 'Tủi thân', 'Thất vọng', 'Khóc', 'Khóc nức nở', 'Lo lắng', 'Sợ hãi', 'Hoảng loạn', 'Tuyệt vọng'],
  ['Giận dữ', 'Nổi điên', 'Cau có', 'Khó chịu', 'Chán ghét', 'Khinh thường', 'Nghi ngờ', 'Ghen tị', 'Nham hiểm'],
  ['Ngạc nhiên', 'Bối rối', 'Ngơ ngác', 'Suy nghĩ', 'Nghi hoặc', 'Buồn ngủ', 'Mệt mỏi', 'Nhắm mắt thư giãn', 'Lạnh lùng']
];
const LS_KEY = 'sheetkit.v1';
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; } },
  set(o) { try { localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch (e) { /* không lưu được thì thôi */ } }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const CSS = `
.sh-root{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:var(--bg,#101116);color:var(--text,#f4f5f8);font:13px Inter,system-ui,Segoe UI,sans-serif}
.sh-root *{box-sizing:border-box}
.sh-root button{font:inherit;border:1px solid var(--line,#303442);border-radius:9px;padding:7px 11px;background:var(--panel2,#222531);color:inherit;cursor:pointer;font-weight:650;width:auto}
.sh-root button:hover:not(:disabled){border-color:var(--accent,#9a83ff)}.sh-root button:disabled{opacity:.45;cursor:not-allowed}
.sh-root button.pri{background:var(--accent,#9a83ff);border-color:var(--accent,#9a83ff);color:#171322}
.sh-top{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line,#303442);background:#14151c}.sh-top b{flex:1;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sh-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 380px}
.sh-stage{display:flex;align-items:center;justify-content:center;padding:14px;min-width:0;min-height:0;background:#0b0c10;overflow:hidden}
.sh-stage canvas{max-width:100%;max-height:100%;touch-action:none;cursor:move;background:repeating-conic-gradient(#2a2d3a 0 25%,#1c1e28 0 50%) 0 0/16px 16px;box-shadow:0 0 0 1px #000}
.sh-side{border-left:1px solid var(--line,#303442);background:var(--panel,#191b24);overflow:auto;padding:12px}
.sh-side h4{margin:14px 0 6px;font-size:12px;color:var(--muted,#9da3b4);text-transform:uppercase;letter-spacing:.04em}.sh-side h4:first-child{margin-top:0}
.sh-row{display:flex;gap:8px;align-items:center}.sh-row label{color:var(--muted,#9da3b4);font-size:12px}
.sh-root input[type=number],.sh-root input[type=text]{background:var(--panel2,#222531);color:inherit;border:1px solid var(--line,#303442);border-radius:8px;padding:6px 8px;font:inherit;width:100%;outline:none}
.sh-root input[type=number]{width:64px}.sh-root select{background:var(--panel2,#222531);color:inherit;border:1px solid var(--line,#303442);border-radius:8px;padding:6px 8px;font:inherit;min-width:0}
.sh-sl{margin:8px 0}.sh-sl label{display:flex;justify-content:space-between;color:var(--muted,#9da3b4);font-size:12px;margin-bottom:3px}.sh-sl label b{color:var(--text,#f4f5f8);font-variant-numeric:tabular-nums}.sh-sl input{width:100%;margin:0;padding:0;accent-color:var(--accent,#9a83ff)}
.sh-ck{display:flex;gap:8px;align-items:center;margin:8px 0;cursor:pointer}.sh-ck input{width:auto;margin:0;accent-color:var(--accent,#9a83ff)}
.sh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
.sh-cell{border:1px solid var(--line,#303442);border-radius:10px;background:var(--panel2,#222531);padding:5px;display:grid;gap:4px}.sh-cell.on{border-color:var(--accent,#9a83ff);background:#2a2740}
.sh-cell canvas{width:100%;aspect-ratio:1;object-fit:contain;border-radius:6px;cursor:pointer;background:repeating-conic-gradient(#1b1d27 0 25%,#232634 0 50%) 0 0/12px 12px}
.sh-cell label{display:flex;gap:5px;align-items:center;font-size:11px;color:var(--muted,#9da3b4)}.sh-cell label input{width:auto;margin:0}
.sh-cell input[type=text]{padding:4px 6px;font-size:12px}
.sh-st{padding:8px 12px;border-top:1px solid var(--line,#303442);background:#14151c;color:var(--muted,#9da3b4);min-height:34px;display:flex;gap:10px;align-items:center;justify-content:space-between}
.sh-st .good{color:var(--green,#66d6a3)}.sh-st .bad{color:var(--red,#ff8585)}
.sh-note{color:var(--muted,#9da3b4);font-size:11px;line-height:1.5;margin-top:8px}
@media(max-width:860px){.sh-body{grid-template-columns:1fr;grid-template-rows:minmax(0,42%) minmax(0,1fr)}.sh-side{border-left:0;border-top:1px solid var(--line,#303442)}}`;

function ensureStyle() {
  if (document.getElementById('sh-style')) return;
  const s = document.createElement('style'); s.id = 'sh-style'; s.textContent = CSS; document.head.appendChild(s);
}

/** Xóa nền một ô: nền = màu trung bình của khung viền; chỉ bỏ vùng nối liền với viền và gần màu nền (khoảng cách màu < hi). key = 0 → giữ nguyên. */
export function keyCell(src, key, cover = 0) {
  const w = src.width, h = src.height, out = mk(w, h), x = out.getContext('2d'); x.drawImage(src, 0, 0);
  if (key <= 0) return out;
  const id = x.getImageData(0, 0, w, h), d = id.data, raw = new Uint8ClampedArray(d);
  let sr = 0, sg = 0, sb = 0, n = 0; const m = Math.max(1, Math.min(3, w >> 3, h >> 3));
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    if (xx >= m && xx < w - m && yy >= m && yy < h - m) { xx = w - m - 1; continue; }
    const i = (yy * w + xx) * 4; sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
  }
  sr /= n; sg /= n; sb /= n;
  const hi = key * 1.2, lo = hi * 0.35, dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { const o = i * 4; dist[i] = Math.hypot(d[o] - sr, d[o + 1] - sg, d[o + 2] - sb); }
  const seen = new Uint8Array(w * h), stack = [];
  const push = i => { if (!seen[i] && dist[i] < hi) { seen[i] = 1; stack.push(i); } };
  for (let xx = 0; xx < w; xx++) { push(xx); push((h - 1) * w + xx); }
  for (let yy = 0; yy < h; yy++) { push(yy * w); push(yy * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), xx = i % w, yy = (i - xx) / w;
    if (xx > 0) push(i - 1); if (xx < w - 1) push(i + 1); if (yy > 0) push(i - w); if (yy < h - 1) push(i + w);
  }
  for (let i = 0; i < w * h; i++) {
    if (!seen[i]) continue;
    const o = i * 4, t = clamp((dist[i] - lo) / (hi - lo), 0, 1), a = t * t * (3 - 2 * t);   // smoothstep
    if (a < 0.02) { d[o + 3] = 0; continue; }
    // tách màu nền ra khỏi pixel bán trong suốt để khi chồng lên ảnh nền không bị viền hồng
    d[o] = clamp(sr + (d[o] - sr) / a, 0, 255); d[o + 1] = clamp(sg + (d[o + 1] - sg) / a, 0, 255); d[o + 2] = clamp(sb + (d[o + 2] - sb) / a, 0, 255); d[o + 3] = d[o + 3] * a;
  }
  if (cover > 0) {   // Che ảnh nền: vùng elip quanh mặt giữ nguyên màu nền của ô (đục) để mắt / mày / miệng vẽ sẵn trong ảnh nền không lọt qua; viền elip mờ dần
    const cx = (w - 1) / 2, cy = (h - 1) / 2, rx = w / 2 * cover / 100, ry = h / 2 * cover / 100, f = 0.3;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const e = Math.hypot((xx - cx) / rx, (yy - cy) / ry); if (e >= 1) continue;
      const m = e <= 1 - f ? 1 : (() => { const t = (1 - e) / f; return t * t * (3 - 2 * t); })(), o = (yy * w + xx) * 4, a = d[o + 3] / 255;
      if (m <= a) continue;
      d[o] = (d[o] * a + raw[o] * (m - a)) / m; d[o + 1] = (d[o + 1] * a + raw[o + 1] * (m - a)) / m; d[o + 2] = (d[o + 2] * a + raw[o + 2] * (m - a)) / m; d[o + 3] = m * 255;
    }
  }
  x.putImageData(id, 0, 0); return out;
}

export function openSheetImporter(opts) {
  ensureStyle();
  const base = opts.base, sheet = opts.sheet, W = base.width, H = base.height;
  if (!W || !H || !sheet.width || !sheet.height) throw Error('Ảnh nền hoặc ảnh gộp rỗng.');
  const ratio = sheet.width / sheet.height;
  const guess = () => {   // đoán lưới: ô có tỉ lệ rộng/cao gần ô khuôn mặt thường gặp (~0,72), ưu tiên ít ô
    let best = {c: 1, r: 1, e: 1e9};
    for (let r = 1; r <= 6; r++) for (let c = 1; c <= 8; c++) { const e = Math.abs((sheet.width / c) / (sheet.height / r) - 0.72) / 0.72 + 0.004 * c * r; if (e < best.e) best = {c, r, e}; }
    return best;
  };
  const g0 = Math.abs(ratio - 1) < 0.25 ? {c: 3, r: 3} : guess();   // ảnh gần vuông → lưới 3 × 3 như prompt mẫu
  const S = {cols: g0.c, rows: g0.r, sel: 0, on: new Set(), names: [], sc: 0.71, ox: 0.145, oy: 0.15, rot: 0, key: 30, cover: 90, ghost: false};
  const DEF = {sc: S.sc, ox: S.ox, oy: S.oy, rot: 0, key: S.key, cover: S.cover};
  const mem = store.get(), existing = new Set((opts.existing || []).map(n => String(n).trim().toLowerCase())); let remembered = false;
  if (mem.W === W && mem.H === H && mem.sc > 0) {   // cùng cỡ ảnh nền → dùng lại phép căn lần trước (các Atlas cùng hệ tọa độ khuôn mặt)
    Object.assign(S, {cols: clamp(mem.cols | 0 || S.cols, 1, 12), rows: clamp(mem.rows | 0 || S.rows, 1, 12), sc: +mem.sc, ox: +mem.ox, oy: +mem.oy, rot: clamp(+mem.rot || 0, -180, 180), key: clamp(+mem.key || 0, 0, 100), cover: mem.cover == null ? 90 : clamp(+mem.cover, 0, 100)}); remembered = true;
  }
  const root = document.createElement('div'); root.className = 'sh-root';
  root.innerHTML =
    '<div class="sh-top"><b id="shTtl"></b><button id="shClose">✕ Đóng</button></div>' +
    '<div class="sh-body"><div class="sh-stage"><canvas id="shCv"></canvas></div><div class="sh-side">' +
    '<h4>1 · Cắt lưới</h4><div class="sh-row"><label>Cột</label><input type="number" id="shCols" min="1" max="12"><label>Hàng</label><input type="number" id="shRows" min="1" max="12"><span class="sh-note" id="shCellInfo" style="margin:0"></span></div>' +
    '<h4>2 · Xóa nền &amp; căn vào khuôn mặt</h4>' +
    '<div class="sh-sl"><label>Xóa nền (độ nhạy; 0 = giữ nền) <b id="vKey"></b></label><input type="range" id="shKey" min="0" max="100"></div>' +
    '<div class="sh-sl"><label>Che ảnh nền quanh mặt (0 = tắt) <b id="vCov"></b></label><input type="range" id="shCov" min="0" max="100"></div>' +
    '<div class="sh-note" style="margin:-4px 0 6px">Ảnh nền có sẵn mắt / mày / miệng thì BẬT mục này (khoảng 80–95) để che chúng; ảnh nền đã xóa sạch mặt thì đặt 0.</div>' +
    '<div class="sh-sl"><label>Cỡ (% bề rộng ảnh nền) <b id="vSc"></b></label><input type="range" id="shSc" min="10" max="200" step="0.1"></div>' +
    '<div class="sh-sl"><label>Vị trí ngang <b id="vX"></b></label><input type="range" id="shX" min="-50" max="100" step="0.1"></div>' +
    '<div class="sh-sl"><label>Vị trí dọc <b id="vY"></b></label><input type="range" id="shY" min="-50" max="100" step="0.1"></div>' +
    '<div class="sh-sl"><label>Xoay <b id="vRot"></b></label><input type="range" id="shRot" min="-180" max="180" step="0.1"></div>' +
    '<label class="sh-ck"><input type="checkbox" id="shGhost"> Chồng mờ 50% để căn khớp mắt / miệng</label>' +
    '<div class="sh-row"><button id="shReset">↺ Đặt lại căn</button></div><div class="sh-note" id="shMem"></div><div class="sh-note">Máy tính: kéo để dời · lăn chuột phóng · Shift + kéo xoay. Điện thoại: 1 ngón dời · 2 ngón chụm / xoè để phóng, xoay hai ngón để xoay. Căn bằng ô đang chọn (viền tím); mọi ô dùng chung phép căn này.</div>' +
    '<h4>3 · Chọn biểu cảm cần nhập <span id="shCount" style="text-transform:none"></span></h4>' +
    '<div class="sh-row" style="margin-bottom:8px"><label>Bộ tên</label><select id="shSet" style="flex:1"></select></div>' +
    '<div class="sh-row" style="margin-bottom:8px"><button id="shAll">Chọn hết</button><button id="shNone">Bỏ hết</button></div><div class="sh-grid" id="shGrid"></div>' +
    '</div></div>' +
    '<div class="sh-st"><span id="shMsg"></span><button class="pri" id="shGo">Nhập vào skin</button></div>';
  document.body.appendChild(root);
  const prevOv = document.body.style.overflow; document.body.style.overflow = 'hidden';
  const $ = id => root.querySelector('#' + id);
  $('shTtl').textContent = opts.title || 'Nhập ảnh gộp biểu cảm';
  const cv = $('shCv'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  let cache = new Map(), busy = false, closed = false;
  const msg = (t, c) => { const m = $('shMsg'); m.textContent = t || ''; m.className = c || ''; };

  const cellBox = i => {   // ô i → hình chữ nhật nguồn (làm tròn theo biên lưới)
    const c = i % S.cols, r = Math.floor(i / S.cols), x0 = Math.round(c * sheet.width / S.cols), x1 = Math.round((c + 1) * sheet.width / S.cols), y0 = Math.round(r * sheet.height / S.rows), y1 = Math.round((r + 1) * sheet.height / S.rows);
    return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
  };
  function cellCanvas(i) {
    const k = i + '|' + S.key + '|' + S.cover + '|' + S.cols + 'x' + S.rows; if (cache.has(k)) return cache.get(k);
    const b = cellBox(i), raw = mk(b.w, b.h); raw.getContext('2d').drawImage(sheet, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const out = keyCell(raw, S.key, S.cover); cache.set(k, out); if (cache.size > 40) cache.delete(cache.keys().next().value); return out;
  }
  /** vẽ ô i lên ctx đích kích thước W × H theo phép căn hiện tại */
  function drawCell(c2, i, alpha) {
    const cc = cellCanvas(i), dw = S.sc * W, dh = cc.height * dw / cc.width;
    c2.save(); c2.globalAlpha = alpha; c2.imageSmoothingQuality = 'high';
    c2.translate(S.ox * W + dw / 2, S.oy * H + dh / 2); c2.rotate(S.rot * Math.PI / 180); c2.drawImage(cc, -dw / 2, -dh / 2, dw, dh); c2.restore(); return {dw, dh};
  }
  function render() {
    ctx.clearRect(0, 0, W, H); ctx.drawImage(base, 0, 0, W, H);
    if (S.sel < S.cols * S.rows) {
      const {dw, dh} = drawCell(ctx, S.sel, S.ghost ? 0.5 : 1);
      ctx.save(); ctx.lineWidth = Math.max(2, W / 500); ctx.strokeStyle = '#9a83ff'; ctx.setLineDash([W / 100, W / 160]); ctx.translate(S.ox * W + dw / 2, S.oy * H + dh / 2); ctx.rotate(S.rot * Math.PI / 180); ctx.strokeRect(-dw / 2, -dh / 2, dw, dh); ctx.restore();
    }
  }
  function syncSliders() {
    $('shKey').value = S.key; $('vKey').textContent = S.key ? S.key : 'tắt';
    $('shSc').value = S.sc * 100; $('vSc').textContent = (S.sc * 100).toFixed(1) + '%';
    $('shX').value = S.ox * 100; $('vX').textContent = (S.ox * 100).toFixed(1) + '%';
    $('shCov').value = S.cover; $('vCov').textContent = S.cover ? S.cover + '%' : 'tắt';
    $('shRot').value = S.rot; $('vRot').textContent = S.rot.toFixed(1) + '°';
    $('shY').value = S.oy * 100; $('vY').textContent = (S.oy * 100).toFixed(1) + '%';
  }
  function drawThumb(i) {
    const t = root.querySelector('canvas[data-t="' + i + '"]'); if (!t) return;
    const cc = cellCanvas(i), sc = 160 / Math.max(cc.width, cc.height); t.width = Math.max(1, Math.round(cc.width * sc)); t.height = Math.max(1, Math.round(cc.height * sc));
    const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cc, 0, 0, t.width, t.height);
  }
  function buildGrid() {
    const n = S.cols * S.rows; S.sel = Math.min(S.sel, n - 1); S.on = new Set([...S.on].filter(i => i < n));
    $('shGrid').innerHTML = Array.from({length: n}, (_, i) => {
      if (S.names[i] == null) S.names[i] = 'Biểu cảm ' + (i + 1);
      return '<div class="sh-cell' + (i === S.sel ? ' on' : '') + '" data-i="' + i + '"><canvas data-t="' + i + '" title="Bấm để xem / căn bằng ô này"></canvas>' +
        '<label><input type="checkbox" data-ck="' + i + '"' + (S.on.has(i) ? ' checked' : '') + '> Nhập</label><input type="text" data-nm="' + i + '" maxlength="40" value="' + esc(S.names[i]) + '"></div>';
    }).join('');
    for (let i = 0; i < n; i++) drawThumb(i);
    const b = cellBox(0); $('shCellInfo').textContent = 'Mỗi ô ≈ ' + b.w + '×' + b.h + ' px'; updCount();
  }
  function updCount() { $('shCount').textContent = '(' + S.on.size + '/' + S.cols * S.rows + ')'; $('shGo').disabled = busy || !S.on.size; $('shGo').textContent = S.on.size ? 'Nhập ' + S.on.size + ' biểu cảm vào skin' : 'Chọn ít nhất 1 biểu cảm'; }
  function selectCell(i) { S.sel = i; root.querySelectorAll('.sh-cell').forEach(e => e.classList.toggle('on', +e.dataset.i === i)); render(); }

  /* ---- sự kiện ---- */
  const setNames = k => {   // k = 0..3: bộ tên Atlas 01–04; -1: tự đặt
    const set = NAME_SETS[k] || []; for (let i = 0; i < 12 * 12; i++) S.names[i] = set[i] || 'Biểu cảm ' + (i + 1);
    root.querySelectorAll('[data-nm]').forEach(inp => { inp.value = S.names[+inp.dataset.nm]; });
  };
  $('shSet').innerHTML = NAME_SETS.map((n, k) => '<option value="' + k + '">Atlas 0' + (k + 1) + ' · ' + esc(n[0]) + ' … ' + esc(n[8]) + '</option>').join('') + '<option value="-1">Tự đặt (Biểu cảm 1, 2, 3…)</option>';
  $('shSet').onchange = e => setNames(+e.target.value);
  $('shReset').onclick = () => { Object.assign(S, DEF); syncSliders(); $('shKey').onchange(); render(); };
  const relayout = () => { cache = new Map(); buildGrid(); render(); };
  $('shCols').onchange = e => { S.cols = clamp(Math.round(+e.target.value) || 1, 1, 12); e.target.value = S.cols; relayout(); };
  $('shRows').onchange = e => { S.rows = clamp(Math.round(+e.target.value) || 1, 1, 12); e.target.value = S.rows; relayout(); };
  $('shKey').oninput = e => { S.key = +e.target.value; syncSliders(); render(); };
  $('shKey').onchange = () => { for (let i = 0; i < S.cols * S.rows; i++) drawThumb(i); };
  $('shSc').oninput = e => { S.sc = +e.target.value / 100; syncSliders(); render(); };
  $('shX').oninput = e => { S.ox = +e.target.value / 100; syncSliders(); render(); };
  $('shY').oninput = e => { S.oy = +e.target.value / 100; syncSliders(); render(); };
  $('shCov').oninput = e => { S.cover = +e.target.value; syncSliders(); render(); };
  $('shCov').onchange = () => { for (let i = 0; i < S.cols * S.rows; i++) drawThumb(i); };
  $('shRot').oninput = e => { S.rot = +e.target.value; syncSliders(); render(); };
  $('shGhost').onchange = e => { S.ghost = e.target.checked; render(); };
  $('shAll').onclick = () => { S.on = new Set(Array.from({length: S.cols * S.rows}, (_, i) => i)); root.querySelectorAll('[data-ck]').forEach(c => c.checked = true); updCount(); };
  $('shNone').onclick = () => { S.on.clear(); root.querySelectorAll('[data-ck]').forEach(c => c.checked = false); updCount(); };
  $('shGrid').onclick = e => {
    const ck = e.target.closest('[data-ck]'); if (ck) { const i = +ck.dataset.ck; ck.checked ? S.on.add(i) : S.on.delete(i); return updCount(); }
    if (e.target.closest('input')) return; const c = e.target.closest('[data-i]'); if (c) selectCell(+c.dataset.i);
  };
  $('shGrid').oninput = e => { const n = e.target.closest('[data-nm]'); if (n) S.names[+n.dataset.nm] = n.value; };
  /* Kéo: 1 ngón / chuột = dời (Shift + kéo = xoay quanh tâm ô) · 2 ngón: chụm / xoè = phóng, xoay hai ngón = xoay, kéo hai ngón = dời · lăn chuột = phóng */
  const ptrs = new Map(); let gest = null;
  const aspectHW = () => { const b = cellBox(S.sel); return b.h / b.w; };
  const centerPx = () => ({x: S.ox * W + S.sc * W / 2, y: S.oy * H + S.sc * W * aspectHW() / 2});
  const setCenter = (x, y) => { S.ox = (x - S.sc * W / 2) / W; S.oy = (y - S.sc * W * aspectHW() / 2) / H; };
  const posPx = e => { const r = cv.getBoundingClientRect(); return {x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H}; };
  const wrapRot = r => ((r + 180) % 360 + 360) % 360 - 180;
  function baseGesture(shift) {
    const pts = [...ptrs.values()], c = centerPx();
    if (pts.length === 1) gest = {n: 1, p: pts[0], c, ox: S.ox, oy: S.oy, rot0: S.rot, shift};
    else if (pts.length >= 2) { const [a, b] = pts; gest = {n: 2, d: Math.hypot(b.x - a.x, b.y - a.y) || 1, ang: Math.atan2(b.y - a.y, b.x - a.x), m: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, c, sc: S.sc, rot0: S.rot}; }
    else gest = null;
  }
  cv.onpointerdown = e => { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* bỏ qua */ } ptrs.set(e.pointerId, posPx(e)); baseGesture(e.shiftKey); e.preventDefault(); };
  cv.onpointermove = e => {
    if (!ptrs.has(e.pointerId) || !gest) return; ptrs.set(e.pointerId, posPx(e)); const pts = [...ptrs.values()], g = gest;
    if (g.n >= 2 && pts.length >= 2) {
      const [a, b] = pts, f = (Math.hypot(b.x - a.x, b.y - a.y) || 1) / g.d, dA = Math.atan2(b.y - a.y, b.x - a.x) - g.ang, m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
      const vx = g.c.x - g.m.x, vy = g.c.y - g.m.y, cs = Math.cos(dA), sn = Math.sin(dA);   // tâm ô quay + phóng quanh điểm giữa hai ngón rồi đi theo điểm giữa
      S.sc = clamp(g.sc * f, 0.1, 2); const k = S.sc / g.sc;
      S.rot = wrapRot(g.rot0 + dA * 180 / Math.PI); setCenter(m.x + (vx * cs - vy * sn) * k, m.y + (vx * sn + vy * cs) * k);
    } else if (g.n === 1) {
      const p = pts[0];
      if (g.shift) S.rot = wrapRot(g.rot0 + (Math.atan2(p.y - g.c.y, p.x - g.c.x) - Math.atan2(g.p.y - g.c.y, g.p.x - g.c.x)) * 180 / Math.PI);
      else { S.ox = g.ox + (p.x - g.p.x) / W; S.oy = g.oy + (p.y - g.p.y) / H; }
    } else return;
    S.rot = Math.round(S.rot * 10) / 10; syncSliders(); render();
  };
  cv.onpointerup = cv.onpointercancel = e => { ptrs.delete(e.pointerId); baseGesture(false); };
  cv.addEventListener('wheel', e => {   // đổi cỡ quanh con trỏ
    e.preventDefault(); const p = posPx(e), c = centerPx(), ns = clamp(S.sc * Math.exp(-e.deltaY * 0.0012), 0.1, 2), k = ns / S.sc;
    S.sc = ns; setCenter(p.x + (c.x - p.x) * k, p.y + (c.y - p.y) * k); syncSliders(); render();
  }, {passive: false});
  function close() { if (closed) return; closed = true; document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOv; root.remove(); }
  const onKey = e => { if (e.key === 'Escape' && !busy) close(); };
  document.addEventListener('keydown', onKey);
  $('shClose').onclick = () => { if (!busy) close(); };
  $('shGo').onclick = async () => {
    if (busy || !S.on.size) return;
    const chosen = [...S.on].sort((a, b) => a - b).map(i => (S.names[i] || '').trim() || 'Biểu cảm ' + (i + 1)), low = chosen.map(n => n.toLowerCase());
    const dupSkin = chosen.filter(n => existing.has(n.toLowerCase())), dupSelf = chosen.filter((n, j) => low.indexOf(n.toLowerCase()) !== j);
    if ((dupSkin.length || dupSelf.length) && !confirm('Có tên trùng' + (dupSkin.length ? ' với biểu cảm đã có trong skin: ' + dupSkin.slice(0, 4).join(', ') + (dupSkin.length > 4 ? '…' : '') : '') + (dupSelf.length ? ' · trùng trong danh sách: ' + dupSelf.slice(0, 4).join(', ') : '') + '.\nTên trùng làm Studio / AI khó chọn đúng biểu cảm. Vẫn nhập?')) return;
    busy = true; updCount();
    try {
      const items = [], list = [...S.on].sort((a, b) => a - b);
      for (let k = 0; k < list.length; k++) {
        const i = list[k]; msg('Đang tạo ảnh ' + (k + 1) + '/' + list.length + '…');
        const out = mk(W, H); drawCell(out.getContext('2d'), i, 1);
        const blob = await new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(Error('Không xuất được PNG.')), 'image/png'));
        const name = (S.names[i] || '').trim() || 'Biểu cảm ' + (i + 1);
        items.push({name, file: new File([blob], name.replace(/[^\p{L}\p{N} ._-]/gu, '') + '.png', {type: 'image/png'})});
      }
      msg('Đang tải ' + items.length + ' ảnh lên…'); await opts.onImport(items);
      store.set({W, H, cols: S.cols, rows: S.rows, sc: S.sc, ox: S.ox, oy: S.oy, rot: S.rot, key: S.key, cover: S.cover}); close(); return;
    } catch (e) { msg('Lỗi: ' + ((e && e.message) || e), 'bad'); }
    busy = false; updCount();
  };

  $('shCols').value = S.cols; $('shRows').value = S.rows;
  // mặc định: tất cả được chọn, ô đầu tiên là ô căn
  S.on = new Set(Array.from({length: S.cols * S.rows}, (_, i) => i));
  let k0 = NAME_SETS.findIndex(n => !existing.has(n[0].toLowerCase())); if (k0 < 0) k0 = -1;   // Atlas đầu tiên chưa có trong skin
  $('shSet').value = String(k0); setNames(k0);
  $('shMem').textContent = remembered ? 'Đã dùng lại phép căn và lưới của lần nhập trước (cùng cỡ ảnh nền). Cần căn lại thì kéo / chỉnh thanh; “Đặt lại căn” về mặc định.' : '';
  buildGrid(); syncSliders(); render(); msg('Chỉnh lưới cho khớp ảnh gộp, căn ô đầu tiên lên khuôn mặt, rồi bấm nhập.');
  return {el: root, close, state: S, canvas: cv};
}
