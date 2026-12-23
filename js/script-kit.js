/* Kịch bản AI (thể loại KỊCH BẢN / PHIM) → cảnh Studio.
   Phần thuần (không đụng DOM / three) để kiểm thử bằng node.
   Luồng: buildPrompt() → AI trả JSON → extractJSON() → normalize() → mảng cảnh đúng định dạng Studio.
   Thể loại HỌC NGÔN NGỮ (theo mẫu video) nằm ở js/lang-kit.js. */

export const SHOTS = ['wide', 'medium', 'close', 'xclose'];   // wide dùng để giới thiệu địa điểm / chuyển cảnh (theo nhịp phim mẫu)
export const MOVES = ['none', 'push', 'pull', 'up', 'down', 'truckL', 'truckR', 'orbL', 'orbR', 'vertigo'];
/* Góc máy có tên → yaw (độ quanh nhân vật, − = máy lệch sang trái khung hình) · pit (độ, + = nhìn từ trên xuống) · hgt (nâng / hạ máy) · rol (nghiêng khung) */
export const ANGLES = {
  front: {}, frontL: { yaw: -35 }, frontR: { yaw: 35 }, sideL: { yaw: -65 }, sideR: { yaw: 65 }, profileL: { yaw: -90 }, profileR: { yaw: 90 },
  low: { hgt: -.6, pit: -14 }, verylow: { hgt: -.8, pit: -24 }, high: { hgt: .6, pit: 18 }, top: { hgt: .8, pit: 42 },
  dutchL: { yaw: -20, rol: -10 }, dutchR: { yaw: 20, rol: 10 }, back: { yaw: 155 },
};
/** ctx.xshot = 'close' | 'medium': đổi mọi khối Đặc tả sang cỡ này (đặc tả dễ bị che mặt) và không cho ống kính quá tele. */
export function swapXclose(items, xshot) {
  if (xshot !== 'close' && xshot !== 'medium') return items;
  return items.map(c => c.shot === 'xclose' ? { ...c, shot: xshot, fov: Math.max(c.fov || 35, xshot === 'medium' ? 35 : 30) } : c);
}
export const LONG_CAM = 7;   // khối camera dài hơn số giây này sẽ được tự chia và đổi góc nhẹ (ctx.autoCut = false để tắt)

/** Đọc góc máy AI ghi: "angle" là tên trong ANGLES; yaw / pitch / height / tilt (số) ghi đè. */
export function camAngle(cm) {
  const key = Object.keys(ANGLES).find(k => k.toLowerCase() === String(cm.angle || '').toLowerCase().trim());
  const a = ANGLES[key] || {};
  return {
    yaw: clampN(num(cm.yaw, a.yaw || 0), -180, 180), hgt: clampN(num(cm.height, a.hgt || 0), -1, 1),
    pit: clampN(num(cm.pitch, a.pit || 0), -35, 60), rol: clampN(num(cm.tilt, a.rol || 0), -20, 20),
  };
}

/** Chia khối camera quá dài thành các đoạn ~4–5 giây, đổi góc / cỡ cảnh xen kẽ; ưu tiên cắt đúng lúc bắt đầu câu thoại. */
export function splitLongCams(items, starts, uid) {
  const out = [];
  for (const it of items) {
    if (it.dur <= LONG_CAM) { out.push(it); continue; }
    const end = it.start + it.dur, n = Math.ceil(it.dur / 5), step = it.dur / n, cuts = [it.start];
    for (let i = 1; i < n; i++) {
      const want = it.start + step * i;
      const near = starts.filter(t => Math.abs(t - want) <= 1.5 && t - cuts[i - 1] >= 2 && end - t >= 2).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      cuts.push(r2(near ?? want));
    }
    cuts.push(end);
    const side = it.yaw > 0 ? 1 : -1;   // giữ nguyên một phía để không "nhảy trục"
    for (let i = 0; i < n; i++) {
      const part = { ...it, id: i ? uid() : it.id, start: cuts[i], dur: r2(cuts[i + 1] - cuts[i]) };
      if (i % 2) { part.yaw = Math.abs(it.yaw) >= 20 ? 0 : side * 30; part.shot = it.shot === 'medium' ? 'close' : 'medium'; }
      if (i && part.mv === 'none') { part.mv = 'push'; part.mva = .35; }
      out.push(part);
    }
  }
  return out;
}
export const CAMSHAKE = ['none', 'handheld', 'shake', 'sway', 'pulse', 'drift'];
export const MAX_SCENE = 120;
/* Nền ảnh 360°: độ thu phóng cố định cho mọi cảnh (khoảng 0.5–1). key = tên tham số trong s.env của env-kit.js — studio có thể truyền ctx.panoZoom = {key, value} để đúng với dự án. */
export const PANO_ZOOM = { key: 'pzoom', value: .75, min: .5, max: 1 };

/* ---------- Chế độ PHIM HOÀN CHỈNH ---------- */
export const ACTS = { open: 'Mở đầu', develop: 'Diễn biến', end: 'Kết thúc' };
/* beat = vai trò của cảnh trong mạch phim; emoji hiện trước tên cảnh để nhìn thanh cảnh là thấy cấu trúc */
export const BEATS = { hook: '🎣', setup: '🎬', incite: '⚡', conflict: '⚔️', comedy: '😂', escalate: '🔥', crisis: '💥', climax: '🏔️', twist: '🌀', resolve: '🌅' };
export const FILM_GENRES = [['', 'AI tự chọn (hài + cảm động)'], ['hài hước', 'Hài hước'], ['chính kịch cảm động', 'Chính kịch / cảm động'], ['phiêu lưu', 'Phiêu lưu'], ['trinh thám bí ẩn', 'Trinh thám / bí ẩn'], ['kỳ ảo', 'Kỳ ảo'], ['khoa học viễn tưởng', 'Khoa học viễn tưởng'], ['kinh dị pha hài', 'Kinh dị pha hài'], ['gia đình học đường', 'Gia đình / học đường']];
export const FILM_MIN = 5, FILM_MAX = 30;
/* Chế độ TỰ ĐỘNG (ô số cảnh / giây / tình huống để 0 hoặc trống): trần cao hơn vì số cảnh do độ dài kịch bản quyết định. */
export const AUTO_MAX_SCENES = 200, AUTO_MAX_HUMOR = 40;

/** Chia số cảnh theo 3 hồi: mở đầu ~17%, kết thúc ~25% (cao trào + cú ngoặt + dư âm), còn lại là diễn biến. */
export function filmPlan(n, max = FILM_MAX) {
  n = Math.min(max, Math.max(FILM_MIN, Math.round(+n) || FILM_MIN));
  const open = Math.max(1, Math.round(n * .17)), end = Math.max(2, Math.round(n * .25));
  return { n, open, end, dev: Math.max(1, n - open - end) };
}

/** Tự tính cỡ phim theo độ dài kịch bản (thuần). Chỉ điền những giá trị người dùng để 0 / trống (giá trị > 0 thì giữ nguyên).
 *  Công thức: giây ≈ số từ × 0,5 (≈ 2,5 từ/giây đọc thoại + ~25% giây hành động không thoại); cảnh ≈ giây ÷ 9; hài ≈ cảnh ÷ 4.
 *  Trả { words, scenes, total, humor, auto: { scenes, total, humor } } — auto.x = true nếu giá trị đó do hàm tự tính. */
export function autoPlan(brief, { mode = 'scenes', scenes = 0, total = 0, humor = 0 } = {}) {
  const words = (String(brief ?? '').match(/\S+/g) || []).length, film = mode === 'film', per = 9;
  const pos = v => (Math.round(+v) > 0 ? Math.round(+v) : 0);
  const aS = !pos(scenes), aT = !pos(total), aH = !pos(humor);
  const minTotal = film ? 60 : 10, minScenes = film ? FILM_MIN : 1;
  let T = pos(total), S = pos(scenes);
  if (aT) T = S && !aS ? Math.round(S * per) : Math.max(minTotal, Math.round(words * 0.5));   // đã nhập số cảnh mà để giây = tự động → suy giây từ số cảnh
  if (aS) S = Math.max(minScenes, Math.round(T / per));
  S = Math.min(AUTO_MAX_SCENES, Math.max(minScenes, S));
  const H = aH ? Math.min(AUTO_MAX_HUMOR, Math.max(1, Math.round(S / 4))) : Math.min(AUTO_MAX_HUMOR, pos(humor));
  return { words, scenes: S, total: T, humor: H, auto: { scenes: aS, total: aT, humor: aH } };
}

/* Mặc định khối phụ đề (type 'dlg') — khớp DEFS.dlg của studio.html; studio có thể truyền ctx.dlgDefaults() để dùng đúng kiểu của dự án. */
const DLG_DEF = { nm: true, anim: 'none', animd: .35, lang: 'vi', voice: '', rate: 1, pitch: 1, vol: 1, who: '', font: 'Be Vietnam Pro', text: '', size: 34, color: '#ffffff', x: 50, y: 88, rot: 0, opacity: 1, dur: 3, rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true };

const r2 = v => Math.round(v * 100) / 100;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));
export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();

/** Tìm mục theo id → tên đúng → tên chứa (không dấu). list: [{id,name}] */
export function findBy(list, q) {
  if (q === undefined || q === null || q === '') return null;
  const s = String(q), f = fold(s);
  return list.find(x => x.id === s) || list.find(x => fold(x.name) === f) || list.find(x => fold(x.name).includes(f) || (f.length > 3 && f.includes(fold(x.name)))) || null;
}

/** Gom danh mục từ dữ liệu Studio. */
/** exprs: { '<id nhân vật trong danh mục>': [{ id, name }] } — biểu cảm (ảnh mặt của skin) mà từng nhân vật có; nhân vật không có skin thì không có mục. */
export function buildCatalog({ characters = {}, custom = [], animations = [], fx = {}, audio = [], backgrounds = [], exprs = {} }) {
  const ex = id => (Array.isArray(exprs[id]) ? exprs[id].filter(e => e && e.id).map(e => ({ id: String(e.id), name: String(e.name || e.id) })) : []);
  const chars = [
    ...custom.map(c => ({ id: 'custom:' + c.id, name: c.name, custom: c, exprs: ex('custom:' + c.id) })),
    ...Object.keys(characters).map(f => ({ id: 'base:' + f, name: f.replace(/\.[^.]+$/, ''), file: f, exprs: ex('base:' + f) })),
  ];
  return {
    chars,
    anims: animations.map(a => ({ id: a.id, name: a.name, dur: r2(a.duration || 2), loop: a.loop !== false })),
    fx: Object.keys(fx).filter(k => !fx[k].hidden).map(k => ({ id: k, name: fx[k].name, kind: fx[k].cam ? 'camera' : fx[k].screen ? 'screen' : 'scene' })),
    audio: audio.map(a => ({ id: a.id, name: a.name, dur: r2(a.dur || 0), cat: a.cat || '' })),
    bgs: backgrounds.filter(b => b && b.id && (b.type === 'img' || b.type === 'vid')).map(bgEntry),
  };
}

/** Một mục nền thư viện → { id, name, kind: 'image' | 'video' | 'pano' }.
 *  Ảnh có chữ “360” / “pano” trong tên được coi là ảnh 360° (equirectangular) và đặt thành nền 360° thay vì ảnh phẳng. */
export const PANO_RE = /360|pano|equirect/i;
/* Thư viện nền của dự án toàn ảnh 360° (equirectangular) nhưng tên không có chữ “360”: true = mọi ảnh nền đều được coi là 360°. Đặt false để chỉ nhận ảnh có “360” / “pano” trong tên. */
export const IMAGE_BG_IS_PANO = true;
function bgEntry(b) {
  const name = String(b.name || b.id);
  return { id: b.id, name, kind: b.type === 'vid' ? 'video' : (IMAGE_BG_IS_PANO || PANO_RE.test(name)) ? 'pano' : 'image', dur: r2(b.dur || 0) };
}

/** Thẻ @nhân vật trong ý tưởng: "@Cô Mai đi dưới mưa, gặp @Hero". Tên có thể chứa dấu cách / dấu tiếng Việt;
 *  so khớp không phân biệt hoa-thường và dấu, ưu tiên tên dài nhất. Trả về các nhân vật (theo thứ tự xuất hiện, không trùng). */
export function findMentions(brief, cat) {
  const text = String(brief ?? ''), out = [], seen = new Set();
  const byLen = [...cat.chars].sort((a, b) => fold(b.name).length - fold(a.name).length);
  for (let i = text.indexOf('@'); i >= 0; i = text.indexOf('@', i + 1)) {
    if (i > 0 && /[\p{L}\p{N}]/u.test(text[i - 1])) continue;                 // email, a@b — không phải thẻ
    const rest = fold(text.slice(i + 1));
    const m = byLen.find(c => {
      const n = fold(c.name);
      return n && rest.startsWith(n) && !/[a-z0-9]/.test(rest[n.length] || ' ');
    });
    if (m && !seen.has(m.id)) { seen.add(m.id); out.push({ ...m, at: i }); }
  }
  return out.sort((a, b) => a.at - b.at).map(({ at, ...c }) => c);
}

/** Bỏ dấu @ trước tên nhân vật đã gắn thẻ để câu văn tự nhiên: "@Cô Mai" → "Cô Mai".
 *  only: chỉ gỡ thẻ của nhân vật có id này (dùng cho nút ✕ trên chip); bỏ trống = gỡ hết. */
export function stripMentions(brief, cat, only) {
  let t = String(brief ?? '');
  for (const c of findMentions(t, cat).filter(c => !only || c.id === only).sort((a, b) => b.name.length - a.name.length)) {
    const re = new RegExp('(^|[^\\p{L}\\p{N}])@' + c.name.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'giu');
    t = t.replace(re, (_, pre) => pre + c.name);
  }
  return t;
}

/* Mẫu JSON gửi cho AI. Phim hoàn chỉnh thêm các trường cấu trúc ở cấp phim và cấp cảnh; khối "expressions" chỉ có khi có nhân vật có biểu cảm. */
function schemaOf(film, hasEx) {
  const top = film
    ? ['  "title": "tên phim",', '  "logline": "1 câu tóm tắt phim: ai muốn gì, bị cản bởi cái gì",', '  "genre": "thể loại",',
      '  "hook": "mô tả hook mở đầu (điều gì khiến người xem không thể rời mắt trong 5 giây đầu)",',
      '  "conflict": "mâu thuẫn chính: nhân vật muốn gì ↔ điều gì cản (bên trong + bên ngoài)",', '  "twist": "cú ngoặt kết bất ngờ, 1–2 câu",', '  "theme": "thông điệp / giá trị của phim, 1 câu",']
    : ['  "title": "tên phim",'];
  const head = film
    ? ['      "name": "tên cảnh",', '      "act": "open|develop|end",', '      "beat": "hook|setup|incite|conflict|comedy|escalate|crisis|climax|twist|resolve",',
      '      "note": "mục đích của cảnh trong mạch truyện (1 câu)",', '      "gags": ["mô tả ngắn từng tình huống gây cười trong cảnh, nếu có"],',
      '      "foreshadow": "chi tiết được gài ở cảnh này để dùng cho cú ngoặt (nếu có)",', '      "payoff": "chi tiết gài từ trước được bật lên ở cảnh này (nếu có)",']
    : ['      "name": "tên cảnh",'];
  const body = [
    '      "duration": 8,', '      "bg": "#171923",', '      "bgm": "<id trong DANH SÁCH NỀN, hoặc bỏ trống>",',
    '      "chars": [ { "ref": "A", "character": "<id hoặc tên trong DANH SÁCH NHÂN VẬT>", "x": -1, "z": 0, "rot": 0, "scale": 1 } ],',
    '      "actions": [ { "who": "A", "clip": "<id hoặc tên trong DANH SÁCH CLIP>", "start": 0, "dur": 3, "loop": true } ],',
    '      "camera": [ { "target": "A", "shot": "medium|close|xclose", "angle": "front|frontL|frontR|sideL|sideR|profileL|profileR|low|verylow|high|top|dutchL|dutchR", "fov": 35, "move": "none|push|pull|up|down|truckL|truckR|vertigo", "shake": "none|handheld|shake|sway|pulse|drift", "start": 0, "dur": 4 } ],',
    '      "fx": [ { "fx": "<id trong DANH SÁCH HIỆU ỨNG>", "start": 0, "dur": 8, "intensity": 1 } ],',
    '      "speech": [ { "who": "A", "text": "lời thoại", "start": 1 } ],',
    '      "subtitles": [ { "who": "A", "text": "chú thích / lời dẫn không có giọng đọc (tùy chọn)", "start": 0, "dur": 3 } ],',
    ...(hasEx ? ['      "expressions": [ { "who": "A", "expr": "<id hoặc tên trong DANH SÁCH BIỂU CẢM của nhân vật đó>", "start": 0, "dur": 3 } ],'] : []),
    '      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]'];
  return ['{', ...top, '  "scenes": [', '    {', ...head, ...body, '    }', '  ]', '}'].join('\n');
}

/** Lọc clip theo từ khóa (không phân biệt hoa-thường / dấu; khớp tên hoặc id).
 *  Dấu phẩy / chấm phẩy / xuống dòng = HOẶC; trong một cụm, các từ cách nhau bằng dấu cách = VÀ.
 *  VD: "đi, chạy" → clip có “đi” hoặc “chạy”; "vẫy tay" → clip có cả “vẫy” và “tay”. Rỗng → giữ nguyên tất cả. */
export function parseClipFilter(q) {
  return String(q ?? '').split(/[,;\n]+/).map(g => fold(g).split(/\s+/).filter(Boolean)).filter(g => g.length);
}
export function filterClips(anims, q) {
  const groups = parseClipFilter(q);
  if (!groups.length) return anims;
  return anims.filter(a => { const h = fold(a.name) + ' ' + fold(a.id); return groups.some(g => g.every(w => h.includes(w))); });
}

/* ---------- PROMPT ----------
   Bố cục: VAI TRÒ → Ý TƯỞNG → LUẬT CHUNG → 1 Chuyển thể (+1b nhịp thoại · 1c logic dựng truyện) · 2 Phân vai · 3 Dàn cảnh & clip · 4 Camera · 5 Biểu cảm · 6 Nền / hiệu ứng / âm thanh
           → (chế độ phim) cấu trúc phim → MẪU JSON → DANH SÁCH tài nguyên thư viện.
   AI chỉ CHỌN tài nguyên có sẵn trong thư viện; KHÔNG tự tạo hành động / clip / biểu cảm mới. */

/** Phần yêu cầu riêng của chế độ PHIM HOÀN CHỈNH (hook · mâu thuẫn · xung đột · hài · kết bất ngờ · ý nghĩa). */
function filmRules({ plan, humor, genre, theme, total }) {
  const g = String(genre || '').trim(), th = String(theme || '').trim();
  return `- Đây là MỘT BỘ PHIM HOÀN CHỈNH, không phải các cảnh rời rạc: khoảng ${plan.n} cảnh (${plan.open} MỞ ĐẦU · ${plan.dev} DIỄN BIẾN · ${plan.end} KẾT THÚC)${total ? `, tổng khoảng ${total} giây` : ''}, mỗi cảnh 6–25 giây. Số cảnh chỉ là gợi ý — nếu ý tưởng dài hơn thì TĂNG số cảnh; độ phủ cốt truyện mới là bắt buộc.
- Thể loại: ${g || 'AI tự chọn, ưu tiên hài hước pha cảm động'}.${th ? `\n- Thông điệp người dùng muốn gửi gắm: ${th}.` : ''}
- Mọi cảnh có "act" (open | develop | end) và "beat" (hook | setup | incite | conflict | comedy | escalate | crisis | climax | twist | resolve); mục đích của cảnh ghi vào "note".

CẤU TRÚC PHIM — thiếu một mục là kịch bản bị loại:
a) HOOK (act "open", beat "hook"): cảnh đầu giữ chân người xem trong 5 giây đầu bằng một hình ảnh, sự cố hoặc câu thoại gây tò mò / sốc / buồn cười, đặt ra một câu hỏi lớn. Không mở bằng chào hỏi hay đi bộ vô nghĩa. Thoại / hành động đầu tiên bắt đầu ở giây 0–2; camera mở bằng "close" hoặc move "push". Ghi vào "hook" của phim.
b) MỞ ĐẦU: nhân vật chính là ai, MUỐN gì, vì sao điều đó quan trọng. Gài 1–2 chi tiết nhỏ vô hại (một vật, một câu nói, một thói quen) làm nền cho cú ngoặt kết — ghi vào "foreshadow". Kết phần mở đầu bằng sự kiện khởi động (beat "incite") ép nhân vật hành động.
c) MÂU THUẪN & XUNG ĐỘT (act "develop"): nhân vật muốn X nhưng bị cản bởi nỗi sợ / niềm tin / điểm yếu của chính mình VÀ bởi một người hoặc hoàn cảnh đối lập; tóm tắt vào "conflict". Mỗi cảnh sau khó hơn, rủi ro cao hơn cảnh trước; giữa phim có một cú đảo chiều; ngay trước cao trào là khoảnh khắc tồi tệ nhất (beat "crisis"). Các nhân vật đối đầu phải có mong muốn trái nhau và thoại có sức nặng.
d) HÀI HƯỚC: ít nhất ${humor} tình huống gây cười rõ rệt, rải đều suốt phim, bắt nguồn từ tính cách nhân vật và không làm mất căng thẳng của xung đột (hài hình thể tận dụng clip thư viện, hài đối thoại, hài tình huống ngược kỳ vọng, gag lặp lại rồi phá vỡ). Ghi từng gag vào mảng "gags" của cảnh đó (cảnh hài chính dùng beat "comedy").
e) KẾT THÚC (act "end"): cao trào (beat "climax") được giải quyết bằng LỰA CHỌN của nhân vật, không phải may mắn. Sau đó là CÚ NGOẶT KẾT (beat "twist") thật sự bất ngờ nhưng hợp lý vì đã được gài từ đầu ("foreshadow" ở cảnh gài, "payoff" ở cảnh bật lên). Truyện gốc đã có kết / cú ngoặt riêng thì giữ và gài cho hợp lý; chỉ tự nghĩ cú ngoặt khi truyện chưa có. Cấm các cú ngoặt sáo mòn ("chỉ là giấc mơ", "hóa ra là tưởng tượng", phép thuật vô cớ). Ghi vào "twist". Kết bằng một hình ảnh hoặc câu thoại cuối (beat "resolve") để lại dư âm.
f) Ý NGHĨA: một thông điệp nhân văn rõ ràng (1 câu, ghi vào "theme"), thể hiện qua hành động và lựa chọn chứ không giảng đạo bằng thoại; nhân vật chính phải thay đổi từ đầu đến cuối.
g) NHẠC & ÂM THANH: nhạc căng ở xung đột, nhẹ / ấm ở phần kết; dùng hiệu ứng và âm thanh (chỉ mục có trong danh sách) để nhấn hook, crisis, twist.`;
}

/* 1 · CHUYỂN THỂ — làm việc như biên kịch, không phải người chỉ lia máy. */
const ADAPT_RULE = `1) CHUYỂN THỂ — bạn là BIÊN KỊCH chuyển thể truyện thành phim có thoại, nội dung và biểu cảm; người chưa đọc truyện vẫn phải hiểu ai đang làm gì và vì sao.
  • PHỦ KÍN CỐT TRUYỆN: trước khi viết, tự liệt kê MỌI sự kiện, thông tin, mối quan hệ, mốc thời gian, chi tiết quan trọng trong Ý TƯỞNG theo đúng thứ tự; mỗi mục phải xuất hiện trong phim (thoại, hành động hoặc hình ảnh). Không bỏ, không nén thành một câu, không nhảy cóc chỉ vì đoạn đó khó dựng.
  • ĐOẠN KỂ / MIÊU TẢ / TÓM TẮT phải thành cảnh thật, bằng một hoặc nhiều cách: (1) thoại để nhân vật tự nói ra điều đó; (2) độc thoại / lời kể (voice-over) trong "speech" với "who" là người kể, kèm biểu cảm; (3) hồi tưởng hoặc kể lại cho người khác, có người nghe phản ứng bằng lời; (4) hành động có chủ đích kèm một câu thoại nói rõ ý nghĩa. "subtitles" chỉ dành cho mốc thời gian / địa điểm, không thay cho cả đoạn truyện.
  • BỔ SUNG PHẦN KHUẤT: truyện nói kết quả mà thiếu quá trình thì sáng tạo quá trình — cuộc trò chuyện dẫn tới quyết định, lý do ẩn sau hành động, suy nghĩ nhân vật, chuyện xảy ra ngoài khung hình, phản ứng người xung quanh. Chi tiết thêm phải khớp nhân vật, bối cảnh, không mâu thuẫn và không đổi kết cục truyện gốc; mọi diễn biến phải có nguyên nhân – kết quả rõ ràng.
  • MẬT ĐỘ THOẠI: mỗi cảnh có 2–4 câu thoại / lời kể trở lên (cảnh nhiều thông tin thì nhiều hơn); mỗi câu mang thông tin, cảm xúc hoặc đẩy mâu thuẫn (khoảng 8–25 từ, kể chuyện được dài hơn); mỗi nhân vật nói giọng riêng. Cảnh ≥ 8 giây không có lời nào là KHÔNG ĐẠT. Khoảng lặng chỉ ≤ 2–3 giây ở khoảnh khắc cảm xúc then chốt, gắn với nét mặt / hành động có nghĩa; cấm cảnh chỉ lia máy qua lại mà không ai nói và không có chuyện gì xảy ra.
  • KIỂM TRA NHƯ NGƯỜI CHƯA ĐỌC TRUYỆN: mỗi cảnh trả lời được ai đang ở đâu, muốn gì, vừa xảy ra chuyện gì, vì sao cảnh này nằm ở đây — ghi câu trả lời vào "note".
`;

/* 1b · LOGIC KỊCH BẢN — rút từ lời thoại một tập phim hoạt hình gia đình hài ấm áp (~190 lượt thoại, trung bình ~14 từ / lượt).
   Phụ đề mẫu là phụ đề tự động nên chỉ lấy CẤU TRÚC và NHỊP, không lấy tên, tình tiết hay nhân vật. */
const DIALOGUE_STYLE = `1b) NHỊP THOẠI & GIỌNG NHÂN VẬT (kiểu phim hoạt hình gia đình hài ấm áp):
  • Lượt thoại ngắn, qua lại nhanh: trung bình ~14 từ; phần lớn 7–30 từ; chỉ khoảng 1/5 là câu rất ngắn (≤ 6 từ). Không ai độc thoại quá ~30 từ trừ người kể; người kia đáp ngay.
  • Mở lượt bằng tiếng phản ứng ngắn khi hợp cảm xúc (\"Hả?\", \"Hử?\", \"Trời ơi\", \"Ừm\") rồi mới vào ý; gọi nhau bằng xưng hô thân mật ở đầu câu (ba ơi, mẹ ơi, ông xã, bà xã, tên riêng).
  • Thông tin cho người xem được đưa qua CÂU HỎI NGÂY THƠ hoặc cãi cọ nhỏ (\"X là cái gì vậy?\" → \"Bạn không biết X hả?\"), không qua đoạn giải thích dài.
  • Phân vai bằng giọng: trẻ con thẳng thừng, hay nhận xét và châm ngòi; người mẹ / người thực tế nói ngắn, mỉa nhẹ, đáp lạnh (\"Có ai nói gì đâu chứ\"); người hay làm lố nói nhiều, giải thích, xin lỗi; vai phụ (bạn bè, bác sĩ, bản tin) chỉ mang thông tin hoặc một phép so sánh.
`;

/* Chỉ dùng ở chế độ PHIM HOÀN CHỈNH. Ý TƯỞNG của người dùng luôn được ưu tiên: dùng các mẫu dưới đây để DỰNG, không để thay cốt truyện. */
const STORY_LOGIC = `1c) LOGIC DỰNG TRUYỆN (kiểu tập phim gia đình hài ấm áp) — áp dụng cho cấu trúc, KHÔNG sao chép tình tiết / nhân vật của phim mẫu; Ý TƯỞNG của người dùng luôn ưu tiên:
  • MỞ ĐẦU: một tình huống phóng đại, gọn, có thể kể theo một khung thể loại khác (bản tin, quảng cáo…), kết bằng một câu hạ nhịp; sau đó cầu nối đời thường (một vết băng trên tay, một câu hỏi của bạn) đưa sang chuyện chính.
  • ĐỘNG CƠ NHỎ, RỦI RO GẦN GŨI: một người MUỐN một điều cụ thể (đi chơi, mua gì đó) → người kia từ chối vì bận / ngại → người muốn dùng \"đòn bẩy\" hài (đe sẽ tiết lộ bí mật nhỏ) → người kia nhượng bộ.
  • GAG CHẠY: một chi tiết hài được nhắc ít nhất 3 lần — gieo (làm đòn bẩy), lặp lại (làm giải thưởng / mồi nhử lúc căng thẳng), rồi nhắc lại lúc cảm động với nghĩa khác. Ghi vào \"foreshadow\" / \"payoff\".
  • VÒNG LẶP \"CỐ QUÁ → HỎNG → BỊ MẮNG → XIN LỖI\": một nhân vật cố gây ấn tượng (bắt chước người khác, làm lãng mạn, tỏ ra giỏi) → thất bại hài hình thể do chính mình (nhầm đồ, vấp, đồ vật hỏng) → người kia đáp ngắn, lạnh → trẻ con / người ngoài bình luận → lặp 3–4 lần, mỗi lần to hơn một nấc, rồi một cảnh xin lỗi làm nhịp lắng xuống.
  • SỰ CỐ BẤT NGỜ GIỮA CHUYẾN ĐI (kẹt, dừng, lạc…) đẩy nhân vật vào tình huống không thể diễn tiếp; họ phản ứng bằng cách LỐ HƠN thường lệ (đề xuất trò chơi, đùa dai) — đó là dấu hiệu gài cho cú đảo nghĩa.
  • ĐẢO NGHĨA CÓ GÀI: hành vi lố / quá vui lúc đầu hóa ra che giấu một nỗi sợ hoặc điều khó nói vì thương người thân (không dùng \"chỉ là giấc mơ\"); gài ít nhất 2 dấu hiệu từ trước, rồi để một sự kiện (ngất, bị hỏi dồn, bác sĩ nói) làm lộ ra, người kia nhìn lại và hiểu.
  • KẾT ẤM, KHÔNG GIẢNG ĐẠO: người kia phản ứng bằng một câu mắng yêu (\"Anh đúng là đồ ngốc\") và một cử chỉ nhỏ đã được gài từ đầu (nắm tay); một nhân vật phụ / trẻ con khép cảnh bằng câu thoại duyên hoặc hài. Thông điệp nằm ở hành động, không ở lời kể.
`;

/* 2 · PHÂN VAI */
const CAST_RULE = `2) PHÂN VAI (truyện có nhiều nhân vật): liệt kê MỌI tên / vai trong truyện, kể cả vai phụ — MỖI TÊN LÀ MỘT NHÂN VẬT RIÊNG. Với mỗi tên chọn MỘT nhân vật khác nhau trong DANH SÁCH NHÂN VẬT: ưu tiên nhân vật CÓ trong DANH SÁCH BIỂU CẢM (diễn được nhiều nét mặt), rồi mới hợp tên / giới tính (suy từ đại từ như "cô ấy", "anh ấy"; từ xưng hô viết hoa như "Anh", "Chị", "Em" có thể là TÊN RIÊNG). Giữ nguyên phân vai ở mọi cảnh: không gộp hai tên, không đổi vai giữa chừng, không bỏ vai nào vì cảnh đông; mỗi nhân vật xuất hiện ít nhất một cảnh và có việc làm (thoại, phản ứng, hành động). Ghi bảng phân vai vào "note" của cảnh đầu (vd "Mai → Cô Mai; Hùng → Hero"). Chỉ khi thư viện có ÍT nhân vật hơn số tên mới được cho một nhân vật đóng hai tên, và chỉ với những vai không bao giờ chung cảnh; ghi rõ các cặp dùng chung vào "note" cảnh đầu.
`;

/* 3 · DÀN CẢNH & CLIP — chỉ dùng clip thư viện; thiếu clip thì xử lý bằng khung hình, vị trí, thoại, biểu cảm.
   Khung hình theo Studio: medium ≈ đầu tới thắt lưng, close ≈ vai trở lên, xclose ≈ riêng khuôn mặt. rot theo three.js: hướng nhìn = (sin rot, cos rot) trên mặt (x, z). */
const STAGE_RULE = `3) DÀN CẢNH & CHỌN CLIP — chỉ dùng clip trong DANH SÁCH CLIP:
  • CHỌN CLIP: đọc tên cả danh sách, chọn clip GẦN NGHĨA NHẤT với việc nhân vật làm; một clip dùng lại được cho nhiều việc cùng loại. Không có clip khớp thì KHÔNG bịa id và KHÔNG tự thiết kế hành động mới — xử lý bằng các cách bên dưới.
  • KHÔNG T-POSE: MỖI nhân vật trong cảnh (kể cả người chỉ nghe) có một clip nền đứng yên / thở / chờ (tìm theo tên: đứng, thở, idle, nghỉ, chờ, stand) với start 0, loop true, dur bằng cả cảnh; sau mỗi hành động không lặp thì nối lại clip nền đó. Thư viện không có clip đứng yên thì dùng clip tĩnh nhất và ghi "THIẾU clip đứng yên" vào "note" cảnh đầu.
  • THIẾU CLIP TƯ THẾ (ngồi, nằm, ngồi xe, đứng sau quầy, cúi xuống…): đừng "đóng giả" bằng clip đứng / đi. Hãy ĐẶT SÁT NHAU (~0,6–0,9 m, vai kề vai hoặc chéo nhẹ như chung bàn / chung ghế), chỉ quay phần trên cơ thể: ai nói thì camera nhắm đúng người đó (medium, chính diện hoặc 3/4, không dùng góc thấp để khỏi lộ chân), người kia là phản ứng (medium, biểu cảm); xclose cho khoảnh khắc cảm xúc. Không để lộ chân / sàn trong lúc tư thế đó diễn ra. Nhân vật giữ clip nền (được khung hình che). Tư thế được "nói" ra bằng nền, lời thoại và "note" (vd "Mai và Hùng ngồi cùng bàn cuối lớp").
  • THIẾU CLIP CẢM XÚC / HÀNH ĐỘNG KHÁC: diễn đạt bằng clip gần nghĩa nhất + biểu cảm + lời thoại + cỡ cảnh (xclose + fov nhỏ + push khi xúc động, low khi uy quyền…) + hiệu ứng, để các cảnh không quay giống nhau.
  • VỊ TRÍ & HƯỚNG NHÌN: x, z là mét trên sàn (−3…3). rot: 0 = nhìn +z, 90 = nhìn +x, −90 = nhìn −x, 180 = nhìn −z; để A nhìn về B thì rot(A) = atan2(xB − xA, zB − zA) tính bằng độ. Hai người nói chuyện / đối đầu phải ĐỐI DIỆN nhau (cách 1–1,8 m), có thể lệch chéo ±10–20° cho tự nhiên — vd A (x −0.7, z 0, rot 90), B (x 0.7, z 0, rot −90). Nhóm ≥ 3 người xếp vòng cung quay vào nhau hoặc vào người đang nói; người nghe luôn quay về người nói; nhân vật đi hướng nào thì rot theo hướng đó; không để hai nhân vật cách nhau dưới 0,6 m (trừ cảnh ngồi chung ở trên).
`;

/* 4 · CAMERA */
const CAMERA_RULE = `4) CAMERA — dựng theo nhịp phim hoạt hình gia đình / hài tình huống (đo từ một tập mẫu 23 phút: ~320 lần cắt, trung bình 4 giây một khung, phổ biến nhất 3–6 giây). Camera bám vào \"target\" nên không cần tọa độ.
  • NHỊP CẮT: khung trung bình 3–5 giây. Hội thoại thường cắt 2–4 giây một lần; khung toàn cảnh 5–8 giây; khung phản ứng 1–2 giây. Chỉ giữ một khung > 8 giây khi có lời dẫn / hồi tưởng, và đổi cỡ cảnh hoặc góc ở giữa. Cứ vài khung thường lại có một khung rất ngắn (< 1 giây) cho cú giật mình / hiệu ứng.
  • CẤU TRÚC MỖI CẢNH (lặp lại xuyên suốt): (1) MỞ cảnh hoặc sang địa điểm mới = \"wide\" 4–8 giây, fov 40–60, thường nhìn từ trên xuống nhẹ (angle high, pit nhỏ) để thấy cả nơi chốn lẫn nhân vật; (2) VÀO CHUYỆN = \"medium\" cả nhóm / hai người cùng khung 3–5 giây; (3) ĐỐI THOẠI = cắt qua lại \"medium\" ↔ \"close\" vào đúng người đang nói; (4) PHẢN ỨNG = khối \"close\" 1–2 giây vào người nghe ngay khi họ nghe xong câu quan trọng (nhướn mày, sững, nín cười…); (5) CAO TRÀO = \"xclose\" 1–3 giây, có \"fx\" nền hợp cảm xúc (tia sáng, vệt tốc độ, gạch đứng u ám…) ; (6) KẾT cảnh = quay lại \"wide\" hoặc \"medium\" nhóm rồi sang cảnh sau.
  • TỈ LỆ CỠ CẢNH gợi ý: wide ≈ 10–15% (đầu cảnh, chuyển địa điểm, nhân vật đi / rời), medium ≈ 35–40%, close ≈ 35–40% (mặt người nói và người nghe), xclose ≈ 10% (chỉ cảm xúc đỉnh điểm hoặc chi tiết nhỏ). Hai khối liền nhau phải khác cỡ cảnh HOẶC đổi người.
  • KHUNG CHI TIẾT (insert): khi có hành động nhỏ quan trọng (nắm tay, đưa đồ, nhìn đồ vật) chèn một khối \"xclose\" / \"close\" 1,5–3 giây vào đúng bộ phận hoặc đồ vật đó rồi quay lại người; đừng giữ lâu.
  • AI NÓI THÌ CAMERA Ở NGƯỜI ĐÓ: đổi người nói thì đổi \"target\"; mỗi khối bao trọn câu thoại (≥ 1,5 giây). Một người nói liên tục quá 5 giây thì đổi cỡ cảnh hoặc chèn khung phản ứng của người nghe.
  • GÓC MÁY (\"angle\"): phần lớn ngang tầm mắt, thẳng mặt hoặc 3/4 (front / frontL / frontR) — phim mẫu gần như chỉ dùng góc thẳng; high chỉ cho toàn cảnh mở cảnh hoặc nhân vật bé nhỏ / yếu thế; low chỉ cho khoảnh khắc uy quyền; dutch chỉ cho cú sốc. Giữ trục đối thoại: người bên TRÁI dùng frontL, người bên PHẢI dùng frontR suốt cuộc nói chuyện.
  • CHUYỂN ĐỘNG: khung toàn cảnh và medium giữ gần như tĩnh hoặc push / pull rất nhẹ (\"amount\" 0.2–0.5); close / xclose cao trào có thể push 0.6–1 hoặc \"shake\" handheld; không rung đều mọi khung. fov: wide 40–60, medium 32–38, close 26–32, xclose 20–26.
  • PHIM KHÔNG CẦN \"CHUYỂN CẢNH\" CẦU KỲ: cắt thẳng giữa các khung là chính; ngày–đêm, trong–ngoài nhà, đổi địa điểm đều bắt đầu bằng một khối \"wide\" mới.
`;

/* 5 · BIỂU CẢM (chỉ chèn khi có nhân vật có biểu cảm) */
const EXPR_RULE = `5) BIỂU CẢM ("expressions") — nhân vật nào có trong DANH SÁCH BIỂU CẢM thì DÙNG NHIỀU, đừng để mặt đơ:
  • Mỗi câu thoại quan trọng: một biểu cảm cho NGƯỜI NÓI hợp cảm xúc câu đó và một biểu cảm PHẢN ỨNG cho người nghe ngay khi họ nghe xong. Cảnh ≥ 8 giây thì mỗi nhân vật có thoại có từ 3 khối biểu cảm, đổi nét mặt theo diễn biến (bình thường → bối rối → bật khóc); không giữ mặt trung tính quá ~3 giây khi đang trò chuyện; người đang được camera cận / xclose càng phải có biểu cảm rõ.
  • Mỗi khối 1–3 giây (lâu hơn khi cảm xúc kéo dài), bắt đầu gần lúc câu thoại / sự kiện gây ra cảm xúc; các khối của cùng một nhân vật không chồng giờ.
  • CHỈ chọn biểu cảm CÓ SẴN trong danh sách CỦA ĐÚNG NHÂN VẬT ĐÓ (id hoặc tên; "who" ref như ở actions). Với mỗi cảm xúc, đọc cả danh sách và chọn biểu cảm GẦN NGHĨA NHẤT; không có mục gần nghĩa thì dùng "Bình thường" hoặc bỏ trống khối đó — tuyệt đối không bịa tên biểu cảm mới. Nhân vật không có trong danh sách biểu cảm thì không viết khối biểu cảm.
  • Nhép miệng theo giọng đọc và nháy mắt do Studio tự làm — không cần ghi.`;

const SOUND_RULE = `
   • ÂM THANH LÀM PHIM SINH ĐỘNG (bắt buộc, ghi vào "audio" của từng cảnh): bạn là người dựng âm thanh.
     - Mỗi cảnh 1–4 tiếng hiệu ứng đặt ĐÚNG giây xảy ra sự việc (hành động, phản ứng, bất ngờ, câu chốt, chuyển cảnh). Không chèn đều đặn theo một công thức; mỗi cảnh chọn khác theo diễn biến, được phép im lặng trước câu quan trọng.
     - Tối đa một tiếng môi trường (mưa, gió, sóng, chim, dế…) khi hợp bối cảnh: start 0, vol 0.2.
     - Hiệu ứng vol 0.3–0.7, không đè lên lời thoại quan trọng. Chỉ dùng mục có trong DANH SÁCH ÂM THANH.`;

/* 6 · NỀN · HIỆU ỨNG · ÂM THANH · LỜI THOẠI */
const WORLD_RULE = lang => `6) NỀN · HIỆU ỨNG · ÂM THANH · LỜI THOẠI:
  • NỀN: ƯU TIÊN TUYỆT ĐỐI nền loại "pano" (ảnh 360°) trong DANH SÁCH NỀN — điền id vào "bgm" của MỌI cảnh có pano hợp bối cảnh (cùng địa điểm dùng lại cùng id; địa điểm khác chọn pano khác hợp hơn). Chỉ khi không có pano nào hợp mới dùng nền "image" / "video"; không có gì hợp thì bỏ "bgm" và đặt màu "bg". Độ thu phóng nền 360° do Studio tự đặt — không cần ghi; muốn chuyển động hãy dùng camera (move, fov) thay vì đổi nền.
  • HIỆU ỨNG (fx): mỗi cảnh có ít nhất một hiệu ứng trong DANH SÁCH HIỆU ỨNG hợp không khí (ánh sáng, bụi, mờ viền, rung, chuyển cảnh…), đặt đúng lúc cảm xúc lên cao; hiệu ứng mạnh thì đừng phủ kín cả cảnh.
  • ÂM THANH: chọn trong DANH SÁCH ÂM THANH theo tên cho hợp không khí; không có mục hợp thì bỏ.
  • LỜI THOẠI viết bằng ngôn ngữ "${lang}", tự nhiên, đủ ý; mỗi câu một khối "speech", các câu cách nhau đủ thời gian đọc (~0,08 giây mỗi ký tự).
  • PHỤ ĐỀ: mỗi "speech" Studio tự hiện thành phụ đề (tên người nói + lời thoại) nên KHÔNG chép lại vào "subtitles"; "subtitles" chỉ cho chú thích / lời dẫn / địa điểm – thời gian không có giọng đọc: ngắn (≤ 60 ký tự), không chồng giờ.`;

/* 7 · CAO TRÀO & CÚ NGOẶT */
const PEAK_RULE = `7) CAO TRÀO & CÚ NGOẶT — khoảnh khắc mạnh nhất phải khác hẳn phần còn lại, người xem hiểu ngay điều gì vừa đổi. Dựng thành 4 nhịp:
  • DỒN NÉN: thoại ngắn dần, camera "close" + "push" chậm, nhạc căng.
  • NÍN LẶNG: 1–2 giây không thoại, "xclose" người sắp bị tác động, biểu cảm bắt đầu đổi.
  • BẬT RA: sự thật nói bằng MỘT câu ngắn, rõ, riêng một khối speech; dùng một góc chưa dùng trước đó (verylow hoặc dutchL / dutchR), shake "pulse", một hiệu ứng mạnh và âm thanh nhấn (nếu có trong danh sách).
  • DƯ CHẤN: cận phản ứng của người nghe (biểu cảm khác hẳn lúc trước), 1 câu nhắc lại chi tiết đã gài để nối nghĩa, rồi "pull" chậm, góc "high".
  Góc và hiệu ứng mạnh chỉ để dành cho đoạn này thì mới có sức nặng.`;

/* Chế độ đạo diễn toàn quyền: thay các luật bó máy quay / động tác / nền */
const FREE_CAMERA = `4) CAMERA — bạn là đạo diễn hình ảnh, toàn quyền chọn "shot", "angle" (hoặc yaw / pitch / height / tilt), "move", "amount", "shake", "fov" và nhịp cắt. Mỗi lựa chọn phải phục vụ cảm xúc và giúp người xem hiểu chuyện: biết ai đang nói, đang ở đâu; không rung lắc hay cắt liên tục gây chóng mặt. Camera nhắm vào "target" nên không cần tọa độ.
`;
const freeStage = t => t.replace(/ +• CHỌN CLIP:.*[\r\n]+/, '   • ĐỘNG TÁC: dùng clip có sẵn khi khớp; thiếu thì tự thiết kế trong "customActions" (xem hướng dẫn xương ở cuối).\n').replace(/ +• THIẾU CLIP (TƯ THẾ|CẢM XÚC).*[\r\n]+/g, '');

/** Prompt gửi cho AI (dán vào Claude / ChatGPT, hoặc gửi qua API).
 *  mode 'film' → kịch bản PHIM HOÀN CHỈNH (hook, mâu thuẫn, xung đột, hài, kết bất ngờ, thông điệp); mặc định 'scenes'.
 *  Tài nguyên (nhân vật, biểu cảm, clip, hiệu ứng, nền, âm thanh) chỉ lấy từ thư viện trong `cat`. */
export function buildPrompt(brief, cat, { scenes = 3, total = 0, lang = 'vi', maxAnims = 250, maxAudio = 60, maxBgs = 120, animFilter = '', mode = 'scenes', genre = '', humor = 3, theme = '', sfx = true, shots = [], free = false } = {}) {
  const L = (arr, f) => arr.length ? arr.map(f).join('\n') : '(trống)';
  const filtered = filterClips(cat.anims, animFilter), anims = filtered.slice(0, maxAnims), audio = [...cat.audio].sort((p, q) => String(q.id).startsWith('stk-') - String(p.id).startsWith('stk-')).slice(0, maxAudio), bgs = [...(cat.bgs || [])].sort((p, q) => (q.kind === 'pano') - (p.kind === 'pano')).slice(0, maxBgs);
  /* Có thẻ @nhân vật → chỉ đưa những nhân vật đó cho AI (prompt ngắn hơn, AI không chọn lung tung). Không có thẻ → đưa cả thư viện. */
  const tagged = findMentions(brief, cat), chars = tagged.length ? tagged : cat.chars;
  brief = tagged.length ? stripMentions(brief, cat) : brief;
  const withEx = chars.filter(c => c.exprs && c.exprs.length), hasEx = withEx.length > 0;
  const film = mode === 'film', plan = filmPlan(scenes, AUTO_MAX_SCENES), hum = Math.min(AUTO_MAX_HUMOR, Math.max(1, Math.round(+humor) || 3));
  const head = film
    ? 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy chuyển thể và phát triển ý tưởng dưới đây thành MỘT BỘ PHIM HOÀN CHỈNH (mở đầu, diễn biến, kết thúc), TÔN TRỌNG cốt truyện, nhân vật và kết cục có sẵn, dưới dạng KỊCH BẢN JSON để nạp vào phần mềm Film Studio.'
    : 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy chuyển ý tưởng dưới đây thành KỊCH BẢN JSON để nạp vào phần mềm Film Studio.';
  const first = film ? filmRules({ plan, humor: hum, genre, theme, total }) : `- Tạo khoảng ${scenes} cảnh${total ? `, tổng thời lượng khoảng ${total} giây` : ''}; mỗi cảnh 3–20 giây. Nếu ý tưởng dài hơn thì tăng số cảnh để không bỏ sót đoạn nào.`;
  const clipNote = parseClipFilter(animFilter).length
    ? `\n(Đã lọc theo từ khóa “${String(animFilter).trim().replace(/\s*\n\s*/g, ', ')}”: ${filtered.length}/${cat.anims.length} clip${filtered.length > anims.length ? `, còn ${filtered.length - anims.length} clip nữa không liệt kê` : ''})`
    : cat.anims.length > anims.length ? `\n(… còn ${cat.anims.length - anims.length} clip nữa, không liệt kê)` : '';
  return `${head}

Ý TƯỞNG:
${String(brief).trim()}

LUẬT CHUNG:
${first}
${free ? '- Nhân vật, biểu cảm, hiệu ứng, âm thanh lấy đúng id / tên trong DANH SÁCH Ở CUỐI. Được tự tạo hành động mới trong "customActions". ' : '- CHỈ DÙNG TÀI NGUYÊN CÓ TRONG CÁC DANH SÁCH Ở CUỐI (nhân vật, biểu cảm, clip, hiệu ứng, nền, âm thanh), đúng id hoặc đúng tên. Không bịa, không tự tạo hành động / clip / biểu cảm mới. '}Không có mục phù hợp thì bỏ mục đó, đừng đặt tên khác.${tagged.length ? '\n- Chỉ dùng nhân vật được gắn thẻ @ trong ý tưởng, không thêm nhân vật khác.' : ''}
- TÊN LÀ MANH MỐI DUY NHẤT: bạn không nhìn thấy nhân vật, nền, clip hay hiệu ứng, nên hãy SUY LUẬN nội dung từng mục từ chính TÊN của nó. Tên có thể viết dính liền hoặc không dấu (vd "lophocbanngayngapnanganime" = lớp học ban ngày ngập nắng, anime; "phongngumauhong" = phòng ngủ màu hồng) — tách từ để hiểu, rồi chọn mục khớp nhất với bối cảnh, thời điểm, không khí.
- "ref" là nhãn ngắn do bạn đặt (A, B, C…) nối nhân vật với hành động, camera, thoại, biểu cảm trong CÙNG một cảnh.
- Thời gian (start, dur) tính bằng giây, bắt đầu từ 0 trong từng cảnh.

${ADAPT_RULE + DIALOGUE_STYLE + (film ? STORY_LOGIC : '') + CAST_RULE}${free ? freeStage(STAGE_RULE) : STAGE_RULE}${free ? FREE_CAMERA : CAMERA_RULE}${hasEx ? EXPR_RULE + '\n' : ''}${free ? WORLD_RULE(lang).replace(/ +• NỀN:.*[\r\n]+/, '') : WORLD_RULE(lang)}${sfx ? SOUND_RULE : ''}${shots.length && shots.length < 3 ? '\n   • CỠ CẢNH NGƯỜI DÙNG CHỌN (ưu tiên hơn mọi luật trên): "shot" CHỈ được là ' + shots.join(' hoặc ') + '.' : ''}
${PEAK_RULE}

TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: (1) mọi sự kiện của Ý TƯỞNG đều đã có trong phim? (2) mỗi cảnh có thoại / lời kể, không có cảnh câm lia máy? ${free ? '(3) mỗi cú máy có lý do kể chuyện?' : '(3) camera đúng người nói, đầu cảnh / đổi địa điểm có khối wide, đoạn thoại dài có cắt close và khung phản ứng?'} (4) cao trào đủ 4 nhịp? (5) mọi id đều lấy đúng từ DANH SÁCH? Thiếu mục nào thì sửa rồi mới trả.
Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

MẪU JSON:
${schemaOf(film, hasEx)}

—— TÀI NGUYÊN THƯ VIỆN ——

DANH SÁCH NHÂN VẬT${tagged.length ? ' ĐƯỢC CHỈ ĐỊNH' : ''} (id | tên):
${L(chars, c => c.id + ' | ' + c.name)}

${hasEx ? `DANH SÁCH BIỂU CẢM — theo từng nhân vật (id | tên); chỉ dùng biểu cảm của ĐÚNG nhân vật đó:\n${withEx.map(c => '• ' + c.id + ' (' + c.name + '): ' + c.exprs.map(e => e.id + ' | ' + e.name).join(' ; ')).join('\n')}\n\n` : ''}DANH SÁCH CLIP ANIMATION (id | tên | giây):
${L(anims, a => a.id + ' | ' + a.name + ' | ' + a.dur)}${clipNote}

DANH SÁCH HIỆU ỨNG (id | tên | loại):
${L(cat.fx, f => f.id + ' | ' + f.name + ' | ' + f.kind)}

DANH SÁCH NỀN (id | tên | loại):
${L(bgs, b => b.id + ' | ' + b.name + ' | ' + b.kind)}${(cat.bgs || []).length > bgs.length ? `\n(… còn ${cat.bgs.length - bgs.length} nền nữa, không liệt kê)` : ''}

DANH SÁCH ÂM THANH (id | tên | giây):
${L(audio, a => a.id + ' | ' + a.name + ' | ' + a.dur)}`;
}

/** Sửa các lỗi JSON hay gặp của AI: xuống dòng thật / dấu nháy kép chưa thoát trong chuỗi, dấu phẩy thừa. */
function sanitizeJSON(s) {
  let out = '', inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!inStr) { out += c; if (c === '"') inStr = true; continue; }
    if (c === '\\') { out += c + (s[i + 1] ?? ''); i++; continue; }
    if (c === '"') {
      let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
      if (j >= s.length || ',}]:'.includes(s[j])) { out += c; inStr = false; } else out += '\\"';   // nháy kép nằm giữa lời thoại
      continue;
    }
    if (c === '\n') out += '\\n'; else if (c === '\r') continue; else if (c === '\t') out += ' '; else out += c;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}
/** JSON bị cắt giữa chừng (AI hết token): lùi về phần tử hoàn chỉnh cuối cùng rồi đóng ngoặc. Trả null nếu không cứu được. */
function repairTruncated(s) {
  const st = []; let inStr = false, esc = false, cut = -1, cutStack = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') st.push(c);
    else if (c === '}' || c === ']') { st.pop(); if (st.length) { cut = i + 1; cutStack = st.slice(); } }
  }
  if (cut < 0 || !cutStack.length) return null;
  return s.slice(0, cut).replace(/,\s*$/, '') + cutStack.reverse().map(x => x === '{' ? '}' : ']').join('');
}
/** Lấy JSON từ câu trả lời của AI (có thể kèm ```json … ``` hoặc chữ thừa). Tự sửa lỗi cú pháp thường gặp; JSON bị cắt thì cứu phần đầu và gắn _repaired = true. */
export function extractJSON(text) {
  let s = String(text ?? '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const a = s.indexOf('{');
  if (a < 0) throw new Error('Không tìm thấy JSON trong nội dung đã dán.');
  const b = s.lastIndexOf('}');
  if (b <= a) s = s + '}';
  const body = s.slice(a);
  const tries = [() => JSON.parse(body.slice(0, body.lastIndexOf('}') + 1)), () => JSON.parse(body.replace(/,\s*([}\]])/g, '$1')),
    () => JSON.parse(sanitizeJSON(body.slice(0, body.lastIndexOf('}') + 1)))];
  let first;
  for (const t of tries) { try { return t(); } catch (e) { first = first || e; } }
  const fixed = repairTruncated(sanitizeJSON(body));
  if (fixed) { try { const o = JSON.parse(fixed); if (o && typeof o === 'object') { o._repaired = true; return o; } } catch { /* rơi xuống lỗi gốc */ } }
  throw new Error('JSON sai cú pháp: ' + first.message);
}

/** Kiểm tra cấu trúc phim (thuần, không đụng DOM): hook · mâu thuẫn/xung đột · hài · cú ngoặt kết · thông điệp.
 *  Trả mảng cảnh báo tiếng Việt (rỗng = đạt). Không chặn việc tạo cảnh — chỉ để người dùng biết chỗ cần sửa. */
export function checkFilm(raw, { humor = 3 } = {}) {
  const W = [], list = Array.isArray(raw && raw.scenes) ? raw.scenes : [], has = v => String(v ?? '').trim().length > 0;
  const bt = s => String((s && s.beat) || '').toLowerCase().trim(), ac = s => String((s && s.act) || '').toLowerCase().trim();
  if (list.length < 3) W.push('Phim quá ngắn (' + list.length + ' cảnh) — một phim hoàn chỉnh cần ít nhất mở đầu, diễn biến, kết thúc.');
  if (!list.length) return W;

  const f = list[0], starts = [...(f.actions || []), ...(f.speech || []), ...(f.camera || []), ...(f.fx || [])].map(x => num(x.start, 0));
  if (!starts.length) W.push('Hook: cảnh đầu không có hành động / thoại / camera nào.');
  else if (Math.min(...starts) > 3) W.push('Hook: cảnh đầu chỉ bắt đầu sau giây thứ ' + r2(Math.min(...starts)) + ' — nên có chuyện xảy ra trong 0–3 giây đầu.');
  if (bt(f) !== 'hook') W.push('Hook: cảnh đầu không được đánh dấu beat "hook".');
  if (!has(raw.hook)) W.push('Thiếu mô tả "hook" của phim.');

  if (!has(raw.conflict)) W.push('Thiếu "conflict" (mâu thuẫn chính của phim).');
  const heat = list.filter(s => ['conflict', 'escalate', 'crisis', 'climax'].includes(bt(s))).length;
  if (heat < 2) W.push('Xung đột: chỉ có ' + heat + ' cảnh xung đột / leo thang — nên ≥ 2 để căng dần.');
  if (!list.some(s => bt(s) === 'crisis')) W.push('Chưa có cảnh "crisis" (khoảnh khắc tồi tệ nhất trước cao trào).');

  const gags = list.reduce((n, s) => n + (Array.isArray(s.gags) && s.gags.filter(has).length ? s.gags.filter(has).length : bt(s) === 'comedy' ? 1 : 0), 0);
  if (gags < humor) W.push('Hài hước: mới có ' + gags + ' tình huống gây cười, yêu cầu ≥ ' + humor + '.');

  const tail = list.slice(-3);
  if (!tail.some(s => bt(s) === 'twist')) W.push('Kết thúc: không có cảnh "twist" trong 3 cảnh cuối.');
  if (!has(raw.twist)) W.push('Thiếu "twist" (cú ngoặt kết bất ngờ).');
  if (!list.some(s => has(s.foreshadow))) W.push('Cú ngoặt chưa được gài từ trước (không cảnh nào có "foreshadow") — dễ bị cảm giác gượng ép.');
  else if (!list.some(s => has(s.payoff))) W.push('Có "foreshadow" nhưng không cảnh nào "payoff" — chi tiết gài chưa được dùng.');
  if (bt(list[list.length - 1]) !== 'resolve' && bt(list[list.length - 1]) !== 'twist') W.push('Cảnh cuối nên là "resolve" (dư âm) hoặc "twist".');

  if (!has(raw.theme)) W.push('Thiếu "theme" (thông điệp / giá trị của phim).');
  const acts = new Set(list.map(ac).filter(Boolean));
  for (const k of Object.keys(ACTS)) if (acts.size && !acts.has(k)) W.push('Thiếu hồi “' + ACTS[k] + '” (act "' + k + '").');
  return W;
}

function setBg(s, m, ctx) {
  s.bgt = m.kind === 'video' ? 'vid' : m.kind === 'pano' ? 'pano' : 'img'; s.bgm = m.id; s.bgfit = 'cover';
  if (s.bgt === 'pano') { const pz = ctx.panoZoom || PANO_ZOOM; s.env = { ...(s.env || { preset: 'sky' }), plock: true, [pz.key]: r2(clampN(num(pz.value, PANO_ZOOM.value), pz.min ?? PANO_ZOOM.min, pz.max ?? PANO_ZOOM.max)) }; }
}

/** Cảnh AI quên / ghi sai nền → lấy nền của cảnh liền trước (hoặc liền sau). Cả kịch bản không có nền nào → chọn theo tên khớp nội dung, ưu tiên 360°. */
export function fillBackgrounds(scenes, texts, bgs, ctx, W) {
  if (!bgs.length) return W.push('Thư viện chưa có nền nào (hoặc chưa tải xong) — bấm “↻ Làm mới thư viện” rồi tạo lại.');
  const pool = [...bgs].sort((p, q) => (q.kind === 'pano') - (p.kind === 'pano'));
  const byName = text => {
    const words = [...new Set(fold(text).split(/[^a-z0-9]+/).filter(w => w.length >= 3))];
    const score = b => { const n = fold(b.name).replace(/[^a-z0-9]/g, ''); return words.filter(w => n.includes(w)).length; };
    return pool.reduce((best, b) => (score(b) > score(best) ? b : best), pool[0]);
  };
  const own = scenes.map(s => bgs.find(b => b.id === s.bgm));
  let filled = 0;
  scenes.forEach((s, i) => {
    if (own[i]) return;
    const near = own.slice(0, i).reverse().find(Boolean) || own.slice(i + 1).find(Boolean);
    setBg(s, near || byName(texts[i]), ctx); filled++;
  });
  if (filled) W.push('Đã tự đặt nền cho ' + filled + ' cảnh AI không chọn được nền — hãy xem lại cho đúng địa điểm.');
}

/**
 * Chuẩn hóa kịch bản AI thành cảnh Studio.
 * ctx: { uid, CAMD, fxDefaults(id), fxDur(id, sceneDur, start), estDur(text, rate), lang, spacing, subs (false = không tạo phụ đề), subOpts() → {nm, anim}, dlgDefaults(), panoZoom, film, humor }
 * Trả { title, scenes, warnings, film, exprCount, subCount }.
 */
export function normalize(raw, cat, ctx) {
  const W = [], { uid } = ctx;
  const exprOf = new Map();   // id nhân vật trong cảnh → biểu cảm của nó
  let exprCount = 0, subCount = 0;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.scenes) ? raw.scenes : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  const scenes = [];
  if (raw && raw._repaired) W.push('JSON của AI bị cắt giữa chừng (hết token) — đã cứu ' + list.length + ' cảnh; cảnh cuối có thể thiếu lời. Giảm số cảnh hoặc chia truyện làm hai lần.');

  list.forEach((rs, i) => {
    const nm = (rs && rs.name) || 'Cảnh ' + (i + 1), tag = '“' + nm + '”: ';
    const beat = String(rs.beat || '').toLowerCase().trim(), act = String(rs.act || '').toLowerCase().trim();
    const s = { id: uid(), name: ((BEATS[beat] ? BEATS[beat] + ' ' : '') + String(nm)).slice(0, 60), duration: 8, bg: /^#[0-9a-f]{6}$/i.test(rs.bg || '') ? rs.bg : '#171923', cam: null, chars: [], props: [], lights: [], tracks: [] };
    const refs = new Map();

    /* Nền từ thư viện: ưu tiên bgm; nếu AI lỡ ghi id / tên nền vào "bg" (không phải màu #rrggbb) thì vẫn nhận. */
    {
      const bgq = rs.bgm ?? rs.background ?? rs.bgId, has = bgq !== undefined && bgq !== null && bgq !== '', hexBg = /^#[0-9a-f]{6}$/i.test(rs.bg || '');
      const want = has ? bgq : (!hexBg && rs.bg ? rs.bg : null);
      if (want !== null) {
        const m = findBy(cat.bgs || [], want);
        if (m) {
          setBg(s, m, ctx);
        }
        else if (has) W.push(tag + 'không tìm thấy nền “' + bgq + '” — dùng màu nền.');
      }
    }

    (rs.chars || []).forEach((rc, k) => {
      const m = findBy(cat.chars, rc.character || rc.name || rc.id);
      if (!m) return W.push(tag + 'không tìm thấy nhân vật “' + (rc.character || rc.name || rc.id) + '” — đã bỏ.');
      const n = s.chars.length, ch = {
        id: uid(), file: m.custom ? m.custom.base : m.file, name: m.name,
        ...(m.custom ? { custom: { id: m.custom.id, dataPath: m.custom.dataPath, name: m.custom.name } } : {}),
        x: r2(num(rc.x, n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.2 : 0)), z: r2(num(rc.z, 0)), y: 0,
        rot: r2(num(rc.rot, 0)), scale: Math.max(.1, num(rc.scale, 1)), opacity: 1, rx: 0, rz: 0, sx: 1, sy: 1, sz: 1, lock: true, fixed: true, clips: [],
      };
      ch.sx = ch.sy = ch.sz = ch.scale;
      s.chars.push(ch); exprOf.set(ch.id, m.exprs || []); refs.set(String(rc.ref ?? k), ch);
      if (rc.ref === undefined) refs.set(String(m.name), ch);
    });
    const ch = r => refs.get(String(r)) || (typeof r === 'string' ? [...refs.values()].find(c => fold(c.name) === fold(r)) : null) || (refs.size === 1 ? s.chars[0] : null);
    let end = 0;
    const bump = (st, dur) => { end = Math.max(end, st + dur); };

    for (const a of rs.actions || []) {
      const c = ch(a.who);
      const an = findBy(cat.anims, a.clip);
      if (!c) { W.push(tag + 'hành động trỏ tới nhân vật không có: “' + a.who + '”.'); continue; }
      if (!an) { W.push(tag + 'không tìm thấy clip “' + a.clip + '” — đã bỏ.'); continue; }
      const st = Math.max(0, r2(num(a.start, 0))), dur = Math.max(.2, r2(num(a.dur, an.dur)));
      c.clips.push({ id: uid(), clip: an.id, start: st, dur, loop: a.loop === undefined ? an.loop : !!a.loop }); bump(st, dur);
    }

    const track = items => { s.tracks.push({ id: uid(), items }); };

    let prevEnd = 0; const camItems = [];
    for (const cm of [...(rs.camera || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const c = ch(cm.target);
      if (!c) { W.push(tag + 'camera nhắm vào nhân vật không có: “' + cm.target + '”.'); continue; }
      const st = Math.max(prevEnd, r2(num(cm.start, 0))), dur = Math.max(.5, r2(num(cm.dur, 3)));
            camItems.push({ id: uid(), type: 'cam', ...ctx.CAMD, target: c.id, shot: SHOTS.includes(cm.shot) ? cm.shot : 'medium', mv: MOVES.includes(cm.move) ? cm.move : 'none', fxk: CAMSHAKE.includes(cm.shake) ? cm.shake : 'none', start: st, dur,
        ...camAngle(cm),
        fov: r2(clampN(num(cm.fov, (ctx.CAMD && ctx.CAMD.fov) || 35), 15, 90)), mva: r2(clampN(num(cm.amount, (ctx.CAMD && ctx.CAMD.mva) ?? 1), 0, 2)) });
      prevEnd = st + dur; bump(st, dur);
    }
    const lines = (rs.speech || []).map(x => num(x.start, 0));
    const cams = swapXclose(camItems, ctx.xshot);
    if (cams.length) track(ctx.autoCut === false ? cams : splitLongCams(cams, lines, uid));

    for (const f of rs.fx || []) {
      const d = findBy(cat.fx, f.fx || f.id);
      if (!d) { W.push(tag + 'không tìm thấy hiệu ứng “' + (f.fx || f.id) + '” — đã bỏ.'); continue; }
      const st = Math.max(0, r2(num(f.start, 0))), dur = Math.max(.3, r2(num(f.dur, ctx.fxDur ? ctx.fxDur(d.id, Math.max(num(rs.duration, 8), st + 1), st) : 3)));
      const it = { id: uid(), type: 'fx', ...ctx.fxDefaults(d.id), start: st, dur };
      if (f.intensity !== undefined) it.intensity = Math.min(3, Math.max(0, num(f.intensity, 1)));
      track([it]); bump(st, dur);
    }

    /* 💬 Phụ đề (khối 'dlg'): mỗi lời thoại tự thành một phụ đề gắn với giọng đọc (from = id khối tts, giống nút “Tự tạo / cập nhật phụ đề”),
       cộng thêm mảng "subtitles" cho chú thích / lời dẫn không có giọng. Đặt ctx.subs = false để tắt. Mỗi track phụ đề (subs: true) không chồng giờ. */
    const subsOn = ctx.subs !== false, SO = ctx.subOpts ? ctx.subOpts() : {}, subTracks = [];
    const mkSub = (c, text, st, dur, from, extra) => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_DEF), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true,
      who: c ? c.name : '', nm: SO.nm !== false, anim: SO.anim || 'none', animd: .35, text, lang: ctx.lang || 'vi', voice: '', start: st, dur, ...(from ? { from } : {}), ...(extra || {}) });
    const putSub = it => {
      let tr = subTracks.find(t => t.items.every(x => x.start >= it.start + it.dur - 1e-6 || x.start + x.dur <= it.start + 1e-6));
      if (!tr) { tr = { id: uid(), subs: true, items: [] }; subTracks.push(tr); s.tracks.push(tr); }
      tr.items.push(it); subCount++;
    };

    let ttsEnd = 0; const tts = [], subs = [];
    for (const sp of [...(rs.speech || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const text = String(sp.text ?? '').trim();
      if (!text) continue;
      const c = ch(sp.who), st = Math.max(ttsEnd, r2(num(sp.start, 0))), dur = ctx.estDur(text, 1);
      const v = { id: uid(), type: 'tts', text, lang: ctx.lang || 'vi', voice: '', ch: c ? c.id : '', rate: 1, pitch: 1, vol: 1, start: st, dur };
      tts.push(v); if (subsOn) subs.push(mkSub(c, text, st, dur, v.id));
      ttsEnd = st + dur + (ctx.spacing ?? .3); bump(st, dur);
    }
    if (tts.length) track(tts);
    for (const it of subs) putSub(it);
    {
      const hasSub = (rs.subtitles || rs.captions || []).some(x => String(x && x.text || '').trim());
      const sd = num(rs.duration, 8);
      if (!tts.length && !hasSub && sd >= 4) W.push(tag + 'cảnh không có thoại / lời kể nào (' + r2(sd) + ' giây) — dễ thành cảnh câm lia máy, nên yêu cầu AI viết lại.');
    }

    if (subsOn) for (const sb of [...(rs.subtitles || rs.captions || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const text = String(sb.text ?? '').trim();
      if (!text) continue;
      const c = sb.who !== undefined && sb.who !== null && sb.who !== '' ? ch(sb.who) : null;
      const st = Math.max(0, r2(num(sb.start, 0))), dur = Math.max(.5, r2(num(sb.dur, Math.max(1.5, text.length * .07))));
      putSub(mkSub(c, text, st, dur)); bump(st, dur);
    }

    /* 😀 Biểu cảm: mỗi nhân vật một track, các khối nối tiếp không chồng giờ (giống tab Biểu cảm của Studio). */
    {
      const by = new Map();
      for (const ex of [...(rs.expressions || rs.emotions || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
        const c = ch(ex.who), q = ex.expr ?? ex.expression ?? ex.id ?? ex.name;
        if (!c) { W.push(tag + 'biểu cảm trỏ tới nhân vật không có: “' + ex.who + '”.'); continue; }
        const opts = exprOf.get(c.id) || [];
        if (!opts.length) { W.push(tag + c.name + ' chưa có skin / biểu cảm — đã bỏ biểu cảm “' + q + '”.'); continue; }
        const m = findBy(opts, q);
        if (!m) { W.push(tag + 'không tìm thấy biểu cảm “' + q + '” của ' + c.name + ' — đã bỏ.'); continue; }
        const L = by.get(c.id) || by.set(c.id, { prev: 0, items: [] }).get(c.id);
        const st = Math.max(L.prev, r2(num(ex.start, 0))), dur = Math.max(.3, r2(num(ex.dur, 2)));
        L.items.push({ id: uid(), type: 'expr', ch: c.id, expr: m.id, amt: r2(clampN(num(ex.amount ?? ex.amt, 1), 0, 1)), sync: true, rest: 0, mamp: .5, blink: true, start: st, dur });
        L.prev = st + dur; bump(st, dur); exprCount++;
      }
      for (const L of by.values()) track(L.items);
    }

    const ambs = [];
    for (const au of rs.audio || []) {
      const m = findBy(cat.audio, au.id || au.name);
      if (!m) { W.push(tag + 'không tìm thấy âm thanh “' + (au.id || au.name) + '” — đã bỏ.'); continue; }
      const st = Math.max(0, r2(num(au.start, 0))), want = num(au.dur, m.dur || 5), dur = Math.max(.5, r2(m.dur > 0 ? Math.min(want, m.dur) : want));
      const amb = /-amb-/.test(m.id), item = { id: uid(), type: 'aud', media: m.id, name: m.name, vol: Math.min(1, Math.max(0, num(au.vol, amb ? .2 : .6))), start: st, dur };
      track([item]); if (amb) ambs.push(item); else bump(st, dur);
    }

    s.duration = Math.min(MAX_SCENE, Math.max(1, Math.ceil(Math.max(num(rs.duration, 8), end))));
    for (const a of ambs) { a.loop = true; a.dur = Math.max(.5, r2(s.duration - a.start)); }   // tiếng môi trường lặp hết cảnh
    if (!s.chars.length) W.push(tag + 'cảnh không có nhân vật hợp lệ nào.');
    if (BEATS[beat]) s.beat = beat;
    if (ACTS[act]) s.act = act;
    if (rs.note) s.note = String(rs.note).slice(0, 300);
    if (Array.isArray(rs.gags) && rs.gags.length) s.gags = rs.gags.map(g => String(g).slice(0, 200)).filter(Boolean);
    scenes.push(s);
  });
  const ok = ['medium', 'close', 'xclose'].filter(x => (ctx.shots || []).includes(x));
  if (ok.length) for (const s of scenes) for (const t of s.tracks) for (const c of t.items) {
    if (c.type !== 'cam' || c.shot === 'free' || ok.includes(c.shot)) continue;
    const at = Math.max(0, ['medium', 'close', 'xclose'].indexOf(c.shot)), rank = x => Math.abs(['medium', 'close', 'xclose'].indexOf(x) - at);
    c.shot = [...ok].sort((a, b) => rank(a) - rank(b))[0];
    if (c.shot !== 'xclose') c.fov = Math.max(c.fov || 35, c.shot === 'medium' ? 35 : 30);
  }
  if (ctx.autoBg) fillBackgrounds(scenes, list.map(r => [r && r.name, r && r.note, r && r.bgm, raw && raw.title].join(' ')), cat.bgs || [], ctx, W);
  const isFilm = !!(ctx.film || (raw && !Array.isArray(raw) && ['logline', 'theme', 'twist', 'hook', 'conflict'].some(k => raw[k])));
  let film = null;
  if (isFilm && raw && !Array.isArray(raw)) {
    const S = (v, n) => String(v ?? '').slice(0, n);
    film = { logline: S(raw.logline, 300), genre: S(raw.genre, 60), hook: S(raw.hook, 300), conflict: S(raw.conflict, 300), twist: S(raw.twist, 300), theme: S(raw.theme, 300) };
    W.push(...checkFilm(raw, { humor: ctx.humor ?? 3 }));
  }
  return { title: String((raw && raw.title) || '').slice(0, 80), scenes, warnings: W, film, exprCount, subCount };
}
