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
// 6) ✨ Hành động tự sáng tạo (newActions)
{
  const pg = SKIT.buildPrompt('Cô Mai chào', cat, { scenes: 2 });
  assert.ok(pg.includes('"newActions"') && pg.includes('HÀNH ĐỘNG TỰ SÁNG TẠO') && pg.includes('"id":"vay-tay"'), 'prompt mặc định có phần tự sáng tạo + ví dụ');
  const off = SKIT.buildPrompt('Cô Mai chào', cat, { scenes: 2, gen: false });
  assert.ok(!off.includes('newActions') && !off.includes('HÀNH ĐỘNG TỰ SÁNG TẠO'), 'gen:false → prompt như cũ');
  assert.ok(pg.includes('ưu tiên') || pg.includes('ƯU TIÊN'), 'dặn ưu tiên clip có sẵn');

  const mk = extra => ({ newActions: [{ id: 'chi-tay', name: 'Chỉ tay ra cửa', dur: 2, keys: [{ t: 0, pose: 'idle' }, { t: .6, pose: { rArm: 'fwd out:0.3', rFore: 'fwd out:0.3', head: { turn: -25 } } }] }],
    scenes: [{ name: 'S', duration: 6, chars: [{ ref: 'A', character: 'Hero' }], actions: [{ who: 'A', clip: 'Đi bộ', start: 0, dur: 2 }, { who: 'A', clip: 'chi-tay', start: 2 }, { who: 'A', clip: 'chi-tay', start: 4, dur: 1 }, ...(extra || [])] }] });

  // a) tham chiếu theo id → clip 'ai-…' ; clip thư viện vẫn nhận; một định nghĩa dùng 2 lần chỉ đăng ký 1 lần
  const r1 = SKIT.normalize(mk(), cat, ctx), cl = r1.scenes[0].chars[0].clips;
  assert.equal(cl.length, 3); assert.equal(cl[0].clip, 'walk');
  assert.ok(/^ai-chi-tay-/.test(cl[1].clip) && cl[1].clip === cl[2].clip, cl.map(x => x.clip).join());
  assert.equal(cl[1].dur, 2, 'dur mặc định = dur của hành động'); assert.equal(cl[2].dur, 1, 'dur ghi đè'); assert.equal(cl[1].loop, false);
  assert.deepEqual(Object.keys(r1.genClips), [cl[1].clip]); assert.deepEqual(r1.warnings, []);
  assert.ok(r1.genClips[cl[1].clip].keys.length === 2 && Array.isArray(r1.genClips[cl[1].clip].keys[1].pose.rArm), 'genClips lưu dạng số gọn, lưu được vào dự án');
  assert.deepEqual(JSON.parse(JSON.stringify(r1.genClips)), r1.genClips, 'genClips là JSON thuần');

  // b) tham chiếu theo tên (không dấu), nhập lại cùng nội dung → cùng id (idempotent)
  const r2 = SKIT.normalize({ ...mk(), scenes: [{ ...mk().scenes[0], actions: [{ who: 'A', clip: 'chi tay ra cua', start: 0 }] }] }, cat, ctx);
  assert.equal(r2.scenes[0].chars[0].clips[0].clip, cl[1].clip);

  // c) clip thư viện khớp đúng id → dùng thư viện, không tạo mới (định nghĩa không dùng đến không đăng ký)
  const r3 = SKIT.normalize({ newActions: mk().newActions, scenes: [{ name: 'S', chars: [{ ref: 'A', character: 'Hero' }], actions: [{ who: 'A', clip: 'wave', start: 0 }] }] }, cat, ctx);
  assert.equal(r3.scenes[0].chars[0].clips[0].clip, 'wave'); assert.deepEqual(r3.genClips, {});

  // d) định nghĩa ngay trong hành động (keys inline) và newActions đặt trong cảnh
  const r4 = SKIT.normalize({ scenes: [{ name: 'S', chars: [{ ref: 'A', character: 'Hero' }], newActions: [{ id: 'gat', name: 'Gật đầu', dur: 1, keys: [{ t: 0, pose: { head: { nod: 0 } } }, { t: .4, pose: { head: { nod: 18 } } }, { t: 1, pose: { head: { nod: 0 } } }] }],
    actions: [{ who: 'A', clip: 'gat', start: 0 }, { who: 'A', name: 'Giơ tay', dur: 1.5, keys: [{ t: 0, pose: 'idle' }, { t: .7, pose: { lArm: 'up', lFore: 'up' } }], start: 1 }] }] }, cat, ctx);
  assert.equal(r4.scenes[0].chars[0].clips.length, 2); assert.equal(Object.keys(r4.genClips).length, 2); assert.deepEqual(r4.warnings, []);
  assert.equal(r4.scenes[0].chars[0].clips[1].dur, 1.5);

  // e) cảnh báo: khóa xương lạ, hướng không hiểu, định nghĩa rỗng, clip không tồn tại
  const r5 = SKIT.normalize({ newActions: [{ id: 'xau', name: 'Xấu', keys: [{ t: 0, pose: { tailWag: 'up', rArm: 'upwards-ish' } }] }, { id: 'rong', name: 'Rỗng', keys: [] }],
    scenes: [{ name: 'S', chars: [{ ref: 'A', character: 'Hero' }], actions: [{ who: 'A', clip: 'xau', start: 0 }, { who: 'A', clip: 'rong', start: 1 }, { who: 'A', clip: 'khong-co-that', start: 2 }] }] }, cat, ctx);
  const w5 = r5.warnings.join('\n');
  assert.ok(w5.includes('tailWag') && w5.includes('upwards-ish') && w5.includes('không có khung tư thế') && w5.includes('khong-co-that'), w5);
  assert.equal(r5.scenes[0].chars[0].clips.length, 1, 'chỉ hành động "xấu" (còn dùng được) được giữ; "rỗng" và clip không có bị bỏ');

  // f) tắt chế độ: bỏ qua newActions + cảnh báo rõ ràng; hành động trỏ vào đó bị bỏ
  const r6 = SKIT.normalize(mk(), cat, { ...ctx, gen: false });
  assert.deepEqual(r6.genClips, {}); assert.ok(r6.warnings.some(w => w.includes('đang tắt')) && r6.warnings.some(w => w.includes('chi-tay')), r6.warnings.join('|'));
  assert.equal(r6.scenes[0].chars[0].clips.length, 1);

  // g) kịch bản dạng mảng cảnh / không newActions: không đổi hành vi
  assert.deepEqual(SKIT.normalize([{ name: 'X', chars: [{ character: 'Hero' }], actions: [{ clip: 'walk' }] }], cat, ctx).genClips, {});
}

/* ---------- 😀 Biểu cảm & 💬 Phụ đề trong kịch bản JSON ---------- */
{
  const catE = SKIT.buildCatalog({ characters: { 'Hero.glb': {} }, exprs: ['Vui', 'Buồn', 'Vui', 'Giận', ''] });
  assert.deepEqual(catE.exprs, ['Vui', 'Buồn', 'Giận'], 'danh sách biểu cảm bỏ trùng / rỗng');
  const pe = SKIT.buildPrompt('thử', catE, {});
  assert.ok(pe.includes('"expressions"') && pe.includes('"subtitles"') && pe.includes('"expr"'), 'mẫu JSON có expressions / subtitles / expr');
  assert.ok(pe.split('DANH SÁCH BIỂU CẢM (tên):')[1].trim().startsWith('Vui | Buồn | Giận'), 'prompt liệt kê biểu cảm của thư viện');
  const pd = SKIT.buildPrompt('thử', SKIT.buildCatalog({}), {});
  assert.ok(pd.includes('Bình thường | Vui | Buồn') && pd.includes('bộ tên chuẩn'), 'chưa có skin → dùng bộ tên chuẩn');

  const raw = { scenes: [{ name: 'E', duration: 6, chars: [{ ref: 'A', character: 'Hero' }, { ref: 'B', character: 'Hero' }],
    speech: [{ who: 'A', text: 'Chào bạn', start: 0, expr: 'Vui' }, { who: 'B', text: 'Ồn ào quá', start: 0, sub: false }],
    expressions: [{ who: 'B', expr: 'angry', start: 0.5, dur: 2 }, { who: 'B', expr: 'Buồn', start: 1.5, dur: 2 }, { who: 'Z', expr: 'Vui', start: 0 }],
    subtitles: [{ who: '', text: 'Sáng hôm sau…', start: 5, dur: 2 }, { who: 'A', text: 'thì thầm', start: 0.1, dur: 1 }, { text: '   ' }] }] };
  const re = SKIT.normalize(raw, cat, ctx), se = re.scenes[0], all = se.tracks.flatMap(t => t.items);
  const dl = all.filter(x => x.type === 'dlg'), ex = all.filter(x => x.type === 'expr'), tt = all.filter(x => x.type === 'tts');
  // phụ đề: mỗi thoại 1 phụ đề gắn from (trừ sub:false) + phụ đề đứng riêng (solo)
  const lnk = dl.filter(x => x.from);
  assert.equal(lnk.length, 1, 'chỉ thoại không sub:false có phụ đề tự động');
  assert.equal(lnk[0].from, tt[0].id); assert.equal(lnk[0].text, 'Chào bạn'); assert.equal(lnk[0].who, se.chars[0].name);
  assert.equal(lnk[0].start, tt[0].start); assert.equal(lnk[0].dur, tt[0].dur);
  const solo = dl.filter(x => x.solo); assert.equal(solo.length, 2);
  assert.equal(solo.find(x => x.text === 'Sáng hôm sau…').nm, false, 'lời dẫn không có tên người nói');
  assert.equal(solo.find(x => x.text === 'thì thầm').who, se.chars[0].name);
  assert.ok(dl.every(x => x.y === 88 && x.size === 34 && x.lock === true), 'phụ đề có đủ trường kiểu chữ mặc định');
  for (const tr of se.tracks.filter(t => t.items.some(x => x.type === 'dlg'))) {
    assert.ok(tr.subs === true && tr.items.every(x => x.type === 'dlg'), 'phụ đề nằm riêng trong track subs');
    const a = [...tr.items].sort((p, q) => p.start - q.start); for (let i = 1; i < a.length; i++) assert.ok(a[i].start >= a[i - 1].start + a[i - 1].dur - 1e-6, 'phụ đề cùng track không chồng giờ');
  }
  // biểu cảm: tên giữ ở exprName (id tra theo skin lúc dựng cảnh); khối sau cắt đuôi khối trước; nhân vật lạ bị cảnh báo
  assert.equal(ex.length, 3); assert.ok(ex.every(x => x.expr === '' && x.exprName && x.sync === true && x.blink === true));
  const eA = ex.filter(x => x.ch === se.chars[0].id), eB = ex.filter(x => x.ch === se.chars[1].id).sort((p, q) => p.start - q.start);
  assert.equal(eA.length, 1); assert.equal(eA[0].exprName, 'Vui'); assert.equal(eA[0].start, tt[0].start, 'expr trong speech bắt đầu cùng câu thoại'); assert.ok(eA[0].dur >= tt[0].dur);
  assert.equal(eB.length, 2); assert.equal(eB[0].dur, 1, 'khối biểu cảm sau cắt đuôi khối trước (0,5 → 1,5)');
  assert.ok(re.warnings.some(w => w.includes('“Z”')), re.warnings.join('|'));
  assert.deepEqual(re.stats, { expr: 3, subs: 3 });
  assert.ok(se.duration >= 7, 'phụ đề cuối (5 + 2 giây) kéo dài cảnh');

  // ctx.dlgDefaults / ctx.subOpts (Studio truyền DEFS.dlg và tùy chọn phụ đề): áp vào phụ đề tự động
  const rc = SKIT.normalize({ scenes: [{ chars: [{ character: 'Hero' }], speech: [{ text: 'Hi', start: 0 }] }] }, cat, { ...ctx, dlgDefaults: () => ({ size: 50, color: '#ff0', x: 50, y: 90, nm: true, anim: 'none', dur: 3, who: '' }), subOpts: { nm: false, anim: 'fade' } });
  const dc = rc.scenes[0].tracks.flatMap(t => t.items).find(x => x.type === 'dlg');
  assert.equal(dc.size, 50); assert.equal(dc.color, '#ff0'); assert.equal(dc.nm, false); assert.equal(dc.anim, 'fade');

  // matchExpr: id → tên đúng → chứa → đồng nghĩa (không dấu)
  const L = [{ id: 'e1', name: 'Bình thường' }, { id: 'e2', name: 'Vui' }, { id: 'e3', name: 'Ngạc nhiên' }, { id: 'e4', name: 'Giận' }, { id: 'e5', name: 'Khóc' }];
  assert.equal(SKIT.matchExpr(L, 'e3').name, 'Ngạc nhiên'); assert.equal(SKIT.matchExpr(L, 'vui').id, 'e2'); assert.equal(SKIT.matchExpr(L, 'ngac nhien').id, 'e3');
  assert.equal(SKIT.matchExpr(L, 'happy').id, 'e2'); assert.equal(SKIT.matchExpr(L, 'angry').id, 'e4'); assert.equal(SKIT.matchExpr(L, 'surprised').id, 'e3');
  assert.equal(SKIT.matchExpr(L, 'Normal').id, 'e1'); assert.equal(SKIT.matchExpr(L, 'đói bụng'), null); assert.equal(SKIT.matchExpr([], 'vui'), null); assert.equal(SKIT.matchExpr(L, ''), null);

  // kịch bản cũ (không expr / subtitles) vẫn chạy; thoại vẫn có phụ đề tự động
  assert.deepEqual(SKIT.normalize({ scenes: [{ chars: [{ character: 'Hero' }] }] }, cat, ctx).stats, { expr: 0, subs: 0 });
}

console.log('script-kit: OK (' + r.warnings.length + ' cảnh báo như mong đợi)');
