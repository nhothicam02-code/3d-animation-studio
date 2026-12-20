/* ✋ Tạo clip thủ công: chọn từng xương → kéo thanh trượt → các key trên timeline → chạy thành clip.
   Dùng đúng định dạng hành động của js/action-kit.js (def = { name, dur, loop, ground, keys:[{ t, ease, root, pose }] })
   nên clip dựng bằng AK.buildClip, retarget sang mọi nhân vật và lưu như clip AI.
   Phần thuần (không đụng DOM) ở trên để kiểm thử bằng node: tests/clip-maker.test.mjs.
   Phần giao diện: mount(ctx) ở cuối file — studio.html truyền vào ctx (xem chú thích ở mount). */
import * as AK from './action-kit.js?v=ak8';

const r5 = v => Math.round(v * 1e5) / 1e5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const EPS = .02;                       // hai key cách nhau < EPS giây coi là cùng một key
export const ROOT_RANGE = { x: [-30, 30, 0], z: [-30, 30, 0], lift: [0, 5, 0] };
export const ROOT_SLIDER = { x: [-3, 3], z: [-3, 3], lift: [0, 2] };   // phạm vi thanh trượt (ô số vẫn nhập được tới giới hạn của action-kit)

/* ---------- Nhãn tiếng Việt ---------- */
const BONE_VI = { hips: 'Hông (gốc)', spine: 'Lưng dưới', spine1: 'Lưng giữa', spine2: 'Ngực', neck: 'Cổ', head: 'Đầu' };
for (const [p, s] of [['l', 'trái'], ['r', 'phải']]) {
  Object.assign(BONE_VI, { [p + 'Sho']: 'Vai ' + s, [p + 'Arm']: 'Cánh tay ' + s, [p + 'Fore']: 'Cẳng tay ' + s, [p + 'Hand']: 'Bàn tay ' + s, [p + 'Up']: 'Đùi ' + s, [p + 'Leg']: 'Cẳng chân ' + s, [p + 'Foot']: 'Bàn chân ' + s });
}
export const boneLabel = b => (b === 'root' ? 'Dịch chuyển cả người' : BONE_VI[b] || b);
export const GROUPS = [['Thân', ['hips', 'spine', 'spine1', 'spine2']], ['Đầu', ['neck', 'head']], ['Tay trái', ['lSho', 'lArm', 'lFore', 'lHand']], ['Tay phải', ['rSho', 'rArm', 'rFore', 'rHand']], ['Chân trái', ['lUp', 'lLeg', 'lFoot']], ['Chân phải', ['rUp', 'rLeg', 'rFoot']], ['Gốc', ['root']]];
const P_VI = { bend: 'Cúi / ngửa', side: 'Nghiêng sang bên', twist: 'Xoay quanh trục', up: 'Nâng / hạ vai', fwd: 'Vai ra trước / ra sau', elev: 'Nâng cao (0 = buông xuống)', az: 'Hướng quanh người', point: 'Duỗi / gập mũi chân', tilt: 'Nghiêng bàn chân' };
const P_BONE = { Fore: { bend: 'Gập khuỷu tay', twist: 'Xoay cẳng tay' }, Hand: { bend: 'Gập cổ tay', side: 'Lắc cổ tay' }, Leg: { bend: 'Gập gối' }, Up: { elev: 'Nâng đùi (0 = đứng)', az: 'Đưa đùi sang bên / ra sau', twist: 'Xoay đùi' } };
export const ROOT_VI = { x: 'Dịch ngang X (m)', z: 'Dịch tiến / lùi Z (m)', lift: 'Nhấc lên khỏi sàn (m)' };
export function paramLabel(b, p) {
  if (b === 'root') return ROOT_VI[p] || p;
  const kind = b.replace(/^[lr]/, '');
  return (P_BONE[kind] && P_BONE[kind][p]) || P_VI[p] || p;
}
export const EASE_VI = { flow: 'Mượt (tự động)', smooth: 'Êm hai đầu', linear: 'Đều', in: 'Chậm rồi nhanh', out: 'Nhanh rồi chậm', hold: 'Giữ rồi nhảy', back: 'Vượt rồi về' };

/* ---------- Dữ liệu ---------- */
export const paramsOf = b => (b === 'root' ? ROOT_RANGE : AK.PARAMS[b]) || {};

/** Tư thế đủ tham số (mọi xương + root) của def tại thời điểm t, đã làm tròn — dùng làm nội dung key mới. */
export function snapshot(def, t) {
  const { pose, root } = AK.sampleAt(def, t), key = { t: r5(t), pose: {}, root: {} };
  for (const b of AK.BONES) { key.pose[b] = {}; for (const [p, v] of Object.entries(pose[b])) key.pose[b][p] = r5(v); }
  for (const [n, v] of Object.entries(root)) key.root[n] = r5(v);
  return key;
}
export function newDef(name = 'Clip thủ công') {
  const def = { id: '', name, dur: 2, loop: false, ground: true, lockLegs: true, keys: [] };
  def.keys.push({ t: 0, pose: {}, root: {} });   // key đầu rỗng: xương nào chưa chỉnh thì chưa có key
  return def;
}
export const keyAt = (def, t, eps = EPS) => def.keys.find(k => Math.abs(k.t - t) < eps) || null;
const sortKeys = def => def.keys.sort((a, b) => a.t - b.t);
/** Key tại t; chưa có thì tạo key RỖNG (chỉ là mốc thời gian) — mỗi xương / tham số tự ghi số của mình vào đó khi được chỉnh,
 *  nên chỉnh một xương không kéo theo key của các xương khác. Quá AK.MAX_KEYS → null. */
export function ensureKey(def, t) {
  t = clamp(r5(t), 0, def.dur);
  let k = keyAt(def, t); if (k) return k;
  if (def.keys.length >= AK.MAX_KEYS) return null;
  k = { t, pose: {}, root: {} }; def.keys.push(k); sortKeys(def); return k;
}
/** Đặt key cho MỘT xương tại t: ghi số đo hiện tại của mọi tham số của xương đó (hình không đổi), xương khác không đụng tới.
 *  Trả { key, added } (added = false nếu xương đã có key ở đó); hết chỗ → null. */
export function addBoneKey(def, t, bone) {
  t = clamp(r5(t), 0, def.dur);
  const ex = keyAt(def, t); if (ex && hasBone(ex, bone)) return { key: ex, added: false };
  const vals = Object.keys(paramsOf(bone)).map(p => [p, valueOf(def, t, bone, p)]);   // lấy số đo trước khi tạo key
  let k = null; for (const [p, v] of vals) k = setParam(def, t, bone, p, v) || k;
  return k ? { key: k, added: true } : null;
}
export function setParam(def, t, bone, param, v) {
  const r = paramsOf(bone)[param]; if (!r || !Number.isFinite(+v)) return null;
  const k = ensureKey(def, t); if (!k) return null;
  const val = r5(clamp(+v, r[0], r[1]));
  if (bone === 'root') (k.root ||= {})[param] = val; else ((k.pose ||= {})[bone] ||= {})[param] = val;
  return k;
}
export function valueOf(def, t, bone, param) {
  const s = AK.sampleAt(def, t);
  return bone === 'root' ? s.root[param] : s.pose[bone][param];
}
export function resetBone(def, t, bone) {
  let k = null;
  for (const [p, r] of Object.entries(paramsOf(bone))) k = setParam(def, t, bone, p, r[2]) || k;
  return k;
}
export const partner = b => (/^[lr][A-Z]/.test(b) ? (b[0] === 'l' ? 'r' : 'l') + b.slice(1) : null);
/** Chép số đo của xương b sang xương đối xứng (tham số của action-kit đã đối xứng sẵn nên chép nguyên số). */
export function mirrorBone(def, t, bone) {
  const o = partner(bone); if (!o) return null;
  let k = null;
  for (const p of Object.keys(paramsOf(bone))) k = setParam(def, t, o, p, valueOf(def, t, bone, p)) || k;
  return k;
}
export function deleteKey(def, key) {
  if (def.keys.length <= 1) return false;
  const i = def.keys.indexOf(key); if (i < 0) return false;
  def.keys.splice(i, 1); return true;
}
/** Đặt key cho TOÀN BỘ xương (và dịch chuyển cả người) tại t: ghi số đo hiện tại của mọi xương chưa có key ở đó (hình không đổi).
 *  Xương đã có key tại t giữ nguyên số đã chỉnh. Trả { key, added: số xương mới được thêm }; hết chỗ → null. */
export function addAllKey(def, t) {
  t = clamp(r5(t), 0, def.dur);
  const snap = snapshot(def, t), k = ensureKey(def, t); if (!k) return null;
  let added = 0;
  for (const b of [...AK.BONES, 'root']) {
    if (hasBone(k, b)) continue;
    const src = b === 'root' ? snap.root : snap.pose[b];
    for (const [p, v] of Object.entries(src || {})) { if (b === 'root') (k.root ||= {})[p] = v; else ((k.pose ||= {})[b] ||= {})[p] = v; }
    added++;
  }
  return { key: k, added };
}
/** Xóa số đo của MỘT xương khỏi key (các xương khác trong key đó giữ nguyên). Key hết số đo thì bỏ luôn (trừ key duy nhất).
 *  Trả 'bone' (chỉ bỏ xương), 'key' (bỏ cả key rỗng) hoặc null (key không có xương đó). */
export function deleteBoneKey(def, key, bone) {
  if (!key || def.keys.indexOf(key) < 0 || !hasBone(key, bone)) return null;
  if (bone === 'root') key.root = {}; else delete key.pose[bone];
  const empty = !Object.values(key.pose || {}).some(o => Object.keys(o).length) && !Object.keys(key.root || {}).length;
  if (empty && def.keys.length > 1) { def.keys.splice(def.keys.indexOf(key), 1); return 'key'; }
  return 'bone';
}
export function moveKey(def, key, t) {
  t = clamp(r5(Math.round(t * 100) / 100), 0, def.dur);
  if (def.keys.some(k => k !== key && Math.abs(k.t - t) < EPS)) return false;
  key.t = t; sortKeys(def); return true;
}
export function duplicateKey(def, key, t) {
  t = clamp(r5(t), 0, def.dur);
  if (def.keys.length >= AK.MAX_KEYS || keyAt(def, t)) return null;
  const c = JSON.parse(JSON.stringify(key)); c.t = t; def.keys.push(c); sortKeys(def); return c;
}
export function setDur(def, d) {
  d = clamp(+d || def.dur, .5, AK.MAX_DUR); def.dur = r5(d);
  for (const k of def.keys) if (k.t > d) k.t = r5(d);
  const byT = new Map(); for (const k of sortKeys(def)) byT.set(k.t, k);   // key trùng thời điểm (do bị kẹp về cuối): giữ key sau
  def.keys = [...byT.values()];
  return def;
}
/** Key nào có số đo tham số này (cho từng dòng timeline). */
export const hasParam = (k, bone, p) => (bone === 'root' ? !!(k.root && k.root[p] !== undefined) : !!(k.pose && k.pose[bone] && k.pose[bone][p] !== undefined));
export const hasBone = (k, bone) => Object.keys(paramsOf(bone)).some(p => hasParam(k, bone, p));
/** Chuẩn hóa trước khi lưu: kẹp góc, gộp key trùng. Ném lỗi nếu hỏng. */
export function finalize(def, name) {
  const { def: out, warnings } = AK.sanitizeAction({ name: name || def.name, dur: def.dur, loop: def.loop, ground: def.ground, lockLegs: !!def.lockLegs, keys: def.keys }, 0);
  AK.buildClip(out);
  return { def: out, warnings };
}

/* ---------- Nhờ AI thiết kế: mô tả → prompt → dán JSON → áp dụng ---------- */
/** Bản gọn của def (chỉ số đo khác mặc định) để gửi kèm prompt khi muốn AI sửa tiếp. */
export function compactDef(def) {
  const out = { name: def.name, dur: def.dur, loop: !!def.loop, ...(def.lockLegs ? { lockLegs: true } : {}), keys: [] };
  for (const k of def.keys) {
    const ck = { t: k.t }; if (k.ease) ck.ease = k.ease; if (typeof k.lock === 'boolean') ck.lock = k.lock;
    const root = {}; for (const [n, v] of Object.entries(k.root || {})) if (Math.abs(v - ROOT_RANGE[n][2]) > 1e-3) root[n] = r5(v);
    if (Object.keys(root).length) ck.root = root;
    const pose = {};
    for (const [b, ps] of Object.entries(k.pose || {})) for (const [p, v] of Object.entries(ps)) if (AK.PARAMS[b] && AK.PARAMS[b][p] && Math.abs(v - AK.PARAMS[b][p][2]) > .01) (pose[b] ||= {})[p] = Math.round(v * 10) / 10;
    ck.pose = pose; out.keys.push(ck);
  }
  return out;
}
export function aiPrompt(desc, cur, lockLegs = true) {
  const has = cur && cur.keys && cur.keys.length > 0;
  return 'Bạn là họa sĩ hoạt hình 3D. Hãy thiết kế MỘT hành động (clip chuyển động) cho nhân vật người theo mô tả dưới đây.\n\nMÔ TẢ HÀNH ĐỘNG: ' + String(desc || '').trim()
    + (has ? '\n\nCLIP HIỆN TẠI (JSON gọn — chỉ liệt kê số đo khác dáng mặc định). Hãy sửa / phát triển clip này theo mô tả ở trên thay vì làm lại từ đầu, giữ những phần đã ổn:\n' + JSON.stringify(compactDef(cur)) : '')
    + '\n\nYÊU CẦU ĐẦU RA: chỉ trả về MỘT khối JSON hợp lệ, không giải thích, không thêm chữ nào khác. Dạng: {"customActions":[ { đúng 1 hành động } ]}. "name" là tên tiếng Việt ngắn gọn; "id" gồm chữ thường, số, gạch ngang; "dur" hợp với mô tả (thường 1–6 giây); "loop": true nếu là động tác lặp được (thở, vẫy, đi, nói chuyện…), ngược lại false. KHÔNG có cảnh ("scenes") hay "actions" — chỉ cần mảng "customActions" có một phần tử.\n\n' + AK.actionGuide('full')
    + (lockLegs
      ? '\n\nLƯU Ý ƯU TIÊN (ghi đè mô tả "hips" ở trên): clip này đang bật "lockLegs": true — xương "hips" chỉ cúi / ngả / nghiêng / xoay PHẦN HÔNG TRỞ LÊN, hai chân (lUp, rUp và phía dưới) giữ nguyên hướng nên cúi gập không làm chân nhổng ra sau. Muốn chân cử động thì dùng lUp / rUp / lLeg / rLeg. Cứ để "lockLegs": true trong JSON; chỉ đặt "lockLegs": false khi hành động cần xoay CẢ cơ thể quanh hông (nằm, lăn, ngã, lộn ngược, xoay người / xoay vòng / quay tròn quanh trục đứng).'
      : '\n\nLƯU Ý: clip này đang để "lockLegs": false — xương "hips" xoay cả cơ thể kể cả hai chân (đúng như mô tả ở trên). Nếu hành động chỉ là cúi / nghiêng / xoay thân mà chân phải đứng yên thì thêm "lockLegs": true vào JSON; khi đó "hips" chỉ kéo phần hông trở lên.');
}
export function extractJSON(text) {
  let s = String(text ?? '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) s = fence[1].trim();
  const a = s.search(/[{[]/), b = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (a < 0 || b <= a) throw new Error('Không tìm thấy JSON trong nội dung đã dán.');
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); }
  catch (e) { try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch { throw new Error('JSON sai cú pháp: ' + e.message); } }
}
/** Đọc câu trả lời của AI (có thể kèm hàng rào ```json, {customActions:[…]}, mảng, hoặc một đối tượng) → { def, warnings }. */
export function parseAI(text, dflt = {}) {
  const raw = extractJSON(text), ca = raw && raw.customActions, list = Array.isArray(ca) ? ca : Array.isArray(raw) ? raw : null;
  const a = list ? list[0] : (ca && typeof ca === 'object' ? ca : raw);
  const { def, warnings } = AK.sanitizeAction(a && typeof a === 'object' && a.lockLegs === undefined && dflt.lockLegs ? { ...a, lockLegs: true } : a, 0);   // AI không ghi lockLegs → giữ chế độ của clip đang mở
  if (list && list.length > 1) warnings.push('AI trả ' + list.length + ' hành động — chỉ dùng hành động đầu tiên.');
  if (!dflt.lockLegs && AK.applyLock(def)) warnings.push('Đã tự mở khóa chân vì hips xoay / gập lớn (chỉnh lại ở ô “Chân” của từng key).');
  AK.buildClip(def);
  return { def, warnings };
}

/** Cảnh báo sau khi AI trả clip: cảnh báo khi dựng (sanitizeAction) + gợi ý hình học chuyển động (lintAction, có xét mô tả người dùng). */
export function aiNotes(def, warnings = [], desc = '') {
  let hints = []; try { hints = AK.lintAction(def, desc); } catch { }
  return [...warnings, ...hints];
}

export class History {
  constructor(max = 60) { this.u = []; this.r = []; this.max = max; this.lastKey = ''; this.lastAt = 0; }
  push(def, coalesce = '') {   // coalesce: cùng khóa trong 700 ms (kéo thanh trượt) chỉ ghi một lần
    const now = Date.now();
    if (coalesce && coalesce === this.lastKey && now - this.lastAt < 700) { this.lastAt = now; return; }
    this.lastKey = coalesce; this.lastAt = now;
    this.u.push(JSON.stringify(def)); if (this.u.length > this.max) this.u.shift(); this.r.length = 0;
  }
  undo(def) { if (!this.u.length) return null; this.r.push(JSON.stringify(def)); this.lastKey = ''; return JSON.parse(this.u.pop()); }
  redo(def) { if (!this.r.length) return null; this.u.push(JSON.stringify(def)); this.lastKey = ''; return JSON.parse(this.r.pop()); }
}

/* =====================================================================================================
   Giao diện
   mount(ctx) → { open(def?), close(force?), isOpen() }
   ctx = {
     panel, tl            // hai phần tử DOM (#cmP: bảng xương / thanh trượt, #cmT: timeline)
     cats                 // danh mục clip khi lưu lên Git
     say(msg)             // thông báo ngắn
     preview: { open(def), update(def), seek(t), play(), pause(), time(), playing(), alive(), close() }
     save(def, {name, cat}) → Promise<{ok, msg}>      // lưu lên Git + danh sách clip
     addToProject(def) → string (thông báo)           // lưu trong dự án & thêm vào timeline tại đường đỏ (bỏ qua nếu noProject)
     projLabel() → string  // tuỳ chọn: chữ trên nút lưu vào dự án
     noProject: true      // trang không có dự án (index.html): ẩn nút “Thêm vào dự án”
     onOpen(), onClose()
   }
   ===================================================================================================== */
const LW = 120, PAD = 14;
const CSS = `
#cmP{grid-row:1;grid-column:2;background:var(--panel);border-left:1px solid var(--line);overflow:auto;padding:10px}
#cmT{grid-column:1/-1;grid-row:2;display:flex;flex-direction:column;background:var(--panel);border-top:1px solid var(--line);min-height:0}
#cmP[hidden],#cmT[hidden]{display:none}
body.cm-on aside,body.cm-on #tlw{display:none}
@media(max-width:850px){#cmP{grid-row:2;grid-column:1;border-left:0;border-top:1px solid var(--line)}#cmT{grid-row:3}}
.cmh{display:flex;gap:6px;align-items:center;justify-content:space-between;margin-bottom:6px}.cmh b{font-size:14px}
.cmg{display:flex;flex-wrap:wrap;gap:4px;margin:3px 0 6px}.cmg button{padding:4px 7px;font-size:11px}.cmg .on{background:var(--ac);color:#171322}.cmg .hk{border-color:#ffb84d}
.cmgl{font-size:10px;color:var(--muted);margin-top:6px}
.cms{margin-top:6px}.cms label{margin:0 0 2px;display:flex;justify-content:space-between}.cms label b{color:var(--text)}.cms .r{flex-wrap:nowrap}.cms .r input[type=number]{width:72px;flex:none;padding:4px 6px}
#cmtb{display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--line)}#cmtb button,#cmtb select{padding:4px 9px;font-size:12px}#cmtb select{width:auto}#cmtb input[type=range]{width:90px}
#cmtb .tm{font-variant-numeric:tabular-nums;font-weight:700;min-width:96px;text-align:center}
#cmsc{flex:1;overflow:auto;position:relative;user-select:none}.cmc{position:relative;min-height:100%}
.cmrow{display:flex;height:30px;border-bottom:1px solid #262938}.cml{position:sticky;left:0;z-index:4;flex:none;width:${LW}px;background:#1d2029;border-right:1px solid var(--line);font-size:11px;padding:0 8px;display:flex;align-items:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted)}
.cmln{position:relative;flex:none;height:100%;touch-action:none;cursor:crosshair;background-image:linear-gradient(90deg,#343847 1px,transparent 1px)}
.cmrul .cmln{height:24px}.cmrul{height:24px}.cmrul .cmln span{position:absolute;top:5px;font-size:10px;color:var(--muted);padding-left:3px}
.cmk{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;transform:rotate(45deg);background:#d6d9e2;border:1px solid #0d0e12;cursor:grab;z-index:2}.cmk.sel{background:#ffb84d;width:15px;height:15px;margin:-7.5px 0 0 -7.5px}
.cmk.e-hold{border-radius:0}.cmk.e-linear{border-radius:50%}.cmk.sm{width:9px;height:9px;margin:-4.5px 0 0 -4.5px;background:#9aa0b4}
#cmph{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#ff5d73;z-index:6;pointer-events:none}
#cmP textarea{width:100%;min-height:54px;background:var(--p2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 9px;font:inherit;resize:vertical}
.cmmsg{font-size:11px;color:var(--muted);white-space:pre-wrap;margin-top:6px}
`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = v => (Math.round(v * 10) / 10).toString();

export function mount(ctx) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const { panel, tl } = ctx;
  let S = null, raf = 0, lastVals = 0, drag = null, msg = '';
  const seekT = t => clamp(Math.round(t * 100) / 100, 0, S.def.dur);
  const dirty = () => { S.dirty = true; S.saved = false; ctx.preview.update(S.def); };

  /* ----- Bảng xương + thanh trượt ----- */
  function drawPanel() {
    const d = S.def, hk = new Set(); for (const k of d.keys) for (const g of GROUPS) for (const b of g[1]) if (hasBone(k, b)) hk.add(b);
    panel.innerHTML = `<div class="cmh"><b>✋ Tạo clip thủ công</b><button class="del" data-a="close">✕ Thoát</button></div>
<div class="hint">Chọn xương → kéo thanh trượt. Mỗi lần chỉnh, studio tự đặt <b>key</b> tại đường đỏ (◆ trên timeline). Dời đường đỏ sang thời điểm khác rồi chỉnh tiếp → các key tự nối thành chuyển động.</div>
<details id="cmai" style="margin:8px 0;border:1px solid var(--line);border-radius:8px;padding:8px"${S.ai.open ? ' open' : ''}><summary style="cursor:pointer;font-weight:650">🤖 Nhờ AI thiết kế (Claude, ChatGPT, Gemini, Dola…)</summary>
<div class="hint" style="margin-top:6px">Mô tả hành động → sao chép prompt gửi cho AI → dán JSON AI trả về → bấm áp dụng, clip chạy thử ngay trên nhân vật. Sau đó vẫn chỉnh tay tiếp được từng xương, từng key.</div>
<label>1 · Mô tả hành động</label><textarea data-ai="desc" rows="3" placeholder="VD: nhân vật gãi đầu bối rối rồi nhún vai, mất khoảng 3 giây">${esc(S.ai.desc)}</textarea>
<label class="chk"><input type="checkbox" data-ai="withCur"${S.ai.withCur ? ' checked' : ''}> Gửi kèm clip hiện tại để AI sửa tiếp (thay vì làm mới)</label>
<button class="pri" data-a="aicopy" style="width:100%;margin-top:6px">📋 Sao chép prompt cho AI</button>
${S.ai.prompt ? `<label>Trình duyệt chặn sao chép tự động — chọn hết rồi copy thủ công</label><textarea readonly rows="4" onfocus="this.select()">${esc(S.ai.prompt)}</textarea>` : ''}
<label>2 · Dán JSON AI trả về</label><textarea data-ai="json" rows="5" placeholder="Dán JSON (customActions) vào đây…">${esc(S.ai.json)}</textarea>
<button class="pri" data-a="aiapply" style="width:100%;margin-top:6px">🎬 Áp dụng &amp; chạy thử</button>
<div class="cmmsg" id="cmaimsg">${esc(S.ai.msg)}</div></details>
<label>Tên clip</label><input type="text" data-f="name" value="${esc(d.name)}">
<div class="r"><div><label>Độ dài (s)</label><input type="number" data-f="dur" min=".5" max="${AK.MAX_DUR}" step=".5" value="${d.dur}"></div></div>
<label class="chk"><input type="checkbox" data-f="loop"${d.loop ? ' checked' : ''}> Lặp được (điểm cuối nối về điểm đầu)</label>
<label class="chk"><input type="checkbox" data-f="ground"${d.ground ? ' checked' : ''}> Tự chạm sàn (không bay / lún; bỏ tick nếu muốn nhảy tự do)</label>
<label class="chk"><input type="checkbox" data-f="lockLegs"${d.lockLegs ? ' checked' : ''}> Khóa chân khi cúi / xoay hông (hông chỉ kéo thân trên; bỏ tick khi muốn nằm, lộn người)</label>
${GROUPS.map(([g, bs]) => `<div class="cmgl">${g}</div><div class="cmg">${bs.map(b => `<button data-bone="${b}" class="${S.bone === b ? 'on' : ''}${hk.has(b) || (b === 'root' && d.keys.some(k => hasBone(k, 'root'))) ? ' hk' : ''}">${b === 'root' ? 'Dịch chuyển' : esc(boneLabel(b).replace(/ (trái|phải)$/, ''))}</button>`).join('')}</div>`).join('')}
<div class="cmh" style="margin-top:8px"><b id="cmbn">${esc(boneLabel(S.bone))}</b><span class="r" style="flex:none"><button data-a="reset" title="Đặt xương này về dáng mặc định tại đường đỏ">↺ Đặt lại</button>${partner(S.bone) ? '<button data-a="mirror" title="Chép số đo sang xương đối xứng (tay / chân bên kia)">⇋ Sang bên kia</button>' : ''}</span></div>
<div id="cmsl">${slidersHtml()}</div>
<label>Danh mục khi lưu lên Git</label><select data-f="cat">${ctx.cats.map(c => `<option${S.cat === c ? ' selected' : ''}>${c}</option>`).join('')}</select>
${ctx.noProject ? '' : `<button class="pri" data-a="proj" style="width:100%;margin-top:8px" title="Lưu clip trong dự án này và đặt lên timeline của nhân vật">${(ctx.projLabel && ctx.projLabel()) || '➕ Thêm vào dự án &amp; timeline'}</button>`}
<button data-a="save" class="${ctx.noProject ? 'pri' : ''}" style="width:100%;margin-top:${ctx.noProject ? 8 : 6}px"${S.busy ? ' disabled' : ''}>☁ Lưu lên Git &amp; danh sách clip${ctx.noProject ? '' : ' (dùng cho dự án khác)'}</button>
<div class="cmmsg" id="cmmsg">${esc(msg)}</div>`;
  }
  function slidersHtml() {
    const b = S.bone;
    return Object.entries(paramsOf(b)).map(([p, r]) => {
      const sl = b === 'root' ? ROOT_SLIDER[p] : [r[0], r[1]], v = valueOf(S.def, S.t, b, p), step = b === 'root' ? .01 : .5;
      return `<div class="cms"><label>${esc(paramLabel(b, p))} <b data-val="${p}">${fmt(v)}${b === 'root' ? '' : '°'}</b></label><div class="r"><input type="range" data-b="${b}" data-p="${p}" min="${sl[0]}" max="${sl[1]}" step="${step}" value="${clamp(v, sl[0], sl[1])}"><input type="number" data-b="${b}" data-p="${p}" min="${r[0]}" max="${r[1]}" step="${step}" value="${fmt(v)}"></div></div>`;
    }).join('');
  }
  function refreshValues(skip) {   // cập nhật số trên thanh trượt khi đường đỏ di chuyển (không dựng lại DOM)
    for (const el of panel.querySelectorAll('[data-p]')) {
      if (el === skip) continue;
      const b = el.dataset.b, p = el.dataset.p, v = valueOf(S.def, S.t, b, p);
      if (el.type === 'range') el.value = v; else el.value = fmt(v);
      const lab = panel.querySelector(`[data-val="${p}"]`); if (lab) lab.textContent = fmt(v) + (b === 'root' ? '' : '°');
    }
  }

  /* ----- Timeline ----- */
  const xOf = t => PAD + t * S.pps;
  function drawTL() {
    const d = S.def, W = Math.max(280, d.dur * S.pps + PAD * 2), b = S.bone, ps = Object.keys(paramsOf(b));
    const ticks = []; const stepT = S.pps >= 160 ? .25 : S.pps >= 80 ? .5 : 1;
    for (let t = 0; t <= d.dur + 1e-6; t += stepT) ticks.push(`<span style="left:${xOf(t) - PAD}px">${Math.round(t * 100) / 100}</span>`);
    const dm = (k, cls) => `<i class="cmk ${cls || ''}${k === S.key ? ' sel' : ''} e-${k.ease || 'flow'}" data-k="${d.keys.indexOf(k)}" style="left:${xOf(k.t)}px" title="${k.t}s"></i>`;
    const lane = (name, inner, id) => `<div class="cmrow"><div class="cml" title="${esc(name)}">${esc(name)}</div><div class="cmln" data-lane="${id || ''}" style="width:${W}px">${inner}</div></div>`;
    const rows = lane('Tất cả key', d.keys.map(k => dm(k)).join(''), 'all')
      + lane(boneLabel(b), d.keys.filter(k => hasBone(k, b)).map(k => dm(k)).join(''), 'bone')
      + ps.map(p => lane('· ' + paramLabel(b, p), d.keys.filter(k => hasParam(k, b, p)).map(k => dm(k, 'sm')).join(''), 'p')).join('');
    tl.innerHTML = `<div id="cmtb">
<button data-a="undo" title="Hoàn tác">↶</button><button data-a="redo" title="Làm lại">↷</button>
<button data-a="home" title="Về đầu">⏮</button><button class="pri" data-a="play" id="cmplay">${ctx.preview.playing() ? '⏸ Dừng' : '▶ Chạy thử'}</button><span class="tm" id="cmtm"></span>
<label class="chk" title="Bật: mỗi lần kéo gizmo / thanh trượt tự ghi key tại đường đỏ. Tắt: chỉnh tư thế thoải mái, bấm ◆ Ghi key mới giữ lại" style="margin:0"><input type="checkbox" data-a="auto"${S.auto ? ' checked' : ''}> Auto key</label>${S.auto ? '' : '<button data-a="commit" class="pri" title="Ghi tư thế đang chỉnh thành key tại đường đỏ">◆ Ghi key</button>'}<span id="cmpend" style="color:#ffb347;font-size:11px">${S.base ? '● chưa ghi key' : ''}</span>\n<button data-a="addkey" class="pri" title="Đặt key tại đường đỏ cho XƯƠNG ĐANG CHỌN (giữ nguyên số đo hiện tại); xương khác không bị thêm key">◆ Thêm key xương</button><button data-a="addall" title="Đặt key tại đường đỏ cho TẤT CẢ xương (chụp tư thế hiện tại, hình không đổi)">◆ Key cả người</button><button data-a="dupkey" title="Nhân đôi key đang chọn sang đường đỏ">⧉ Nhân đôi</button><button data-a="delbone" class="del" title="Xóa key của XƯƠNG ĐANG CHỌN tại đường đỏ; xương khác giữ nguyên">🗑 Xóa key xương</button><button data-a="delkey" class="del" title="Xóa key đang chọn cùng số đo của mọi xương trong key đó">🗑 Xóa cả key</button>
<select data-a="ease" title="Kiểu nội suy từ key này sang key kế">${Object.entries(EASE_VI).map(([k, v]) => `<option value="${k}"${(S.key && S.key.ease || 'flow') === k ? ' selected' : ''}>${v}</option>`).join('')}</select><select data-a="klock" title="Khóa chân tại key đang chọn"><option value="">Chân: theo clip</option><option value="1"${S.key && S.key.lock === true ? ' selected' : ''}>Chân: khóa</option><option value="0"${S.key && S.key.lock === false ? ' selected' : ''}>Chân: mở</option></select>
<button data-a="prevkey">◀ Key</button><button data-a="nextkey">Key ▶</button>
<span style="color:var(--muted);font-size:11px">Zoom</span><input type="range" data-a="zoom" min="40" max="400" step="10" value="${S.pps}"></div>
<div id="cmsc"><div class="cmc" style="width:${LW + W}px">
<div class="cmrow cmrul"><div class="cml">Giây</div><div class="cmln" data-lane="r" style="width:${W}px">${ticks.join('')}</div></div>${rows}<i id="cmph"></i></div></div>`;
    updatePlayhead();
  }
  function updatePlayhead(follow) {
    const ph = tl.querySelector('#cmph'), tm = tl.querySelector('#cmtm'); if (!ph) return;
    ph.style.left = LW + xOf(S.t) + 'px';
    if (tm) tm.textContent = `${S.t.toFixed(2)} / ${S.def.dur.toFixed(2)}s · ${S.def.keys.length} key`;
    if (follow) { const sc = tl.querySelector('#cmsc'), x = LW + xOf(S.t); if (x > sc.scrollLeft + sc.clientWidth - 30 || x < sc.scrollLeft + LW) sc.scrollLeft = Math.max(0, x - LW - 60); }
  }
  const pointerT = (e, laneEl) => seekT((e.clientX - laneEl.getBoundingClientRect().left - PAD) / S.pps);

  /* ----- Hành động ----- */
  function seek(t, keepPlay) {
    const lost = revertPose();
    S.t = seekT(t); if (!keepPlay) { ctx.preview.pause(); ctx.preview.seek(S.t); }
    S.key = keyAt(S.def, S.t); updatePlayhead(); refreshValues();
    for (const el of tl.querySelectorAll('.cmk')) el.classList.toggle('sel', S.def.keys[+el.dataset.k] === S.key);
    const sel = tl.querySelector('select[data-a=ease]'); if (sel) sel.value = (S.key && S.key.ease) || 'flow';
    const kl = tl.querySelector('select[data-a=klock]'); if (kl) kl.value = S.key && typeof S.key.lock === 'boolean' ? (S.key.lock ? '1' : '0') : '';
    const pb = tl.querySelector('#cmplay'); if (pb) pb.textContent = '▶ Chạy thử';
    if (lost) { drawTL(); markBones(); say('Đã bỏ tư thế chưa ghi key (Auto key đang tắt) — bấm “◆ Ghi key” trước khi dời đường đỏ để giữ lại.'); }
  }
  /* Auto key BẬT (mặc định): mỗi lần chỉnh (thanh trượt / gizmo / IK) ghi key ngay tại đường đỏ.
     TẮT: chỉnh chỉ là tư thế TẠM (S.base giữ bản def trước khi chỉnh) — bấm “◆ Ghi key” mới giữ lại; dời đường đỏ / chạy thử / hoàn tác thì bỏ tư thế tạm. */
  const commitPose = () => { if (S && S.base) { S.hist.push(S.base); S.base = null; markPend(); return true; } return false; };
  const revertPose = () => { if (!S || !S.base) return false; S.def = S.base; S.base = null; S.key = keyAt(S.def, S.t); dirty(); markPend(); return true; };
  const markPend = () => { const e = tl.querySelector('#cmpend'); if (e) e.textContent = S && S.base ? '● chưa ghi key' : ''; };
  const snap = c => { commitPose(); S.hist.push(S.def, c); };
  const snapEdit = c => { if (S.auto) snap(c); else if (!S.base) { S.base = JSON.parse(JSON.stringify(S.def)); markPend(); } };
  function setBone(b) { S.bone = b; drawPanel(); drawTL(); }
  function slide(el, commit) {
    const b = el.dataset.b, p = el.dataset.p; let v = +el.value; if (!Number.isFinite(v) || el.value === '') return;
    snapEdit(b + '.' + p);
    const n0 = S.def.keys.length, k = setParam(S.def, S.t, b, p, v);
    if (!k) { say('Đã đủ ' + AK.MAX_KEYS + ' key — xóa bớt key rồi chỉnh tiếp.'); return; }
    S.key = k; dirty();
    const val = valueOf(S.def, S.t, b, p);
    for (const o of panel.querySelectorAll(`[data-b="${b}"][data-p="${p}"]`)) if (o !== el) o.value = o.type === 'range' ? val : fmt(val);
    const lab = panel.querySelector(`[data-val="${p}"]`); if (lab) lab.textContent = fmt(val) + (b === 'root' ? '' : '°');
    if (commit || S.def.keys.length !== n0) { drawTL(); markBones(); }
  }
  function markBones() {
    const hk = new Set(); for (const k of S.def.keys) for (const g of GROUPS) for (const b of g[1]) if (hasBone(k, b)) hk.add(b);
    for (const el of panel.querySelectorAll('[data-bone]')) el.classList.toggle('hk', hk.has(el.dataset.bone));
  }
  const say = m => { msg = m; const e = panel.querySelector('#cmmsg'); if (e) e.textContent = m; ctx.say && ctx.say(m); };
  function act(a, el) {
    const d = S.def;
    switch (a) {
      case 'close': return close();
      case 'undo': case 'redo': { if (revertPose()) { drawTL(); markBones(); refreshValues(); return say('Đã bỏ tư thế chưa ghi key.'); } const x = a === 'undo' ? S.hist.undo(d) : S.hist.redo(d); if (!x) return say('Không còn gì để ' + (a === 'undo' ? 'hoàn tác' : 'làm lại') + '.'); S.def = x; S.key = null; dirty(); S.t = seekT(S.t); drawPanel(); drawTL(); ctx.preview.seek(S.t); return seek(S.t); }
      case 'commit': {
        if (!S.base) return say('Chưa có chỉnh sửa nào để ghi key.');
        commitPose(); S.key = keyAt(S.def, S.t); drawTL(); markBones(); return say('◆ Đã ghi key tại ' + S.t.toFixed(2) + 's.');
      }
      case 'home': return seek(0);
      case 'play': {
        if (!ctx.preview.playing() && revertPose()) { drawTL(); markBones(); refreshValues(); say('Đã bỏ tư thế chưa ghi key để chạy thử.'); }
        if (ctx.preview.playing()) { ctx.preview.pause(); S.t = seekT(ctx.preview.time()); ctx.preview.seek(S.t); seek(S.t); return; }
        ctx.preview.seek(S.t); ctx.preview.play(); const pb = tl.querySelector('#cmplay'); if (pb) pb.textContent = '⏸ Dừng'; return;
      }
      case 'addkey': {
        const ex = keyAt(d, S.t); if (ex && hasBone(ex, S.bone)) return say('“' + boneLabel(S.bone) + '” đã có key tại ' + S.t.toFixed(2) + 's — chỉnh thanh trượt để đổi, hoặc dời đường đỏ.');
        snap(); const r = addBoneKey(d, S.t, S.bone); if (!r) return say('Đã đủ ' + AK.MAX_KEYS + ' key.');
        S.key = r.key; dirty(); drawTL(); markBones(); return say('◆ Đã đặt key cho “' + boneLabel(S.bone) + '” tại ' + S.t.toFixed(2) + 's (xương khác không đổi).');
      }
      case 'addall': {
        snap(); const r = addAllKey(d, S.t); if (!r) return say('Đã đủ ' + AK.MAX_KEYS + ' key.');
        if (!r.added) { S.hist.u.pop(); return say('Mọi xương đã có key tại ' + S.t.toFixed(2) + 's.'); }
        S.key = r.key; dirty(); drawTL(); markBones(); return say('◆ Đã đặt key cho ' + r.added + ' xương còn thiếu tại ' + S.t.toFixed(2) + 's (xương đã có key giữ nguyên).');
      }
      case 'delbone': {
        const k = S.key || keyAt(d, S.t);
        if (!k || !hasBone(k, S.bone)) return say('Không có key của “' + boneLabel(S.bone) + '” tại ' + S.t.toFixed(2) + 's — dời đường đỏ tới ◆ ở dòng xương này (hoặc chọn đúng xương) rồi xóa.');
        snap(); const r = deleteBoneKey(d, k, S.bone); if (r === 'key') S.key = null;
        dirty(); drawTL(); markBones(); refreshValues(); return say('🗑 Đã xóa key của “' + boneLabel(S.bone) + '” tại ' + k.t.toFixed(2) + 's' + (r === 'key' ? ' (key trống nên bỏ luôn)' : ' (xương khác giữ nguyên)') + '.');
      }
      case 'dupkey': {
        if (!S.key) return say('Chọn một key (bấm ◆) trước.');
        let t = S.t; if (Math.abs(t - S.key.t) < EPS) t = S.key.t + Math.min(.5, d.dur / 4); if (t > d.dur) return say('Dời đường đỏ tới chỗ trống rồi nhân đôi.');
        snap(); const c = duplicateKey(d, S.key, t); if (!c) return say('Chỗ đó đã có key hoặc đã đủ ' + AK.MAX_KEYS + ' key.');
        S.key = c; S.t = c.t; dirty(); ctx.preview.seek(S.t); drawTL(); refreshValues(); return say('⧉ Đã nhân đôi key sang ' + c.t.toFixed(2) + 's.');
      }
      case 'delkey': { if (!S.key) return say('Chọn một key (bấm ◆) trước.'); snap(); if (!deleteKey(d, S.key)) return say('Clip cần ít nhất 1 key.'); S.key = null; dirty(); drawTL(); markBones(); refreshValues(); return; }
      case 'prevkey': { const k = [...d.keys].reverse().find(k => k.t < S.t - EPS); return k && (S.key = k, seek(k.t)); }
      case 'nextkey': { const k = d.keys.find(k => k.t > S.t + EPS); return k && (S.key = k, seek(k.t)); }
      case 'reset': snapEdit(); if (!resetBone(d, S.t, S.bone)) return; dirty(); drawTL(); refreshValues(); markBones(); return;
      case 'mirror': snapEdit(); if (!mirrorBone(d, S.t, S.bone)) return say('Xương này không có bên đối xứng.'); dirty(); drawTL(); markBones(); return say('⇋ Đã chép số đo sang ' + boneLabel(partner(S.bone)) + ' tại ' + S.t.toFixed(2) + 's.');
      case 'aicopy': return aiCopy();
      case 'aiapply': return aiApply();
      case 'proj': return finish(false);
      case 'save': return finish(true);
    }
  }
  const aiMsg = m => { S.ai.msg = m; const e = panel.querySelector('#cmaimsg'); if (e) e.textContent = m; };
  async function aiCopy() {
    if (!S.ai.desc.trim()) return aiMsg('Hãy nhập mô tả hành động ở ô số 1 trước.');
    const text = aiPrompt(S.ai.desc, S.ai.withCur ? S.def : null, !!S.def.lockLegs); let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { } t.remove();
    }
    S.ai.prompt = ok ? '' : text; if (!ok) { drawPanel(); }
    aiMsg(ok ? '✓ Đã sao chép prompt (' + text.length.toLocaleString('vi-VN') + ' ký tự). Dán vào Claude / ChatGPT / Gemini / Dola…, rồi dán JSON trả về vào ô số 2 và bấm “Áp dụng & chạy thử”.' : 'Trình duyệt không cho sao chép tự động — hãy chọn hết ô prompt bên dưới rồi copy thủ công.');
  }
  function aiApply() {
    commitPose();
    if (!S.ai.json.trim()) return aiMsg('Hãy dán JSON AI trả về vào ô số 2.');
    let r; try { r = parseAI(S.ai.json, { lockLegs: !!S.def.lockLegs }); } catch (e) { return aiMsg('Lỗi: ' + e.message); }
    const notes = aiNotes(r.def, r.warnings, S.ai.desc);
    snap(); S.def = r.def; S.key = null; S.t = 0; dirty(); drawPanel(); drawTL(); ctx.preview.seek(0); seek(0);
    ctx.preview.play(); const pb = tl.querySelector('#cmplay'); if (pb) pb.textContent = '⏸ Dừng';
    aiMsg('✓ Đã áp dụng clip “' + r.def.name + '” (' + r.def.dur.toFixed(1) + 's, ' + r.def.keys.length + ' key) — đang chạy thử. Muốn sửa: bấm Dừng, chọn xương và chỉnh tiếp; hoàn tác bằng ↶.' + (notes.length ? '\n⚠ ' + notes.join('\n⚠ ') : ''));
  }
  async function finish(toGit) {
    commitPose();
    if (S.busy) return;
    let fin; try { fin = finalize(S.def, S.def.name); } catch (e) { return say('Chưa dựng được clip: ' + e.message); }
    const w = fin.warnings.length ? '\n⚠ ' + fin.warnings.join('\n⚠ ') : '';
    if (!toGit) { const m = ctx.addToProject(fin.def); S.saved = true; S.dirty = false; return say(m + w); }
    S.busy = true; drawPanel(); say('⏳ Đang lưu…');
    try { const r = await ctx.save(fin.def, { name: S.def.name, cat: S.cat }); if (r.ok) { S.saved = true; S.dirty = false; } S.busy = false; drawPanel(); say(r.msg + w); }
    catch (e) { S.busy = false; drawPanel(); say('Lưu chưa hoàn tất: ' + e.message); }
  }

  /* ----- Sự kiện ----- */
  panel.addEventListener('click', e => {
    if (!S) return;
    const bn = e.target.closest('[data-bone]'); if (bn) return setBone(bn.dataset.bone);
    const a = e.target.closest('[data-a]'); if (a && !a.disabled) act(a.dataset.a, a);
  });
  panel.addEventListener('input', e => {
    if (!S) return; const el = e.target;
    if (el.dataset.p) return slide(el, false);
    if (el.dataset.ai) { S.ai[el.dataset.ai] = el.type === 'checkbox' ? el.checked : el.value; return; }
    const f = el.dataset.f; if (!f) return;
    if (f === 'name') { S.def.name = el.value; S.dirty = true; S.saved = false; }
    else if (f === 'cat') S.cat = el.value;
  });
  panel.addEventListener('toggle', e => { if (S && e.target.id === 'cmai') S.ai.open = e.target.open; }, true);
  panel.addEventListener('change', e => {
    if (!S) return; const el = e.target;
    if (el.dataset.p) return slide(el, true);
    const f = el.dataset.f; if (!f) return;
    if (f === 'dur') { snap(); setDur(S.def, +el.value); S.t = seekT(S.t); S.key = keyAt(S.def, S.t); dirty(); drawPanel(); drawTL(); ctx.preview.seek(S.t); }
    else if (f === 'loop' || f === 'ground' || f === 'lockLegs') { snap(); S.def[f] = el.checked; dirty(); }
    else if (f === 'cat') S.cat = el.value;
  });
  tl.addEventListener('click', e => { if (!S) return; const a = e.target.closest('[data-a]'); if (a && a.tagName === 'BUTTON' && !a.disabled) act(a.dataset.a, a); });
  tl.addEventListener('change', e => {
    if (!S) return; const el = e.target;
    if (el.dataset.a === 'auto') { S.auto = el.checked; if (S.auto && commitPose()) say('◆ Auto key bật — đã ghi tư thế đang chỉnh thành key.'); else say(S.auto ? 'Auto key bật: mỗi lần chỉnh tự ghi key.' : 'Auto key tắt: chỉnh xong bấm “◆ Ghi key” để giữ tư thế; dời đường đỏ sẽ bỏ tư thế chưa ghi.'); drawTL(); return; }
    if (el.dataset.a === 'klock') { if (!S.key) return say('Chọn một key (bấm ◆) rồi đổi khóa chân.'); snap(); if (el.value === '') delete S.key.lock; else S.key.lock = el.value === '1'; dirty(); drawTL(); }
    if (el.dataset.a === 'ease') { if (!S.key) return say('Chọn một key (bấm ◆) rồi đổi kiểu nội suy.'); snap(); if (el.value === 'flow') delete S.key.ease; else S.key.ease = el.value; dirty(); drawTL(); }
  });
  tl.addEventListener('input', e => { if (S && e.target.dataset.a === 'zoom') { S.pps = +e.target.value; const sc = tl.querySelector('#cmsc'), l = sc ? sc.scrollLeft : 0; drawTL(); tl.querySelector('#cmsc').scrollLeft = l; } });
  tl.addEventListener('pointerdown', e => {
    if (!S) return; const lane = e.target.closest('.cmln'); if (!lane) return;
    const kEl = e.target.closest('.cmk');
    if (kEl) { const k = S.def.keys[+kEl.dataset.k]; if (!k) return; S.key = k; seek(k.t); drag = { type: 'key', key: k, lane, x0: e.clientX, moved: false, pre: JSON.stringify(S.def) }; }
    else { drag = { type: 'scrub', lane }; seek(pointerT(e, lane)); }
    try { lane.setPointerCapture(e.pointerId); } catch { }
    e.preventDefault();
  });
  tl.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.type === 'scrub') return seek(pointerT(e, drag.lane));
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < 4) return;
    if (!drag.moved) { drag.moved = true; S.hist.u.push(drag.pre); S.hist.r.length = 0; }
    const t = pointerT(e, drag.lane); if (moveKey(S.def, drag.key, t)) { S.t = drag.key.t; dirty(); ctx.preview.seek(S.t); drawTL(); refreshValues(); }
  });
  const endDrag = () => { if (drag && drag.type === 'key' && drag.moved) { drawTL(); markBones(); } drag = null; };
  tl.addEventListener('pointerup', endDrag); tl.addEventListener('pointercancel', endDrag);

  /* ----- Vòng lặp: đồng bộ đường đỏ khi chạy thử; tự thoát nếu studio dừng xem thử (đổi nhân vật đang chọn…) ----- */
  function loop(now) {
    if (!S) return; raf = requestAnimationFrame(loop);
    if (!ctx.preview.alive()) { say('Đã dừng vì bạn chọn đối tượng khác — thoát trình chỉnh tay.'); return close(true); }
    if (ctx.preview.playing()) {
      S.t = Math.min(ctx.preview.time(), S.def.dur); updatePlayhead(true);
      if (now - lastVals > 120) { lastVals = now; refreshValues(); }
    }
  }

  function open(def, opts = {}) {
    S = { def: def ? JSON.parse(JSON.stringify(def)) : newDef(), t: 0, bone: 'lArm', key: null, hist: new History(), cat: ctx.cats[0], ai: { desc: '', json: '', withCur: false, open: false, msg: '', prompt: '' }, pps: 120, dirty: false, saved: false, busy: false, auto: true, base: null };
    if (opts.cat) { if (!ctx.cats.includes(opts.cat)) ctx.cats.push(opts.cat); S.cat = opts.cat; }   // sửa clip đã lưu: giữ danh mục cũ
    if (opts.edit) S.ai.withCur = true;                                                              // nhờ AI sửa tiếp → mặc định gửi kèm clip hiện tại
    if (!S.def.keys || !S.def.keys.length) S.def.keys = [{ t: 0, pose: {}, root: {} }];
    sortKeys(S.def); S.key = keyAt(S.def, 0);
    const w = tl.clientWidth || 600; S.pps = clamp(Math.round((w - LW - PAD * 3) / S.def.dur / 10) * 10, 40, 400);
    msg = '';
    ctx.onOpen && ctx.onOpen(); panel.hidden = tl.hidden = false;
    ctx.preview.open(S.def); drawPanel(); drawTL(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function close(force) {
    if (!S) return;
    if (!force && S.dirty && !S.saved && !confirm('Thoát và bỏ các chỉnh sửa chưa lưu / chưa thêm vào dự án?')) return;
    cancelAnimationFrame(raf); S = null; drag = null; ctx.preview.close(); panel.hidden = tl.hidden = true; panel.innerHTML = tl.innerHTML = ''; ctx.onClose && ctx.onClose();
  }
  /* ----- API cho gizmo xương ngay trong khung cảnh (studio): chọn xương, đọc tư thế tại đường đỏ, ghi key khi kéo vòng xoay ----- */
  const poseNow = () => { const P = {}; for (const b of AK.BONES) { P[b] = {}; for (const p of Object.keys(paramsOf(b))) P[b][p] = valueOf(S.def, S.t, b, p); } P.root = {}; for (const p of Object.keys(ROOT_RANGE)) P.root[p] = valueOf(S.def, S.t, 'root', p); return P; };
  return {
    open, close, isOpen: () => !!S,
    bone: () => (S ? S.bone : null),
    select: b => { if (S && b && b !== S.bone && paramsOf(b) && Object.keys(paramsOf(b)).length) setBone(b); },
    time: () => (S ? S.t : 0),
    poseAt: () => (S ? poseNow() : null),
    gizBegin: label => { if (S) snapEdit((label || 'giz') + ':' + Date.now()); },
    gizSet(bone, vals) {
      if (!S) return false;
      for (const [p, v] of Object.entries(vals)) if (!setParam(S.def, S.t, bone, p, v)) { say('Đã đủ ' + AK.MAX_KEYS + ' key — xóa bớt key rồi chỉnh tiếp.'); return false; }
      S.key = keyAt(S.def, S.t); dirty(); refreshValues(); return true;
    },
    /** Ghi nhiều xương một lần (IK: cả chuỗi khớp; hoặc 'root' = dịch chuyển cả người) — chỉ dựng lại bản xem trước một lần. */
    gizSetMany(map) {
      if (!S) return false;
      for (const [b, vals] of Object.entries(map)) for (const [p, v] of Object.entries(vals)) if (!setParam(S.def, S.t, b, p, v)) { say('Đã đủ ' + AK.MAX_KEYS + ' key — xóa bớt key rồi chỉnh tiếp.'); return false; }
      S.key = keyAt(S.def, S.t); dirty(); refreshValues(); return true;
    },
    /** Độ khóa chân tại đường đỏ, để gizmo tính khung xương đúng như lúc xem thử. */
    lockOpt: () => (S ? { lockW: AK.lockWeight(S.def, S.t) } : null),
    gizEnd() { if (S) { drawTL(); markBones(); refreshValues(); } },
    /** Dựng clip hoàn chỉnh từ bản đang chỉnh (để tạo clip tạm ở tab Clip). Trả { def, warnings } hoặc ném lỗi. */
    build() { if (!S) throw Error('Chưa mở trình tạo clip.'); commitPose(); const f = finalize(S.def, S.def.name); S.saved = true; S.dirty = false; return f; },
    dur: () => (S ? S.def.dur : 0),
  };
}
