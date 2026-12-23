/* 🧸 Truyện kể theo mẫu video — hội thoại CẮT QUA LẠI.
   Ý tưởng: AI chỉ viết NỘI DUNG (dàn ý, vai, lời thoại, cảm xúc, nền). Mọi thứ còn lại — vị trí đứng, camera,
   cỡ cảnh, nhịp cắt, nét mặt, clip đứng yên, giọng đọc, phụ đề — do code dựng theo mẫu, nên không "rời rạc".
   Mẫu rút từ 2 video: mỗi cảnh 1 nơi, 2–3 nhân vật; máy luôn ở NGƯỜI ĐANG NÓI (cận mặt, nét mặt rõ);
   nói xong cắt sang người đáp; cuối cảnh có cú cắt phản ứng im lặng. Không rung, không hiệu ứng.
   Phần thuần (không DOM / three) để test bằng node. Dùng lại helper của script-kit.js. */
import { SHOTS, MAX_SCENE, PANO_ZOOM, fold, findBy, findMentions, stripMentions, filterClips, parseClipFilter, camAngle, splitLongCams, swapXclose, fillBackgrounds } from './script-kit.js?v=ai17';
export { extractJSON } from './script-kit.js?v=ai17';

/* ---- Hằng số chỉnh nhanh ---- */
/* Bố cục: nhân vật chính (hero) đứng giữa; người khác đứng hai bên, hơi gần máy hơn (depth) và xoay vào trong (tilt độ).
   Tất cả cùng nhìn về phía máy nên người nói luôn nhìn thẳng ống kính, nền 360° giữ nguyên trong cả cảnh. */
export const LAYOUT = { gap: 1.3, depth: .7, tilt: 18, step: .55, max: 6 };
export const TIMING = { lead: .15, capHold: 1.4, gap: .15, tail: .3, reactMin: .8, reactMax: 1.8, perChar: .08 };
/* ---- Mẫu phụ đề dựng sẵn (ghi đè kiểu chữ của khối 'dlg'). Mọi mẫu đều đặt ĐỦ trường để không sót kiểu cũ.
   stk/stw = viền chữ (màu / độ dày), bgc/bdc/brad = nền / viền / bo góc hộp chữ ('transparent' = không nền),
   hlm = tô màu theo chữ đang đọc (none | color | flash | pop | jump), hlc = màu chữ đang đọc. */
export const SUBSTY = {
  story:  { name: '📖 Kể chuyện — trắng đậm, nền tối', f: { font: 'Be Vietnam Pro', size: 36, bold: true, italic: false, color: '#ffffff', bgc: '#000000a6', bdc: '', brad: 14, stk: '', stw: 0, hlm: 'color', hlc: '#ffd54a', anim: 'fade', animd: .3 } },
  yellow: { name: '⭐ Vàng nổi bật — viền đen', f: { font: 'Be Vietnam Pro', size: 40, bold: true, italic: false, color: '#ffe066', bgc: 'transparent', bdc: '', brad: 8, stk: '#1b1b1b', stw: 9, hlm: 'pop', hlc: '#ffffff', anim: 'pop', animd: .3 } },
  cute:   { name: '🌸 Dễ thương — hồng pastel', f: { font: 'Be Vietnam Pro', size: 36, bold: true, italic: false, color: '#6b3a4f', bgc: '#ffe3ecf2', bdc: '#ff9ebd', brad: 28, stk: '', stw: 0, hlm: 'jump', hlc: '#ff4f8b', anim: 'drop', animd: .5 } },
  fairy:  { name: '📜 Cổ tích — kem, viền nâu', f: { font: 'Playfair Display', size: 36, bold: false, italic: false, color: '#4a2c17', bgc: '#fff4d6ee', bdc: '#a86f3c', brad: 10, stk: '', stw: 0, hlm: 'color', hlc: '#c2410c', anim: 'up', animd: .4 } },
  neon:   { name: '💜 Neon karaoke — viền tím', f: { font: 'Montserrat', size: 38, bold: true, italic: false, color: '#ffffff', bgc: 'transparent', bdc: '', brad: 8, stk: '#7c3aed', stw: 9, hlm: 'jump', hlc: '#22e5ff', anim: 'zoom', animd: .35 } },
  clean:  { name: '✨ Gọn sạch — chữ trắng viền mảnh', f: { font: 'Be Vietnam Pro', size: 36, bold: true, italic: false, color: '#ffffff', bgc: 'transparent', bdc: '', brad: 8, stk: '#000000', stw: 6, hlm: 'none', hlc: '#ffd54a', anim: 'fade', animd: .3 } },
};
export const DEFAULT_SUBSTY = 'story';

export const SHOT_FOV = { wide: 40, medium: 35, close: 30, xclose: 26 };

/** Góc máy ĐA DẠNG: chính diện, 3/4 (cùng phía / ngược phía), nghiêng ngang gần profile, từ trên, từ dưới, nghiêng khung.
 *  Cảm xúc chọn "nhóm góc" phù hợp; trong nhóm xoay vòng theo lượt n (mỗi lần đổi người nói) nên các cú cắt qua lại không giống nhau.
 *  Tên góc: front | near3q / far3q (3/4 phía mình đứng / phía đối diện) | side (gần profile) | high / highSide | low / lowSide | dutchL / dutchR / highDutch */
export function storyAngle(emo, peak, x = 0, n = 0) {
  const e = fold(emo), side = x > 0 ? 'R' : 'L';
  const pick = a => a[((n % a.length) + a.length) % a.length];
  if (peak && /de doa|dac thang/.test(e)) return pick(['low', 'lowSide', 'low']);
  if (peak && /gian|tuc|soc|ngac nhien|bat ngo|hoang/.test(e)) return pick(['dutch' + side, 'near3q', 'dutch' + (side === 'L' ? 'R' : 'L'), 'high']);
  if (/buon|khoc|(^|[^a-z])so([^a-z]|$)|xau ho|co don|that vong|toi loi/.test(e)) return pick(['high', 'highSide', 'far3q', 'highDutch']);
  if (peak) return pick(['dutch' + side, 'near3q', 'low']);
  if (/gian|tuc|buc|ghen/.test(e)) return pick(['near3q', 'low', 'side', 'front']);
  if (/vui|cuoi|hao hung|hanh phuc|tu hao/.test(e)) return pick(['front', 'near3q', 'low', 'far3q']);
  return pick(['front', 'near3q', 'far3q', 'side', 'high', 'front', 'low']);
}

/** Đổi tên góc → thông số camera. Dấu yaw lấy theo camAngle của script-kit (frontL / frontR) để luôn đúng chiều với Studio. */
export function storyAngleParams(angle, x = 0) {
  const sgnL = Math.sign((camAngle({ angle: 'frontL' }) || {}).yaw) || -1;   // chiều yaw khi camera lệch về TRÁI
  const dir = x > 0 ? -sgnL : sgnL;                                          // phía nhân vật đang đứng
  const near = m => ({ yaw: dir * m }), far = m => ({ yaw: -dir * m });
  const T = {
    front:     { yaw: 0, pit: 0, hgt: 0, rol: 0 },
    near3q:    { ...near(24), pit: 2, hgt: 0, rol: 0 },
    far3q:     { ...far(24), pit: 2, hgt: 0, rol: 0 },
    side:      { ...far(52), pit: 0, hgt: 0, rol: 0 },
    high:      { yaw: 0, pit: 26, hgt: .1, rol: 0 },
    highSide:  { ...near(32), pit: 22, hgt: .1, rol: 0 },
    highDutch: { ...far(18), pit: 20, hgt: .1, rol: 0 },
    low:       { yaw: 0, pit: -14, hgt: -.25, rol: 0 },
    lowSide:   { ...far(30), pit: -12, hgt: -.2, rol: 0 },
    dutchL:    { ...near(16), pit: 0, hgt: 0, rol: 0 },
    dutchR:    { ...near(16), pit: 0, hgt: 0, rol: 0 },
  };
  return T[angle] || camAngle({ angle });   // tên cũ (frontL / frontR / ...) vẫn chạy qua camAngle
}

/* ---- Tư thế khi nói: theo cảm xúc. kw = từ khóa dò trong tên clip của thư viện; body = các dáng người [cúi(+)/ngả(−), xoay, nghiêng, nhún] dùng luân phiên. ---- */
const POSES = [
  { re: /gian|tuc|buc|ghen|de doa/, kw: ['angry', 'gian', 'tuc gian', 'point', 'pointing', 'chi tay', 'argue', 'yell', 'chong nanh', 'hands on hips'], body: [[9, 0, 0, 0], [7, 9, 3, 0], [-5, -7, 0, 0]] },
  { re: /buon|khoc|tui|that vong|co don|toi loi|hoi han/, kw: ['sad', 'buon', 'cry', 'crying', 'khoc', 'disappointed', 'that vong'], body: [[10, 0, 4, 0], [8, -12, -3, 0], [12, 6, 0, 0]] },
  { re: /ngac nhien|bat ngo|soc|hoang hot/, kw: ['surprised', 'surprise', 'ngac nhien', 'bat ngo', 'shocked', 'giat minh'], body: [[-9, 0, 0, .07], [-7, 8, 4, 0], [6, -6, 0, 0]] },
  { re: /(^|[^a-z])so([^a-z]|$)|so hai|lo lang|lo so|hoang so|run/, kw: ['scared', 'fear', 'so hai', 'nervous', 'worried', 'lo lang'], body: [[-7, 10, 3, 0], [-6, -10, -3, 0], [8, 0, 5, 0]] },
  { re: /xau ho|ngai|then/, kw: ['shy', 'xau ho', 'ngai', 'bashful', 'embarrassed'], body: [[7, 14, 5, 0], [6, -14, -5, 0]] },
  { re: /nghi ngo|hoai nghi|kho chiu|chan|khong tin|mia mai|khinh/, kw: ['shrug', 'nhun vai', 'crossed arms', 'arms crossed', 'khoanh tay', 'dismiss', 'shake head', 'lac dau'], body: [[-4, 12, 6, 0], [0, -10, -6, 0]] },
  { re: /tu man|dac y|dac thang|tu tin|kieu ngao|quyet tam/, kw: ['proud', 'confident', 'tu tin', 'tu hao', 'hands on hips', 'chong nanh', 'crossed arms', 'khoanh tay'], body: [[-7, 8, 0, 0], [-5, -8, -4, 0]] },
  { re: /suy nghi|tu lu|phan van|to mo/, kw: ['think', 'thinking', 'suy nghi', 'ponder', 'phan van'], body: [[3, 9, 7, 0], [5, -9, -7, 0]] },
  { re: /vui|mung|hanh phuc|phan khich|hao huc|cuoi|thich/, kw: ['happy', 'vui', 'cheer', 'clap', 'vo tay', 'laugh', 'cuoi', 'excited', 'wave', 'vay tay', 'an mung'], body: [[-4, 0, 5, .1], [0, 10, -5, .08], [4, -8, 0, .06]] },
  { re: /cam dong|yeu|am ap|xuc dong/, kw: ['love', 'yeu', 'heart', 'tim', 'thankful', 'cam on'], body: [[6, 6, 5, 0], [5, -6, -5, 0]] },
  { re: /./, kw: ['talk', 'talking', 'noi chuyen', 'explain', 'explaining', 'giai thich', 'gesture', 'nod', 'gat dau', 'agree'], body: [[5, 0, 0, 0], [2, 9, 3, 0], [3, -9, -3, 0], [-4, 0, 4, 0]] },
];
const POSE_SKIP = /(^|[^a-z])(walk|walking|run|running|di bo|chay|sit|sitting|ngoi|lie|lying|nam xuong|sleep|ngu|dance|nhay mua|fall|falling|nga|die|dead|chet|fight|punch|kick|swim|crawl)([^a-z]|$)/;
export const poseOf = emo => { const e = fold(emo || ''); return POSES.find(p => e && p.re.test(e)) || POSES[POSES.length - 1]; };
/** Clip thư viện hợp cảm xúc (kèm clip nói chuyện chung), đã bỏ đi lại / ngồi / nằm… */
export function talkClips(anims, emo) {
  const own = poseOf(emo), generic = POSES[POSES.length - 1];
  const find = kw => anims.filter(a => { const n = fold(a.name + ' ' + a.id).replace(/[_-]+/g, ' '); return !POSE_SKIP.test(n) && kw.some(k => wordRe(k).test(n)); });
  const hit = find(own.kw); return hit.length ? hit : find(generic.kw);
}

const r2 = v => Math.round(v * 100) / 100;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
const NAR_RE = /^(narrator|nguoi ke|loi dan|ke chuyen|dan truyen|voice|vo)$/;
const DLG_MIN = { nm: true, anim: 'none', animd: .35, lang: 'vi', voice: '', rate: 1, pitch: 1, vol: 1, who: '', font: 'Be Vietnam Pro', text: '', size: 34, color: '#ffffff', x: 50, y: 88, rot: 0, opacity: 1, dur: 3 };
const wordRe = w => new RegExp('(^|[^a-z0-9])' + w + '([^a-z0-9]|$)');

/* ---- Clip đứng yên (nền) ---- */
const BREATH_RE = /(^|[^a-z0-9])(dung tho|hit tho|breath)/;
const IDLE_KEYS = ['idle', 'dung yen', 'tho', 'dung', 'nghi', 'cho', 'stand', 'breath'];
export function pickIdle(anims) {
  for (const k of IDLE_KEYS) {
    const re = wordRe(k), hit = anims.filter(a => re.test(fold(a.name + ' ' + a.id)));
    if (hit.length) { const lp = hit.filter(a => a.loop !== false); return (lp.length ? lp : hit).sort((p, q) => fold(p.name).length - fold(q.name).length)[0]; }
  }
  return null;
}

/** Mọi clip đứng thở (mỗi vai một kiểu cho đỡ giống nhau); thư viện không có clip thở thì lùi về clip đứng yên. */
export function idleSet(anims) {
  const br = anims.filter(a => a.loop !== false && BREATH_RE.test(fold(a.name + ' ' + a.id)));
  if (br.length) return br;
  const one = pickIdle(anims); return one ? [one] : [];
}

/* ---- Cảm xúc (từ AI viết) → biểu cảm có thật của nhân vật ---- */
const EMO = [
  { k: ['vui', 'vui ve', 'hanh phuc', 'happy', 'joy', 'mung', 'hao hung', 'phan khich', 'thich thu', 'cuoi', 'smile', 'to mo', 'hao hung'], w: ['vui', 'cuoi', 'hanh phuc', 'happy', 'smile', 'joy', 'mung', 'thich'] },
  { k: ['cuoi lon', 'haha', 'buon cuoi', 'hai huoc'], w: ['cuoi', 'haha', 'laugh', 'vui', 'happy'] },
  { k: ['gian', 'tuc', 'cau', 'no', 'buc', 'gian du', 'angry', 'ghen'], w: ['gian', 'tuc', 'cau', 'angry', 'no', 'buc'] },
  { k: ['buon', 'khoc', 'thuong tam', 'tui than', 'sad', 'cry', 'that vong', 'ton thuong'], w: ['buon', 'khoc', 'sad', 'cry', 'tui', 'nuoc mat'] },
  { k: ['ngac nhien', 'bat ngo', 'soc', 'surprise', 'shock', 'wow', 'hoang hot'], w: ['ngac', 'bat ngo', 'soc', 'surprise', 'shock', 'wow', 'ngo ngang'] },
  { k: ['so', 'so hai', 'hoang so', 'lo so', 'lo lang', 'scared', 'fear', 'run'], w: ['so', 'hoang', 'scare', 'fear', 'lo'] },
  { k: ['tu man', 'dac y', 'nham hiem', 'gian xao', 'khinh', 'smug', 'mia mai', 'kieu ngao', 'tu tin'], w: ['tu man', 'dac y', 'smug', 'nham', 'gian xao', 'khinh', 'smirk', 'tu tin'] },
  { k: ['nghi ngo', 'hoai nghi', 'kho chiu', 'chan', 'chan nan', 'mat mo', 'bored', 'luom', 'khong tin'], w: ['nghi', 'hoai nghi', 'chan', 'bored', 'khinh', 'meo', 'kho chiu'] },
  { k: ['xau ho', 'ngai', 'e then', 'then', 'shy', 'dang yeu'], w: ['xau', 'ngai', 'then', 'shy', 'blush', 'dang yeu'] },
  { k: ['suy nghi', 'tu lu', 'phan van', 'nghi'], w: ['suy nghi', 'think', 'phan van'] },
  { k: ['cam dong', 'yeu thuong', 'xuc dong', 'am ap', 'bieu lo'], w: ['cam dong', 'yeu', 'xuc dong', 'love', 'am ap'] },
  { k: ['binh thuong', 'diem tinh', 'neutral', 'binh tinh', 'noi'], w: ['binh thuong', 'neutral', 'mac dinh', 'normal'] },
];
const hasW = (name, w) => (w.length > 3 ? name.includes(w) : wordRe(w).test(name));
/** opts: [{id,name}] của ĐÚNG nhân vật. want = expr AI chọn; emo = từ cảm xúc. Trả mục biểu cảm hoặc null. */
export function pickExpr(opts, emo, want) {
  if (!opts || !opts.length) return null;
  if (want !== undefined && want !== null && want !== '') { const m = findBy(opts, want); if (m) return m; }
  const e = fold(emo); if (!e) return null;
  const groups = EMO.filter(g => g.k.includes(e) || g.k.some(k => k.length > 3 && e.includes(k)));
  for (const g of groups) for (const w of g.w) { const m = opts.find(o => hasW(fold(o.name), w)); if (m) return m; }
  return null;
}

/* ---- Bố cục đứng ---- */
export function layout(n, L = LAYOUT) {
  const out = [{ x: 0, z: 0, rot: 0 }];
  for (let k = 1; k < Math.min(n, L.max); k++) {
    const side = k % 2 ? 1 : -1, ring = Math.ceil(k / 2);
    out.push({ x: r2(side * (L.gap + (ring - 1) * L.step * 2)), z: r2(L.depth + (ring - 1) * L.step), rot: r2(-side * L.tilt) });
  }
  return out;
}

/* ---- DÀN CẢNH (blocking): AI chọn ô trái/giữa/phải + xa/gần + hướng nhìn + tư thế; code đổi sang tọa độ rồi tự giãn cách, tránh che mặt / lọt khung ----
   x: trục ngang (+ = phải màn hình). z: + = gần máy. rot: độ, + = quay mặt sang phải màn hình. */
export const BLOCK = {
  sp: { sat: 1.25, vua: 1.7, xa: 2.6 },          // bước giữa hai ô ngang liền kề ("spacing" của cảnh)
  z: { xa: -.8, vua: 0, gan: .8 },               // độ xa / gần máy
  minDx: 1.1, minDist: 1.3,                      // 2 người luôn cách nhau ít nhất từng ấy (ngang / thực), kể cả spacing "sát"
  maxX: 3.6, zMin: -1.6, zMax: 1.6,              // giữ trong khung cảnh trung
  clear: { close: 1.5, xclose: 1.8 },            // người khác phải đứng ngoài khoảng ngang này quanh người đang được quay cận
  faceMin: 20, faceMax: 45, inward: 30           // góc nghiêng khi nhìn người khác (vẫn thấy mặt), góc "vào trong / ra ngoài"
};
const SLOT = { traixa: -2, trai: -1, giua: 0, phai: 1, phaixa: 2 };
const kf = v => fold(v).replace(/[^a-z]/g, '');

/** Đổi ô AI chọn → tọa độ thô. order = mảng vai; bySt = Map(vai → {slot, depth, face, clip}); spacing đã kf(). Người chưa có ô → ô trống gần giữa nhất. */
function blockPlan(order, bySt, spacing) {
  const G = BLOCK.sp[spacing] || BLOCK.sp.vua, items = order.map(c => {
    const e = bySt.get(c) || {}, s = SLOT[kf(e.slot)], z = BLOCK.z[kf(e.depth)];
    return { c, x: s === undefined ? null : s * G, z: z === undefined ? 0 : z, face: e.face };
  });
  const taken = new Set(items.filter(i => i.x !== null).map(i => i.x)), cand = [0, 1, -1, 2, -2, 3, -3].map(v => v * G);
  for (const it of items) if (it.x === null) { it.x = cand.find(x => !taken.has(x)); if (it.x === undefined) it.x = 0; taken.add(it.x); }
  return items;
}

/** Hướng mặt sau khi đã chốt chỗ đứng. face: "" (mặc định: nghiêng nhẹ vào trong) | máy | ref/tên người cần nhìn | vào trong | ra ngoài. Không bao giờ quay lưng. */
function faceAll(items, refC) {
  const at = new Map(items.map(i => [i.c, i])), sg = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
  for (const it of items) {
    const f = kf(it.face);
    let r = it.x ? -sg(it.x) * LAYOUT.tilt : 0;                                   // mặc định
    if (/^(may|camera|ongkinh|thang)/.test(f)) r = 0;
    else if (/^vaotrong|^trong/.test(f)) r = -sg(it.x) * BLOCK.inward;
    else if (/^ra/.test(f)) r = sg(it.x) * BLOCK.inward;
    else if (f) {
      const t = at.get(refC(it.face));
      if (t && t !== it) { const dx = t.x - it.x, dz = t.z - it.z, ang = Math.atan2(Math.abs(dx), dz) * 180 / Math.PI; r = sg(dx || 1) * clampN(ang, BLOCK.faceMin, BLOCK.faceMax); }
    }
    it.rot = r2(r); delete it.face;
  }
  return items;
}

/** Giãn cách + chống che / lọt khung. items [{c,x,z,...}] sửa tại chỗ (giữ nguyên thứ tự trái → phải, chỉ NỚI khoảng cách, rồi căn lại quanh tâm cũ).
 *  camReq [{c, shot}] = các cú quay cận sẽ có trong cảnh: hàng xóm của người được quay cận phải cách ≥ B.clear[shot].
 *  Quá đông thì thu về mức tối thiểu (minDx / minDist). Trả mảng câu cảnh báo cho chỗ không giải quyết được. */
export function resolveBlocking(items, camReq = [], B = BLOCK) {
  for (const it of items) { it.x = num(it.x, 0); it.z = clampN(num(it.z, 0), B.zMin, B.zMax); }
  const need = (a, b) => Math.max(B.minDx, Math.sqrt(Math.max(0, B.minDist * B.minDist - (a.z - b.z) ** 2)));
  const clr = new Map(); for (const r of camReq) { const t = items.find(i => i.c === r.c); if (t) clr.set(t, Math.max(clr.get(t) || 0, B.clear[r.shot] || 0)); }
  const bad = [], srt = items.map((it, i) => ({ it, i })).sort((p, q) => p.it.x - q.it.x || p.i - q.i).map(p => p.it);
  if (srt.length > 1) {
    const mean = srt.reduce((t, i) => t + i.x, 0) / srt.length, lim = 2 * B.maxX, sum = a => a.reduce((t, v) => t + v, 0);
    const fg = (t, o) => (clr.get(t) || 0) * (1 + .5 * Math.max(0, o.z - t.z));   // người đứng gần máy hơn người được quay trông to + bị đẩy ra mép → chừa rộng hơn
    const G = srt.slice(1).map((b, k) => { const a = srt[k], hard = need(a, b), soft = Math.max(hard, fg(a, b), fg(b, a)); return { a, b, hard, soft, d: b.x - a.x }; });
    let gaps = G.map(g => Math.max(g.d, g.soft));
    if (sum(gaps) > lim) gaps = G.map(g => g.soft);
    if (sum(gaps) > lim) gaps = G.map(g => g.hard);
    const span = sum(gaps), orig = srt.map(i => i.x), rel = [0]; gaps.forEach(g => rel.push(rel[rel.length - 1] + g));
    const piv = orig.reduce((bi, v, k) => (Math.abs(v - mean) < Math.abs(orig[bi] - mean) ? k : bi), 0);   // neo quanh người ở giữa nhóm để tâm điểm không bị lệch
    const x0 = clampN(orig[piv] - rel[piv], -B.maxX, B.maxX - span);
    srt.forEach((it, k) => { it.x = x0 + rel[k]; });
    G.forEach((g, k) => {
      if (gaps[k] < g.hard - .05) bad.push(g.a.c.nm + ' và ' + g.b.c.nm + ' vẫn đứng quá gần (cảnh quá đông)');
      else if (gaps[k] < g.soft - .05) bad.push('cận mặt ' + ((clr.get(g.a) || 0) >= (clr.get(g.b) || 0) ? g.a : g.b).c.nm + ' có người lọt vào khung (cảnh quá đông)');
    });
  }
  items.forEach(i => { i.x = r2(i.x); i.z = r2(i.z); });
  return [...new Set(bad)];
}

/* ---- Vị trí do AI chọn: đội hình + thứ tự trái → phải (AI không ghi tọa độ để khỏi đứng chồng nhau) ---- */
export function formation(kind, n, L = LAYOUT) {
  const k = fold(kind).replace(/[^a-z]/g, '');
  return Array.from({ length: n }, (_, i) => {
    const m = i - (n - 1) / 2;
    if (k === 'hangngang' || n < 2) return { x: r2(m * L.gap), z: 0, rot: 0 };
    if (k === 'doimat') { const side = m < 0 ? -1 : 1; return { x: r2(m * L.gap * 1.2), z: 0, rot: m ? -side * 45 : 0 }; }
    return { x: r2(m * L.gap), z: r2(Math.abs(m) * L.depth * .6), rot: r2(-m * L.tilt * .8) };   // vòng cung
  });
}

/* ---- Chọn nền theo id / tên / từ khóa; cùng địa điểm → cùng nền ---- */
function pickBg(bgs, q) {
  if (q === undefined || q === null || q === '') return null;
  const direct = findBy(bgs, q); if (direct) return direct;
  const toks = fold(q).split(/[^a-z0-9]+/).filter(t => t.length >= 3); if (!toks.length) return null;
  let best = null, bs = 0;
  for (const b of bgs) { const f = fold(b.name); const sc = toks.filter(t => f.includes(t)).length + (b.kind === 'pano' ? .1 : 0); if (sc > bs) { bs = sc; best = b; } }
  return bs >= 1 ? best : null;
}

/* ---- Giọng từng vai. Edge chỉ có 1 nữ + 1 nam cho mỗi thứ tiếng → trẻ / già / trùng loại được tách bằng cao độ + tốc độ. */
const VOICE_PAIR = { vi: ['vi-VN-HoaiMyNeural', 'vi-VN-NamMinhNeural'], en: ['en-US-AriaNeural', 'en-US-GuyNeural'], zh: ['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural'], ja: ['ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'], ko: ['ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'] };
const VOICE_KIND = { 'nữ': [0, 1, 1.15], 'nam': [1, 1, 1.15], 'bé gái': [0, 1.3, 1.2], 'bé trai': [1, 1.35, 1.2], 'bà': [0, .85, 1.05], 'ông': [1, .85, 1.05] };   // [0 nữ | 1 nam, cao độ, tốc độ]
const VOICE_STEP = [0, .12, -.1, .22, -.18];
/** kind: loại giọng AI chọn; nth: người thứ mấy (từ 0) dùng cùng loại. Giữ dấu vì “bà” (bà cụ) khác “ba”. */
export function castVoice(kind, lang = 'vi', nth = 0) {
  const [g, pitch, rate] = VOICE_KIND[String(kind || '').trim().toLowerCase().normalize('NFC')] || VOICE_KIND['nữ'], pair = VOICE_PAIR[lang];
  return { voice: pair ? 'edge:' + pair[g] : '', pitch: r2(pitch + VOICE_STEP[nth % VOICE_STEP.length]), rate };
}

/* ---------- ÂM THANH HIỆU ỨNG TỰ TẠO ----------
   Không cần tải / tìm file: mọi tiếng được tổng hợp bằng code (WAV 16-bit mono) rồi đăng ký vào kho media
   (xem regSynth trong studio.html), nên xuất video vẫn trộn được như file thật.
   Dựng tự động: chuyển cảnh = vút · chú thích = ting nhẹ · cảm xúc đổi = tiếng ngắn theo cảm xúc (tối đa vài lần / cảnh)
   · câu "peak" = tiếng nhấn · cử chỉ = vút nhỏ · nền theo tên bối cảnh (mưa, biển, đêm, vườn, gió) = âm thanh môi trường lặp. */
export const SFX = { vol: { whoosh: .4, caption: .3, sting: .38, impact: .45, swish: .28, amb: .12, rain: .15 }, maxStings: 3, gapMin: 2.6 };
const SR = 32000;
const hash32 = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const mkRng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mkBuf = d => new Float32Array(Math.max(1, Math.ceil(d * SR)));
const span = (b, t0, d) => { const i0 = Math.max(0, Math.floor(t0 * SR)); return [i0, Math.max(0, Math.min(b.length - i0, Math.floor(d * SR)))]; };

/** Một nốt: f0→f1 (trượt theo hàm mũ), a = attack (s), dec = độ tắt dần, wave = sine | soft | tri | saw, vib/trem = rung cao độ / rung biên độ. */
function tone(b, o) {
  const { f0, f1 = f0, t0 = 0, d, g = .5, a = .008, dec = 3, wave = 'sine', vib = 0, vhz = 5, trem = 0, thz = 10 } = o, [i0, n] = span(b, t0, d); let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, tt = i / SR, f = f0 * Math.pow(f1 / f0, u) * (1 + vib * Math.sin(2 * Math.PI * vhz * tt));
    ph += 2 * Math.PI * f / SR;
    let w = Math.sin(ph);
    if (wave === 'tri') w = (2 / Math.PI) * Math.asin(w);
    else if (wave === 'soft') w += .3 * Math.sin(2 * ph) + .1 * Math.sin(3 * ph);
    else if (wave === 'saw') w += .5 * Math.sin(2 * ph) + .33 * Math.sin(3 * ph) + .25 * Math.sin(4 * ph);
    let e = Math.min(1, tt / a) * Math.exp(-dec * u) * Math.min(1, (n - i) / (SR * .012));
    if (trem) e *= 1 - trem + trem * (.5 + .5 * Math.sin(2 * Math.PI * thz * tt));
    b[i0 + i] += g * w * e;
  }
}
/** Nhiễu trắng qua lowpass (lp) / highpass (hp) một cực. */
function noise(b, R, o) {
  const { t0 = 0, d, g = .5, a = .004, dec = 5, lp = 0, hp = 0 } = o, [i0, n] = span(b, t0, d);
  const kl = lp ? 1 - Math.exp(-2 * Math.PI * lp / SR) : 1, kh = hp ? 1 - Math.exp(-2 * Math.PI * hp / SR) : 0; let yl = 0, yh = 0;
  for (let i = 0; i < n; i++) {
    let x = R() * 2 - 1; if (lp) { yl += kl * (x - yl); x = yl; } if (hp) { yh += kh * (x - yh); x -= yh; }
    b[i0 + i] += g * x * Math.min(1, i / (a * SR)) * Math.exp(-dec * i / n) * Math.min(1, (n - i) / (SR * .01));
  }
}
/** Nhiễu qua bộ lọc băng thông quét tần số f0→f1 — tiếng "vút". */
function sweep(b, R, o) {
  const { t0 = 0, d, f0, f1, q = 2.5, g = .6 } = o, [i0, n] = span(b, t0, d); let low = 0, band = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, fc = Math.min(f0 * Math.pow(f1 / f0, u), SR / 6), f = 2 * Math.sin(Math.PI * fc / SR), x = R() * 2 - 1;
    low += f * band; const high = x - low - band / q; band += f * high;
    b[i0 + i] += g * band * Math.pow(Math.sin(Math.PI * u), 1.5);
  }
}
/** Cắt N mẫu đầu, trộn đuôi (X mẫu thừa) vào đầu để vòng lặp không bị "cạch". */
function loopable(b, N, X) { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = b[i]; for (let i = 0; i < X; i++) { const w = i / X * Math.PI / 2; o[i] = b[i] * Math.sin(w) + b[N + i] * Math.cos(w); } return o; }
const bell = (b, f, t0, d, g, dec = 4) => { tone(b, { f0: f, t0, d, g, a: .003, dec }); tone(b, { f0: f * 2.76, t0, d: d * .6, g: g * .25, a: .003, dec: dec * 1.6 }); tone(b, { f0: f * 5.4, t0, d: d * .3, g: g * .1, a: .002, dec: dec * 2 }); };

const RECIPES = {
  'stk-whoosh':   { name: '🌬 Vút chuyển cảnh', dur: .8, make(R) { const b = mkBuf(.8); sweep(b, R, { d: .8, f0: 250, f1: 3400, q: 2.2 }); return b; } },
  'stk-swish':    { name: '🌬 Vút nhỏ (cử chỉ)', dur: .35, make(R) { const b = mkBuf(.35); sweep(b, R, { d: .33, f0: 700, f1: 2800, q: 3 }); return b; } },
  'stk-caption':  { name: '🔔 Hiện chú thích', dur: .7, make() { const b = mkBuf(.7); tone(b, { f0: 700, f1: 1000, d: .12, g: .3, dec: 3 }); bell(b, 1318, .06, .6, .5, 5.5); return b; } },
  'stk-ding':     { name: '😄 Ting vui', dur: 1.1, make() { const b = mkBuf(1.1); bell(b, 1175, 0, 1, .5); bell(b, 1568, .16, .9, .45); return b; } },
  'stk-surprise': { name: '😮 Ồ! ngạc nhiên', dur: .9, make() { const b = mkBuf(.9); tone(b, { f0: 350, f1: 900, d: .3, g: .5, dec: 1.2, vib: .01, wave: 'soft' }); tone(b, { f0: 700, f1: 1400, d: .3, g: .22, dec: 1.2, t0: .02 }); bell(b, 1568, .3, .55, .4, 5); return b; } },
  'stk-anger':    { name: '😠 Bùm giận', dur: 1, make(R) { const b = mkBuf(1); tone(b, { f0: 110, f1: 40, d: .95, g: 1, dec: 4, a: .004 }); noise(b, R, { d: .4, g: .6, dec: 6, lp: 420 }); tone(b, { f0: 180, d: .5, g: .22, dec: 3, wave: 'saw' }); tone(b, { f0: 187, d: .5, g: .22, dec: 3, wave: 'saw' }); return b; } },
  'stk-sad':      { name: '😢 Buồn', dur: 1.7, make() { const b = mkBuf(1.7); tone(b, { f0: 392, f1: 370, d: .8, g: .5, dec: 1.6, a: .04, vib: .008, vhz: 5.5, wave: 'soft' }); tone(b, { f0: 330, f1: 311, d: 1.1, t0: .55, g: .5, dec: 2.2, a: .04, vib: .01, vhz: 5.5, wave: 'soft' }); return b; } },
  'stk-fear':     { name: '😨 Sợ hãi', dur: 1.5, make(R) { const b = mkBuf(1.5); tone(b, { f0: 932, d: 1.4, g: .3, dec: 2, a: .5, trem: .6, thz: 11 }); tone(b, { f0: 988, d: 1.4, g: .3, dec: 2, a: .5, trem: .6, thz: 11 }); tone(b, { f0: 55, d: .9, g: .8, dec: 3, a: .02 }); noise(b, R, { d: 1, g: .05, a: .3, dec: 2, hp: 3000 }); return b; } },
  'stk-doubt':    { name: '🤨 Hmm nghi ngờ', dur: 1.1, make() { const b = mkBuf(1.1); tone(b, { f0: 220, f1: 310, d: .55, g: .5, dec: 1.5, vib: .015, vhz: 7, wave: 'tri' }); tone(b, { f0: 330, f1: 440, d: .5, t0: .5, g: .4, dec: 2.5, wave: 'tri' }); return b; } },
  'stk-smug':     { name: '😏 Tự mãn', dur: 1.1, make() { const b = mkBuf(1.1); tone(b, { f0: 392, d: .26, g: .5, dec: 2, wave: 'tri' }); tone(b, { f0: 349, t0: .3, d: .26, g: .5, dec: 2, wave: 'tri' }); tone(b, { f0: 311, t0: .6, d: .5, g: .5, dec: 3, wave: 'tri', vib: .02, vhz: 6 }); return b; } },
  'stk-shy':      { name: '😳 Tim đập (xấu hổ)', dur: 1, make() { const b = mkBuf(1); tone(b, { f0: 80, f1: 45, d: .22, g: 1, dec: 5, a: .004 }); tone(b, { f0: 80, f1: 45, t0: .28, d: .22, g: .8, dec: 5, a: .004 }); tone(b, { f0: 1760, t0: .55, d: .3, g: .22, dec: 7 }); return b; } },
  'stk-touch':    { name: '🥹 Cảm động', dur: 1.9, make() { const b = mkBuf(1.9); [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => bell(b, f, k * .2, 1.1, .35, 3.6)); return b; } },
  'stk-impact':   { name: '💥 Nhấn mạnh', dur: 1.2, make(R) { const b = mkBuf(1.2); tone(b, { f0: 150, f1: 38, d: 1.1, g: 1, dec: 4.5, a: .003 }); noise(b, R, { d: .3, g: .7, dec: 7, lp: 1400 }); noise(b, R, { d: .6, g: .12, dec: 6, hp: 4000 }); return b; } },
  'stk-amb-rain':  { name: '🌧 Mưa (môi trường, lặp)', dur: 6, loop: true, make(R) {
    const N = 6 * SR, X = Math.floor(.3 * SR), b = new Float32Array(N + X); let yl = 0, yh = 0;
    for (let i = 0; i < b.length; i++) { yl += .6 * ((R() * 2 - 1) - yl); yh += .02 * (yl - yh); b[i] = (yl - yh) * .5; }
    for (let k = 0, m = Math.floor((N + X) / SR * 40); k < m; k++) { const t0 = R() * (N + X) / SR, f = 2000 + R() * 3000, g = .12 + R() * .2; tone(b, { f0: f, f1: f * .6, t0, d: .02, g, a: .001, dec: 5 }); }
    return loopable(b, N, X); } },
  'stk-amb-wind':  { name: '🍃 Gió (môi trường, lặp)', dur: 6, loop: true, make(R) {
    const N = 6 * SR, X = Math.floor(.3 * SR), b = new Float32Array(N + X); let low = 0, band = 0;
    for (let i = 0; i < b.length; i++) { const t = i / SR, fc = 380 + 260 * Math.sin(2 * Math.PI * t / 6) + 120 * Math.sin(2 * Math.PI * t / 3 + 1), f = 2 * Math.sin(Math.PI * fc / SR), x = R() * 2 - 1;
      low += f * band; const high = x - low - band / 1.6; band += f * high; b[i] = band * (.55 + .45 * Math.sin(2 * Math.PI * t / 2 + .5)); }
    return loopable(b, N, X); } },
  'stk-amb-waves': { name: '🌊 Sóng biển (môi trường, lặp)', dur: 6, loop: true, make(R) {
    const N = 6 * SR, X = Math.floor(.3 * SR), b = new Float32Array(N + X); let yl = 0, yf = 0, yh = 0;
    for (let i = 0; i < b.length; i++) { const t = i / SR, e = .25 + .75 * Math.pow(Math.sin(Math.PI * t / 3), 2); yl += .06 * ((R() * 2 - 1) - yl); yf += .4 * ((R() * 2 - 1) - yf); yh += .25 * (yf - yh); b[i] = yl * 2.2 * e + (yf - yh) * .35 * Math.pow(e, 3); }
    return loopable(b, N, X); } },
  'stk-amb-birds': { name: '🐦 Chim hót (môi trường)', dur: 6, loop: true, make(R) {
    const b = mkBuf(6);
    for (let k = 0; k < 10; k++) { let t = .3 + R() * 4.8; const syl = 1 + Math.floor(R() * 3), f0 = 2600 + R() * 1800, up = R() < .5 ? 1.35 : .7;
      for (let j = 0; j < syl; j++) { const d = .07 + R() * .07; tone(b, { f0: f0 * (1 + j * .08), f1: f0 * (1 + j * .08) * up, t0: t, d, g: .4, dec: 2.5, a: .01, vib: .01, vhz: 30 }); t += d + .04; } }
    return b; } },
  'stk-amb-night': { name: '🌙 Dế đêm (môi trường)', dur: 6, loop: true, make() {
    const b = mkBuf(6);
    for (let k = 0; k < 8; k++) for (let p = 0; p < 3; p++) tone(b, { f0: 4400, t0: k * .75 + .05 + p * .045, d: .03, g: .35, a: .004, dec: 1.2 });
    for (let k = 0; k < 10; k++) for (let p = 0; p < 4; p++) tone(b, { f0: 4900, t0: k * .6 + .2 + p * .04, d: .028, g: .22, a: .004, dec: 1.2 });
    return b; } },
};
export const SOUNDS = Object.entries(RECIPES).map(([id, r]) => ({ id, name: r.name, cat: 'sfx', dur: r.dur, loop: !!r.loop }));
const SND_DUR = Object.fromEntries(SOUNDS.map(s => [s.id, s.dur]));
const SND_NAME = Object.fromEntries(SOUNDS.map(s => [s.id, s.name.replace(/^\S+\s/, '')]));

/** Tổng hợp WAV 16-bit mono. Ném lỗi nếu id không phải âm thanh của bộ này. */
export function synthWav(id) {
  const r = RECIPES[id]; if (!r) throw new Error('Không có âm thanh tự tạo: ' + id);
  const b = r.make(mkRng(hash32(id))); let pk = 0;
  for (let i = 0; i < b.length; i++) pk = Math.max(pk, Math.abs(b[i]));
  const k = pk > 0 ? .9 / pk : 1, fi = Math.floor(.002 * SR), fo = Math.floor(.015 * SR), n = b.length, out = new Uint8Array(44 + n * 2), v = new DataView(out.buffer);
  const W = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  W(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); W(8, 'WAVE'); W(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); W(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { let x = b[i] * k; if (!r.loop) { if (i < fi) x *= i / fi; if (n - i < fo) x *= (n - i) / fo; } v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(x * 32767))), true); }
  return out;
}

/* ---- Cảm xúc → tiếng; tên bối cảnh → âm thanh môi trường ---- */
const SFX_EMO = [
  ['stk-ding', ['vui', 'vui ve', 'hanh phuc', 'happy', 'joy', 'mung', 'hao hung', 'phan khich', 'thich thu', 'cuoi', 'cuoi lon', 'haha', 'smile', 'to mo', 'hai huoc', 'buon cuoi']],
  ['stk-surprise', ['ngac nhien', 'bat ngo', 'soc', 'surprise', 'shock', 'wow', 'hoang hot', 'ngo ngang']],
  ['stk-anger', ['gian', 'tuc', 'buc', 'gian du', 'angry', 'ghen', 'no', 'cau']],
  ['stk-sad', ['buon', 'khoc', 'thuong tam', 'tui than', 'sad', 'cry', 'that vong', 'ton thuong']],
  ['stk-fear', ['so', 'so hai', 'hoang so', 'lo so', 'lo lang', 'scared', 'fear', 'run']],
  ['stk-doubt', ['nghi ngo', 'hoai nghi', 'kho chiu', 'chan', 'chan nan', 'khong tin', 'luom', 'bored', 'mat mo']],
  ['stk-smug', ['tu man', 'dac y', 'nham hiem', 'gian xao', 'khinh', 'smug', 'mia mai', 'kieu ngao', 'tu tin']],
  ['stk-shy', ['xau ho', 'ngai', 'e then', 'then', 'shy', 'dang yeu']],
  ['stk-touch', ['cam dong', 'yeu thuong', 'xuc dong', 'am ap', 'bieu lo']],
];
/** emo (chữ AI viết: "vui", "giận, ngạc nhiên"…) → id tiếng, hoặc null (bình thường / không nhận ra). */
export function sfxForEmo(emo) {
  const e = fold(emo); if (!e) return null;
  const toks = e.split(/\s*[,;\/+]\s*/).filter(Boolean);
  for (const [id, keys] of SFX_EMO) if (toks.some(t => keys.includes(t))) return id;                        // khớp nguyên cụm trước ("gian xao" = tự mãn, không phải giận)
  for (const [id, keys] of SFX_EMO) if (keys.some(k => (k.length > 3 ? e.includes(k) : wordRe(k).test(e)))) return id;
  return null;
}
const AMB_RAW = [['stk-amb-rain', /mưa|rain|storm|bão|giông/i], ['stk-amb-night', /đêm|night|khuya|trăng|moon|starry/i]];
const AMB_FOLD = [['stk-amb-waves', ['bien', 'song', 'suoi', 'thac', 'beach', 'ocean', 'sea', 'bai bien', 'waves']], ['stk-amb-birds', ['vuon', 'rung', 'cong vien', 'san', 'nui', 'dong co', 'forest', 'garden', 'park', 'ngoai troi', 'lang que', 'sang', 'morning', 'cay']], ['stk-amb-wind', ['gio', 'wind', 'tuyet', 'snow', 'sa mac', 'desert', 'doi', 'cao nguyen', 'vach da']]];
export function ambForBg(text) {
  const raw = String(text || ''); if (!raw.trim()) return null;
  for (const [id, re] of AMB_RAW) if (re.test(raw)) return id;
  const f = fold(raw); for (const [id, keys] of AMB_FOLD) if (keys.some(k => wordRe(k).test(f))) return id;
  return null;
}

/**
 * Lên kế hoạch tiếng cho MỘT cảnh (hàm thuần, test được bằng node).
 * evs: [{ start, text(có lời?), emo, peak, narr }] · gests: [thời điểm cử chỉ] · trả [{ snd, start, vol, loop?, dur? }]
 */
export function planSfx({ idx = 0, caption = false, evs = [], gests = [], dur = 10, bgText = '', amb = true, S = SFX } = {}) {
  const out = [];
  if (amb) { const a = ambForBg(bgText); if (a) out.push({ snd: a, start: 0, dur, loop: true, vol: a === 'stk-amb-rain' ? S.vol.rain : S.vol.amb, amb: true }); }
  if (idx > 0) out.push({ snd: 'stk-whoosh', start: 0, vol: S.vol.whoosh });
  if (caption) out.push({ snd: 'stk-caption', start: idx > 0 ? .25 : .1, vol: S.vol.caption });
  let last = '', lastT = -99, n = 0;
  for (const ev of evs) {
    if (ev.narr || !ev.emo) { if (ev.peak) { out.push({ snd: 'stk-impact', start: ev.start, vol: S.vol.impact }); lastT = ev.start; n++; } continue; }
    const snd = sfxForEmo(ev.emo);
    if (ev.peak) { out.push({ snd: snd || 'stk-impact', start: ev.start, vol: snd ? S.vol.sting + .08 : S.vol.impact }); last = snd || last; lastT = ev.start; n++; continue; }
    if (!snd) continue;
    const quiet = !ev.text;                                                                                    // lượt im lặng cuối cảnh = cú bắt phản ứng
    if (quiet ? ev.start - lastT >= 1 : (snd !== last && ev.start - lastT >= S.gapMin && n < S.maxStings)) { out.push({ snd, start: ev.start + .05, vol: S.vol.sting }); last = snd; lastT = ev.start; n++; }
  }
  for (const g of gests) out.push({ snd: 'stk-swish', start: g, vol: S.vol.swish });
  return out.filter(x => x.start < dur - .2).sort((p, q) => p.start - q.start);
}
/** Xếp tiếng lên các track không chồng nhau (mỗi track một dãy) → mảng track Studio. */
export function packSfx(items, uid, sceneDur) {
  const lanes = [], mk = x => { const d = x.dur ?? SND_DUR[x.snd] ?? 1, dd = Math.min(d, sceneDur - x.start); return dd >= .15 ? { id: uid(), type: 'aud', media: x.snd, name: SND_NAME[x.snd] || x.snd, vol: x.vol, start: r2(x.start), dur: r2(dd), off: 0, url: '', ...(x.loop ? { loop: true } : {}) } : null; };
  for (const x of items.filter(i => i.amb).concat(items.filter(i => !i.amb))) {
    const it = mk(x); if (!it) continue;
    let ln = x.amb ? null : lanes.find(l => !l.amb && l.end <= it.start + 1e-6);
    if (!ln) { ln = { id: uid(), items: [], end: 0, amb: !!x.amb }; lanes.push(ln); }
    ln.items.push(it); ln.end = it.start + it.dur;
  }
  return lanes.map(l => ({ id: l.id, items: l.items }));
}

/* ---------- PROMPT ---------- */
const RULES = (lang, creative) => `MỤC TIÊU DUY NHẤT: người xem CHƯA đọc truyện vẫn hiểu ngay — ai đang nói, họ ở đâu, muốn gì, vừa xảy ra chuyện gì, vì sao có cảnh tiếp theo.

QUY TẮC
1) DÀN Ý TRƯỚC. Điền "outline": mỗi nhịp truyện lớn MỘT dòng theo dạng "ai muốn gì → chuyện gì xảy ra → hệ quả". Liệt kê đủ MỌI nhịp của Ý TƯỞNG theo đúng thứ tự; không bỏ, không đảo, không thêm nhân vật / tình tiết làm đổi kết truyện. Phần truyện nói kết quả mà thiếu quá trình thì thêm quá trình bằng THOẠI (người ta bàn bạc, giải thích, cãi nhau), đừng bỏ qua.
2) MỖI CẢNH = MỘT NƠI + MỘT TÌNH HUỐNG NHỎ: 2–3 nhân vật, 4–8 lượt lời, khoảng 10–20 giây, ứng với đúng một nhịp trong outline ("beat" = số thứ tự nhịp).
   • Câu đầu tiên của cảnh nói rõ tình huống (ai gặp ai, vì chuyện gì).
   • Cảnh kết thúc bằng MỘT THAY ĐỔI (quyết định, tin mới, lời hứa, mất mát…) ghi vào "goal"; cảnh sau mở bằng chính hệ quả đó.
   • Đổi nơi / đổi thời gian / đổi dàn nhân vật phải có "caption" báo trước (≤ 40 ký tự, vd "Sáng hôm sau · sân nhà"). Cảnh đầu tiên cũng có caption.
3) LỜI THOẠI (${lang}): mỗi câu 6–18 từ, MỘT ý; nói thẳng ý định / cảm xúc; gọi tên nhau; KHÔNG dùng "nó / chuyện đó / cái đó" khi người xem chưa biết; câu sau đáp đúng câu trước (hỏi → đáp, ra lệnh → cãi hoặc vâng, khoe → ghen). Mỗi nhân vật một giọng riêng, nhất quán cả phim. Một người nói liền tối đa 2 lượt.
4) LỜI DẪN ("who":"narrator"): chỉ để nối thời gian hoặc tóm phần bị lược; tối đa 1 câu mỗi cảnh, không thay cho đoạn thoại.
5) CẢM XÚC: mỗi câu có "emo" (1–2 từ: vui, giận, buồn, ngạc nhiên, sợ, tự mãn, nghi ngờ, xấu hổ, ghen, bình thường…) và "expr" = đúng id / tên trong DANH SÁCH BIỂU CẢM của CHÍNH nhân vật đó (không có thì bỏ trống). Nét mặt phải đổi theo diễn biến. Mỗi cảnh đánh dấu "peak": true cho ĐÚNG MỘT câu cảm xúc mạnh nhất (sẽ quay siêu cận). Cuối cảnh nên có một lượt KHÔNG LỜI để bắt phản ứng, vd {"who":"B","emo":"giận","expr":"…","hold":2} (hold 0,8–1,8 giây, không có "text").
6) DÀN VAI ("cast") cho CẢ PHIM, khai một lần: mỗi vai một "ref" (A, B, C…), "name" = tên vai trong truyện, "character" = MỘT nhân vật thư viện, mỗi vai một nhân vật KHÁC nhau (ưu tiên nhân vật có trong DANH SÁCH BIỂU CẢM; hợp tính cách / giới tính / loài với vai). Ở mọi cảnh chỉ dùng lại đúng "ref". Tối đa 5 vai. KHÔNG cần dùng hết nhân vật được đưa; không tự thêm vai phụ để ai cũng có đất diễn. Thiếu nhân vật cho một vai nhỏ thì gộp vào lời dẫn (narrator), đừng để một nhân vật đóng hai vai.
7) NỀN ("bg"): id trong DANH SÁCH NỀN, ưu tiên loại pano; cùng địa điểm thì cùng id ở mọi cảnh; không có nền hợp thì bỏ trống.
8) CỬ CHỈ ("clip"): ${creative
   ? 'BẮT BUỘC khi chế độ sáng tạo đang bật. Mỗi cảnh phải có ít nhất 2–3 lượt ghi "clip" = id một hành động do BẠN TỰ SÁNG TẠO, khai trong mảng "customActions" ở cấp ngoài cùng của JSON. Câu nào có động từ / cảm xúc mạnh (chỉ tay, chạy, ngã, ôm, giậm chân, nhảy, run sợ, ăn mừng…) thì có hành động riêng, hợp đúng câu đó. ƯU TIÊN hành động tự sáng tạo, chỉ dùng clip thư viện khi có clip khớp hoàn toàn. Lượt không lời (hold) cũng nên có hành động phản ứng. Hành động mỗi lượt không dài hơn lượt đó.'
   : 'chỉ khi câu thoại cần động tác rõ nghĩa (vẫy tay, chỉ tay, gật / lắc đầu, cúi chào…) và có clip gần nghĩa trong DANH SÁCH CLIP; tối đa 1–2 lần mỗi cảnh. Không có thì bỏ.'}
8b) HÀNH ĐỘNG & ĐẠO CỤ — CHỈ KHI CẦN: mặc định nhân vật nói chuyện bằng nét mặt và cử chỉ nhẹ. Chỉ thêm \\"act\\" / \\"prop\\" khi thiếu nó người xem không hiểu chuyện gì xảy ra. Thêm ít mà rõ, tránh rối.
   • Vật chỉ được NHẮC TỚI trong lời nói thì KHÔNG cần đạo cụ. Chỉ ghi \\"prop\\" + \\"do\\" khi việc cầm / đưa / ném / khoe vật đó là tình tiết của truyện.
   • \"prop\" = một trong: ${Object.keys(PROPS).join(', ')}, hoặc TÊN MỚI khai ở \"customProps\". \"do\" = cầm | đưa | ném | đặt | giơ (giơ lên cho người khác / người xem thấy: khoe, chỉ vào bài, mở sổ) | uống (cốc / ly) | quạt (cái quạt). Có người nhận thì thêm \"to\" (ref).
   • Không bắt buộc cảnh nào cũng có hành động hay đạo cụ. \\"act\\" là một trong: ${ACTS.join(', ')}.
   • Các hành động ôm, hôn, đánh, nắm tay, ngủ cạnh cũng phải ghi \"to\"; \"hôn\" CHỈ giữa hai nhân vật người lớn, không bao giờ với trẻ em. Lời thoại phải khớp hành động.
   • ĐẠO CỤ MỚI: vật không có trong danh sách thì khai ở \"customProps\" (cấp ngoài cùng JSON): {name, shape: hộp|cầu|trụ|tấm|cốc|sách|hoa|ly trà sữa|cặp|quạt|giấy|nhật ký, size: mét (0.15–0.8), color: #rrggbb}; mỗi vật một tên riêng (hai quả bóng khác màu = hai tên). Tối đa 4 đạo cụ mỗi cảnh; mỗi lượt chỉ một đạo cụ chính. Vật còn liên quan ở cảnh sau thì khai lại ở cảnh đó.
9) DÀN CẢNH (BLOCKING). Trước khi viết thoại một cảnh, TỰ PHÂN TÍCH: ai là tâm điểm, ai đối đầu ai, ai phải thấy mặt ai, ai chỉ đứng nghe. Ghi 1–2 câu vào "blocking" (vd "A tâm điểm đứng giữa; B đối đầu bên phải, gần máy hơn; C chỉ nghe nên đứng xa bên trái"). Rồi mỗi người trong "stage" là MỘT đối tượng {"ref","slot","depth","face","clip"}:
   • slot (vị trí ngang): "trái xa" | "trái" | "giữa" | "phải" | "phải xa". Hai phe đối đầu đứng hai bên; người được nhắc tới / bị hỏi đứng giữa. Mỗi người một ô riêng.
   • depth (xa / gần máy): "xa" | "vừa" | "gần". Người đứng cạnh nhau theo chiều ngang thì cho khác depth; TUYỆT ĐỐI không để ai đứng ngay phía trước mặt người khác (che mặt khi quay cận). "gần" chỉ dành cho tâm điểm của cảnh; người phụ KHÔNG đứng gần máy hơn người chính (sẽ thành mảng lớn sát mép khung).
   • face (hướng nhìn): "máy" (mặc định) | ref của người họ đang nhìn (nghiêng tối đa ~45°, vẫn thấy mặt) | "vào trong" | "ra ngoài" (chỉ khi truyện có lý do). Không quay lưng.
   • clip (TÙY CHỌN): tư thế / việc họ làm suốt cảnh (khoanh tay, ngồi, nhìn xa, ôm gối…) — id trong DANH SÁCH CLIP${creative ? ' hoặc id trong "customActions"' : ''}; không có thì bỏ.
   Cả cảnh ghi "spacing": "vừa" (mặc định) | "xa" (xa cách, cãi nhau, đối đầu) | "sát" (CHỈ khi ôm, thì thầm, ghì nhau…). Mặc định đừng đứng sát nhau: tránh đè nhau và tránh lọt vào khung hình của người đang được quay cận. Người không dính đến cú quay cận thì đứng cách xa theo chiều ngang. Cùng địa điểm giữ nguyên chỗ đứng giữa các cảnh; chỉ đổi khi truyện có lý do (bước vào, bỏ đi, tiến lại gần).
10) GIỌNG: mỗi vai trong "cast" có "voice" = đúng một trong "nữ", "nam", "bé gái", "bé trai", "bà", "ông", theo tuổi và giới của VAI trong truyện.
11) ĐỪNG ghi camera, tọa độ, hiệu ứng, âm thanh, thời gian — Studio tự dựng.
12) CAO TRÀO & CÚ NGOẶT: người xem phải hiểu ngay điều gì vừa đổi. Dựng bằng lượt thoại: vài câu ngắn dần → một lượt KHÔNG LỜI ("hold": 1.5) của người sắp bị tác động → sự thật nói bằng MỘT câu ngắn, rõ, đánh "peak": true → lượt KHÔNG LỜI phản ứng ("hold": 2, nét mặt khác hẳn) → một câu nối lại chi tiết đã gài ở cảnh trước. Đoạn thoại dài thì xen lượt phản ứng không lời hoặc đổi nét mặt, đừng để một người nói liền quá 2 lượt.`;

const SCHEMA = (hasEx, creative) => ['{', '  "title": "tên phim",', '  "outline": ["1. ai muốn gì → chuyện gì → hệ quả", "2. …"],',
  '  "cast": [ { "ref": "A", "name": "tên vai trong truyện", "character": "<id trong DANH SÁCH NHÂN VẬT>", "voice": "nữ" } ],', '  "customProps": [ { "name": "chìa khóa", "shape": "tấm", "size": 0.2, "color": "#d4af37" } ],', '  "scenes": [', '    {',
  '      "name": "tên cảnh", "beat": 1, "bg": "<id nền>", "caption": "Sáng hôm sau · sân nhà", "focus": "A",', '      "blocking": "phân tích 1–2 câu: ai tâm điểm, ai đối đầu, ai đứng xa vì sao", "spacing": "vừa",',
  '      "stage": [ { "ref": "A", "slot": "trái", "depth": "vừa", "face": "B", "clip": "<id tư thế, tùy chọn>" }, { "ref": "B", "slot": "phải", "depth": "gần", "face": "máy" } ],', '      "goal": "điều thay đổi khi hết cảnh",', '      "lines": [',
  '        { "who": "narrator", "text": "lời dẫn ngắn (nếu cần)", "focus": "A" },',
  '        { "who": "A", "text": "lời thoại", "emo": "vui"' + (hasEx ? ', "expr": "<id biểu cảm của A>"' : '') + ', "clip": "' + (creative ? '<id trong customActions — BẮT BUỘC ở vài lượt mỗi cảnh>' : '<id clip, tùy chọn>') + '" },',
  '        { "who": "A", "text": "cho cậu này", "emo": "vui", "prop": "hộp quà", "do": "đưa", "to": "B", "act": "" },',
  '        { "who": "B", "text": "lời đáp", "act": "giật mình", "emo": "ngạc nhiên"' + (hasEx ? ', "expr": "<id biểu cảm của B>"' : '') + ', "peak": true },',
  '        { "who": "A", "emo": "giận"' + (hasEx ? ', "expr": "<id biểu cảm của A>"' : '') + ', "hold": 2 }', '      ]', '    }', '  ]', '}'].join('\n');

export function buildPrompt(brief, cat, { scenes = 0, total = 0, lang = 'vi', animFilter = '', maxAnims = 80, maxBgs = 80, creative = false } = {}) {
  const L = (arr, f) => arr.length ? arr.map(f).join('\n') : '(trống)';
  const tagged = findMentions(brief, cat), chars = tagged.length ? tagged : cat.chars;
  brief = tagged.length ? stripMentions(brief, cat) : brief;
  const withEx = chars.filter(c => c.exprs && c.exprs.length), hasEx = withEx.length > 0;
  const filtered = filterClips(cat.anims, animFilter), anims = filtered.slice(0, maxAnims);
  const bgs = [...(cat.bgs || [])].sort((p, q) => (q.kind === 'pano') - (p.kind === 'pano')).slice(0, maxBgs);
  const size = scenes > 0 ? `Viết khoảng ${scenes} cảnh${total ? `, tổng khoảng ${total} giây` : ''}; nếu Ý TƯỞNG dài hơn thì tăng số cảnh để không bỏ nhịp nào.`
    : `Số cảnh = số nhịp truyện (mỗi nhịp lớn một cảnh)${total ? `, tổng khoảng ${total} giây` : ''}; Ý TƯỞNG dài thì nhiều cảnh, đừng nén nhiều nhịp vào một cảnh.`;
  return `Bạn là biên kịch phim hoạt hình 3D ngắn theo phong cách TRUYỆN KỂ BẰNG HỘI THOẠI CẮT QUA LẠI: mỗi cảnh chỉ vài nhân vật nói chuyện, máy quay luôn ở NGƯỜI ĐANG NÓI (cận mặt, nét mặt rõ), nói xong thì cắt sang người đáp lại, cuối cảnh có một cú cắt phản ứng im lặng. Studio tự dựng camera, vị trí, giọng đọc, phụ đề — BẠN CHỈ VIẾT NỘI DUNG: dàn ý, vai diễn, lời thoại, cảm xúc, nền, chỗ đứng trái / phải. Trả về KỊCH BẢN JSON.

Ý TƯỞNG:
${String(brief).trim()}

${size}
${tagged.length ? 'Chỉ dùng các nhân vật được gắn thẻ @ trong ý tưởng, không thêm nhân vật khác.\n' : ''}CHỈ DÙNG id / tên có trong các DANH SÁCH ở cuối; không bịa. Tên là manh mối duy nhất (bạn không nhìn thấy nhân vật / nền): suy nội dung từ tên, tên có thể viết dính liền hoặc không dấu.

${RULES(lang, creative)}

TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: (1) outline đủ mọi nhịp của Ý TƯỞNG, đúng thứ tự? (2) mỗi cảnh một nơi, câu đầu nêu rõ tình huống, cuối cảnh có thay đổi? (3) người chưa biết truyện đọc từng câu có hiểu "nó / chuyện đó" là gì không? (4) mỗi vai luôn dùng đúng một ref và một nhân vật? (5) mỗi cảnh có đúng một "peak" và nét mặt đổi theo diễn biến? (6) mọi id lấy đúng từ DANH SÁCH? (7) mỗi cảnh có \"blocking\", mỗi người có slot / depth / face; không ai đứng ngay trước mặt người khác; không đứng sát nhau trừ khi truyện cần?
Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

MẪU JSON:
${SCHEMA(hasEx, creative)}

—— TÀI NGUYÊN THƯ VIỆN ——

DANH SÁCH NHÂN VẬT${tagged.length ? ' ĐƯỢC CHỈ ĐỊNH' : ''} (id | tên):
${L(chars, c => c.id + ' | ' + c.name)}

${hasEx ? `DANH SÁCH BIỂU CẢM — theo từng nhân vật (id | tên); chỉ dùng biểu cảm của ĐÚNG nhân vật đó:\n${withEx.map(c => '• ' + c.id + ' (' + c.name + '): ' + c.exprs.map(e => e.id + ' | ' + e.name).join(' ; ')).join('\n')}\n\n` : ''}DANH SÁCH NỀN (id | tên | loại):
${L(bgs, b => b.id + ' | ' + b.name + ' | ' + b.kind)}

DANH SÁCH CLIP CỬ CHỈ (id | tên | giây)${filtered.length > anims.length ? ` — còn ${filtered.length - anims.length} clip không liệt kê` : ''}:
${L(anims, a => a.id + ' | ' + a.name + ' | ' + a.dur)}`;
}

/* ---------- Kiểm tra mạch truyện (cảnh báo, không chặn) ---------- */
function checkStory(raw, scenesInfo, W) {
  if (!Array.isArray(raw.outline) || raw.outline.length < 2) W.push('Thiếu "outline" (dàn ý) — AI chưa lập dàn ý nên dễ rời rạc.');
  scenesInfo.forEach((si, i) => {
    const t = '“' + si.name + '”: ';
    if (si.speech < 3) W.push(t + 'chỉ có ' + si.speech + ' lượt lời — quá ít để hiểu tình huống.');
    if (si.speakers.size < 2 && si.speech >= 2) W.push(t + 'chỉ một nhân vật nói — thiếu cắt qua lại.');
    if (si.run > 2) W.push(t + 'một người nói liền ' + si.run + ' lượt — nên xen người đáp.');
    if (!si.bg) W.push(t + 'chưa có nền.');
    if (si.long) W.push(t + si.long + ' câu quá dài (>160 ký tự) — khó đọc phụ đề.');
    if (si.dur > 30) W.push(t + 'dài ' + si.dur + ' giây — nên tách cảnh.');
    if (si.n >= 2 && !si.blocked) W.push(t + 'AI chưa dàn vị trí (slot / depth / face) — dùng bố cục mặc định.');
    if (!si.goal) W.push(t + 'thiếu "goal" (điều thay đổi khi hết cảnh).');
    if (i === 0 && !si.caption && !si.narr) W.push(t + 'cảnh đầu chưa có caption / lời dẫn giới thiệu bối cảnh.');
    if (i > 0 && si.newPlace && !si.caption && !si.narr) W.push(t + 'đổi nơi nhưng không có caption / lời dẫn báo trước.');
  });
}

/* ---------- Hành động vật lí + đạo cụ ---------- */
export const ACTS = ['lại gần', 'lùi', 'nhảy', 'giật mình', 'giậm chân', 'lắc người', 'cúi', 'ngã', 'xoay vòng', 'bỏ đi', 'ôm', 'hôn', 'đánh', 'nắm tay', 'ngủ cạnh'];
/* đạo cụ dựng sẵn: [hình, kích thước, màu] */
export const PROPS = { 'hộp quà': ['box', .34, 0xd83a56], 'quả bóng': ['ball', .3, 0xff8c1a], 'quyển sách': ['book', .32, 0x2f6fdb], 'cái cốc': ['cup', .22, 0xf2f2f2], 'điện thoại': ['phone', .24, 0x222831], 'bức thư': ['letter', .28, 0xfff1c9], 'bông hoa': ['flower', .36, 0xff5fa2], 'quả táo': ['ball', .18, 0xc81e1e], 'ly trà sữa': ['tea', .26, 0xc8956d], 'cặp sách': ['bag', .5, 0x3a6ea5], 'cái quạt': ['fan', .42, 0xe85d75], 'bài tập toán': ['paper', .34, 0xffffff], 'cuốn nhật ký': ['diary', .3, 0xd45d8a] };
/** Hình mẫu cho đạo cụ AI tự khai (customProps): hộp | cầu | trụ | tấm | cốc | sách | hoa | điện thoại | thư | ly trà sữa | cặp | quạt | giấy | nhật ký. */
const SHAPE_ALIAS = { hop: 'box', khoi: 'box', box: 'box', cau: 'ball', bong: 'ball', ball: 'ball', tru: 'cyl', ong: 'cyl', cyl: 'cyl', tam: 'flat', phang: 'flat', flat: 'flat', coc: 'cup', cup: 'cup', sach: 'book', book: 'book', hoa: 'flower', flower: 'flower', dienthoai: 'phone', phone: 'phone', thu: 'letter', letter: 'letter', trasua: 'tea', tea: 'tea', tranchau: 'tea', ly: 'tea', cap: 'bag', bag: 'bag', balo: 'bag', tui: 'bag', quat: 'fan', fan: 'fan', giay: 'paper', paper: 'paper', baitap: 'paper', vo: 'paper', nhatky: 'diary', diary: 'diary', sotay: 'diary' };
const VERBS = [[/^(cam|nam|giu|mang|xach)/, 'cầm'], [/^(dua|trao|tang|chuyen|nhuong)/, 'đưa'], [/^(nem|quang|phi|liang)/, 'ném'], [/^(dat|de|cat|bo xuong|thao)/, 'đặt'], [/^(gio|khoe|cho xem|show)/, 'giơ'], [/^(uong|hut|nhap|sup)/, 'uống'], [/^(quat|phe phay|phay)/, 'quạt']];
const normVerb = v => { const f = fold(v).trim(); if (!f) return ''; const h = VERBS.find(([re]) => re.test(f)); return h ? h[1] : ''; };
/* từ khóa trong tên vật AI ghi → đạo cụ dựng sẵn (nhờ vậy "ly trà sữa size L", "cái cặp", "tập bài toán" vẫn ra đúng hình) */
const PROP_KW = [[/tra sua|tra dao|tran chau|ly nuoc|nuoc ngot/, 'ly trà sữa'], [/\bcap\b|balo|ba lo|cap sach|tui xach/, 'cặp sách'], [/quat/, 'cái quạt'], [/bai tap|bai toan|bai kiem tra|bai thi|phieu diem|giay kiem tra|vo bai|tap bai/, 'bài tập toán'], [/nhat ky|diary|so tay/, 'cuốn nhật ký']];
const shapeOf = v => SHAPE_ALIAS[fold(v).replace(/[^a-z]/g, '')] || 'box';
const colorOf = v => { const m = /^#?([0-9a-f]{6})$/i.exec(String(v ?? '').trim()); return m ? parseInt(m[1], 16) : 0x9aa3b2; };
/* Vật được NHẮC trong lời thoại / lời dẫn mà AI quên ghi "prop" → tự gắn đạo cụ + động tác (so chữ có dấu để khỏi nhầm "cấp", "quát"). */
const SAID_PROPS = [['ly trà sữa', /trà sữa|trân châu/, ''], ['cặp sách', /(cái|chiếc) cặp(?! đôi)|cặp sách|ba ?lô|túi xách/, ''], ['cái quạt', /(cái|chiếc|cây) quạt|quạt (giấy|mát|cho)|phe phẩy/, 'quạt'], ['bài tập toán', /bài tập|bài toán|đề toán|vở toán|(bài|giấy) kiểm tra/, 'giơ'], ['cuốn nhật ký', /nhật ký|sổ tay/, 'giơ']];
export function inferProp(text) {
  const t = String(text || '').normalize('NFC').toLowerCase(), hit = SAID_PROPS.find(([, re]) => re.test(t));
  if (!hit) return null;
  const verb = hit[0] === 'ly trà sữa' && /uống|hút|nhấp/.test(t) ? 'uống'
    : /(tặng|đưa|trả) (cho )?(cậu|bạn|em|anh|chị|mày)|của (cậu|bạn|em) (này|đây|nè)/.test(t) ? 'đưa'
    : /nhìn (này|nè|xem)|xem này/.test(t) ? 'giơ' : /(đặt|để) .*xuống/.test(t) ? 'đặt' : hit[2];
  return { prop: hit[0], verb };
}
export function genProp(T, kind, spec) {
  const [shape, , color] = spec ? [spec.shape, 0, spec.color] : (PROPS[kind] || PROPS['hộp quà']), g = new T.Group();
  const add = (geo, c, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: c, roughness: .6 })); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  const box = (w, h, d) => new T.BoxGeometry(w, h, d), ball = r => new T.SphereGeometry(r, 20, 14), cyl = (a, b, h) => new T.CylinderGeometry(a, b, h, 20);
  if (shape === 'box') { add(box(1, .8, 1), color); add(box(1.04, .82, .18), 0xffd84d); add(box(.18, .82, 1.04), 0xffd84d); }
  else if (shape === 'ball') add(ball(.5), color);
  else if (shape === 'cyl') add(cyl(.3, .3, 1), color);
  else if (shape === 'flat') add(box(1, .08, .7), color);
  else if (shape === 'cup') { add(cyl(.4, .32, .9), color); add(new T.TorusGeometry(.22, .06, 8, 20), color, .42); }
  else if (shape === 'flower') { add(cyl(.04, .04, 1), 0x3f8f3f); add(ball(.2), color, 0, .6); add(ball(.09), 0xffd84d, 0, .6, .18); }
  else if (shape === 'book') { add(box(.75, 1, .24), color); add(box(.7, .92, .18), 0xfff8e7, .05); }
  else if (shape === 'phone') { add(box(.5, 1, .1), color); add(box(.42, .86, .02), 0x6fd3ff, 0, 0, .06); }
  else if (shape === 'tea') { add(cyl(.4, .3, 1), color); add(cyl(.42, .42, .1), 0xffffff, 0, .55); add(cyl(.05, .05, .8), 0xff6fa5, .08, .95, 0, 0, -.12); for (let i = 0; i < 5; i++) add(ball(.07), 0x2b1d14, -.18 + (i % 3) * .18, -.42, (i < 3 ? -.06 : .1)); }
  else if (shape === 'bag') { add(box(1, .8, .4), color); add(box(.8, .4, .12), 0xf4c542, 0, -.15, .26); add(new T.TorusGeometry(.2, .04, 8, 20), 0x222222, 0, .48); add(box(.14, .2, .05), 0xffffff, 0, .12, .33); }
  else if (shape === 'fan') { add(cyl(.5, .5, .06), color, 0, .45, 0, Math.PI / 2); add(cyl(.5, .5, .07), 0xffffff, 0, .45, 0, Math.PI / 2).scale?.set?.(.6, 1, .6); add(cyl(.06, .06, .9), 0x8b5a2b, 0, -.2); }
  else if (shape === 'paper') { add(box(.8, 1, .02), color); for (let i = 0; i < 4; i++) add(box(.56, .03, .025), 0x3b6fd8, 0, .3 - i * .17, .015); add(ball(.1), 0xd8283a, .25, -.38, .02); }
  else if (shape === 'diary') { add(box(.75, 1, .26), color); add(box(.7, .92, .2), 0xfff8e7, .05); add(box(.08, .24, .29), 0xf4c542, .3, 0); add(box(.12, .5, .28), 0xffffff, -.3, .1); }
  else { add(box(1, .66, .05), color); add(ball(.09), 0xc0392b, 0, 0, .05); }
  return g;
}
/** Không có "act" thì suy từ cảm xúc, để kịch bản cũ cũng có chuyển động. */
function autoAct(emo, peak) {
  const e = fold(emo);
  if (/gian|tuc|buc/.test(e)) return peak ? 'giậm chân' : 'lại gần';
  if (/so|hoang|ngac nhien|bat ngo|soc/.test(e.split(' ')[0]) || /ngac nhien|bat ngo|hoang/.test(e)) return 'giật mình';
  if (/vui|mung|phan khich|hao huc/.test(e)) return '';   // vui: không tự nhảy, chỉ nhảy khi kịch bản ghi rõ act 'nhảy'
  if (/buon|xau ho|that vong|hoi han/.test(e)) return 'cúi';
  return '';
}
/** evs: [{ch, to, act, prop, verb, emo, peak, start, dur}] → ghi keyframe lên nhân vật / đạo cụ + khối gắn vật. */
export function stageActs(s, evs, uid, walk = null, kids = new Set(), still = new Set(), defs = {}, addProps = true) {
  const PD = k => defs[k] || PROPS[k];   // định nghĩa đạo cụ: AI tự khai (defs) hoặc mẫu có sẵn
  const key = (o, g, t, v, e = 'ease') => { o.kf = o.kf || {}; const a = o.kf[g] = o.kf[g] || []; t = r2(Math.max(t, a.length ? a[a.length - 1].t + .01 : 0)); a.push({ id: uid(), t, v: v.map(r2), e }); };
  const free = new Map(), gone = new Set(), items = new Map();   // free: thời điểm nhân vật rảnh
  const P = o => [o.x, o.y, o.z], R = o => [o.rx, o.rot, o.rz];
  const move = (c, t, d, to, hop = 0) => { const a = P(c); key(c, 'pos', t, a); const n = hop ? 3 : 1;
    for (let i = 1; i <= n; i++) { const u = i / n, p = a.map((v, j) => v + (to[j] - v) * u); if (hop) key(c, 'pos', t + d * (i - .5) / n, [(p[0] + c.x) / 2, hop, (p[2] + c.z) / 2]); key(c, 'pos', t + d * u, p); [c.x, c.y, c.z] = p; } };
  const turn = (c, frames) => { const base = R(c); for (const [t, rx, ry, rz] of frames) key(c, 'rot', t, [base[0] + rx, base[1] + ry, base[2] + rz]); };
  const face = (c, o, t) => { const want = Math.atan2(o.x - c.x, o.z - c.z) * 180 / Math.PI, to = c.rot + ((want - c.rot) % 360 + 540) % 360 - 180; key(c, 'rot', t, R(c)); c.rot = to; key(c, 'rot', t + .3, R(c)); };
  /* thay đoạn đứng yên trong [a, b] bằng clip đi bộ */
  const stride = (c, a, b) => { if (!walk || !c.clips) return; const out = [];
    for (const k of c.clips) { const e = k.start + k.dur; if (e <= a || k.start >= b) { out.push(k); continue; }
      if (a - k.start > .05) out.push({ ...k, id: uid(), dur: r2(a - k.start) }); if (e - b > .05) out.push({ ...k, id: uid(), start: r2(b), dur: r2(e - b) }); }
    out.push({ id: uid(), clip: walk.id, start: r2(a), dur: r2(b - a), loop: true }); c.clips = out.sort((p, q) => p.start - q.start); };
  const DO = {
    'lại gần'(c, t, o) { if (!o) return 0; face(c, o, t); const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz), go = Math.max(0, d - .9), k = go / (d || 1), sec = clampN(go / 1.1, .6, 2);
      move(c, t + .35, sec, [c.x + dx * k, c.y, c.z + dz * k], walk ? 0 : .07); stride(c, t + .35, t + .35 + sec); return .35 + sec; },
    'lùi'(c, t) { move(c, t, .7, [c.x + (c.x < 0 ? -.45 : .45), 0, c.z - .15], .06); },
    'nhảy'(c, t) { for (let i = 0; i < 2; i++) { key(c, 'pos', t + i * .5, P(c)); key(c, 'pos', t + i * .5 + .22, [c.x, .4, c.z]); key(c, 'pos', t + i * .5 + .45, P(c)); } },
    'giật mình'(c, t) { const x = c.x + (c.x < 0 ? -.3 : .3); key(c, 'pos', t, P(c)); key(c, 'pos', t + .14, [(c.x + x) / 2, .22, c.z]); c.x = x; key(c, 'pos', t + .3, P(c)); turn(c, [[t, 0, 0, 0], [t + .15, -12, 0, 0], [t + .8, 0, 0, 0]]); },
    'giậm chân'(c, t) { for (let i = 0; i < 3; i++) { key(c, 'pos', t + i * .3, P(c)); key(c, 'pos', t + i * .3 + .15, [c.x, .14, c.z]); key(c, 'pos', t + i * .3 + .25, P(c)); } },
    'lắc người'(c, t) { turn(c, [0, 8, -8, 8, -8, 0].map((z, i) => [t + i * .16, 0, 0, z])); },
    'cúi'(c, t) { turn(c, [[t, 0, 0, 0], [t + .4, 22, 0, 0], [t + 1.1, 22, 0, 0], [t + 1.5, 0, 0, 0]]); },
    'ngã'(c, t) { const z = c.x < 0 ? 78 : -78; turn(c, [[t, 0, 0, 0], [t + .35, 0, 0, z], [t + 1.3, 0, 0, z], [t + 1.8, 0, 0, 0]]); },
    'xoay vòng'(c, t) { turn(c, [[t, 0, 0, 0], [t + .8, 0, 360, 0]]); },
    'bỏ đi'(c, t) { const side = c.x < 0 ? -1 : 1; turn(c, [[t, 0, 0, 0], [t + .3, 0, side * 90 - c.rot, 0]]); c.rot = side * 90; move(c, t + .3, 1.5, [c.x + side * 3.5, 0, c.z], walk ? 0 : .07); stride(c, t + .3, t + 1.8); gone.add(c); }
  };
  /* hành động đôi: quay vào nhau, A tiến tới cách B một khoảng gap */
  const near = (c, o, t, gap) => { face(c, o, t); face(o, c, t); const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz) || 1, k = (d - gap) / d, sec = clampN(Math.abs(d - gap) / 1.1, .5, 2);
    move(c, t + .35, sec, [c.x + dx * k, c.y, c.z + dz * k], walk ? 0 : .06); stride(c, t + .35, t + .35 + sec); return .35 + sec; };
  const lean = (c, t, deg, hold) => turn(c, [[t, 0, 0, 0], [t + .35, deg, 0, 0], [t + .35 + hold, deg, 0, 0], [t + .7 + hold, 0, 0, 0]]);
  const busy = (o, t) => free.set(o, Math.max(free.get(o) || 0, t));
  Object.assign(DO, {
    'ôm'(c, t, o) { if (!o) return 0; const d = near(c, o, t, .35); lean(c, t + d, 10, 1.2); lean(o, t + d, 10, 1.2); busy(o, t + d + 2); return d + 2; },
    'hôn'(c, t, o) { if (!o) return 0; if (kids.has(c.id) || kids.has(o.id)) return DO['ôm'](c, t, o); const d = near(c, o, t, .42); lean(c, t + d, 13, .9); lean(o, t + d, 13, .9); busy(o, t + d + 1.7); return d + 1.7; },
    'đánh'(c, t, o) { if (!o) return 0; const d = near(c, o, t, .7), hit = t + d, a = P(c), dx = o.x - c.x, dz = o.z - c.z;
      lean(c, hit, 20, .1); key(c, 'pos', hit, a); key(c, 'pos', hit + .2, [c.x + dx * .4, c.y, c.z + dz * .4]); key(c, 'pos', hit + .55, a);
      key(o, 'pos', hit + .18, P(o)); o.x += dx * .7; o.z += dz * .7; key(o, 'pos', hit + .45, P(o)); lean(o, hit + .18, -25, .3); busy(o, hit + 1.3); return d + 1.3; },
    'nắm tay'(c, t, o) { if (!o) return 0; const side = c.x < o.x ? -1 : 1, spot = { x: o.x + side * .6, z: o.z }; face(c, spot, t); move(c, t + .35, 1, [spot.x, c.y, spot.z], walk ? 0 : .06); stride(c, t + .35, t + 1.35);
      for (const p of [c, o]) { key(p, 'rot', t + 1.4, R(p)); p.rot = 0; key(p, 'rot', t + 1.7, R(p)); } busy(o, t + 2.2); return 2.2; },
    'ngủ cạnh'(c, t, o) { if (!o) return 0; const side = c.x < o.x ? -1 : 1; move(c, t, 1, [o.x + side * .7, c.y, o.z], walk ? 0 : .06); stride(c, t, t + 1);
      for (const p of [c, o]) { key(p, 'rot', t + 1.1, R(p)); key(p, 'pos', t + 1.1, P(p)); p.rx = -90; p.rot = 0; p.y = .15; key(p, 'rot', t + 2, R(p)); key(p, 'pos', t + 2, P(p)); gone.add(p); } return 2.5; }
  });
  const item = kind => {
    let it = items.get(kind); if (it) return it;
    const d = PD(kind), size = d[1], k = r2(size / 1.5 * 1.3);
    const p = { id: uid(), name: kind, src: 'gen', ref: kind, ...(defs[kind] ? { gen: { shape: d[0], color: d[2] }, ph: true } : {}), cat: '', path: '', ext: '', x: 0, y: 0, z: 0, rx: 0, rot: 0, rz: 0, sx: k, sy: k, sz: k, lock: true, fixed: false, opacity: 1 };
    if (addProps) s.props.push(p);   // tắt 'tự thêm vật' → nhân vật vẫn cúi / cầm / giơ / uống… nhưng cảnh không có vật nào
    items.set(kind, it = { p, holder: null, since: 0, att: [], chain: [] }); return it;
  };
  const release = (it, t) => { if (addProps && it.holder && t - it.since > .05) it.att.push({ id: uid(), type: 'att', ch: it.holder.id, target: it.p.id, part: 'rhand', anchor: 'center', k: 1, ox: 0, oy: 0, oz: 0, arx: 0, ary: 0, arz: 0, ...(it.pose || { oy: .2, oz: .18 }), fx: 'none', fx2: 'none', fxa: 1, fxspd: 1, fxin: 0, fxout: 0, start: r2(it.since), dur: r2(t - it.since) }); it.holder = null; it.pose = null; };
  /* đổi tư thế vật đang cầm (giơ lên / đưa sát miệng / vẫy): cắt đoạn gắn cũ, mở đoạn mới với lệch (m) và xoay (độ) */
  const cut = (it, t, pose) => { const h = it.holder; if (!h) return; release(it, t); it.holder = h; it.since = t; it.pose = pose || null; };
  const POSE = { gio: { oy: .42, oz: .24, k: 1.25 }, uong: { oy: .5, oz: .1, ox: 0, k: 1 } };
  const showOff = (c, it, t, len, pose, tilt) => { if (it.holder !== c) return 0; cut(it, t + .25, pose); turn(c, [[t, 0, 0, 0], [t + .3, tilt, 0, 0], [t + len - .3, tilt, 0, 0], [t + len, 0, 0, 0]]); cut(it, t + len, null); return len; };
  const fanIt = (c, it, t, len) => { if (it.holder !== c) return 0; for (let i = 0; i * .22 < len - .3; i++) cut(it, t + .15 + i * .22, { oy: .3, oz: .26, arz: i % 2 ? 30 : -30 }); cut(it, t + len, null);
    turn(c, [[t, 0, 0, 0], [t + .4, -5, 6, 0], [t + len * .6, -5, -6, 0], [t + len, 0, 0, 0]]); return len; };
  const HANDY = new Set(['cup', 'tea', 'phone', 'letter', 'paper', 'diary', 'book', 'fan', 'flower', 'flat']);   // vật nhỏ: xuất hiện thẳng trong tay, không cúi nhặt dưới sàn
  const shown = new Set();
  const hold = (it, c, t) => { release(it, t); it.holder = c; it.since = t; it.chain.push(c.name || c.nm || '?'); };
  const rest = (it, t, pos) => { key(it.p, 'pos', t, pos, 'hold'); [it.p.x, it.p.y, it.p.z] = pos; };

  const said = new Map();
  /* dáng người khi nói: ngả / xoay / nghiêng / nhún theo cảm xúc, luân phiên, gọn trong lượt thoại */
  const body = (c, ev, t) => { const len = ev.start + ev.dur - t; if (len < 1 || still.has(c.id)) return;
    const set = poseOf(ev.emo).body, n = said.get(c) || 0, [rx, ry] = set[n % set.length]; said.set(c, n + 1);
    const k = .3, a = Math.min(.8, len * .4);   // biên độ nhỏ, vào/ra chậm; bỏ nghiêng bên (rz) và nhún (hop)
    turn(c, [[t, 0, 0, 0], [t + a, rx * k, ry * k, 0], [t + len - a, rx * k * .8, ry * k * .8, 0], [t + len, 0, 0, 0]]); };
  for (const ev of evs) {
    const c = ev.ch, o = ev.to && ev.to !== c ? ev.to : null; if (gone.has(c)) continue;
    let t = Math.max(ev.start + .1, free.get(c) || 0);
    if (PD(ev.prop)) {
      const it = item(ev.prop), front = [c.x + (c.x < 0 ? .35 : -.35), 0, c.z + .35], vb = ev.verb || (o ? 'đưa' : 'cầm');
      if (it.holder !== c && !(it.holder && vb === 'đưa')) {   // chưa cầm
        if (it.holder) { t += DO['lại gần'](c, t, it.holder); hold(it, c, t); t += .6; }   // giành / lấy từ tay người khác
        else if (!it.att.length && !it.born && HANDY.has(PD(ev.prop)[0])) { it.born = 1; rest(it, 0, [c.x, -50, c.z]); hold(it, c, t); t += .3; }   // vật nhỏ: có sẵn trong tay
        else { rest(it, it.att.length ? t : 0, front); DO['cúi'](c, t); hold(it, c, t + .45); t += 1.5; }
      }
      const from = it.holder;
      if (vb === 'đưa' && o) { if (from === c) { face(o, c, t + .25); t += DO['lại gần'](c, t, o) + .25; hold(it, o, t); t += .6; free.set(o, t + .3); } else hold(it, c, t); }
      else if (vb === 'ném') { t += .2; turn(c, [[t - .2, 0, 0, 0], [t, -18, 0, 0], [t + .2, 15, 0, 0], [t + .6, 0, 0, 0]]); release(it, t);
        const a = [c.x, 1.1, c.z + .2], b = o ? [o.x, 0, o.z + .45] : [c.x, 0, c.z + 1.2];
        rest(it, t - .01, a); key(it.p, 'pos', t, a); key(it.p, 'pos', t + .3, [(a[0] + b[0]) / 2, 1.8, (a[2] + b[2]) / 2], 'lin'); rest(it, t + .65, b); t += .65; }
      else if (vb === 'đặt') { DO['cúi'](c, t); release(it, t + .45); rest(it, t + .45, front); t += 1.5; }
      else if (vb === 'uống') t += showOff(c, it, t, 1.6, POSE.uong, -13);
      else if (vb === 'quạt') t += fanIt(c, it, t, 1.8);
      else if (vb === 'giơ') { t += showOff(c, it, t, 1.7, POSE.gio, -8); shown.add(it); }
      /* lần đầu vật xuất hiện trong cảnh mà AI chỉ ghi "cầm" → giơ lên cho người xem thấy rõ */
      if (!shown.has(it) && it.holder === c && (vb === 'cầm' || vb === 'đưa') && !o) { shown.add(it); t += showOff(c, it, t, 1.5, POSE.gio, -7); }
    }
    const act = ACTS.includes(ev.act) && !['nhảy', 'giật mình', 'giậm chân', 'lắc người', 'cúi'].includes(ev.act) ? ev.act : '';   // không nhún / nhảy / nghiêng, không tự thêm hành động
    if (act) t += Math.max(1.5, DO[act](c, t, o) || 0);
    
    free.set(c, t);
  }
  const end = Math.max(s.duration, ...[...free.values()]);
  s.duration = r2(end);
  for (const it of items.values()) { if (it.holder) release(it, s.duration); if (it.att.length) s.tracks.push({ id: uid(), items: it.att }); }
  return [...items].map(([name, it]) => ({ name, temp: !!defs[name], chain: it.chain }));   // bảng đạo cụ của cảnh
}

/**
 * Chuẩn hóa JSON AI → cảnh Studio.
 * ctx: { sfx (true = tự chèn tiếng hiệu ứng), amb (false = không chèn âm thanh môi trường), props (false = không tự thêm vật tương tác, nhân vật vẫn diễn động tác cầm / đưa / uống…), subStyle (một mục SUBSTY[...].f), pool (nhân vật được gắn @, bỏ trống = cả thư viện), uid, CAMD, estDur(text, rate), lang, subs, subOpts(), dlgDefaults() }
 * Trả { title, scenes, warnings, exprCount, subCount, cuts, outline }.
 */
export function normalize(raw, cat, ctx = {}) {
  const W = [], uid = ctx.uid || (() => Math.random().toString(36).slice(2, 10));
  const est = (t, rate = 1) => (ctx.estDur ? ctx.estDur(t, rate) : Math.max(1, r2(String(t).length * TIMING.perChar)));
  const list = Array.isArray(raw && raw.scenes) ? raw.scenes : Array.isArray(raw) ? raw : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  raw = Array.isArray(raw) ? { scenes: raw } : raw;
  if (raw._repaired) W.push('JSON của AI bị cắt giữa chừng (hết token) — đã cứu ' + list.length + ' cảnh; cảnh cuối có thể thiếu lời. Giảm số cảnh / chia truyện làm hai lần để đủ.');

  /* Dàn vai toàn phim: ref → { m (nhân vật thư viện), nm (tên vai) } */
  const only = Array.isArray(ctx.pool) && ctx.pool.length ? ctx.pool : null, src = only || cat.chars;   // có thẻ @ → chỉ lấy trong số đã gắn
  const cast = new Map(), kinds = new Map(), usedId = new Set(), pool = [...src].sort((a, b) => (b.exprs || []).length - (a.exprs || []).length);
  const take = () => pool.find(c => !usedId.has(c.id)) || null;
  const addCast = (ref, nm, q, vk) => {
    let m = q ? findBy(src, q) : null;
    if (!m) { m = take(); if (m) W.push('Vai “' + (nm || ref) + '”: không tìm thấy nhân vật' + (q ? ' “' + q + '”' : '') + ' — tạm dùng “' + m.name + '”.'); }
    if (!m) { W.push('Vai “' + (nm || ref) + '”: thư viện không có nhân vật nào để dùng.'); return null; }
    if (usedId.has(m.id)) W.push('“' + m.name + '” được dùng cho nhiều vai — người xem khó phân biệt.');
    usedId.add(m.id); const kind = String(vk || 'nữ').trim().toLowerCase(), nth = kinds.get(kind) || 0; kinds.set(kind, nth + 1);
    const c = { m, nm: String(nm || m.name), kid: /bé|trẻ/.test(kind), v: castVoice(kind, ctx.lang || 'vi', nth) }; cast.set(String(ref), c); return c;
  };
  for (const [k, rc] of (Array.isArray(raw.cast) ? raw.cast : []).entries()) if (rc) addCast(rc.ref ?? String.fromCharCode(65 + k), rc.name || rc.role, rc.character || rc.id, rc.voice);
  const castOf = ref => {
    const r = String(ref ?? '').trim(); if (cast.has(r)) return cast.get(r);
    const byName = [...cast.values()].find(c => fold(c.nm) === fold(r) || fold(c.m.name) === fold(r)); if (byName) return byName;
    return addCast(r, r, null);
  };

  /* Đạo cụ AI tự khai (customProps): { name, shape, size (m), color #rrggbb } → khối mẫu tạm, thay mô hình thật sau. Mỗi tên là một vật riêng. */
  const customProps = {};
  for (const cp of (Array.isArray(raw.customProps) ? raw.customProps : [])) {
    const nm = String(cp && (cp.name ?? cp.id) || '').trim().slice(0, 30); if (!nm || PROPS[nm]) continue;
    customProps[nm] = [shapeOf(cp.shape), clampN(num(cp.size, .3), .1, 1.2), colorOf(cp.color)];
  }
  const propName = v => {   // tên AI ghi → tên chuẩn (có sẵn / tự khai); lạ thì tạo khối hộp xám tạm
    const n = String(v ?? '').trim(); if (!n) return '';
    const all = [...Object.keys(PROPS), ...Object.keys(customProps)], hit = all.find(k => k === n) || all.find(k => fold(k) === fold(n));
    if (hit) return hit; const kw = PROP_KW.find(([re]) => re.test(fold(n))); if (kw && !customProps[n]) return kw[1]; if (customProps[n]) return n; customProps[n] = ['box', .3, 0x9aa3b2]; W.push('Đạo cụ “' + n + '” chưa được khai trong customProps — tạm dùng hộp xám.'); return n;
  };
  const idles = idleSet(cat.anims);
  if (!idles.length) W.push('Thư viện không có clip đứng yên / thở (idle) — nhân vật có thể bị T-pose.');
  const subsOn = ctx.subs !== false, SO = ctx.subOpts ? ctx.subOpts() : {}, SS = ctx.subStyle || {};
  const mkSub = (nm, text, st, dur, from, extra) => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_MIN), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true,
    who: nm || '', nm: SO.nm !== false, anim: SO.anim || 'none', animd: .35, text, lang: ctx.lang || 'vi', voice: '', start: st, dur, ...SS, ...(from ? { from } : {}), ...(extra || {}) });
  const bgCache = new Map(), noEx = new Set();
  let exprCount = 0, subCount = 0, cuts = 0, sfxCount = 0, prevPlace = '';
  const scenes = [], info = [];

  list.forEach((rs, i) => {
    rs = rs || {};
    const nm = String(rs.name || 'Cảnh ' + (i + 1)).slice(0, 60), tag = '“' + nm + '”: ';
    const s = { id: uid(), name: nm, duration: 8, bg: '#171923', cam: null, chars: [], props: [], lights: [], tracks: [] };

    /* Nền: cùng địa điểm → cùng nền */
    const bgq = rs.bg ?? rs.bgm ?? rs.background ?? rs.place, key = fold(bgq);
    let bm = null;
    if (key) { if (bgCache.has(key)) bm = bgCache.get(key); else { bm = pickBg(cat.bgs || [], bgq); bgCache.set(key, bm); if (!bm) W.push(tag + 'không tìm thấy nền “' + bgq + '” — dùng màu nền.'); } }
    if (bm) {
      s.bgt = bm.kind === 'video' ? 'vid' : bm.kind === 'pano' ? 'pano' : 'img'; s.bgm = bm.id; s.bgfit = 'cover';
      if (s.bgt === 'pano') { const pz = ctx.panoZoom || PANO_ZOOM; s.env = { preset: 'sky', plock: true, [pz.key]: r2(clampN(num(pz.value, PANO_ZOOM.value), pz.min ?? PANO_ZOOM.min, pz.max ?? PANO_ZOOM.max)) }; }
    }

    /* Chuẩn hóa từng lượt */
    const lines = [];
    for (const ln of (rs.lines || rs.dialogue || [])) {
      if (!ln) continue;
      const who = String(ln.who ?? '').trim(), text = String(ln.text ?? '').trim(), isNar = !who || NAR_RE.test(fold(who));
      const c = isNar ? null : castOf(who);
      if (!isNar && !c) continue;
      if (!text && (isNar || !(num(ln.hold, 0) > 0 || ln.emo || ln.expr))) continue;
      lines.push({ c, text, narr: isNar, emo: ln.emo, expr: ln.expr ?? ln.expression, clip: ln.clip, peak: !!ln.peak, hold: num(ln.hold, 1.2), focus: ln.focus, act: ln.act, prop: propName(ln.prop), verb: normVerb(ln.do), to: ln.to });
    }
    let lastSp = null;
    for (const l of lines) {
      const found = null;   // không tự gắn đạo cụ chỉ vì lời thoại nhắc tên vật
      if (found) { l.prop = found.prop; l.verb = l.verb || found.verb; }
      if (l.narr && l.prop) l.actor = (l.focus && castOf(l.focus)) || [...cast.values()].find(c => l.text.includes(c.nm)) || lastSp || (lines.find(x => x.c) || {}).c;   // lời dẫn: chọn người cầm vật
      if (l.c) { if (found && found.verb === 'đưa' && !l.to) { const other = lines.find(x => x.c && x.c !== l.c); if (other) l.to = other.c.nm; } lastSp = l.c; }
    }
    let pk = false; for (const l of lines) if (l.peak) { if (pk || !l.text) l.peak = false; pk = true; }

    /* Ai có mặt: hero đứng giữa */
    const order = [], add = c => { if (c && !order.includes(c)) order.push(c); };
    const focusC = rs.focus ? castOf(rs.focus) : null;
    const firstSp = (lines.find(l => l.c) || {}).c;
    add(focusC || firstSp);
    for (const l of lines) { add(l.c); if (l.narr && l.focus) add(castOf(l.focus)); }
    for (const p of (rs.present || [])) add(castOf(p));
    const stEnt = [], bySt = new Map(), refC = r => cast.get(String(r ?? '').trim()) || [...cast.values()].find(c => fold(c.nm) === fold(r) || fold(c.m.name) === fold(r)) || null;
    for (const e of (Array.isArray(rs.stage) ? rs.stage : [])) {   // chỉ nhận vai đã khai, không tự thêm người; nhận "A" hoặc {ref, slot, depth, face, clip}
      const o = e && typeof e === 'object' ? e : { ref: e }, c = refC(o.ref ?? o.who ?? o.name);
      if (c && !bySt.has(c)) { const en = { c, slot: o.slot ?? o.x, depth: o.depth ?? o.dist, face: o.face ?? o.facing, clip: o.clip ?? o.pose }; stEnt.push(en); bySt.set(c, en); }
    }
    const stage = stEnt.map(e => e.c);
    for (const c of stage) add(c);
    if (order.length > LAYOUT.max) { W.push(tag + 'quá ' + LAYOUT.max + ' nhân vật — chỉ giữ ' + LAYOUT.max + ' người đầu.'); order.length = LAYOUT.max; }
    const chOf = new Map();
    let pos = layout(order.length), blocked = false;
    const camReq = lines.filter(l => l.c && l.text).map(l => ({ c: l.c, shot: l.peak ? 'xclose' : 'close' }));
    const spKey = kf(rs.spacing ?? rs.gap ?? '');
    if (stEnt.some(e => e.slot !== undefined && String(e.slot).trim() !== '')) {   // AI dàn chỗ đứng theo ô trái/giữa/phải + xa/gần
      blocked = true;
      const items = blockPlan(order, bySt, spKey), bad = resolveBlocking(items, camReq, spKey === 'sat' ? { ...BLOCK, clear: {} } : BLOCK);
      faceAll(items, refC); pos = items; if (bad.length) W.push(tag + bad.join('; ') + '.');
    } else {
      if (stage.length || rs.layout) {   // kiểu cũ: AI chỉ nêu thứ tự trái → phải + layout
        const rank = c => { const i = stage.indexOf(c); return i < 0 ? stage.length + order.indexOf(c) : i; };
        const line = [...order].sort((a, b) => rank(a) - rank(b)), f = formation(rs.layout, line.length);
        pos = order.map(c => f[line.indexOf(c)]);
      }
      const items = order.map((c, k) => ({ c, ...pos[k] })), bad = resolveBlocking(items, camReq);
      pos = items; if (bad.length) W.push(tag + bad.join('; ') + '.');
    }
    order.forEach((c, k) => {
      const m = c.m, ch = { id: uid(), file: m.custom ? m.custom.base : m.file, name: m.name, ...(m.custom ? { custom: { id: m.custom.id, dataPath: m.custom.dataPath, name: m.custom.name } } : {}),
        x: pos[k].x, z: pos[k].z, y: 0, rot: pos[k].rot, scale: 1, opacity: 1, rx: 0, rz: 0, sx: 1, sy: 1, sz: 1, lock: true, fixed: true, clips: [] };
      s.chars.push(ch); chOf.set(c, ch);
    });
    const heroCh = chOf.get(order[0]) || null;
    const castList = [...cast.values()], idleOf = new Map(order.map(c => [chOf.get(c), idles[castList.indexOf(c) % idles.length]]));   // cùng vai → cùng kiểu thở ở mọi cảnh
    for (const e of stEnt) if (e.clip !== undefined && String(e.clip).trim() !== '') {   // "làm gì" suốt cảnh: tư thế thay cho clip đứng yên
      const ch = chOf.get(e.c), an = findBy(cat.anims, e.clip); if (!ch) continue;
      if (an) idleOf.set(ch, an); else W.push(tag + 'không tìm thấy tư thế “' + e.clip + '” cho ' + e.c.nm + ' — dùng đứng yên.');
    }

    /* Dựng thời gian */
    const caption = String(rs.caption || '').trim();
    let t = caption ? TIMING.capHold : TIMING.lead;
    const blocks = [];
    const angCnt = new Map(); let angPrev = null;   // xoay góc: tăng mỗi khi đổi người nói (hoặc câu cao trào)
    const angStep = (tg, pk) => { const k = tg ? tg.id : '-'; if (tg !== angPrev || pk) angCnt.set(k, (angCnt.get(k) || 0) + 1); angPrev = tg; return angCnt.get(k) + (tg ? Math.abs(String(tg.id).length) : 0); };
    const speech = [], exprEv = [], gest = new Map(), evs = [], acts = [], kids = new Set([...chOf].filter(([k]) => k.kid).map(([, v]) => v.id));
    let prev = heroCh, firstBlock = true;
    const used = new Map(), still = new Set(stEnt.filter(e => e.clip !== undefined && String(e.clip).trim() !== '').map(e => chOf.get(e.c)));   // đang ngồi / làm việc riêng thì giữ nguyên
    for (const l of lines) {
      const ch = l.c ? chOf.get(l.c) : null;
      if (l.c && !ch) continue;                                         // người bị cắt vì quá đông
      const dur = l.text ? est(l.text, l.c ? l.c.v.rate : 1) : clampN(l.hold, TIMING.reactMin, TIMING.reactMax);
      const fch = l.narr && l.actor ? chOf.get(l.actor) : l.narr && l.focus ? chOf.get(castOf(l.focus)) : null;
      const target = ch || fch || prev || heroCh;
      /* Chỉ giữ người đang nói + người tương tác trực tiếp; còn lại tạm ẩn. Lời dẫn: hiện đủ. */
      const toId = ch && l.to ? chOf.get(castOf(l.to))?.id : null;
      const duo = !!toId && (!!l.prop || ['ôm', 'hôn', 'đánh', 'nắm tay', 'ngủ cạnh'].includes(l.act));
      /* Chỉ giữ người đang được quay (+ người tương tác trực tiếp khi 'duo'). Lời dẫn / lượt im lặng cũng ẩn người thừa,
         trừ lời dẫn mở đầu không có focus (cảnh giới thiệu cho thấy đủ mọi người). Tránh người đứng nghe như tượng lọt khung. */
      const keepAll = false;   // kể cả câu mở đầu cũng chỉ giữ người đang được quay
      const keepIds = new Set([target && target.id, duo ? toId : null].filter(Boolean));
      const hide = keepAll ? [] : [...chOf.values()].filter(x => !keepIds.has(x.id)).map(x => x.id);
      const bigAct = ['nhảy', 'ngã', 'xoay vòng', 'bỏ đi', 'lại gần', 'lùi', 'giậm chân', 'cúi', 'ôm', 'hôn', 'đánh', 'nắm tay', 'ngủ cạnh'].includes(l.act);
      const shot = ['nhảy', 'ngã', 'xoay vòng', 'bỏ đi'].includes(l.act) ? 'wide' : l.narr || !ch ? 'medium' : (duo || l.prop || bigAct) ? 'medium' : l.peak ? 'xclose' : 'close';   // có đạo cụ / hành động toàn thân → lùi máy để thấy tay và dáng người
      blocks.push({ target, hide, shot, start: firstBlock ? 0 : t, end: t + dur + (l.text ? TIMING.gap : 0), peak: l.peak,
        angle: l.narr || !ch ? 'front' : storyAngle(l.emo, l.peak, target ? target.x : 0, angStep(target, l.peak)), ax: target ? target.x : 0 });
      if (l.narr && l.prop && fch) acts.push({ ch: fch, to: null, act: '', prop: l.prop, verb: l.verb, emo: l.emo, peak: false, start: t, dur });   // lời dẫn nhắc đồ vật → vẫn diễn
      evs.push({ start: r2(t), text: !!l.text, emo: l.emo, peak: l.peak, narr: l.narr });
      if (l.text) speech.push({ ch, v: l.c && l.c.v, text: l.text, nm: l.narr ? '' : l.c.nm, start: t, dur });
      if (ch) {
        const toC = l.to ? chOf.get(castOf(l.to)) : (prev !== ch ? prev : null) || [...chOf.values()].find(x => x !== ch);
        if (l.c.kid) kids.add(ch.id); if (l.to && castOf(l.to)?.kid && toC) kids.add(toC.id);
        acts.push({ ch, to: toC, act: l.act, prop: l.prop, verb: l.verb, clip: !!l.clip, emo: l.emo, peak: l.peak, start: t, dur });
        const ex = pickExpr(l.c.m.exprs, l.emo, l.expr);
        if (ex) exprEv.push({ ch, expr: ex.id, start: t, dur: dur + TIMING.gap * .6 });
        else if ((l.emo || l.expr) && !(l.c.m.exprs || []).length) noEx.add(l.c.m.name);
        if (ctx.autoGesture && !l.clip && !still.has(ch)) {   // tắt: không tự thêm clip cử chỉ khi nói   // AI không chọn → tự lấy tư thế theo cảm xúc, không lặp liền
          const opts = talkClips(cat.anims, l.emo), n = used.get(ch) || 0;
          if (opts.length) { const an = opts[n % opts.length]; used.set(ch, n + 1); (gest.get(ch.id) || gest.set(ch.id, []).get(ch.id)).push({ an, start: t, dur: Math.max(.5, Math.min(num(an.dur ?? an.duration, dur), dur)), auto: true }); }
        }
        if (l.clip) { const an = findBy(cat.anims, l.clip); if (an) { (gest.get(ch.id) || gest.set(ch.id, []).get(ch.id)).push({ an, start: t, dur: Math.max(.5, Math.min(num(an.dur, dur), dur + TIMING.gap)) }); } else W.push(tag + 'không tìm thấy clip “' + l.clip + '” — đã bỏ.'); }
      }
      prev = target; firstBlock = false; t += dur + (l.text ? TIMING.gap : 0);
    }
    const end = t + TIMING.tail;
    s.duration = Math.min(MAX_SCENE, Math.max(2, Math.ceil(end * 10) / 10));

    /* Camera: gộp các lượt liền nhau cùng người + cùng cỡ cảnh; các khối liền mạch, không chồng */
    const merged = [];
    for (const b of blocks) { const p = merged[merged.length - 1]; if (p && p.target === b.target && p.shot === b.shot && p.angle === b.angle && String(p.hide) === String(b.hide) && !b.peak) p.end = b.end; else merged.push({ ...b }); }
    merged.forEach((b, k) => { b.start = k ? merged[k - 1].end : 0; if (k === merged.length - 1) b.end = s.duration; });
    const camItems = merged.map(b => {
      const d = r2(b.end - b.start);
      return { id: uid(), type: 'cam', ...(ctx.CAMD || {}), target: b.target.id, shot: b.shot === 'wide' || SHOTS.includes(b.shot) ? b.shot : 'medium', mv: 'none', fxk: 'none', ...(b.peak ? { climax: 1 } : {}), start: r2(b.start), dur: Math.max(.5, d), ...storyAngleParams(b.angle, b.ax), fov: SHOT_FOV[b.shot] || 35, mva: b.shot === 'xclose' ? .8 : .45 };
    });
    const cams = swapXclose(camItems, ctx.xshot);
    const shots = ctx.autoCut === false ? cams : cams.flatMap(c => c.climax ? [c] : splitLongCams([c], speech.map(x => x.start), uid));   // cao trào giữ một khung, không chia khúc
    /* Chỉ góc 'front' mới ép yaw 0; gắn danh sách ẩn theo thời điểm, kể cả các khối đã bị chia nhỏ */
    for (const it of shots) { it.mv = 'none'; const b = merged.find(m => it.start + it.dur / 2 < m.end) || merged[merged.length - 1]; if (b) { it.hide = b.hide; if (b.angle === 'front') it.yaw = 0; if (!/^low/.test(b.angle)) { if (it.pit < 0) it.pit = 0; if (it.hgt < 0) it.hgt = 0; } } }
    if (shots.length) s.tracks.push({ id: uid(), items: shots }); cuts += Math.max(0, shots.length - 1);

    /* Clip: đứng yên suốt cảnh, nhường chỗ cho cử chỉ rồi nối lại */
    for (const ch of s.chars) {
      const idle = idleOf.get(ch);
      const g = (gest.get(ch.id) || []).sort((a, b) => a.start - b.start); let cur = 0; const dd = s.duration;
      const putIdle = (a, b) => { if (idle && b - a > .15) ch.clips.push({ id: uid(), clip: idle.id, start: r2(a), dur: r2(b - a), loop: true }); };
      for (const x of g) { if (x.start < cur) continue; putIdle(cur ? cur + .25 : 0, x.start - .25); ch.clips.push({ id: uid(), clip: x.an.id, start: r2(x.start), dur: r2(x.dur), loop: false }); cur = x.start + x.dur; }
      putIdle(cur ? cur + .25 : 0, dd);
    }

    /* Giọng đọc + phụ đề */
    const tts = [], subs = [];
    for (const sp of speech) {
      const v = { id: uid(), type: 'tts', text: sp.text, lang: ctx.lang || 'vi', ch: sp.ch ? sp.ch.id : '', ...(sp.v || { voice: '', rate: 1, pitch: 1 }), vol: 1, start: r2(sp.start), dur: sp.dur };
      tts.push(v); if (subsOn) subs.push(mkSub(sp.nm, sp.text, r2(sp.start), sp.dur, v.id));
    }
    if (tts.length) s.tracks.push({ id: uid(), items: tts });
    if (subsOn && (subs.length || caption)) {
      const items = [...(caption ? [mkSub('', caption, 0, r2(TIMING.capHold - .1), null, { y: 12, size: 30, hlm: 'none' })] : []), ...subs];
      s.tracks.push({ id: uid(), subs: true, items }); subCount += items.length;
    }

    /* Biểu cảm: mỗi nhân vật một track, nối tiếp không chồng */
    const byCh = new Map();
    for (const e of exprEv.sort((a, b) => a.start - b.start)) {
      const L = byCh.get(e.ch.id) || byCh.set(e.ch.id, { prev: 0, items: [] }).get(e.ch.id), st = Math.max(L.prev, r2(e.start)), dur = Math.max(.3, r2(e.dur));
      L.items.push({ id: uid(), type: 'expr', ch: e.ch.id, expr: e.expr, amt: 1, sync: true, rest: 0, mamp: .5, blink: true, start: st, dur }); L.prev = st + dur; exprCount++;
    }
    for (const L of byCh.values()) s.tracks.push({ id: uid(), items: L.items });

    /* Âm thanh hiệu ứng tự tạo (ctx.sfx) + âm thanh môi trường theo tên nền (ctx.amb) */
    if (ctx.sfx) {
      const gt = []; for (const arr of gest.values()) for (const x of arr) gt.push(r2(x.start));
      const plan = planSfx({ idx: i, caption: !!caption, evs, gests: gt, dur: s.duration, bgText: (bm ? bm.name + ' ' : '') + String(bgq ?? ''), amb: ctx.amb !== false });
      for (const tr of packSfx(plan, uid, s.duration)) { s.tracks.push(tr); sfxCount += tr.items.length; }
    }

    if (!s.chars.length) W.push(tag + 'cảnh không có nhân vật hợp lệ nào.');
    if (rs.goal || rs.blocking) s.note = [rs.goal && String(rs.goal), rs.blocking && 'Dàn cảnh: ' + rs.blocking].filter(Boolean).join(' | ').slice(0, 450);
    scenes.push(s);

    const propTable = stageActs(s, acts, uid, cat.anims.find(a => /(^|[^a-z])(walk|walking|di bo)([^a-z]|$)/.test(fold(a.name + ' ' + a.id))), kids, new Set([...still].map(c => c.id)), customProps, ctx.props !== false) || [];
    if (ctx.props !== false && propTable.length > 4) W.push(tag + 'có ' + propTable.length + ' đồ vật chuyền tay — nhiều quá, khó theo dõi (nên ≤ 4 / cảnh).');
    if (propTable.length) W.push(tag + (ctx.props === false ? 'Đạo cụ (chỉ diễn động tác, KHÔNG thêm vật vào cảnh): ' : 'Đạo cụ: ') + propTable.map(p => p.name + (p.temp ? ' (mẫu tạm — thay mô hình)' : '') + (p.chain.length ? ' [' + p.chain.join(' → ') + ']' : '')).join(' · '));

    /* thông tin kiểm tra */
    const sp = lines.filter(l => l.text), speakers = new Set(lines.filter(l => l.c).map(l => l.c)); let run = 0, mx = 0, lastC = null;
    for (const l of sp) { if (l.c && l.c === lastC) run++; else run = 1; lastC = l.c; mx = Math.max(mx, run); }
    const place = key || ''; 
    info.push({ name: nm, speech: sp.length, speakers, run: mx, bg: !!bm, long: sp.filter(l => l.text.length > 160).length, dur: s.duration, goal: !!String(rs.goal || '').trim(), caption: !!caption, narr: lines.some(l => l.narr), newPlace: place !== prevPlace, n: order.length, blocked });
    prevPlace = place;
  });

  if (noEx.size) W.push('Chưa có skin / biểu cảm: ' + [...noEx].join(', ') + ' — mặt sẽ đơ. Gắn skin ở trang Custom.');
  if (ctx.autoBg) fillBackgrounds(scenes, list.map(r => [r && r.name, r && r.caption, r && r.bg, raw.title].join(' ')), cat.bgs || [], ctx, W);
  checkStory(raw, info, W);
  return { title: String(raw.title || '').slice(0, 80), scenes, warnings: W, exprCount, subCount, cuts, sfxCount, outline: Array.isArray(raw.outline) ? raw.outline.map(String) : [] };
}
