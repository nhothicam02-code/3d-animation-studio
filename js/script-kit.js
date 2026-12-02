/* Kịch bản AI → cảnh Studio.
   Phần thuần (không đụng DOM / three) để kiểm thử bằng node: tests/script-kit.test.mjs.
   Luồng: buildPrompt() → AI trả JSON → extractJSON() → normalize() → mảng cảnh đúng định dạng Studio. */

import * as PG from './pose-gen.js?v=gen1';

export const SHOTS = ['wide', 'medium', 'close', 'xclose'];
export const MOVES = ['none', 'push', 'pull', 'orbL', 'orbR', 'up', 'down', 'truckL', 'truckR', 'vertigo'];
export const CAMSHAKE = ['none', 'handheld', 'shake', 'sway', 'pulse', 'drift'];
/* Góc nhìn quanh đối tượng (camera vẫn bám theo nó, không cần tọa độ): yaw = độ quanh mặt (0 = thẳng mặt), hgt = độ cao (−1 thấp … +1 cao). Trùng tên với trường yaw / hgt của clip camera Studio. */
export const ANGLES = {eye: {yaw: 0, hgt: 0}, low: {yaw: 0, hgt: -.6}, high: {yaw: 0, hgt: .6}, quarterL: {yaw: -35, hgt: 0}, quarterR: {yaw: 35, hgt: 0}, profileL: {yaw: -90, hgt: 0}, profileR: {yaw: 90, hgt: 0}, backL: {yaw: -150, hgt: .15}, backR: {yaw: 150, hgt: .15}, back: {yaw: 180, hgt: .1}};
export const MAX_SCENE = 120;

/* ---------- Chế độ PHIM HOÀN CHỈNH ---------- */
export const MODES = ['scenes', 'film'];
export const ACTS = { open: 'Mở đầu', develop: 'Diễn biến', end: 'Kết thúc' };
/* beat = vai trò của cảnh trong mạch phim; emoji hiện trước tên cảnh để nhìn thanh cảnh là thấy cấu trúc */
export const BEATS = { hook: '🎣', setup: '🎬', incite: '⚡', conflict: '⚔️', comedy: '😂', escalate: '🔥', crisis: '💥', climax: '🏔️', twist: '🌀', resolve: '🌅' };
export const FILM_GENRES = [['', 'AI tự chọn (hài + cảm động)'], ['hài hước', 'Hài hước'], ['chính kịch cảm động', 'Chính kịch / cảm động'], ['phiêu lưu', 'Phiêu lưu'], ['trinh thám bí ẩn', 'Trinh thám / bí ẩn'], ['kỳ ảo', 'Kỳ ảo'], ['khoa học viễn tưởng', 'Khoa học viễn tưởng'], ['kinh dị pha hài', 'Kinh dị pha hài'], ['gia đình học đường', 'Gia đình / học đường']];
export const FILM_MIN = 5, FILM_MAX = 30;

/** Chia số cảnh theo 3 hồi: mở đầu ~17%, kết thúc ~25% (cao trào + cú ngoặt + dư âm), còn lại là diễn biến. */
export function filmPlan(n) {
  n = Math.min(FILM_MAX, Math.max(FILM_MIN, Math.round(+n) || FILM_MIN));
  const open = Math.max(1, Math.round(n * .17)), end = Math.max(2, Math.round(n * .25));
  return { n, open, end, dev: Math.max(1, n - open - end) };
}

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

/* ---------- 😀 Biểu cảm & 💬 Phụ đề ---------- */
/** Tên biểu cảm mặc định của Kho skin (khớp PRESET_EXPRS trong js/skin-kit.js): dùng khi thư viện chưa có skin nào để liệt kê. */
export const PRESET_EXPRS = ['Bình thường', 'Vui', 'Buồn', 'Giận', 'Ngạc nhiên', 'Cười lớn', 'Khóc', 'Nhắm mắt'];
/* Nhóm từ đồng nghĩa (đã bỏ dấu): AI ghi “happy”, “cười”… vẫn trúng biểu cảm “Vui” của skin. */
const EXPR_SYN = [
  ['binh thuong', 'normal', 'neutral', 'default', 'idle', 'trung tinh'],
  ['vui', 'happy', 'smile', 'cuoi', 'vui ve', 'hanh phuc', 'joy'],
  ['buon', 'sad', 'u sau', 'tui than', 'that vong'],
  ['gian', 'angry', 'anger', 'tuc', 'cau', 'gian du', 'mad'],
  ['ngac nhien', 'surprise', 'surprised', 'shock', 'soc', 'bat ngo', 'hoang hot', 'so hai'],
  ['cuoi lon', 'laugh', 'haha', 'cuoi to', 'cuoi ha ha'],
  ['khoc', 'cry', 'tears', 'nuoc mat', 'khoc nuc no'],
  ['nham mat', 'close', 'closed', 'sleep', 'ngu', 'mat nham'],
];
/** Tìm biểu cảm trong danh sách của skin theo tên AI ghi: id → tên đúng → tên chứa → đồng nghĩa. list: [{id,name}] */
export function matchExpr(list, q) {
  if (!Array.isArray(list) || !list.length || q === undefined || q === null || q === '') return null;
  const f = fold(q), hit = findBy(list, q);
  if (hit) return hit;
  const grp = EXPR_SYN.find(g => g.includes(f) || g.some(w => w.length > 3 && f.includes(w)));
  if (grp) for (const w of grp) { const m = list.find(x => fold(x.name) === w || fold(x.id) === w); if (m) return m; }
  return null;
}

/** Gom danh mục từ dữ liệu Studio. */
export function buildCatalog({ characters = {}, custom = [], animations = [], fx = {}, audio = [], backgrounds = [], exprs = [] }) {
  const chars = [
    ...custom.map(c => ({ id: 'custom:' + c.id, name: c.name, custom: c })),
    ...Object.keys(characters).map(f => ({ id: 'base:' + f, name: f.replace(/\.[^.]+$/, ''), file: f })),
  ];
  return {
    chars,
    anims: animations.map(a => ({ id: a.id, name: a.name, dur: r2(a.duration || 2), loop: a.loop !== false })),
    fx: Object.keys(fx).filter(k => !fx[k].hidden).map(k => ({ id: k, name: fx[k].name, kind: fx[k].cam ? 'camera' : fx[k].screen ? 'screen' : 'scene' })),
    audio: audio.map(a => ({ id: a.id, name: a.name, dur: r2(a.dur || 0), cat: a.cat || '' })),
    bgs: backgrounds.filter(b => b && b.id && (b.type === 'img' || b.type === 'vid')).map(bgEntry),
    exprs: [...new Set((exprs || []).map(e => String(e || '').trim()).filter(Boolean))],
  };
}

/** Một mục nền thư viện → { id, name, kind: 'image' | 'video' | 'pano' }.
 *  Ảnh có chữ “360” / “pano” trong tên được coi là ảnh 360° (equirectangular) và đặt thành nền 360° thay vì ảnh phẳng. */
export const PANO_RE = /360|pano|equirect/i;
function bgEntry(b) {
  const name = String(b.name || b.id);
  return { id: b.id, name, kind: b.type === 'vid' ? 'video' : PANO_RE.test(name) ? 'pano' : 'image', dur: r2(b.dur || 0) };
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
      "speech": [ { "who": "A", "text": "lời thoại", "start": 1, "expr": "<tên biểu cảm khi nói, hoặc bỏ trống>" } ],
      "expressions": [ { "who": "A", "expr": "<tên trong DANH SÁCH BIỂU CẢM>", "start": 0, "dur": 2 } ],
      "subtitles": [ { "who": "", "text": "dòng chữ phụ đề không có giọng đọc (lời dẫn, chú thích)", "start": 0, "dur": 3 } ],
      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]
    }
  ]
}`;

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
      "speech": [ { "who": "A", "text": "lời thoại", "start": 1, "expr": "<tên biểu cảm khi nói, hoặc bỏ trống>" } ],
      "expressions": [ { "who": "A", "expr": "<tên trong DANH SÁCH BIỂU CẢM>", "start": 0, "dur": 2 } ],
      "subtitles": [ { "who": "", "text": "dòng chữ phụ đề không có giọng đọc (lời dẫn, chú thích)", "start": 0, "dur": 3 } ],
      "audio": [ { "id": "<id hoặc tên trong DANH SÁCH ÂM THANH>", "start": 0, "dur": 8, "vol": 0.6 } ]
    }
  ]
}`;

/* ---------- ✨ Hành động tự sáng tạo (newActions) ---------- */
const NEW_ACTIONS_SCHEMA = `  "newActions": [ { "id": "ten-ngan", "name": "tên hành động", "dur": 2, "loop": false, "keys": [ { "t": 0, "pose": "idle" }, { "t": 1, "pose": { "rArm": "up out:0.5", "rFore": "up" } } ] } ],\n`;
const genSchema = schema => schema.replace('  "scenes": [', NEW_ACTIONS_SCHEMA + '  "scenes": [').replace('"clip": "<id hoặc tên trong DANH SÁCH CLIP>"', '"clip": "<id trong DANH SÁCH CLIP, hoặc id trong newActions>"');
const genRules = () => `
HÀNH ĐỘNG TỰ SÁNG TẠO ("newActions") — Studio chạy thẳng, không cần clip có sẵn:
- ƯU TIÊN clip trong DANH SÁCH CLIP nếu có clip hợp nội dung. CHỈ KHI không clip nào diễn đạt đúng hành động (vd. "chỉ tay về phía cửa", "ôm đầu rồi quỵ xuống", "cúi chào", "ngồi xuống ghế") thì tự tạo: khai báo trong mảng "newActions" (cấp ngoài cùng của JSON, cạnh "scenes"), rồi trong "actions" ghi "clip" = "id" của nó. Một hành động tự tạo dùng lại được cho nhiều nhân vật / nhiều cảnh.
- Hành động = vài KHUNG TƯ THẾ ("keys") theo thời gian "t" (giây, tính từ đầu hành động); Studio tự nội suy mượt giữa các khung. Khung sau chỉ ghi phần THAY ĐỔI, phần không ghi giữ như khung trước. Khung đầu thường là "pose": "idle" (đứng thường) hoặc tư thế mở đầu. Dùng 2–6 khung; muốn có cú đánh / giật thì đặt hai khung gần nhau (cách ~0,15–0,3 giây).
- "dur" 0.5–8 giây (thường 1–3). "loop": true cho hành động lặp (thở, vẫy tay, đi bộ). "repeat": N = lặp N chu kỳ trong "dur" (khi đó "t" chỉ nằm trong MỘT chu kỳ = dur/N, cuối chu kỳ tự quay về khung đầu). "ease": smooth (mặc định) | linear | hold.
- Hướng nhìn: nhân vật nhìn về phía trước; "left"/"right" là bên TRÁI/PHẢI của nhân vật.
- TAY & CHÂN — ghi HƯỚNG đoạn xương chỉ về đâu (đơn giản hơn góc xoay): chữ up, down, fwd, back, left, right, out (ra xa thân), in (vào phía thân), ghép bằng dấu cách, có thể kèm trọng số "up out:0.5". Hoặc mảng [x,y,z] (x = trái, y = lên, z = trước). Tên: lArm / rArm = cánh tay (vai→khuỷu), lFore / rFore = cẳng tay (khuỷu→cổ tay), lUp / rUp = đùi, lLeg / rLeg = cẳng chân. Khuỷu và gối tự gập đúng chiều giải phẫu nên đừng yêu cầu gập ngược; cẳng không ghi = thẳng theo cánh tay / đùi.
- THÂN / ĐẦU / HÔNG — ghi GÓC (độ): "torso": {"bend": cúi(+) / ngửa(−), "turn": xoay sang trái(+), "lean": nghiêng sang trái(+)}; "head": {"nod": gật xuống(+), "turn": xoay sang trái(+), "tilt": nghiêng sang trái(+)}; "hips": {"bend", "turn", "lean", "y": hạ(−) / nâng(+) hông tính bằng MÉT}. Giới hạn: bend ±100, turn ±120, lean/tilt ±60.
- Hông tự hạ / nâng để bàn chân thấp hơn vẫn chạm sàn (ngồi, quỳ, bước dài tự đúng). Nhảy / bay: thêm "ground": false và dùng "hips": {"y": …}.
- Ví dụ (đây là hành động hợp lệ, chỉ để học cách viết):
${PG.EXAMPLES.map(e => '  ' + JSON.stringify(e)).join('\n')}
`;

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
  return `- Đây là MỘT BỘ PHIM HOÀN CHỈNH, không phải các cảnh rời rạc. Viết khoảng ${plan.n} cảnh (${plan.open} cảnh MỞ ĐẦU · ${plan.dev} cảnh DIỄN BIẾN · ${plan.end} cảnh KẾT THÚC)${total ? `, tổng thời lượng khoảng ${total} giây` : ''}. Mỗi cảnh 4–20 giây, mỗi cảnh phải đẩy câu chuyện đi tiếp (ghi mục đích vào "note").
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
5) KẾT THÚC (act "end"): cao trào (beat "climax") giải quyết xung đột bằng LỰA CHỌN của nhân vật, không phải may mắn. Sau đó là CÚ NGOẶT KẾT (beat "twist") THẬT SỰ BẤT NGỜ — người xem không đoán nổi, nhưng nhìn lại thì hợp lý vì đã được gài từ đầu (ghi "foreshadow" ở cảnh gài và "payoff" ở cảnh bật lên). Cấm các cú ngoặt sáo mòn ("tất cả chỉ là giấc mơ", "hóa ra là tưởng tượng", nhân vật bỗng có phép thuật vô cớ). Ghi cú ngoặt vào trường "twist". Cuối cùng là một hình ảnh hoặc câu thoại cuối (beat "resolve") để lại dư âm.
6) Ý NGHĨA & GIÁ TRỊ: phim phải có một thông điệp nhân văn rõ ràng (1 câu, ghi vào "theme"), thể hiện qua hành động và lựa chọn của nhân vật chứ không giảng đạo bằng thoại. Nhân vật chính phải thay đổi từ đầu đến cuối. Câu thoại / hình ảnh cuối phim phải chạm cảm xúc và khiến người xem nghĩ lại về cả câu chuyện.
7) TỰ KIỂM TRA trước khi trả lời: có hook ở giây 0–5? có mâu thuẫn và xung đột leo thang? có ≥ ${humor} gag? cú ngoặt có bất ngờ mà vẫn có gài từ trước? thông điệp có rõ? Nếu thiếu mục nào, sửa lại rồi mới trả.
- Nhạc / âm thanh: nhạc căng ở xung đột, nhẹ hoặc ấm ở phần kết; dùng hiệu ứng để nhấn các khoảnh khắc hook, crisis, twist (chỉ dùng mục có trong danh sách).`;
}

/** Prompt gửi cho AI (dán vào Claude / ChatGPT, hoặc gửi qua API).
 *  mode 'film' → kịch bản PHIM HOÀN CHỈNH (hook, mâu thuẫn, xung đột, hài, kết bất ngờ, thông điệp); mặc định 'scenes' như cũ. */
export function buildPrompt(brief, cat, { scenes = 3, total = 0, lang = 'vi', maxAnims = 250, maxAudio = 60, maxBgs = 120, animFilter = '', mode = 'scenes', genre = '', humor = 3, theme = '', gen = true } = {}) {
  const L = (arr, f) => arr.length ? arr.map(f).join('\n') : '(trống)';
  const exprNames = ((cat.exprs || []).length ? cat.exprs : PRESET_EXPRS).slice(0, 60);
  const filtered = filterClips(cat.anims, animFilter), anims = filtered.slice(0, maxAnims), audio = cat.audio.slice(0, maxAudio), bgs = (cat.bgs || []).slice(0, maxBgs);
  /* Có thẻ @nhân vật → chỉ đưa những nhân vật đó cho AI (prompt ngắn hơn, AI không chọn lung tung). Không có thẻ → đưa cả thư viện như cũ. */
  const tagged = findMentions(brief, cat), chars = tagged.length ? tagged : cat.chars;
  brief = tagged.length ? stripMentions(brief, cat) : brief;
  const film = mode === 'film', plan = filmPlan(scenes), hum = Math.min(8, Math.max(1, Math.round(+humor) || 3));
  const head = film
    ? 'Bạn là biên kịch kiêm đạo diễn phim hoạt hình 3D. Hãy phát triển ý tưởng dưới đây thành MỘT BỘ PHIM HOÀN CHỈNH (có mở đầu, diễn biến, kết thúc) dưới dạng KỊCH BẢN JSON để nạp vào phần mềm Film Studio.'
    : 'Bạn là đạo diễn phim hoạt hình 3D. Hãy chuyển ý tưởng dưới đây thành KỊCH BẢN JSON để nạp vào phần mềm Film Studio.';
  const first = film ? filmRules({ plan, humor: hum, genre, theme, total }) : `- Tạo khoảng ${scenes} cảnh${total ? `, tổng thời lượng khoảng ${total} giây` : ''}. Mỗi cảnh 3–20 giây.`;
  return `${head}

Ý TƯỞNG:
${String(brief).trim()}

YÊU CẦU:
${first}
- Chỉ dùng id / tên có trong các DANH SÁCH bên dưới. Không bịa${gen ? ' (ngoại lệ duy nhất: hành động tự tạo trong "newActions", xem phần HÀNH ĐỘNG TỰ SÁNG TẠO)' : ''}.${tagged.length ? '\n- Chỉ dùng nhân vật được gắn thẻ @ trong ý tưởng, không thêm nhân vật khác.' : ''} Nếu không có mục phù hợp thì bỏ mục đó, đừng đặt tên khác.
- "ref" là nhãn ngắn do bạn đặt (A, B, C…) để nối nhân vật với hành động, camera, lời thoại trong CÙNG một cảnh.
- Thời gian (start, dur) tính bằng giây, bắt đầu từ 0 trong từng cảnh. x, z là vị trí trên sàn (mét, khoảng −3…3); nhân vật nhìn về phía +z; rot là độ xoay quanh trục dọc (độ).
- Nền cảnh: nếu có mục trong DANH SÁCH NỀN hợp với bối cảnh của cảnh thì điền id của nó vào "bgm" (mỗi cảnh tối đa một nền; các cảnh cùng địa điểm thì dùng lại cùng id). Không có nền phù hợp thì bỏ "bgm" và chỉ đặt màu "bg". Loại "video" là nền chuyển động, "pano" là ảnh 360°.
- CAMERA — phải ĐA DẠNG, không chỉ toàn / trung / cận. Mỗi cảnh 2–4 khối camera nối tiếp (không chồng giờ); hai khối liền nhau phải khác nhau về cỡ cảnh HOẶC góc, và cả phim đừng lặp mãi một kiểu. Camera luôn bám vào "target" nên KHÔNG cần tọa độ. Ngoài "shot" (cỡ cảnh) còn có:
  • "angle" — góc nhìn quanh nhân vật: eye (ngang mắt, thẳng mặt), low (thấp nhìn lên), high (cao nhìn xuống), quarterL / quarterR (chéo 3/4), profileL / profileR (nhìn ngang, nghiêng mặt), backL / backR (từ sau lưng chếch), back (sau lưng). Có thể thay bằng số: "yaw" (−180…180, 0 = thẳng mặt), "height" (−1 thấp … +1 cao).
  • "fov" — ống kính 15–90 (mặc định 35): 20–28 = tele, nén cảnh, thân mật; 60–80 = góc rộng, méo, kịch tính / hỗn loạn.
  • "amount" (0–2) — độ mạnh của "move".
  Gợi ý: thoại hai người → xen kẽ quarterL / quarterR (cảnh – phản cảnh); nhân vật mạnh / đe dọa → low; nhỏ bé / bị đè nén → high; bỏ đi, hồi hộp, bí ẩn → back hoặc backL / backR; tâm sự → profile; hỗn loạn / hành động → fov rộng + handheld; khoảnh khắc cảm xúc → xclose + fov nhỏ + push; mở cảnh → wide + move chậm (orbL / pull / up).
- Lời thoại viết bằng ngôn ngữ "${lang}", ngắn gọn; mỗi câu một khối speech, các câu cách nhau đủ thời gian đọc (~0,08 giây mỗi ký tự).
- BIỂU CẢM khuôn mặt ("expressions" và "expr" trong speech): nhân vật phải ĐỔI BIỂU CẢM theo cảm xúc từng khoảnh khắc (vui, buồn, giận, ngạc nhiên, sợ…), không để một mặt suốt cảnh. Mỗi nhân vật có thoại nên đổi biểu cảm ít nhất 1–2 lần mỗi cảnh. Chỉ dùng TÊN trong DANH SÁCH BIỂU CẢM (không bịa tên khác). "start" / "dur" tính bằng giây trong cảnh; biểu cảm của một nhân vật không chồng giờ nhau, hết khối thì mặt giữ biểu cảm cuối cho tới khối kế tiếp. Muốn mặt đổi đúng lúc nói thì ghi "expr" ngay trong khối speech (biểu cảm kéo dài suốt câu thoại); đổi biểu cảm khi nhân vật im lặng / phản ứng thì dùng "expressions".
- PHỤ ĐỀ: mỗi khối speech TỰ ĐỘNG có phụ đề (tên người nói + lời thoại) khớp giờ đọc, không cần viết lại; muốn một câu thoại không hiện phụ đề thì thêm "sub": false. Dùng "subtitles" chỉ cho chữ KHÔNG có giọng đọc: lời dẫn, chú thích địa điểm / thời gian, tiếng động ("[sấm]")… mỗi khối {"who": tên người nói hoặc để trống, "text", "start", "dur" (bỏ trống = tự tính theo độ dài chữ)}. Phụ đề ngắn (tối đa ~70 ký tự), không chồng giờ nhau.
- Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.${gen ? '\n' + genRules() : ''}

MẪU JSON:
${gen ? genSchema(film ? FILM_SCHEMA : SCHEMA) : film ? FILM_SCHEMA : SCHEMA}

DANH SÁCH NHÂN VẬT${tagged.length ? ' ĐƯỢC CHỈ ĐỊNH' : ''} (id | tên):
${L(chars, c => c.id + ' | ' + c.name)}

DANH SÁCH CLIP ANIMATION (id | tên | giây):
${L(anims, a => a.id + ' | ' + a.name + ' | ' + a.dur)}${parseClipFilter(animFilter).length ? `\n(Đã lọc theo từ khóa “${String(animFilter).trim().replace(/\s*\n\s*/g, ', ')}”: ${filtered.length}/${cat.anims.length} clip${filtered.length > anims.length ? `, còn ${filtered.length - anims.length} clip nữa không liệt kê` : ''})` : cat.anims.length > anims.length ? `\n(… còn ${cat.anims.length - anims.length} clip nữa, không liệt kê)` : ''}

DANH SÁCH HIỆU ỨNG (id | tên | loại):
${L(cat.fx, f => f.id + ' | ' + f.name + ' | ' + f.kind)}

DANH SÁCH NỀN (id | tên | loại):
${L(bgs, b => b.id + ' | ' + b.name + ' | ' + b.kind)}${(cat.bgs || []).length > bgs.length ? `\n(… còn ${cat.bgs.length - bgs.length} nền nữa, không liệt kê)` : ''}

DANH SÁCH ÂM THANH (id | tên | giây):
${L(audio, a => a.id + ' | ' + a.name + ' | ' + a.dur)}

DANH SÁCH BIỂU CẢM (tên):
${exprNames.join(' | ')}${(cat.exprs || []).length ? '' : '\n(Thư viện chưa có skin biểu cảm nào — đây là bộ tên chuẩn; nhân vật nào không có biểu cảm đó thì Studio bỏ qua.)'}`;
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
 * ctx: { uid, CAMD, fxDefaults(id), fxDur(id, sceneDur, start), estDur(text, rate), lang, spacing, dlgDefaults?(), subOpts? }
 * Trả { title, scenes, warnings, stats: {expr, subs} }.
 * Biểu cảm ra khối 'expr' có exprName (tên AI ghi) và expr = '' — Studio tra id theo skin của nhân vật khi dựng cảnh (matchExpr).
 */
export function normalize(raw, cat, ctx) {
  const W = [], { uid } = ctx;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.scenes) ? raw.scenes : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  const scenes = [], stats = { expr: 0, subs: 0 };

  /* ✨ Hành động tự sáng tạo: gom newActions (cấp ngoài cùng hoặc trong từng cảnh), chuẩn hóa; chỉ giữ cái được dùng. */
  const genOn = ctx.gen !== false, genList = [], genUsed = new Map(), rawDefs = [];
  const collect = o => { if (o && typeof o === 'object') for (const k of ['newActions', 'customActions', 'newClips', 'customClips']) if (Array.isArray(o[k])) rawDefs.push(...o[k]); };
  if (!Array.isArray(raw)) collect(raw);
  list.forEach(collect);
  if (rawDefs.length && !genOn) W.push('JSON có ' + rawDefs.length + ' hành động tự tạo (newActions) nhưng chế độ “tự sáng tạo hành động” đang tắt — đã bỏ qua.');
  else for (const rd of rawDefs) { const def = PG.normalizeDef(rd, W); if (def) genList.push({ id: String(rd.id ?? rd.name ?? def.id), name: def.name, def }); }
  const useGen = def => { genUsed.set(def.id, def); return { id: def.id, dur: def.dur, loop: def.loop }; };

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
        if (m) { s.bgt = m.kind === 'video' ? 'vid' : m.kind === 'pano' ? 'pano' : 'img'; s.bgm = m.id; s.bgfit = 'cover'; }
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
      s.chars.push(ch); refs.set(String(rc.ref ?? k), ch);
      if (rc.ref === undefined) refs.set(String(m.name), ch);
    });
    const ch = r => refs.get(String(r)) || (typeof r === 'string' ? [...refs.values()].find(c => fold(c.name) === fold(r)) : null) || (refs.size === 1 ? s.chars[0] : null);
    let end = 0;
    const bump = (st, dur) => { end = Math.max(end, st + dur); };

    for (const a of rs.actions || []) {
      const c = ch(a.who);
      let an = null;
      if (genOn && Array.isArray(a.keys)) { const d = PG.normalizeDef({ name: a.name || a.clip || 'Hành động', ...a }, W); if (d) an = useGen(d); }   // định nghĩa ngay trong hành động
      else {
        const q = a.clip, g0 = genList.find(x => x.id === String(q)) || genList.find(x => fold(x.name) === fold(q));
        an = g0 ? useGen(g0.def) : findBy(cat.anims, q) || (g => g ? useGen(g.def) : null)(findBy(genList, q));
      }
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

    /* Thoại → khối Giọng đọc (tts) + PHỤ ĐỀ (dlg gắn from = id tts, khớp “Tự tạo / cập nhật phụ đề” của Studio) + BIỂU CẢM (expr) */
    const dlgBase = () => ({ nm: true, anim: 'none', animd: .35, lang: 'vi', voice: '', rate: 1, pitch: 1, vol: 1, who: '', font: 'Be Vietnam Pro', text: '', size: 34, color: '#ffffff', x: 50, y: 88, rot: 0, opacity: 1, dur: 3 });
    const mkSub = o => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : dlgBase()), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true, ...(ctx.subOpts ? { nm: ctx.subOpts.nm !== false, anim: ctx.subOpts.anim || 'none' } : {}), lang: ctx.lang || 'vi', ...o });
    let ttsEnd = 0; const tts = [], subs = [], exprs = [];
    for (const sp of [...(rs.speech || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const text = String(sp.text ?? '').trim();
      if (!text) continue;
      const c = ch(sp.who), st = Math.max(ttsEnd, r2(num(sp.start, 0))), dur = ctx.estDur(text, 1);
      const t = { id: uid(), type: 'tts', text, lang: ctx.lang || 'vi', voice: '', ch: c ? c.id : '', rate: 1, pitch: 1, vol: 1, start: st, dur };
      tts.push(t);
      if (sp.sub !== false && sp.subtitle !== false) subs.push(mkSub({ text, who: c ? c.name : String(sp.who ?? '').trim(), start: st, dur, from: t.id }));
      const ex = sp.expr ?? sp.expression ?? sp.emotion;
      if (ex !== undefined && ex !== null && String(ex).trim()) {
        if (c) exprs.push({ c, name: String(ex).trim(), start: st, dur: r2(dur + .2) });
        else W.push(tag + 'biểu cảm “' + ex + '” trong thoại không gắn được nhân vật — đã bỏ.');
      }
      ttsEnd = st + dur + (ctx.spacing ?? .3); bump(st, dur);
    }
    if (tts.length) track(tts);

    /* Biểu cảm đứng riêng (nhân vật im lặng / phản ứng) */
    for (const ex of rs.expressions || rs.emotions || []) {
      const c = ch(ex.who ?? ex.target), name = ex.expr ?? ex.expression ?? ex.emotion ?? ex.name;
      if (!c) { W.push(tag + 'biểu cảm trỏ tới nhân vật không có: “' + (ex.who ?? ex.target) + '”.'); continue; }
      if (name === undefined || name === null || !String(name).trim()) continue;
      exprs.push({ c, name: String(name).trim(), start: Math.max(0, r2(num(ex.start, 0))), dur: Math.max(.3, r2(num(ex.dur, 2))), amt: ex.amount ?? ex.amt });
    }
    {
      const byCh = new Map();
      for (const e of exprs) (byCh.get(e.c.id) || byCh.set(e.c.id, []).get(e.c.id)).push(e);
      const exTracks = [];
      for (const list of byCh.values()) {
        list.sort((p, q) => p.start - q.start);
        list.forEach((e, i) => { const nx = list[i + 1]; if (nx && nx.start < e.start + e.dur) e.dur = Math.max(.3, r2(nx.start - e.start)); });   // khối sau cắt đuôi khối trước → không chồng giờ
        for (const e of list) {
          const it = { id: uid(), type: 'expr', ch: e.c.id, expr: '', exprName: e.name.slice(0, 40), amt: clampN(num(e.amt, 1), 0, 1), sync: true, rest: 0, mamp: .5, blink: true, start: e.start, dur: e.dur };
          let tr = exTracks.find(t => t.ch === e.c.id && t.items.every(x => x.start + x.dur <= it.start + 1e-6 || x.start >= it.start + it.dur - 1e-6));
          if (!tr) { tr = { id: uid(), ch: e.c.id, items: [] }; exTracks.push(tr); }
          tr.items.push(it); bump(it.start, it.dur);
        }
      }
      for (const t of exTracks) s.tracks.push({ id: t.id, items: t.items });
    }

    /* Phụ đề đứng riêng: chữ không có giọng đọc (lời dẫn, chú thích). solo = Studio không ghi đè khi cập nhật phụ đề từ giọng đọc */
    for (const sb of [...(rs.subtitles || rs.captions || [])].sort((p, q) => num(p.start, 0) - num(q.start, 0))) {
      const text = String(sb.text ?? '').trim();
      if (!text) continue;
      const who = String(sb.who ?? '').trim(), c = who ? (refs.get(who) || [...refs.values()].find(k => fold(k.name) === fold(who))) : null, nmv = c ? c.name : who;
      const st = Math.max(0, r2(num(sb.start, 0))), dur = Math.max(.5, r2(num(sb.dur, Math.max(1.5, ctx.estDur(text, 1)))));
      subs.push(mkSub({ text, who: nmv, nm: !!nmv, start: st, dur, solo: true })); bump(st, dur);
    }
    subs.sort((p, q) => p.start - q.start);
    const subTracks = [];
    for (const d of subs) {
      let tr = subTracks.find(t => t.items.every(x => x.start >= d.start + d.dur - 1e-6 || x.start + x.dur <= d.start + 1e-6));
      if (!tr) { tr = { id: uid(), subs: true, items: [] }; subTracks.push(tr); s.tracks.push(tr); }
      tr.items.push(d); bump(d.start, d.dur);
    }
    stats.expr += exprs.length; stats.subs += subs.length;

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
  return { title: String((raw && raw.title) || '').slice(0, 80), scenes, warnings: W, film, stats, genClips: Object.fromEntries(genUsed) };
}
