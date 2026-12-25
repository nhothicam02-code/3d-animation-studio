import * as THREE from 'three';

/* ============================================================
   ÁNH SÁNG ĐIỆN ẢNH cho Studio — 2 lớp làm việc cùng nhau:
     1) BỘ ĐÈN (rig): đèn chính (key) · đèn phụ (fill) · 2 đèn viền (rim) · trời (hemi) · đèn thực tế (practical: nến, màn hình…)
        Đặt THEO GÓC MÁY (key luôn lệch trái/phải của ống kính, rim luôn ở sau nhân vật) nên cú máy nào cũng đẹp.
        Chỉ key có đổ bóng thật (mềm, 2048²).
     2) HẬU KỲ PHIM (grade): tone-mapping ACES · tỏa sáng (bloom) · halation đỏ cam · vệt sáng anamorphic · tia sáng (god rays) ·
        cân bằng trắng · tương phản / bão hòa / nâng đen · tô màu vùng tối – vùng sáng · tối viền · sắc sai ống kính · hạt phim.
   Mọi thứ tính từ thời gian t và góc máy → tua / xuất video cho kết quả y hệt lúc xem.

   API:
     const cine = createCineEngine(scene, camera, renderer)
     env.setGrade(cine)                       // env-kit.js gọi begin() / finish() quanh lần vẽ cảnh
     cine.set(sceneData, t, {actors})         // mỗi lần apply(): đọc s.cine
     cine.active() / cine.shadowOn() / cine.shadowOpacity()
   Dữ liệu lưu trong cảnh:  s.cine = {mode:'golden', ...các ô người dùng đã chỉnh (chỉ lưu phần khác mặc định)}
   ============================================================ */

const DEG = Math.PI / 180, PI = Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex = c => new THREE.Color(c);

/** Giá trị gốc của mọi ô chỉnh (một chế độ chỉ ghi đè phần khác gốc). */
export const CINE_BASE = {
  amt: 1,        // độ đậm hậu kỳ (0 = ảnh gốc, 1 = đúng phong cách)
  lint: 1,       // cường độ toàn bộ bộ đèn
  soft: 0,       // độ mềm (0 = gắt đúng phong cách, 1 = rất dịu: bớt tương phản, đèn phụ mạnh hơn, bóng nhạt)
  yaw: 0,        // xoay hướng sáng quanh nhân vật (độ)
  exp: 0,        // phơi sáng (EV)
  con: 1.08, sat: 1, temp: 0, tint: 0, lift: 0,
  bloom: .25, bthr: .85, hal: 0, streak: 0, shafts: 0,
  vig: .25, grain: .035, ab: 0, flick: 0,
  tone: 'aces',   // kiểu tone-mapping: 'aces' (đậm, điện ảnh) | 'agx' (dịu, giữ màu khi rất sáng)
  shc: '#808080', hic: '#808080',   // màu phủ vùng tối / vùng sáng (xám 50% = không phủ)
  shadow: true, follow: true
};

/** Các ô hiện trong bảng (k, nhãn, kiểu, min, max, bước). */
export const CINE_FIELDS = [
  ['_g1', '💡 Bộ đèn'],
  ['lint', 'Cường độ đèn', 'r', 0, 3, .01],
  ['soft', 'Độ gắt ↔ mềm (kéo phải = dịu hơn)', 'r', 0, 1, .01],
  ['yaw', 'Xoay hướng sáng (độ)', 'r', -180, 180, 1],
  ['follow', 'Đèn xoay theo góc máy', 'b'],
  ['shadow', 'Đổ bóng thật', 'b'],
  ['flick', 'Nhấp nháy (nến, màn hình, neon)', 'r', 0, 1, .01],
  ['_g2', '🎞 Màu phim'],
  ['amt', 'Độ đậm hậu kỳ', 'r', 0, 1, .01],
  ['tone', 'Kiểu tone-map', 'o', [['aces', 'ACES — đậm, điện ảnh'], ['agx', 'AgX — dịu, giữ màu khi rất sáng']]],
  ['exp', 'Phơi sáng (EV)', 'r', -2, 2, .01],
  ['con', 'Tương phản', 'r', .6, 1.8, .01],
  ['sat', 'Bão hòa màu', 'r', 0, 2, .01],
  ['temp', 'Nhiệt độ màu (lạnh ↔ ấm)', 'r', -1, 1, .01],
  ['tint', 'Sắc xanh lá ↔ hồng', 'r', -1, 1, .01],
  ['lift', 'Nâng đen (màu phim phai)', 'r', 0, .3, .005],
  ['shc', 'Phủ màu vùng tối', 'c'],
  ['hic', 'Phủ màu vùng sáng', 'c'],
  ['_g3', '✨ Quang học'],
  ['bloom', 'Tỏa sáng (bloom)', 'r', 0, 2, .01],
  ['bthr', 'Ngưỡng tỏa sáng', 'r', .2, 2, .01],
  ['hal', 'Halation (quầng đỏ cam)', 'r', 0, 1, .01],
  ['streak', 'Vệt sáng ngang (anamorphic)', 'r', 0, 1.5, .01],
  ['shafts', 'Tia sáng xuyên (god rays)', 'r', 0, 1.5, .01],
  ['vig', 'Tối viền', 'r', 0, 1, .01],
  ['ab', 'Sắc sai ống kính', 'r', 0, 1, .01],
  ['grain', 'Hạt phim', 'r', 0, .2, .001]
];

/* ---- CÁC CHẾ ĐỘ ----
   rig: mỗi đèn {c màu, lx độ sáng (1 ≈ chiếu đầy màu vật liệu), az góc quanh nhân vật (0 = phía máy quay, +90 = bên phải máy, 180 = sau lưng), el độ cao (độ)}
   key.type: 'spot' (đèn rọi, mềm viền) | 'dir' (nắng). pt = đèn thực tế gần nhân vật.  sun = hướng nguồn sáng cho tia sáng.
   g = phần ghi đè lên CINE_BASE.  sw = 2 màu hiện trên nút chọn. */
const Z = {lx: 0};
export const CINE_MODES = [
  {id: 'off', name: 'Tắt (ánh sáng gốc)', icon: '⚪', desc: 'Dùng đèn mặc định của Studio, không hậu kỳ.', sw: ['#444a60', '#8a90a0']},

  {id: 'teal', name: 'Điện ảnh Teal & Orange', icon: '🎬', desc: 'Da ấm cam, nền xanh lục lam — màu bom tấn Hollywood.', sw: ['#ff9d4d', '#1fa3a8'],
    rig: {soft: 0.25, key: {type: 'spot', c: '#ffc58a', lx: 1.25, az: -38, el: 38, dist: 5.5, angle: 34, pen: .75}, fill: {c: '#4aa3b5', lx: .32, az: 62, el: 8}, rim: {c: '#7fe0ff', lx: 1.35, az: 148, el: 32}, rim2: {c: '#ff9a55', lx: .5, az: -150, el: 22}, hemi: {c: '#5f8aa5', g: '#2a1f18', i: .22}, pt: Z, sun: {az: 150, el: 30}},
    g: {exp: .1, con: 1.16, sat: 1.12, temp: .08, bloom: .3, hal: .25, vig: .32, shc: '#30a0a8', hic: '#ffa040', grain: .04}},

  {id: 'golden', name: 'Hoàng hôn vàng', icon: '🌇', desc: 'Mặt trời thấp sau lưng, viền sáng vàng, tia sáng xuyên.', sw: ['#ffb347', '#ff6a3d'],
    rig: {soft: 0.2, key: {type: 'dir', c: '#ffb15c', lx: 1.5, az: 128, el: 14, shadow: true}, fill: {c: '#ffd9a8', lx: .55, az: -20, el: 18}, rim: {c: '#ffc27a', lx: 1.4, az: 150, el: 20}, rim2: Z, hemi: {c: '#8fb4e8', g: '#7a4a2a', i: .3}, pt: Z, sun: {az: 128, el: 14}},
    g: {exp: .15, con: 1.1, sat: 1.15, temp: .45, bloom: .5, bthr: .7, hal: .4, shafts: .65, vig: .3, shc: '#6a4a8a', hic: '#ffb060', lift: .015}},

  {id: 'moon', name: 'Ánh trăng', icon: '🌙', desc: 'Ánh bạc xanh lạnh từ trên cao, bóng đen sâu, tĩnh lặng.', sw: ['#9cb8ff', '#1a2448'],
    rig: {soft: 0.3, key: {type: 'dir', c: '#9db8ff', lx: 1.25, az: 110, el: 52, shadow: true}, fill: {c: '#4a63a8', lx: .3, az: -40, el: 10}, rim: {c: '#cfe0ff', lx: 1.1, az: 160, el: 36}, rim2: Z, hemi: {c: '#2a3a7a', g: '#05060c', i: .24}, pt: Z, sun: {az: 160, el: 36}},
    g: {exp: -.1, con: 1.18, sat: .78, temp: -.55, bloom: .45, bthr: .7, hal: .1, shafts: .25, vig: .45, shc: '#2a4aa0', hic: '#a8c0ff', grain: .05}},

  {id: 'noir', name: 'Phim đen (Film Noir)', icon: '🖤', desc: 'Một đèn gắt, bóng cứng dài, gần như đen trắng.', sw: ['#f2f2f2', '#0b0b0b'],
    rig: {key: {type: 'spot', c: '#ffffff', lx: 1.9, az: -62, el: 46, dist: 5, angle: 26, pen: .18}, fill: {c: '#aab0c0', lx: .05, az: 70, el: 5}, rim: {c: '#ffffff', lx: .8, az: 160, el: 30}, rim2: Z, hemi: {c: '#202226', g: '#050505', i: .06}, pt: Z, sun: {az: 160, el: 30}},
    g: {exp: -.05, con: 1.45, sat: .06, bloom: .35, bthr: .8, hal: .15, shafts: .35, vig: .6, grain: .09, lift: .01}},

  {id: 'neon', name: 'Neon Cyberpunk', icon: '🌆', desc: 'Hồng tím bên trái, xanh lơ bên phải, tỏa sáng và sắc sai.', sw: ['#ff2fb3', '#22e6ff'],
    rig: {key: {type: 'spot', c: '#ff2fb3', lx: 1.35, az: -55, el: 22, dist: 4.5, angle: 40, pen: .8}, fill: {c: '#3b2bff', lx: .25, az: 20, el: 5}, rim: {c: '#22e6ff', lx: 1.6, az: 125, el: 20}, rim2: {c: '#ff2fb3', lx: .6, az: -140, el: 20}, hemi: {c: '#3a1f7a', g: '#07031a', i: .22}, pt: Z, sun: {az: 125, el: 20}},
    g: {exp: .05, con: 1.22, sat: 1.35, temp: -.1, tint: .15, bloom: .85, bthr: .55, hal: .2, streak: .6, vig: .42, ab: .45, shc: '#4020a0', hic: '#ff70c0', flick: .12, grain: .04}},

  {id: 'rembrandt', name: 'Chân dung Rembrandt', icon: '👁', desc: 'Tam giác sáng dưới mắt, mềm, ấm — cho cảnh tâm lý.', sw: ['#e8b07a', '#2a1b12'],
    rig: {soft: 0.1, key: {type: 'spot', c: '#ffd2a0', lx: 1.3, az: -45, el: 42, dist: 4.5, angle: 30, pen: .85}, fill: {c: '#b8c8e0', lx: .1, az: 60, el: 5}, rim: {c: '#ffe0b8', lx: .45, az: 145, el: 28}, rim2: Z, hemi: {c: '#3a3028', g: '#120c08', i: .1}, pt: Z, sun: {az: 145, el: 28}},
    g: {exp: .05, con: 1.2, sat: .92, temp: .22, bloom: .22, hal: .15, vig: .5, shc: '#40302a', hic: '#ffc890', grain: .04}},

  {id: 'candle', name: 'Ánh nến / lửa trại', icon: '🕯', desc: 'Đèn cam nhấp nháy sát mặt, xung quanh tối đen.', sw: ['#ff9a3c', '#1a0c04'],
    rig: {key: {type: 'spot', c: '#ff8a30', lx: .35, az: -20, el: 10, dist: 5, angle: 55, pen: 1}, fill: Z, rim: {c: '#ff6a20', lx: .35, az: 150, el: 15}, rim2: Z, hemi: {c: '#2a1608', g: '#0a0402', i: .06}, pt: {c: '#ff9440', lx: .5, az: 15, el: -8, dist: 1.3}, sun: {az: 150, el: 15}},
    g: {exp: .1, con: 1.2, sat: .95, temp: .38, bloom: .4, bthr: .7, hal: .35, vig: .62, flick: .45, shc: '#5a2a10', hic: '#ffb060', grain: .06}},

  {id: 'overcast', name: 'Trời âm u dịu', icon: '☁️', desc: 'Ánh sáng khuếch tán đều, bóng gần như không có, màu dịu.', sw: ['#c8d2dc', '#8a96a6'],
    rig: {key: {type: 'dir', c: '#e8eef6', lx: .55, az: -15, el: 62, shadow: true}, fill: {c: '#dfe6ee', lx: .3, az: 40, el: 15}, rim: {c: '#ffffff', lx: .3, az: 150, el: 40}, rim2: Z, hemi: {c: '#dfe8f4', g: '#9aa0a8', i: .55}, pt: Z, sun: {az: 150, el: 40}},
    g: {exp: .1, con: .98, sat: .88, temp: -.12, bloom: .15, vig: .15, lift: .035, grain: .03, shc: '#8a98a8', hic: '#808080'}},

  {id: 'horror', name: 'Kinh dị (đèn từ dưới)', icon: '🧊', desc: 'Đèn xanh lục chiếu từ dưới lên, bóng ngược, lạnh gáy.', sw: ['#7dff9a', '#0a140c'],
    rig: {key: {type: 'spot', c: '#7dffa0', lx: 1.5, az: 8, el: -42, dist: 4, angle: 38, pen: .55, shadow: true}, fill: Z, rim: {c: '#2a4aff', lx: .7, az: 155, el: 35}, rim2: Z, hemi: {c: '#0c1a10', g: '#020503', i: .05}, pt: Z, sun: {az: 155, el: 35}},
    g: {exp: -.1, con: 1.35, sat: .6, temp: -.3, tint: -.35, bloom: .35, hal: .1, vig: .7, ab: .25, flick: .18, shc: '#103018', hic: '#a0ffb0', grain: .08}},

  {id: 'rim', name: 'Viền sáng kịch tính', icon: '✨', desc: 'Hai đèn viền chói sau lưng, mặt chìm trong bóng tối.', sw: ['#ffffff', '#101830'],
    rig: {soft: 0.35, key: {type: 'spot', c: '#c8d8ff', lx: .32, az: -20, el: 20, dist: 5, angle: 40, pen: 1}, fill: Z, rim: {c: '#cfe4ff', lx: 1.5, az: 142, el: 28}, rim2: {c: '#ffd6aa', lx: 1.4, az: -142, el: 28}, hemi: {c: '#101828', g: '#04060a', i: .1}, pt: Z, sun: {az: 180, el: 24}},
    g: {exp: .05, con: 1.28, sat: 1.02, bloom: .7, bthr: .6, hal: .35, streak: .35, shafts: .5, vig: .5, shc: '#203060', hic: '#fff0e0', grain: .045}},

  {id: 'dream', name: 'Mơ màng pastel (anime)', icon: '🌸', desc: 'Sáng cao, bloom mềm, màu hồng đào nhạt — hợp nhân vật anime.', sw: ['#ffc9dd', '#bfe6ff'],
    rig: {key: {type: 'dir', c: '#fff0e6', lx: .65, az: -30, el: 48, shadow: true}, fill: {c: '#ffd0e4', lx: .3, az: 55, el: 12}, rim: {c: '#fff4c8', lx: .9, az: 150, el: 36}, rim2: Z, hemi: {c: '#d8ecff', g: '#ffd8e8', i: .4}, pt: Z, sun: {az: 150, el: 36}},
    g: {exp: .0, con: .96, sat: 1.05, temp: .12, tint: .22, bloom: .7, bthr: .5, hal: .25, shafts: .25, vig: .18, lift: .03, shc: '#c890d0', hic: '#fff0f4', grain: .025}},

  {id: 'night', name: 'Phố đêm (giờ xanh)', icon: '🏙', desc: 'Trời xanh thẫm, đèn đường ấm hắt một bên, viền lạnh.', sw: ['#ffa24a', '#1b3a7a'],
    rig: {soft: 0.15, key: {type: 'spot', c: '#ffa850', lx: 1.1, az: -60, el: 26, dist: 4.5, angle: 38, pen: .7}, fill: {c: '#2a4aa0', lx: .3, az: 70, el: 8}, rim: {c: '#6a9aff', lx: 1.2, az: 145, el: 30}, rim2: Z, hemi: {c: '#2a4a9a', g: '#0a0c18', i: .26}, pt: Z, sun: {az: 145, el: 30}},
    g: {exp: .05, con: 1.2, sat: 1.1, temp: -.15, bloom: .6, bthr: .6, hal: .3, streak: .25, vig: .4, ab: .12, shc: '#1a3a90', hic: '#ffb060', grain: .05}},

  {id: 'screen', name: 'Ánh màn hình', icon: '📺', desc: 'Xanh trắng lạnh nhấp nháy từ phía trước, phòng tối.', sw: ['#9fe8ff', '#06080c'],
    rig: {soft: 0.15, key: {type: 'spot', c: '#9fd8ff', lx: .35, az: 0, el: -6, dist: 4, angle: 60, pen: 1}, fill: Z, rim: {c: '#4a6aff', lx: .4, az: 150, el: 20}, rim2: Z, hemi: {c: '#080c14', g: '#020306', i: .05}, pt: {c: '#a8e0ff', lx: .8, az: 0, el: -10, dist: 1.1}, sun: {az: 150, el: 20}},
    g: {exp: .05, con: 1.2, sat: .85, temp: -.35, bloom: .5, bthr: .55, hal: .1, vig: .55, flick: .35, shc: '#103050', hic: '#c0e8ff', grain: .05, ab: .1}},

  {id: 'day', name: 'Nắng ban ngày đẹp', icon: '🌤', desc: 'Nắng ấm xiên, trời xanh làm đèn phụ, sạch và tươi.', sw: ['#fff0c8', '#8cc4ff'],
    rig: {key: {type: 'dir', c: '#fff0d4', lx: 1.35, az: -48, el: 46, shadow: true}, fill: {c: '#a8ccff', lx: .28, az: 70, el: 12}, rim: {c: '#fff4dc', lx: .7, az: 148, el: 38}, rim2: Z, hemi: {c: '#9cc8ff', g: '#6a5a48', i: .4}, pt: Z, sun: {az: 148, el: 38}},
    g: {exp: .12, con: 1.1, sat: 1.1, temp: .15, bloom: .28, hal: .1, shafts: .2, vig: .2, grain: .025, hic: '#ffe8c0', shc: '#6088c0'}},

  {id: 'split', name: 'Đối đầu (chia đôi mặt)', icon: '⚡', desc: 'Nửa cam nửa xanh từ hai bên, ranh giới tối giữa mặt.', sw: ['#ff8a3c', '#2a7aff'],
    rig: {key: {type: 'spot', c: '#ff8a3c', lx: 1.4, az: -88, el: 12, dist: 4.5, angle: 34, pen: .5}, fill: Z, rim: {c: '#2a7aff', lx: 1.5, az: 92, el: 12}, rim2: Z, hemi: {c: '#10141c', g: '#040406', i: .05}, pt: Z, sun: {az: 92, el: 12}},
    g: {exp: 0, con: 1.3, sat: 1.15, bloom: .4, hal: .2, vig: .5, shc: '#203a70', hic: '#ff9050', grain: .05}}
];
/* Làm dịu mọi preset: bỏ hạt nhiễu / nhấp nháy / lệch màu, bớt viền tối và tương phản, thêm sáng phụ để mặt không bị đen. */
for (const m of CINE_MODES) {
  const g = m.g, rig = m.rig; if (!g || !rig) continue;
  g.grain = 0; g.flick = 0; g.ab = 0; g.vig = Math.min(.22, (g.vig ?? .25) * .5);
  g.con = 1 + ((g.con ?? 1.08) - 1) * .4; if ((g.sat ?? 1) > .5) g.sat = 1 + ((g.sat ?? 1) - 1) * .5;
  g.temp = (g.temp || 0) * .6; g.tint = (g.tint || 0) * .5; g.hal = (g.hal || 0) * .4; g.bloom = Math.min(.35, g.bloom ?? .25);
  g.exp = Math.max(.1, g.exp || 0); rig.soft = Math.max(.55, rig.soft || 0);
}

export const cineModeOf = id => CINE_MODES.find(m => m.id === id) || CINE_MODES[0];

/** Tham số thực dùng cho cảnh s: gốc → chế độ → phần người dùng chỉnh. */
export function cineParams(s) {
  const c = s && s.cine, mode = cineModeOf(c && c.mode), P = {...CINE_BASE, ...(mode.g || {})};
  if (c) for (const k in CINE_BASE) if (c[k] !== undefined) P[k] = c[k];
  P.mode = mode.id; P.def = mode; return P;
}

/* ============================================================ SHADER ============================================================ */
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const LUMA = 'const vec3 LW = vec3(.2126, .7152, .0722);';

const FS_PRE = LUMA + `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThr, uKnee;
vec3 pick(vec2 uv){ vec3 c = min(texture2D(tMap, uv).rgb, vec3(40.));
  float br = max(c.r, max(c.g, c.b)), rq = clamp(br - uThr + uKnee, 0., 2. * uKnee); rq = rq * rq / (4. * uKnee + 1e-4);
  return c * (max(rq, br - uThr) / max(br, 1e-4)); }
void main(){
  vec3 a = pick(vUv + uTexel * vec2(-1., -1.)), b = pick(vUv + uTexel * vec2(1., -1.)), c = pick(vUv + uTexel * vec2(-1., 1.)), d = pick(vUv + uTexel * vec2(1., 1.));
  float wa = 1. / (1. + dot(a, LW)), wb = 1. / (1. + dot(b, LW)), wc = 1. / (1. + dot(c, LW)), wd = 1. / (1. + dot(d, LW));
  gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.); }`;

const FS_DOWN = `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
void main(){ vec3 s = texture2D(tMap, vUv).rgb * 4.;
  s += texture2D(tMap, vUv + uTexel * vec2(-1., -1.)).rgb + texture2D(tMap, vUv + uTexel * vec2(1., -1.)).rgb + texture2D(tMap, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(tMap, vUv + uTexel * vec2(1., 1.)).rgb;
  gl_FragColor = vec4(s / 8., 1.); }`;

const FS_UP = `
varying vec2 vUv; uniform sampler2D tLow, tHigh; uniform vec2 uTexel; uniform float uMix;
void main(){ vec2 h = uTexel * .5; vec3 s = vec3(0.);
  s += texture2D(tLow, vUv + vec2(-2., 0.) * h).rgb + texture2D(tLow, vUv + vec2(2., 0.) * h).rgb + texture2D(tLow, vUv + vec2(0., -2.) * h).rgb + texture2D(tLow, vUv + vec2(0., 2.) * h).rgb;
  s += 2. * (texture2D(tLow, vUv + vec2(-1., -1.) * h).rgb + texture2D(tLow, vUv + vec2(1., -1.) * h).rgb + texture2D(tLow, vUv + vec2(-1., 1.) * h).rgb + texture2D(tLow, vUv + vec2(1., 1.) * h).rgb);
  gl_FragColor = vec4(texture2D(tHigh, vUv).rgb + s / 12. * uMix, 1.); }`;

const FS_STREAK = `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
void main(){ vec3 s = vec3(0.); float ws = 0.;
  for (int i = -16; i <= 16; i++){ float f = float(i), w = exp(-f * f / 120.); s += texture2D(tMap, vUv + vec2(f * 3. * uTexel.x, 0.)).rgb * w; ws += w; }
  gl_FragColor = vec4(s / ws, 1.); }`;

const FS_GRADE = LUMA + `
varying vec2 vUv;
uniform sampler2D tScene, tBloom, tStreak, tShaft;
uniform vec2 uRes; uniform float uAsp, uT;
uniform float uTone; uniform float uAmt, uExp, uCon, uSat, uTemp, uTint, uLift, uBloom, uHal, uStreak, uShafts, uVig, uGrain, uAb;
uniform vec3 uShc, uHic, uShaftC; uniform vec2 uSun; uniform float uSunK;

vec3 lin2s(vec3 c){ c = max(c, vec3(0.)); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 aces(vec3 x){ x *= .6; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
const mat3 SRGB2REC = mat3(vec3(.6274, .0691, .0164), vec3(.3293, .9195, .0880), vec3(.0433, .0113, .8956));
const mat3 REC2SRGB = mat3(vec3(1.6605, -.1246, -.0182), vec3(-.5876, 1.1329, -.1006), vec3(-.0728, -.0083, 1.1187));
const mat3 AGX_IN = mat3(vec3(.856627153315983, .137318972929847, .11189821299995), vec3(.0951212405381588, .761241990602591, .0767994186031903), vec3(.0482516061458583, .101439036467562, .811302368396859));
const mat3 AGX_OUT = mat3(vec3(1.1271005818144368, -.1413297634984383, -.14132976349843826), vec3(-.11060664309660323, 1.157823702216272, -.11060664309660294), vec3(-.016493938717834573, -.016493938717834257, 1.2519364065950405));
vec3 agxCurve(vec3 x){ vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; }
vec3 agx(vec3 c){ c = AGX_IN * (SRGB2REC * c); c = max(c, vec3(1e-10)); c = clamp((log2(c) + 12.47393) / 16.5, 0., 1.); c = agxCurve(c); c = AGX_OUT * c; c = pow(max(c, vec3(0.)), vec3(2.2)); return clamp(REC2SRGB * c, 0., 1.); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main(){
  vec2 uv = vUv, cc = uv - .5;
  vec3 raw = texture2D(tScene, uv).rgb;
  vec3 col = raw;
  if (uAb > .001){ vec2 o = cc * (uAb * .012) * (.4 + dot(cc, cc) * 3.); col = vec3(texture2D(tScene, uv + o).r, raw.g, texture2D(tScene, uv - o).b); }

  vec3 bl = texture2D(tBloom, uv).rgb;
  col += bl * uBloom;
  col += bl * vec3(1., .32, .1) * uHal * 1.6;
  col += texture2D(tStreak, uv).rgb * vec3(.55, .75, 1.) * uStreak * 1.4;

  if (uShafts > .001 && uSunK > .001){
    vec2 d = (uSun - uv) / 28.; vec2 p = uv; vec3 s = vec3(0.); float w = 1.;
    float j = hash(uv * uRes + uT * 60.);
    p += d * j;
    for (int i = 0; i < 28; i++){ s += texture2D(tShaft, p).rgb * w; p += d; w *= .955; }
    col += s / 28. * uShafts * uSunK * uShaftC * 2.2;
  }

  col *= exp2(uExp);
  col *= vec3(1. + uTemp * .16, 1. - uTint * .09, 1. - uTemp * .16 + uTint * .06);

  vec3 g = lin2s(uTone > .5 ? agx(col) : aces(col));
  g = (g - .46) * (uCon * (1. + .1 * uTone)) + .46;
  float l = dot(g, LW);
  g = mix(vec3(l), g, uSat * (1. + .12 * uTone));
  g = g * (1. - uLift) + uLift;
  float wS = 1. - smoothstep(0., .6, l), wH = smoothstep(.4, 1., l);
  g += (uShc - .5) * .3 * wS + (uHic - .5) * .3 * wH;

  float v = smoothstep(.28, .98, length(cc * vec2(uAsp, 1.)) * 1.25);
  g *= 1. - uVig * v * v;

  float gn = hash(uv * uRes + fract(uT * 24.) * 91.7) - .5;
  g += gn * uGrain * (1. - abs(l - .45) * 1.2);

  vec3 plain = lin2s(clamp(raw, 0., 1.));
  gl_FragColor = vec4(clamp(mix(plain, g, uAmt), 0., 1.), 1.);
}`;

/* ============================================================ ENGINE ============================================================ */
export function createCineEngine(scene, camera, renderer) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(geo, null);
  fsMesh.frustumCulled = false; fsScene.add(fsMesh);
  const sm = (fs, uniforms) => new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false});
  const U2 = () => new THREE.Vector2();
  const mPre = sm(FS_PRE, {tMap: {value: null}, uTexel: {value: U2()}, uThr: {value: .85}, uKnee: {value: .5}});
  const mDown = sm(FS_DOWN, {tMap: {value: null}, uTexel: {value: U2()}});
  const mUp = sm(FS_UP, {tLow: {value: null}, tHigh: {value: null}, uTexel: {value: U2()}, uMix: {value: .85}});
  const mStreak = sm(FS_STREAK, {tMap: {value: null}, uTexel: {value: U2()}});
  const GU = {
    tScene: {value: null}, tBloom: {value: null}, tStreak: {value: null}, tShaft: {value: null}, uRes: {value: U2()}, uAsp: {value: 1}, uT: {value: 0},
    uAmt: {value: 1}, uTone: {value: 0}, uExp: {value: 0}, uCon: {value: 1}, uSat: {value: 1}, uTemp: {value: 0}, uTint: {value: 0}, uLift: {value: 0}, uBloom: {value: 0}, uHal: {value: 0}, uStreak: {value: 0}, uShafts: {value: 0},
    uVig: {value: 0}, uGrain: {value: 0}, uAb: {value: 0}, uShc: {value: new THREE.Vector3(.5, .5, .5)}, uHic: {value: new THREE.Vector3(.5, .5, .5)}, uShaftC: {value: new THREE.Vector3(1, .85, .6)},
    uSun: {value: U2()}, uSunK: {value: 0}
  };
  const mGrade = sm(FS_GRADE, GU);

  /* --- render targets --- */
  const N = 5, rtOpt = {type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false};
  const mkRT = (w, h) => new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), rtOpt);
  let rtS = null, rtP = null, D = [], Up = [], rtK = null, sw = 0, sh = 0;
  const freeAll = () => { for (const r of [rtS, rtP, rtK, ...D, ...Up]) if (r) r.dispose(); rtS = rtP = rtK = null; D = []; Up = []; };
  const ensure = (w, h) => {
    if (rtS && w === sw && h === sh) return; freeAll(); sw = w; sh = h;
    rtS = new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples: 4, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false});
    rtP = mkRT(w / 2, h / 2);
    for (let i = 0; i < N; i++) { D.push(mkRT(w / 2 ** (i + 2), h / 2 ** (i + 2))); if (i < N - 1) Up.push(mkRT(w / 2 ** (i + 2), h / 2 ** (i + 2))); }
    rtK = mkRT(w / 8, h / 8);
  };
  const pass = (r, mat, target) => { fsMesh.material = mat; r.setRenderTarget(target); r.render(fsScene, ocam); };

  /* --- bộ đèn --- */
  const rig = new THREE.Group(); rig.name = 'cine_rig'; rig.visible = false; scene.add(rig);
  const mkDir = (shadow) => { const l = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = false; if (shadow) { l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0004; l.shadow.normalBias = .03; } rig.add(l, l.target); return l; };
  const L = {
    keyS: new THREE.SpotLight(0xffffff, 0, 0, .6, .7, 2), keyD: mkDir(true), fill: mkDir(), rim: mkDir(), rim2: mkDir(),
    hemi: new THREE.HemisphereLight(0xffffff, 0x222222, 0), pt: new THREE.PointLight(0xffffff, 0, 0, 2)
  };
  L.keyS.shadow.mapSize.set(2048, 2048); L.keyS.shadow.bias = -.0004; L.keyS.shadow.normalBias = .03; L.keyS.shadow.camera.near = .3; L.keyS.shadow.camera.far = 40;
  rig.add(L.keyS, L.keyS.target, L.hemi, L.pt);
  let shExt = 0;

  const S = {on: false, P: null, t: 0, shadow: false, sop: .45, key: 'S', actors: [], was: false};
  const _f = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Color();
  const vnoise = t => .5 * Math.sin(t * 17.3) + .3 * Math.sin(t * 41.7 + 1.3) + .2 * Math.sin(t * 7.1 + 4);

  const api = {
    set(s, t, ctx = {}) {
      const P = cineParams(s); S.t = t; S.actors = ctx.actors || [];
      S.on = P.mode !== 'off'; S.P = P;
      rig.visible = S.on;
      const key = P.def.rig && P.def.rig.key; S.key = key && key.type === 'dir' ? 'D' : 'S';
      S.shadow = S.on && !!P.shadow && !!key && key.shadow !== false;
      S.sop = clamp((.3 + (P.con - 1) * .5 + (P.def.id === 'noir' ? .25 : 0)) * (1 - .4 * (P.soft || 0)), .15, .85);
      L.keyS.castShadow = S.shadow && S.key === 'S'; L.keyD.castShadow = S.shadow && S.key === 'D';
    },
    active: () => S.on,
    shadowOn: () => S.shadow,
    shadowOpacity: () => S.sop,

    /** đặt bộ đèn theo góc máy hiện tại */
    prepare(cam) {
      const P = S.P, rg = P.def.rig; if (!rg) return;
      /* tiêu điểm = trọng tâm các nhân vật */
      let fx = 0, fz = 0, sp = 0; const A = S.actors;
      if (A.length) { for (const a of A) { fx += a.x; fz += a.z; } fx /= A.length; fz /= A.length; for (const a of A) sp = Math.max(sp, Math.hypot(a.x - fx, a.z - fz)); }
      const F = _f.set(fx, 1, fz), ext = clamp(3 + sp * 1.5, 3, 12);
      let dx = 0, dz = 1;
      if (P.follow) { dx = cam.position.x - fx; dz = cam.position.z - fz; const m = Math.hypot(dx, dz); if (m > 1e-3) { dx /= m; dz /= m; } else { dx = 0; dz = 1; } }
      const yaw = P.yaw * DEG, cy = Math.cos(yaw), sy = Math.sin(yaw);
      const bx = dx * cy - dz * sy, bz = dx * sy + dz * cy;      // hướng “về phía máy” đã xoay
      const rx = bz, rz = -bx;                                     // bên phải máy
      const place = (o, a, dist) => { const az = a.az * DEG, el = a.el * DEG, ce = Math.cos(el), ca = Math.cos(az), sa = Math.sin(az); o.position.set(F.x + dist * ce * (ca * bx + sa * rx), F.y + dist * Math.sin(el), F.z + dist * ce * (ca * bz + sa * rz)); if (o.target) { o.target.position.copy(F); o.target.updateMatrixWorld(); } o.updateMatrixWorld(); };
      const K = P.lint * (P.flick > 0 ? 1 + P.flick * .35 * vnoise(S.t) : 1), fl = P.flick > 0 ? 1 + P.flick * vnoise(S.t) * .6 : 1;

      const sf = clamp(P.soft || 0, 0, 1), KK = K * (1 - .25 * sf), FM = 1 + 1.2 * sf, key = rg.key || Z, kd = key.dist || 5;
      const use = (o, c, v) => { o.color.set(c || '#ffffff'); o.intensity = v; };
      /* key */
      if (key.type === 'dir') {
        use(L.keyD, key.c, (key.lx || 0) * PI * KK); place(L.keyD, key, 20);
        const c = L.keyD.shadow.camera; if (shExt !== ext) { c.left = c.bottom = -ext; c.right = c.top = ext; c.near = .5; c.far = 60; c.updateProjectionMatrix(); shExt = ext; }
        L.keyS.intensity = 0;
      } else {
        use(L.keyS, key.c, (key.lx || 0) * PI * kd * kd * KK); place(L.keyS, key, kd);
        L.keyS.angle = clamp((key.angle || 34) * (1 + .25 * sf), 10, 80) * DEG; L.keyS.penumbra = clamp((key.pen ?? .7) + (1 - (key.pen ?? .7)) * sf * .8, 0, 1); L.keyD.intensity = 0;
      }
      const dirL = (o, a, m) => { if (!a || !a.lx) { o.intensity = 0; return; } use(o, a.c, a.lx * PI * K * m); place(o, a, 15); };
      dirL(L.fill, rg.fill, FM); dirL(L.rim, rg.rim, 1 - .1 * sf); dirL(L.rim2, rg.rim2, 1 - .1 * sf);
      const h = rg.hemi || {i: 0}; L.hemi.color.set(h.c || '#ffffff'); L.hemi.groundColor.set(h.g || '#222222'); L.hemi.intensity = (h.i || 0) * PI * K * FM;
      const pt = rg.pt;
      if (pt && pt.lx) { const dd = pt.dist || 1.3; use(L.pt, pt.c, pt.lx * PI * dd * dd * K * fl); place(L.pt, pt, dd); } else L.pt.intensity = 0;

      /* tia sáng: chiếu hướng nguồn sáng lên màn hình */
      const sun = rg.sun || key, sa = (sun.az || 0) * DEG, se = (sun.el || 20) * DEG, ce = Math.cos(se);
      _d.set(ce * (Math.cos(sa) * bx + Math.sin(sa) * rx), Math.sin(se), ce * (Math.cos(sa) * bz + Math.sin(sa) * rz)).normalize();
      cam.getWorldDirection(_r); const dot = _r.dot(_d);
      _v.copy(cam.position).addScaledVector(_d, 500).project(cam);
      GU.uSun.value.set(_v.x * .5 + .5, _v.y * .5 + .5);
      GU.uSunK.value = clamp(dot * 1.6, 0, 1) * (_v.z < 1 ? 1 : 0);
      const sc = key.c || '#ffd9a0'; _c.set(sc); GU.uShaftC.value.set(_c.r, _c.g, _c.b).multiplyScalar(.5).add(_v.set(.5, .5, .5).multiplyScalar(.6));
    },

    /** env-kit gọi trước khi vẽ cảnh: trả về đích vẽ (RT HDR) */
    begin(r, size, cam) {
      ensure(size.x, size.y); api.prepare(cam); return rtS;
    },

    /** env-kit gọi sau khi vẽ xong cảnh (và hậu kỳ toon nếu có): bloom → chấm màu → ra màn hình */
    finish(r, cam) {
      const P = S.P;
      const hasBloom = P.bloom > .001 || P.hal > .001 || P.shafts > .001 || P.streak > .001;
      if (hasBloom) {
        mPre.uniforms.tMap.value = rtS.texture; mPre.uniforms.uTexel.value.set(1 / sw, 1 / sh); mPre.uniforms.uThr.value = P.bthr; mPre.uniforms.uKnee.value = Math.max(.05, P.bthr * .5);
        pass(r, mPre, rtP);
        let src = rtP;
        for (let i = 0; i < N; i++) { mDown.uniforms.tMap.value = src.texture; mDown.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); pass(r, mDown, D[i]); src = D[i]; }
        let low = D[N - 1];
        for (let i = N - 2; i >= 0; i--) { mUp.uniforms.tLow.value = low.texture; mUp.uniforms.tHigh.value = D[i].texture; mUp.uniforms.uTexel.value.set(1 / low.width, 1 / low.height); mUp.uniforms.uMix.value = .9; pass(r, mUp, Up[i]); low = Up[i]; }
        GU.tBloom.value = Up[0].texture; GU.tShaft.value = D[0].texture;
        if (P.streak > .001) { mStreak.uniforms.tMap.value = D[1].texture; mStreak.uniforms.uTexel.value.set(1 / D[1].width, 1 / D[1].height); pass(r, mStreak, rtK); GU.tStreak.value = rtK.texture; } else GU.tStreak.value = D[0].texture;
      } else { GU.tBloom.value = rtP.texture; GU.tShaft.value = rtP.texture; GU.tStreak.value = rtP.texture; }
      const set = (k, v) => { GU[k].value = v; };
      GU.tScene.value = rtS.texture; GU.uRes.value.set(sw, sh); set('uAsp', sw / Math.max(1, sh)); set('uT', S.t);
      const sf = clamp(P.soft || 0, 0, 1);
      set('uTone', P.tone === 'agx' ? 1 : 0); set('uAmt', P.amt); set('uExp', P.exp); set('uCon', P.con + (1 - P.con) * sf * .6); set('uSat', P.sat); set('uTemp', P.temp); set('uTint', P.tint); set('uLift', P.lift + sf * .02);
      set('uBloom', hasBloom ? P.bloom : 0); set('uHal', hasBloom ? P.hal : 0); set('uStreak', hasBloom ? P.streak : 0); set('uShafts', hasBloom ? P.shafts : 0);
      set('uVig', P.vig * (1 - .5 * sf)); set('uGrain', P.grain); set('uAb', P.ab);
      /* màu phủ lấy đúng giá trị người dùng chọn (không đổi hệ màu) vì phép phủ diễn ra sau khi đã mã hoá sRGB */
      GU.uShc.value.set(...hexRaw(P.shc)); GU.uHic.value.set(...hexRaw(P.hic));
      pass(r, mGrade, null);
    },
    dispose() { freeAll(); for (const m of [mPre, mDown, mUp, mStreak, mGrade]) m.dispose(); geo.dispose(); scene.remove(rig); for (const k in L) if (L[k].shadow && L[k].shadow.map) L[k].shadow.map.dispose(); }
  };
  return api;
}

/** '#rrggbb' → [r,g,b] 0..1 đúng giá trị người dùng chọn (không đổi hệ màu). */
function hexRaw(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')), n = m ? parseInt(m[1], 16) : 0x808080; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
