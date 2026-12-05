/* Kịch bản AI → cảnh Studio.
   Phần thuần (không đụng DOM / three) để kiểm thử bằng node: tests/script-kit.test.mjs.
   Luồng: buildPrompt() → AI trả JSON → extractJSON() → normalize() → mảng cảnh đúng định dạng Studio. */

import * as AK from './action-kit.js';
export { CREATIVE, CREATIVE_LABELS } from './action-kit.js';

export const SHOTS = ['wide', 'medium', 'close', 'xclose'];
export const MOVES = ['none', 'push', 'pull', 'orbL', 'orbR', 'up', 'down', 'truckL', 'truckR', 'vertigo'];
export const CAMSHAKE = ['none', 'handheld', 'shake', 'sway', 'pulse', 'drift'];
/* Góc nhìn quanh đối tượng (camera vẫn bám theo nó, không cần tọa độ): yaw = độ quanh mặt (0 = thẳng mặt), hgt = độ cao (−1 thấp … +1 cao). Trùng tên với trường yaw / hgt của clip camera Studio. */
export const ANGLES = {eye: {yaw: 0, hgt: 0}, low: {yaw: 0, hgt: -.6}, high: {yaw: 0, hgt: .6}, quarterL: {yaw: -35, hgt: 0}, quarterR: {yaw: 35, hgt: 0}, profileL: {yaw: -90, hgt: 0}, profileR: {yaw: 90, hgt: 0}, backL: {yaw: -150, hgt: .15}, backR: {yaw: 150, hgt: .15}, back: {yaw: 180, hgt: .1}};
export const MAX_SCENE = 120;
/* Nền ảnh 360°: độ thu phóng cố định cho mọi cảnh (khoảng 0.5–1). key = tên tham số trong s.env của env-kit.js — studio có thể truyền ctx.panoZoom = {key, value} để đúng với dự án. */
export const PANO_ZOOM = { key: 'pzoom', value: .75, min: .5, max: 1 };

/* ---------- Chế độ PHIM HOÀN CHỈNH ---------- */
export const MODES = ['scenes', 'film'];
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

/** Tự tính cỡ phim theo độ dài kịch bản (thuần). Chỉ điền những giá trị người dùng để 0 / trống (cột 'đã nhập' > 0 thì giữ nguyên).
 *  Công thức: giây ≈ số từ × 0,5 (≈ 2,5 từ/giây đọc thoại + ~25% giây hành động không thoại); cảnh ≈ giây ÷ 9; hài ≈ cảnh ÷ 4.
 *  Trả { words, scenes, total, humor, auto: { scenes, total, humor } } — auto.x = true nếu giá trị đó do hàm tự tính. */
export function autoPlan(brief, { mode = 'scenes', scenes = 0, total = 0, humor = 0 } = {}) {
  const words = (String(brief ?? '').match(/\S+/g) || []).length, film = mode === 'film';
  const pos = v => (Math.round(+v) > 0 ? Math.round(+v) : 0);
  const aS = !pos(scenes), aT = !pos(total), aH = !pos(humor);
  const minTotal = film ? 60 : 10, minScenes = film ? FILM_MIN : 1;
  let T = pos(total), S = pos(scenes);
  if (aT) T = S && !aS ? Math.round(S * 9) : Math.max(minTotal, Math.round(words * 0.5));   // đã nhập số cảnh mà để giây = tự động → suy giây từ số cảnh
  if (aS) S = Math.max(minScenes, Math.round(T / 9));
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
    anims: animations.map(a => ({ id: a.id, name: a.name, dur: r2(a.duration || 2), loop: a.loop !== false, ...(a.gen ? { gen: true } : {}) })),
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

const SCHEMA = `{
  "title": "tên phim",
  "scenes": [
    {
      "name": "tên cảnh",
      "duration": 8,
      "bg": "#171923",
      "bgm": "<id trong DANH SÁCH NỀN, hoặc bỏ trống>",
      "chars": [ { "ref": "A", "character": "<id hoặc tên trong DANH SÁCH NHÂN VẬT>", "x": -1, "z": 0, "rot": 0, "scale": 1 } ],
      "actions": [ { "who": "A", "clip": "<id hoặc tên trong DANH SÁCH CLIP>", "start": 0, "dur": 3, "loop": true } ],
      "camera": [ { "target": "A", "shot": "wide|medium|close|xclose", "angle": "eye|low|high|quarterL|quarterR|profileL|profileR|backL|backR|back", "fov": 35, "move": "none|push|pull|orbL|orbR|up|down|truckL|truckR|vertigo", "shake": "none|handheld|shake|sway|pulse|drift", "start": 0, "dur": 4 } ],
      "fx": [ { "fx": "<id trong DANH SÁCH HIỆU ỨNG>", "start": 0, "dur": 8, "intensity": 1 } ],
      "speech": [ { "who": "A", "text": "lời thoại", "start": 1 } ],
      "subtitles": [ { "who": "A", "text": "chú thích / lời dẫn không có giọng đọc (tùy chọn)", "start": 0, "dur": 3 } ],
      "expressions": [ { "who": "A", "expr": "<id hoặc tên trong DANH SÁCH BIỂU CẢM của nhân vật đó>", "start": 0, "dur": 3 } ],
      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]
    }
  ]
}`;

const EXPR_LINE = /\n[ \t]*"expressions":[^\n]*/;   // bỏ khỏi mẫu khi không nhân vật nào có biểu cảm

const FILM_SCHEMA = `{
  "title": "tên phim",
  "logline": "1 câu tóm tắt phim: ai muốn gì, bị cản bởi cái gì",
  "genre": "thể loại",
  "hook": "mô tả hook mở đầu (điều gì khiến người xem không thể rời mắt trong 5 giây đầu)",
  "conflict": "mâu thuẫn chính: nhân vật muốn gì ↔ điều gì cản (bên trong + bên ngoài)",
  "twist": "cú ngoặt kết bất ngờ, 1–2 câu",
  "theme": "thông điệp / giá trị của phim, 1 câu",
  "scenes": [
    {
      "name": "tên cảnh",
      "act": "open|develop|end",
      "beat": "hook|setup|incite|conflict|comedy|escalate|crisis|climax|twist|resolve",
      "note": "mục đích của cảnh trong mạch truyện (1 câu)",
      "gags": ["mô tả ngắn từng tình huống gây cười trong cảnh, nếu có"],
      "foreshadow": "chi tiết được gài ở cảnh này để dùng cho cú ngoặt (nếu có)",
      "payoff": "chi tiết gài từ trước được bật lên ở cảnh này (nếu có)",
      "duration": 8,
      "bg": "#171923",
      "bgm": "<id trong DANH SÁCH NỀN, hoặc bỏ trống>",
      "chars": [ { "ref": "A", "character": "<id hoặc tên trong DANH SÁCH NHÂN VẬT>", "x": -1, "z": 0, "rot": 0, "scale": 1 } ],
      "actions": [ { "who": "A", "clip": "<id hoặc tên trong DANH SÁCH CLIP>", "start": 0, "dur": 3, "loop": true } ],
      "camera": [ { "target": "A", "shot": "wide|medium|close|xclose", "angle": "eye|low|high|quarterL|quarterR|profileL|profileR|backL|backR|back", "fov": 35, "move": "none|push|pull|orbL|orbR|up|down|truckL|truckR|vertigo", "shake": "none|handheld|shake|sway|pulse|drift", "start": 0, "dur": 4 } ],
      "fx": [ { "fx": "<id trong DANH SÁCH HIỆU ỨNG>", "start": 0, "dur": 8, "intensity": 1 } ],
      "speech": [ { "who": "A", "text": "lời thoại", "start": 1 } ],
      "subtitles": [ { "who": "A", "text": "chú thích / lời dẫn không có giọng đọc (tùy chọn)", "start": 0, "dur": 3 } ],
      "expressions": [ { "who": "A", "expr": "<id hoặc tên trong DANH SÁCH BIỂU CẢM của nhân vật đó>", "start": 0, "dur": 3 } ],
      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]
    }
  ]
}`;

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

/** Phần yêu cầu riêng của chế độ PHIM HOÀN CHỈNH (hook · mâu thuẫn · xung đột · hài · kết bất ngờ · ý nghĩa). */
function filmRules({ plan, humor, genre, theme, total }) {
  const g = String(genre || '').trim(), th = String(theme || '').trim();
  return `- Đây là MỘT BỘ PHIM HOÀN CHỈNH, không phải các cảnh rời rạc. Viết khoảng ${plan.n} cảnh (${plan.open} cảnh MỞ ĐẦU · ${plan.dev} cảnh DIỄN BIẾN · ${plan.end} cảnh KẾT THÚC)${total ? `, tổng thời lượng khoảng ${total} giây` : ''}. Mỗi cảnh 6–25 giây, mỗi cảnh phải đẩy câu chuyện đi tiếp và có thoại (ghi mục đích vào "note"). Nếu ý tưởng dài hơn số cảnh gợi ý thì TĂNG số cảnh để không bỏ sót đoạn truyện nào; số cảnh chỉ là gợi ý, độ phủ cốt truyện mới là bắt buộc.
- Thể loại: ${g || 'AI tự chọn, ưu tiên hài hước pha cảm động'}.${th ? `\n- Thông điệp người dùng muốn gửi gắm: ${th}.` : ''}
- Mọi cảnh đều phải có "act" (open | develop | end) và "beat" (hook | setup | incite | conflict | comedy | escalate | crisis | climax | twist | resolve).

CẤU TRÚC BẮT BUỘC — thiếu một mục là kịch bản bị loại:
1) HOOK Ở ĐẦU (bắt buộc). Cảnh đầu tiên (beat "hook") phải túm lấy người xem trong 5 giây đầu bằng một hình ảnh, sự cố hoặc câu thoại gây tò mò / sốc / buồn cười và đặt ra một câu hỏi lớn. KHÔNG mở bằng chào hỏi, giới thiệu dài dòng hay cảnh đi bộ vô nghĩa. Hành động hoặc lời thoại đầu tiên phải bắt đầu ở giây 0–2; camera mở bằng close hoặc move "push". Ghi mô tả hook vào trường "hook" của phim.
2) MỞ ĐẦU (act "open"). Cho thấy nhân vật chính là ai, họ MUỐN gì và vì sao điều đó quan trọng với họ. Gài sẵn 1–2 chi tiết nhỏ, vô hại (một vật, một câu nói, một thói quen) để làm nền cho cú ngoặt ở cuối — ghi vào "foreshadow". Kết phần mở đầu bằng một sự kiện khởi động (beat "incite") ép nhân vật phải hành động.
3) MÂU THUẪN & XUNG ĐỘT (act "develop"):
   • MÂU THUẪN: nhân vật muốn X nhưng bị cản bởi chính niềm tin / nỗi sợ / điểm yếu của mình (mâu thuẫn bên trong) VÀ bởi một người hoặc hoàn cảnh đối lập (mâu thuẫn bên ngoài). Tóm tắt vào trường "conflict".
   • XUNG ĐỘT LEO THANG: mỗi cảnh diễn biến phải khó hơn, rủi ro cao hơn cảnh trước; giữa phim có một cú đảo chiều; trước cao trào có khoảnh khắc tồi tệ nhất (beat "crisis") khi tưởng như hết hy vọng. Không lặp lại cùng một kiểu cảnh.
   • Cho các nhân vật đối đầu thật sự: mong muốn trái nhau, thoại có sức nặng, camera cắt qua lại giữa họ.
4) HÀI HƯỚC: ít nhất ${humor} tình huống gây cười rõ rệt, rải đều suốt phim (không dồn một chỗ). Dùng nhiều kiểu: hài hình thể (tận dụng clip chuyển động của thư viện), hài đối thoại (hiểu lầm, đáp lạc đề, cãi nhau vô lý), hài tình huống (kết quả ngược kỳ vọng), hài lặp lại rồi phá vỡ (running gag). Gag phải bắt nguồn từ tính cách nhân vật và KHÔNG được làm mất căng thẳng của xung đột. Liệt kê từng gag ngắn gọn vào mảng "gags" của cảnh đó (cảnh hài chính dùng beat "comedy").
5) KẾT THÚC (act "end"): cao trào (beat "climax") giải quyết xung đột bằng LỰA CHỌN của nhân vật, không phải may mắn. Sau đó là CÚ NGOẶT KẾT (beat "twist") THẬT SỰ BẤT NGỜ — người xem không đoán nổi, nhưng nhìn lại thì hợp lý vì đã được gài từ đầu (ghi "foreshadow" ở cảnh gài và "payoff" ở cảnh bật lên). Nếu truyện gốc đã có kết / cú ngoặt riêng thì giữ và gài nó cho hợp lý, chỉ tự nghĩ cú ngoặt mới khi truyện chưa có. Cấm các cú ngoặt sáo mòn ("tất cả chỉ là giấc mơ", "hóa ra là tưởng tượng", nhân vật bỗng có phép thuật vô cớ). Ghi cú ngoặt vào trường "twist". Cuối cùng là một hình ảnh hoặc câu thoại cuối (beat "resolve") để lại dư âm.
6) Ý NGHĨA & GIÁ TRỊ: phim phải có một thông điệp nhân văn rõ ràng (1 câu, ghi vào "theme"), thể hiện qua hành động và lựa chọn của nhân vật chứ không giảng đạo bằng thoại. Nhân vật chính phải thay đổi từ đầu đến cuối. Câu thoại / hình ảnh cuối phim phải chạm cảm xúc và khiến người xem nghĩ lại về cả câu chuyện.
7) TỰ KIỂM TRA trước khi trả lời: có hook ở giây 0–5? có mâu thuẫn và xung đột leo thang? có ≥ ${humor} gag? cú ngoặt có bất ngờ mà vẫn có gài từ trước? thông điệp có rõ? Nếu thiếu mục nào, sửa lại rồi mới trả.
- Nhạc / âm thanh: nhạc căng ở xung đột, nhẹ hoặc ấm ở phần kết; dùng hiệu ứng để nhấn các khoảnh khắc hook, crisis, twist (chỉ dùng mục có trong danh sách).`;
}

/** Prompt gửi cho AI (dán vào Claude / ChatGPT, hoặc gửi qua API).
 *  mode 'film' → kịch bản PHIM HOÀN CHỈNH (hook, mâu thuẫn, xung đột, hài, kết bất ngờ, thông điệp); mặc định 'scenes' như cũ. */
/* Phân vai: truyện có bao nhiêu nhân vật có tên / có thoại thì phải có bấy nhiêu vai khác nhau trong JSON (lấy từ thư viện). */
const CAST_RULE = `- PHÂN VAI (truyện có NHIỀU nhân vật): đọc kỹ toàn bộ ý tưởng và liệt kê MỌI cái tên / vai trong truyện — MỖI TÊN LÀ MỘT NHÂN VẬT RIÊNG, kể cả vai phụ, vai ít thoại. Với mỗi tên, chọn MỘT nhân vật khác nhau trong DANH SÁCH NHÂN VẬT (danh sách chỉ có id và tên, nên ưu tiên nhân vật CÓ trong DANH SÁCH BIỂU CẢM vì diễn xuất được nhiều nét mặt, rồi mới hợp tên / giới tính; giới tính suy từ đại từ trong truyện như "cô ấy", "anh ấy"; một từ xưng hô viết hoa như "Anh", "Chị", "Em" có thể là TÊN RIÊNG của một nhân vật, đừng hiểu nhầm là đại từ) và giữ nguyên phân vai đó ở mọi cảnh. KHÔNG gộp hai tên thành một, KHÔNG đổi vai giữa chừng, KHÔNG bỏ vai nào chỉ vì cảnh đông người; mỗi nhân vật của truyện phải xuất hiện trong ít nhất một cảnh và có việc để làm (thoại, phản ứng, hành động). Cảnh đông người thì xếp vòng cung quay vào người đang nói, camera chuyển theo từng người nói. Ghi bảng phân vai đầy đủ vào "note" của cảnh đầu tiên (vd "Mai → Cô Mai; Hùng → Hero; Lan → …"). Chỉ khi thư viện có ÍT nhân vật hơn số tên trong truyện mới được cho một nhân vật thư viện đóng hai tên, và chỉ cho những vai không bao giờ xuất hiện chung một cảnh; phải ghi rõ vào "note" cảnh đầu những cặp tên dùng chung.
`;

/* Chuyển thể: AI phải làm việc như biên kịch chuyển thể truyện → phim có thoại, không phải đạo diễn chỉ lia máy. */
const ADAPT_RULE = `- CHUYỂN THỂ — bạn là BIÊN KỊCH đang chuyển thể một câu chuyện thành phim, KHÔNG phải người chỉ chọn góc máy. Phim phải có THOẠI, NỘI DUNG và BIỂU CẢM; người xem chưa đọc truyện vẫn hiểu ai đang làm gì và vì sao.
  • PHỦ KÍN CỐT TRUYỆN. Trước khi viết, tự liệt kê MỌI sự kiện, thông tin, mối quan hệ, mốc thời gian và chi tiết quan trọng trong Ý TƯỞNG theo đúng thứ tự. Mỗi mục đó phải xuất hiện trong phim (thoại, hành động hoặc hình ảnh). KHÔNG được bỏ qua, nén thành một câu, hay nhảy cóc qua đoạn nào chỉ vì nó khó dựng. Đoạn càng khó dựng càng cần biên kịch nghĩ cách.
  • ĐOẠN KỂ / MIÊU TẢ / TÓM TẮT (không có thoại trong nguyên tác) PHẢI được dựng lại thành cảnh thật bằng một hoặc nhiều cách: (1) viết thoại giữa các nhân vật để họ tự nói ra điều đó; (2) độc thoại hoặc lời kể (voice-over) do một nhân vật đọc — đặt trong "speech" với "who" là người kể, kèm biểu cảm; (3) cảnh hồi tưởng / kể lại cho người khác nghe, có cả người nghe phản ứng bằng lời; (4) hành động có chủ đích kèm một câu thoại nói rõ ý nghĩa. Chỉ dùng "subtitles" cho mốc thời gian / địa điểm, không dùng để thay cho cả đoạn truyện.
  • ĐẮP THỊT, BỔ SUNG PHẦN KHUẤT. Truyện nói kết quả mà không nói quá trình thì hãy sáng tạo quá trình: cuộc trò chuyện dẫn tới quyết định, lý do ẩn sau hành động, suy nghĩ của nhân vật, chuyện xảy ra ngoài khung hình giữa hai sự kiện, phản ứng của người xung quanh. Chi tiết thêm vào phải KHỚP với nhân vật, bối cảnh và không mâu thuẫn hay thay đổi kết cục của truyện gốc; mục đích là để mọi diễn biến có nguyên nhân – kết quả rõ ràng, không còn chỗ khiến người xem phải hỏi "họ đang làm gì, tại sao lại như vậy?".
  • MẬT ĐỘ THOẠI. Mỗi cảnh phải CÓ NỘI DUNG: ít nhất 2–4 câu thoại hoặc lời kể có ý nghĩa (cảnh nhiều thông tin thì nhiều hơn); cảnh dài ≥ 8 giây mà không có lời nào là KHÔNG ĐẠT. Thoại phải mang thông tin, cảm xúc hoặc đẩy mâu thuẫn, không phải chào hỏi vòng vo, và mỗi nhân vật nói theo giọng riêng. Thoại đủ để diễn đạt trọn ý (khoảng 8–25 từ mỗi câu, được phép dài hơn khi kể chuyện).
  • CẢNH CÂM CHỈ LÀ GIA VỊ. Khoảng lặng chỉ được dùng ngắn (≤ 2–3 giây) ở khoảnh khắc cảm xúc then chốt, và phải gắn với nét mặt / hành động có nghĩa. Cấm các cảnh chỉ để lia máy qua lại, cận rồi trung rồi cận giữa các nhân vật mà không ai nói gì và không có sự kiện nào xảy ra.
  • KIỂM TRA NHƯ NGƯỜI CHƯA ĐỌC TRUYỆN. Mỗi cảnh phải trả lời được: ai đang ở đâu, đang muốn gì, vừa xảy ra chuyện gì, vì sao cảnh này nằm ở đây. Ghi câu trả lời đó vào "note".
`;

/* Dàn cảnh: khung hình "ăn gian" khi thiếu clip · vị trí + hướng nhìn · không để T-pose. Khung hình theo Studio: medium ≈ từ đầu tới thắt lưng, close ≈ từ vai trở lên, xclose ≈ riêng khuôn mặt. rot theo three.js: hướng nhìn = (sin rot, cos rot) trên mặt (x, z). */
const STAGE_RULE = `- DÀN CẢNH — làm đủ cả khi thư viện thiếu clip:
  • THIẾU CLIP TƯ THẾ (ngồi, nằm, ngồi xe, đứng sau quầy, cúi xuống…) — KHÔNG ĐƯỢC "đóng giả" bằng clip đứng / đi bộ rồi quay toàn cảnh: người xem nhìn là thấy nhân vật đứng giữa lớp trong khi truyện nói đang ngồi cùng bàn. Cách làm đúng: ĐẶT HAI NGƯỜI SÁT NHAU (cách ~0,6–0,9 m, vai kề vai hoặc chéo nhẹ như đang ngồi chung bàn / chung ghế) và chỉ quay phần trên cơ thể: ai nói thì camera nhắm vào đúng người đó (medium, góc quarterL / quarterR hoặc profile), người kia là phản ứng (medium, biểu cảm) hoặc nằm một phần trong khung kiểu qua vai (back). TUYỆT ĐỐI KHÔNG dùng wide, không để thấy chân hay sàn trong lúc tư thế đó đang diễn ra; xclose cho khoảnh khắc cảm xúc. Nhân vật giữ clip thở / đứng yên (được che bởi khung hình). Tư thế được "nói" ra bằng bối cảnh (nền lớp học), lời thoại hoặc "note" (vd "Mai và Hùng ngồi cùng bàn cuối lớp"). Chỉ cho phép wide ở đúng cảnh nhân vật làm một hành động mà clip thư viện thể hiện được.
  • VỊ TRÍ & HƯỚNG NHÌN. rot: 0 = nhìn +z, 90 = nhìn +x, −90 = nhìn −x, 180 = nhìn −z; để A nhìn về B thì rot(A) = atan2(xB − xA, zB − zA) tính bằng độ. Hai người đang nói chuyện / đối đầu phải ĐỐI DIỆN nhau (cách 1–1,8 m), không đứng ngang hàng cùng quay một hướng; vd A (x −0.7, z 0, rot 90) và B (x 0.7, z 0, rot −90), có thể lệch chéo nhẹ ±10–20° cho tự nhiên. Nhóm 3 người trở lên xếp vòng cung quay vào nhau hoặc vào người đang nói. Người nghe luôn quay về người nói. Nhân vật đi về hướng nào thì rot theo hướng đó. Đừng để hai nhân vật chồng lên nhau (cách tối thiểu 0,6 m).
  • KHÔNG T-POSE. MỖI nhân vật trong cảnh (kể cả người chỉ đứng nghe) phải có một clip nền đứng yên / thở / chờ (tìm trong DANH SÁCH CLIP theo tên đứng, thở, idle, nghỉ, chờ, stand): start 0, loop true, dur bằng cả cảnh; sau mỗi hành động không lặp thì nối lại clip nền đó, đừng để nhân vật đơ ở tư thế cuối. Nếu thư viện không có clip đứng yên: tự thiết kế một clip thở nhẹ (lặp) nếu được phép tự tạo hành động, còn không thì dùng clip tĩnh nhất và ghi "THIẾU clip đứng yên" vào "note" của cảnh đầu tiên.
  • CẢM XÚC khi nhân vật không có biểu cảm trong danh sách: thể hiện bằng clip phù hợp + cỡ cảnh (xclose + fov nhỏ + push khi xúc động, low khi uy quyền…) + giọng thoại, thay vì để mọi cảnh quay giống nhau.`;

const EXPR_RULE = `- BIỂU CẢM ("expressions"): các nhân vật có trong DANH SÁCH BIỂU CẢM bên dưới có nhiều nét mặt — hãy DÙNG NHIỀU, đừng để mặt đơ. Mỗi câu thoại quan trọng: một biểu cảm cho NGƯỜI NÓI hợp cảm xúc câu đó, và một biểu cảm PHẢN ỨNG cho người nghe (ngạc nhiên, nghi ngờ, buồn, bật cười…) ngay khi họ nghe xong. Mỗi nhân vật có thoại nên có từ 3 khối biểu cảm trở lên trong cảnh dài ≥ 8 giây, đổi nét mặt theo diễn biến cảm xúc (vd bình thường → bối rối → bật khóc); không để một nhân vật giữ mặt trung tính quá ~3 giây khi đang trong cuộc trò chuyện. Mỗi khối thường 1–3 giây (giữ lâu hơn khi cảm xúc kéo dài), bắt đầu gần lúc câu thoại / sự kiện gây ra cảm xúc. Khi camera đang cận / xclose vào ai thì người đó càng phải có biểu cảm rõ. CHỈ ĐƯỢC CHỌN biểu cảm CÓ SẴN trong danh sách CỦA NHÂN VẬT ĐÓ (đúng id hoặc đúng tên, ref "who" như ở actions); TUYỆT ĐỐI KHÔNG tự đặt tên hay sáng tạo biểu cảm mới. Với mỗi cảm xúc cần diễn, đọc tên cả danh sách rồi chọn biểu cảm GẦN NGHĨA NHẤT (vd lo lắng → biểu cảm có chữ lo lắng / buồn; ngạc nhiên → biểu cảm ngạc nhiên; bật cười → cười / vui). Không có mục nào gần nghĩa thì dùng "Bình thường" hoặc bỏ trống khối đó, đừng bịa. Các khối của cùng một nhân vật không chồng giờ; sau khối cuối biểu cảm được giữ nguyên tới khối kế tiếp. Nhép miệng theo giọng đọc và nháy mắt do Studio tự làm — không cần ghi. Nhân vật không có trong danh sách biểu cảm thì không viết khối biểu cảm cho nó.`;

export function buildPrompt(brief, cat, { scenes = 3, total = 0, lang = 'vi', maxAnims = 250, maxAudio = 60, maxBgs = 120, animFilter = '', mode = 'scenes', genre = '', humor = 3, theme = '', creative = 'off' } = {}) {
  const L = (arr, f) => arr.length ? arr.map(f).join('\n') : '(trống)';
  const cre = AK.CREATIVE.includes(creative) ? creative : 'off';
  /* Chế độ tự sáng tạo toàn bộ: chỉ đưa các hành động tự tạo trước đó (để dùng lại), không đưa clip thư viện. */
  const pool = cre === 'full' ? cat.anims.filter(a => a.gen) : cat.anims;
  const filtered = filterClips(pool, animFilter), anims = filtered.slice(0, maxAnims), audio = cat.audio.slice(0, maxAudio), bgs = [...(cat.bgs || [])].sort((p, q) => (q.kind === 'pano') - (p.kind === 'pano')).slice(0, maxBgs);
  /* Có thẻ @nhân vật → chỉ đưa những nhân vật đó cho AI (prompt ngắn hơn, AI không chọn lung tung). Không có thẻ → đưa cả thư viện như cũ. */
  const tagged = findMentions(brief, cat), chars = tagged.length ? tagged : cat.chars;
  brief = tagged.length ? stripMentions(brief, cat) : brief;
  const withEx = chars.filter(c => c.exprs && c.exprs.length), hasEx = withEx.length > 0;
  const film = mode === 'film', plan = filmPlan(scenes, AUTO_MAX_SCENES), hum = Math.min(AUTO_MAX_HUMOR, Math.max(1, Math.round(+humor) || 3));
  const head = film
    ? 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy chuyển thể và phát triển ý tưởng dưới đây thành MỘT BỘ PHIM HOÀN CHỈNH (có mở đầu, diễn biến, kết thúc), TÔN TRỌNG cốt truyện, nhân vật và kết cục có sẵn dưới dạng KỊCH BẢN JSON để nạp vào phần mềm Film Studio.'
    : 'Bạn là đạo diễn phim hoạt hình 3D. Hãy chuyển ý tưởng dưới đây thành KỊCH BẢN JSON để nạp vào phần mềm Film Studio.';
  const first = film ? filmRules({ plan, humor: hum, genre, theme, total }) : `- Tạo khoảng ${scenes} cảnh${total ? `, tổng thời lượng khoảng ${total} giây` : ''}. Mỗi cảnh 3–20 giây.`;
  return `${head}

Ý TƯỞNG:
${String(brief).trim()}

YÊU CẦU:
${first}
- Chỉ dùng id / tên có trong các DANH SÁCH bên dưới. Không bịa.${cre !== 'off' ? ' (Riêng "clip" của hành động có thể là id của một mục bạn tự định nghĩa trong "customActions".)' : ''}${tagged.length ? '\n- Chỉ dùng nhân vật được gắn thẻ @ trong ý tưởng, không thêm nhân vật khác.' : ''} Nếu không có mục phù hợp thì bỏ mục đó, đừng đặt tên khác.
- "ref" là nhãn ngắn do bạn đặt (A, B, C…) để nối nhân vật với hành động, camera, lời thoại trong CÙNG một cảnh.
- Thời gian (start, dur) tính bằng giây, bắt đầu từ 0 trong từng cảnh. x, z là vị trí trên sàn (mét, khoảng −3…3); nhân vật nhìn về phía +z; rot là độ xoay quanh trục dọc (độ).
- TÊN LÀ MANH MỐI DUY NHẤT: bạn không nhìn thấy nhân vật, nền, clip hay hiệu ứng, nên hãy SUY LUẬN ngữ cảnh và nội dung của từng mục từ chính TÊN của nó. Tên có thể viết dính liền không dấu cách hoặc không dấu (vd "lophocbanngayngapnanganime" = lớp học ban ngày ngập nắng, anime; "phongngumauhong" = phòng ngủ màu hồng) — hãy tách từ để hiểu rồi chọn mục khớp nhất với bối cảnh, thời điểm, không khí của cảnh.
- Nền cảnh: ƯU TIÊN TUYỆT ĐỐI nền loại "pano" (ảnh 360°) trong DANH SÁCH NỀN — điền id vào "bgm" của MỌI cảnh có pano phù hợp bối cảnh (cùng địa điểm thì dùng lại cùng id; địa điểm khác thì chọn pano khác hợp hơn). Chỉ khi KHÔNG có pano nào hợp bối cảnh mới dùng nền "img" / "video", và chỉ khi không có gì phù hợp mới bỏ "bgm" và đặt màu "bg". Độ thu phóng của nền 360° do Studio tự đặt cố định, KHÔNG cần ghi; hãy tạo chuyển động bằng camera (move, orb, fov) thay vì đổi nền.
- CAMERA — phục vụ NỘI DUNG và phải dễ nhìn:
  • AI NÓI THÌ CAMERA Ở NGƯỜI ĐÓ. Mỗi khi người nói đổi, khối camera chuyển "target" sang người vừa nói và LUÔN dùng TRUNG CẢNH ("shot": "medium", từ hông / ngực trở lên); chèn khối ngắn 1–2 giây cũng bằng trung cảnh vào người nghe khi họ có phản ứng. Cùng một người nói liên tục thì KHÔNG cắt, hãy dùng "move" để máy có chuyển động. Mỗi cảnh có bao nhiêu khối camera tuỳ số lượt nói, mỗi khối ≥ 2 giây và bao trọn câu thoại.
  • HẠN CHẾ TOÀN CẢNH. Cỡ cảnh MẶC ĐỊNH và chủ đạo (≥ 80% số khối camera) là "medium" vào người đang nói; "close" / "xclose" chỉ dùng rất ít, ở đúng khoảnh khắc cảm xúc cao nhất. "wide" chỉ dùng tối đa một lần cho mỗi ~5 cảnh, chỉ để giới thiệu địa điểm hoặc khi MỌI nhân vật đang làm đúng hành động mà clip thư viện thể hiện được; wide lộ ngay các tư thế giả (đứng thay cho ngồi, đi bộ thay cho chạy).
  • CHUYỂN ĐỘNG CHỐNG NHÀM: hầu như khối nào cũng có "move" (push khi căng thẳng / xúc động, pull khi lộ thông tin hoặc bỏ đi, orbL / orbR khi đối đầu hoặc bí mật, truckL / truckR khi hai người nói chuyện, up / down khi uy quyền hay nhỏ bé, vertigo cho cú sốc) và "shake" hợp tâm trạng (handheld khi hồi hộp / hành động, drift hoặc sway khi mơ màng). "amount" nhỏ (0.4–0.8) cho cảnh nhẹ, lớn (1–1.5) cho cảnh mạnh. Hai khối liền nhau nên khác cỡ cảnh HOẶC góc, cả phim đừng lặp mãi một kiểu.
  • HIỆU ỨNG (fx): mỗi cảnh nên có ít nhất một hiệu ứng trong DANH SÁCH HIỆU ỨNG hợp không khí (ánh sáng, bụi, mờ viền, rung, chuyển cảnh…), đặt đúng lúc cảm xúc lên cao; đừng phủ kín suốt cảnh nếu hiệu ứng mạnh.
  Camera luôn bám vào "target" nên KHÔNG cần tọa độ. Ngoài "shot" (cỡ cảnh) còn có:
  • "angle" — góc nhìn quanh nhân vật: eye (ngang mắt, thẳng mặt), low (thấp nhìn lên), high (cao nhìn xuống), quarterL / quarterR (chéo 3/4), profileL / profileR (nhìn ngang, nghiêng mặt), backL / backR (từ sau lưng chếch), back (sau lưng). Có thể thay bằng số: "yaw" (−180…180, 0 = thẳng mặt), "height" (−1 thấp … +1 cao).
  • "fov" — ống kính 15–90 (mặc định 35): 20–28 = tele, nén cảnh, thân mật; 60–80 = góc rộng, méo, kịch tính / hỗn loạn.
  • "amount" (0–2) — độ mạnh của "move".
  Gợi ý: thoại hai người → xen kẽ quarterL / quarterR (cảnh – phản cảnh); nhân vật mạnh / đe dọa → low; nhỏ bé / bị đè nén → high; bỏ đi, hồi hộp, bí ẩn → back hoặc backL / backR; tâm sự → profile; hỗn loạn / hành động → fov rộng + handheld; khoảnh khắc cảm xúc → xclose + fov nhỏ + push; mở cảnh → wide + move chậm (orbL / pull / up).
${ADAPT_RULE}${CAST_RULE}${STAGE_RULE}
- Lời thoại viết bằng ngôn ngữ "${lang}", tự nhiên, đủ ý; mỗi câu một khối speech, các câu cách nhau đủ thời gian đọc (~0,08 giây mỗi ký tự).
- PHỤ ĐỀ: mỗi câu trong "speech" Studio tự hiện thành phụ đề (tên người nói + lời thoại) nên KHÔNG chép lại vào "subtitles". Chỉ dùng "subtitles" cho chú thích / lời dẫn truyện / địa điểm – thời gian không có giọng đọc: ngắn (≤ 60 ký tự), không chồng giờ với nhau.${hasEx ? '\n' + EXPR_RULE : ''}
- Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

${cre !== 'off' ? AK.actionGuide(cre) + '\n\n' : ''}MẪU JSON:
${(film ? FILM_SCHEMA : SCHEMA).replace('<id hoặc tên trong DANH SÁCH CLIP>', cre === 'off' ? '<id hoặc tên trong DANH SÁCH CLIP>' : '<id trong DANH SÁCH CLIP hoặc id trong customActions>').replace(hasEx ? /$^/ : EXPR_LINE, '')}

DANH SÁCH NHÂN VẬT${tagged.length ? ' ĐƯỢC CHỈ ĐỊNH' : ''} (id | tên):
${L(chars, c => c.id + ' | ' + c.name)}

${hasEx ? `DANH SÁCH BIỂU CẢM — theo từng nhân vật (id | tên); chỉ dùng biểu cảm của ĐÚNG nhân vật đó:\n${withEx.map(c => '• ' + c.id + ' (' + c.name + '): ' + c.exprs.map(e => e.id + ' | ' + e.name).join(' ; ')).join('\n')}\n\n` : ''}DANH SÁCH CLIP ANIMATION${cre === 'full' ? ' ĐÃ TỰ TẠO TRƯỚC ĐÓ (dùng lại được)' : ''} (id | tên | giây):
${L(anims, a => a.id + ' | ' + a.name + ' | ' + a.dur)}${parseClipFilter(animFilter).length ? `\n(Đã lọc theo từ khóa “${String(animFilter).trim().replace(/\s*\n\s*/g, ', ')}”: ${filtered.length}/${pool.length} clip${filtered.length > anims.length ? `, còn ${filtered.length - anims.length} clip nữa không liệt kê` : ''})` : pool.length > anims.length ? `\n(… còn ${pool.length - anims.length} clip nữa, không liệt kê)` : ''}

DANH SÁCH HIỆU ỨNG (id | tên | loại):
${L(cat.fx, f => f.id + ' | ' + f.name + ' | ' + f.kind)}

DANH SÁCH NỀN (id | tên | loại):
${L(bgs, b => b.id + ' | ' + b.name + ' | ' + b.kind)}${(cat.bgs || []).length > bgs.length ? `\n(… còn ${cat.bgs.length - bgs.length} nền nữa, không liệt kê)` : ''}

DANH SÁCH ÂM THANH (id | tên | giây):
${L(audio, a => a.id + ' | ' + a.name + ' | ' + a.dur)}`;
}

/** Lấy JSON từ câu trả lời của AI (có thể kèm ```json … ``` hoặc chữ thừa). */
export function extractJSON(text) {
  let s = String(text ?? '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Không tìm thấy JSON trong nội dung đã dán.');
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); }
  catch (e) {
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); }   // bỏ dấu phẩy thừa
    catch { throw new Error('JSON sai cú pháp: ' + e.message); }
  }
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

/**
 * Chuẩn hóa kịch bản AI thành cảnh Studio.
 * ctx: { uid, CAMD, fxDefaults(id), fxDur(id, sceneDur, start), estDur(text, rate), lang, spacing, subs (false = không tạo phụ đề), subOpts() → {nm, anim}, dlgDefaults() }
 * Trả { title, scenes, warnings, film, genClips, exprCount, subCount }.
 */
export function normalize(raw, cat, ctx) {
  const W = [], { uid } = ctx;
  const exprOf = new Map();   // id nhân vật trong cảnh → biểu cảm của nó
  let exprCount = 0, subCount = 0;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.scenes) ? raw.scenes : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  const scenes = [];

  /* ✨ Hành động tự sáng tạo: customActions (cùng cấp với scenes, hoặc trong từng cảnh, hoặc viết thẳng trong action.custom).
     Mỗi mục được chuẩn hóa (kẹp góc, bỏ tham số lạ) và nhận id cuối 'gen:<slug>' không đụng clip thư viện / hành động đã có trong dự án. */
  const gen = { defs: [], byId: new Map(), alias: new Map() };
  const sig = d => JSON.stringify({ ...d, id: '' }), existing = ctx.genExisting || {};
  const addGen = (rd, idx) => {
    let r;
    try { r = AK.sanitizeAction(rd, idx); } catch (e) { W.push('Hành động tự tạo: ' + e.message); return null; }
    W.push(...r.warnings);
    const def = r.def, base = def.id;
    let id = 'gen:' + base, n = 1;
    while ((existing[id] && sig(existing[id]) !== sig(def)) || (gen.byId.has(id) && sig(gen.byId.get(id).def) !== sig(def)) || cat.anims.some(x => x.id === id)) id = 'gen:' + base + '-' + (++n);
    def.id = id;
    let e = gen.byId.get(id);
    if (!e) { e = { id, name: def.name, dur: def.dur, loop: def.loop, gen: true, def }; gen.byId.set(id, e); gen.defs.push(def); }
    for (const k of [rd && rd.id, base, id, fold(def.name)]) if (k !== undefined && k !== null && k !== '') gen.alias.set(String(k), id);
    return e;
  };
  const rawTop = raw && !Array.isArray(raw) ? (raw.customActions || raw.newActions || raw.custom_actions) : null;
  if (Array.isArray(rawTop)) {
    if (rawTop.length > AK.MAX_ACTIONS) W.push('customActions: chỉ nhận ' + AK.MAX_ACTIONS + ' hành động đầu (có ' + rawTop.length + ').');
    rawTop.slice(0, AK.MAX_ACTIONS).forEach(addGen);
  }
  const genEntry = key => { const id = gen.alias.get(String(key ?? '')) || gen.alias.get(fold(key)); return id ? gen.byId.get(id) : null; };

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
          s.bgt = m.kind === 'video' ? 'vid' : m.kind === 'pano' ? 'pano' : 'img'; s.bgm = m.id; s.bgfit = 'cover';
          if (s.bgt === 'pano') { const pz = ctx.panoZoom || PANO_ZOOM; s.env = { ...(s.env || { preset: 'sky' }), plock: true, [pz.key]: r2(clampN(num(pz.value, PANO_ZOOM.value), pz.min ?? PANO_ZOOM.min, pz.max ?? PANO_ZOOM.max)) }; }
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

    if (Array.isArray(rs.customActions)) rs.customActions.slice(0, AK.MAX_ACTIONS).forEach(addGen);
    for (const a of rs.actions || []) {
      const c = ch(a.who);
      const an = a.custom && typeof a.custom === 'object' ? addGen({ name: a.clip, ...a.custom }) : (genEntry(a.clip) || findBy(cat.anims, a.clip));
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
      const pre = ANGLES[cm.angle] || {};   // góc có tên → yaw / hgt; số yaw / height ghi đè nếu có
      camItems.push({ id: uid(), type: 'cam', ...ctx.CAMD, target: c.id, shot: SHOTS.includes(cm.shot) ? cm.shot : 'medium', mv: MOVES.includes(cm.move) ? cm.move : 'none', fxk: CAMSHAKE.includes(cm.shake) ? cm.shake : 'none', start: st, dur,
        yaw: r2(clampN(num(cm.yaw, pre.yaw ?? 0), -180, 180)), hgt: r2(clampN(num(cm.height ?? cm.hgt, pre.hgt ?? 0), -1, 1)), fov: r2(clampN(num(cm.fov, (ctx.CAMD && ctx.CAMD.fov) || 35), 15, 90)), mva: r2(clampN(num(cm.amount, (ctx.CAMD && ctx.CAMD.mva) ?? 1), 0, 2)) });
      prevEnd = st + dur; bump(st, dur);
    }
    if (camItems.length) track(camItems);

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
    const mkSub = (c, text, st, dur, from) => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_DEF), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true,
      who: c ? c.name : '', nm: SO.nm !== false, anim: SO.anim || 'none', animd: .35, text, lang: ctx.lang || 'vi', voice: '', start: st, dur, ...(from ? { from } : {}) });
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

    for (const au of rs.audio || []) {
      const m = findBy(cat.audio, au.id || au.name);
      if (!m) { W.push(tag + 'không tìm thấy âm thanh “' + (au.id || au.name) + '” — đã bỏ.'); continue; }
      const st = Math.max(0, r2(num(au.start, 0))), want = num(au.dur, m.dur || 5), dur = Math.max(.5, r2(m.dur > 0 ? Math.min(want, m.dur) : want));
      track([{ id: uid(), type: 'aud', media: m.id, name: m.name, vol: Math.min(1, Math.max(0, num(au.vol, .8))), start: st, dur }]); bump(st, dur);
    }

    s.duration = Math.min(MAX_SCENE, Math.max(1, Math.ceil(Math.max(num(rs.duration, 8), end))));
    if (!s.chars.length) W.push(tag + 'cảnh không có nhân vật hợp lệ nào.');
    if (BEATS[beat]) s.beat = beat;
    if (ACTS[act]) s.act = act;
    if (rs.note) s.note = String(rs.note).slice(0, 300);
    if (Array.isArray(rs.gags) && rs.gags.length) s.gags = rs.gags.map(g => String(g).slice(0, 200)).filter(Boolean);
    scenes.push(s);
  });
  const isFilm = !!(ctx.film || (raw && !Array.isArray(raw) && ['logline', 'theme', 'twist', 'hook', 'conflict'].some(k => raw[k])));
  let film = null;
  if (isFilm && raw && !Array.isArray(raw)) {
    const S = (v, n) => String(v ?? '').slice(0, n);
    film = { logline: S(raw.logline, 300), genre: S(raw.genre, 60), hook: S(raw.hook, 300), conflict: S(raw.conflict, 300), twist: S(raw.twist, 300), theme: S(raw.theme, 300) };
    W.push(...checkFilm(raw, { humor: ctx.humor ?? 3 }));
  }
  return { title: String((raw && raw.title) || '').slice(0, 80), scenes, warnings: W, film, genClips: gen.defs, exprCount, subCount };
}
