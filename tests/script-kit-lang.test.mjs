// Chạy: node tests/script-kit-lang.test.mjs — kiểm tra thể loại "Học ngôn ngữ" (tiếng Nhật) của js/script-kit.js.
import assert from 'node:assert/strict';
import * as SKIT from '../js/script-kit.js';

let n = 0; const uid = () => 'id' + (++n);
const cat = SKIT.buildCatalog({
  characters: { 'Hero.glb': {} }, custom: [{ id: 'c1', name: 'Cô Mai', base: 'Girl.glb', dataPath: 'characters/custom/c1.json' }],
  animations: [{ id: 'idle', name: 'Đứng', duration: 2, loop: true }], fx: { rain: { name: 'Mưa' } }, audio: [],
});
const learn = { lang: 'ja', level: 'N5', topic: 'gọi món ở nhà hàng, quán cà phê', reading: true, romaji: true, en: true, vi: false, struct: true, letters: true, slow: true, repeat: true, intro: true, slowRate: '0.6', recap: true };
const ctx = { uid, CAMD: { target: '', shot: 'medium', mv: 'none', fxk: 'none' }, fxDefaults: id => ({ fx: id }), fxDur: () => 3, estDur: (t, r) => Math.max(1, t.length * .14 / (r || 1)), lang: 'ja', learn };

// 1) prompt học tiếng Nhật
const p = SKIT.buildPrompt('Học gọi món', cat, { kind: 'lang', learn, lang: 'ja', scenes: 3, total: 90 });
for (const k of ['BÀI HỌC TIẾNG NHẬT', 'JLPT N5', 'gọi món ở nhà hàng', '"reading"', '"romaji"', '"en"', '"pattern"', '"pattern_en"', '"parts"', '"kanji"', '"vocab"', '"goal"', '"grammar"', 'tên bài học', 'hai lần']) assert.ok(p.includes(k), 'thiếu ' + k);
assert.ok(!p.includes('1) CHUYỂN THỂ') && !p.includes('HOOK'));
const p2 = SKIT.buildPrompt('x', cat, { kind: 'lang', learn: { ...learn, level: 'N3', romaji: false, struct: false, letters: false, slow: false }, lang: 'ja' });
assert.ok(p2.includes('JLPT N3') && !p2.includes('"romaji"') && !p2.includes('"parts"') && !p2.includes('"kanji"') && !p2.includes('hai lần'));
assert.ok(SKIT.buildPrompt('Cô Mai đi dưới mưa', cat, { scenes: 2 }).includes('1) CHUYỂN THỂ'), 'thể loại thường không đổi');
const z = SKIT.autoPlan('chào hỏi', { mode: 'lang' }); assert.equal(z.scenes, 3); assert.equal(z.total, 90);

// 2) phân tích loại chữ / cấu trúc
const C = SKIT.LEARN.ja, sp0 = { text: '私は学生です。コーヒーをください', parts: [{ w: '私', role: 'topic' }, { w: 'は', role: 'particle' }, { w: '学生', role: 'noun' }, { w: 'です', role: 'copula' }, { w: 'コーヒー' }, { w: 'を' }], kanji: [{ k: '学', r: 'ガク', en: 'study' }], pattern: 'N1 は N2 です', pattern_en: 'N1 is N2' };
const lb = SKIT.lettersBoard(sp0, SKIT.learnParts(sp0), C);
assert.ok(lb.includes('漢字 Kanji: 私 · 学生') && lb.includes('ひらがな Hiragana: は · です · を') && lb.includes('カタカナ Katakana: コーヒー') && lb.includes('学 (ガク) = study'));
const sb = SKIT.structBoard(sp0, SKIT.learnParts(sp0));
assert.ok(sb.includes('N1 は N2 です') && sb.includes('= N1 is N2') && sb.includes('学生 — noun'));
assert.ok(SKIT.lettersBoard({ text: 'すみません' }, [], C).includes('ひらがな Hiragana: すみません'), 'không có parts → tự tách theo loại chữ');

// 3) normalize: đọc 2 lần, các lớp, giọng, vocab, cảnh báo
const raw = { title: 'Gọi món', scenes: [{
  name: 'Ở quán', duration: 12, goal: 'Ordering with ～をください', grammar: 'Noun + を + ください = "please give me ~".',
  chars: [{ ref: 'A', character: 'Cô Mai' }, { ref: 'B', character: 'Hero' }],
  actions: [{ who: 'A', clip: 'Đứng', start: 0, dur: 12, loop: true }],
  speech: [
    { who: 'A', text: 'すみません、コーヒーをください。', reading: 'すみません、コーヒーをください。', romaji: 'Sumimasen, kōhī o kudasai.', en: 'Excuse me, coffee please.', pattern: 'N を ください', pattern_en: 'Please give me N', parts: [{ w: 'すみません', role: 'other' }, { w: 'コーヒー', role: 'noun' }, { w: 'を', role: 'particle' }, { w: 'ください', role: 'verb' }] },
    { who: 'B', text: '私は学生です。', reading: 'わたしはがくせいです。', romaji: 'Watashi wa gakusei desu.', en: 'I am a student.', pattern: 'N1 は N2 です', pattern_en: 'N1 is N2', parts: [{ w: '私', role: 'topic' }, { w: 'は', role: 'particle' }, { w: '学生', role: 'noun' }, { w: 'です', role: 'copula' }], kanji: [{ k: '学', r: 'ガク', en: 'study' }] },
    { who: 'A', text: 'Hello' }],
  vocab: [{ word: 'ください', reading: 'ください', en: 'please give' }, { word: '学生', reading: 'がくせい', en: 'student' }] }] };
const res = SKIT.normalize(raw, cat, ctx);
const items = res.scenes[0].tracks.flatMap(t => t.items), tts = items.filter(i => i.type === 'tts'), dlg = items.filter(i => i.type === 'dlg');
assert.equal(tts.length, 6, '3 câu × (bình thường + chậm)');
assert.deepEqual(tts.map(t => t.rate), [1, .6, 1, .6, 1, .6]); assert.ok(tts.every(t => t.lang === 'ja'));
assert.ok(tts[0].start >= 3 && tts[1].start >= tts[0].start + tts[0].dur, 'có thẻ mục tiêu trước; chậm nằm sau bình thường');
assert.ok(tts[2].start > tts[1].start + tts[1].dur, 'có khoảng lặng nhắc lại trước câu sau');
assert.equal(tts[0].voice, ''); assert.equal(tts[2].voice, 'edge:ja-JP-KeitaNeural'); assert.equal(tts[4].voice, '', 'cùng nhân vật → cùng giọng');
const g1 = tts[2].grp, L1 = dlg.filter(d => d.grp === g1), by = k => L1.find(d => d.color === SKIT.LAYER[k].color && d.y === SKIT.LAYER[k].y);
assert.equal(by('jp').text, '私は学生です。'); assert.equal(by('reading').text, 'わたしはがくせいです。'); assert.equal(by('romaji').text, 'Watashi wa gakusei desu.'); assert.equal(by('en').text, 'I am a student.');
assert.ok(by('struct').text.includes('N1 は N2 です') && by('letters').text.includes('漢字 Kanji: 私 · 学生'));
assert.ok(L1.every(d => !d.from), 'khung học không gắn from');
const span = by('jp'); assert.ok(span.start === tts[2].start && span.start + span.dur >= tts[3].start + tts[3].dur, 'lớp chữ phủ cả đọc thường + chậm + nhắc lại');
assert.deepEqual(L1.filter(d => d.text.startsWith('🔊') || d.text.startsWith('🐢') || d.text.startsWith('🗣')).map(d => d.text.slice(0, 2)), ['🔊', '🐢', '🗣']);
assert.ok(dlg.some(d => d.text.startsWith('📚 Ở quán') && d.text.includes('🎯 Ordering with')));
const recap = dlg.find(d => d.text.startsWith('📚 VOCABULARY')); assert.ok(recap && recap.text.includes('学生 (がくせい) — student') && recap.start >= tts[5].start + tts[5].dur);
assert.equal(res.vocabCount, 2); assert.ok(res.scenes[0].note.includes('📐 Noun'));
assert.ok(res.warnings.some(w => w.includes('không phải tiếng Nhật')) && res.warnings.some(w => w.includes('thiếu nghĩa tiếng Anh')) && res.warnings.some(w => w.includes('thiếu cấu trúc')));
assert.ok(res.scenes[0].duration >= recap.start + recap.dur - 1, 'thời lượng cảnh phủ cả bảng từ vựng');

// 4) tắt tuỳ chọn
const res2 = SKIT.normalize(raw, cat, { ...ctx, learn: { ...learn, slow: false, repeat: false, intro: false, recap: false, struct: false, letters: false, romaji: false, vi: true } });
const i2 = res2.scenes[0].tracks.flatMap(t => t.items);
assert.equal(i2.filter(i => i.type === 'tts').length, 3); assert.ok(!i2.some(i => i.type === 'dlg' && /^(📚|🐢|🗣|📐|🔤)/.test(i.text)));

// 5) thể loại thường không đổi
const rs = SKIT.normalize({ scenes: [{ name: 'A', duration: 5, chars: [{ ref: 'A', character: 'Hero' }], speech: [{ who: 'A', text: 'Xin chào' }] }] }, cat, { ...ctx, lang: 'vi', learn: null });
const i3 = rs.scenes[0].tracks.flatMap(t => t.items);
assert.equal(i3.filter(i => i.type === 'tts').length, 1); assert.equal(i3.find(i => i.type === 'dlg').text, 'Xin chào'); assert.equal(i3.find(i => i.type === 'dlg').from, i3.find(i => i.type === 'tts').id); assert.equal(rs.learn, false);

console.log('script-kit-lang: OK');
