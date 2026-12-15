/* 🧸 Truyện kể theo mẫu video — hội thoại CẮT QUA LẠI.
   Ý tưởng: AI chỉ viết NỘI DUNG (dàn ý, vai, lời thoại, cảm xúc, nền). Mọi thứ còn lại — vị trí đứng, camera,
   cỡ cảnh, nhịp cắt, nét mặt, clip đứng yên, giọng đọc, phụ đề — do code dựng theo mẫu, nên không "rời rạc".
   Mẫu rút từ 2 video: mỗi cảnh 1 nơi, 2–3 nhân vật; máy luôn ở NGƯỜI ĐANG NÓI (cận mặt, nét mặt rõ);
   nói xong cắt sang người đáp; cuối cảnh có cú cắt phản ứng im lặng. Không rung, không hiệu ứng.
   Phần thuần (không DOM / three) để test bằng node. Dùng lại helper của script-kit.js. */
import { SHOTS, MAX_SCENE, PANO_ZOOM, fold, findBy, findMentions, stripMentions, filterClips, parseClipFilter } from './script-kit.js';
export { extractJSON } from './script-kit.js';

/* ---- Hằng số chỉnh nhanh ---- */
/* Bố cục: nhân vật chính (hero) đứng giữa; người khác đứng hai bên, hơi gần máy hơn (depth) và xoay vào trong (tilt độ).
   Tất cả cùng nhìn về phía máy nên người nói luôn nhìn thẳng ống kính, nền 360° giữ nguyên trong cả cảnh. */
export const LAYOUT = { gap: 1.3, depth: .7, tilt: 18, step: .55, max: 6 };
export const TIMING = { lead: .3, capHold: 1.8, gap: .35, tail: .6, reactMin: 1.2, reactMax: 4, perChar: .08 };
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

export const SHOT_FOV = { medium: 35, close: 30, xclose: 26 };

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
const VOICE_KIND = { 'nữ': [0, 1, 1], 'nam': [1, 1, 1], 'bé gái': [0, 1.3, 1.05], 'bé trai': [1, 1.35, 1.05], 'bà': [0, .85, .9], 'ông': [1, .85, .9] };   // [0 nữ | 1 nam, cao độ, tốc độ]
const VOICE_STEP = [0, .12, -.1, .22, -.18];
/** kind: loại giọng AI chọn; nth: người thứ mấy (từ 0) dùng cùng loại. Giữ dấu vì “bà” (bà cụ) khác “ba”. */
export function castVoice(kind, lang = 'vi', nth = 0) {
  const [g, pitch, rate] = VOICE_KIND[String(kind || '').trim().toLowerCase().normalize('NFC')] || VOICE_KIND['nữ'], pair = VOICE_PAIR[lang];
  return { voice: pair ? 'edge:' + pair[g] : '', pitch: r2(pitch + VOICE_STEP[nth % VOICE_STEP.length]), rate };
}

/* ---------- PROMPT ---------- */
const RULES = lang => `MỤC TIÊU DUY NHẤT: người xem CHƯA đọc truyện vẫn hiểu ngay — ai đang nói, họ ở đâu, muốn gì, vừa xảy ra chuyện gì, vì sao có cảnh tiếp theo.

QUY TẮC
1) DÀN Ý TRƯỚC. Điền "outline": mỗi nhịp truyện lớn MỘT dòng theo dạng "ai muốn gì → chuyện gì xảy ra → hệ quả". Liệt kê đủ MỌI nhịp của Ý TƯỞNG theo đúng thứ tự; không bỏ, không đảo, không thêm nhân vật / tình tiết làm đổi kết truyện. Phần truyện nói kết quả mà thiếu quá trình thì thêm quá trình bằng THOẠI (người ta bàn bạc, giải thích, cãi nhau), đừng bỏ qua.
2) MỖI CẢNH = MỘT NƠI + MỘT TÌNH HUỐNG NHỎ: 2–3 nhân vật, 4–8 lượt lời, khoảng 10–20 giây, ứng với đúng một nhịp trong outline ("beat" = số thứ tự nhịp).
   • Câu đầu tiên của cảnh nói rõ tình huống (ai gặp ai, vì chuyện gì).
   • Cảnh kết thúc bằng MỘT THAY ĐỔI (quyết định, tin mới, lời hứa, mất mát…) ghi vào "goal"; cảnh sau mở bằng chính hệ quả đó.
   • Đổi nơi / đổi thời gian / đổi dàn nhân vật phải có "caption" báo trước (≤ 40 ký tự, vd "Sáng hôm sau · sân nhà"). Cảnh đầu tiên cũng có caption.
3) LỜI THOẠI (${lang}): mỗi câu 6–18 từ, MỘT ý; nói thẳng ý định / cảm xúc; gọi tên nhau; KHÔNG dùng "nó / chuyện đó / cái đó" khi người xem chưa biết; câu sau đáp đúng câu trước (hỏi → đáp, ra lệnh → cãi hoặc vâng, khoe → ghen). Mỗi nhân vật một giọng riêng, nhất quán cả phim. Một người nói liền tối đa 2 lượt.
4) LỜI DẪN ("who":"narrator"): chỉ để nối thời gian hoặc tóm phần bị lược; tối đa 1 câu mỗi cảnh, không thay cho đoạn thoại.
5) CẢM XÚC: mỗi câu có "emo" (1–2 từ: vui, giận, buồn, ngạc nhiên, sợ, tự mãn, nghi ngờ, xấu hổ, ghen, bình thường…) và "expr" = đúng id / tên trong DANH SÁCH BIỂU CẢM của CHÍNH nhân vật đó (không có thì bỏ trống). Nét mặt phải đổi theo diễn biến. Mỗi cảnh đánh dấu "peak": true cho ĐÚNG MỘT câu cảm xúc mạnh nhất (sẽ quay siêu cận). Cuối cảnh nên có một lượt KHÔNG LỜI để bắt phản ứng, vd {"who":"B","emo":"giận","expr":"…","hold":2} (hold 1,5–3 giây, không có "text").
6) DÀN VAI ("cast") cho CẢ PHIM, khai một lần: mỗi vai một "ref" (A, B, C…), "name" = tên vai trong truyện, "character" = MỘT nhân vật thư viện, mỗi vai một nhân vật KHÁC nhau (ưu tiên nhân vật có trong DANH SÁCH BIỂU CẢM; hợp tính cách / giới tính / loài với vai). Ở mọi cảnh chỉ dùng lại đúng "ref". Tối đa 5 vai. KHÔNG cần dùng hết nhân vật được đưa; không tự thêm vai phụ để ai cũng có đất diễn. Thiếu nhân vật cho một vai nhỏ thì gộp vào lời dẫn (narrator), đừng để một nhân vật đóng hai vai.
7) NỀN ("bg"): id trong DANH SÁCH NỀN, ưu tiên loại pano; cùng địa điểm thì cùng id ở mọi cảnh; không có nền hợp thì bỏ trống.
8) CỬ CHỈ ("clip", TÙY CHỌN): chỉ khi câu thoại cần động tác rõ nghĩa (vẫy tay, chỉ tay, gật / lắc đầu, cúi chào…) và có clip gần nghĩa trong DANH SÁCH CLIP; tối đa 1–2 lần mỗi cảnh. Không có thì bỏ.
9) VỊ TRÍ: mỗi cảnh ghi "stage" = các "ref" có mặt, xếp theo thứ tự TRÁI → PHẢI trên khung hình, và "layout" = "vòng cung" (trò chuyện thường), "đối mặt" (cãi nhau, thách thức; hai phe đứng hai bên) hoặc "hàng ngang" (cùng đứng trước một người / sự kiện). Cùng địa điểm thì giữ nguyên bên đứng của mỗi người giữa các cảnh; chỉ đổi khi truyện có lý do.
10) GIỌNG: mỗi vai trong "cast" có "voice" = đúng một trong "nữ", "nam", "bé gái", "bé trai", "bà", "ông", theo tuổi và giới của VAI trong truyện.
11) ĐỪNG ghi camera, tọa độ, hiệu ứng, âm thanh, thời gian — Studio tự dựng.`;

const SCHEMA = hasEx => ['{', '  "title": "tên phim",', '  "outline": ["1. ai muốn gì → chuyện gì → hệ quả", "2. …"],',
  '  "cast": [ { "ref": "A", "name": "tên vai trong truyện", "character": "<id trong DANH SÁCH NHÂN VẬT>", "voice": "nữ" } ],', '  "scenes": [', '    {',
  '      "name": "tên cảnh", "beat": 1, "bg": "<id nền>", "caption": "Sáng hôm sau · sân nhà", "focus": "A",', '      "layout": "đối mặt", "stage": ["A", "B"],', '      "goal": "điều thay đổi khi hết cảnh",', '      "lines": [',
  '        { "who": "narrator", "text": "lời dẫn ngắn (nếu cần)", "focus": "A" },',
  '        { "who": "A", "text": "lời thoại", "emo": "vui"' + (hasEx ? ', "expr": "<id biểu cảm của A>"' : '') + ', "clip": "<id clip, tùy chọn>" },',
  '        { "who": "B", "text": "lời đáp", "emo": "ngạc nhiên"' + (hasEx ? ', "expr": "<id biểu cảm của B>"' : '') + ', "peak": true },',
  '        { "who": "A", "emo": "giận"' + (hasEx ? ', "expr": "<id biểu cảm của A>"' : '') + ', "hold": 2 }', '      ]', '    }', '  ]', '}'].join('\n');

export function buildPrompt(brief, cat, { scenes = 0, total = 0, lang = 'vi', animFilter = '', maxAnims = 80, maxBgs = 80 } = {}) {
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

${RULES(lang)}

TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: (1) outline đủ mọi nhịp của Ý TƯỞNG, đúng thứ tự? (2) mỗi cảnh một nơi, câu đầu nêu rõ tình huống, cuối cảnh có thay đổi? (3) người chưa biết truyện đọc từng câu có hiểu "nó / chuyện đó" là gì không? (4) mỗi vai luôn dùng đúng một ref và một nhân vật? (5) mỗi cảnh có đúng một "peak" và nét mặt đổi theo diễn biến? (6) mọi id lấy đúng từ DANH SÁCH?
Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

MẪU JSON:
${SCHEMA(hasEx)}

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
    if (!si.goal) W.push(t + 'thiếu "goal" (điều thay đổi khi hết cảnh).');
    if (i === 0 && !si.caption && !si.narr) W.push(t + 'cảnh đầu chưa có caption / lời dẫn giới thiệu bối cảnh.');
    if (i > 0 && si.newPlace && !si.caption && !si.narr) W.push(t + 'đổi nơi nhưng không có caption / lời dẫn báo trước.');
  });
}

/**
 * Chuẩn hóa JSON AI → cảnh Studio.
 * ctx: { subStyle (một mục SUBSTY[...].f), pool (nhân vật được gắn @, bỏ trống = cả thư viện), uid, CAMD, estDur(text, rate), lang, subs, subOpts(), dlgDefaults() }
 * Trả { title, scenes, warnings, exprCount, subCount, cuts, outline }.
 */
export function normalize(raw, cat, ctx = {}) {
  const W = [], uid = ctx.uid || (() => Math.random().toString(36).slice(2, 10));
  const est = (t, rate = 1) => (ctx.estDur ? ctx.estDur(t, rate) : Math.max(1, r2(String(t).length * TIMING.perChar)));
  const list = Array.isArray(raw && raw.scenes) ? raw.scenes : Array.isArray(raw) ? raw : null;
  if (!list || !list.length) throw new Error('Kịch bản không có mảng "scenes".');
  raw = Array.isArray(raw) ? { scenes: raw } : raw;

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
    const c = { m, nm: String(nm || m.name), v: castVoice(kind, ctx.lang || 'vi', nth) }; cast.set(String(ref), c); return c;
  };
  for (const [k, rc] of (Array.isArray(raw.cast) ? raw.cast : []).entries()) if (rc) addCast(rc.ref ?? String.fromCharCode(65 + k), rc.name || rc.role, rc.character || rc.id, rc.voice);
  const castOf = ref => {
    const r = String(ref ?? '').trim(); if (cast.has(r)) return cast.get(r);
    const byName = [...cast.values()].find(c => fold(c.nm) === fold(r) || fold(c.m.name) === fold(r)); if (byName) return byName;
    return addCast(r, r, null);
  };

  const idles = idleSet(cat.anims);
  if (!idles.length) W.push('Thư viện không có clip đứng yên / thở (idle) — nhân vật có thể bị T-pose.');
  const subsOn = ctx.subs !== false, SO = ctx.subOpts ? ctx.subOpts() : {}, SS = ctx.subStyle || {};
  const mkSub = (nm, text, st, dur, from, extra) => ({ id: uid(), type: 'dlg', ...(ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_MIN), rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true,
    who: nm || '', nm: SO.nm !== false, anim: SO.anim || 'none', animd: .35, text, lang: ctx.lang || 'vi', voice: '', start: st, dur, ...SS, ...(from ? { from } : {}), ...(extra || {}) });
  const bgCache = new Map(), noEx = new Set();
  let exprCount = 0, subCount = 0, cuts = 0, prevPlace = '';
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
      lines.push({ c, text, narr: isNar, emo: ln.emo, expr: ln.expr ?? ln.expression, clip: ln.clip, peak: !!ln.peak, hold: num(ln.hold, 2), focus: ln.focus });
    }
    let pk = false; for (const l of lines) if (l.peak) { if (pk || !l.text) l.peak = false; pk = true; }

    /* Ai có mặt: hero đứng giữa */
    const order = [], add = c => { if (c && !order.includes(c)) order.push(c); };
    const focusC = rs.focus ? castOf(rs.focus) : null;
    const firstSp = (lines.find(l => l.c) || {}).c;
    add(focusC || firstSp);
    for (const l of lines) { add(l.c); if (l.narr && l.focus) add(castOf(l.focus)); }
    for (const p of (rs.present || [])) add(castOf(p));
    const stage = (Array.isArray(rs.stage) ? rs.stage : []).map(r => cast.get(String(r).trim())).filter(Boolean);   // chỉ nhận vai đã khai, không tự thêm người
    for (const c of stage) add(c);
    if (order.length > LAYOUT.max) { W.push(tag + 'quá ' + LAYOUT.max + ' nhân vật — chỉ giữ ' + LAYOUT.max + ' người đầu.'); order.length = LAYOUT.max; }
    const chOf = new Map();
    let pos = layout(order.length);
    if (stage.length || rs.layout) {   // AI đã chọn chỗ đứng; người không có trong "stage" đứng tiếp bên phải
      const rank = c => { const i = stage.indexOf(c); return i < 0 ? stage.length + order.indexOf(c) : i; };
      const line = [...order].sort((a, b) => rank(a) - rank(b)), f = formation(rs.layout, line.length);
      pos = order.map(c => f[line.indexOf(c)]);
    }
    order.forEach((c, k) => {
      const m = c.m, ch = { id: uid(), file: m.custom ? m.custom.base : m.file, name: m.name, ...(m.custom ? { custom: { id: m.custom.id, dataPath: m.custom.dataPath, name: m.custom.name } } : {}),
        x: pos[k].x, z: pos[k].z, y: 0, rot: pos[k].rot, scale: 1, opacity: 1, rx: 0, rz: 0, sx: 1, sy: 1, sz: 1, lock: true, fixed: true, clips: [] };
      s.chars.push(ch); chOf.set(c, ch);
    });
    const heroCh = chOf.get(order[0]) || null;
    const castList = [...cast.values()], idleOf = new Map(order.map(c => [chOf.get(c), idles[castList.indexOf(c) % idles.length]]));   // cùng vai → cùng kiểu thở ở mọi cảnh

    /* Dựng thời gian */
    const caption = String(rs.caption || '').trim();
    let t = caption ? TIMING.capHold : TIMING.lead;
    const blocks = [], speech = [], exprEv = [], gest = new Map();
    let prev = heroCh, firstBlock = true;
    for (const l of lines) {
      const ch = l.c ? chOf.get(l.c) : null;
      if (l.c && !ch) continue;                                         // người bị cắt vì quá đông
      const dur = l.text ? est(l.text, l.c ? l.c.v.rate : 1) : clampN(l.hold, TIMING.reactMin, TIMING.reactMax);
      const fch = l.narr && l.focus ? chOf.get(castOf(l.focus)) : null;
      const target = ch || fch || prev || heroCh;
      const shot = firstBlock || l.narr ? 'medium' : l.peak ? 'xclose' : 'close';
      blocks.push({ target, shot, start: firstBlock ? 0 : t, end: t + dur + (l.text ? TIMING.gap : 0), peak: l.peak });
      if (l.text) speech.push({ ch, v: l.c && l.c.v, text: l.text, nm: l.narr ? '' : l.c.nm, start: t, dur });
      if (ch) {
        const ex = pickExpr(l.c.m.exprs, l.emo, l.expr);
        if (ex) exprEv.push({ ch, expr: ex.id, start: t, dur: dur + TIMING.gap * .6 });
        else if ((l.emo || l.expr) && !(l.c.m.exprs || []).length) noEx.add(l.c.m.name);
        if (l.clip) { const an = findBy(cat.anims, l.clip); if (an) { (gest.get(ch.id) || gest.set(ch.id, []).get(ch.id)).push({ an, start: t, dur: Math.max(.5, Math.min(num(an.dur, dur), dur + TIMING.gap)) }); } else W.push(tag + 'không tìm thấy clip “' + l.clip + '” — đã bỏ.'); }
      }
      prev = target; firstBlock = false; t += dur + (l.text ? TIMING.gap : 0);
    }
    const end = t + TIMING.tail;
    s.duration = Math.min(MAX_SCENE, Math.max(2, Math.ceil(end)));

    /* Camera: gộp các lượt liền nhau cùng người + cùng cỡ cảnh; các khối liền mạch, không chồng */
    const merged = [];
    for (const b of blocks) { const p = merged[merged.length - 1]; if (p && p.target === b.target && p.shot === b.shot && !b.peak) p.end = b.end; else merged.push({ ...b }); }
    merged.forEach((b, k) => { b.start = k ? merged[k - 1].end : 0; if (k === merged.length - 1) b.end = s.duration; });
    const camItems = merged.map(b => {
      const d = r2(b.end - b.start), mv = b.shot === 'xclose' ? 'push' : b.shot === 'close' && d >= 3.2 ? 'push' : 'none';
      return { id: uid(), type: 'cam', ...(ctx.CAMD || {}), target: b.target.id, shot: SHOTS.includes(b.shot) ? b.shot : 'medium', mv, fxk: 'none', start: r2(b.start), dur: Math.max(.5, d), yaw: 0, hgt: 0, fov: SHOT_FOV[b.shot] || 35, mva: b.shot === 'xclose' ? .8 : .45 };
    });
    if (camItems.length) s.tracks.push({ id: uid(), items: camItems }); cuts += Math.max(0, camItems.length - 1);

    /* Clip: đứng yên suốt cảnh, nhường chỗ cho cử chỉ rồi nối lại */
    for (const ch of s.chars) {
      const idle = idleOf.get(ch);
      const g = (gest.get(ch.id) || []).sort((a, b) => a.start - b.start); let cur = 0; const dd = s.duration;
      const putIdle = (a, b) => { if (idle && b - a > .15) ch.clips.push({ id: uid(), clip: idle.id, start: r2(a), dur: r2(b - a), loop: true }); };
      for (const x of g) { if (x.start < cur) continue; putIdle(cur, x.start); ch.clips.push({ id: uid(), clip: x.an.id, start: r2(x.start), dur: r2(x.dur), loop: false }); cur = x.start + x.dur; }
      putIdle(cur, dd);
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

    if (!s.chars.length) W.push(tag + 'cảnh không có nhân vật hợp lệ nào.');
    if (rs.goal) s.note = String(rs.goal).slice(0, 300);
    scenes.push(s);

    /* thông tin kiểm tra */
    const sp = lines.filter(l => l.text), speakers = new Set(lines.filter(l => l.c).map(l => l.c)); let run = 0, mx = 0, lastC = null;
    for (const l of sp) { if (l.c && l.c === lastC) run++; else run = 1; lastC = l.c; mx = Math.max(mx, run); }
    const place = key || ''; 
    info.push({ name: nm, speech: sp.length, speakers, run: mx, bg: !!bm, long: sp.filter(l => l.text.length > 160).length, dur: s.duration, goal: !!String(rs.goal || '').trim(), caption: !!caption, narr: lines.some(l => l.narr), newPlace: place !== prevPlace });
    prevPlace = place;
  });

  if (noEx.size) W.push('Chưa có skin / biểu cảm: ' + [...noEx].join(', ') + ' — mặt sẽ đơ. Gắn skin ở trang Custom.');
  checkStory(raw, info, W);
  return { title: String(raw.title || '').slice(0, 80), scenes, warnings: W, exprCount, subCount, cuts, outline: Array.isArray(raw.outline) ? raw.outline.map(String) : [] };
}
