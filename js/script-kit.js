/* Kịch bản AI → cảnh Studio.
   Phần thuần (không đụng DOM / three) để kiểm thử bằng node: tests/script-kit.test.mjs.
   Luồng: buildPrompt() → AI trả JSON → extractJSON() → normalize() → mảng cảnh đúng định dạng Studio. */

export const SHOTS = ['medium', 'close', 'xclose'];   // không có toàn cảnh (wide): AI lỡ ghi wide → rơi về medium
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
  const learn = mode === 'lang', per = learn ? 30 : 9;   // học ngôn ngữ: mỗi cảnh = 3–5 câu, mỗi câu đọc 2 lần + khoảng nhắc lại ≈ 30 giây
  const minTotal = film ? 60 : learn ? 90 : 10, minScenes = film ? FILM_MIN : learn ? 3 : 1;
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
      "camera": [ { "target": "A", "shot": "medium|close|xclose", "fov": 35, "move": "none|push|pull|up|down|truckL|truckR|vertigo", "shake": "none|handheld|shake|sway|pulse|drift", "start": 0, "dur": 4 } ],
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
      "camera": [ { "target": "A", "shot": "medium|close|xclose", "fov": 35, "move": "none|push|pull|up|down|truckL|truckR|vertigo", "shake": "none|handheld|shake|sway|pulse|drift", "start": 0, "dur": 4 } ],
      "fx": [ { "fx": "<id trong DANH SÁCH HIỆU ỨNG>", "start": 0, "dur": 8, "intensity": 1 } ],
      "speech": [ { "who": "A", "text": "lời thoại", "start": 1 } ],
      "subtitles": [ { "who": "A", "text": "chú thích / lời dẫn không có giọng đọc (tùy chọn)", "start": 0, "dur": 3 } ],
      "expressions": [ { "who": "A", "expr": "<id hoặc tên trong DANH SÁCH BIỂU CẢM của nhân vật đó>", "start": 0, "dur": 3 } ],
      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]
    }
  ]
}`;

/* ---------- 📚 THỂ LOẠI: HỌC NGÔN NGỮ ----------
   Mỗi câu thoại được dựng thành một "khung học" nhiều lớp, mỗi lớp một màu + một vị trí cố định (dễ phân biệt, dễ tập trung):
     dưới màn hình : câu gốc (trắng, to) → cách đọc (vàng) → phiên âm romaji (xanh lơ) → nghĩa tiếng Anh (xanh lá) → nghĩa tiếng Việt (tím, tuỳ chọn)
     bảng phải     : 📐 cấu trúc câu (công thức + từng từ / trợ từ + vai trò)
     bảng trái     : 🔤 các loại chữ (kanji / hiragana / katakana — tiếng Nhật) hoặc chữ Hán mới (kèm pinyin + âm Hán Việt — tiếng Trung)
     huy hiệu giữa : 🔊 bình thường → 🐢 chậm → 🗣 nhắc lại (khoảng lặng cho người học đọc theo)
   Giọng đọc: mỗi câu đọc 2 lần (bình thường, rồi chậm). Mỗi cảnh mở bằng thẻ mục tiêu và kết bằng bảng từ vựng.
   Thêm ngôn ngữ mới = thêm một mục vào LEARN (name, label, native, secPerChar, script, scripts, levels, level{}, culture, check, tipsText, voices)
   + các trường riêng từng ngôn ngữ: romaji (false = không có lớp phiên âm), charKey, lettersTitle, not, roles, ex{}, rules{}, schema{}, ui{} — xem mục ja / zh bên dưới. */
export const KINDS = [['story', '🎬 Kịch bản / phim'], ['lang', '📚 Học ngôn ngữ']];
export const LEARN = {
  ja: {
    name: 'tiếng Nhật', label: '🇯🇵 Tiếng Nhật', native: '日本語', secPerChar: .14, script: /[\u3040-\u30ff\u4e00-\u9fff]/,
    scripts: [['kanji', '漢字 Kanji', /[\u4e00-\u9fff々]/], ['hira', 'ひらがな Hiragana', /[\u3041-\u309f]/], ['kata', 'カタカナ Katakana', /[\u30a0-\u30ff]/]],
    levels: [['N5', 'N5 — mới bắt đầu'], ['N4', 'N4 — sơ cấp'], ['N3', 'N3 — trung cấp'], ['N2', 'N2 — trung cao cấp'], ['N1', 'N1 — cao cấp']],
    level: {
      N5: 'JLPT N5 (~800 từ cơ bản): chỉ thể lịch sự です・ます; mẫu câu: は / が / を / に / で / の / も / と / へ, ～です, ～ます, ～ません, ～ましょう, ～ませんか, ～てください, ～たいです, ～がほしいです, ～が好きです, tính từ い / な, số đếm, giờ giấc, ngày tháng. Mỗi câu MỘT ý, ≤ ~15 ký tự. Chỉ dùng kanji N5 quen thuộc (私, 人, 日, 水, 学生, 先生, 今, 何…), còn lại viết hiragana. KHÔNG dùng kính ngữ phức tạp, thể điều kiện, bị động, sai khiến.',
      N4: 'JLPT N4 (~1500 từ): thể lịch sự là chính; thể て (～ている, ～てから, ～てもいいです, ～てはいけません), thể ない, thể từ điển (～ことができる, ～つもり), ～たら, ～ので, ～でしょう, so sánh, ～ようにする; thể thân mật chỉ giữa bạn bè. Câu ≤ ~25 ký tự; kanji N4 trở xuống.',
      N3: 'JLPT N3 (~3700 từ): thể thân mật và lịch sự đúng ngữ cảnh; bị động, sai khiến, ～ようだ / ～そうだ / ～らしい, ～ば, ～ても, ～ために, ～わけ, ～ことになる, kính ngữ cơ bản (いらっしゃる, 召し上がる, お～ください). Câu có thể có 2 mệnh đề.',
      N2: 'JLPT N2 (~6000 từ): văn nói tự nhiên của người bản xứ (ngắn gọn, rút gọn, ～ちゃう, ～んだ), kính ngữ / khiêm nhường đầy đủ trong tình huống công việc, từ ghép Hán Nhật, ～につき, ～に違いない, ～わけにはいかない.',
      N1: 'JLPT N1 (~10000 từ): tiếng Nhật tự nhiên không hạn chế ngữ pháp — thành ngữ, từ trang trọng, sắc thái ngầm, ～ざるを得ない, ～ともなると, cả văn nói đời thường lẫn công sở / báo chí.',
    },
    culture: 'Văn hóa: cúi chào (お辞儀) khi chào hỏi / cảm ơn / xin lỗi nếu có clip phù hợp; gọi nhau bằng họ + さん (trẻ em ちゃん / くん); ưu tiên tình huống thật như quán ăn, cửa hàng tiện lợi, ga tàu, văn phòng, trường học.',
    check: 'mọi từ / ngữ pháp đều nằm trong phạm vi trình độ?',
    tipsText: 'dùng dấu 、。？ để giọng đọc ngắt nhịp, kanji đúng chuẩn; KHÔNG viết romaji, tiếng Anh / Việt, ngoặc chú thích hay emoji vào "text"',
    voices: ['', 'edge:ja-JP-KeitaNeural'],   // '' = giọng mặc định của Studio cho ja (Nanami, nữ); luân phiên theo nhân vật
    romaji: true, charKey: 'kanji', lettersTitle: '🔤 CÁC LOẠI CHỮ',
    roles: 'topic | subject | object | verb | adjective | noun | pronoun | particle | adverb | copula | auxiliary | other',
    ex: { pattern: 'N1 は N2 です', en: 'N1 is N2', sym: 'N = danh từ, V = động từ, Adj = tính từ', goal: 'Ordering with ～をください', names: '田中 → Cô Mai; ケン → Hero' },
    rules: {
      reading: '"reading": cách đọc của cả câu bằng hiragana (phần không phải kanji giữ nguyên) — bắt buộc cho MỌI câu có kanji.',
      romaji: '"romaji": phiên âm Hepburn của cả câu.',
      chars: '"kanji": tối đa 3 chữ Hán MỚI / quan trọng trong câu, mỗi chữ { "k": chữ, "r": âm đọc (on / kun phù hợp trong câu), "en": nghĩa tiếng Anh }; câu không có kanji thì bỏ trống [].',
    },
    schema: { reading: '<cách đọc hiragana>', romaji: '<phiên âm>', chars: '"kanji": [ { "k": "<chữ Hán>", "r": "<âm đọc>", "en": "<nghĩa>" } ]', vocabReading: '<cách đọc>' },
    ui: { reading: 'Cách đọc (hiragana)', romaji: 'Phiên âm romaji', letters: '🔤 Loại chữ (kanji / hiragana / katakana) + chữ Hán mới' },
  },
  zh: {
    name: 'tiếng Trung', label: '🇨🇳 Tiếng Trung', native: '中文', secPerChar: .22, script: /[\u4e00-\u9fff]/, not: /[\u3040-\u30ff]/,   // not: có kana → là tiếng Nhật, không phải tiếng Trung
    scripts: [],   // tiếng Trung chỉ có một loại chữ → bảng trái chỉ hiện chữ Hán MỚI (kèm pinyin + âm Hán Việt)
    levels: [['HSK1', 'HSK 1 — mới bắt đầu'], ['HSK2', 'HSK 2 — sơ cấp'], ['HSK3', 'HSK 3 — sơ trung cấp'], ['HSK4', 'HSK 4 — trung cấp'], ['HSK5', 'HSK 5 — trung cao cấp'], ['HSK6', 'HSK 6 — cao cấp']],
    level: {
      HSK1: 'HSK 1 (~150 từ cơ bản): chỉ dùng từ và mẫu câu nhập môn — 我 / 你 / 他, 是, 有, 没有, 不, 吗, 呢, 的, 很, 也, 都, 在, 想, 要, 去, 来, 喜欢, 叫, 什么, 谁, 哪儿, 几, 多少钱, số đếm, giờ giấc, ngày tháng, lượng từ cơ bản (个, 口). Mỗi câu MỘT ý, ≤ ~10 chữ. KHÔNG dùng 把 / 被, bổ ngữ, câu phức, thành ngữ.',
      HSK2: 'HSK 2 (~300 từ): thêm 了 (hoàn thành), 过, 在 / 正在 + động từ, 要…了, 比, 一起, 还, 吧, 可以 / 会 / 能, 因为…所以…, 一下, 得 + bổ ngữ trạng thái đơn giản, 从…到…, 离, 给, hỏi đường cơ bản. Câu ≤ ~15 chữ; chưa dùng 把 / 被.',
      HSK3: 'HSK 3 (~600 từ): 把 cơ bản, 被, 虽然…但是…, 如果…就…, 一边…一边…, 越来越, 先…然后…, bổ ngữ kết quả (完 / 好 / 到 / 见) và bổ ngữ xu hướng (上来 / 下去), 才 / 就, 刚, 对…感兴趣, 为了, 或者 / 还是. Câu có thể có 2 mệnh đề, ≤ ~25 chữ.',
      HSK4: 'HSK 4 (~1200 từ): 把 / 被 thành thạo, 不但…而且…, 除了…以外, 只要…就…, 只有…才…, 即使…也…, 既然…就…, 尽管…还是…, 关于 / 对于, 难道, 其实 / 竟然, bổ ngữ khả năng (听得懂 / 看不见), 连…都…; văn nói tự nhiên và vài thành ngữ phổ biến.',
      HSK5: 'HSK 5 (~2500 từ): cả khẩu ngữ lẫn 书面语 tự nhiên, 与其…不如…, 无论…都…, 否则, 何况, 反而, 居然, 未必, 以至于, 即便, 难免, thành ngữ quen thuộc (四字成语), tình huống công việc (邮件, 会议, 谈判) và đời sống phức tạp hơn.',
      HSK6: 'HSK 6 (~5000 từ): tiếng Trung tự nhiên không hạn chế ngữ pháp — 成语, 书面语 / văn báo chí, 之所以…是因为…, 固然, 乃至, 以便, 何尝, 莫非, từ trang trọng, sắc thái ngầm; cả khẩu ngữ đời thường (儿化, 嘛, 呗) lẫn văn bản công sở.',
    },
    culture: 'Văn hóa: chào hỏi 你好 / 您好 (người lớn tuổi, cấp trên dùng 您); gọi nhau bằng họ + chức danh (王老师, 李经理) hoặc 小 / 老 + họ giữa người quen; ưu tiên tình huống thật ở Trung Quốc đại lục như quán ăn / quán trà sữa, chợ và siêu thị, thanh toán bằng WeChat Pay / Alipay, tàu điện ngầm và tàu cao tốc (高铁), trường học, văn phòng, bệnh viện; dùng 请 / 谢谢 / 不客气 / 麻烦你 đúng chỗ; giọng Phổ thông (普通话).',
    check: 'mọi từ / ngữ pháp đều nằm trong phạm vi trình độ HSK, và toàn bộ là chữ GIẢN THỂ?',
    tipsText: 'dùng chữ GIẢN THỂ (简体字) và dấu ，。？！ để giọng đọc ngắt nhịp; KHÔNG viết pinyin, tiếng Anh / Việt, ngoặc chú thích hay emoji vào "text"',
    voices: ['', 'edge:zh-CN-YunxiNeural'],   // '' = giọng mặc định của Studio cho zh (Xiaoxiao, nữ); luân phiên theo nhân vật
    romaji: false, charKey: 'hanzi', lettersTitle: '🔤 CHỮ HÁN MỚI',
    roles: 'subject | verb | object | noun | pronoun | adjective | adverb | measure | complement | preposition | conjunction | particle | other',
    ex: { pattern: 'N1 是 N2', en: 'N1 is N2', sym: 'N = danh từ, V = động từ, Adj = tính từ, M = lượng từ', goal: 'Ordering with 我要…', names: '王明 → Cô Mai; 小李 → Hero' },
    rules: {
      reading: '"reading": pinyin CÓ DẤU THANH của cả câu (vd "Nǐ hǎo, wǒ jiào Xiǎo Lǐ."), viết liền các âm tiết trong cùng một từ và tách giữa các từ, viết hoa chữ đầu câu / tên riêng, giữ dấu câu; biến điệu 不 / 一 ghi theo cách đọc thực tế như sách giáo khoa; thanh nhẹ không ghi dấu — bắt buộc cho MỌI câu.',
      chars: '"hanzi": tối đa 3 chữ Hán MỚI / quan trọng trong câu, mỗi chữ { "k": chữ, "r": pinyin có dấu thanh của chữ đó, "hv": âm Hán Việt (chữ thường, vd 学 → "học"; để "" nếu không có âm Hán Việt thông dụng), "en": nghĩa tiếng Anh }; câu không có chữ nào đáng chú ý thì bỏ trống [].',
    },
    schema: { reading: '<pinyin có dấu thanh>', chars: '"hanzi": [ { "k": "<chữ Hán>", "r": "<pinyin>", "hv": "<âm Hán Việt>", "en": "<nghĩa>" } ]', vocabReading: '<pinyin>' },
    ui: { reading: 'Pinyin (phiên âm có dấu thanh)', letters: '🔤 Chữ Hán mới (pinyin · âm Hán Việt · nghĩa)' },
  },
};
export const LEARN_TOPICS = [['', 'AI tự chọn theo ý tưởng'], ['chào hỏi và giới thiệu bản thân', 'Chào hỏi · giới thiệu bản thân'], ['mua sắm và hỏi giá', 'Mua sắm · hỏi giá'], ['gọi món ở nhà hàng, quán cà phê', 'Nhà hàng · quán cà phê'], ['hỏi đường và đi tàu điện', 'Hỏi đường · đi tàu'], ['trường học và bạn bè', 'Trường học · bạn bè'], ['công việc và văn phòng', 'Công việc · văn phòng'], ['gia đình và sinh hoạt hằng ngày', 'Gia đình · sinh hoạt'], ['du lịch, khách sạn, sân bay', 'Du lịch · khách sạn'], ['sức khỏe, đi bệnh viện', 'Sức khỏe · bệnh viện'], ['hẹn gặp, gọi điện thoại, nhắn tin', 'Hẹn gặp · điện thoại']];
export const learnCfg = l => LEARN[l && l.lang] || null;
export const LEARN_SLOW_RATES = ['0.5', '0.6', '0.7', '0.8'];

/* Bố cục các lớp của khung học (x, y theo % khung hình; size theo quy ước của khối phụ đề Studio). */
export const LAYER = {
  jp: { x: 50, y: 67, size: 46, color: '#ffffff', bold: true },
  reading: { x: 50, y: 74.5, size: 25, color: '#ffd54f' },
  romaji: { x: 50, y: 80.5, size: 23, color: '#4dd0e1' },
  en: { x: 50, y: 87, size: 27, color: '#a5d6a7' },
  vi: { x: 50, y: 93, size: 22, color: '#ce93d8' },
  struct: { x: 83, y: 36, size: 19, color: '#ffcc80' },
  letters: { x: 17, y: 36, size: 19, color: '#f48fb1' },
  badge: { x: 50, y: 6, size: 22, color: '#ffffff', bold: true },
  intro: { x: 50, y: 45, size: 40, color: '#ffffff', bold: true },
  recap: { x: 50, y: 50, size: 28, color: '#fff59d' },
};
export const BADGE = { normal: ['🔊 Bình thường', '#ffffff'], slow: ['🐢 Chậm', '#ffb74d'], repeat: ['🗣 Nhắc lại theo', '#69f0ae'] };

const S_ = v => String(v ?? '').replace(/\s*\n\s*/g, ' ').trim();

/* Các lớp chữ phía dưới của một câu thoại (chỉ những lớp người dùng bật và AI có trả về), theo thứ tự trên → dưới. */
export function learnLines(sp, learn, C) {
  const t = S_(sp && sp.text), r = S_(sp && (sp.reading ?? sp.kana ?? sp.pinyin)), ro = S_(sp && sp.romaji), en = S_(sp && (sp.en ?? sp.english)), vi = S_(sp && (sp.vi ?? sp.vietnamese ?? sp.meaning));
  const out = [];
  if (learn.reading !== false && r && r !== t) out.push(['reading', r]);
  if (learn.romaji && ro && !(C && C.romaji === false)) out.push(['romaji', ro]);
  if (learn.en !== false && en) out.push(['en', en]);
  if (learn.vi && vi) out.push(['vi', vi]);
  return out;
}
export function learnParts(sp) {
  return (Array.isArray(sp && sp.parts) ? sp.parts : []).map(p => ({ w: S_(p && (p.w ?? p.word ?? p.text)), role: S_(p && p.role) })).filter(p => p.w);
}
/* 📐 Bảng cấu trúc câu (bên phải). */
export function structBoard(sp, parts) {
  const pat = S_(sp && sp.pattern), pe = S_(sp && (sp.pattern_en ?? sp.patternEn));
  if (!pat && !parts.length) return '';
  const L = ['📐 CẤU TRÚC CÂU'];
  if (pat) L.push(pat); if (pe) L.push('= ' + pe);
  if (parts.length) { if (pat || pe) L.push('────────'); for (const p of parts.slice(0, 7)) L.push(p.w + (p.role ? ' — ' + p.role : '')); }
  return L.join('\n');
}
/* 🔤 Bảng các loại chữ (bên trái): nhóm theo loại chữ (tự phân tích từ câu gốc, ưu tiên theo từng từ AI đã tách) + chữ Hán mới. */
export function lettersBoard(sp, parts, C) {
  if (!C || !C.scripts) return '';
  const text = S_(sp && sp.text), words = parts.length ? parts.map(p => p.w) : (text.match(C.wordRe || /[\u4e00-\u9fff々]+|[\u3041-\u309f]+|[\u30a0-\u30ff]+/g) || []);
  const g = new Map(C.scripts.map(s => [s[0], []]));
  for (const w of words) { const s = C.scripts.find(x => x[2].test(w)); if (s && !g.get(s[0]).includes(w)) g.get(s[0]).push(w); }   // từ lẫn chữ Hán + kana (食べる) tính vào chữ Hán
  const L = [C.lettersTitle || '🔤 CÁC LOẠI CHỮ'];
  for (const s of C.scripts) { const a = g.get(s[0]); if (a.length) L.push(s[1] + ': ' + a.join(' · ')); }
  const src = sp && (sp[C.charKey || 'kanji'] ?? sp.kanji ?? sp.hanzi), kj = (Array.isArray(src) ? src : []).map(k => ({ k: S_(k && k.k), r: S_(k && k.r), hv: S_(k && k.hv), en: S_(k && k.en) })).filter(k => k.k).slice(0, 3);
  if (kj.length) { L.push('────────'); for (const k of kj) L.push(k.k + (k.r || k.hv ? ' (' + [k.r, k.hv].filter(Boolean).join(' · ') + ')' : '') + (k.en ? ' = ' + k.en : '')); }
  return L.length > 1 ? L.join('\n') : '';
}

function learnRule(learn, C) {
  const lvl = learn.level || C.levels[0][0], topic = String(learn.topic || '').trim(), slow = learn.slow !== false;
  const fl = [];
  if (learn.reading !== false) fl.push('  • ' + C.rules.reading);
  if (learn.romaji && C.rules.romaji) fl.push('  • ' + C.rules.romaji);
  if (learn.en !== false) fl.push('  • "en": nghĩa TIẾNG ANH tự nhiên của câu (dịch ý, không dịch từng từ; đúng sắc thái lịch sự / thân mật).');
  if (learn.vi) fl.push('  • "vi": nghĩa tiếng Việt tự nhiên của câu.');
  if (learn.struct !== false) fl.push(`  • CẤU TRÚC CÂU: "pattern" = công thức câu bằng ký hiệu ngắn (${C.ex.sym}; vd "${C.ex.pattern}"); "pattern_en" = nghĩa công thức bằng tiếng Anh (vd "${C.ex.en}"); "parts" = tách câu thành TỪNG TỪ / TRỢ TỪ theo đúng thứ tự trong câu, mỗi mục { "w": từ, "role": một trong ${C.roles} } (tối đa 7 mục; ghép lại phải đúng bằng câu gốc).`);
  if (learn.letters !== false) fl.push('  • ' + C.rules.chars);
  return `1) BÀI HỌC ${C.name.toUpperCase()} — bạn là GIÁO VIÊN ${C.name} kiêm biên kịch: mỗi cảnh là một mẩu hội thoại đời thường dạy đúng những gì người học trình độ ${lvl} cần. Người xem là người học, chưa chắc đã biết ${C.name}; video phải DỄ NHÌN, DỄ PHÂN BIỆT, DỄ TẬP TRUNG và DỄ NHỚ.
  • TRÌNH ĐỘ ${lvl} — ${C.level[lvl] || ''} Thoại vượt trình độ (từ khó, ngữ pháp cao hơn) là KHÔNG ĐẠT; dễ hơn một chút thì được.
  • Ý TƯỞNG bên dưới là CHỦ ĐỀ / TÌNH HUỐNG để dạy, không phải cốt truyện phải chuyển thể: tự dựng bối cảnh và hội thoại ngắn, tự nhiên, có thể xảy ra ngoài đời.${topic ? ` Chủ đề bắt buộc: ${topic}.` : ''}
  • MỖI CẢNH = MỘT BÀI NHỎ: (a) một tình huống rõ ràng (ai, ở đâu, cần gì); (b) 3–5 câu thoại luân phiên giữa các nhân vật để người học nghe được cả hai phía — Studio đọc MỖI câu ${slow ? 'hai lần (bình thường rồi chậm) ' : ''}và hiện khung học, nên câu phải NGẮN, mỗi câu MỘT ý; (c) 2–4 CỤM TRỌNG TÂM (từ mới / mẫu câu) nằm trong thoại — ghi vào "vocab"; (d) "goal": mục tiêu của bài bằng tiếng Anh, ≤ 60 ký tự (vd "${C.ex.goal}"); (e) "grammar": giải thích mẫu ngữ pháp chính bằng tiếng Anh, 1–2 câu kèm ví dụ.
  • LẶP LẠI ĐỂ NHỚ: mỗi cảnh có ≥ 1 cụm trọng tâm xuất hiện ≥ 2 lần (người khác nhắc lại hoặc dùng ở câu sau); cảnh sau dùng lại cụm đã học ở cảnh trước. Cảnh đầu dễ nhất, các cảnh sau khó dần (từ mới, độ dài câu).
  • LỜI THOẠI ("speech[].text") viết 100% bằng ${C.name} (${C.native}), như người bản xứ nói; ${C.tipsText}. Giọng đọc (TTS) đọc NGUYÊN chuỗi "text" nên không được lẫn gì khác vào đó. Giữ nhất quán mức lịch sự giữa cùng một cặp nhân vật.
  • MỖI CÂU THOẠI kèm các trường sau để Studio dựng khung học (đừng bỏ trường nào được yêu cầu):
${fl.join('\n')}
  • "vocab": 2–4 mục { "word", "reading", "en"${learn.vi ? ', "vi"' : ''} } đúng các cụm trọng tâm của cảnh đó (không đưa từ không xuất hiện trong thoại).
  • ${C.culture}
  • Đặt cho mỗi vai một tên ${C.name} ngắn dùng trong thoại; ghi bảng "tên trong thoại → nhân vật thư viện" vào "note" cảnh đầu (vd "${C.ex.names}").
`;
}
const LEARN_CAST = `2) PHÂN VAI: chọn các nhân vật KHÁC NHAU trong DANH SÁCH NHÂN VẬT (ưu tiên nhân vật CÓ trong DANH SÁCH BIỂU CẢM, rồi mới hợp giới tính / tuổi của vai). Mỗi cảnh 2–3 nhân vật; giữ nguyên vai của từng nhân vật ở mọi cảnh. Người nghe luôn có phản ứng (gật đầu, nét mặt) khi người kia nói.
`;
function learnWorld(learn, C) {
  return `  • LỜI THOẠI: ${C.name} (${C.native}); mỗi câu một khối "speech" (Studio tự đặt giờ, không cần "start"; ước lượng ~${String(C.secPerChar).replace('0.', '0,')} giây mỗi ký tự khi đọc bình thường).
  • PHỤ ĐỀ & KHUNG HỌC: Studio tự hiện câu gốc, cách đọc, phiên âm, nghĩa, cấu trúc câu, loại chữ và bảng từ vựng cuối cảnh từ các trường của "speech" và "vocab", nên KHÔNG chép lại vào "subtitles"; "subtitles" chỉ cho chú thích địa điểm / thời gian, ngắn (≤ 60 ký tự).`;
}
function learnSchema(learn, C) {
  const f = [];
  if (learn.reading !== false) f.push('"reading": "' + C.schema.reading + '"');
  if (learn.romaji && C.schema.romaji) f.push('"romaji": "' + C.schema.romaji + '"');
  if (learn.en !== false) f.push('"en": "<English meaning>"');
  if (learn.vi) f.push('"vi": "<nghĩa tiếng Việt>"');
  if (learn.struct !== false) f.push('"pattern": "<vd ' + C.ex.pattern + '>"', '"pattern_en": "<vd ' + C.ex.en + '>"', '"parts": [ { "w": "<từ>", "role": "<' + C.roles.replace(/ \| /g, '|') + '>" } ]');
  if (learn.letters !== false) f.push(C.schema.chars);
  const sp = `"speech": [ { "who": "A", "text": "<câu ${C.name}>", ${f.length ? f.join(', ') + ', ' : ''}"dummy": 0 } ],`.replace(', "dummy": 0', '');
  return SCHEMA.replace('"title": "tên phim"', '"title": "tên bài học"').replace('"name": "tên cảnh"', '"name": "tên tình huống"')
    .replace(/"speech": \[.*\],/, `${sp}\n      "vocab": [ { "word": "<từ / cụm ${C.name}>", "reading": "${C.schema.vocabReading}", "en": "<English>"${learn.vi ? ', "vi": "<nghĩa>"' : ''} } ],\n      "goal": "<mục tiêu bài, tiếng Anh, ≤ 60 ký tự>",\n      "grammar": "<mẫu ngữ pháp chính, tiếng Anh, kèm ví dụ>",`);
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

/* ---------- PROMPT (viết lại) ----------
   Bố cục: VAI TRÒ → Ý TƯỞNG → LUẬT CHUNG → 1 Chuyển thể · 2 Phân vai · 3 Dàn cảnh & clip · 4 Camera · 5 Biểu cảm · 6 Nền / hiệu ứng / âm thanh
           → (chế độ phim) cấu trúc phim → MẪU JSON → DANH SÁCH tài nguyên thư viện.
   AI chỉ CHỌN tài nguyên có sẵn trong thư viện; KHÔNG tự tạo hành động / clip / biểu cảm mới (đã bỏ chế độ “tự sáng tạo động tác”). */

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

/* 2 · PHÂN VAI */
const CAST_RULE = `2) PHÂN VAI (truyện có nhiều nhân vật): liệt kê MỌI tên / vai trong truyện, kể cả vai phụ — MỖI TÊN LÀ MỘT NHÂN VẬT RIÊNG. Với mỗi tên chọn MỘT nhân vật khác nhau trong DANH SÁCH NHÂN VẬT: ưu tiên nhân vật CÓ trong DANH SÁCH BIỂU CẢM (diễn được nhiều nét mặt), rồi mới hợp tên / giới tính (suy từ đại từ như "cô ấy", "anh ấy"; từ xưng hô viết hoa như "Anh", "Chị", "Em" có thể là TÊN RIÊNG). Giữ nguyên phân vai ở mọi cảnh: không gộp hai tên, không đổi vai giữa chừng, không bỏ vai nào vì cảnh đông; mỗi nhân vật xuất hiện ít nhất một cảnh và có việc làm (thoại, phản ứng, hành động). Ghi bảng phân vai vào "note" của cảnh đầu (vd "Mai → Cô Mai; Hùng → Hero"). Chỉ khi thư viện có ÍT nhân vật hơn số tên mới được cho một nhân vật đóng hai tên, và chỉ với những vai không bao giờ chung cảnh; ghi rõ các cặp dùng chung vào "note" cảnh đầu.
`;

/* 3 · DÀN CẢNH & CLIP — chỉ dùng clip thư viện; thiếu clip thì xử lý bằng khung hình, vị trí, thoại, biểu cảm.
   Khung hình theo Studio: medium ≈ đầu tới thắt lưng, close ≈ vai trở lên, xclose ≈ riêng khuôn mặt. rot theo three.js: hướng nhìn = (sin rot, cos rot) trên mặt (x, z). */
const STAGE_RULE = `3) DÀN CẢNH & CHỌN CLIP — chỉ dùng clip trong DANH SÁCH CLIP:
  • CHỌN CLIP: đọc tên cả danh sách, chọn clip GẦN NGHĨA NHẤT với việc nhân vật làm; một clip dùng lại được cho nhiều việc cùng loại. Không có clip khớp thì KHÔNG bịa id và KHÔNG tự thiết kế hành động mới — xử lý bằng các cách bên dưới.
  • KHÔNG T-POSE: MỖI nhân vật trong cảnh (kể cả người chỉ nghe) có một clip nền đứng yên / thở / chờ (tìm theo tên: đứng, thở, idle, nghỉ, chờ, stand) với start 0, loop true, dur bằng cả cảnh; sau mỗi hành động không lặp thì nối lại clip nền đó. Thư viện không có clip đứng yên thì dùng clip tĩnh nhất và ghi "THIẾU clip đứng yên" vào "note" cảnh đầu.
  • THIẾU CLIP TƯ THẾ (ngồi, nằm, ngồi xe, đứng sau quầy, cúi xuống…): đừng "đóng giả" bằng clip đứng / đi. Hãy ĐẶT SÁT NHAU (~0,6–0,9 m, vai kề vai hoặc chéo nhẹ như chung bàn / chung ghế), chỉ quay phần trên cơ thể: ai nói thì camera nhắm đúng người đó (medium, chính diện), người kia là phản ứng (medium, biểu cảm); xclose cho khoảnh khắc cảm xúc. Không để lộ chân / sàn trong lúc tư thế đó diễn ra. Nhân vật giữ clip nền (được khung hình che). Tư thế được "nói" ra bằng nền, lời thoại và "note" (vd "Mai và Hùng ngồi cùng bàn cuối lớp").
  • THIẾU CLIP CẢM XÚC / HÀNH ĐỘNG KHÁC: diễn đạt bằng clip gần nghĩa nhất + biểu cảm + lời thoại + cỡ cảnh (xclose + fov nhỏ + push khi xúc động, low khi uy quyền…) + hiệu ứng, để các cảnh không quay giống nhau.
  • VỊ TRÍ & HƯỚNG NHÌN: x, z là mét trên sàn (−3…3). rot: 0 = nhìn +z, 90 = nhìn +x, −90 = nhìn −x, 180 = nhìn −z; để A nhìn về B thì rot(A) = atan2(xB − xA, zB − zA) tính bằng độ. Hai người nói chuyện / đối đầu phải ĐỐI DIỆN nhau (cách 1–1,8 m), có thể lệch chéo ±10–20° cho tự nhiên — vd A (x −0.7, z 0, rot 90), B (x 0.7, z 0, rot −90). Nhóm ≥ 3 người xếp vòng cung quay vào nhau hoặc vào người đang nói; người nghe luôn quay về người nói; nhân vật đi hướng nào thì rot theo hướng đó; không để hai nhân vật cách nhau dưới 0,6 m (trừ cảnh ngồi chung ở trên).
`;

/* 4 · CAMERA */
const CAMERA_RULE = `4) CAMERA — phục vụ nội dung và dễ nhìn. Camera bám vào "target" nên không cần tọa độ.
  • AI NÓI THÌ CAMERA Ở NGƯỜI ĐÓ: mỗi khi người nói đổi, khối camera chuyển "target" sang người vừa nói, luôn chính diện và mặc định "medium"; chèn khối ngắn 1–2 giây vào người nghe khi họ có phản ứng. Một người nói liên tục thì KHÔNG cắt — dùng "move". Mỗi khối ≥ 2 giây và bao trọn câu thoại.
  • KHÔNG DÙNG TOÀN CẢNH: cấm "wide". ≥ 80% khối camera là "medium" vào người đang nói; "close" / "xclose" rất ít, đúng khoảnh khắc cảm xúc cao nhất. Giới thiệu địa điểm bằng nền, hiệu ứng và lời thoại / phụ đề, không bằng cảnh rộng.
  • CHUYỂN ĐỘNG: hầu như khối nào cũng có "move" (push khi căng thẳng / xúc động, pull khi lộ thông tin hoặc bỏ đi, truckL / truckR khi hai người nói chuyện, up / down khi uy quyền hay nhỏ bé, vertigo cho cú sốc) và "shake" hợp tâm trạng (handheld khi hồi hộp / hành động, drift hoặc sway khi mơ màng); "amount" 0.4–0.8 cho cảnh nhẹ, 1–1.5 cho cảnh mạnh. Hai khối liền nhau phải khác cỡ cảnh HOẶC fov; cả phim đừng lặp mãi một kiểu.
  • GÓC MÁY: CHỈ DÙNG GÓC CHÍNH DIỆN CỦA NHÂN VẬT — máy đặt thẳng trước mặt nhân vật ĐANG NÓI (người đó nói thì quay chính diện người đó), ngang tầm mắt. KHÔNG dùng góc chéo, nghiêng mặt, từ phía sau, góc thấp / cao và KHÔNG ghi "angle", "yaw", "height". "fov" 15–90 (mặc định 35): 20–28 tele, thân mật; 60–80 góc rộng, kịch tính / hỗn loạn.
  • Gợi ý (vẫn chính diện): thoại hai người → cắt qua lại đúng người đang nói; xúc động → xclose + fov nhỏ + push; hỗn loạn / hành động → fov rộng + handheld; mở cảnh → medium vào người nói đầu tiên + move chậm.
`;

/* 5 · BIỂU CẢM (chỉ chèn khi có nhân vật có biểu cảm) */
const EXPR_RULE = `5) BIỂU CẢM ("expressions") — nhân vật nào có trong DANH SÁCH BIỂU CẢM thì DÙNG NHIỀU, đừng để mặt đơ:
  • Mỗi câu thoại quan trọng: một biểu cảm cho NGƯỜI NÓI hợp cảm xúc câu đó và một biểu cảm PHẢN ỨNG cho người nghe ngay khi họ nghe xong. Cảnh ≥ 8 giây thì mỗi nhân vật có thoại có từ 3 khối biểu cảm, đổi nét mặt theo diễn biến (bình thường → bối rối → bật khóc); không giữ mặt trung tính quá ~3 giây khi đang trò chuyện; người đang được camera cận / xclose càng phải có biểu cảm rõ.
  • Mỗi khối 1–3 giây (lâu hơn khi cảm xúc kéo dài), bắt đầu gần lúc câu thoại / sự kiện gây ra cảm xúc; các khối của cùng một nhân vật không chồng giờ.
  • CHỈ chọn biểu cảm CÓ SẴN trong danh sách CỦA ĐÚNG NHÂN VẬT ĐÓ (id hoặc tên; "who" ref như ở actions). Với mỗi cảm xúc, đọc cả danh sách và chọn biểu cảm GẦN NGHĨA NHẤT; không có mục gần nghĩa thì dùng "Bình thường" hoặc bỏ trống khối đó — tuyệt đối không bịa tên biểu cảm mới. Nhân vật không có trong danh sách biểu cảm thì không viết khối biểu cảm.
  • Nhép miệng theo giọng đọc và nháy mắt do Studio tự làm — không cần ghi.`;

/* 6 · NỀN · HIỆU ỨNG · ÂM THANH · LỜI THOẠI */
const WORLD_RULE = (lang, learn, C) => `6) NỀN · HIỆU ỨNG · ÂM THANH · LỜI THOẠI:
  • NỀN: ƯU TIÊN TUYỆT ĐỐI nền loại "pano" (ảnh 360°) trong DANH SÁCH NỀN — điền id vào "bgm" của MỌI cảnh có pano hợp bối cảnh (cùng địa điểm dùng lại cùng id; địa điểm khác chọn pano khác hợp hơn). Chỉ khi không có pano nào hợp mới dùng nền "image" / "video"; không có gì hợp thì bỏ "bgm" và đặt màu "bg". Độ thu phóng nền 360° do Studio tự đặt — không cần ghi; muốn chuyển động hãy dùng camera (move, orb, fov) thay vì đổi nền.
  • HIỆU ỨNG (fx): mỗi cảnh có ít nhất một hiệu ứng trong DANH SÁCH HIỆU ỨNG hợp không khí (ánh sáng, bụi, mờ viền, rung, chuyển cảnh…), đặt đúng lúc cảm xúc lên cao; hiệu ứng mạnh thì đừng phủ kín cả cảnh.
  • ÂM THANH: chọn trong DANH SÁCH ÂM THANH theo tên cho hợp không khí; không có mục hợp thì bỏ.
${learn ? learnWorld(learn, C) : `  • LỜI THOẠI viết bằng ngôn ngữ "${lang}", tự nhiên, đủ ý; mỗi câu một khối "speech", các câu cách nhau đủ thời gian đọc (~0,08 giây mỗi ký tự).
  • PHỤ ĐỀ: mỗi "speech" Studio tự hiện thành phụ đề (tên người nói + lời thoại) nên KHÔNG chép lại vào "subtitles"; "subtitles" chỉ cho chú thích / lời dẫn / địa điểm – thời gian không có giọng đọc: ngắn (≤ 60 ký tự), không chồng giờ.`}`;

/** Prompt gửi cho AI (dán vào Claude / ChatGPT, hoặc gửi qua API).
 *  mode 'film' → kịch bản PHIM HOÀN CHỈNH (hook, mâu thuẫn, xung đột, hài, kết bất ngờ, thông điệp); mặc định 'scenes'.
 *  Tài nguyên (nhân vật, biểu cảm, clip, hiệu ứng, nền, âm thanh) chỉ lấy từ thư viện trong `cat`. */
export function buildPrompt(brief, cat, { scenes = 3, total = 0, lang = 'vi', maxAnims = 250, maxAudio = 60, maxBgs = 120, animFilter = '', mode = 'scenes', genre = '', humor = 3, theme = '', kind = 'story', learn = null } = {}) {
  const L = (arr, f) => arr.length ? arr.map(f).join('\n') : '(trống)';
  const filtered = filterClips(cat.anims, animFilter), anims = filtered.slice(0, maxAnims), audio = cat.audio.slice(0, maxAudio), bgs = [...(cat.bgs || [])].sort((p, q) => (q.kind === 'pano') - (p.kind === 'pano')).slice(0, maxBgs);
  /* Có thẻ @nhân vật → chỉ đưa những nhân vật đó cho AI (prompt ngắn hơn, AI không chọn lung tung). Không có thẻ → đưa cả thư viện. */
  const tagged = findMentions(brief, cat), chars = tagged.length ? tagged : cat.chars;
  brief = tagged.length ? stripMentions(brief, cat) : brief;
  const withEx = chars.filter(c => c.exprs && c.exprs.length), hasEx = withEx.length > 0;
  const LN = kind === 'lang' && learn ? learnCfg(learn) : null, film = mode === 'film' && !LN, plan = filmPlan(scenes, AUTO_MAX_SCENES), hum = Math.min(AUTO_MAX_HUMOR, Math.max(1, Math.round(+humor) || 3));
  if (LN && LN.romaji === false && learn) learn = { ...learn, romaji: false };   // ngôn ngữ không có lớp romaji (vd tiếng Trung: pinyin đã là cách đọc)
  const head = LN
    ? `Bạn là giáo viên ${LN.name} kiêm biên kịch và đạo diễn phim hoạt hình 3D. Hãy biến ý tưởng / chủ đề dưới đây thành KỊCH BẢN JSON gồm các mẩu hội thoại dạy ${LN.name} cho người Việt ở trình độ ${learn.level || LN.levels[0][0]}, để nạp vào phần mềm Film Studio.`
    : film
    ? 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy chuyển thể và phát triển ý tưởng dưới đây thành MỘT BỘ PHIM HOÀN CHỈNH (mở đầu, diễn biến, kết thúc), TÔN TRỌNG cốt truyện, nhân vật và kết cục có sẵn, dưới dạng KỊCH BẢN JSON để nạp vào phần mềm Film Studio.'
    : 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy chuyển ý tưởng dưới đây thành KỊCH BẢN JSON để nạp vào phần mềm Film Studio.';
  const first = LN ? `- Tạo khoảng ${scenes} cảnh${total ? `, tổng thời lượng khoảng ${total} giây` : ''}; mỗi cảnh 25–45 giây là một mẩu hội thoại 3–5 câu (đã gồm đọc chậm và khoảng nhắc lại). Nếu ý tưởng có nhiều ý / tình huống thì tăng số cảnh để không bỏ sót.` : film ? filmRules({ plan, humor: hum, genre, theme, total }) : `- Tạo khoảng ${scenes} cảnh${total ? `, tổng thời lượng khoảng ${total} giây` : ''}; mỗi cảnh 3–20 giây. Nếu ý tưởng dài hơn thì tăng số cảnh để không bỏ sót đoạn nào.`;
  const clipNote = parseClipFilter(animFilter).length
    ? `\n(Đã lọc theo từ khóa “${String(animFilter).trim().replace(/\s*\n\s*/g, ', ')}”: ${filtered.length}/${cat.anims.length} clip${filtered.length > anims.length ? `, còn ${filtered.length - anims.length} clip nữa không liệt kê` : ''})`
    : cat.anims.length > anims.length ? `\n(… còn ${cat.anims.length - anims.length} clip nữa, không liệt kê)` : '';
  return `${head}

Ý TƯỞNG:
${String(brief).trim()}

LUẬT CHUNG:
${first}
- CHỈ DÙNG TÀI NGUYÊN CÓ TRONG CÁC DANH SÁCH Ở CUỐI (nhân vật, biểu cảm, clip, hiệu ứng, nền, âm thanh), đúng id hoặc đúng tên. Không bịa, không tự tạo hành động / clip / biểu cảm mới. Không có mục phù hợp thì bỏ mục đó, đừng đặt tên khác.${tagged.length ? '\n- Chỉ dùng nhân vật được gắn thẻ @ trong ý tưởng, không thêm nhân vật khác.' : ''}
- TÊN LÀ MANH MỐI DUY NHẤT: bạn không nhìn thấy nhân vật, nền, clip hay hiệu ứng, nên hãy SUY LUẬN nội dung từng mục từ chính TÊN của nó. Tên có thể viết dính liền hoặc không dấu (vd "lophocbanngayngapnanganime" = lớp học ban ngày ngập nắng, anime; "phongngumauhong" = phòng ngủ màu hồng) — tách từ để hiểu, rồi chọn mục khớp nhất với bối cảnh, thời điểm, không khí.
- "ref" là nhãn ngắn do bạn đặt (A, B, C…) nối nhân vật với hành động, camera, thoại, biểu cảm trong CÙNG một cảnh.
- Thời gian (start, dur) tính bằng giây, bắt đầu từ 0 trong từng cảnh.

${LN ? learnRule(learn, LN) + LEARN_CAST : ADAPT_RULE + CAST_RULE}${STAGE_RULE}${CAMERA_RULE}${hasEx ? EXPR_RULE + '\n' : ''}${WORLD_RULE(lang, LN && learn, LN)}

TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: ${LN ? `(1) ${LN.check} (2) mỗi cảnh có 3–5 câu thoại ngắn và có cụm trọng tâm lặp ≥ 2 lần? (3) mọi câu thoại có đủ các trường đã yêu cầu (${['text', learn.reading !== false && 'reading', learn.romaji && 'romaji', learn.en !== false && 'en', learn.vi && 'vi', learn.struct !== false && 'pattern / pattern_en / parts', learn.letters !== false && LN.charKey].filter(Boolean).join(', ')}) và mỗi cảnh có "vocab", "goal", "grammar"? (4) camera chính diện người nói, không có wide? (5) mọi id đều lấy đúng từ DANH SÁCH?` : `(1) mọi sự kiện của Ý TƯỞNG đều đã có trong phim? (2) mỗi cảnh có thoại / lời kể, không có cảnh câm lia máy? (3) camera đang chính diện người nói, không có wide? (4) mọi id đều lấy đúng từ DANH SÁCH?`} Thiếu mục nào thì sửa rồi mới trả.
Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

MẪU JSON:
${(LN ? learnSchema(learn, LN) : film ? FILM_SCHEMA : SCHEMA).replace(hasEx ? /$^/ : EXPR_LINE, '')}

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
 * Trả { title, scenes, warnings, film, exprCount, subCount }.
 */
export function normalize(raw, cat, ctx) {
  const W = [], { uid } = ctx;
  const exprOf = new Map();   // id nhân vật trong cảnh → biểu cảm của nó
  let exprCount = 0, subCount = 0, vocabCount = 0;
  const LN = ctx.learn ? learnCfg(ctx.learn) : null, voiceOfName = new Map();   // học ngôn ngữ: mỗi nhân vật giữ một giọng xuyên suốt
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.scenes) ? raw.scenes : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  const scenes = [];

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
            camItems.push({ id: uid(), type: 'cam', ...ctx.CAMD, target: c.id, shot: SHOTS.includes(cm.shot) ? cm.shot : 'medium', mv: MOVES.includes(cm.move) && !/^orb/.test(cm.move) ? cm.move : 'none', fxk: CAMSHAKE.includes(cm.shake) ? cm.shake : 'none', start: st, dur,
        yaw: 0, hgt: 0,   // luôn góc chính diện, bỏ qua angle / yaw / height AI ghi
        fov: r2(clampN(num(cm.fov, (ctx.CAMD && ctx.CAMD.fov) || 35), 15, 90)), mva: r2(clampN(num(cm.amount, (ctx.CAMD && ctx.CAMD.mva) ?? 1), 0, 2)) });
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
    const mkSub = (c, text, st, dur, from, extra) => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_DEF), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true,
      who: c ? c.name : '', nm: SO.nm !== false, anim: SO.anim || 'none', animd: .35, text, lang: ctx.lang || 'vi', voice: '', start: st, dur, ...(from ? { from } : {}), ...(extra || {}) });
    const putSub = it => {
      let tr = subTracks.find(t => t.items.every(x => x.start >= it.start + it.dur - 1e-6 || x.start + x.dur <= it.start + 1e-6));
      if (!tr) { tr = { id: uid(), subs: true, items: [] }; subTracks.push(tr); s.tracks.push(tr); }
      tr.items.push(it); subCount++;
    };

    let ttsEnd = 0, badScript = 0, noEn = 0, noStruct = 0; const tts = [], subs = [];
    if (LN) {
      /* 📚 Khung học: mỗi câu = đọc bình thường → đọc chậm → khoảng lặng nhắc lại; các lớp chữ đứng yên suốt câu (cùng \"grp\", không gắn \"from\" nên nút “Tự tạo phụ đề” không đụng tới). */
      const L = ctx.learn, slow = L.slow !== false, rep = L.repeat !== false, sr = clampN(num(L.slowRate, .6), .3, 1);
      let cur = 0;
      if (L.intro !== false) {
        const goal = String(rs.goal ?? '').trim(), gr = String(rs.grammar ?? '').trim(), txt = ['📚 ' + String(nm).slice(0, 60), (goal || gr) && '🎯 ' + (goal || gr).slice(0, 90)].filter(Boolean).join('\n');
        putSub(mkSub(null, txt, 0, 3, null, { ...LAYER.intro, grp: 'intro' })); bump(0, 3); cur = 3.3;
      }
      for (const sp of rs.speech || []) {
        const text = String(sp.text ?? '').trim();
        if (!text) continue;
        const c = ch(sp.who), gid = uid();
        let voice = '';
        if (c && LN.voices && LN.voices.length) { if (!voiceOfName.has(c.name)) voiceOfName.set(c.name, LN.voices[voiceOfName.size % LN.voices.length]); voice = voiceOfName.get(c.name); }
        if (LN.script && (!LN.script.test(text) || (LN.not && LN.not.test(text)))) badScript++;
        const lines = learnLines(sp, L, LN), parts = L.struct !== false ? learnParts(sp) : [];
        if (L.en !== false && !lines.some(x => x[0] === 'en')) noEn++;
        if (L.struct !== false && !parts.length && !S_(sp.pattern)) noStruct++;
        const d1 = ctx.estDur(text, 1), t1 = cur, t2 = t1 + d1 + (slow ? .4 : 0), d2 = slow ? ctx.estDur(text, sr) : 0;
        const endV = slow ? t2 + d2 : t1 + d1, gap = rep ? Math.max(1.5, r2((slow ? d2 : d1) * .8)) : 0, end = r2(endV + gap), base = { type: 'tts', text, lang: ctx.lang || 'vi', voice, ch: c ? c.id : '', pitch: 1, vol: 1, grp: gid };
        tts.push({ id: uid(), ...base, rate: 1, start: r2(t1), dur: d1 });
        if (slow) tts.push({ id: uid(), ...base, rate: sr, start: r2(t2), dur: d2, slow: true });
        bump(t1, d1); if (slow) bump(t2, d2);
        if (subsOn) {
          const span = r2(end - t1), put = (txt, o) => { if (txt) putSub(mkSub(null, txt, r2(t1), span, null, { ...o, grp: gid })); };
          put(text, LAYER.jp);
          for (const [k, v] of lines) put(v, LAYER[k]);
          if (L.struct !== false) put(structBoard(sp, parts), LAYER.struct);
          if (L.letters !== false) put(lettersBoard(sp, parts, LN), LAYER.letters);
          if (slow || rep) {   // huy hiệu tốc độ: 🔊 → 🐢 → 🗣
            const bd = (k, a, b) => { if (b - a > .2) putSub(mkSub(null, BADGE[k][0], r2(a), r2(b - a), null, { ...LAYER.badge, color: BADGE[k][1], grp: gid })); };
            bd('normal', t1, t1 + d1 + (slow ? .4 : 0)); if (slow) bd('slow', t2, t2 + d2); if (rep) bd('repeat', endV, end);
          }
          bump(t1, span);
        }
        cur = end + .3; ttsEnd = cur;
      }
    } else
    for (const sp of [...(rs.speech || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const text = String(sp.text ?? '').trim();
      if (!text) continue;
      const c = ch(sp.who), st = Math.max(ttsEnd, r2(num(sp.start, 0))), dur = ctx.estDur(text, 1);
      const v = { id: uid(), type: 'tts', text, lang: ctx.lang || 'vi', voice: '', ch: c ? c.id : '', rate: 1, pitch: 1, vol: 1, start: st, dur };
      tts.push(v); if (subsOn) subs.push(mkSub(c, text, st, dur, v.id));
      ttsEnd = st + dur + (ctx.spacing ?? .3); bump(st, dur);
    }
    if (LN && badScript) W.push(tag + badScript + ' câu thoại không phải ' + LN.name + ' (không có ký tự ' + LN.native + ') — nên yêu cầu AI viết lại.');
    if (LN && noEn) W.push(tag + noEn + ' câu thoại thiếu nghĩa tiếng Anh (\"en\").');
    if (LN && noStruct) W.push(tag + noStruct + ' câu thoại thiếu cấu trúc câu (\"pattern\" / \"parts\").');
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

    /* 📚 Học ngôn ngữ: bảng từ vựng cuối cảnh (phụ đề không có người nói) + lưu \"vocab\" vào cảnh. */
    if (LN) {
      const vocab = (Array.isArray(rs.vocab) ? rs.vocab : []).map(v => ({ w: S_(v && (v.word ?? v.term ?? v.text)), r: S_(v && v.reading), en: S_(v && (v.en ?? v.english)), vi: S_(v && (v.vi ?? v.meaning)) })).filter(v => v.w);
      vocabCount += vocab.length;
      if (vocab.length) s.vocab = vocab.slice(0, 12);
      if (ctx.learn.recap !== false && subsOn && vocab.length) {
        const lines = ['📚 VOCABULARY', ...vocab.slice(0, 6).map(v => v.w + (v.r && v.r !== v.w ? ' (' + v.r + ')' : '') + ((ctx.learn.en !== false && v.en) ? ' — ' + v.en : '') + ((ctx.learn.vi && v.vi) ? ' — ' + v.vi : ''))];
        const st = r2(ttsEnd), dur = Math.min(12, 2.5 + vocab.length * 1.6);
        putSub(mkSub(null, lines.join('\n'), st, dur, null, { ...LAYER.recap, nm: false, grp: 'recap' })); bump(st, dur);
      }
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
    if (LN) { const g = String(rs.grammar ?? '').trim(); if (g) s.note = ((s.note ? s.note + '\n' : '') + '📐 ' + g).slice(0, 600); }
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
  return { title: String((raw && raw.title) || '').slice(0, 80), scenes, warnings: W, film, exprCount, subCount, vocabCount, learn: !!LN };
}
