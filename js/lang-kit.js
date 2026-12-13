/* Thể loại HỌC NGÔN NGỮ theo MẪU VIDEO.
   Luồng: buildPrompt(brief, learn) → AI chỉ viết NỘI DUNG bài học (JSON) → normalize(raw, cat, ctx) → Studio dựng cảnh đúng mẫu
   (sân khấu, nhân vật, camera, biểu cảm, chữ nhiều lớp, giọng đọc). AI không phải chọn clip / nền / camera nên prompt rất nhẹ.
   Thêm ngôn ngữ  = thêm 1 mục vào LANGS (+ 1 mục vào UI nếu dùng làm ngôn ngữ hướng dẫn).
   Thêm mẫu video = thêm 1 mục vào TEMPLATES (stages · cast · rules · schema · build) — xem mau1 ở cuối file.
   Phần thuần (không đụng DOM / three), kiểm thử được bằng node. */

const r2 = v => Math.round(v * 100) / 100;
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const S = v => String(v ?? '').replace(/\s*\n\s*/g, ' ').trim();
export const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
function findBy(list, q) {   // id → tên đúng → tên chứa (không dấu)
  if (q === undefined || q === null || q === '') return null;
  const s = String(q), f = fold(s);
  return list.find(x => x.id === s) || list.find(x => fold(x.name) === f) || list.find(x => fold(x.name).includes(f) || (f.length > 3 && f.includes(fold(x.name)))) || null;
}
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/* ================= 1 · NGÔN NGỮ ================= */
/* rom = tên hệ phiên âm ('' = không có lớp phiên âm) · romRule = luật ghi trong prompt · ttsRule = (tuỳ chọn) trường "r": cách đọc cho giọng máy
   spc = ước lượng giây / ký tự khi đọc · voices = [nữ, nam] (Edge TTS) · script = nhận diện chữ viết để cảnh báo AI viết sai ngôn ngữ */
export const LANGS = {
  ja: {
    code: 'ja', name: 'tiếng Nhật', label: '🇯🇵 Tiếng Nhật', native: '日本語', spc: .19, script: /[\u3040-\u30ff\u4e00-\u9fff]/,
    voices: ['edge:ja-JP-NanamiNeural', 'edge:ja-JP-KeitaNeural'],
    rom: 'romaji', romRule: 'phiên âm Hepburn của cả câu (trợ từ は đọc "wa", を đọc "o", へ đọc "e"; viết hoa chữ đầu câu; giữ dấu câu)',
    ttsRule: 'cả câu viết lại bằng hiragana CHỈ khi có chữ Hán dễ bị giọng đọc máy đọc sai (vd 何人 → なんにん, 今日 → きょう, 大人 → おとな, số + 人 / 日 / 月); không cần thì BỎ trường này',
    levels: [["N5", "N5 — mới bắt đầu"], ["N4", "N4 — sơ cấp"], ["N3", "N3 — trung cấp"], ["N2", "N2 — trung cao cấp"], ["N1", "N1 — cao cấp"]], level: {
      N5: "JLPT N5 (~800 từ cơ bản): chỉ thể lịch sự です・ます; mẫu câu: は / が / を / に / で / の / も / と / へ, ～です, ～ます, ～ません, ～ましょう, ～ませんか, ～てください, ～たいです, ～がほしいです, ～が好きです, tính từ い / な, số đếm, giờ giấc, ngày tháng. Mỗi câu MỘT ý, ≤ ~15 ký tự. Chỉ dùng kanji N5 quen thuộc (私, 人, 日, 水, 学生, 先生, 今, 何…), còn lại viết hiragana. KHÔNG dùng kính ngữ phức tạp, thể điều kiện, bị động, sai khiến.",
      N4: "JLPT N4 (~1500 từ): thể lịch sự là chính; thể て (～ている, ～てから, ～てもいいです, ～てはいけません), thể ない, thể từ điển (～ことができる, ～つもり), ～たら, ～ので, ～でしょう, so sánh, ～ようにする; thể thân mật chỉ giữa bạn bè. Câu ≤ ~25 ký tự; kanji N4 trở xuống.",
      N3: "JLPT N3 (~3700 từ): thể thân mật và lịch sự đúng ngữ cảnh; bị động, sai khiến, ～ようだ / ～そうだ / ～らしい, ～ば, ～ても, ～ために, ～わけ, ～ことになる, kính ngữ cơ bản (いらっしゃる, 召し上がる, お～ください). Câu có thể có 2 mệnh đề.",
      N2: "JLPT N2 (~6000 từ): văn nói tự nhiên của người bản xứ (ngắn gọn, rút gọn, ～ちゃう, ～んだ), kính ngữ / khiêm nhường đầy đủ trong tình huống công việc, từ ghép Hán Nhật, ～につき, ～に違いない, ～わけにはいかない.",
      N1: "JLPT N1 (~10000 từ): tiếng Nhật tự nhiên không hạn chế ngữ pháp — thành ngữ, từ trang trọng, sắc thái ngầm, ～ざるを得ない, ～ともなると, cả văn nói đời thường lẫn công sở / báo chí.",
    }, culture: "Văn hóa: cúi chào (お辞儀) khi chào hỏi / cảm ơn / xin lỗi nếu có clip phù hợp; gọi nhau bằng họ + さん (trẻ em ちゃん / くん); ưu tiên tình huống thật như quán ăn, cửa hàng tiện lợi, ga tàu, văn phòng, trường học.",
  },
  zh: {
    code: 'zh', name: 'tiếng Trung', label: '🇨🇳 Tiếng Trung', native: '中文', spc: .22, script: /[\u4e00-\u9fff]/, not: /[\u3040-\u30ff]/,
    voices: ['edge:zh-CN-XiaoxiaoNeural', 'edge:zh-CN-YunxiNeural'],
    rom: 'pinyin', romRule: 'pinyin CÓ DẤU THANH của cả câu, viết liền các âm tiết trong cùng một từ, tách giữa các từ, viết hoa chữ đầu câu / tên riêng, giữ dấu câu (biến điệu 不 / 一 ghi theo cách đọc thực tế)',
    levels: [["HSK1", "HSK 1 — mới bắt đầu"], ["HSK2", "HSK 2 — sơ cấp"], ["HSK3", "HSK 3 — sơ trung cấp"], ["HSK4", "HSK 4 — trung cấp"], ["HSK5", "HSK 5 — trung cao cấp"], ["HSK6", "HSK 6 — cao cấp"]], level: {
      HSK1: "HSK 1 (~150 từ cơ bản): chỉ dùng từ và mẫu câu nhập môn — 我 / 你 / 他, 是, 有, 没有, 不, 吗, 呢, 的, 很, 也, 都, 在, 想, 要, 去, 来, 喜欢, 叫, 什么, 谁, 哪儿, 几, 多少钱, số đếm, giờ giấc, ngày tháng, lượng từ cơ bản (个, 口). Mỗi câu MỘT ý, ≤ ~10 chữ. KHÔNG dùng 把 / 被, bổ ngữ, câu phức, thành ngữ.",
      HSK2: "HSK 2 (~300 từ): thêm 了 (hoàn thành), 过, 在 / 正在 + động từ, 要…了, 比, 一起, 还, 吧, 可以 / 会 / 能, 因为…所以…, 一下, 得 + bổ ngữ trạng thái đơn giản, 从…到…, 离, 给, hỏi đường cơ bản. Câu ≤ ~15 chữ; chưa dùng 把 / 被.",
      HSK3: "HSK 3 (~600 từ): 把 cơ bản, 被, 虽然…但是…, 如果…就…, 一边…一边…, 越来越, 先…然后…, bổ ngữ kết quả (完 / 好 / 到 / 见) và bổ ngữ xu hướng (上来 / 下去), 才 / 就, 刚, 对…感兴趣, 为了, 或者 / 还是. Câu có thể có 2 mệnh đề, ≤ ~25 chữ.",
      HSK4: "HSK 4 (~1200 từ): 把 / 被 thành thạo, 不但…而且…, 除了…以外, 只要…就…, 只有…才…, 即使…也…, 既然…就…, 尽管…还是…, 关于 / 对于, 难道, 其实 / 竟然, bổ ngữ khả năng (听得懂 / 看不见), 连…都…; văn nói tự nhiên và vài thành ngữ phổ biến.",
      HSK5: "HSK 5 (~2500 từ): cả khẩu ngữ lẫn 书面语 tự nhiên, 与其…不如…, 无论…都…, 否则, 何况, 反而, 居然, 未必, 以至于, 即便, 难免, thành ngữ quen thuộc (四字成语), tình huống công việc (邮件, 会议, 谈判) và đời sống phức tạp hơn.",
      HSK6: "HSK 6 (~5000 từ): tiếng Trung tự nhiên không hạn chế ngữ pháp — 成语, 书面语 / văn báo chí, 之所以…是因为…, 固然, 乃至, 以便, 何尝, 莫非, từ trang trọng, sắc thái ngầm; cả khẩu ngữ đời thường (儿化, 嘛, 呗) lẫn văn bản công sở.",
    }, culture: "Văn hóa: chào hỏi 你好 / 您好 (người lớn tuổi, cấp trên dùng 您); gọi nhau bằng họ + chức danh (王老师, 李经理) hoặc 小 / 老 + họ giữa người quen; ưu tiên tình huống thật ở Trung Quốc đại lục như quán ăn / quán trà sữa, chợ và siêu thị, thanh toán bằng WeChat Pay / Alipay, tàu điện ngầm và tàu cao tốc (高铁), trường học, văn phòng, bệnh viện; dùng 请 / 谢谢 / 不客气 / 麻烦你 đúng chỗ; giọng Phổ thông (普通话).",
  },
  en: {
    code: 'en', name: 'tiếng Anh', label: '🇬🇧 Tiếng Anh', native: 'English', spc: .075, script: /[A-Za-z]/,
    voices: ['edge:en-US-AriaNeural', 'edge:en-US-GuyNeural'], rom: '', romRule: '',
    levels: [['A1', 'A1 — mới bắt đầu'], ['A2', 'A2 — sơ cấp'], ['B1', 'B1 — trung cấp'], ['B2', 'B2 — trung cao cấp'], ['C1', 'C1 — cao cấp']],
    level: {
      A1: 'CEFR A1 (~500 từ cơ bản): hiện tại đơn, be / have, câu hỏi Wh- đơn giản, can / want to / would like, this / that, số đếm, giờ giấc. Mỗi câu MỘT ý, ≤ ~8 từ. KHÔNG dùng thì hoàn thành, bị động, câu điều kiện, phrasal verb khó.',
      A2: 'CEFR A2 (~1000 từ): quá khứ đơn, hiện tại tiếp diễn, be going to, so sánh hơn / nhất, have to / should, some / any, much / many, phrasal verb thông dụng (get up, look for). Câu ≤ ~12 từ.',
      B1: 'CEFR B1 (~2000 từ): hiện tại hoàn thành, điều kiện loại 1–2, bị động cơ bản, mệnh đề quan hệ, used to, phrasal verb phổ biến, thành ngữ đơn giản; hội thoại đời sống / công việc.',
      B2: 'CEFR B2 (~4000 từ): các thì hoàn thành tiếp diễn, điều kiện loại 3 / hỗn hợp, câu gián tiếp, bị động nâng cao, từ nối trang trọng, collocation và thành ngữ tự nhiên.',
      C1: 'CEFR C1: tiếng Anh tự nhiên không hạn chế ngữ pháp — đảo ngữ, thành ngữ, sắc thái ngầm, cả văn nói lẫn văn viết trang trọng.',
    },
    culture: 'Ưu tiên tình huống thật: quán cà phê, cửa hàng, sân bay, văn phòng, trường học; lịch sự đúng chỗ (please, thank you, excuse me).',
  },
  ko: {
    code: 'ko', name: 'tiếng Hàn', label: '🇰🇷 Tiếng Hàn', native: '한국어', spc: .2, script: /[\uac00-\ud7af]/,
    voices: ['edge:ko-KR-SunHiNeural', 'edge:ko-KR-InJoonNeural'],
    rom: 'romaja', romRule: 'phiên âm La-tinh chuẩn Hàn Quốc của cả câu, ghi theo cách ĐỌC thực tế (vd 입니다 → imnida), tách theo từ, viết hoa chữ đầu câu',
    levels: [['TOPIK1', 'TOPIK 1 — mới bắt đầu'], ['TOPIK2', 'TOPIK 2 — sơ cấp'], ['TOPIK3', 'TOPIK 3 — trung cấp'], ['TOPIK4', 'TOPIK 4 — trung cao cấp'], ['TOPIK5', 'TOPIK 5 — cao cấp'], ['TOPIK6', 'TOPIK 6 — thành thạo']],
    level: {
      TOPIK1: 'TOPIK 1 (~800 từ): chỉ thể lịch sự 해요체 / 합니다체; 은/는, 이/가, 을/를, 에, 에서, 도, 와/과, 이에요/예요, 있어요/없어요, -고 싶어요, -(으)세요, 안 / 못, số đếm, giờ giấc. Mỗi câu MỘT ý, ≤ ~12 âm tiết.',
      TOPIK2: 'TOPIK 2 (~2000 từ): thêm -았/었어요, -(으)ㄹ 거예요, -(으)ㄹ까요?, -(으)니까, -아/어서, -지만, -(으)ㄹ 수 있다, -고 있다, -아/어 주세요, so sánh 보다.',
      TOPIK3: 'TOPIK 3 (~4000 từ): -는데, -(으)ㄴ/는 것 같다, -기 때문에, -게 되다, -아/어야 하다, -(으)면, -거나, 반말 giữa bạn bè, kính ngữ -(으)시-.',
      TOPIK4: 'TOPIK 4: bị động / sai khiến, -다가, -더라도, -(으)ㄴ 채로, trích dẫn gián tiếp -다고 하다, thành ngữ thông dụng, tình huống công việc.',
      TOPIK5: 'TOPIK 5: văn nói lẫn văn viết trang trọng, từ Hán-Hàn trừu tượng, mẫu câu nâng cao (-는 바람에, -(으)ㄹ 뿐만 아니라, -기 마련이다), thành ngữ.',
      TOPIK6: 'TOPIK 6: tiếng Hàn tự nhiên không hạn chế ngữ pháp — tục ngữ, từ cổ / trang trọng, sắc thái ngầm, báo chí và học thuật.',
    },
    culture: 'Văn hóa: cúi chào khi chào hỏi, dùng kính ngữ đúng với người lớn tuổi / cấp trên, gọi nhau bằng họ + 씨 / chức danh; ưu tiên tình huống quán ăn, cà phê, tàu điện ngầm, công ty, trường học.',
  },
  vi: {
    code: 'vi', name: 'tiếng Việt', label: '🇻🇳 Tiếng Việt', native: 'Tiếng Việt', spc: .08, script: /[a-zà-ỹđ]/i,
    voices: ['edge:vi-VN-HoaiMyNeural', 'edge:vi-VN-NamMinhNeural'], rom: '', romRule: '',
    levels: [['A1', 'A1 — mới bắt đầu'], ['A2', 'A2 — sơ cấp'], ['B1', 'B1 — trung cấp'], ['B2', 'B2 — trung cao cấp'], ['C1', 'C1 — cao cấp']],
    level: {
      A1: 'A1: chào hỏi, giới thiệu, số đếm, giá cả, gia đình; xưng hô cơ bản (tôi, bạn, anh, chị, em); câu ngắn kiểu "Tôi là…", "…bao nhiêu tiền?". Mỗi câu MỘT ý, ≤ ~8 từ.',
      A2: 'A2: quá khứ / tương lai với đã, đang, sẽ; hỏi đường, mua sắm, gọi món; từ chỉ loại (cái, con, quyển); so sánh hơn; câu ≤ ~12 từ.',
      B1: 'B1: câu ghép với vì… nên…, nếu… thì…, mặc dù… nhưng…; cách xưng hô theo tuổi và tình huống; công việc, du lịch, sức khỏe.',
      B2: 'B2: thành ngữ thông dụng, từ Hán-Việt phổ biến, sắc thái lịch sự / thân mật, câu bị động (bị / được), văn nói tự nhiên.',
      C1: 'C1: tiếng Việt tự nhiên không hạn chế — thành ngữ, tục ngữ, từ trang trọng, sắc thái ngầm, văn nói lẫn văn viết.',
    },
    culture: 'Ưu tiên tình huống thật: quán cà phê, chợ, xe buýt / xe ôm, nhà hàng; chú ý xưng hô theo tuổi (anh, chị, cô, chú, em).',
  },
};
export const DEFAULT_LANG = 'ja', DEFAULT_ILANG = 'vi';

/* Chữ cố định trên video, theo NGÔN NGỮ HƯỚNG DẪN. */
export const UI = {
  vi: { full: ['Xem lại', 'Toàn bộ hội thoại'], host: 'Người dẫn', part: n => 'Phần ' + n, note: 'Ghi chú ngôn ngữ', review: 'Ôn tập', reviewSub: 'Từ vựng và câu đố nhanh', vocab: 'Từ vựng', phrases: 'Câu hay dùng', quiz: 'Câu đố nhanh', qn: (n, m) => 'Câu ' + n + '/' + m, think: 'Suy nghĩ một chút nhé…', thanks: 'Cảm ơn các bạn đã xem!', see: 'Hẹn gặp lại ở bài học sau!' },
  ja: { full: ['総復習', '会話ぜんぶ'], host: 'ホスト', part: n => 'パート' + n, note: '言語ノート', review: '復習', reviewSub: '単語とクイズ', vocab: '単語', phrases: 'よく使う表現', quiz: 'クイズ', qn: (n, m) => '第' + n + '問/' + m, think: 'ちょっと考えてみましょう…', thanks: 'ご視聴ありがとうございました！', see: 'また次のレッスンで会いましょう！' },
  zh: { full: ['回顾', '完整对话'], host: '主持人', part: n => '第' + n + '部分', note: '语言笔记', review: '复习', reviewSub: '词汇与小测验', vocab: '词汇', phrases: '常用句', quiz: '小测验', qn: (n, m) => '第' + n + '题/' + m, think: '想一想……', thanks: '感谢观看！', see: '下节课见！' },
  en: { full: ['Replay', 'Full conversation'], host: 'Host', part: n => 'Part ' + n, note: 'Language note', review: 'Review', reviewSub: 'Vocabulary and quick quiz', vocab: 'Vocabulary', phrases: 'Useful phrases', quiz: 'Quick quiz', qn: (n, m) => 'Question ' + n + '/' + m, think: 'Think for a moment…', thanks: 'Thanks for watching!', see: 'See you in the next lesson!' },
  ko: { full: ['다시 보기', '전체 대화'], host: '진행자', part: n => '파트 ' + n, note: '언어 노트', review: '복습', reviewSub: '어휘와 퀴즈', vocab: '어휘', phrases: '자주 쓰는 표현', quiz: '퀵 퀴즈', qn: (n, m) => n + '/' + m + '번', think: '잠깐 생각해 보세요…', thanks: '시청해 주셔서 감사합니다!', see: '다음 수업에서 만나요!' },
};

/* ================= ÂM THANH TỰ TẠO (không cần file trong thư viện) =================
   Studio đăng ký các mục này như âm thanh thư viện; mẫu video chèn khối 'aud' trỏ tới id của chúng. */
const SR = 22050;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);   // số nốt MIDI → tần số
/* một nốt ấm: cơ bản + hoạ âm nhẹ, vào êm rồi tắt dần */
function note(buf, at, m, len, amp, decay = 4, attack = .006) {
  const f = hz(m), i0 = Math.round(at * SR), n = Math.round(len * SR);
  for (let i = 0; i < n && i0 + i < buf.length; i++) {
    const t = i / SR, env = Math.min(1, t / attack) * Math.exp(-decay * t) * Math.min(1, (len - t) / .03);
    buf[i0 + i] += amp * env * (Math.sin(2 * Math.PI * f * t) + .25 * Math.sin(4 * Math.PI * f * t) * Math.exp(-6 * t));
  }
}
/* tiếng “vút” chuyển phần: nhiễu lọc thông thấp, sáng dần rồi tối lại */
function whoosh(buf) {
  let y = 0, seed = 1;
  for (let i = 0; i < buf.length; i++) {
    const u = i / buf.length, s = Math.sin(Math.PI * u);
    seed = (seed * 16807) % 2147483647;
    y += (.02 + .3 * s * s) * ((seed / 2147483647) * 2 - 1 - y);
    buf[i] = .7 * s * s * y;
  }
}
/* nhạc nền tập trung (bản êm): hợp âm đệm nằm ở quãng trung (không còn nốt trầm < 160 Hz làm loa rè),
   mỗi nốt chỉ một sóng sin + hoạ âm rất nhẹ (không còn cặp sin lệch tần gây “rung / ù”), chuyển hợp âm bằng đường cong cosin,
   gảy thưa và mềm; cuối cùng lọc thông cao ~150 Hz + thông thấp ~2,4 kHz để loại tiếng “xè” và tiếng ù. */
function focusMusic(buf, total) {
  const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 64]], bar = 4, ov = 1.5;   // C△7 · Am7 · F△7 · G (nốt cao nhất 71 ≈ 494 Hz)
  for (let k = 0; k * bar < total; k++) {
    const c = chords[k % 4], at = k * bar, len = bar + ov;
    c.forEach((m, j) => {
      const f = hz(m), i0 = Math.round(at * SR), n = Math.round(len * SR), ph = j * 1.7;   // lệch pha từng nốt → không cộng đỉnh cùng lúc
      for (let i = 0; i < n && i0 + i < buf.length; i++) {
        const t = i / SR, up = Math.min(1, t / ov), dn = Math.min(1, (len - t) / ov), env = Math.sin(Math.PI / 2 * up) * Math.sin(Math.PI / 2 * dn);   // vào / ra êm, tổng công suất hai hợp âm liền nhau gần như không đổi
        buf[i0 + i] += .075 * env * (Math.sin(2 * Math.PI * f * t + ph) + .12 * Math.sin(4 * Math.PI * f * t + ph * 2));
      }
    });
    note(buf, at + .5, c[2] + 12, 2.2, .035, 2, .04);
    note(buf, at + 2.5, c[3] + 12, 1.8, .028, 2.4, .04);
  }
}
/* lọc vòng kín trên đúng một chu kỳ lặp (chạy 2 vòng, giữ vòng 2) nên chỗ nối đầu–cuối vẫn liền, không “khấc” */
function smooth(x, hp, lp, gain = 1) {
  const a = Math.exp(-2 * Math.PI * hp / SR), b = Math.exp(-2 * Math.PI * lp / SR);
  let l1 = 0, l2 = 0, l3 = 0, px = 0, py = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) {
    l1 = (1 - b) * x[i] + b * l1; l2 = (1 - b) * l1 + b * l2;   // thông thấp 2 bậc (mềm hơn 1 bậc)
    const y = a * (py + l2 - px); px = l2; py = y;               // thông cao 1 bậc
    if (pass) x[i] = y * gain;
  }
}
/* Tiếng môi trường & nhạc: tính MỘT chu kỳ rồi lặp lại (nhanh); phần đuôi tràn chu kỳ được cuộn về đầu nên không bị “khấc”. */
function loop(buf, sec, make, post) {
  const n = Math.round(sec * SR), x = new Float32Array(n + 2 * SR), one = x.subarray(0, n);
  make(x, sec);
  for (let i = n; i < x.length; i++) x[i - n] += x[i];
  if (post) post(one);
  for (let i = 0; i < buf.length; i++) buf[i] = one[i % n];
}
const rnd = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/* nhiễu lọc thông thấp (k càng nhỏ càng trầm), to nhỏ dần theo gain(t); giây cuối hoà vào giây đầu */
function noise(x, sec, k, amp, gain, seed) {
  const r = rnd(seed), n = Math.round(sec * SR), tail = SR;
  let y = 0;
  for (let i = 0; i < n + tail; i++) {
    y += k * (r() * 2 - 1 - y);
    const fade = i < tail ? Math.sin(Math.PI / 2 * i / tail) : i >= n ? Math.cos(Math.PI / 2 * (i - n) / tail) : 1;
    x[i] += amp * fade * gain((i % n) / SR) * y;
  }
}
/* chỉ có tiếng chim hót thưa (không còn tiếng gió nền) */
function birds(x, sec) {
  const r = rnd(11);
  for (let at = 1; at < sec - 1; at += 2 + r() * 3.5) {
    const f = 2600 + r() * 1800, k = 2 + Math.floor(r() * 3), amp = .03 + r() * .05, up = r() < .5 ? 900 : -700;
    for (let j = 0; j < k; j++) {
      const i0 = Math.round((at + j * .13) * SR), n = Math.round(.09 * SR);
      let ph = 0;
      for (let i = 0; i < n; i++) { const u = i / n; ph += 2 * Math.PI * (f + up * u) / SR; x[i0 + i] += amp * Math.sin(Math.PI * u) ** 2 * Math.sin(ph); }
    }
  }
}
/* nước chảy róc rách: nền dòng chảy mềm + rất nhiều “bọt khí” nhỏ. Mỗi bọt là một tiếng sin tăng dần tần số rồi tắt nhanh (đúng kiểu bọt nước vỡ trong suối), rải ngẫu nhiên và dày, bọt nhỏ ra tiếng cao, bọt lớn ra tiếng trầm. */
function stream(x, sec) {
  noise(x, sec, .10, .10, t => .8 + .2 * Math.sin(2 * Math.PI * t / 7 + 1), 31);       // thân dòng nước, trầm và êm
  noise(x, sec, .55, .03, t => .55 + .45 * Math.sin(2 * Math.PI * t * .9) ** 2, 37);   // lớp “rì rào” sáng hơn, nhấp nhô chậm
  const r = rnd(41);
  for (let at = 0; at < sec; at += .004 + r() * .018) {
    const i0 = Math.round(at * SR), n = Math.round((.03 + r() * .06) * SR), f0 = 420 + r() * r() * 2300, k = 6 + r() * 12, amp = .012 + r() * r() * .05, dec = 45 + r() * 70;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += 2 * Math.PI * f0 * (1 + k * t) / SR;
      x[i0 + i] += amp * Math.min(1, t / .002) * Math.exp(-dec * t) * Math.sin(ph);
    }
  }
}

export const SOUNDS = [
  { id: 'synth:intro', name: 'Mở bài (chuông đi lên)', cat: 'sfx', dur: 1.4, make: b => [72, 76, 79, 84].forEach((m, i) => note(b, i * .14, m, .9, .3, 4)) },
  { id: 'synth:whoosh', name: 'Chuyển phần (vút)', cat: 'sfx', dur: .7, make: whoosh },
  { id: 'synth:pop', name: 'Hiện ý mới (pop)', cat: 'sfx', dur: .2, make: b => note(b, 0, 86, .2, .35, 22) },
  { id: 'synth:tick', name: 'Đếm ngược 3 giây', cat: 'sfx', dur: 3, make: b => [0, 1, 2].forEach(i => note(b, i, 84 + (i === 2 ? 5 : 0), .12, .35, 30, .002)) },
  { id: 'synth:correct', name: 'Đáp án (ting)', cat: 'sfx', dur: 1, make: b => { note(b, 0, 83, .5, .3, 6); note(b, .12, 88, .85, .3, 4); } },
  { id: 'synth:outro', name: 'Kết bài (chuông đi xuống)', cat: 'sfx', dur: 2, make: b => { [84, 79, 76].forEach((m, i) => note(b, i * .2, m, .8, .25, 4)); note(b, .6, 72, 1.4, .3, 2.5); } },
  { id: 'synth:focus', name: 'Nhạc nền tập trung', cat: 'bgmusic', dur: 180, make: b => loop(b, 16, focusMusic, x => smooth(x, 150, 2400, 1.5)) },
  { id: 'synth:amb-birds', name: 'Môi trường: chim hót', cat: 'sfx', dur: 180, make: b => loop(b, 30, birds) },
  { id: 'synth:amb-stream', name: 'Môi trường: nước chảy róc rách', cat: 'sfx', dur: 180, make: b => loop(b, 30, stream, x => smooth(x, 150, 5500, 2.4)) },
];
/** Tạo file WAV (mono 16-bit) của một âm thanh trong SOUNDS → Uint8Array. */
export function synthWav(id) {
  const d = SOUNDS.find(x => x.id === id);
  if (!d) return null;
  const n = Math.round(d.dur * SR), buf = new Float32Array(n), out = new Uint8Array(44 + n * 2), v = new DataView(out.buffer);
  d.make(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, buf[i])) * 32767), true);
  return out;
}

/* Độ dài tối đa (giây) của tiếng hiệu ứng lấy từ thư viện, theo vai trò — để không làm lệch nhịp video (tick = đúng 3 giây đếm ngược). */
const SFX_CAP = { intro: 4, whoosh: 2, pop: 1.5, tick: 3, correct: 2.5, outro: 5 };

/* ================= 2 · BỘ DỰNG CẢNH (dùng chung cho mọi mẫu) ================= */
const DLG_DEF = { nm: false, anim: 'none', animd: .35, lang: 'vi', voice: '', rate: 1, pitch: 1, vol: 1, who: '', font: 'Be Vietnam Pro', text: '', size: 34, color: '#ffffff', x: 50, y: 88, rot: 0, opacity: 1, dur: 3 };
const COL = { tgt: '#ffffff', rom: '#9ee7ff', tr: '#ffe08a', head: '#c9b6ff', pt: '#b8f5c8' };   // chữ gốc · phiên âm · nghĩa · tiêu đề (màu của mẫu)

/* Câu chủ yếu là chữ CJK? (câu tiếng Việt chỉ chèn một vài chữ như の vẫn ngắt dòng theo kiểu La-tinh) */
const mostlyCJK = s => [...s].filter(ch => CJK.test(ch)).length > s.replace(/\s/g, '').length / 2;
/* Bỏ “Phần 1:”, “Part 2 -”… ở đầu tiêu đề: nhãn và tên cảnh đã tự thêm số phần. */
const bareTitle = s => S(s).replace(/^(?:(?:phần|part|パート|파트)\s*[0-9０-９]+|第\s*[0-9０-９一二三四五六七八九十]+\s*部分)\s*[:：.．·、|\-–—]*\s*/i, '').replace(/[.。]$/, '');
/* Ngắt dòng cho phụ đề: có dấu cách → theo từ; chữ liền (CJK) → theo số ký tự, ưu tiên sau dấu câu. */
function wrap(text, max) {
  text = S(text);
  if (text.length <= max) return text;
  const out = [];
  if (!/\s/.test(text)) {
    let cur = '';
    for (const c of text) { cur += c; if (cur.length >= max || (cur.length >= max * .7 && /[、。，,！？!?；;：:]/.test(c))) { out.push(cur); cur = ''; } }
    if (cur) out.push(cur);
  } else {
    let cur = '';
    for (const w of text.split(/\s+/)) { if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
    if (cur) out.push(cur);
  }
  return out.join('\n');
}
/* Thu nhỏ cỡ chữ khi câu dài hơn bề ngang cho phép (px trên khung 1920): CJK ≈ 1 × cỡ chữ mỗi ký tự, chữ La-tinh ≈ 0,55. */
let CAMN = 0;   // đếm để xoay vòng kiểu chuyển động camera nhẹ giữa các cảnh
const CAM_MV = ['push', 'truckL', 'pull', 'truckR'];
function wrap2(tx, max = 24) {   // chữ dài (ngôn ngữ có dấu cách) → ngắt đôi ở khoảng trắng gần giữa
  tx = String(tx).trim();
  if (tx.length <= max) return tx;
  const mid = tx.length / 2; let best = -1, bd = 1e9;
  [...tx].forEach((c, i) => { if (c === ' ' && Math.abs(i - mid) < bd) { bd = Math.abs(i - mid); best = i; } });
  return best < 0 ? tx : tx.slice(0, best) + '\n' + tx.slice(best + 1);
}
function fit(text, size, maxW) {
  const w = (CJK.test(text) ? 1 : .55) * size * Math.max(...String(text).split('\n').map(l => l.length), 1);
  return w <= maxW ? size : Math.max(Math.round(size * .5), Math.floor(size * maxW / w));
}

/* Cỡ chữ vừa khít một PANEL cố định (px trên khung 1920×1080): vừa bề ngang maxW và bề cao maxH, theo số dòng thật. */
function fitBox(text, size, maxW, maxH, bold) {
  const ln = String(text).split('\n'), cw = (CJK.test(text) ? 1 : bold ? .62 : .56) * size * Math.max(...ln.map(l => l.length), 1), ch = ln.length * size * 1.25;
  return Math.max(14, Math.floor(size * Math.min(1, maxW / cw, maxH / ch)));
}
/* PANEL của từng vùng chữ: col = màu chữ, bg = nền, bd = viền (cùng tông màu chữ để vùng nào ra vùng đó). */
const PAN = {
  head: { col: COL.head, bg: 'rgba(58,40,112,.92)', bd: COL.head },
  tgt: { col: COL.tgt, bg: 'rgba(22,18,46,.90)', bd: '#ffffff', bold: true },
  rom: { col: COL.rom, bg: 'rgba(8,38,54,.90)', bd: COL.rom, bold: true },
  tr: { col: COL.tr, bg: 'rgba(58,44,6,.90)', bd: COL.tr, bold: true },
  pt: { col: COL.tgt, bg: 'rgba(18,54,40,.92)', bd: COL.pt },
  sub: { col: COL.tgt, bg: 'rgba(0,0,0,.78)', bd: 'rgba(255,255,255,.28)' },
};

/** Chọn 2 nhân vật cho mẫu: ô người dùng chọn → tên ưa thích của mẫu → nhân vật đầu tiên còn lại. */
export function pickCast(cat, learn = {}) {
  const T = TEMPLATES[learn.tpl] || TEMPLATES[DEFAULT_TEMPLATE], chars = cat.chars || [];
  const pick = (want, prefer, other) => (want && findBy(chars, want)) || prefer.map(p => findBy(chars, p)).find(Boolean) || chars.find(c => c !== other) || other || null;
  const host = pick(learn.host, T.cast.host, null);
  return { host, partner: pick(learn.partner, T.cast.partner, host) };
}

/* Bộ dụng cụ cho một lần dựng: ngôn ngữ, giọng, nhân vật, clip / biểu cảm / nền tra từ thư viện, tạo khối thoại – giọng – chữ. */
function makeKit(ctx, cat, learn) {
  const uid = ctx.uid, W = [], L = LANGS[learn.lang], I = LANGS[learn.ilang], ui = UI[learn.ilang] || UI.en, cast = pickCast(cat, learn);
  if (!cast.host) throw new Error('Thư viện chưa có nhân vật nào để dựng bài học.');
  const T = TEMPLATES[learn.tpl] || TEMPLATES[DEFAULT_TEMPLATE], stats = { sub: 0, expr: 0 }, warned = new Set();
  const warn = (k, m) => { if (!warned.has(k)) { warned.add(k); W.push(m); } };
  const showRom = learn.rom !== false && !!L.rom, showTr = learn.tr !== false;
  const K = {
    W, L, I, ui, cast, learn, stats, showRom, showTr, uid,
    voice: { hostT: L.voices[0], hostI: I.voices[0], A: learn.split ? L.voices[1] : L.voices[0], B: L.voices[0] },
    est: (text, cfg, rate = 1) => Math.max(.8, r2(S(text).length * cfg.spc / rate + .5)),
    clip(cands) { for (const c of cands) { const m = findBy(cat.anims || [], c); if (m) return m; } return null; },
    expr(entry, ids) {   // id mẫu → tên "bình thường / vui" → bỏ (không đoán bừa nét mặt)
      const list = (entry && entry.exprs) || [];
      if (!list.length) { warn('ex:' + (entry && entry.id), ((entry && entry.name) || 'Nhân vật') + ' chưa có skin / biểu cảm — bỏ qua nét mặt.'); return null; }
      return list.find(e => ids.includes(e.id)) || list.find(e => /binh thuong|mac dinh|normal|neutral/.test(fold(e.name))) || list.find(e => /vui|cuoi|happy|smile/.test(fold(e.name))) || null;
    },
    char(entry, pos) {
      return { id: uid(), file: entry.custom ? entry.custom.base : entry.file, name: entry.name,
        ...(entry.custom ? { custom: { id: entry.custom.id, dataPath: entry.custom.dataPath, name: entry.custom.name } } : {}),
        x: pos.x, z: pos.z, y: 0, rot: pos.rot, scale: 1, opacity: 1, rx: 0, rz: 0, sx: 1, sy: 1, sz: 1, lock: true, fixed: true, clips: [] };
    },
    bg(st) {   // nền của mẫu → nền cùng id trong thư viện → cùng loại → nền bất kỳ → màu
      const bgs = cat.bgs || [], m = bgs.find(b => b.id === st.bgm) || bgs.find(b => b.kind === (st.bgt === 'pano' ? 'pano' : 'image')) || bgs[0];
      if (!m) { warn('bg:' + st.bgt, 'Thư viện không có nền ' + (st.bgt === 'pano' ? '360°' : 'ảnh') + ' hợp mẫu — dùng màu nền.'); return {}; }
      return { bgt: m.kind === 'video' ? 'vid' : st.bgt === 'pano' ? 'pano' : 'img', bgm: m.id };   // loại nền theo mẫu (thư viện coi mọi ảnh là 360° nhưng cảnh hội thoại của mẫu dùng ảnh phẳng)
    },
    /* Một cảnh đang dựng: put() xếp khối vào track không chồng giờ; finish() chốt thời lượng rồi điền clip nền. */
    scene(name, st, chars) {
      const windowsVol = /^Hội thoại|^Ghi chú/.test(name) ? .1 : .16;   // cảnh học chính thì nhạc nhỏ hơn
      const tr = [], fills = [], clone = o => JSON.parse(JSON.stringify(o));
      const sc = { id: uid(), name: String(name).slice(0, 60), duration: 5, bg: '#171923', cam: null, chars, props: (st.props || []).map(p => ({ ...clone(p), id: uid() })), tracks: [], lights: (st.lights || []).map(l => ({ ...clone(l), id: uid() })),
        ...K.bg(st), bg2: '#5b3fa8', bga: 135, bgfit: 'cover', bgz: 100, bgx: 0, bgy: 0, camk: { id: uid(), name: 'Camera', isCam: true }, env: null };
      if (sc.bgt === 'pano') sc.env = st.env ? clone(st.env) : { preset: 'sky', layers: [], anchor: true, pzoom: .75 };
      const b = {
        sc, end: 0, seq: 0, uid,
        bump(t) { b.end = Math.max(b.end, t); },
        put(key, it, count = true) {
          let t = tr.find(x => x.key === key && x.items.every(o => it.start >= o.start + o.dur - 1e-6 || it.start + it.dur <= o.start + 1e-6));
          if (!t) tr.push(t = { key, items: [] });
          t.items.push(it); if (count) b.bump(it.start + it.dur); return it;
        },
        tts(ch, text, lang, voice, start, dur, extra) { return b.put('tts', { id: uid(), type: 'tts', seq: b.seq++, start: r2(start), text, lang, voice, ch: ch.id, rate: 1, pitch: 1, vol: 1, dur: r2(dur), off: 0, ...(extra || {}) }); },
        /* Đọc một câu: trả { start, dur, end } — dur ước lượng, Studio căn lại theo giọng thật ở bước "Tạo giọng & căn lại". */
        say(ch, text, which, start, rate = 1) {
          const cfg = which === 'T' ? L : I, dur = K.est(text, cfg, rate);
          b.tts(ch, text, cfg.code, which === 'T' ? K.voice.hostT : K.voice.hostI, start, dur, rate !== 1 ? { rate } : null);
          return { start, dur, end: r2(start + dur) };
        },
        dlg(key, text, lang, who, o, start, dur) {
          if (!S(text)) return null;
          const base = ctx.dlgDefaults ? ctx.dlgDefaults() : DLG_DEF; stats.sub++;
          return b.put(key, { id: uid(), type: 'dlg', ...base, rx: 0, ry: 0, zi: 0, sx: 1, sy: 1, lock: true, nm: false, anim: 'none', animd: .35, lang, voice: '', who, text: String(text).trim(), rot: 0, opacity: 1,
            size: o.size, color: o.color, x: o.x ?? 50, y: o.y, ...(o.p || {}), start: r2(start), dur: r2(Math.max(.3, dur)) });
        },
        /* Chồng chữ gốc / phiên âm / nghĩa của một câu (L = { t, rom, tr }) — vị trí dọc chia theo số lớp thực có. */
        stack(line, start, dur, who, o) {
          const lay = [['tgt', line.t, L.code, COL.tgt]];
          if (showRom && line.rom) lay.push(['rom', line.rom, 'en', COL.rom]);
          if (showTr && line.tr) lay.push(['tr', line.tr, I.code, COL.tr]);
          const ys = o.ys[lay.length - 1];
          lay.forEach(([k, tx, lg, col], i) => b.dlg('L' + k, tx, lg, who, { size: fit(tx, o.sizes[Math.min(i, o.sizes.length - 1)], o.maxW), color: col, x: o.x, y: ys[i], p: o.anims && o.anims[i] ? { anim: o.anims[i], animd: o.animd || .4 } : null }, start, dur));
        },
        cam(ch, c, o = {}) {
          const mk = (start, dur, mv, tin) => b.put('cam', { id: uid(), type: 'cam', ...(ctx.CAMD || {}), target: ch.id, shot: 'free', fp: c.fp.slice(), fa: c.fa.slice(), ffov: c.fov, fov: c.fov, yaw: 0, hgt: 0, pin: 0, mv, mva: o.mva ?? .3, fxk: o.fxk ?? 'handheld', fxi: o.fxi ?? .45, tin, tout: 0, start, dur }, false);
          if (o.total) {   // nhiều shot nối nhau, mỗi shot một kiểu chuyển động (cảnh hook)
            const mvs = o.moves || CAM_MV, n = Math.max(1, Math.round(o.total / (o.seg || 4.5))), seg = o.total / n;
            for (let i = 0; i < n; i++) mk(r2(i * seg), r2(i === n - 1 ? o.total - i * seg + .4 : seg), mvs[(CAMN + i) % mvs.length], i ? .5 : 0);
            CAMN += n; return;
          }
          const it = mk(0, 1, o.mv ?? CAM_MV[CAMN++ % CAM_MV.length], 0);
          b.later(d => { it.dur = r2(d); });   // camera phủ trọn cảnh
        },
        expr(ch, entry, ids, start, dur) {
          const m = K.expr(entry, ids); if (!m) return;
          b.put('ex' + ch.id, { id: uid(), type: 'expr', ch: ch.id, expr: m.id, amt: 1, sync: true, rest: 0, mamp: .5, blink: true, start: r2(start), dur: r2(dur) }, false); stats.expr++;
        },
        later(fn) { fills.push(fn); },
        /* Tiếng hiệu ứng tại thời điểm start. count = true: kéo dài cảnh cho đủ tiếng.
           Người dùng chọn âm thanh thư viện cho vai trò này (learn.sfxIds[id]) thì dùng nó; không chọn thì dùng âm tự tạo. */
        sfx(id, start, vol = .35, count = false) {
          if (learn.sfx === false) return;
          const d = SOUNDS.find(x => x.id === 'synth:' + id), at = r2(Math.max(0, start)), lib = (cat.audio || []).find(a => a.id === (learn.sfxIds || {})[id]);
          const put = (m, s0, dur) => b.put('sfx', { id: uid(), type: 'aud', media: m.id, name: m.name, vol, start: r2(s0), dur: r2(dur) }, count);
          if (!lib) return put(d, at, d.dur);
          const len = lib.dur > 0 ? lib.dur : d.dur;
          if (id === 'tick' && len <= 1.5) { for (let i = 0; i < 3; i++) put(lib, at + i, Math.min(len, 1)); return; }   // tiếng “tích” ngắn → lặp 3 lần, mỗi giây một lần (đếm ngược 3 giây)
          put(lib, at, Math.min(len, SFX_CAP[id] || d.dur));
        },
        finish(tail = .4) {
          sc.duration = Math.max(1, r2(b.end + tail));
          fills.forEach(f => f(sc.duration));
          if (learn.music !== false) {
            const lm = (cat.audio || []).find(a => a.id === learn.musicId);   // bài nhạc nền người dùng chọn từ thư viện
            if (lm) b.put('bgm', { id: uid(), type: 'aud', media: lm.id, name: lm.name, vol: windowsVol, start: 0, dur: sc.duration, loop: true }, false);   // loop: Studio tự lặp bài cho hết cảnh
            else { const d = SOUNDS.find(x => x.id === 'synth:focus'); b.put('bgm', { id: uid(), type: 'aud', media: d.id, name: d.name, vol: windowsVol, start: 0, dur: Math.min(sc.duration, d.dur) }, false); }
          }
          const amb = SOUNDS.find(x => x.id === 'synth:amb-' + (learn.amb ?? 'birds'));
          if (amb) b.put('amb', { id: uid(), type: 'aud', media: amb.id, name: amb.name, vol: r2(windowsVol * (amb.id === 'synth:amb-stream' ? 2 : 3)), start: 0, dur: Math.min(sc.duration, amb.dur) }, false);
          sc.tracks = tr.map(t => ({ id: uid(), items: t.items }));
          return sc;
        },
      };
      return b;
    },
    /* Clip nền cho nhân vật: lặp suốt cảnh; cond = các khung [start, end] thì đổi sang clip khác (vd. đang nói). */
    loopClips(b, ch, idle, talk, windows = []) {
      b.later(dur => {
        const seg = (m, s, e, loop = true) => { if (m && e - s > .05) ch.clips.push({ id: uid(), clip: m.id, start: r2(s), dur: r2(e - s), loop }); };
        if (!talk || !windows.length) return seg(idle || talk, 0, dur);
        let cur = 0;
        for (const [s, e] of windows) { seg(idle, cur, s); seg(talk, s, Math.min(e, dur)); cur = Math.min(e, dur); }
        seg(idle, cur, dur);
      });
    },
  };
  return K;
}

/* ================= 3 · MẪU VIDEO ================= */
export const DEFAULT_TEMPLATE = 'mau1';
export const TEMPLATES = {};

/* ---------- MẪU 1 — Hội thoại · Ghi chú ngôn ngữ · Ôn tập ----------
   Dựng lại từ dự án mẫu “Tiếng Nhật N5 – Gia đình (Nhật–Việt)” (33 cảnh):
   Mở đầu → Chủ đề → [Phần n: tiêu đề → hội thoại A/B → ghi chú 1…k] × n → Ôn tập (từ vựng · câu hay dùng · câu đố) → Kết thúc.
   Mỗi câu hiện 3 lớp chữ: gốc (trắng) / phiên âm (xanh lơ) / nghĩa (vàng). Sân khấu, camera, biểu cảm, clip lấy từ mẫu. */
const MAU1 = {   // sân khấu lấy từ dự án mẫu (đạo cụ, ánh sáng, nền, camera tự do fp / fa, vị trí nhân vật)
  open: {
    bgt: "pano",
    bgm: "lib:lang-que-pastel-ben-san-khau-hoa-mxj5tskdyax",
    env: {"preset": "river", "layers": [], "anchor": true, "rot": -102, "ibl": false, "pzoom": 0.72, "pbd": 1.2, "pgh": 4},
    cam: {"fp": [-7.33011, 0.69862, 3.21601], "fa": [0.7178, 1.07613, 1.49195], "fov": 35},
    props: [
      {"name": "Nền gạch", "src": "lib", "ref": "nen-mxj7j8z7lqm", "cat": "env-ground", "path": "library/assets/env-ground/nen-mxj7j8z7lqm.glb", "ext": "glb", "x": -0.05, "y": -0.4, "z": 1.46, "rx": 0, "rot": 0, "rz": 0, "sx": 0.908, "sy": 0.908, "sz": 0.908, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Cây", "src": "lib", "ref": "cay-mxj7klc54sn", "cat": "env-tree", "path": "library/assets/env-tree/cay-mxj7klc54sn.glb", "ext": "glb", "x": -1.2, "y": 0, "z": -1.5, "rx": 0, "rot": -77.4, "rz": 0, "sx": 1.43, "sy": 1.43, "sz": 1.43, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Nhà", "src": "lib", "ref": "nha-mxj7ltw88ed", "cat": "env-building", "path": "library/assets/env-building/nha-mxj7ltw88ed.glb", "ext": "glb", "x": -1.67, "y": 0, "z": 4.98, "rx": 0, "rot": 193.3, "rz": 0, "sx": 1, "sy": 1, "sz": 1, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Hàng rào", "src": "lib", "ref": "hangrao-mxj7mp6h0xo", "cat": "env-prop", "path": "library/assets/env-prop/hangrao-mxj7mp6h0xo.glb", "ext": "glb", "x": 1.16, "y": 0, "z": 1.28, "rx": 0, "rot": 0, "rz": 0, "sx": 6.518, "sy": 6.518, "sz": 6.518, "lock": true, "fixed": true, "opacity": 1},
    ],
    lights: [
      {"name": "Ánh sáng môi trường", "lt": "amb", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 1.2, "y": 3},
      {"name": "Ánh sáng bán cầu", "lt": "hemi", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 2.2, "color2": "#666070", "y": 3},
    ],
    host: {"x": -2.17, "z": 1.97, "rot": -58},
  },
  topic: {
    bgt: "pano",
    bgm: "lib:lang-que-pastel-ben-san-khau-hoa-mxj5tskdyax",
    env: {"preset": "river", "layers": [], "anchor": true, "pbd": 0.2, "rot": -87, "pzoom": 0.5},
    cam: {"fp": [-7.45869, 1.13984, 2.94747], "fa": [0.74591, 1.27208, 2.20532], "fov": 35},
    props: [
      {"name": "Nền gạch", "src": "lib", "ref": "nen-mxj7j8z7lqm", "cat": "env-ground", "path": "library/assets/env-ground/nen-mxj7j8z7lqm.glb", "ext": "glb", "x": -0.05, "y": -0.4, "z": 1.46, "rx": 0, "rot": 0, "rz": 0, "sx": 0.908, "sy": 0.908, "sz": 0.908, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Nhà", "src": "lib", "ref": "nha-mxj7ltw88ed", "cat": "env-building", "path": "library/assets/env-building/nha-mxj7ltw88ed.glb", "ext": "glb", "x": -1.67, "y": 0, "z": 4.98, "rx": 0, "rot": 193.3, "rz": 0, "sx": 1, "sy": 1, "sz": 1, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Hàng rào", "src": "lib", "ref": "hangrao-mxj7mp6h0xo", "cat": "env-prop", "path": "library/assets/env-prop/hangrao-mxj7mp6h0xo.glb", "ext": "glb", "x": 1.16, "y": 0, "z": 1.28, "rx": 0, "rot": 0, "rz": 0, "sx": 6.518, "sy": 6.518, "sz": 6.518, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Cây", "src": "lib", "ref": "cay-mxj7klc54sn", "cat": "env-tree", "path": "library/assets/env-tree/cay-mxj7klc54sn.glb", "ext": "glb", "x": 1.2, "y": 0, "z": -1.5, "rx": 0, "rot": -53.8, "rz": 0, "sx": 2.305, "sy": 2.305, "sz": 2.305, "lock": true, "fixed": false, "opacity": 1},
    ],
    lights: [
      {"name": "Ánh sáng môi trường", "lt": "amb", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 1.2, "y": 3},
      {"name": "Ánh sáng bán cầu", "lt": "hemi", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 2.2, "color2": "#666070", "y": 3},
    ],
    host: {"x": -2.17, "z": 2.89, "rot": -68.3},
  },
  host: {
    bgt: "pano",
    bgm: "lib:lang-que-pastel-ben-san-khau-hoa-mxj5tskdyax",
    env: {"preset": "river", "layers": [], "anchor": true, "pbd": 0.2, "rot": -87, "pzoom": 0.5},
    cam: {"fp": [-5.38898, 0.72081, -3.26669], "fa": [0.74591, 1.27208, 2.20532], "fov": 35},
    props: [
      {"name": "Tile floor", "src": "lib", "ref": "nen-mxj7j8z7lqm", "cat": "env-ground", "path": "library/assets/env-ground/nen-mxj7j8z7lqm.glb", "ext": "glb", "x": -0.05, "y": -0.4, "z": 1.46, "rx": 0, "rot": 0, "rz": 0, "sx": 0.908, "sy": 0.908, "sz": 0.908, "lock": true, "fixed": true, "opacity": 1},
      {"name": "House", "src": "lib", "ref": "nha-mxj7ltw88ed", "cat": "env-building", "path": "library/assets/env-building/nha-mxj7ltw88ed.glb", "ext": "glb", "x": -1.67, "y": 0, "z": 4.98, "rx": 0, "rot": 193.3, "rz": 0, "sx": 1, "sy": 1, "sz": 1, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Fence", "src": "lib", "ref": "hangrao-mxj7mp6h0xo", "cat": "env-prop", "path": "library/assets/env-prop/hangrao-mxj7mp6h0xo.glb", "ext": "glb", "x": 1.16, "y": 0, "z": 1.28, "rx": 0, "rot": 0, "rz": 0, "sx": 6.518, "sy": 6.518, "sz": 6.518, "lock": true, "fixed": true, "opacity": 1},
      {"name": "Tree", "src": "lib", "ref": "cay-mxj7klc54sn", "cat": "env-tree", "path": "library/assets/env-tree/cay-mxj7klc54sn.glb", "ext": "glb", "x": 1.2, "y": 0, "z": -1.5, "rx": 0, "rot": -53.8, "rz": 0, "sx": 2.305, "sy": 2.305, "sz": 2.305, "lock": true, "fixed": false, "opacity": 1},
    ],
    lights: [
      {"name": "Ambient 1", "lt": "amb", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 1.2, "y": 3},
      {"name": "Hemisphere 1", "lt": "hemi", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 2.2, "color2": "#666070", "y": 3},
    ],
    host: {"x": -2.17, "z": 3.1, "rot": -137.5},
  },
  dialog: {
    bgt: "img",
    bgm: "lib:nen-pastel-kawaii-day-sao-va-may-mxj5tnfaqvp",
    env: null,
    cam: {"fp": [0, 1.3, 3.80591], "fa": [0, 0.9, 0], "fov": 35},
    props: [
    ],
    lights: [
      {"name": "Ánh sáng bán cầu", "lt": "hemi", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -2.4, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 2.8, "color2": "#666070", "y": 3},
      {"name": "Ánh sáng môi trường", "lt": "amb", "on": true, "color": "#ffffff", "helper": true, "shadow": false, "x": -1.2, "z": 2, "rx": 0, "rot": 0, "rz": 0, "distance": 0, "decay": 2, "intensity": 0.6, "y": 3},
    ],
    A: {"x": -1.22, "z": 0.11, "rot": 64.4},
    B: {"x": 1.2, "z": 0, "rot": -26.5},
  },
};
const MAU1_CLIPS = {
  idle: ['dung-tho-tay-tha', 'đứng thở', 'dung tho', 'đứng yên', 'idle'], talk: ['noi-chuyen-soi-noi', 'nói chuyện', 'noi chuyen'], soft: ['noi-chuyen-nhe-nhang', 'nói chuyện nhẹ'],
  bow: ['cui-chao-mxgzqiq1', 'cúi chào', 'cui chao'], walk: ['i-bo-mwrip8n1', 'đi bộ', 'di bo'], nod: ['nghe-gat-dau', 'gật đầu', 'gat dau'],
};
const MAU1_EXPR = {   // id biểu cảm trong skin của mẫu (không có trong skin đang dùng thì tự tìm “bình thường”)
  hostTalk: ['ex-mxf0fk9r0hy'], hostGreet: ['ex-mxf0fef9sdx'], hostTitle: ['ex-mxf0fp4jpya'],
  A: { first: ['ex-mxf1ga2glqf'], rest: ['ex-mxf1gttppsp'] }, B: { first: ['ex-mxf0fp4jpya'], rest: ['ex-mxf0lbjzdet'] },
};
const BOT = [[82], [74, 88], [70.4, 82.6, 93]];   // y của 1 / 2 / 3 lớp chữ ở đáy màn hình
const NOTE_Y = [[27], [27, 41.5], [27, 41.5, 52.5]];

TEMPLATES.mau1 = {
  id: 'mau1', name: 'Mẫu 1 — Hội thoại · Ghi chú · Ôn tập',
  desc: 'Mở đầu → chủ đề → nhiều PHẦN (tiêu đề · hội thoại 2 nhân vật · ghi chú phân tích nghĩa từng từ + giải thích) → ôn tập (từ vựng · câu hay dùng · câu đố nhanh) → kết. Mỗi câu hiện 3 lớp chữ: gốc / phiên âm / nghĩa.',
  roles: { host: 'Người dẫn (giáo viên)', partner: 'Bạn hội thoại' },
  cast: { host: ['Sói xám cute'], partner: ['cừu cute'] },

  rules(learn, L, I) {
    const parts = +learn.parts > 0 ? 'đúng ' + Math.round(+learn.parts) + ' PHẦN' : 'từ 2 đến 5 PHẦN (tự chia theo lượng nội dung)';
    return `CẤU TRÚC VIDEO (Studio tự dựng cảnh, nhân vật, camera, giọng đọc — bạn CHỈ viết nội dung):
  Lời chào mở đầu → chủ đề hôm nay → lặp lại cho từng PHẦN [tiêu đề phần → hội thoại A/B → các ghi chú ngôn ngữ (phân tích nghĩa từng từ → giải thích) cho từng câu / cụm quan trọng của hội thoại] → ôn tập (bảng từ vựng · bảng câu hay dùng · câu đố nhanh) → lời kết.

QUY TẮC NỘI DUNG:
- ${parts}; mỗi phần một chủ đề nhỏ, phần sau khó hơn một chút, và là đoạn TIẾP THEO của cùng một câu chuyện. Ý TƯỞNG chỉ có chủ đề thì tự chọn những gì người học cần nhất.
- TỪ VỰNG BẮT BUỘC: nếu Ý TƯỞNG có kèm danh sách từ vựng / câu thì MỌI mục phải được nhân vật NÓI trong \"dialogue\" (chỉ nhắc trong ghi chú hay ôn tập là KHÔNG ĐẠT).
  • Trước khi viết thoại, chia các mục vào từng phần theo cốt truyện; dùng tự nhiên, không đọc liệt kê.
  • Danh sách dài thì tăng số câu (tối đa 8 câu mỗi phần, vẫn là số chẵn) hoặc thêm phần nếu số phần chưa cố định; không được bỏ mục nào.
  • Mục trong danh sách vẫn phải dùng dù vượt trình độ; các câu xung quanh giữ đúng trình độ.
  • Ghi đủ từng mục vào \"must\": \"w\" = mục đúng như trong danh sách, \"t\" = đúng chuỗi ${L.name} xuất hiện trong câu thoại (kể cả khi đã chia động từ / đổi dạng). Không có danh sách thì \"must\": [].
- CỐT TRUYỆN LIỀN MẠCH: hội thoại của TẤT CẢ các phần ghép lại theo thứ tự phải thành MỘT bộ phim giao tiếp hoàn chỉnh. Viết \"story\" TRƯỚC (2–4 câu ${I.name}: A và B là ai, đang ở đâu, chuyện gì xảy ra ở từng phần, kết thúc ra sao), rồi viết hội thoại bám đúng cốt truyện đó.
  • Từ đầu đến cuối vẫn là hai người đó, giữ nguyên tên, thông tin cá nhân và mức độ thân mật đã nói.
  • Chỉ phần 1 có chào hỏi mở đầu / làm quen; chỉ phần cuối có lời chia tay, kết chuyện.
  • Câu đầu mỗi phần (từ phần 2) phải nối tiếp tự nhiên từ câu cuối phần trước, chuyển ý bằng lời thoại (nhắc lại điều vừa biết, hỏi tiếp, rủ làm việc tiếp theo); KHÔNG chào lại, không hỏi lại điều đã biết.
  • Bối cảnh chỉ có hai người đứng nói chuyện một chỗ: chọn tình huống hợp với điều đó, việc ở nơi khác hay lúc khác thì để nhân vật kể lại hoặc hẹn.
  • \"intro.theme\" giới thiệu luôn tình huống của câu chuyện.
- \"title\" của mỗi phần là đối tượng L: "t" là tiêu đề ngắn bằng ${L.name} (≤ 40 ký tự), BẮT ĐẦU bằng số phần đúng cách nói của ${L.name} (vd "Part 1: …", "パート1：…"); "rom" cũng bắt đầu bằng số phần; "tr" là nghĩa ${I.name}, bắt đầu bằng số phần theo ${I.name} (vd "Phần 1: …"). Studio hiện và ĐỌC "t" bằng giọng ${L.name}.
- "dialogue": 4 hoặc 6 câu mỗi phần (số chẵn, để B nói câu cuối), luân phiên A rồi B (A nói câu đầu), ngắn, tự nhiên như người bản xứ nói, mỗi câu MỘT ý, đúng trình độ; cụm trọng tâm của phần phải nằm trong hội thoại.
- "notes": 2–4 ghi chú mỗi phần; mỗi ghi chú giải thích MỘT câu / cụm lấy từ hội thoại ("phrase"): nghĩa, cách dùng, cách đọc, chữ / từ ghép nên, mẹo nhớ, khác biệt văn hóa. Mỗi ghi chú có 2–4 "blocks".
  • "words": phân tích "phrase" thành 2–7 từ / cụm theo ĐÚNG thứ tự trong câu, ghép lại phải đủ cả câu (bỏ dấu câu). Mỗi mục: "t" là từ ${L.name}, ${L.rom ? '"rom" là phiên âm của từ đó, ' : ''}"tr" là nghĩa hoặc vai trò ngữ pháp bằng ${I.name}, thật ngắn (≤ 20 ký tự, vd "tôi", "trợ từ chủ đề"), KHÔNG chứa chữ ${L.name}. Studio tự đọc từng từ kèm nghĩa và hiện thành hàng cột — KHÔNG lặp lại việc phân tích này trong "say".
  • Studio tự đọc "phrase" 2 lần ở đầu ghi chú và tự đọc lại nó ở đầu khối 1 — KHÔNG chép lại "phrase" trong "say" của khối 1; khối 1 bắt đầu thẳng bằng lời giảng (vd "nghĩa là…").
  • "say" là các đoạn đọc nối tiếp: { "i": "lời giảng" } đọc bằng giọng ${I.name}; { "t": "từ / câu mẫu", "rom": "…" } đọc bằng giọng ${L.name}. Trong "i" KHÔNG viết chữ ${L.name}: muốn nói từ ${L.name} nào thì tách thành đoạn "t" riêng (giọng sẽ tự đổi). Mỗi đoạn "i" ngắn (≤ ~90 ký tự).
  • "point": dòng ghi chú ngắn (≤ 60 ký tự) hiện trên màn hình từ lúc khối đó bắt đầu, vd công thức hoặc nghĩa của từng chữ; không cần thì "". Chỉ 2 "point" đầu tiên của mỗi ghi chú được hiển thị.
- "review": "vocab" 6–9 mục (từ đã dạy) · "phrases" 3–5 câu hay dùng nhất · "quiz" 3–4 câu: "q" là câu hỏi bằng ${I.name} (vd hỏi cách nói một ý bằng ${L.name}), "a" là đáp án (đối tượng L).
- "intro.greet": lời chào + chào mừng người học; "intro.theme": giới thiệu chủ đề hôm nay; "outro.bye": lời chào tạm biệt. Cả ba bằng ${L.name} (đối tượng L, có "tr").
- "hook" là đoạn mở ~30 giây để giữ chân người xem: "lead" = 1 câu bằng ${I.name} (≤ 80 ký tự) nêu lợi ích hoặc câu hỏi gây tò mò (vd "Chỉ 5 câu này là bạn nói chuyện được với người bản xứ!"); "picks" = 3–4 câu ${L.name} NGẮN, hay, dễ nhớ nhất, chép NGUYÊN VĂN từ chính bài (hội thoại / ghi chú / ôn tập), mỗi câu là đối tượng L; "cta" = 1 câu bằng ${I.name} (≤ 60 ký tự) mời xem tiếp.`;
  },
  schema(learn, L, I) {
    const l = `{ "t": "<${L.name}>", "rom": "${L.rom ? '<' + L.rom + '>' : ''}", "tr": "<nghĩa ${I.name}>"${L.ttsRule ? ', "r": "<tuỳ chọn>"' : ''} }`;
    return `{
  "title": "<tên bài học, bằng ${I.name}>",
  "story": "<cốt truyện xuyên suốt, bằng ${I.name}>",
  "must": [ { "w": "<mục trong danh sách>", "t": "<dạng ${L.name} có trong hội thoại>" } ],
  "hook": { "lead": "<câu gây tò mò bằng ${I.name}>", "picks": [ ${l}, ${l}, ${l} ], "cta": "<câu mời xem tiếp bằng ${I.name}>" },
  "intro": { "greet": ${l}, "theme": ${l} },
  "parts": [
    {
      "title": ${l},
      "dialogue": [ ${l}, ${l}, ${l}, ${l} ],
      "notes": [
        {
          "phrase": ${l},
          "words": [ { "t": "<từ 1 trong phrase>", "rom": "${L.rom ? '<' + L.rom + '>' : ''}", "tr": "<nghĩa ngắn bằng ${I.name}>" }, { "t": "<từ 2>", "rom": "", "tr": "<…>" } ],
          "blocks": [
            { "say": [ { "i": "<lời giảng bằng ${I.name}>" } ], "point": "" },
            { "say": [ { "i": "<…>" }, { "t": "<từ ${L.name}>", "rom": "${L.rom ? '<' + L.rom + '>' : ''}" }, { "i": "<…>" } ], "point": "<ghi chú ngắn trên màn hình>" }
          ]
        }
      ]
    }
  ],
  "review": {
    "vocab": [ ${l}, ${l} ],
    "phrases": [ ${l}, ${l} ],
    "quiz": [ { "q": "<câu hỏi bằng ${I.name}>", "a": ${l} } ]
  },
  "outro": { "bye": ${l} }
}`;
  },

  /* Làm sạch nội dung AI trả về → cấu trúc chuẩn + cảnh báo. */
  clean(raw, K) {
    const { L, learn } = K, W = K.W, pick = (o, ...ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return ''; };
    const line = o => { if (typeof o === 'string') o = { t: o }; return { t: S(pick(o, 't', 'text', 'word', 'target')), rom: S(pick(o, 'rom', 'romaji', 'pinyin', 'romaja')), tr: S(pick(o, 'tr', 'vi', 'translation', 'meaning', 'en')), r: S(pick(o, 'r', 'reading')) }; };
    const arr = v => (Array.isArray(v) ? v : []);
    let badScript = 0, noRom = 0, noTr = 0;
    const chk = l => { if (!l.t) return false; if (L.script && (!L.script.test(l.t) || (L.not && L.not.test(l.t)))) badScript++; if (K.showRom && !l.rom) noRom++; if (K.showTr && !l.tr) noTr++; return true; };
    const lines = v => arr(v).map(line).filter(chk);
    const c = { title: S(raw.title), intro: { greet: line(raw.intro && raw.intro.greet), theme: line(raw.intro && raw.intro.theme) }, parts: [], review: {}, outro: { bye: line(raw.outro && raw.outro.bye) } };
    [c.intro.greet, c.intro.theme, c.outro.bye].forEach(l => l.t && chk(l));
    const hk = raw.hook || {};
    c.hook = { lead: S(hk.lead), cta: S(hk.cta), picks: lines(hk.picks).filter(l => l.t && chk(l)).slice(0, 4) };
    for (const p of arr(raw.parts)) {
      const notes = arr(p && p.notes).map(n => ({
        phrase: line(n && n.phrase),
        words: arr(n && n.words).map(line).filter(w => w.t),
        blocks: arr(n && n.blocks).map(b => ({
          say: arr(b && b.say).map(s => (s && s.i !== undefined ? { i: S(s.i) } : { t: S(pick(s, 't', 'text')), rom: S(pick(s, 'rom', 'romaji', 'pinyin', 'romaja')), r: S(pick(s, 'r', 'reading')) })).filter(s => s.i || s.t),
          point: S(b && b.point),
        })).filter(b => b.say.length),
      })).filter(n => n.phrase.t && chk(n.phrase));
      const tl = p && p.title && typeof p.title === 'object' ? line(p.title) : { t: '', rom: '', tr: S(p && p.title), r: '' };
      if (tl.t) chk(tl);
      c.parts.push({ title: bareTitle(tl.tr || tl.t), tl, dialogue: lines(p && p.dialogue), notes });
    }
    const rv = raw.review || {};
    c.review = { vocab: lines(rv.vocab), phrases: lines(rv.phrases), quiz: arr(rv.quiz).map(q => ({ q: S(q && q.q), a: line(q && q.a) })).filter(q => q.q && q.a.t && chk(q.a)) };
    c.parts = c.parts.filter(p => p.dialogue.length || p.notes.length);
    if (!c.parts.length) throw new Error('Nội dung bài học không có mảng "parts" hợp lệ.');
    const allNotes = c.parts.flatMap(p => p.notes), noW = allNotes.filter(n => !n.words.length).length, longW = allNotes.filter(n => n.words.length > 7).length;
    if (noW) W.push(noW + ' ghi chú thiếu phân tích từ ("words") nên không có hàng nghĩa từng từ.');
    if (longW) W.push(longW + ' ghi chú có hơn 7 từ trong "words" — chỉ hiện 7 từ đầu.');
    const key = v => S(v).toLowerCase().replace(/[\s\p{P}]/gu, ''), said = c.parts.flatMap(p => p.dialogue).map(l => key(l.t));
    const missing = arr(raw.must).filter(m => { const k = key(m && m.t); return !k || !said.some(x => x.includes(k)); }).map(m => S(m && (m.w || m.t))).filter(Boolean);
    if (missing.length) W.push(missing.length + ' từ trong danh sách CHƯA có trong hội thoại: ' + missing.join(', ') + ' — nên yêu cầu AI viết lại.');
    if (badScript) W.push(badScript + ' câu không phải ' + L.name + ' (không có ký tự ' + L.native + ') — nên yêu cầu AI viết lại.');
    if (noRom) W.push(noRom + ' câu thiếu phiên âm ("rom") nên lớp chữ phiên âm bị bỏ ở các câu đó.');
    if (noTr) W.push(noTr + ' câu thiếu nghĩa ("tr") nên lớp chữ nghĩa bị bỏ ở các câu đó.');
    c.parts.forEach((p, i) => { if (!p.dialogue.length) W.push('Phần ' + (i + 1) + ' chưa có hội thoại.'); if (!p.notes.length) W.push('Phần ' + (i + 1) + ' chưa có ghi chú ngôn ngữ.'); });
    if (c.review.vocab.length > 9) W.push('Bảng từ vựng có ' + c.review.vocab.length + ' mục — chỉ hiện 9 mục đầu.');
    if (c.review.phrases.length > 5) W.push('Bảng câu hay dùng có ' + c.review.phrases.length + ' mục — chỉ hiện 5 mục đầu.');
    return c;
  },

  build(c, K) {
    const { L, I, ui, cast, voice, learn } = K, scenes = [], H = cast.host, P = cast.partner, X = MAU1;
    const hostStage = (name, st, opt = {}) => {
      const ch = K.char(H, st.host), b = K.scene(name, st, [ch]);
      return { b, ch, st };
    };
    const clips = Object.fromEntries(Object.entries(MAU1_CLIPS).map(([k, v]) => [k, K.clip(v)]));
    if (!clips.idle && !clips.talk) K.W.push('THIẾU clip đứng yên / nói chuyện trong thư viện — nhân vật có thể bị T-pose.');
    const talk = clips.talk || clips.soft || clips.idle, idle = clips.idle || talk;
    const bow = (b, ch, at) => { if (clips.bow) { ch.clips.push({ id: K.uid(), clip: clips.bow.id, start: r2(at), dur: r2(clips.bow.dur), loop: false }); b.bump(at + clips.bow.dur); } };
    const heading = (b, big, small) => {   // tiêu đề to giữa màn hình (Phần n / Ôn tập)
      const t = b.say(b.sc.chars[0], big + ': ' + small, 'I', .3);
      b.sfx('whoosh', 0, .5);
      b.dlg('title1', big, I.code, ui.host, { size: fit(big, 110, 1500), color: COL.tgt, x: 50, y: 39.5, p: { anim: 'pop', animd: .45 } }, 0, t.end + .1);
      b.dlg('title2', small, I.code, ui.host, { size: fit(small, 80, 1600), color: COL.tgt, x: 50, y: 60, p: { anim: 'up', animd: .45 } }, 0, t.end + .1);
    };
    const left = { x: 38, maxW: 1400 };

    /* 0 · Hook ~30 giây đầu: câu gây tò mò (gõ chữ, ở phía trên) → vài câu hay nhất (nảy / mờ / bay lên) → mời xem tiếp */
    if (c.hook && c.hook.picks.length) {
      const { b, ch, st } = hostStage('Hook', X.open), HK = 30, n = c.hook.picks.length;
      let cur = .2;
      b.sfx('whoosh', 0, .4);
      const sayI = (tx, anim) => {
        const t = b.say(ch, tx, 'I', cur), w = wrap2(tx), dur = t.end - cur + .3;
        b.dlg('hookI', w, I.code, ui.host, { size: fit(w, 68, 1500), color: COL.tgt, x: 50, y: 19, p: { anim, animd: .45 } }, cur, dur);
        cur = t.end + .55;
      };
      if (c.hook.lead) sayI(c.hook.lead, 'type');
      let shown = 0;
      for (const g of c.hook.picks) {
        if (cur + K.est(g.r || g.t, L) + .6 > HK) break;   // giữ trong ~30 s
        const t = b.say(ch, g.r || g.t, 'T', cur), dur = t.end - cur + .25;
        b.sfx('pop', cur, .3); shown++;
        if (n > 1) b.dlg('hookN', shown + ' / ' + n, 'en', ui.host, { size: 40, color: COL.rom, x: 50, y: 14, p: { anim: 'fade', animd: .3 } }, cur, dur);
        b.stack(g, cur, dur, ui.host, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700, anims: ['pop', 'fade', 'up'], animd: .4 });
        cur = t.end + .5;
      }
      if (c.hook.cta && cur + 3 < HK + 5) sayI(c.hook.cta, 'pop');
      b.cam(ch, st.cam, { total: r2(b.end + .3), seg: 4.5, mva: .45, fxi: .55 });   // vài shot nối nhau, mỗi shot một kiểu chuyển động nhẹ
      b.expr(ch, H, MAU1_EXPR.hostTalk, 0, b.end + .5);
      b.later(dur => { if (talk) ch.clips.push({ id: K.uid(), clip: talk.id, start: 0, dur: r2(dur), loop: true }); });
      scenes.push(b.finish(.3));
    }
    /* 1 · Mở đầu */
    {
      const { b, ch, st } = hostStage('Mở đầu', X.open), g = c.intro.greet;
      if (g.t) { const t = b.tts(ch, g.r || g.t, L.code, voice.hostT, 0, K.est(g.r || g.t, L), null); b.stack(g, 0, t.dur, ui.host, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 }); bow(b, ch, Math.max(0, t.dur - 1)); }
      b.sfx('intro', 0, .3);
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostGreet, 0, b.end + .7);
      b.later(dur => { const e = clips.bow ? Math.max(0, (g.t ? b.end - clips.bow.dur : dur) ) : dur; if (idle) ch.clips.unshift({ id: K.uid(), clip: idle.id, start: 0, dur: r2(Math.max(.1, Math.min(dur, e + .1))), loop: true }); });
      scenes.push(b.finish(.1));
    }
    /* 2 · Chủ đề hôm nay (nhân vật đi vào rồi nói) */
    if (c.intro.theme.t) {
      const { b, ch, st } = hostStage('Chủ đề: ' + (c.title || '…'), X.topic), g = c.intro.theme, t0 = clips.walk ? r2(Math.min(clips.walk.dur, 5.8) + .3) : .5;   // nói ngay sau khi đi vào xong (trước đây cố định 5,8 s → im lặng lâu)
      if (clips.walk) ch.clips.push({ id: K.uid(), clip: clips.walk.id, start: 0, dur: r2(Math.min(clips.walk.dur, t0)), loop: true });
      const t = b.tts(ch, g.r || g.t, L.code, voice.hostT, t0, K.est(g.r || g.t, L), null);
      b.stack(g, t0, t.dur, ui.host, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 });
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, t0 - .3, t.dur + .5);
      b.later(dur => { const s = clips.walk ? Math.min(clips.walk.dur, t0) : 0; if (talk && dur > s) ch.clips.push({ id: K.uid(), clip: (clips.nod || talk).id, start: r2(s), dur: r2(dur - s), loop: true }); });
      scenes.push(b.finish(.4));
    }
    /* Cảnh hội thoại A (bạn) ↔ B (người dẫn); nhiều nhóm = chạy liền như một đoạn phim (mỗi nhóm bắt đầu lại từ A, có nhãn phần ở trên). */
    const dialogScene = (name, groups) => {
      const st = X.dialog, A = K.char(P, st.A), B = K.char(H, st.B), b = K.scene(name, st, [A, B]);
      const win = { A: [], B: [] }, seen = { A: 0, B: 0 }; let cur = .2;
      groups.forEach(g => {
        const g0 = cur;
        g.lines.forEach((l, i) => {
          const who = i % 2 ? 'B' : 'A', ch = who === 'A' ? A : B, ent = who === 'A' ? P : H, tx = l.r || l.t, d = K.est(tx, L);
          b.tts(ch, tx, L.code, voice[who], cur, d, null);
          b.stack(l, cur, d, who, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 });
          b.expr(ch, ent, MAU1_EXPR[who][seen[who]++ ? 'rest' : 'first'], cur, Math.min(d + .2, 2));
          win[who].push([cur, cur + d]); cur += d + .5;
        });
        if (g.label) b.sfx('whoosh', g0 - .2, .25);
        if (g.label) b.dlg('lbl', g.label, I.code, ui.host, { size: 40, color: COL.head, x: 50, y: 8 }, g0, cur - g0 - .2);
        cur += .5;   // nghỉ giữa các phần
      });
      b.cam(A, st.cam);
      K.loopClips(b, A, idle, clips.soft || talk, win.A); K.loopClips(b, B, idle, clips.soft || talk, win.B);
      return b.finish(.6);
    };
    /* 3 · Từng phần */
    c.parts.forEach((p, pi) => {
      const n = pi + 1;
      { // tiêu đề phần
        const { b, ch, st } = hostStage(ui.part(n) + ': ' + (p.title || '…'), X.host);
        if (p.tl && p.tl.t) {   // tiêu đề bằng ngôn ngữ học: hiện chữ gốc (+ phiên âm) + nghĩa bên dưới, và đọc luôn
          const tt = b.say(ch, p.tl.r || p.tl.t, 'T', .3);
          b.sfx('whoosh', 0, .5);
          b.stack(p.tl, 0, tt.end + .1, ui.host, { x: 50, ys: [[48], [38, 58], [32, 50, 68]], sizes: [100, 56, 64], maxW: 1600, anims: ['pop', 'fade', 'up'] });
        } else heading(b, ui.part(n), p.title || '');
        b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, clips.nod || idle, null);
        scenes.push(b.finish(.7));
      }
      if (p.dialogue.length) scenes.push(dialogScene('Hội thoại: ' + ui.part(n), [{ lines: p.dialogue }]));
      p.notes.forEach((nt, ni) => { // ghi chú ngôn ngữ
        const st = X.host, { b, ch } = hostStage('Ghi chú ' + n + '.' + (ni + 1) + ': ' + (nt.phrase.rom || nt.phrase.t), st), ph = nt.phrase, pt = ph.r || ph.t;
        let cur = .5; const blocks = [], speak = (seg, bl) => {
          const isT = seg.t !== undefined, tx = isT ? (seg.r || seg.t) : seg.i, t = b.say(ch, tx, isT ? 'T' : 'I', cur);
          bl.s = bl.s ?? t.start; bl.e = t.end; bl.parts.push(isT ? seg.t : seg.i); cur = t.end + .3;   // phụ đề giữ đúng chữ được đọc
        };
        cur = b.say(ch, pt, 'T', cur).end + .45;   // đọc mẫu lần 1 (chưa có phụ đề)
        // phân tích từ: đọc từng từ rồi nghĩa; cột chữ hiện từ lúc từ đó được đọc
        const words = (nt.words || []).slice(0, 7), shownAt = words.map(w => {
          const t = b.say(ch, w.r || w.t, 'T', cur); cur = t.end + .15;
          if (w.tr) cur = b.say(ch, w.tr, 'I', cur).end + .35;
          return t.start;
        });
        const bl0 = nt.blocks.length ? nt.blocks : [{ say: [], point: '' }];
        bl0.forEach((bk, i) => { const bl = { parts: [], point: bk.point }; blocks.push(bl); (i === 0 ? [{ t: ph.t, rom: ph.rom, r: ph.r }, ...bk.say] : bk.say).forEach(s => speak(s, bl)); });
        const end = b.end;   // hết lời → các lớp chữ cố định kéo tới hết cảnh
        const full = end + .4, hasW = words.length > 0;
        /* BỐ CỤC THEO VÙNG — mỗi vùng là MỘT PANEL riêng (khung + nền + viền màu), kích thước cố định tính theo % khung hình
           nên các vùng nằm chồng lên nhau là không thể: tiêu đề → câu chính (gốc / phiên âm / nghĩa) → thẻ từng từ → ghi chú → phụ đề.
           Chữ trong panel tự thu nhỏ cho vừa khung (fitBox), không bao giờ tràn ra ngoài. */
        const PX = left.x, PW = 72, px2 = v => v * 19.2, py2 = v => v * 10.8;   // vùng chữ: x 2% → 74%, nhường bên phải cho nhân vật
        const pan = (key, text, lang, kind, x, y, w, h, size, s0, d) => b.dlg(key, text, lang, ui.host,
          { size: fitBox(text, size, px2(w) - 64, py2(h) - 14, PAN[kind].bold), color: PAN[kind].col, x, y, p: { pw: r2(w), ph: r2(h), pbg: PAN[kind].bg, pbd: PAN[kind].bd, ...(PAN[kind].bold ? { bold: true } : {}) } }, s0, d);
        pan('head', ui.part(n) + ' · ' + ui.note + ' ' + n + '.' + (ni + 1), I.code, 'head', 2 + 18, 5, 36, 5.5, 34, 0, full);
        // vùng 1 · câu chính: 3 panel xếp liền nhau (chữ gốc / phiên âm / nghĩa)
        let y0 = 8; const rows = [['tgt', ph.t, L.code, 15, 88]];
        if (K.showRom && ph.rom) rows.push(['rom', ph.rom, 'en', 7.5, 50]);
        if (K.showTr && ph.tr) rows.push(['tr', ph.tr, I.code, 7.5, 50]);
        rows.forEach(([k, tx, lg, hh, sz]) => { pan('N' + k, tx, lg, k, PX, r2(y0 + hh / 2), PW, hh, sz, 0, full); y0 += hh + 1.2; });
        // vùng 2 · thẻ từng từ: mỗi từ một thẻ gồm 3 panel (từ / phiên âm / nghĩa), bề ngang theo chữ dài nhất; hiện đúng lúc từ được đọc
        let yw = y0 + .3;
        if (hasW) {
          const BASE = [52, 30, 32], GAP = 14, PADW = 48, hasR = K.showRom && words.some(w => w.rom), HH = hasR ? [10.5, 5.8, 9] : [10.5, 0, 9];
          const cols = words.map(w => [w.t, K.showRom ? w.rom : '', wrap(w.tr, 14)]), kinds = ['tgt', 'rom', 'tr'], langs = [L.code, 'en', I.code];
          const widths = cols.map(c => Math.max(...c.map((tx, j) => Math.max(...tx.split('\n').map(l => l.length)) * (CJK.test(tx) ? 1 : .6) * BASE[j])));
          const sum = widths.reduce((a, v) => a + v, 0), gaps = GAP * (cols.length - 1), k = Math.min(1, (px2(PW) - gaps - PADW * cols.length) / sum);
          let px = px2(PX) - (sum * k + gaps + PADW * cols.length) / 2;   // px trên khung 1920
          cols.forEach((c, i) => {
            const cw = widths[i] * k + PADW, x = r2((px + cw / 2) / 19.2), s0 = shownAt[i]; let yy = yw;
            px += cw + GAP;
            c.forEach((tx, j) => { if (!HH[j] || !tx) return; pan('w' + i + 'trm'[j], tx, langs[j], kinds[j], x, r2(yy + HH[j] / 2), r2(cw / 19.2), HH[j], Math.floor(BASE[j] * k), s0, full - s0); yy += HH[j] + .8; });
          });
          yw += HH.reduce((a, v) => a + (v ? v + .8 : 0), 0) + .6;
        }
        // vùng 3 · ghi chú (xanh lá) và vùng 4 · phụ đề lời giảng (đáy màn hình)
        const maxPt = hasW ? 1 : 2, PH = hasW ? 8.5 : 11; let pi2 = 0;
        blocks.forEach(bl => {
          pan('sub', wrap(bl.parts.join(' '), mostlyCJK(bl.parts.join('')) ? 30 : 52), I.code, 'sub', PX, 91.5, PW, 12, 40, bl.s, bl.e - bl.s);
          if (bl.point && pi2 < maxPt) { b.sfx('pop', bl.s, .3); pan('pt' + pi2, bl.point, I.code, 'pt', PX, r2(yw + PH / 2 + pi2 * (PH + 1.2)), PW, PH, hasW ? 38 : 42, bl.s, full - bl.s); pi2++; }
        });
        b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talk, null);
        scenes.push(b.finish(.4));
      });
    });
    /* 3b · Xem lại toàn bộ hội thoại như một đoạn phim */
    const groups = c.parts.map((p, i) => ({ label: ui.part(i + 1) + (p.title ? ' · ' + p.title : ''), lines: p.dialogue })).filter(g => g.lines.length);
    if (learn.full !== false && groups.length) {
      const { b, ch, st } = hostStage(ui.full[0], X.host);
      heading(b, ui.full[0], ui.full[1]); b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, clips.nod || idle, null);
      scenes.push(b.finish(.7));
      scenes.push(dialogScene(ui.full[1], groups));
    }
    /* 4 · Ôn tập */
    { // tiêu đề
      const { b, ch, st } = hostStage(ui.review, X.host);
      heading(b, ui.review, ui.reviewSub); b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, clips.nod || idle, null);
      scenes.push(b.finish(.7));
    }
    const table = (name, head, items, maxRows, twoLine) => {
      if (!items.length) return;
      const { b, ch, st } = hostStage(name, X.host), rows = items.slice(0, maxRows), rom = K.showRom && rows.some(r => r.rom), tr = K.showTr && rows.some(r => r.tr); let cur = .6;
      const x = twoLine ? [24, 24, 66] : rom ? [15, 40, 64] : [28, 28, 62], cw = twoLine ? 760 : 470;
      const rowEnds = [];
      rows.forEach((r, i) => {
        const t1 = b.say(ch, r.r || r.t, 'T', cur); let e = t1.end;
        if (tr && r.tr) e = b.say(ch, r.tr, 'I', e + .3).end;
        const y = twoLine ? 18 + 15.8 * i : 17 + 9 * i; rowEnds.push([cur, y, r]); cur = e + .4;
      });
      const full = b.end + .6;
      b.dlg('head', head, I.code, ui.host, { size: 40, color: COL.head, x: 38, y: 8 }, 0, full);
      rowEnds.forEach(([s, y, r]) => {
        b.sfx('pop', s, .3);
        b.dlg('c1', r.t, L.code, ui.host, { size: fit(r.t, 40, cw), color: COL.tgt, x: x[0], y }, s, full - s);
        if (rom && r.rom) b.dlg('c2', r.rom, 'en', ui.host, { size: fit(r.rom, twoLine ? 32 : 40, cw), color: COL.rom, x: x[1], y: twoLine ? y + 7.8 : y }, s, full - s);
        if (tr && r.tr) b.dlg('c3', r.tr, I.code, ui.host, { size: fit(r.tr, 40, twoLine ? 700 : 560), color: COL.tr, x: x[2], y }, s, full - s);
      });
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talk, null);
      scenes.push(b.finish(.4));
    };
    table('Ôn tập: Từ vựng', ui.review + ' · ' + ui.vocab, c.review.vocab, 9, false);
    table('Ôn tập: Câu hay dùng', ui.review + ' · ' + ui.phrases, c.review.phrases, 5, true);
    /* 5 · Câu đố nhanh */
    if (c.review.quiz.length) {
      const { b, ch, st } = hostStage(ui.quiz, X.host), qs = c.review.quiz.slice(0, 6); let cur = .6;
      const spans = qs.map((q, i) => {
        const qs0 = cur, qd = b.say(ch, q.q, 'I', cur), th = qd.end + .3, as = th + 3, ad = b.say(ch, q.a.r || q.a.t, 'T', as);
        cur = ad.end + .6; return { q, i, qs0, qEnd: qd.end, th, as, ae: ad.end, next: cur };
      });
      spans.forEach(s => {
        b.dlg('qh', ui.quiz + ' · ' + ui.qn(s.i + 1, qs.length), I.code, ui.host, { size: 40, color: COL.head, x: left.x, y: 12 }, s.qs0, s.next - s.qs0 - .2);
        const qt = wrap(s.q.q, CJK.test(s.q.q) ? 18 : 26);
        b.dlg('qq', qt, I.code, ui.host, { size: fit(qt, 52, left.maxW), color: COL.tgt, x: left.x, y: 30 }, s.qs0, s.next - s.qs0 - .2);
        b.sfx('tick', s.th, .35); b.sfx('correct', s.as - .25, .35);
        b.dlg('qt', ui.think, I.code, ui.host, { size: 40, color: COL.tr, x: left.x, y: 49 }, s.th, 3);
        b.dlg('qa', s.q.a.t, L.code, ui.host, { size: fit(s.q.a.t, 88, left.maxW), color: COL.tgt, x: left.x, y: 68 }, s.as, s.ae - s.as + .3);
        if (K.showRom && s.q.a.rom) b.dlg('qr', s.q.a.rom, 'en', ui.host, { size: fit(s.q.a.rom, 50, left.maxW), color: COL.rom, x: left.x, y: 82 }, s.as, s.ae - s.as + .3);
      });
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, b.end + .3); K.loopClips(b, ch, talk, null);
      scenes.push(b.finish(.4));
    }
    /* 6 · Kết thúc */
    {
      const { b, ch, st } = hostStage('Kết thúc', X.host), t = b.say(ch, ui.thanks + ' ' + ui.see, 'I', .5), by = c.outro.bye; let e = t.end;
      if (by.t) { const tb = b.tts(ch, by.r || by.t, L.code, voice.hostT, t.end + .5, K.est(by.r || by.t, L), null); e = tb.start + tb.dur;
        b.stack(by, tb.start, tb.dur, ui.host, { x: left.x, ys: [[70], [64, 78], [62, 75, 86]], sizes: [70, 46, 46], maxW: 1400 }); bow(b, ch, Math.max(0, e - 1)); }
      b.sfx('outro', e, .35, true);
      b.dlg('t1', ui.thanks, I.code, ui.host, { size: fit(ui.thanks, 90, 1400), color: COL.tgt, x: left.x, y: 30 }, 0, b.end + .3);
      b.dlg('t2', ui.see, I.code, ui.host, { size: fit(ui.see, 56, 1400), color: COL.tr, x: left.x, y: 44 }, 0, b.end + .3);
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, b.end + .3);
      b.later(dur => { const s = clips.bow ? Math.max(0, e - 1) : dur; if (talk) ch.clips.unshift({ id: K.uid(), clip: talk.id, start: 0, dur: r2(Math.min(s + .1, dur)), loop: true }); });
      scenes.push(b.finish(.3));
    }
    return scenes;
  },
};

/* ================= 4 · PROMPT + CHUẨN HÓA ================= */
/** learn = { lang, ilang, level, tpl, parts, host, partner, rom, tr, split } */
export function buildPrompt(brief, learn = {}) {
  const L = LANGS[learn.lang] || LANGS[DEFAULT_LANG], I = LANGS[learn.ilang] || LANGS[DEFAULT_ILANG], T = TEMPLATES[learn.tpl] || TEMPLATES[DEFAULT_TEMPLATE];
  const lvl = L.levels.some(l => l[0] === learn.level) ? learn.level : L.levels[0][0];
  const lineSpec = `{ "t": chữ ${L.name} (${L.native}) 100% như người bản xứ nói, có dấu câu để giọng đọc ngắt nhịp; KHÔNG lẫn phiên âm, nghĩa, ngoặc, emoji (giọng đọc đọc NGUYÊN chuỗi này)
      "rom": ${L.rom ? L.rom + ': ' + L.romRule : 'để "" (' + L.name + ' không cần phiên âm)'}
      "tr": nghĩa tự nhiên bằng ${I.name} (dịch ý, đúng sắc thái, không dịch từng từ)${L.ttsRule ? `\n      "r": (tuỳ chọn) ${L.ttsRule}` : ''} }`;
  return `Bạn là giáo viên ${L.name} kiêm biên kịch video bài giảng. Hãy biến Ý TƯỞNG dưới đây thành NỘI DUNG BÀI HỌC dạng JSON cho mẫu video “${T.name}” của phần mềm Film Studio.

NGƯỜI HỌC: học ${L.name} (${L.native}), trình độ ${lvl}, được hướng dẫn bằng ${I.name} (${I.native}).
TRÌNH ĐỘ — ${L.level[lvl] || ''} Nội dung vượt trình độ (từ khó, ngữ pháp cao hơn) là KHÔNG ĐẠT; dễ hơn một chút thì được.
${L.culture}

Ý TƯỞNG / CHỦ ĐỀ / DANH SÁCH TỪ VỰNG:
${String(brief || '').trim()}

MỖI ĐỐI TƯỢNG L (một câu / cụm / từ) gồm:
    ${lineSpec}
  Mọi chữ hướng dẫn (title, tr, "i", point, q) viết bằng ${I.name}; mọi chữ được đọc theo giọng ${L.name} (t) viết bằng ${L.name}.

${T.rules(learn, L, I)}

TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: (1) mọi mục trong Ý TƯỞNG đã được dạy, và nếu có danh sách từ vựng thì từng mục đều nằm trong hội thoại? (2) mọi "t" đều 100% ${L.name} và đúng trình độ ${lvl}? (3) ${L.rom ? 'mọi "t" đều có "rom" đúng hệ ' + L.rom + '? (4) ' : ''}mọi câu đều có "tr"? (${L.rom ? 5 : 4}) mỗi ghi chú có "blocks" và khối 1 không chép lại "phrase"? Thiếu mục nào thì sửa rồi mới trả.
Chỉ trả về MỘT khối JSON hợp lệ theo mẫu, không giải thích thêm.

MẪU JSON:
${T.schema(learn, L, I)}`;
}

/** raw = JSON AI trả về (đã extractJSON). ctx: { uid, CAMD, dlgDefaults(), learn }.
 *  Trả { title, scenes, warnings, film: null, exprCount, subCount, vocabCount, learn: true }. */
export function normalize(raw, cat, ctx) {
  const learn = { lang: DEFAULT_LANG, ilang: DEFAULT_ILANG, tpl: DEFAULT_TEMPLATE, ...(ctx.learn || {}) };
  if (!LANGS[learn.lang] || !LANGS[learn.ilang]) throw new Error('Ngôn ngữ chưa hỗ trợ: ' + learn.lang + ' / ' + learn.ilang);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Nội dung bài học phải là một đối tượng JSON có "parts".');
  const T = TEMPLATES[learn.tpl] || TEMPLATES[DEFAULT_TEMPLATE], K = makeKit(ctx, cat, learn);
  if (learn.lang === learn.ilang) K.W.push('Ngôn ngữ học và ngôn ngữ hướng dẫn trùng nhau — phần “nghĩa” sẽ là diễn giải cùng ngôn ngữ.');
  const c = T.clean(raw, K), scenes = T.build(c, K);
  return { title: c.title.slice(0, 80), scenes, warnings: K.W, film: null, exprCount: K.stats.expr, subCount: K.stats.sub, vocabCount: c.review.vocab.length, learn: true };
}
