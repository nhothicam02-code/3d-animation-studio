// Chạy: node tests/script-kit-lang-zh.test.mjs — kiểm tra thể loại "Học ngôn ngữ" (tiếng Trung, HSK) của js/script-kit.js.
import assert from 'node:assert/strict';
import * as SKIT from '../js/script-kit.js';

let n = 0; const uid = () => 'id' + (++n);
const cat = SKIT.buildCatalog({
  characters: { 'Hero.glb': {} }, custom: [{ id: 'c1', name: 'Cô Mai', base: 'Girl.glb', dataPath: 'characters/custom/c1.json' }],
  animations: [{ id: 'idle', name: 'Đứng', duration: 2, loop: true }], fx: { rain: { name: 'Mưa' } }, audio: [],
});
const learn = { lang: 'zh', level: 'HSK1', topic: 'gọi món ở nhà hàng, quán cà phê', reading: true, romaji: true, en: true, vi: false, struct: true, letters: true, slow: true, repeat: true, intro: true, slowRate: '0.6', recap: true };
const ctx = { uid, CAMD: { target: '', shot: 'medium', mv: 'none', fxk: 'none' }, fxDefaults: id => ({ fx: id }), fxDur: () => 3, estDur: (t, r) => Math.max(1, t.length * .22 / (r || 1)), lang: 'zh', learn };

// 0) có trong danh sách ngôn ngữ, ja vẫn còn
assert.deepEqual(Object.keys(SKIT.LEARN), ['ja', 'zh']);
assert.equal(SKIT.learnCfg({ lang: 'zh' }).native, '中文');
assert.deepEqual(SKIT.LEARN.zh.levels.map(l => l[0]), ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6']);
assert.ok(SKIT.LEARN.zh.levels.every(l => SKIT.LEARN.zh.level[l[0]]), 'mỗi trình độ đều có mô tả');

// 1) prompt học tiếng Trung
const p = SKIT.buildPrompt('Học gọi món', cat, { kind: 'lang', learn, lang: 'zh', scenes: 3, total: 90 });
for (const k of ['BÀI HỌC TIẾNG TRUNG', 'HSK 1', 'gọi món ở nhà hàng', '\"reading\"', 'pinyin', '\"en\"', '\"pattern\"', '\"pattern_en\"', '\"parts\"', '\"hanzi\"', '\"hv\"', 'Hán Việt', 'GIẢN THỂ', '\"vocab\"', '\"goal\"', '\"grammar\"', 'tên bài học', 'hai lần', 'measure']) assert.ok(p.includes(k), 'thiếu ' + k);
for (const k of ['romaji', 'hiragana', 'kanji', 'JLPT', 'Hepburn', 'ください']) assert.ok(!p.includes(k), 'lẫn nội dung tiếng Nhật: ' + k);
assert.ok(!p.includes('1) CHUYỂN THỂ') && !p.includes('HOOK'));
const p2 = SKIT.buildPrompt('x', cat, { kind: 'lang', learn: { ...learn, level: 'HSK4', struct: false, letters: false, slow: false }, lang: 'zh' });
assert.ok(p2.includes('HSK 4') && !p2.includes('\"parts\"') && !p2.includes('\"hanzi\"') && !p2.includes('hai lần'));
const pj = SKIT.buildPrompt('x', cat, { kind: 'lang', learn: { ...learn, lang: 'ja', level: 'N5' }, lang: 'ja' });
assert.ok(pj.includes('\"romaji\"') && pj.includes('\"kanji\"') && pj.includes('JLPT N5') && !pj.includes('\"hanzi\"'), 'ja không bị ảnh hưởng');
const z = SKIT.autoPlan('chào hỏi', { mode: 'lang' }); assert.equal(z.scenes, 3);

// 2) learnLines / bảng chữ Hán mới / bảng cấu trúc
const C = SKIT.LEARN.zh;
const sp0 = { text: '我是学生。', reading: 'Wǒ shì xuésheng.', romaji: 'bỏ qua', en: 'I am a student.', pattern: 'N1 是 N2', pattern_en: 'N1 is N2',
  parts: [{ w: '我', role: 'pronoun' }, { w: '是', role: 'verb' }, { w: '学生', role: 'noun' }], hanzi: [{ k: '学', r: 'xué', hv: 'học', en: 'to study' }, { k: '生', r: 'shēng', hv: '', en: 'life' }] };
assert.deepEqual(SKIT.learnLines(sp0, learn, C).map(x => x[0]), ['reading', 'en'], 'tiếng Trung không có lớp romaji');
assert.deepEqual(SKIT.learnLines({ text: 'a', pinyin: 'Nǐ hǎo' }, learn, C), [['reading', 'Nǐ hǎo']], 'chấp nhận khoá "pinyin"');
assert.ok(SKIT.learnLines({ text: 'あ', romaji: 'a' }, { ...learn }, SKIT.LEARN.ja).some(x => x[0] === 'romaji'), 'ja vẫn có romaji');
const lb = SKIT.lettersBoard(sp0, SKIT.learnParts(sp0), C);
assert.ok(lb.startsWith('🔤 CHỮ HÁN MỚI') && lb.includes('学 (xué · học) = to study') && lb.includes('生 (shēng) = life'), lb);
assert.equal(SKIT.lettersBoard({ text: '你好' }, [], C), '', 'không có hanzi → không hiện bảng');
const sb = SKIT.structBoard(sp0, SKIT.learnParts(sp0));
assert.ok(sb.includes('N1 是 N2') && sb.includes('= N1 is N2') && sb.includes('学生 — noun'));

// 3) normalize
const raw = { title: 'Gọi món', scenes: [{
  name: 'Ở quán', duration: 12, goal: 'Ordering with 我要…', grammar: '我要 + noun = \"I want ~\".',
  chars: [{ ref: 'A', character: 'Cô Mai' }, { ref: 'B', character: 'Hero' }],
  actions: [{ who: 'A', clip: 'Đứng', start: 0, dur: 12, loop: true }],
  speech: [
    { who: 'A', text: '你好，我要一杯咖啡。', reading: 'Nǐ hǎo, wǒ yào yì bēi kāfēi.', romaji: 'không dùng', en: 'Hello, I would like a coffee.', pattern: '我 + 要 + M + N', pattern_en: 'I want a N', parts: [{ w: '你好', role: 'other' }, { w: '我', role: 'pronoun' }, { w: '要', role: 'verb' }, { w: '一杯', role: 'measure' }, { w: '咖啡', role: 'noun' }] },
    { who: 'B', text: '我是学生。', reading: 'Wǒ shì xuésheng.', en: 'I am a student.', pattern: 'N1 是 N2', pattern_en: 'N1 is N2', parts: [{ w: '我', role: 'pronoun' }, { w: '是', role: 'verb' }, { w: '学生', role: 'noun' }], hanzi: [{ k: '学', r: 'xué', hv: 'học', en: 'to study' }] },
    { who: 'A', text: 'ありがとう、学生です' },
    { who: 'A', text: 'Hello' }],
  vocab: [{ word: '咖啡', reading: 'kāfēi', en: 'coffee' }, { word: '学生', reading: 'xuésheng', en: 'student' }] }] };
const res = SKIT.normalize(raw, cat, ctx);
const items = res.scenes[0].tracks.flatMap(t => t.items), tts = items.filter(i => i.type === 'tts'), dlg = items.filter(i => i.type === 'dlg');
assert.equal(tts.length, 8, '4 câu × (bình thường + chậm)');
assert.deepEqual(tts.map(t => t.rate), [1, .6, 1, .6, 1, .6, 1, .6]); assert.ok(tts.every(t => t.lang === 'zh'));
assert.equal(tts[0].voice, ''); assert.equal(tts[2].voice, 'edge:zh-CN-YunxiNeural'); assert.equal(tts[4].voice, '', 'cùng nhân vật → cùng giọng');
const g1 = tts[2].grp, L1 = dlg.filter(d => d.grp === g1), by = k => L1.find(d => d.color === SKIT.LAYER[k].color && d.y === SKIT.LAYER[k].y);
assert.equal(by('jp').text, '我是学生。'); assert.equal(by('reading').text, 'Wǒ shì xuésheng.'); assert.equal(by('en').text, 'I am a student.');
assert.equal(by('romaji'), undefined, 'không có lớp romaji dù người dùng bật');
assert.ok(by('struct').text.includes('N1 是 N2') && by('letters').text.includes('学 (xué · học) = to study'));
const g0 = tts[0].grp, L0 = dlg.filter(d => d.grp === g0);
assert.ok(!L0.some(d => d.color === SKIT.LAYER.romaji.color && d.y === SKIT.LAYER.romaji.y), 'câu 1 cũng không có romaji');
assert.ok(L1.every(d => !d.from));
const recap = dlg.find(d => d.text.startsWith('📚 VOCABULARY')); assert.ok(recap && recap.text.includes('咖啡 (kāfēi) — coffee') && recap.text.includes('学生 (xuésheng) — student'));
assert.equal(res.vocabCount, 2);
assert.ok(res.warnings.some(w => w.includes('không phải tiếng Trung') && w.startsWith('Cảnh 1') || w.includes('không phải tiếng Trung')), 'kana / tiếng Anh bị cảnh báo');
const bad = res.warnings.find(w => w.includes('không phải tiếng Trung')); assert.ok(bad.includes('2 câu'), 'cả câu có kana và câu tiếng Anh đều bị tính: ' + bad);
assert.ok(res.warnings.some(w => w.includes('thiếu nghĩa tiếng Anh')) && res.warnings.some(w => w.includes('thiếu cấu trúc')));
assert.equal(res.learn, true);

console.log('script-kit-lang-zh: OK');
