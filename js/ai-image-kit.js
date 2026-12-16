/* Nhờ AI tạo ảnh: dựng prompt cho chatbot / công cụ ảnh (Gemini, ChatGPT, Dola…) — KHÔNG cần API key — và kiểm tra / chuẩn hóa ảnh nhận về.
   Ba loại:  'normal' ảnh thường (cảnh nền 2D hoặc đồ vật nền trơn) · 'pano' ảnh 360° equirectangular · 'expr' atlas biểu cảm 3×3 (36 biểu cảm = 4 atlas).
   Prompt: build(type, opts) → string. opts.lang = 'en' | 'vi'.
   Xử lý ảnh 360° (thuần số liệu RGBA, chạy được cả trong Node): seamScore, blendSeam, smoothPoles. Phần dùng canvas: fitRatio, rollHalf, drawStage.
   Vùng đứng của nhân vật: stageBox / stageQuad tính theo phép chiếu equirectangular thật (camera cao h, sàn phẳng) nên ghi % vị trí vào prompt và vẽ khung kiểm tra lên ảnh. */

export const TYPES = [
  {id: 'normal', icon: '🖼️', label: 'Ảnh thường'},
  {id: 'pano', icon: '🌐', label: 'Ảnh 360° chuẩn'},
  {id: 'expr', icon: '🙂', label: 'Ảnh biểu cảm (36)'}
];
export const DEFAULTS = {
  style: {en: 'anime style, clean 2D cel-shaded, soft even daylight', vi: 'anime, 2D cel-shaded sạch, ánh sáng ban ngày dịu và đều'},
  cam: 1.5, stageW: 4, stageD: 2, clear: 5
};
const T = (lang, en, vi) => (lang === 'vi' ? vi : en);
const num = (v, d, a, b) => { v = parseFloat(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const trim = s => String(s == null ? '' : s).trim();
const pct = v => Math.round(v * 100);

/* ================= 360°: hình học vùng đứng ================= */
/** Chiếu điểm mặt đất (x ngang, z phía trước camera, m) lên ảnh equirectangular: trả {x,y} trong 0..1 (gốc trên-trái, giữa ảnh = hướng trước mặt). */
export function groundToUV(x, z, h) {
  const az = Math.atan2(x, z), el = -Math.atan2(h, Math.hypot(x, z));
  return {x: 0.5 + az / (2 * Math.PI), y: 0.5 - el / Math.PI};
}
/** Hộp bao (0..1) của vùng đứng w×w m bắt đầu cách camera d m, camera cao h m. */
export function stageBox(h, w, d) {
  const near = groundToUV(0, d, h), far = groundToUV(0, d + w, h), corner = groundToUV(w / 2, d, h);
  return {x0: 1 - corner.x, x1: corner.x, y0: far.y, y1: near.y};
}
/** Đa giác viền vùng đứng (để vẽ khung kiểm tra), mỗi cạnh chia nhỏ vì phép chiếu cong. */
export function stageQuad(h, w, d, steps = 16) {
  const c = [[-w / 2, d], [w / 2, d], [w / 2, d + w], [-w / 2, d + w]], out = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    for (let s = 0; s < steps; s++) { const t = s / steps; out.push(groundToUV(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, h)); }
  }
  return out;
}

/* ================= Prompt: ảnh 360° ================= */
export function buildPano(o = {}) {
  const lang = o.lang === 'vi' ? 'vi' : 'en';
  const h = num(o.cam, DEFAULTS.cam, 0.5, 3), w = num(o.stageW, DEFAULTS.stageW, 1, 10), d = num(o.stageD, DEFAULTS.stageD, 1, 8), clear = num(o.clear, DEFAULTS.clear, 2, 20);
  const indoor = o.place === 'indoor', style = trim(o.style) || DEFAULTS.style[lang], scene = trim(o.scene);
  const b = stageBox(h, w, d), pos = T(lang,
    `Seen in the image this patch is a clean empty area in the middle, roughly ${pct(b.x0)}%–${pct(b.x1)}% of the width and ${pct(b.y0)}%–${pct(b.y1)}% of the height (measured from the top-left).`,
    `Trên ảnh, vùng này là một khoảng trống sạch nằm chính giữa, khoảng ${pct(b.x0)}%–${pct(b.x1)}% bề ngang và ${pct(b.y0)}%–${pct(b.y1)}% bề cao (tính từ góc trên-trái).`);
  const dirs = [['front', 'Phía trước (giữa ảnh, ở xa)', o.front], ['right', 'Bên phải', o.right], ['back', 'Phía sau (hai mép ảnh)', o.back], ['left', 'Bên trái', o.left]]
    .filter(x => trim(x[2])).map(x => '- ' + T(lang, {front: 'Front (image center, far away)', right: 'Right', back: 'Back (the two image edges)', left: 'Left'}[x[0]], x[1]) + ': ' + trim(x[2]));
  const L = [];
  L.push(T(lang,
    `Create a seamless 360° equirectangular panorama (full sphere, exactly 2:1 aspect ratio, 360° horizontal × 180° vertical) to be used as the environment background of a 3D animation scene.`,
    `Tạo một ảnh toàn cảnh 360° dạng equirectangular liền mạch (cả hình cầu, tỉ lệ khung hình chính xác 2:1, phủ 360° ngang × 180° dọc) dùng làm nền môi trường cho cảnh hoạt hình 3D.`));
  L.push('');
  L.push(T(lang, 'SCENE: ', 'CẢNH: ') + (scene || T(lang, '(describe the place here)', '(mô tả địa điểm ở đây)')) + (indoor ? T(lang, ' Indoor space.', ' Không gian trong nhà.') : T(lang, ' Outdoor space.', ' Không gian ngoài trời.')));
  L.push('');
  L.push(T(lang, 'CAMERA:', 'MÁY ẢNH:'));
  L.push(T(lang,
    `- Camera at human eye height (${h} m), perfectly level: no tilt, no roll. The horizon is exactly on the horizontal center line of the image.\n- The left and right edges continue into each other: no seam, nothing cut in half at the edges.\n- ${indoor ? 'Ceiling at the very top and floor at the very bottom' : 'Sky at the very top and ground at the very bottom'}, with natural equirectangular distortion. Keep the top 8% and bottom 8% of the image plain and simple (no objects, no tripod, no logo).`,
    `- Máy ảnh đặt ở độ cao mắt người (${h} m), thẳng ngang hoàn toàn: không nghiêng, không xoay. Đường chân trời nằm đúng đường ngang giữa ảnh.\n- Hai mép trái và phải nối liền nhau: không có đường nối, không có vật bị cắt đôi ở mép.\n- ${indoor ? 'Trần ở trên cùng, sàn ở dưới cùng' : 'Bầu trời ở trên cùng, mặt đất ở dưới cùng'}, với độ méo equirectangular tự nhiên. 8% trên cùng và 8% dưới cùng của ảnh để đơn giản, trống (không đồ vật, không chân máy, không logo).`));
  L.push('');
  L.push(T(lang, 'CHARACTER STAGE (most important):', 'KHU ĐỨNG CHO NHÂN VẬT (rất quan trọng):'));
  L.push(T(lang,
    `- Directly in front of the camera, in the center of the image and slightly below the horizon, leave one flat, open, completely empty patch of ground about ${w} m × ${w} m, starting about ${d} m from the camera. ${pos}\n- The ground there is one single flat plane at one height (no steps, slopes, hills or raised platforms) with a plain simple surface and even soft light.\n- It contains no objects, furniture, plants, puddles, cracks, cast shadows, busy patterns or strong reflections.\n- Every wall, object or tree stays at least ${clear} m away from this patch. The ground outside it may have more detail, and the floor stays one continuous flat plane all the way to the walls / horizon.`,
    `- Ngay trước máy ảnh, ở giữa ảnh, hơi dưới đường chân trời, chừa một vùng mặt đất phẳng, thoáng, hoàn toàn trống, rộng khoảng ${w} m × ${w} m, bắt đầu cách máy ảnh khoảng ${d} m. ${pos}\n- Mặt đất ở đó là một mặt phẳng duy nhất, cùng một độ cao (không bậc thang, không dốc, không đồi, không bục nâng), bề mặt đơn giản, ánh sáng đều và mềm.\n- Không đồ vật, không đồ nội thất, không cây, không vũng nước, không vết nứt, không bóng đổ, không hoa văn rối, không phản chiếu mạnh.\n- Mọi bức tường, đồ vật, cây cách vùng này ít nhất ${clear} m. Phần mặt đất bên ngoài có thể nhiều chi tiết hơn, nhưng sàn vẫn là một mặt phẳng liền mạch đến tận tường / chân trời.`));
  L.push('');
  L.push(T(lang, 'CONTENT BY DIRECTION: each direction has only 1–3 main objects, placed against a wall or far away; nothing large near the camera. Keep the rest of each direction simple.', 'NỘI DUNG THEO HƯỚNG NHÌN: mỗi hướng chỉ 1–3 vật chính, đặt sát tường hoặc ở xa; không đặt vật lớn gần máy ảnh. Phần còn lại của mỗi hướng giữ đơn giản.'));
  if (dirs.length) L.push(...dirs);
  L.push('');
  L.push(T(lang, 'STYLE: ', 'PHONG CÁCH: ') + style + T(lang, '. Overall lighting soft, even and diffuse (no harsh sun, no long hard shadows). Highest possible resolution, crisp and sharp.', '. Ánh sáng tổng thể dịu, đều, khuếch tán (không nắng gắt, không bóng đổ dài cứng). Độ phân giải cao nhất có thể, nét.'));
  L.push('');
  L.push(T(lang, 'DO NOT INCLUDE: people, characters, text, logos, watermarks, borders, frames, vignette, blur, depth-of-field, motion blur, lens flare, fisheye circles, cube-map or multi-panel layouts, a visible stitching line.', 'KHÔNG CÓ: người, nhân vật, chữ, logo, watermark, viền, khung, vignette, mờ nhòe, xóa phông, lens flare, hình tròn fisheye, bố cục cube-map hay nhiều ô, đường ghép nối.'));
  return L.join('\n');
}

/* ================= Prompt: ảnh thường ================= */
export const ASPECTS = [['16:9', '16:9 (ngang, nền phim)'], ['9:16', '9:16 (dọc)'], ['4:3', '4:3'], ['1:1', '1:1 (vuông)'], ['21:9', '21:9 (siêu rộng)']];
export function buildNormal(o = {}) {
  const lang = o.lang === 'vi' ? 'vi' : 'en', style = trim(o.style) || DEFAULTS.style[lang], desc = trim(o.desc), ar = o.aspect || '16:9';
  const L = [];
  if (o.purpose === 'object') {
    const bg = trim(o.bg) || T(lang, 'white', 'trắng');
    L.push(T(lang, `Create a single ${style} 2D illustration of: ${desc || '(describe the object here)'}.`, `Tạo một hình minh họa 2D (${style}) duy nhất của: ${desc || '(mô tả đồ vật ở đây)'}.`));
    L.push(T(lang,
      `- Aspect ratio ${ar}. The whole object is visible, centered, with a comfortable margin around it.\n- Perfectly flat solid ${bg} background: no gradient, no floor, no shadow, no reflection. Clean crisp edges so the background is easy to remove.\n- Front or three-quarter view, even soft lighting, highest possible resolution.\n- No text, logos, watermarks, borders, hands or people.`,
      `- Tỉ lệ khung hình ${ar}. Thấy trọn đồ vật, đặt chính giữa, chừa lề thoải mái xung quanh.\n- Nền ${bg} phẳng hoàn toàn: không chuyển màu, không sàn, không bóng đổ, không phản chiếu. Đường viền sạch, nét để dễ xóa nền.\n- Nhìn chính diện hoặc 3/4, ánh sáng đều và mềm, độ phân giải cao nhất có thể.\n- Không chữ, logo, watermark, viền, tay hay người.`));
    return L.join('\n');
  }
  L.push(T(lang, `Create a ${ar} ${style} background illustration for a 3D animation scene: ${desc || '(describe the place here)'}.`, `Tạo một ảnh nền minh họa ${style} tỉ lệ ${ar} cho cảnh hoạt hình 3D: ${desc || '(mô tả địa điểm ở đây)'}.`));
  L.push('');
  L.push(T(lang, 'CAMERA: eye-level (about 1.5 m high), perfectly horizontal, no tilt. The horizon / back wall base sits at roughly 45% of the image height.', 'MÁY ẢNH: ngang tầm mắt (cao khoảng 1,5 m), thẳng ngang, không nghiêng. Đường chân trời / chân tường phía sau nằm ở khoảng 45% chiều cao ảnh.'));
  if (o.stage !== false) {
    L.push('');
    L.push(T(lang,
      'CHARACTER STANDING AREA: the lower center of the image is one wide, flat, clear patch of floor / ground (about a third of the image width) with a simple surface and even soft light: no objects, cast shadows, puddles or busy patterns. The ground is one continuous flat plane (no steps or slopes) so a character placed there stands naturally and never looks floating or sunk into the floor.',
      'KHU NHÂN VẬT ĐỨNG: phần dưới – giữa ảnh là một vùng sàn / mặt đất phẳng, thoáng, trống (khoảng 1/3 bề ngang ảnh), bề mặt đơn giản, ánh sáng đều và mềm: không đồ vật, không bóng đổ, không vũng nước, không hoa văn rối. Mặt đất là một mặt phẳng liền mạch (không bậc, không dốc) để nhân vật đặt vào đứng tự nhiên, không bị lơ lửng hay lún xuống sàn.'));
  }
  L.push('');
  L.push(T(lang,
    'SCALE: realistic human scale so a 1.6 m tall character looks right: doors about 2 m, tables about 0.75 m, chairs about 0.45 m (seat height). Large objects stay at the sides or far away; nothing oversized in the foreground. Show clear floor perspective lines.',
    'TỈ LỆ: đúng cỡ người thật để nhân vật cao 1,6 m trông hợp lý: cửa cao khoảng 2 m, bàn khoảng 0,75 m, ghế (mặt ngồi) khoảng 0,45 m. Vật lớn đặt ở hai bên hoặc ở xa; không vật quá khổ ở tiền cảnh. Thấy rõ đường phối cảnh của sàn.'));
  L.push('');
  L.push(T(lang, 'Highest possible resolution, crisp. Do not include people, characters, text, logos, watermarks, borders, vignette or blur.', 'Độ phân giải cao nhất có thể, nét. Không có người, nhân vật, chữ, logo, watermark, viền, vignette hay mờ nhòe.'));
  return L.join('\n');
}

/* ================= Prompt: atlas biểu cảm ================= */
/* [tên VI (khớp sheet-kit.NAME_SETS), tên EN, công thức EN, công thức VI] — mỗi công thức khác nhau ở mắt + mày + miệng để các biểu cảm cùng nhóm không giống nhau. */
export const EXPRESSIONS = [
  [
    ['Bình thường', 'Neutral', 'relaxed open eyes looking straight ahead, brows level and relaxed, small gently closed mouth', 'mắt mở thư giãn nhìn thẳng, lông mày ngang thả lỏng, miệng nhỏ khép nhẹ'],
    ['Mỉm cười', 'Gentle Smile', 'eyes softly curved, brows slightly raised, closed-mouth smile with upturned corners', 'mắt cong nhẹ, lông mày hơi nhướn, miệng khép cười với khóe cong lên'],
    ['Cười lớn', 'Big Laugh', 'eyes narrowed into happy arcs, brows raised high, mouth wide open showing teeth and tongue', 'mắt híp cong vui, lông mày nhướn cao, miệng há rộng lộ răng và lưỡi'],
    ['Cười nhắm mắt', 'Closed-Eye Laugh', 'both eyes shut as upward arcs (^ ^), cheeks lifted, wide laughing mouth, blush', 'hai mắt nhắm thành vòng cung hướng lên (^ ^), má nhấc lên, miệng cười há rộng, má hồng'],
    ['Vui phấn khích', 'Excited', 'big wide eyes full of sparkle highlights, brows high, open beaming smile, strong blush', 'mắt to long lanh nhiều điểm sáng, lông mày cao, miệng cười há tươi, má hồng đậm'],
    ['Tinh nghịch', 'Playful', 'one eye winking (closed), the other open, brows uneven, grin with the tongue stuck out to one side', 'một mắt nháy (nhắm), một mắt mở, lông mày lệch nhau, cười nhe lè lưỡi sang một bên'],
    ['Tự mãn', 'Smug', 'half-lidded eyes glancing sideways, one brow raised, one-sided smirk', 'mắt lim dim liếc ngang, một lông mày nhướn, nhếch môi một bên'],
    ['Xấu hổ', 'Embarrassed', 'eyes looking away, brows tilted up in the middle, small wavy mouth, heavy blush with hatch lines, one sweat drop', 'mắt nhìn lảng đi, lông mày xếch lên ở giữa, miệng nhỏ gợn sóng, má hồng đậm có nét gạch, một giọt mồ hôi'],
    ['Cười gian', 'Mischievous Grin', 'eyes narrowed, brows slanted slightly down toward the center, wide sly grin showing a small fang, light blush', 'mắt híp, lông mày hơi chúc vào giữa, cười gian rộng lộ một răng nanh nhỏ, má hồng nhẹ']
  ], [
    ['Buồn bã', 'Sad', 'eyes looking down, inner brow ends raised (sad slope), small downturned mouth', 'mắt nhìn xuống, đầu trong lông mày nhướn (dốc buồn), miệng nhỏ trề xuống'],
    ['Tủi thân', 'Hurt Feelings', 'big glossy eyes with trembling highlights, brows sharply tilted up in the middle, lower lip pushed out in a pout', 'mắt to ướt long lanh, lông mày xếch mạnh lên ở giữa, môi dưới trề ra hờn dỗi'],
    ['Thất vọng', 'Disappointed', 'half-closed eyes looking down and aside, brows flat and drooping, flat mouth with slightly lowered corners, a few gloom lines', 'mắt khép một nửa nhìn xuống lệch bên, lông mày phẳng rủ xuống, miệng phẳng khóe hơi xệ, vài nét u ám'],
    ['Khóc', 'Crying', 'eyes teary, a stream of tears running down each cheek, brows slanted up inside, mouth open and downturned', 'mắt rưng rưng, mỗi bên má một dòng nước mắt, lông mày xếch lên phía trong, miệng mở trề xuống'],
    ['Khóc nức nở', 'Sobbing', 'eyes tightly shut as wavy lines, big waterfall tears, mouth wide open wailing, blush', 'mắt nhắm chặt thành nét gợn sóng, nước mắt chảy như thác, miệng há to gào khóc, má hồng'],
    ['Lo lắng', 'Worried', 'eyes open glancing aside, brows strongly angled up in the middle, small wobbly mouth, one sweat drop', 'mắt mở liếc sang bên, lông mày xếch mạnh lên ở giữa, miệng nhỏ run run, một giọt mồ hôi'],
    ['Sợ hãi', 'Scared', 'wide eyes with tiny shrunken pupils, brows raised high and bent, mouth slightly open and trembling, pale blue vertical shade lines', 'mắt mở to đồng tử nhỏ xíu, lông mày nhướn cao và gập, miệng hé run, vài nét gạch dọc xanh nhạt'],
    ['Hoảng loạn', 'Panicked', 'huge round eyes with dot pupils, brows extremely high, mouth wide open screaming, several sweat drops', 'mắt tròn khổng lồ đồng tử chấm nhỏ, lông mày rất cao, miệng há to hét, nhiều giọt mồ hôi'],
    ['Tuyệt vọng', 'Desperate', 'hollow empty eyes with dark shading above, brows drooping heavily, mouth slightly open and sagging, tears pooling', 'mắt trống rỗng có bóng tối phía trên, lông mày rủ nặng, miệng hé xệ xuống, nước mắt đọng']
  ], [
    ['Giận dữ', 'Angry', 'eyes narrowed and sharp, brows slanted down toward the center, tightly closed frowning mouth', 'mắt híp sắc, lông mày chúc xuống vào giữa, miệng mím chặt trề xuống'],
    ['Nổi điên', 'Furious', 'glaring eyes with tiny white pupils, deep V brows, mouth wide open roaring with sharp teeth, anger vein mark, red flush', 'mắt trừng đồng tử trắng nhỏ, lông mày chữ V sâu, miệng há to gầm lộ răng nhọn, dấu gân giận, mặt đỏ'],
    ['Cau có', 'Grumpy', 'half-lidded eyes, brows low and slightly tilted, lopsided pouting mouth, puffed cheeks', 'mắt lim dim, lông mày thấp hơi nghiêng, miệng bĩu lệch, má phồng'],
    ['Khó chịu', 'Annoyed', 'half-closed flat stare, one brow lowered and the other slightly raised, tight flat mouth with one corner down, a small irritation mark', 'mắt nửa khép nhìn phẳng lì, một mày hạ một mày hơi nhướn, miệng mím phẳng một khóe xệ, một dấu bực nhỏ'],
    ['Chán ghét', 'Disgusted', 'eyes squeezed, brows pinched down, scrunched look, wavy open mouth with the tongue slightly out, a few wavy lines', 'mắt nheo chặt, lông mày chau xuống, mặt nhăn, miệng mở gợn sóng thè lưỡi nhẹ, vài nét gợn sóng'],
    ['Khinh thường', 'Contempt', 'half-lidded eyes looking down sideways, one brow raised, one mouth corner pulled up in a sneer', 'mắt lim dim nhìn xuống liếc ngang, một mày nhướn, một khóe miệng kéo lên khinh khỉnh'],
    ['Nghi ngờ', 'Suspicious', 'narrowed sideways glance, one brow lowered one raised, small flat tilted mouth', 'mắt híp liếc ngang, một mày hạ một mày nhướn, miệng nhỏ phẳng hơi nghiêng'],
    ['Ghen tị', 'Jealous', 'narrowed side glare, brows angled down, puffed cheeks, tight pouting mouth, a tiny anger mark, slight blush', 'mắt híp liếc hằn học, lông mày chúc xuống, má phồng, miệng bĩu mím chặt, một dấu giận nhỏ, má hồng nhẹ'],
    ['Nham hiểm', 'Evil Grin', 'sharp narrowed eyes with glinting highlights, brows slanted sharply down, very wide sinister grin with sharp teeth, dark shade lines on the upper cheeks', 'mắt híp sắc có điểm sáng lóe, lông mày chúc xuống mạnh, cười nham hiểm rất rộng lộ răng nhọn, vệt bóng tối trên má']
  ], [
    ['Ngạc nhiên', 'Surprised', 'wide round eyes with small pupils, brows raised high, small round "o" mouth', 'mắt tròn mở to đồng tử nhỏ, lông mày nhướn cao, miệng nhỏ tròn chữ "o"'],
    ['Bối rối', 'Confused', 'eyes looking up aside, brows uneven (one up, one down), wavy squiggle mouth, a small sweat drop', 'mắt nhìn lên lệch bên, lông mày lệch nhau (một lên một xuống), miệng gợn sóng ngoằn ngoèo, một giọt mồ hôi nhỏ'],
    ['Ngơ ngác', 'Blank Expression', 'plain round dot eyes without highlights, flat brows, tiny flat dot-like mouth, nothing else', 'mắt chấm tròn trơn không điểm sáng, lông mày phẳng, miệng chấm nhỏ phẳng, không thêm gì khác'],
    ['Suy nghĩ', 'Thinking', 'eyes looking up to one side, one brow raised, small pursed mouth pushed to one side', 'mắt nhìn lên một bên, một mày nhướn, miệng nhỏ chu lệch sang một bên'],
    ['Nghi hoặc', 'Doubtful', 'half-lidded sideways glance, brows lifted unevenly, thin flat mouth with one corner twisted, one sweat drop', 'mắt lim dim liếc ngang, lông mày nhướn lệch, miệng mỏng phẳng một khóe méo, một giọt mồ hôi'],
    ['Buồn ngủ', 'Sleepy', 'heavy half-closed drooping lids, brows relaxed and lowered, mouth open in a big yawn oval', 'mi mắt nặng trĩu khép nửa, lông mày thả lỏng hạ thấp, miệng mở hình oval ngáp to'],
    ['Mệt mỏi', 'Exhausted', 'lifeless half-closed eyes with dark under-eye lines, brows drooping, mouth slightly open in a flat exhale', 'mắt vô hồn khép nửa có quầng thâm, lông mày rủ, miệng hé thở dài phẳng'],
    ['Nhắm mắt thư giãn', 'Relaxed Closed Eyes', 'eyes gently closed as soft downward curves, brows soft and slightly raised, calm faint smile', 'mắt nhắm nhẹ thành nét cong xuống mềm, lông mày mềm hơi nhướn, mỉm cười bình yên'],
    ['Lạnh lùng', 'Cold Expression', 'sharp narrow unemotional eyes staring straight, brows low and straight, thin straight mouth, no blush', 'mắt sắc hẹp không cảm xúc nhìn thẳng, lông mày thấp thẳng, miệng mỏng thẳng, không má hồng']
  ]
];
export const ATLAS_TITLES = [['Vui vẻ & tích cực', 'Happy & Positive'], ['Buồn & sợ hãi', 'Sad & Fearful'], ['Tức giận & tiêu cực', 'Angry & Negative'], ['Cảm xúc đặc biệt', 'Special Emotions']];

export function buildExpression(o = {}) {
  const lang = o.lang === 'vi' ? 'vi' : 'en', n = Math.min(4, Math.max(1, parseInt(o.atlas, 10) || 1)), set = EXPRESSIONS[n - 1], hex = trim(o.bg), extra = trim(o.extra);
  const bg = hex ? T(lang, `solid flat color ${hex}`, `một màu phẳng ${hex}`) : T(lang, 'one solid flat color equal to the skin color of the reference face', 'một màu phẳng đúng bằng màu da của khuôn mặt tham khảo');
  const L = [];
  L.push(T(lang,
    `You are a character texture artist. Use the attached reference image as the only source of truth for this character's face design. Create ONE square image (1:1, highest possible resolution): a 3 × 3 texture atlas of 9 different facial expressions of THIS SAME character (Atlas ${n} of 4 — ${ATLAS_TITLES[n - 1][1]}).`,
    `Bạn là chuyên gia texture nhân vật. Dùng ảnh tham khảo đính kèm làm nguồn duy nhất cho thiết kế khuôn mặt. Tạo MỘT ảnh vuông (1:1, độ phân giải cao nhất có thể): atlas texture 3 × 3 gồm 9 biểu cảm khác nhau của CHÍNH nhân vật đó (Atlas ${n}/4 — ${ATLAS_TITLES[n - 1][0]}).`));
  L.push('');
  L.push(T(lang, 'IDENTITY (highest priority): keep exactly the same art style, eye design / shape / color, lash style and thickness, skin color and shading, nose shape, line style and level of detail, and the same proportions and spacing between eyes, nose and mouth as the reference. All 9 faces must look like the same character.',
    'NHẬN DẠNG (ưu tiên cao nhất): giữ y nguyên phong cách vẽ, thiết kế / hình dáng / màu mắt, kiểu và độ dày lông mi, màu da và cách đổ bóng, hình mũi, kiểu đường nét và độ chi tiết, cùng tỉ lệ và khoảng cách giữa mắt – mũi – miệng như ảnh tham khảo. Cả 9 khuôn mặt phải trông là cùng một nhân vật.'));
  L.push('');
  L.push(T(lang, `EACH CELL: only the facial features — left eye, right eye, both eyebrows, nose, mouth and cheek blush that suits the emotion — drawn on ${bg}. The background is perfectly flat and identical in every cell (no gradient, no shadow, no lighting difference). A face is just the features: no head outline, hair, ears, neck, body, no cell borders or dividing lines, no text, numbers or labels.`,
    `MỖI Ô: chỉ có các bộ phận trên mặt — mắt trái, mắt phải, hai lông mày, mũi, miệng và má hồng hợp cảm xúc — vẽ trên ${bg}. Nền phẳng hoàn toàn và giống hệt nhau ở mọi ô (không chuyển màu, không bóng đổ, không khác biệt ánh sáng). Một khuôn mặt chỉ gồm các bộ phận: không đường viền đầu, tóc, tai, cổ, cơ thể, không đường viền ô hay đường chia, không chữ, số hay nhãn.`));
  L.push('');
  L.push(T(lang, 'FIXED COORDINATES (the textures are swapped on one 3D model, so nothing may drift): the eye centers, the distance between the eyes, the nose position, the mouth center and the eyebrow area are at exactly the same place in all 9 cells' + (n > 1 ? ' and identical to Atlas 01' : '') + '. Never shift, scale or rotate a whole face. Only the eye shape / openness / gaze, eyelids, eyebrow angle and height, and mouth shape change, plus blush, tears, sweat or wrinkles where the emotion needs them.',
    'TỌA ĐỘ CỐ ĐỊNH (texture được thay trên cùng một model 3D nên không được lệch): tâm hai mắt, khoảng cách giữa hai mắt, vị trí mũi, tâm miệng và vùng lông mày nằm đúng cùng một chỗ ở cả 9 ô' + (n > 1 ? ' và trùng với Atlas 01' : '') + '. Không dịch chuyển, phóng to hay xoay cả khuôn mặt. Chỉ thay đổi hình dạng / độ mở / hướng nhìn của mắt, mí mắt, góc và độ cao lông mày, hình miệng, cộng thêm má hồng, nước mắt, mồ hôi, nếp nhăn khi cảm xúc cần.'));
  L.push('');
  L.push(T(lang, 'LAYOUT: 3 columns × 3 rows of equal cells, reading order left → right, top → bottom. Each face is centered in its cell and fills about 60% of the cell, leaving a wide empty margin of the background color on every side, so no feature touches or crosses into a neighbouring cell.',
    'BỐ CỤC: lưới 3 cột × 3 hàng, các ô bằng nhau, thứ tự đọc trái → phải, trên → dưới. Mỗi khuôn mặt nằm chính giữa ô và chiếm khoảng 60% ô, chừa lề trống rộng bằng màu nền ở mọi phía để không bộ phận nào chạm hay tràn sang ô bên cạnh.'));
  L.push('');
  L.push(T(lang, 'THE 9 EXPRESSIONS (in this order):', '9 BIỂU CẢM (đúng thứ tự):'));
  set.forEach((e, i) => L.push((i + 1) + '. ' + T(lang, e[1] + ' — ' + e[2], e[0] + ' (' + e[1] + ') — ' + e[3])));
  L.push('');
  L.push(T(lang, 'QUALITY: strictly frontal view, crisp clear eyes / brows / mouth, every expression clearly different even at thumbnail size. Each one differs in eyes AND brows AND mouth (not just the mouth), and expressions in the same group have their own nuance rather than being one expression at different intensities. Add no accessories, no extra characters; no repeated or merged expressions.',
    'CHẤT LƯỢNG: nhìn chính diện tuyệt đối, mắt / lông mày / miệng rõ nét, mỗi biểu cảm khác biệt rõ kể cả khi nhìn ở cỡ nhỏ. Mỗi biểu cảm khác nhau ở cả mắt, lông mày VÀ miệng (không chỉ miệng); các biểu cảm cùng nhóm có sắc thái riêng chứ không phải một biểu cảm đổi cường độ. Không thêm phụ kiện, không thêm nhân vật; không lặp hay ghép biểu cảm.'));
  if (n > 1) { L.push(''); L.push(T(lang, 'CONSISTENCY: Atlas 01 is also attached. Copy its exact face placement, feature size, line style, background color and cell layout so this atlas lines up with it perfectly; only the expressions differ.', 'ĐỒNG BỘ: Atlas 01 cũng được đính kèm. Sao chép chính xác vị trí khuôn mặt, cỡ các bộ phận, nét vẽ, màu nền và bố cục ô của nó để atlas này khớp hoàn toàn; chỉ khác nhau ở biểu cảm.')); }
  if (extra) { L.push(''); L.push(T(lang, 'EXTRA NOTE: ', 'GHI CHÚ THÊM: ') + extra); }
  return L.join('\n');
}

export function build(type, o) { return type === 'pano' ? buildPano(o) : type === 'expr' ? buildExpression(o) : buildNormal(o); }

/* Lời giải thích hiển thị trong giao diện: nên đính kèm gì, vì sao prompt viết như vậy. */
export const NOTES = {
  normal: ['Cảnh nền: đặt “KHU NHÂN VẬT ĐỨNG” là sàn phẳng một mặt + mốc tỉ lệ người (cửa ~2 m, bàn ~0,75 m) → nhân vật đưa vào không bị quá to hay lún / lơ lửng so với sàn.', 'Đồ vật rời: nền một màu phẳng, không bóng đổ → xóa nền dễ.', 'Nên chọn tỉ lệ khung trùng tỉ lệ cảnh Studio (thường 16:9).'],
  pano: ['Các chatbot / công cụ ảnh KHÔNG đảm bảo ra đúng 2:1 và liền mạch. Hãy chọn tỉ lệ rộng nhất có thể (21:9 / 2:1), rồi dùng bước ③ để ép về 2:1 + làm mượt mép nối + xem thử.', 'Studio dựng sàn ảnh 360° thành mặt phẳng ở độ cao máy chụp (ô “Gắn sàn ảnh vào sàn nhân vật” = đúng số m bạn nhập ở đây) → sàn phải là MỘT mặt phẳng, không bậc / dốc.', 'Số mét được quy ra % vị trí trên ảnh (máy tính phép chiếu thật) vì AI hiểu “khoảng 40–60% bề ngang” tốt hơn “4 m × 4 m”. Khung kiểm tra ở bước ③ vẽ đúng vùng này lên ảnh nhận về.'],
  expr: ['Atlas 01 làm trước. Với Atlas 02–04: đính kèm CẢ ảnh tham khảo gốc lẫn Atlas 01 đã ưng ý để AI giữ nguyên tọa độ — đây là chỗ hay lệch nhất giữa 4 ảnh.', 'Điền mã màu da (lấy bằng công cụ chấm màu từ ảnh gốc) để nền 4 atlas giống hệt; trang Skin & biểu cảm xóa nền theo màu này.', 'Mỗi biểu cảm có công thức mắt – mày – miệng riêng; nếu AI vẽ hai ô giống nhau, yêu cầu vẽ lại riêng ô đó.', 'Ảnh nhận về: vào Skin & biểu cảm → nhập ảnh gộp (lưới 3 × 3, tên đã khớp bộ 36 biểu cảm).']
};

/* ================= Xử lý ảnh 360° (RGBA, Uint8ClampedArray) ================= */
/** Độ lệch giữa cột cuối và cột đầu so với độ lệch giữa hai cột liền kề bình thường. ratio ≈ 1 = liền mạch; ≥ 3 = lộ đường nối. Bỏ 12% trên / dưới (cực chỉ là màu đơn). */
export function seamScore(data, w, h) {
  const y0 = Math.floor(h * 0.12), y1 = Math.ceil(h * 0.88), px = (x, y, c) => data[(y * w + x) * 4 + c];
  let edge = 0, norm = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let c = 0; c < 3; c++) {
    edge += Math.abs(px(w - 1, y, c) - px(0, y, c));
    norm += (Math.abs(px(1, y, c) - px(0, y, c)) + Math.abs(px(w - 1, y, c) - px(w - 2, y, c))) / 2; n++;
  }
  edge /= n; norm /= n;
  const ratio = edge / Math.max(norm, 1);
  return {edge, norm, ratio, verdict: ratio < 1.6 ? 'ok' : ratio < 3.5 ? 'warn' : 'bad'};
}
/** Làm hai mép nối nhau: tính chênh lệch từng hàng giữa cột cuối và cột đầu (làm trơn theo chiều dọc), chia đôi rồi tắt dần trong vùng rộng frac·w. Sửa lệch sáng / màu; vật bị cắt đôi ở mép thì phải vẽ lại. */
export function blendSeam(data, w, h, frac = 0.08) {
  const B = Math.max(2, Math.min(Math.floor(w / 2) - 1, Math.round(w * frac))), r = Math.max(1, Math.round(h * 0.004));
  for (let c = 0; c < 3; c++) {
    const d = new Float32Array(h);
    for (let y = 0; y < h; y++) d[y] = data[(y * w + w - 1) * 4 + c] - data[(y * w) * 4 + c];
    const ds = new Float32Array(h);
    for (let y = 0; y < h; y++) { let s = 0, k = 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) { s += d[j]; k++; } ds[y] = s / k; }
    for (let y = 0; y < h; y++) for (let x = 0; x < B; x++) {
      const il = (y * w + x) * 4 + c, ir = (y * w + (w - B + x)) * 4 + c, e = ds[y] / 2;
      const v1 = data[il] + e * (1 - x / B), v2 = data[ir] - e * ((x + 1) / B);
      data[il] = v1 < 0 ? 0 : v1 > 255 ? 255 : v1; data[ir] = v2 < 0 ? 0 : v2 > 255 ? 255 : v2;
    }
  }
  return data;
}
/** Làm phẳng vùng cực (đỉnh / đáy): kéo dần các hàng sát cực về màu trung bình của hàng, bớt méo / xoáy ở thiên đỉnh và thiên để. */
export function smoothPoles(data, w, h, frac = 0.04) {
  const P = Math.max(1, Math.round(h * frac));
  for (let k = 0; k < P; k++) {
    const t = Math.pow(1 - k / P, 1.5);
    for (const y of [k, h - 1 - k]) {
      const m = [0, 0, 0]; for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) m[c] += data[(y * w + x) * 4 + c];
      for (let c = 0; c < 3; c++) m[c] /= w;
      for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const i = (y * w + x) * 4 + c; data[i] = data[i] * (1 - t) + m[c] * t; }
    }
  }
  return data;
}

/* ================= Phần dùng canvas (chỉ chạy trong trình duyệt) ================= */
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/** Đưa ảnh về đúng 2:1. mode 'stretch' = kéo giãn ngang (giữ trọn nội dung, hợp ảnh 16:9 / 21:9 hơi lệch); 'crop' = cắt bớt trên / dưới. */
export function fitRatio(src, mode = 'stretch', maxW = 8192) {
  const w = src.width, h = src.height;
  if (Math.abs(w / h - 2) < 0.01) return src;
  let cw, ch;
  if (mode === 'crop') { if (w / h > 2) { ch = h; cw = h * 2; } else { cw = w; ch = w / 2; } const c = mk(cw, ch); c.getContext('2d').drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height); return c; }
  cw = Math.max(w, h * 2); ch = cw / 2; const k = Math.min(1, maxW / cw); cw *= k; ch *= k;
  const c = mk(cw, ch), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h, 0, 0, c.width, c.height); return c;
}
/** Xử lý đầy đủ: ép 2:1 → (tuỳ chọn) làm mượt mép nối → (tuỳ chọn) làm phẳng cực. Trả canvas mới + số đo mép trước / sau. */
export function process360(src, opt = {}) {
  const fit = opt.fit === false ? src : fitRatio(src, opt.fit || 'stretch'), c = mk(fit.width, fit.height), x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(fit, 0, 0); const img = x.getImageData(0, 0, c.width, c.height), before = seamScore(img.data, c.width, c.height);
  if (opt.blend > 0) blendSeam(img.data, c.width, c.height, opt.blend);
  if (opt.poles > 0) smoothPoles(img.data, c.width, c.height, opt.poles);
  const after = seamScore(img.data, c.width, c.height); x.putImageData(img, 0, 0);
  return {canvas: c, before, after, ratio: src.width / src.height};
}
/** Dịch ảnh 360° đi nửa vòng để đường nối nằm giữa — nhìn thấy ngay chỗ nối có lộ không. */
export function rollHalf(src) {
  const w = src.width, h = src.height, c = mk(w, h), x = c.getContext('2d'), s = Math.floor(w / 2);
  x.drawImage(src, s, 0, w - s, h, 0, 0, w - s, h); x.drawImage(src, 0, 0, s, h, w - s, 0, s, h); return c;
}
/** Vẽ khung vùng đứng + đường chân trời lên canvas (để người dùng kiểm tra vùng đó có trống không). */
export function drawStage(canvas, h = DEFAULTS.cam, w = DEFAULTS.stageW, d = DEFAULTS.stageD) {
  const x = canvas.getContext('2d'), W = canvas.width, H = canvas.height, q = stageQuad(h, w, d);
  x.save(); x.lineWidth = Math.max(2, W / 700); x.strokeStyle = '#ff3b6b'; x.fillStyle = 'rgba(255,59,107,.18)';
  x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p.x * W, p.y * H) : x.moveTo(p.x * W, p.y * H))); x.closePath(); x.fill(); x.stroke();
  x.setLineDash([W / 120, W / 160]); x.strokeStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.moveTo(0, H / 2); x.lineTo(W, H / 2); x.stroke(); x.restore();
  return canvas;
}
/** Phủ lưới 3 × 3 lên canvas atlas biểu cảm. */
export function drawGrid(canvas, cols = 3, rows = 3) {
  const x = canvas.getContext('2d'), W = canvas.width, H = canvas.height; x.save(); x.strokeStyle = 'rgba(255,59,107,.9)'; x.lineWidth = Math.max(2, W / 500);
  for (let i = 1; i < cols; i++) { x.beginPath(); x.moveTo(W * i / cols, 0); x.lineTo(W * i / cols, H); x.stroke(); }
  for (let j = 1; j < rows; j++) { x.beginPath(); x.moveTo(0, H * j / rows); x.lineTo(W, H * j / rows); x.stroke(); }
  x.restore(); return canvas;
}
