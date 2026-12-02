// Chạy: node tests/script-kit.test.mjs — kiểm tra js/script-kit.js (kịch bản AI → cảnh Studio).
import assert from 'node:assert/strict';
import * as SKIT from '../js/script-kit.js';

let n = 0; const uid = () => 'id' + (++n);
const cat = SKIT.buildCatalog({
  characters: { 'Hero.glb': {} }, custom: [{ id: 'c1', name: 'Cô Mai', base: 'Girl.glb', dataPath: 'characters/custom/c1.json' }],
  animations: [{ id: 'walk', name: 'Đi bộ', duration: 2.5, loop: true }, { id: 'wave', name: 'Vẫy tay', duration: 1.8, loop: false }],
  fx: { rain: { name: 'Mưa' }, shake: { name: 'Rung', cam: true }, sky: { name: 'Sky', hidden: true } },
  audio: [{ id: 'lib:m1', name: 'Nhạc buồn', dur: 30 }],
});
const ctx = { uid, CAMD: { target: '', shot: 'close', mv: 'none', fxk: 'none' }, fxDefaults: id => ({ fx: id, intensity: 1 }), fxDur: () => 3, estDur: t => Math.max(1, t.length * .08), lang: 'vi' };

// 1) catalog: ẩn fx hidden, gộp custom + base
assert.equal(cat.chars.length, 2); assert.deepEqual(cat.fx.map(f => f.id), ['rain', 'shake']);

// 2) prompt chứa danh mục và ý tưởng
const p = SKIT.buildPrompt('Cô Mai đi dưới mưa', cat, { scenes: 2 });
assert.ok(p.includes('Cô Mai đi dưới mưa') && p.includes('walk | Đi bộ | 2.5') && p.includes('rain | Mưa | scene'));

// 3) extractJSON: rào ```json, chữ thừa, dấu phẩy thừa
const j = SKIT.extractJSON('Đây là kịch bản:\n```json\n{"scenes":[{"name":"A",}],}\n```\nChúc vui!');
assert.equal(j.scenes[0].name, 'A');
assert.throws(() => SKIT.extractJSON('không có json'), /Không tìm thấy/);

// 4) normalize: map đúng định dạng Studio, cảnh báo mục sai, tránh chồng giờ
const raw = { title: 'Thử', scenes: [{
  name: 'Cảnh 1', duration: 5, bg: '#112233',
  chars: [{ ref: 'A', character: 'co mai', x: -1 }, { ref: 'B', character: 'Hero' }, { ref: 'C', character: 'không có' }],
  actions: [{ who: 'A', clip: 'Đi bộ', start: 0 }, { who: 'B', clip: 'vay tay', start: 1 }, { who: 'A', clip: 'bay lên' }],
  camera: [{ target: 'A', shot: 'wide', start: 0, dur: 4 }, { target: 'B', shot: 'close', start: 2, dur: 3, move: 'push' }],
  fx: [{ fx: 'rain', intensity: 2 }, { fx: 'bão' }],
  speech: [{ who: 'A', text: 'Chào bạn', start: 0 }, { who: 'B', text: 'Chào lại', start: 0 }],
  audio: [{ id: 'Nhạc buồn', dur: 99, vol: 2 }],
}] };
const r = SKIT.normalize(raw, cat, ctx), s = r.scenes[0];
assert.equal(s.bg, '#112233'); assert.equal(s.chars.length, 2);
assert.equal(s.chars[0].custom.id, 'c1'); assert.equal(s.chars[0].file, 'Girl.glb'); assert.equal(s.chars[1].file, 'Hero.glb');
assert.equal(s.chars[0].clips[0].clip, 'walk'); assert.equal(s.chars[0].clips[0].dur, 2.5); assert.equal(s.chars[1].clips[0].clip, 'wave'); assert.equal(s.chars[1].clips[0].loop, false);
const cams = s.tracks.find(t => t.items[0].type === 'cam').items;
assert.equal(cams[1].start, 4, 'camera sau phải nối tiếp, không chồng'); assert.equal(cams[1].target, s.chars[1].id); assert.equal(cams[1].mv, 'push');
assert.equal(cams[0].yaw, 0); assert.equal(cams[0].fov, 35);   // không khai báo góc → mặc định thẳng mặt
{ // góc có tên + số ghi đè + kẹp giới hạn
  const r2_ = SKIT.normalize({ scenes: [{ name: 'G', chars: [{ ref: 'A', character: 'co mai' }], camera: [
    { target: 'A', shot: 'medium', angle: 'low', fov: 24, start: 0, dur: 2 }, { target: 'A', shot: 'close', angle: 'profileR', height: 0.3, start: 2, dur: 2 },
    { target: 'A', shot: 'wide', yaw: 999, height: -9, fov: 500, amount: 9, start: 4, dur: 2 }, { target: 'A', shot: 'close', angle: 'xyz', start: 6, dur: 2 }] }] }, cat, ctx);
  const c3 = r2_.scenes[0].tracks.find(t => t.items[0].type === 'cam').items;
  assert.equal(c3[0].hgt, -0.6); assert.equal(c3[0].fov, 24); assert.equal(c3[1].yaw, 90); assert.equal(c3[1].hgt, 0.3);
  assert.equal(c3[2].yaw, 180); assert.equal(c3[2].hgt, -1); assert.equal(c3[2].fov, 90); assert.equal(c3[2].mva, 2);
  assert.equal(c3[3].yaw, 0, 'góc lạ → bỏ qua, về thẳng mặt');
}
const fx = s.tracks.find(t => t.items[0].type === 'fx').items[0]; assert.equal(fx.fx, 'rain'); assert.equal(fx.intensity, 2);
const tts = s.tracks.find(t => t.items[0].type === 'tts').items; assert.ok(tts[1].start >= tts[0].start + tts[0].dur, 'thoại không chồng nhau'); assert.equal(tts[0].ch, s.chars[0].id);
const au = s.tracks.find(t => t.items[0].type === 'aud').items[0]; assert.equal(au.media, 'lib:m1'); assert.equal(au.vol, 1); assert.equal(au.dur, 30);
assert.ok(s.duration >= 30, 'thời lượng cảnh phải phủ hết khối âm thanh dài nhất');
assert.equal(r.warnings.length, 3, r.warnings.join(" | "));   // nhân vật lạ, clip lạ, hiệu ứng lạ

// 4b) nền từ thư viện: AI chọn theo id → Studio đặt ảnh / video / 360° vào cảnh
const catBg = SKIT.buildCatalog({ backgrounds: [
  { id: 'lib:rung', name: 'Rừng đêm', type: 'img' }, { id: 'lib:bien', name: 'Biển hoàng hôn 360', type: 'img' },
  { id: 'lib:mua', name: 'Mưa phố', type: 'vid', dur: 12 }, { id: 'lib:nhac', name: 'Nhạc', type: 'aud' },
] });
assert.deepEqual(catBg.bgs.map(b => b.kind), ['image', 'pano', 'video'], 'chỉ ảnh/video; tên có 360 → pano');
const pb = SKIT.buildPrompt('thử', catBg, {});
assert.ok(pb.includes('DANH SÁCH NỀN') && pb.includes('lib:rung | Rừng đêm | image') && pb.includes('lib:mua | Mưa phố | video') && !pb.includes('lib:nhac | Nhạc | '));
const rb = SKIT.normalize({ scenes: [
  { name: 'A', bgm: 'lib:rung', bg: '#112233', chars: [] },
  { name: 'B', bgm: 'Mưa phố', chars: [] },
  { name: 'C', bgm: 'lib:bien', chars: [] },
  { name: 'D', bg: 'lib:rung', chars: [] },          // AI ghi nhầm id vào bg
  { name: 'E', bgm: 'lib:khong-co', bg: '#445566', chars: [] },
  { name: 'F', bg: '#778899', chars: [] },
] }, catBg, ctx);
const [sa, sb, sc_, sd, se, sf] = rb.scenes;
assert.equal(sa.bgt, 'img'); assert.equal(sa.bgm, 'lib:rung'); assert.equal(sa.bg, '#112233', 'giữ màu nền làm dự phòng');
assert.equal(sb.bgt, 'vid'); assert.equal(sb.bgm, 'lib:mua', 'tìm theo tên không dấu cũng được');
assert.equal(sc_.bgt, 'pano'); assert.equal(sd.bgt, 'img'); assert.equal(sd.bg, '#171923', 'bg không phải màu → màu mặc định');
assert.equal(se.bgt, undefined); assert.equal(se.bgm, undefined); assert.equal(se.bg, '#445566');
assert.equal(sf.bgt, undefined); assert.ok(rb.warnings.some(w => w.includes('nền “lib:khong-co”')));
assert.equal(rb.warnings.filter(w => w.includes('nền')).length, 1, 'chỉ cảnh E báo nền lạ');

// 6) thẻ @nhân vật: chỉ đưa nhân vật được gắn thẻ cho AI
const catM = SKIT.buildCatalog({ characters: { 'Hero.glb': {}, 'Girl.glb': {} }, custom: [{ id: 'c1', name: 'Cô Mai', base: 'Girl.glb' }, { id: 'c2', name: 'Cô', base: 'Girl.glb' }],
  animations: [{ id: 'walk', name: 'Đi bộ', duration: 2 }] });
const brief = '@Cô Mai đi dưới mưa, gặp @hero. Gửi a@Hero.com cho @Cô';
assert.deepEqual(SKIT.findMentions(brief, catM).map(c => c.id), ['custom:c1', 'base:Hero.glb', 'custom:c2'], 'tên dài thắng tên ngắn, không phân biệt hoa-thường/dấu, bỏ email');
assert.deepEqual(SKIT.findMentions('@Cô Mai và @Cô Mai nữa', catM).map(c => c.id), ['custom:c1'], 'không trùng');
assert.deepEqual(SKIT.findMentions('@Coxyz', catM), [], 'sau tên phải là ranh giới');
assert.equal(SKIT.stripMentions('@Cô Mai gặp @hero', catM), 'Cô Mai gặp Hero');
assert.equal(SKIT.stripMentions('@Cô Mai gặp @Hero', catM, 'base:Hero.glb'), '@Cô Mai gặp Hero', 'chỉ gỡ thẻ của một nhân vật');
const pm = SKIT.buildPrompt('@Cô Mai đi dưới mưa', catM, {});
const listM = pm.split('DANH SÁCH NHÂN VẬT ĐƯỢC CHỈ ĐỊNH')[1].split('DANH SÁCH CLIP')[0];
assert.ok(listM.includes('custom:c1 | Cô Mai') && !listM.includes('Hero') && !listM.includes('custom:c2'), 'chỉ liệt kê nhân vật được gắn thẻ');
assert.ok(pm.includes('Cô Mai đi dưới mưa') && !pm.includes('@Cô Mai'), 'bỏ @ trong ý tưởng');
const pAll = SKIT.buildPrompt('không gắn thẻ', catM, {});
assert.ok(pAll.includes('base:Hero.glb | Hero') && pAll.includes('custom:c1 | Cô Mai'), 'không thẻ → cả thư viện như cũ');
const catBig = SKIT.buildCatalog({ characters: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['Nhan-vat-so-' + i + '.glb', {}])), custom: [{ id: 'c1', name: 'Cô Mai', base: 'Girl.glb' }] });
assert.ok(SKIT.buildPrompt('@Cô Mai đi dưới mưa', catBig, {}).length < SKIT.buildPrompt('Cô Mai đi dưới mưa', catBig, {}).length - 500, 'thư viện lớn: prompt có thẻ ngắn hơn rõ rệt');
assert.equal(SKIT.normalize({ scenes: [{ name: 'X', chars: [{ character: 'Cô Mai' }] }] }, catM, ctx).scenes[0].chars.length, 1, 'normalize vẫn tra theo cả thư viện');

// 4c) lọc clip theo từ khóa
const catF = SKIT.buildCatalog({ animations: [{ id: 'a1', name: 'Đi bộ', duration: 2 }, { id: 'a2', name: 'Chạy nhanh', duration: 1 }, { id: 'a3', name: 'Vẫy tay chào', duration: 1.5 }, { id: 'a4', name: 'Ngồi xuống', duration: 2 }] });
assert.deepEqual(SKIT.filterClips(catF.anims, '').map(a => a.id), ['a1', 'a2', 'a3', 'a4'], 'rỗng → giữ hết');
assert.deepEqual(SKIT.filterClips(catF.anims, 'di, chay').map(a => a.id), ['a1', 'a2'], 'dấu phẩy = HOẶC, không phân biệt dấu');
assert.deepEqual(SKIT.filterClips(catF.anims, 'vay tay').map(a => a.id), ['a3'], 'dấu cách = VÀ');
assert.deepEqual(SKIT.filterClips(catF.anims, 'ĐI BỘ\nngồi').map(a => a.id), ['a1', 'a4'], 'xuống dòng = HOẶC, hoa-thường');
assert.deepEqual(SKIT.filterClips(catF.anims, 'xyz'), [], 'không khớp → rỗng');
const pf = SKIT.buildPrompt('thử', catF, { animFilter: 'chạy, vẫy' });
const listF = pf.split('DANH SÁCH CLIP ANIMATION')[1].split('DANH SÁCH HIỆU ỨNG')[0];
assert.ok(listF.includes('a2 | Chạy nhanh') && listF.includes('a3 | Vẫy tay chào') && !listF.includes('a1 |') && !listF.includes('a4 |'), 'prompt chỉ có clip khớp');
assert.ok(listF.includes('2/4 clip'), 'ghi chú đã lọc 2/4');
const bigA = SKIT.buildCatalog({ animations: Array.from({ length: 300 }, (_, i) => ({ id: 'clip' + i, name: (i % 10 ? 'Khác ' : 'Chạy ') + i, duration: 1 })) });
assert.ok(SKIT.buildPrompt('x', bigA, { animFilter: 'chạy' }).length < SKIT.buildPrompt('x', bigA, {}).length - 3000, 'lọc làm prompt nhẹ hơn rõ rệt');
assert.ok(SKIT.buildPrompt('x', bigA, {}).includes('còn 50 clip nữa'), 'không lọc → hành vi cũ');

// 7) chế độ PHIM HOÀN CHỈNH
const plan = SKIT.filmPlan(10);
assert.equal(plan.open + plan.dev + plan.end, plan.n); assert.ok(plan.open >= 1 && plan.dev >= 1 && plan.end >= 2);
assert.equal(SKIT.filmPlan(1).n, SKIT.FILM_MIN, 'tối thiểu'); assert.equal(SKIT.filmPlan(999).n, SKIT.FILM_MAX, 'tối đa');
const pFilm = SKIT.buildPrompt('Cô Mai đi tìm con mèo', cat, { mode: 'film', scenes: 10, total: 120, humor: 4, genre: 'phiêu lưu', theme: 'biết ơn' });
for (const k of ['HOOK Ở ĐẦU', 'MỞ ĐẦU', 'MÂU THUẪN', 'XUNG ĐỘT LEO THANG', 'HÀI HƯỚC', 'CÚ NGOẶT KẾT', 'Ý NGHĨA & GIÁ TRỊ', 'BỘ PHIM HOÀN CHỈNH', '"theme"', '"twist"', '"foreshadow"'])
  assert.ok(pFilm.includes(k), 'prompt phim thiếu: ' + k);
assert.ok(pFilm.includes('ít nhất 4 tình huống gây cười') && pFilm.includes('phiêu lưu') && pFilm.includes('biết ơn') && pFilm.includes('120 giây'));
assert.ok(pFilm.includes(plan.open + ' cảnh MỞ ĐẦU') && pFilm.includes(plan.end + ' cảnh KẾT THÚC'));
assert.ok(pFilm.includes('walk | Đi bộ | 2.5'), 'vẫn liệt kê danh mục');
const pScn = SKIT.buildPrompt('Cô Mai đi dưới mưa', cat, { scenes: 2 });
assert.ok(!pScn.includes('HOOK Ở ĐẦU') && !pScn.includes('"theme"') && pScn.includes('Tạo khoảng 2 cảnh'), 'chế độ cảnh rời giữ nguyên như cũ');

const good = { title: 'Mèo mất tích', logline: 'l', genre: 'hài', hook: 'Con mèo đội nón bay qua cửa sổ', conflict: 'muốn tìm mèo ↔ sợ bóng tối', twist: 'Con mèo là người mất tích', theme: 'Biết trân trọng điều ở bên mình', scenes: [
  { name: 'Mèo bay', act: 'open', beat: 'hook', chars: [{ ref: 'A', character: 'Cô Mai' }], actions: [{ who: 'A', clip: 'wave', start: 0 }], speech: [{ who: 'A', text: 'Á!', start: 0.5 }], foreshadow: 'chiếc nón' },
  { name: 'Khởi hành', act: 'open', beat: 'incite', chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Vấp ngã', act: 'develop', beat: 'comedy', gags: ['trượt vỏ chuối', 'nói chuyện với bù nhìn'], chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Đối đầu', act: 'develop', beat: 'conflict', chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Leo thang', act: 'develop', beat: 'escalate', gags: ['gà đuổi'], chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Tồi tệ nhất', act: 'develop', beat: 'crisis', chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Cao trào', act: 'end', beat: 'climax', chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Ngoặt', act: 'end', beat: 'twist', payoff: 'chiếc nón', chars: [{ ref: 'A', character: 'Cô Mai' }] },
  { name: 'Dư âm', act: 'end', beat: 'resolve', chars: [{ ref: 'A', character: 'Cô Mai' }] },
] };
const rf = SKIT.normalize(good, cat, ctx);
assert.ok(rf.film && rf.film.theme === good.theme && rf.film.twist === good.twist, 'trả thông tin phim');
assert.deepEqual(rf.warnings, [], 'phim đủ cấu trúc → không cảnh báo: ' + rf.warnings.join(' | '));
assert.ok(rf.scenes[0].name.startsWith('🎣') && rf.scenes[7].name.startsWith('🌀'), 'emoji beat trước tên cảnh');
assert.equal(rf.scenes[0].beat, 'hook'); assert.equal(rf.scenes[0].act, 'open'); assert.equal(rf.scenes[2].gags.length, 2);

const bad = { scenes: [{ name: 'Chào', beat: 'setup', chars: [{ character: 'Cô Mai' }], speech: [{ text: 'Xin chào', start: 6 }] }, { name: 'Đi', chars: [{ character: 'Cô Mai' }] }, { name: 'Hết', chars: [{ character: 'Cô Mai' }] }] };
const wb = SKIT.checkFilm(bad, { humor: 3 }).join(' | ');
for (const k of ['Hook: cảnh đầu chỉ bắt đầu sau giây', 'beat "hook"', 'conflict', 'Xung đột', 'crisis', 'Hài hước', 'twist', 'foreshadow', 'theme'])
  assert.ok(wb.includes(k), 'phải cảnh báo: ' + k + ' — ' + wb);
assert.ok(SKIT.checkFilm({ scenes: [{}] }).some(w => w.includes('quá ngắn')));
assert.equal(SKIT.normalize({ scenes: [{ name: 'X', chars: [] }] }, cat, ctx).film, null, 'kịch bản thường không có film');
assert.ok(SKIT.normalize({ scenes: [{ name: 'X', chars: [] }] }, cat, { ...ctx, film: true }).film, 'ctx.film ép chế độ phim');

// 5) lỗi cấu trúc
assert.throws(() => SKIT.normalize({}, cat, ctx), /scenes/);
console.log('script-kit: OK (' + r.warnings.length + ' cảnh báo như mong đợi)');

// 💬 Phụ đề: mỗi lời thoại → 1 khối dlg gắn với giọng (from), "subtitles" thêm chú thích không giọng, track phụ đề không chồng giờ
{
  const rr = SKIT.normalize({ scenes: [{
    name: 'PĐ', duration: 6, chars: [{ ref: 'A', character: 'Cô Mai' }, { ref: 'B', character: 'Hero' }],
    speech: [{ who: 'A', text: 'Chào bạn', start: 0 }, { who: 'B', text: 'Chào lại nhé', start: 0 }],
    subtitles: [{ text: 'Sáng hôm sau…', start: 0, dur: 2 }, { who: 'A', text: 'Chú thích 2', start: 1, dur: 2 }, { text: '' }],
  }] }, cat, ctx);
  const tr = rr.scenes[0].tracks, ttsIt = tr.flatMap(t => t.items).filter(x => x.type === 'tts'), dl = tr.filter(t => t.subs).flatMap(t => t.items);
  assert.equal(rr.subCount, 4); assert.equal(dl.length, 4);
  for (const v of ttsIt) { const d = dl.find(x => x.from === v.id); assert.ok(d); assert.equal(d.text, v.text); assert.equal(d.start, v.start); assert.equal(d.dur, v.dur); }
  assert.equal(dl.find(x => x.text === 'Chào bạn').who, 'Cô Mai');
  assert.ok(dl.every(x => x.type === 'dlg' && x.font && x.size > 0 && x.y === 88));
  for (const t of tr.filter(t => t.subs)) { const it = [...t.items].sort((a, b) => a.start - b.start); for (let i = 1; i < it.length; i++) assert.ok(it[i].start >= it[i - 1].start + it[i - 1].dur - 1e-6); }
  assert.equal(SKIT.normalize({ scenes: [{ chars: [{ ref: 'A', character: 'Hero' }], speech: [{ who: 'A', text: 'x', start: 0 }] }] }, cat, { ...ctx, subs: false }).subCount, 0);
  assert.ok(SKIT.buildPrompt('ý tưởng', cat, { scenes: 2 }).includes('"subtitles"'));
}
console.log('script-kit: phụ đề OK');
