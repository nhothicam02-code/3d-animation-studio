/* Thể loại HỌC NGÔN NGỮ theo MẪU VIDEO.
   Luồng: buildPrompt(brief, learn) → AI chỉ viết NỘI DUNG bài học (JSON) → normalize(raw, cat, ctx) → Studio dựng cảnh đúng mẫu
   (sân khấu, nhân vật, camera, biểu cảm, chữ nhiều lớp, giọng đọc). AI không phải chọn clip / nền / camera nên prompt rất nhẹ.
   Thêm ngôn ngữ  = thêm 1 mục vào LANGS (+ 1 mục vào UI nếu dùng làm ngôn ngữ hướng dẫn).
   Thêm mẫu video = thêm 1 mục vào TEMPLATES (cast · rules · schema · clean · build) — cảnh dùng chung ở stageTools(), xem mau3–mau5.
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
  const pool = (learn.pool || []).map(id => chars.find(c => c.id === id)).filter(Boolean), ep = Math.abs(+learn.episode || 0);
  if (pool.length > 1 && !learn.host && !learn.partner) return { host: pool[ep % pool.length], partner: pool[(ep + 1) % pool.length] };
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
    CAMD: ctx.CAMD, asp: ctx.asp,
    W, L, I, ui, cast, cat, learn, stats, showRom, showTr, uid,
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
          const mk = (start, dur, mv, tin, k = 1) => { const f = frame(c, k); return b.put('cam', { id: uid(), type: 'cam', ...(ctx.CAMD || {}), target: ch.id, shot: 'free', fp: f.fp, fa: f.fa, ffov: f.fov, fov: f.fov, yaw: 0, hgt: 0, pin: 0, mv, mva: o.mva ?? .3, fxk: o.fxk ?? 'handheld', fxi: o.fxi ?? .45, tin, tout: 0, start, dur }, false); };
          const seq = SHOT_SEQ[(CAMN + (K.seed || 0)) % SHOT_SEQ.length];
          if (o.total) {   // nhiều shot nối nhau, mỗi shot một khung hình + một kiểu chuyển động (cảnh hook)
            const mvs = o.moves || CAM_MV, n = Math.max(1, Math.round(o.total / (o.seg || 4.5))), sg = o.total / n;
            for (let i = 0; i < n; i++) mk(r2(i * sg), r2(i === n - 1 ? o.total - i * sg + .4 : sg), mvs[(CAMN + i) % mvs.length], i ? .5 : 0, seq[i % seq.length]);
            CAMN += n; return;
          }
          const mv0 = o.mv ?? CAM_MV[CAMN++ % CAM_MV.length];
          b.later(d => {   // cảnh ngắn: 1 khung trung cảnh · cảnh vừa: 2 khung · cảnh dài: 3 khung (toàn → trung → cận)
            const n = o.single || d < 7 ? 1 : d < 16 ? 2 : 3, sg = d / n;
            for (let i = 0; i < n; i++) mk(r2(i * sg), r2(i === n - 1 ? d - i * sg : sg), CAM_MV[(CAM_MV.indexOf(mv0) + i) % CAM_MV.length], i ? .5 : 0, n === 1 ? 1 : seq[i % seq.length]);
          });
        },
        /* Biểu cảm theo tên (vui / ngạc nhiên / gật…) cho người đang nghe — không có thì bỏ qua. */
        exprBy(ch, entry, re, start, dur) {
          const m = ((entry && entry.exprs) || []).find(e => re.test(fold(e.name)));
          if (!m) return;
          b.put('ex' + ch.id, { id: uid(), type: 'expr', ch: ch.id, expr: m.id, amt: 1, sync: false, rest: 0, mamp: .5, blink: true, start: r2(start), dur: r2(dur) }, false); stats.expr++;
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
    loopClips(b, ch, idle, talk, windows = []) {   // idle / talk có thể là MỘT clip hoặc MẢNG clip (xoay vòng cho đỡ lặp cứng nhắc)
      const many = a => (Array.isArray(a) ? a : [a]).filter(Boolean);
      b.later(dur => {
        const seg = (m, s, e, loop = true) => { if (m && e - s > .05) ch.clips.push({ id: uid(), clip: m.id, start: r2(s), dur: r2(e - s), loop }); };
        const I0 = many(idle), T0 = many(talk);
        if (!T0.length || !windows.length) {   // một clip suốt cảnh → chia khúc ~5 s xoay vòng nếu có nhiều clip
          if (I0.length < 2 || dur < 7) return seg(I0[0] || T0[0], 0, dur);
          const n = Math.max(2, Math.round(dur / 5)), sg = dur / n, off = (K.seed || 0) % I0.length;
          for (let i = 0; i < n; i++) seg(I0[(i + off) % I0.length], i * sg, i === n - 1 ? dur : (i + 1) * sg);
          return;
        }
        let cur = 0;
        windows.forEach(([s, e], i) => { seg(I0[0], cur, s); seg(T0[(i + (K.seed || 0)) % T0.length], s, Math.min(e, dur)); cur = Math.min(e, dur); });
        seg(I0[0], cur, dur);
      });
    },
  };
  return K;
}

/* ================= 2b · ĐA DẠNG HOÁ (chống nội dung lặp khuôn — YPP) ================= */
/* THEMES: bộ bối cảnh xoay vòng theo bài. Studio tìm NỀN trong thư viện (cat.bgs) có tên chứa một trong "kw" (không dấu).
   Thư viện chưa có nền nào khớp → giữ sân khấu cũ của mẫu và ghi cảnh báo. Đặt tên nền: "Lớp học 1", "Quán cà phê 2", "Văn phòng", "Cửa hàng", "Nhà bếp"… */
export const THEMES = [
  { id: 'classroom', vi: 'lớp học', kw: ['lop hoc', 'classroom', 'phong hoc', 'truong'], hint: ['truong', 'lop', 'hoc sinh', 'thay co', 'giao vien', 'bai tap', 'thi'] },
  { id: 'cafe', vi: 'quán cà phê', kw: ['ca phe', 'cafe', 'coffee', 'tra sua', 'quan nuoc'], hint: ['goi mon', 'ca phe', 'cafe', 'do uong', 'menu', 'thuc uong', 'tra'] },
  { id: 'office', vi: 'văn phòng', kw: ['van phong', 'office', 'cong ty'], hint: ['cong viec', 'dong nghiep', 'sep', 'cuoc hop', 'email', 'ban lam viec', 'khach hang'] },
  { id: 'shop', vi: 'cửa hàng', kw: ['cua hang', 'shop', 'store', 'sieu thi', 'market', 'tiem'], hint: ['mua', 'gia', 'tien', 'thanh toan', 'size', 'khuyen mai', 'mua sam'] },
  { id: 'kitchen', vi: 'nhà bếp', kw: ['bep', 'kitchen', 'nau an'], hint: ['nau', 'mon an', 'nguyen lieu', 'cong thuc', 'bua com', 'bua an'] },
];
/* Cách mở đầu · kiểu câu đố · thứ tự ôn tập: xoay theo "learn.episode" (số tập) hoặc theo nội dung — AI nhận chỉ dẫn này trong prompt. */
const OPEN_STYLES = [
  'mở bằng MỘT CÂU HỎI gây tò mò về tình huống thật (vd “Bạn có biết người Nhật nói gì khi…?”)',
  'mở bằng MỘT TÌNH HUỐNG NGẠI NGÙNG người học hay gặp, rồi hứa sẽ giải quyết trong bài',
  'mở bằng MỘT CON SỐ / THỬ THÁCH (vd “3 câu giúp bạn…”, “thử nói trong 10 giây”)',
  'mở bằng MỘT LỖI SAI phổ biến của người Việt, rồi hỏi “bạn có từng nói thế không?”',
];
const QUIZ_STYLES = [
  'DỊCH Ý: hỏi cách nói một ý bằng tiếng đích',
  'ĐIỀN CHỖ TRỐNG: nêu câu có chỗ trống (ghi “___”) và hỏi từ / mẫu cần điền',
  'CHỌN CÂU PHÙ HỢP: nêu tình huống, hỏi nên nói lịch sự hay thân mật',
  'TÌM LỖI SAI: nêu một câu SAI bằng ' + 'ngôn ngữ hướng dẫn mô tả lỗi, hỏi cách nói đúng',
];
const EXTRA_UI = {
  vi: { pitfall: ['Lỗi hay gặp', 'Đừng nói sai nhé!'], nuance: ['Sắc thái', 'Lịch sự hay thân mật?'], a: { pitfall: 'Hay nói sai', nuance: 'Thân mật' }, b: { pitfall: 'Nói đúng', nuance: 'Lịch sự' } },
  en: { pitfall: ['Common mistake', 'Avoid this one!'], nuance: ['Tone', 'Polite or casual?'], a: { pitfall: 'Often said', nuance: 'Casual' }, b: { pitfall: 'Correct', nuance: 'Polite' } },
  ja: { pitfall: ['よくある間違い', 'こう言わないでね'], nuance: ['ニュアンス', '丁寧？カジュアル？'], a: { pitfall: '間違い', nuance: 'カジュアル' }, b: { pitfall: '正しい', nuance: '丁寧' } },
  zh: { pitfall: ['常见错误', '别这样说！'], nuance: ['语气', '礼貌还是随意？'], a: { pitfall: '常见错误', nuance: '随意' }, b: { pitfall: '正确', nuance: '礼貌' } },
  ko: { pitfall: ['흔한 실수', '이렇게 말하지 마세요'], nuance: ['뉘앙스', '공손? 편하게?'], a: { pitfall: '틀린 표현', nuance: '편하게' }, b: { pitfall: '올바른 표현', nuance: '공손하게' } },
};
const M2UI = {
  vi: { listen: ['Nghe thử', 'Nghe cả đoạn trước, chưa có phụ đề'], repeat: ['Nói theo tôi', 'Đến lượt bạn!'], guess: ['Đoán nghĩa', 'Bạn đoán câu này nghĩa là gì?'] },
  en: { listen: ['Listen first', 'Hear it once with no subtitles'], repeat: ['Say it with me', 'Your turn!'], guess: ['Guess the meaning', 'What do you think this means?'] },
  ja: { listen: ['まず聞いてみよう', '字幕なしで聞いてみましょう'], repeat: ['いっしょに言おう', 'あなたの番です！'], guess: ['意味を当てよう', 'どんな意味だと思いますか？'] },
  zh: { listen: ['先听一听', '先不看字幕听一遍'], repeat: ['跟我说', '轮到你了！'], guess: ['猜猜意思', '你觉得这句是什么意思？'] },
  ko: { listen: ['먼저 들어보기', '자막 없이 들어보세요'], repeat: ['따라 말해요', '여러분 차례예요!'], guess: ['뜻 맞히기', '무슨 뜻일까요?'] },
};
const hash = s => { let h = 0; for (const ch of String(s ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };
const seedOf = (learn, text) => (Number.isFinite(+learn.episode) && learn.episode !== '' && learn.episode !== null && learn.episode !== undefined ? Math.abs(Math.round(+learn.episode)) : hash(text));
const themeById = q => { const f = fold(q); return f ? THEMES.find(t => t.id === f || fold(t.vi) === f || t.kw.some(k => f.includes(k))) || null : null; };
/* Câu cố định có nhiều biến thể, chọn theo từng bài (câu gốc trong UI cũng là một lựa chọn) — để các video không lặp y nguyên. Thêm câu vào mảng là được. */
const VARY = {
  vi: {
    thanks: ['Cảm ơn bạn đã học cùng mình!', 'Hôm nay bạn học tốt lắm!', 'Bạn đã xem hết bài rồi, giỏi quá!'],
    see: ['Mai mình học tiếp nhé!', 'Hẹn bạn ở tình huống tiếp theo!', 'Nhớ ôn lại vài lần nha!'],
    reviewSub: ['Xem bạn nhớ được bao nhiêu', 'Ôn lại cho chắc nào', 'Thử sức một chút nhé'],
    think: ['Bạn thử đoán trước đi…', 'Cho bạn vài giây nhé…', 'Nhẩm trong đầu xem nào…'],
    stop: ['Ấy, câu này chưa ổn!', 'Dừng lại một chút nào!', 'Hình như có gì đó sai sai.'],
    find: ['Bạn thấy sai ở đâu?', 'Thử tìm chỗ sai xem nào!', 'Theo bạn thì phải sửa chỗ nào?'],
    again: ['Giờ thì Cừu nói chuẩn rồi!', 'Nghe Cừu nói lại nhé!', 'Xem Cừu tiến bộ chưa nào!'],
    why: ['Sai ở đâu nhỉ?', 'Lý do là thế này.', 'Vì sao phải nói vậy?'],
    choose: ['Bạn sẽ nói câu nào?', 'Gặp cảnh này, bạn đáp sao?', 'A hay B, bạn chọn đi!'],
    pick: ['Câu vừa nghe nghĩa là gì?', 'Nghe kỹ rồi chọn nhé!', 'Đáp án nào đúng đây?'],
    go: ['Đến lượt bạn!', 'Nói to lên nào!', 'Bạn nói trước đi!'],
    ready: ['Bắt đầu thôi!', 'Cùng thử nhé!', 'Xem bạn nhanh cỡ nào!'],
    listen: ['Nghe một lượt trước đã, chưa cần hiểu hết', 'Thử nghe xem bạn bắt được gì', 'Nhắm mắt nghe cũng được nhé'],
    repeat: ['Nói cùng mình nào!', 'Đọc to theo nhé!', 'Giờ bạn nói thử đi!'],
    guess: ['Theo bạn câu này nói gì?', 'Đoán thử ý của câu này nhé!', 'Bạn hiểu câu này thế nào?'],
  },
  en: {
    thanks: ['Thanks for learning with me!', 'You did great today!', 'You made it to the end, nice work!'],
    see: ['More practice next time!', 'See you in the next situation!', 'Remember to review it a few times!'],
    reviewSub: ['See how much you remember', 'Let’s lock it in', 'A little challenge for you'],
    think: ['Take a guess first…', 'Here are a few seconds…', 'Say it in your head…'],
    stop: ['Hmm, that is not quite right!', 'Hold on a second!', 'Something sounds off.'],
    find: ['Where is the mistake?', 'Try to find the problem!', 'What would you fix?'],
    again: ['Now Sheep has it right!', 'Listen to Sheep again!', 'Look how Sheep improved!'],
    why: ['What went wrong?', 'Here is the reason.', 'Why say it this way?'],
    choose: ['What would you say?', 'How would you answer here?', 'A or B, you pick!'],
    pick: ['What did that mean?', 'Listen closely, then choose!', 'Which answer is right?'],
    go: ['Your turn!', 'Say it out loud!', 'You go first!'],
    ready: ['Let’s start!', 'Give it a try!', 'Let’s see how fast you are!'],
    listen: ['Listen once, no need to catch it all', 'See what you can pick up', 'Close your eyes and listen'],
    repeat: ['Say it along with me!', 'Read it out loud!', 'Now you try!'],
    guess: ['What do you think it says?', 'Guess what this one means!', 'How do you read this one?'],
  },
  ja: {
    thanks: ['一緒に勉強してくれてありがとう！', '今日もよく頑張りました！', '最後まで見てくれてありがとう！'],
    see: ['次も一緒に練習しましょう！', '次の場面で会いましょう！', '何回か復習してね！'],
    reviewSub: ['どれだけ覚えたかな', 'しっかり確認しましょう', '少し挑戦してみよう'],
    think: ['まず予想してみて…', '少し時間をあげます…', '頭の中で言ってみて…'],
    stop: ['あれ、ちょっと変ですよ！', 'ちょっと止まって！', '何かおかしいですね。'],
    find: ['どこが間違いでしょう？', '間違いを探してみて！', 'どこを直しますか？'],
    again: ['今度はひつじも正しく言えます！', 'ひつじの言い直しを聞いてね！', 'ひつじは上手になったかな！'],
    why: ['何が違ったのかな？', '理由はこうです。', 'どうしてこう言うのかな？'],
    choose: ['あなたなら何と言う？', 'この場面でどう答える？', 'AかB、選んでね！'],
    pick: ['今の文はどんな意味？', 'よく聞いて選んでね！', '正しい答えはどれ？'],
    go: ['あなたの番です！', '声に出して言おう！', '先に言ってみて！'],
    ready: ['始めましょう！', 'やってみよう！', 'どれだけ速く言えるかな！'],
    listen: ['まず一度、全部わからなくても大丈夫', '何が聞き取れるかな', '目を閉じて聞いてもいいですよ'],
    repeat: ['一緒に言ってみよう！', '声に出して読もう！', '今度はあなたが言ってみて！'],
    guess: ['この文は何と言っているかな？', '意味を予想してみよう！', 'どういう意味だと思う？'],
  },
  zh: {
    thanks: ['谢谢你和我一起学习！', '你今天学得很棒！', '看到最后了，真厉害！'],
    see: ['下次继续练习！', '下一个场景见！', '记得多复习几遍！'],
    reviewSub: ['看看你记住了多少', '一起巩固一下', '来个小挑战'],
    think: ['先猜一猜…', '给你几秒钟…', '在心里说一说…'],
    stop: ['哎，这句不太对！', '先停一下！', '好像哪里怪怪的。'],
    find: ['错在哪里呢？', '找一找错误！', '你会改哪里？'],
    again: ['这次小羊说得很准！', '听小羊再说一次！', '看看小羊进步了没有！'],
    why: ['问题出在哪儿？', '原因是这样的。', '为什么要这样说？'],
    choose: ['你会说哪一句？', '这种情况你怎么回答？', 'A还是B，你来选！'],
    pick: ['刚才那句是什么意思？', '仔细听，再选择！', '哪个答案是对的？'],
    go: ['轮到你了！', '大声说出来！', '你先说！'],
    ready: ['开始吧！', '一起试试！', '看看你有多快！'],
    listen: ['先听一遍，不用全听懂', '看看你能听出什么', '闭上眼睛听也可以'],
    repeat: ['和我一起说！', '大声跟读！', '现在你来试试！'],
    guess: ['你觉得这句在说什么？', '猜猜这句的意思！', '这句你怎么理解？'],
  },
  ko: {
    thanks: ['함께 공부해 줘서 고마워요!', '오늘 정말 잘했어요!', '끝까지 봤네요, 멋져요!'],
    see: ['다음에도 같이 연습해요!', '다음 상황에서 만나요!', '몇 번 더 복습해 보세요!'],
    reviewSub: ['얼마나 기억하는지 볼까요', '확실히 다져 봐요', '가볍게 도전해 봐요'],
    think: ['먼저 맞혀 보세요…', '몇 초 드릴게요…', '속으로 말해 보세요…'],
    stop: ['어, 이 문장은 좀 이상해요!', '잠깐 멈춰 볼까요!', '뭔가 어색한데요.'],
    find: ['어디가 틀렸을까요?', '틀린 곳을 찾아보세요!', '어디를 고칠까요?'],
    again: ['이제 양이 정확하게 말해요!', '양의 말을 다시 들어 봐요!', '양이 얼마나 늘었을까요!'],
    why: ['뭐가 문제였을까요?', '이유는 이래요.', '왜 이렇게 말할까요?'],
    choose: ['뭐라고 말할래요?', '이럴 때 어떻게 대답할까요?', 'A와 B 중에 골라 보세요!'],
    pick: ['방금 문장은 무슨 뜻일까요?', '잘 듣고 골라 보세요!', '정답은 어느 것일까요?'],
    go: ['여러분 차례예요!', '크게 말해 보세요!', '먼저 말해 보세요!'],
    ready: ['시작해 볼까요!', '한번 해 봐요!', '얼마나 빠른지 볼까요!'],
    listen: ['먼저 한 번 들어요, 다 몰라도 괜찮아요', '무엇이 들리는지 볼까요', '눈을 감고 들어도 좋아요'],
    repeat: ['같이 말해 봐요!', '소리 내어 따라 읽어요!', '이제 직접 말해 보세요!'],
    guess: ['이 문장은 무슨 말일까요?', '뜻을 짐작해 보세요!', '어떻게 이해했나요?'],
  },
};
function vary(K, key, base) {
  const list = [base, ...((VARY[K.learn.ilang] || VARY.en)[key] || [])];
  return list[(Math.imul(hash(key + ':' + K.seed), 2654435761) >>> 16) % list.length];   // trộn bit để các câu đổi độc lập với nhau
}
/** Chọn biến thể cho một tập. */
export function pickVariety(learn = {}, text = '') {
  const seed = seedOf(learn, text), set = themeById(learn.theme) || (learn.episode !== undefined && learn.episode !== '' && learn.episode !== null ? THEMES[seed % THEMES.length] : null);
  return { seed, open: OPEN_STYLES[seed % OPEN_STYLES.length], quiz: QUIZ_STYLES[(seed + 1) % QUIZ_STYLES.length], extra: seed % 2 ? 'nuance' : 'pitfall', setting: set, order: seed % 3 };
}
/** Chọn bối cảnh: người dùng chỉ định → AI ghi "setting" → suy từ chủ đề → xoay vòng; chỉ chọn bối cảnh CÓ nền trong thư viện. */
function pickTheme(cat, learn, c, seed) {
  const bgs = cat.bgs || [], has = t => bgs.filter(b => t.kw.some(k => fold([b.name, b.label, b.title].filter(Boolean).join(' ')).includes(k)));
  const avail = THEMES.filter(t => has(t).length);
  if (!avail.length) return null;
  const hay = fold((c.title || '') + ' ' + (c.story || '')), score = t => t.hint.filter(h => hay.includes(h)).length;
  const inferred = [...avail].sort((x, y) => score(y) - score(x))[0];
  const want = themeById(learn.theme) || themeById(c.setting) || (score(inferred) ? inferred : null) || avail[seed % avail.length];
  const t = avail.includes(want) ? want : avail[seed % avail.length], list = has(t);
  return { ...t, bg: list[(seed >> 1) % list.length] };
}
/** Khung hình: k > 1 = toàn cảnh (lùi ra), 1 = trung cảnh, k < 1 = cận (tiến vào). */
const frame = (c, k) => ({ fp: c.fp.map((v, i) => r2(c.fa[i] + (v - c.fa[i]) * k)), fa: c.fa.map((v, i) => (i === 1 && k < 1 ? r2(v + .06) : v)), fov: c.fov });
const SHOT_SEQ = [[1.3, 1, .72], [1, .72, 1.3], [1, 1.3, .72]];

/* ================= 3 · MẪU VIDEO ================= */
export const DEFAULT_TEMPLATE = 'mau1';
export const TEMPLATES = {};

/* ================= 3a · CẢNH DÙNG CHUNG (mọi mẫu) ================= */
function stageTools(c, K) {
    const { L, I, ui, cast, voice, learn } = K, scenes = [], H = cast.host, P = cast.partner;
    const themed = st => (K.theme ? { ...st, bgt: 'img', bgm: K.theme.bg.id, env: null, props: [] } : st);   // bối cảnh xoay vòng: nền ảnh theo chủ đề, bỏ đạo cụ sân nhà / hàng rào
    const X = Object.fromEntries(Object.entries(MAU1).map(([k, v]) => [k, themed(v)]));
    const seed = K.seed || 0;
    const hostStage = (name, st, opt = {}) => {
      const ch = K.char(H, st.host), b = K.scene(name, st, [ch]);
      return { b, ch, st };
    };
    const clips = Object.fromEntries(Object.entries(MAU1_CLIPS).map(([k, v]) => [k, K.clip(v)]));
    if (!clips.idle && !clips.talk) K.W.push('THIẾU clip đứng yên / nói chuyện trong thư viện — nhân vật có thể bị T-pose.');
    const talk = clips.talk || clips.soft || clips.idle, idle = clips.idle || talk;
    const talkMix = [talk, clips.soft, clips.nod].filter((x, i, a) => x && a.indexOf(x) === i);   // xoay vòng cử chỉ khi nói
    const bow = (b, ch, at) => { if (clips.bow) { ch.clips.push({ id: K.uid(), clip: clips.bow.id, start: r2(at), dur: r2(clips.bow.dur), loop: false }); b.bump(at + clips.bow.dur); } };
    const heading = (b, big, small) => {   // tiêu đề to giữa màn hình (Phần n / Ôn tập)
      const t = b.say(b.sc.chars[0], big + ': ' + small, 'I', .3);
      b.sfx('whoosh', 0, .5);
      b.dlg('title1', big, I.code, ui.host, { size: fit(big, 110, 1500), color: COL.tgt, x: 50, y: 39.5, p: { anim: 'pop', animd: .45 } }, 0, t.end + .1);
      b.dlg('title2', small, I.code, ui.host, { size: fit(small, 80, 1600), color: COL.tgt, x: 50, y: 60, p: { anim: 'up', animd: .45 } }, 0, t.end + .1);
    };
    const left = { x: 38, maxW: 1400 };
  const hookScene = () => {
    if (K.noFrame) return;   // đang dựng một khối của mẫu 7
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
  };
  const introScenes = () => {
    if (K.noFrame) return;   // đang dựng một khối của mẫu 7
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
  };
    /* Cảnh hội thoại A (bạn) ↔ B (người dẫn); nhiều nhóm = chạy liền như một đoạn phim (mỗi nhóm bắt đầu lại từ A, có nhãn phần ở trên). */
    const dialogScene = (name, groups, plain = false) => {   // plain = chỉ hiện chữ gốc (nghe thử, chưa phụ đề phiên âm / nghĩa)
      const st = X.dialog, A = K.char(P, st.A), B = K.char(H, st.B), b = K.scene(name, st, [A, B]);
      const win = { A: [], B: [] }, seen = { A: 0, B: 0 }; let cur = .2;
      groups.forEach(g => {
        const g0 = cur;
        g.lines.forEach((l, i) => {
          const who = i % 2 ? 'B' : 'A', ch = who === 'A' ? A : B, ent = who === 'A' ? P : H, tx = l.r || l.t, d = K.est(tx, L);
          b.tts(ch, tx, L.code, voice[who], cur, d, null);
          b.stack(plain ? { t: l.t } : l, cur, d, who, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 });
          b.expr(ch, ent, MAU1_EXPR[who][seen[who]++ ? 'rest' : 'first'], cur, Math.min(d + .2, 2));
          const lis = who === 'A' ? B : A, lent = who === 'A' ? H : P;   // người nghe phản ứng (vui / ngạc nhiên / gật) thay vì đứng đơ
          b.exprBy(lis, lent, [/vui|cuoi|happy|smile/, /ngac nhien|bat ngo|surprise|wow/, /gat|dong y|nod/][(i + seed) % 3], cur + .3, Math.min(d, 1.8));
          win[who].push([cur, cur + d]); cur += d + .5;
        });
        if (g.label) b.sfx('whoosh', g0 - .2, .25);
        if (g.label) b.dlg('lbl', g.label, I.code, ui.host, { size: 40, color: COL.head, x: 50, y: 8 }, g0, cur - g0 - .2);
        cur += .5;   // nghỉ giữa các phần
      });
      b.cam(A, st.cam, { mva: .4 });
      K.loopClips(b, A, idle, [clips.soft || talk, talk, clips.nod], win.A); K.loopClips(b, B, idle, [talk, clips.soft || talk, clips.nod], win.B);
      return b.finish(.6);
    };
    const quizScene = (items, off = 0, tot = items.length) => {   // câu đố nhanh (mẫu 2 còn chèn 1 câu giữa bài)
      if (!items.length) return;
      const { b, ch, st } = hostStage(ui.quiz, X.host), qs = items.slice(0, 6); let cur = .6;
      const spans = qs.map((q, i) => {
        const qs0 = cur, qd = b.say(ch, q.q, 'I', cur), th = qd.end + .3, as = th + 3, ad = b.say(ch, q.a.r || q.a.t, 'T', as);
        cur = ad.end + .6; return { q, i, qs0, qEnd: qd.end, th, as, ae: ad.end, next: cur };
      });
      spans.forEach(s => {
        b.dlg('qh', ui.quiz + ' · ' + ui.qn(s.i + 1 + off, tot), I.code, ui.host, { size: 40, color: COL.head, x: left.x, y: 12 }, s.qs0, s.next - s.qs0 - .2);
        const qt = wrap(s.q.q, CJK.test(s.q.q) ? 18 : 26);
        b.dlg('qq', qt, I.code, ui.host, { size: fit(qt, 52, left.maxW), color: COL.tgt, x: left.x, y: 30 }, s.qs0, s.next - s.qs0 - .2);
        b.sfx('tick', s.th, .35); b.sfx('correct', s.as - .25, .35);
        b.dlg('qt', ui.think, I.code, ui.host, { size: 40, color: COL.tr, x: left.x, y: 49 }, s.th, 3);
        b.dlg('qa', s.q.a.t, L.code, ui.host, { size: fit(s.q.a.t, 88, left.maxW), color: COL.tgt, x: left.x, y: 68 }, s.as, s.ae - s.as + .3);
        if (K.showRom && s.q.a.rom) b.dlg('qr', s.q.a.rom, 'en', ui.host, { size: fit(s.q.a.rom, 50, left.maxW), color: COL.rom, x: left.x, y: 82 }, s.as, s.ae - s.as + .3);
      });
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, b.end + .3); K.loopClips(b, ch, talkMix, null);
      scenes.push(b.finish(.4));
    };
    const headScene = (big, small) => { const { b, ch, st } = hostStage(big, X.host); heading(b, big, small); b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, clips.nod || idle, null); scenes.push(b.finish(.7)); };
  const outroScene = () => {
    if (K.noFrame) return;   // đang dựng một khối của mẫu 7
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
  };
    return { scenes, H, P, X, hostStage, clips, talk, idle, talkMix, bow, heading, left, hookScene, introScenes, dialogScene, quizScene, headScene, outroScene };
}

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
  full: true, id: 'mau1', name: 'Mẫu 1 — Hội thoại · Ghi chú · Ôn tập',
  desc: 'Mở đầu → chủ đề → nhiều PHẦN (tiêu đề · hội thoại 2 nhân vật · ghi chú phân tích nghĩa từng từ + giải thích) → ôn tập (từ vựng · câu hay dùng · câu đố nhanh) → kết. Mỗi câu hiện 3 lớp chữ: gốc / phiên âm / nghĩa.',
  roles: { host: 'Người dẫn (giáo viên)', partner: 'Bạn hội thoại' },
  cast: { host: ['Sói xám cute'], partner: ['cừu cute'] },

  rules(learn, L, I) {
    const V = learn.V || pickVariety(learn, '');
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
- "hook" là đoạn mở ~30 giây để giữ chân người xem: "lead" = 1 câu bằng ${I.name} (≤ 80 ký tự) nêu lợi ích hoặc câu hỏi gây tò mò (vd "Chỉ 5 câu này là bạn nói chuyện được với người bản xứ!"); "picks" = 3–4 câu ${L.name} NGẮN, hay, dễ nhớ nhất, chép NGUYÊN VĂN từ chính bài (hội thoại / ghi chú / ôn tập), mỗi câu là đối tượng L; "cta" = 1 câu bằng ${I.name} (≤ 60 ký tự) mời xem tiếp.
- ĐA DẠNG HOÁ (bài này phải KHÁC các bài khác trong kênh, nhưng giữ khung: hội thoại → phân tích từ / ngữ pháp → ôn tập → câu đố):
  • Cách mở đầu (\"hook.lead\", \"intro.greet\"): ${V.open}. Không dùng mẫu chào cố định lặp lại giữa các bài.
  • Kiểu câu đố hôm nay: ${V.quiz}. Đáp án \"a\" vẫn là câu ${L.name} đầy đủ.
  • BỐI CẢNH: ${V.setting ? 'câu chuyện diễn ra ở ' + V.setting.vi + ' (setting = \"' + V.setting.id + '\")' : 'chọn MỘT trong: lớp học (classroom) · quán cà phê (cafe) · văn phòng (office) · cửa hàng (shop) · nhà bếp (kitchen) — hợp chủ đề nhất'}; ghi id vào \"setting\" và để hội thoại nhắc / dùng đúng không gian đó (đồ vật, hành động tại chỗ).
  • \"extra\": ĐÚNG MỘT điểm nhấn thực tế kiểu \"${V.extra}\": ${V.extra === 'pitfall' ? 'một LỖI SAI người Việt hay mắc khi nói chủ đề này — \"a\" = câu hay nói SAI (vẫn là câu ' + L.name + ' người học hay nói), \"b\" = câu ĐÚNG' : 'cùng một ý nói ở HAI sắc thái — \"a\" = cách nói THÂN MẬT, \"b\" = cách nói LỊCH SỰ'}; \"intro\" = 1 câu ${I.name} nêu tình huống (≤ 70 ký tự), \"why\" = giải thích ngắn ${I.name} (≤ 120 ký tự, không chứa chữ ${L.name}).
- \"meta\" (đóng gói YouTube, KHÔNG phải mẫu chung): \"titles\" = 3 tiêu đề KHÁC HƯỚNG (một câu hỏi, một tình huống thật, một lỗi sai / mẹo), mỗi cái ≤ 70 ký tự, nêu tình huống cụ thể của bài chứ không chỉ thay từ khoá chủ đề vào một câu mẫu; \"description\" = 3–5 câu (tình huống bài học, 3 cụm đáng nhớ nhất, mốc nội dung); \"thumb\" = { \"text\": chữ ${L.name} NGẮN ≤ 12 ký tự, \"sub\": ≤ 20 ký tự ${I.name}, \"idea\": 1 câu mô tả khung hình (nhân vật, biểu cảm, bối cảnh) nổi bật tình huống }; \"tags\" = 6–10 từ khoá.`;
  },
  schema(learn, L, I) {
    const l = `{ "t": "<${L.name}>", "rom": "${L.rom ? '<' + L.rom + '>' : ''}", "tr": "<nghĩa ${I.name}>"${L.ttsRule ? ', "r": "<tuỳ chọn>"' : ''} }`;
    return `{
  "title": "<tên bài học, bằng ${I.name}>",
  "story": "<cốt truyện xuyên suốt, bằng ${I.name}>",
  "setting": "<classroom | cafe | office | shop | kitchen>",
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
  "extra": { "kind": "<pitfall | nuance>", "intro": "<tình huống bằng ${I.name}>", "a": ${l}, "b": ${l}, "why": "<giải thích ngắn bằng ${I.name}>" },
  "outro": { "bye": ${l} },
  "meta": { "titles": ["<tiêu đề 1>", "<tiêu đề 2>", "<tiêu đề 3>"], "description": "<mô tả>", "thumb": { "text": "<chữ ${L.name} ngắn>", "sub": "<phụ đề ngắn>", "idea": "<ý tưởng khung hình>" }, "tags": ["…"] }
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
    c.story = S(raw.story); c.setting = S(raw.setting);
    const ex = raw.extra || {};
    c.extra = { kind: /nuance|sac thai|polite|casual/.test(fold(ex.kind)) ? 'nuance' : 'pitfall', intro: S(ex.intro), a: line(ex.a), b: line(ex.b), why: S(ex.why) };
    if (c.extra.a.t) chk(c.extra.a); if (c.extra.b.t) chk(c.extra.b);
    const mt = raw.meta || {}, sa = v => arr(v).map(S).filter(Boolean);
    c.meta = { titles: sa(mt.titles), description: S(mt.description), thumb: { text: S(mt.thumb && mt.thumb.text), sub: S(mt.thumb && mt.thumb.sub), idea: S(mt.thumb && mt.thumb.idea) }, tags: sa(mt.tags) };
    const rv = raw.review || {};
    c.review = { vocab: lines(rv.vocab), phrases: lines(rv.phrases), quiz: arr(rv.quiz).map(q => ({ q: S(q && q.q), a: line(q && q.a) })).filter(q => q.q && q.a.t && chk(q.a)) };
    c.parts = c.parts.filter(p => p.dialogue.length || p.notes.length);
    if (!c.parts.length) throw new Error('Nội dung bài học không có mảng "parts" hợp lệ.');
    const allNotes = c.parts.flatMap(p => p.notes), noW = allNotes.filter(n => !n.words.length).length, longW = allNotes.filter(n => n.words.length > 7).length;
    const kk = v => S(v).toLowerCase().replace(/[\s\p{P}]/gu, ''), gap = allNotes.filter(n => n.words.length && kk(n.words.map(w => w.t).join('')) !== kk(n.phrase.t)).length;
    if (gap) W.push(gap + ' ghi chú có phần phân tích từ KHÔNG ghép đủ câu gốc (có thể thiếu / thừa chữ) — nên kiểm tra lại “words”.');
    if (!c.extra.a.t || !c.extra.b.t) W.push('Thiếu mục “extra” (lỗi sai thường gặp / sắc thái lịch sự – thân mật) — bài sẽ không có cảnh điểm nhấn.');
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
    const { L, I, ui, voice, learn } = K;
    const { scenes, H, X, hostStage, clips, idle, talkMix, heading, left, hookScene, introScenes, dialogScene, quizScene, headScene, outroScene } = stageTools(c, K);
    const EU = EXTRA_UI[learn.ilang] || EXTRA_UI.en, seed = K.seed || 0, ord = seed % 3;
    const M2 = learn.tpl === 'mau2', U2 = Object.fromEntries(Object.entries(M2UI[learn.ilang] || M2UI.en).map(([k, [h, sub]]) => [k, [h, vary(K, k, sub)]]));   // mẫu 2: nghe thử → xem lại → nói theo → đoán nghĩa

    hookScene();
    introScenes();
    /* Mẫu 2 · Đoán nghĩa: hiện câu → đếm 3 giây suy nghĩ → hiện nghĩa */
    const guessScene = line => {
      const { b, ch, st } = hostStage(U2.guess[0], X.host); let cur = .5;
      cur = b.say(ch, U2.guess[1], 'I', cur).end + .3;
      const t = b.say(ch, line.r || line.t, 'T', cur), th = t.end + .3, as = th + 3, full = as + 2.4;
      b.dlg('gh', U2.guess[0], I.code, ui.host, { size: 40, color: COL.head, x: left.x, y: 10 }, 0, full);
      b.dlg('gq', U2.guess[1], I.code, ui.host, { size: fit(U2.guess[1], 52, left.maxW), color: COL.tr, x: left.x, y: 24 }, 0, as);
      b.stack({ t: line.t, rom: line.rom }, cur, full - cur, ui.host, { x: left.x, ys: [[50], [46, 58]], sizes: [80, 50], maxW: left.maxW, anims: ['pop', 'fade'], animd: .4 });
      b.dlg('gt', ui.think, I.code, ui.host, { size: 40, color: COL.tr, x: left.x, y: 70 }, th, 3);
      b.sfx('tick', th, .35); b.sfx('correct', as - .25, .35);
      if (K.showTr && line.tr) b.dlg('gtr', line.tr, I.code, ui.host, { size: fit(line.tr, 64, left.maxW), color: COL.tr, x: left.x, y: 84 }, as, full - as);
      b.bump(full); b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talkMix, null);
      scenes.push(b.finish(.4));
    };
    /* Mẫu 2 · Nói theo tôi: người dẫn đọc chậm, chừa khoảng trống cho người học lặp lại */
    const repeatScene = () => {
      const items = c.parts.flatMap(p => p.notes.slice(0, 2).map(n => n.phrase)).filter(l => l.t).slice(0, 5); if (!items.length) return;
      headScene(U2.repeat[0], U2.repeat[1]);
      const { b, ch, st } = hostStage(U2.repeat[0], X.host); let cur = .5; const marks = [];
      items.forEach(l => { const s0 = cur, t = b.say(ch, l.r || l.t, 'T', cur, .85), gap = Math.max(1.8, K.est(l.r || l.t, L) * 1.1); marks.push([s0, t.end, gap, l]); cur = t.end + gap + .4; });
      b.bump(cur);
      b.dlg('rh', U2.repeat[0], I.code, ui.host, { size: 40, color: COL.head, x: left.x, y: 10 }, 0, cur);
      marks.forEach(([s0, te, gap, l]) => {
        b.sfx('pop', te, .3);
        b.stack(l, s0, te - s0 + gap + .2, ui.host, { x: left.x, ys: [[46], [40, 54], [36, 50, 64]], sizes: [80, 50, 50], maxW: left.maxW, anims: ['pop', 'fade', 'up'], animd: .4 });
        b.dlg('rg', U2.repeat[1], I.code, ui.host, { size: 46, color: COL.pt, x: left.x, y: 86, p: { anim: 'pop', animd: .3 } }, te, gap);
      });
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, cur - .1); K.loopClips(b, ch, talkMix, null);
      scenes.push(b.finish(.4));
    };
    /* 3a · Điểm nhấn thực tế: MỘT lỗi sai thường gặp hoặc sắc thái lịch sự / thân mật (mỗi bài một tình huống riêng) */
    const extraScene = () => {
      const ex = c.extra; if (!ex || !ex.a.t || !ex.b.t) return;
      const { b, ch, st } = hostStage(EU[ex.kind][0] + ': ' + (ex.b.rom || ex.b.t), X.host); let cur = .4;
      if (ex.intro) cur = b.say(ch, ex.intro, 'I', cur).end + .4;
      const one = (k, line, yl, ys) => {
        const a0 = cur, t = b.say(ch, line.r || line.t, 'T', cur); cur = b.say(ch, line.r || line.t, 'T', t.end + .3).end + .4;
        b.sfx('pop', a0, .3);
        return { s: a0, ys, line };
      };
      const A = one('a', ex.a, 22, [[34], [31, 41], [29, 38, 46]]), Bx = one('b', ex.b, 52, [[64], [61, 71], [59, 68, 76]]);
      let why = null; if (ex.why) { const w0 = cur; cur = b.say(ch, ex.why, 'I', cur).end + .4; why = [w0, ex.why]; }
      const full = b.end + .6;
      b.dlg('xh', EU[ex.kind][0] + ' · ' + EU[ex.kind][1], I.code, ui.host, { size: 40, color: COL.head, x: left.x, y: 9 }, 0, full);
      [A, Bx].forEach((o, i) => { b.dlg('xla' + i, EU[i ? 'b' : 'a'][ex.kind], I.code, ui.host, { size: 40, color: i ? COL.pt : COL.tr, x: left.x, y: i ? 52 : 22 }, o.s, full - o.s); b.stack(o.line, o.s, full - o.s, ui.host, { x: left.x, ys: o.ys, sizes: [76, 46, 46], maxW: 1400 }); });
      if (why) b.dlg('xwhy', wrap(why[1], CJK.test(why[1]) ? 22 : 40), I.code, ui.host, { size: fit(why[1], 44, 1500), color: COL.tr, x: left.x, y: 90 }, why[0], full - why[0]);
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talkMix, null);
      scenes.push(b.finish(.4));
    };
    /* Mẫu 2 · Nghe thử: cả đoạn hội thoại, chỉ chữ gốc, chưa phụ đề phiên âm / nghĩa */
    if (M2) { const g0 = c.parts.map(p => ({ lines: p.dialogue })).filter(g => g.lines.length); if (g0.length) { headScene(U2.listen[0], U2.listen[1]); scenes.push(dialogScene(U2.listen[0], g0, true)); } }
    /* 3 · Từng phần */
    c.parts.forEach((p, pi) => {
      const n = pi + 1 + (K.partBase || 0);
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
      (M2 ? p.notes.slice(0, 2) : p.notes).forEach((nt, ni) => { // ghi chú ngôn ngữ (mẫu 2: chỉ 2 cụm khó nhất)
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
        b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talkMix, null);
        scenes.push(b.finish(.4));
      });
      if (M2) {   // đoán nghĩa một câu chưa có ghi chú; sau phần 1 có thêm một câu đố nhanh giữa bài
        const gl = p.dialogue.find(l => !p.notes.slice(0, 2).some(nt => nt.phrase.t === l.t)) || p.dialogue[1] || p.dialogue[0];
        if (gl) guessScene(gl);
        if (pi === 0 && c.parts.length > 1) quizScene(c.review.quiz.slice(0, 1), 0, c.review.quiz.length);
      }
    });
    if (M2) repeatScene();
    if (ord === 0) extraScene();
    /* 3b · Xem lại toàn bộ hội thoại như một đoạn phim */
    const groups = c.parts.map((p, i) => ({ label: ui.part(i + 1) + (p.title ? ' · ' + p.title : ''), lines: p.dialogue })).filter(g => g.lines.length);
    if (!M2 && learn.full !== false && groups.length) {
      const { b, ch, st } = hostStage(ui.full[0], X.host);
      heading(b, ui.full[0], ui.full[1]); b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, clips.nod || idle, null);
      scenes.push(b.finish(.7));
      scenes.push(dialogScene(ui.full[1], groups));
    }
    if (ord === 1) extraScene();
    /* 4 · Ôn tập */
    if (c.review.vocab.length || c.review.phrases.length) { // tiêu đề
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
      b.cam(ch, st.cam); b.expr(ch, H, MAU1_EXPR.hostTalk, 0, full - .1); K.loopClips(b, ch, talkMix, null);
      scenes.push(b.finish(.4));
    };
    const tVocab = () => table('Ôn tập: Từ vựng', ui.review + ' · ' + ui.vocab, c.review.vocab, 9, false), tPhr = () => table('Ôn tập: Câu hay dùng', ui.review + ' · ' + ui.phrases, c.review.phrases, 5, true);
    if (seed % 2) { tPhr(); tVocab(); } else { tVocab(); tPhr(); }   // đổi thứ tự bảng ôn tập giữa các tập
    if (ord === 2) extraScene();
    /* 5 · Câu đố nhanh */
    if (M2 && c.parts.length > 1) quizScene(c.review.quiz.slice(1), 1, c.review.quiz.length); else quizScene(c.review.quiz);
    outroScene();
    return scenes;
  },
};

/* ---------- MẪU 2 — Nghe thử · Xem lại · Nói theo · Đoán nghĩa ----------
   Dùng chung cách làm sạch nội dung với mẫu 1 (cùng JSON) nhưng KHÁC cấu trúc dạy: người học nghe cả câu chuyện trước (không phụ đề),
   rồi xem lại từng phần có phụ đề, gỡ 2 cụm khó, đoán nghĩa một câu, câu đố giữa bài, và "Nói theo tôi" trước phần ôn tập. */
TEMPLATES.mau2 = {
  ...TEMPLATES.mau1, full: false, id: 'mau2', name: 'Mẫu 2 — Nghe thử · Xem lại · Nói theo · Đoán nghĩa',
  desc: 'Hook → mở đầu → chủ đề → NGHE THỬ cả đoạn (chưa phụ đề) → từng phần [tiêu đề · hội thoại có phụ đề · 2 ghi chú · ĐOÁN NGHĨA · câu đố giữa bài] → NÓI THEO TÔI → ôn tập → câu đố → kết. Xen kẽ với mẫu 1 để kênh không đều một khuôn.',
  rules(learn, L, I) {
    return TEMPLATES.mau1.rules(learn, L, I).replace('2–4 ghi chú mỗi phần', 'ĐÚNG 2 ghi chú mỗi phần (hai cụm khó nhất)') + `
- MẪU 2 (khác mẫu 1): video cho người học NGHE CẢ ĐOẠN hội thoại TRƯỚC, không phụ đề nghĩa — nên hội thoại phải hiểu được nhờ ngữ cảnh, có hành động / đồ vật tại chỗ, câu ngắn, có lặp ý tự nhiên.
  • Mỗi phần có ít nhất MỘT câu hội thoại KHÔNG nằm trong ghi chú (để làm câu “đoán nghĩa”): câu đó đoán được từ ngữ cảnh.
  • "review.quiz": câu ĐẦU TIÊN phải hỏi về nội dung của PHẦN 1 (sẽ chiếu ngay sau phần 1); các câu sau hỏi toàn bài.
  • Các "phrase" trong ghi chú là câu người học sẽ được mời NÓI THEO ở cuối bài — chọn câu hữu ích, dễ lặp lại.`;
  },
};

/* ================= 3b · PHẦN CHUNG CỦA MẪU 3–5 (nội dung JSON riêng, không dùng "parts") ================= */
const X_UI = {
  vi: { fix: ['Sửa lỗi', 'Cừu nói sai, Sói sửa'], err: 'Lỗi', wrong: '✗ Câu sai', right: '✓ Câu đúng', why: 'Vì sao?', stop: 'Khoan đã! Có chỗ chưa đúng.', find: 'Bạn có tìm ra lỗi không?', again: ['Nói lại cho đúng', 'Lần này Cừu nói đúng rồi!'],
    branch: ['Bạn chọn câu nào?', 'Cùng một tình huống, hai cách đáp'], sit: 'Tình huống', way: 'Cách', polite: 'Lịch sự', casual: 'Thân mật', compare: 'So sánh sắc thái', useWhen: 'Dùng khi', choose: 'Nếu là bạn, bạn chọn câu nào?', suggest: 'Gợi ý',
    speed: ['Ôn nhanh', 'Sẵn sàng chưa?'], flash: 'Flashcard', listen: 'Nghe và chọn', speak: 'Nói trong 5 giây', meaning: 'Nghĩa là gì?', sayIt: 'Nói thế nào?', pick: 'Bạn nghe được câu nào?', go: 'Nói ngay!' },
  en: { fix: ['Fix the mistake', 'Sheep slips, Wolf fixes'], err: 'Mistake', wrong: '✗ Wrong', right: '✓ Correct', why: 'Why?', stop: 'Wait! Something is not right.', find: 'Can you spot the mistake?', again: ['Say it again', 'This time Sheep gets it right!'],
    branch: ['Which would you choose?', 'One situation, two replies'], sit: 'Situation', way: 'Option', polite: 'Polite', casual: 'Casual', compare: 'Compare the tone', useWhen: 'Use it when', choose: 'Which one would you say?', suggest: 'Suggestion',
    speed: ['Quick review', 'Ready?'], flash: 'Flashcard', listen: 'Listen and choose', speak: 'Say it in 5 seconds', meaning: 'What does it mean?', sayIt: 'How do you say it?', pick: 'Which one did you hear?', go: 'Say it now!' },
  ja: { fix: ['間違い直し', 'ひつじの間違いをおおかみが直す'], err: '間違い', wrong: '✗ 間違い', right: '✓ 正しい', why: 'どうして？', stop: 'ちょっと待って！どこか違いますよ。', find: '間違いがわかりますか？', again: ['もう一度', '今度は正しく言えました！'],
    branch: ['どちらを選ぶ？', '同じ場面で二つの答え方'], sit: '場面', way: '言い方', polite: '丁寧', casual: 'カジュアル', compare: 'ニュアンスの違い', useWhen: '使う場面', choose: 'あなたならどちらを選びますか？', suggest: 'おすすめ',
    speed: ['クイック復習', '準備はいい？'], flash: 'フラッシュカード', listen: '聞いて選ぼう', speak: '5秒で言おう', meaning: 'どんな意味？', sayIt: 'どう言いますか？', pick: 'どれが聞こえましたか？', go: '今すぐ言って！' },
  zh: { fix: ['改错', '小羊说错，灰狼来改'], err: '错误', wrong: '✗ 错误', right: '✓ 正确', why: '为什么？', stop: '等一下！有个地方不对。', find: '你能找出错误吗？', again: ['再说一遍', '这次小羊说对了！'],
    branch: ['你选哪一句？', '同一个场景，两种回答'], sit: '场景', way: '说法', polite: '礼貌', casual: '随意', compare: '语气比较', useWhen: '什么时候用', choose: '如果是你，你选哪一句？', suggest: '建议',
    speed: ['快速复习', '准备好了吗？'], flash: '闪卡', listen: '听音选择', speak: '5秒内说出来', meaning: '是什么意思？', sayIt: '怎么说？', pick: '你听到的是哪一个？', go: '快说！' },
  ko: { fix: ['실수 고치기', '양이 틀리면 늑대가 고쳐요'], err: '실수', wrong: '✗ 틀린 문장', right: '✓ 맞는 문장', why: '왜 그럴까요?', stop: '잠깐만요! 틀린 곳이 있어요.', find: '틀린 곳을 찾았나요?', again: ['다시 말하기', '이번에는 양이 맞게 말했어요!'],
    branch: ['어느 쪽을 고를까?', '같은 상황, 두 가지 대답'], sit: '상황', way: '방법', polite: '공손하게', casual: '편하게', compare: '말투 비교', useWhen: '이럴 때 써요', choose: '여러분이라면 어느 쪽을 고를까요?', suggest: '추천',
    speed: ['빠른 복습', '준비됐나요?'], flash: '플래시카드', listen: '듣고 고르기', speak: '5초 안에 말하기', meaning: '무슨 뜻일까요?', sayIt: '어떻게 말할까요?', pick: '어느 것을 들었나요?', go: '지금 말해요!' },
};
const PAN_X = {   // panel thêm: câu sai (đỏ) · câu đúng (xanh lá)
  bad: { col: '#ffd0d0', bg: 'rgba(96,20,28,.93)', bd: '#ff7b7b', bold: true },
  good: { col: COL.tgt, bg: 'rgba(14,74,44,.93)', bd: COL.pt, bold: true },
};
const arrOf = v => (Array.isArray(v) ? v : []);
const keyOf = v => S(v).toLowerCase().replace(/[\s\p{P}]/gu, '');

/* Làm sạch phần chung (title, hook, chào, tạm biệt, meta…). done() thêm cảnh báo và trả nội dung. */
function cleanBase(raw, K) {
  const { L } = K, n = { script: 0, rom: 0, tr: 0 };
  const pick = (o, ...ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return ''; };
  const line = o => { if (typeof o === 'string') o = { t: o }; return { t: S(pick(o, 't', 'text', 'word', 'target')), rom: S(pick(o, 'rom', 'romaji', 'pinyin', 'romaja')), tr: S(pick(o, 'tr', 'vi', 'translation', 'meaning', 'en')), r: S(pick(o, 'r', 'reading')) }; };
  const chk = l => { if (!l.t) return false; if (L.script && (!L.script.test(l.t) || (L.not && L.not.test(l.t)))) n.script++; if (K.showRom && !l.rom) n.rom++; if (K.showTr && !l.tr) n.tr++; return true; };
  const req = o => { const l = line(o); chk(l); return l; };
  const hk = raw.hook || {}, mt = raw.meta || {}, sa = v => arrOf(v).map(S).filter(Boolean);
  const c = { title: S(raw.title), story: S(raw.story), setting: S(raw.setting),
    hook: { lead: S(hk.lead), cta: S(hk.cta), picks: arrOf(hk.picks).map(line).filter(chk).slice(0, 4) },
    intro: { greet: req(raw.intro && raw.intro.greet), theme: req(raw.intro && raw.intro.theme) }, outro: { bye: req(raw.outro && raw.outro.bye) },
    meta: { titles: sa(mt.titles), description: S(mt.description), thumb: { text: S(mt.thumb && mt.thumb.text), sub: S(mt.thumb && mt.thumb.sub), idea: S(mt.thumb && mt.thumb.idea) }, tags: sa(mt.tags) },
    review: { vocab: [] } };
  const done = () => {
    if (n.script) K.W.push(n.script + ' câu không phải ' + L.name + ' (không có ký tự ' + L.native + ') — nên yêu cầu AI viết lại.');
    if (n.rom) K.W.push(n.rom + ' câu thiếu phiên âm ("rom") nên lớp chữ phiên âm bị bỏ ở các câu đó.');
    if (n.tr) K.W.push(n.tr + ' câu thiếu nghĩa ("tr") nên lớp chữ nghĩa bị bỏ ở các câu đó.');
    return c;
  };
  return { c, line, req, done };
}
/* Danh sách từ vựng bắt buộc: mục nào AI khai trong "must" mà không có trong các câu ĐÚNG được đọc thì cảnh báo. */
function checkMust(raw, K, lines) {
  const said = lines.map(l => keyOf(l.t));
  const miss = arrOf(raw.must).filter(m => { const k = keyOf(m && m.t); return !k || !said.some(x => x.includes(k)); }).map(m => S(m && (m.w || m.t))).filter(Boolean);
  if (miss.length) K.W.push(miss.length + ' từ trong danh sách CHƯA có trong video: ' + miss.join(', ') + ' — nên yêu cầu AI viết lại.');
}

const L_SPEC = (L, I) => `{ "t": "<${L.name}>", "rom": "${L.rom ? '<' + L.rom + '>' : ''}", "tr": "<nghĩa ${I.name}>"${L.ttsRule ? ', "r": "<tuỳ chọn>"' : ''} }`;
const countRule = (learn, lo, hi, what, max) => (+learn.parts > 0 ? 'đúng ' + Math.min(max, Math.round(+learn.parts)) + ' ' + what : 'từ ' + lo + ' đến ' + hi + ' ' + what);
const baseRules = (learn, L, I, V) => `- TỪ VỰNG BẮT BUỘC: nếu Ý TƯỞNG có kèm danh sách từ vựng / câu thì MỌI mục phải nằm trong các câu ĐÚNG được đọc trong video; ghi từng mục vào "must": "w" = mục trong danh sách, "t" = đúng chuỗi ${L.name} có trong câu. Không có danh sách thì "must": [].
- "intro.greet": lời chào + chào mừng người học; "intro.theme": giới thiệu nội dung hôm nay; "outro.bye": lời chào tạm biệt. Cả ba bằng ${L.name} (đối tượng L, có "tr").
- "hook" là đoạn mở đầu giữ chân người xem: "lead" = 1 câu ${I.name} (≤ 80 ký tự) gây tò mò, ${V.open}; "picks" = 2–3 câu ${L.name} ĐÚNG, ngắn, chép NGUYÊN VĂN từ bài (đối tượng L); "cta" = 1 câu ${I.name} (≤ 60 ký tự).
- BỐI CẢNH: ${V.setting ? V.setting.vi + ' (setting = "' + V.setting.id + '")' : 'chọn MỘT trong classroom · cafe · office · shop · kitchen, hợp chủ đề nhất'}; ghi id vào "setting".
- ĐA DẠNG HOÁ: bài này phải KHÁC các bài khác trong kênh (tình huống, cách mở đầu, câu chữ); không dùng câu chào / câu dẫn cố định.
- "meta": "titles" = 3 tiêu đề khác hướng (≤ 70 ký tự, nêu tình huống cụ thể); "description" = 3–5 câu; "thumb" = { "text": chữ ${L.name} ≤ 12 ký tự, "sub": ≤ 20 ký tự ${I.name}, "idea": 1 câu mô tả khung hình }; "tags" = 6–10 từ khoá.`;
const baseSchema = (L, I, body) => `{
  "title": "<tên bài, bằng ${I.name}>",
  "story": "<cốt truyện / tình huống chung, bằng ${I.name}>",
  "setting": "<classroom | cafe | office | shop | kitchen>",
  "must": [ { "w": "<mục trong danh sách>", "t": "<dạng ${L.name} trong video>" } ],
  "hook": { "lead": "<câu gây tò mò bằng ${I.name}>", "picks": [ ${L_SPEC(L, I)} ], "cta": "<mời xem tiếp bằng ${I.name}>" },
  "intro": { "greet": ${L_SPEC(L, I)}, "theme": ${L_SPEC(L, I)} },
${body},
  "outro": { "bye": ${L_SPEC(L, I)} },
  "meta": { "titles": ["…", "…", "…"], "description": "…", "thumb": { "text": "…", "sub": "…", "idea": "…" }, "tags": ["…"] }
}`;

/* Công cụ dựng riêng cho mẫu 3–5: tiêu đề giữa màn hình, panel chữ, cảnh một người dẫn. */
function xKit(c, K) {
  const T = stageTools(c, K), { L, I, ui, learn } = K;
  const U0 = X_UI[learn.ilang] || X_UI.en;
  const U = { ...U0, ...Object.fromEntries(['stop', 'find', 'why', 'choose', 'pick', 'go'].map(k => [k, vary(K, k, U0[k])])),
    again: [U0.again[0], vary(K, 'again', U0.again[1])], speed: [U0.speed[0], vary(K, 'ready', U0.speed[1])] };
  const px2 = v => v * 19.2, py2 = v => v * 10.8;
  const pan = (b, key, text, lang, kind, y, h, size, s0, d, x = T.left.x, w = 72) => {
    const st = PAN_X[kind] || PAN[kind], max = mostlyCJK(text) ? 30 : 52, tx = wrap(text, Math.round(max * w / 72));
    return b.dlg(key, tx, lang, ui.host, { size: fitBox(tx, size, px2(w) - 64, py2(h) - 14, st.bold), color: st.col, x, y, p: { pw: w, ph: h, pbg: st.bg, pbd: st.bd, ...(st.bold ? { bold: true } : {}) } }, s0, d);
  };
  /* Một câu trong panel: chữ gốc + phiên âm + nghĩa, xếp từ mép trên "top" (% khung). */
  const block = (b, key, line, kind, top, s0, d, z = 1) => {   // z < 1: thu gọn
    let y = top; const rows = [['t', line.t, L.code, kind, 13, 76]];
    if (K.showRom && line.rom) rows.push(['r', line.rom, 'en', 'rom', 6.5, 42]);
    if (K.showTr && line.tr) rows.push(['m', line.tr, I.code, 'tr', 6.5, 42]);
    rows.forEach(([k, tx, lg, kd, h, sz]) => { pan(b, key + k, tx, lg, kd, r2(y + h * z / 2), r2(h * z), Math.round(sz * z), s0, d); y += h * z + .8; });
    return y;
  };
  const host = name => T.hostStage(name, T.X.host);
  const close = ({ b, ch, st }, end) => { b.cam(ch, st.cam); b.expr(ch, T.H, MAU1_EXPR.hostTalk, 0, Math.max(.5, end - .1)); K.loopClips(b, ch, T.talkMix, null); T.scenes.push(b.finish(.4)); };
  const title = (name, big, small) => { const { b, ch, st } = host(name); T.heading(b, big, small); b.cam(ch, st.cam); b.expr(ch, T.H, MAU1_EXPR.hostTitle, 0, b.end + .6); K.loopClips(b, ch, T.clips.nod || T.idle, null); T.scenes.push(b.finish(.5)); };
  /* Cảnh hai nhân vật: act(who = 'A' cừu / 'B' sói, chữ đọc, ngôn ngữ) trả { start, end }; done() đóng cảnh. */
  const duo = name => {
    const st = T.X.dialog, A = K.char(T.P, st.A), B = K.char(T.H, st.B), b = K.scene(name, st, [A, B]), win = { A: [], B: [] };
    const act = (who, tx, start, lang = L, rate = 1) => {
      const ch = who === 'A' ? A : B, d = K.est(tx, lang, rate), voice = lang === L ? K.voice[who] : K.voice.hostI;
      b.tts(ch, tx, lang.code, voice, start, d, rate !== 1 ? { rate } : null);
      b.expr(ch, who === 'A' ? T.P : T.H, MAU1_EXPR[who][win[who].length ? 'rest' : 'first'], start, Math.min(d + .2, 2));
      win[who].push([start, start + d]);
      return { start, dur: d, end: r2(start + d) };
    };
    const react = (who, re, start, dur = 1.6) => b.exprBy(who === 'A' ? A : B, who === 'A' ? T.P : T.H, re, start, dur);
    const sub = (line, who, start, dur) => b.stack(line, start, dur, who, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 });
    const done = () => {
      b.cam(A, st.cam, { mva: .4 });
      K.loopClips(b, A, T.idle, [T.clips.soft || T.talk, T.talk], win.A); K.loopClips(b, B, T.idle, [T.talk, T.clips.soft || T.talk], win.B);
      T.scenes.push(b.finish(.5));
    };
    return { b, act, react, sub, done };
  };
  const open = () => { T.hookScene(); T.introScenes(); };
  return { ...T, U, pan, block, host, close, title, duo, open };
}
const X_BASE = { roles: { host: 'Sói (giáo viên)', partner: 'Cừu (người học)' }, cast: { host: ['Sói xám cute'], partner: ['cừu cute'] }, full: false };

/* ---------- MẪU 3 — Sửa lỗi: cừu nói sai → sói sửa → giải thích → cuối bài cừu nói lại đúng ---------- */
TEMPLATES.mau3 = {
  ...X_BASE, id: 'mau3', name: 'Mẫu 3 — Sửa lỗi (Cừu nói sai, Sói sửa) · khuyên chọn',
  desc: 'Hook → mở đầu → chủ đề → từng LỖI [câu sai + 3 giây tự tìm · câu đúng · lý do] → Cừu nói lại tất cả cho đúng → kết. Mỗi tập một bộ lỗi khác nhau nên ít lặp khuôn nhất.',
  partsLabel: 'Số lỗi (0 = AI tự chia, 3–5)',
  rules(learn, L, I) {
    const V = learn.V || pickVariety(learn, '');
    return `CẤU TRÚC VIDEO (Studio tự dựng — bạn CHỈ viết nội dung): Cừu (người học) nói một câu SAI → Sói (giáo viên) chặn lại → cho người xem 3 giây tự tìm lỗi → Sói đọc câu ĐÚNG → giải thích lý do. Cuối video Cừu nói lại đúng tất cả.

QUY TẮC NỘI DUNG:
- ${countRule(learn, 3, 5, 'LỖI', 8)} trong "errors", cùng nằm trong MỘT câu chuyện liền mạch (Sói hỏi, Cừu đáp), dễ trước khó sau.
- Lỗi phải là lỗi THẬT mà người nói ${I.name} hay mắc khi học ${L.name} (dịch từng chữ, trật tự từ, trợ từ / lượng từ, thì / thể, mức lịch sự, từ gần nghĩa). Mỗi lỗi một kiểu khác nhau; không bịa lỗi vô lý, không dùng lỗi chính tả (người xem chỉ NGHE và đọc câu nói).
- "cue" = câu Sói nói trước, để Cừu đáp; "wrong" = câu Cừu đáp SAI (chỉ sai MỘT chỗ; "tr" = ý Cừu MUỐN nói); "right" = câu đó sau khi sửa đúng và tự nhiên. "wrong" và "right" phải khác nhau.
- "key" = chỗ sai → chỗ đúng thật ngắn (≤ 30 ký tự, vd "を → が"); "why" = giải thích lý do bằng ${I.name} (≤ 120 ký tự, KHÔNG chứa chữ ${L.name}).
${baseRules(learn, L, I, V)}`;
  },
  check: L => `(1) mỗi "wrong" sai đúng MỘT chỗ và là lỗi người học hay mắc thật? (2) mọi "right", "cue" đều đúng 100% ${L.name}, đúng trình độ? (3) "why" khớp với chỗ khác nhau giữa "wrong" và "right"?`,
  schema(learn, L, I) {
    return baseSchema(L, I, `  "errors": [ { "cue": ${L_SPEC(L, I)}, "wrong": ${L_SPEC(L, I)}, "right": ${L_SPEC(L, I)}, "key": "<sai → đúng>", "why": "<lý do bằng ${I.name}>" } ]`);
  },
  clean(raw, K) {
    const { c, line, req, done } = cleanBase(raw, K); let bad = 0;
    c.errors = arrOf(raw.errors).map(e => ({ cue: line(e && e.cue), wrong: line(e && e.wrong), right: line(e && e.right), key: S(e && e.key), why: S(e && e.why) }))
      .filter(e => { const ok = e.wrong.t && e.right.t && keyOf(e.wrong.t) !== keyOf(e.right.t); if (!ok) bad++; return ok; }).slice(0, 8);
    if (!c.errors.length) throw new Error('Nội dung mẫu 3 phải có mảng "errors" gồm "wrong" và "right" khác nhau.');
    c.errors.forEach(e => { [e.cue, e.wrong, e.right].forEach(l => l.t && req(l)); });
    if (bad) K.W.push(bad + ' lỗi bị bỏ vì thiếu "wrong" / "right" hoặc hai câu giống nhau.');
    const noWhy = c.errors.filter(e => !e.why).length; if (noWhy) K.W.push(noWhy + ' lỗi thiếu lý do ("why").');
    checkMust(raw, K, c.errors.flatMap(e => [e.cue, e.right]));
    return done();
  },
  build(c, K) {
    const X = xKit(c, K), { L, I, ui } = K, { U } = X;
    X.open();
    c.errors.forEach((e, i) => {
      const tag = U.err + ' ' + (i + 1) + '/' + c.errors.length, wt = e.wrong.r || e.wrong.t, rt = e.right.r || e.right.t;
      { // bước 1 · câu sai
        const s = X.duo('Câu sai ' + (i + 1)), { b } = s; let cur = .4;
        if (e.cue.t) { const q = s.act('B', e.cue.r || e.cue.t, cur); s.sub(e.cue, ui.host, cur, q.dur + .2); cur = q.end + .6; }
        const w0 = cur, w = s.act('A', wt, cur); cur = w.end + .5;
        const st = s.act('B', U.stop, cur, I); b.sfx('pop', cur, .35); s.react('B', /ngac nhien|bat ngo|surprise|wow/, cur);
        const f = s.act('B', U.find, st.end + .3, I), th = f.end + .3, end = th + 3;
        b.sfx('tick', th, .35); b.bump(end);
        X.pan(b, 'xfind', U.find, I.code, 'head', 18, 8, 44, f.start, end - f.start, 50, 60);
        b.dlg('xh', tag, I.code, ui.host, { size: 40, color: COL.head, x: 50, y: 8 }, 0, end);
        X.pan(b, 'xbad', U.wrong + ': ' + e.wrong.t, L.code, 'bad', 76, 12, 64, w0, end - w0, 50, 80);
        if (K.showRom && e.wrong.rom) X.pan(b, 'xbadr', e.wrong.rom, 'en', 'rom', 85.6, 6.5, 42, w0, end - w0, 50, 80);
        if (K.showTr && e.wrong.tr) X.pan(b, 'xbadm', e.wrong.tr, I.code, 'tr', 92.9, 6.5, 42, w0, end - w0, 50, 80);
        s.react('A', /buon|lo lang|boi roi|sad|confus|worr/, st.start, 2);
        s.done();
      }
      { // bước 2 · câu đúng (đọc thường rồi đọc chậm)
        const h = X.host('Câu đúng ' + (i + 1)), { b, ch } = h;
        b.sfx('correct', .1, .35);
        const t1 = b.say(ch, rt, 'T', .5), t2 = b.say(ch, rt, 'T', t1.end + .5, .8), end = t2.end + 1;
        b.bump(end);
        b.dlg('xh', tag, I.code, ui.host, { size: 40, color: COL.head, x: X.left.x, y: 7 }, 0, end + .4);
        X.pan(b, 'xbad', U.wrong + ': ' + e.wrong.t, L.code, 'bad', 19, 9, 46, 0, end + .4);
        X.block(b, 'xok', { ...e.right, t: U.right + ': ' + e.right.t }, 'good', 30, .3, end + .1);
        if (e.key) X.pan(b, 'xkey', e.key, I.code, 'pt', 72, 10, 56, t1.end, end + .4 - t1.end);
        X.close(h, end);
      }
      if (e.why) { // bước 3 · lý do
        const h = X.host('Lý do ' + (i + 1)), { b, ch } = h;
        const h0 = b.say(ch, U.why, 'I', .4), y = b.say(ch, e.why, 'I', h0.end + .3), r = b.say(ch, rt, 'T', y.end + .4), end = r.end + .8;
        b.bump(end);
        b.dlg('xh', tag + ' · ' + U.why, I.code, ui.host, { size: 40, color: COL.head, x: X.left.x, y: 7 }, 0, end + .4);
        X.block(b, 'xok', e.right, 'good', 14, 0, end + .4);
        if (e.key) X.pan(b, 'xkey', e.key, I.code, 'pt', 56, 10, 56, 0, end + .4);
        X.pan(b, 'xwhy', e.why, I.code, 'sub', 82, 22, 46, y.start, end + .4 - y.start);
        X.close(h, end);
      }
    });
    // kết bài: cừu nói lại đúng, sói hỏi như đầu bài
    X.title(U.again[0], U.again[0], U.again[1]);
    const s = X.duo('Hội thoại: ' + U.again[0]); let cur = .4;
    c.errors.forEach(e => {
      if (e.cue.t) { const q = s.act('B', e.cue.r || e.cue.t, cur); s.sub(e.cue, ui.host, cur, q.dur + .2); cur = q.end + .5; }
      const a = s.act('A', e.right.r || e.right.t, cur); s.sub(e.right, K.cast.partner.name, cur, a.dur + .3); s.b.sfx('correct', a.end, .25, true);
      s.react('B', /vui|cuoi|happy|smile/, a.end); cur = a.end + .9;
    });
    s.done();
    X.outroScene();
    return X.scenes;
  },
};

/* ---------- MẪU 4 — Tình huống phân nhánh: hai cách đáp (lịch sự / thân mật) → so sánh → người học chọn ---------- */
TEMPLATES.mau4 = {
  ...X_BASE, id: 'mau4', name: 'Mẫu 4 — Tình huống phân nhánh (lịch sự / thân mật)',
  roles: { host: 'Sói (người đối thoại)', partner: 'Cừu (người đáp)' },
  desc: 'Hook → mở đầu → chủ đề → từng TÌNH HUỐNG [cách A · cách B · so sánh sắc thái · “nếu là bạn, bạn chọn câu nào?” + gợi ý] → kết. Hợp bài giao tiếp và văn hoá.',
  partsLabel: 'Số tình huống (0 = AI tự chia, 2–3)',
  rules(learn, L, I) {
    const V = learn.V || pickVariety(learn, '');
    return `CẤU TRÚC VIDEO (Studio tự dựng — bạn CHỈ viết nội dung): với mỗi tình huống, Sói hỏi / nói một câu → Cừu đáp theo cách thứ nhất, Sói phản ứng → cùng câu đó, Cừu đáp theo cách thứ hai, Sói phản ứng → so sánh sắc thái → hỏi người học chọn câu nào.

QUY TẮC NỘI DUNG:
- ${countRule(learn, 2, 3, 'TÌNH HUỐNG', 5)} trong "situations": tình huống thật (gọi món, hỏi đường…), mỗi tình huống một quan hệ / nơi chốn khác nhau, liền mạch thành một câu chuyện.
- "setup" = 1 câu ${I.name} (≤ 90 ký tự) nêu rõ đang ở đâu, nói với AI (người lạ, bạn thân, cấp trên…); "cue" = câu Sói nói.
- "polite" và "casual": "say" = câu Cừu đáp, "reply" = câu Sói phản ứng phù hợp với cách đáp đó, "use" = dùng khi nào (bằng ${I.name}, ≤ 45 ký tự). Hai câu "say" cùng một ý nhưng KHÁC sắc thái thật rõ.
- "diff" = khác nhau ở chỗ nào (bằng ${I.name}, ≤ 120 ký tự, không chứa chữ ${L.name}); "best" = "polite" hoặc "casual" (cách hợp với tình huống này — trong cả bài phải có cả hai đáp án khi có từ 2 tình huống); "reason" = vì sao (${I.name}, ≤ 90 ký tự).
${baseRules(learn, L, I, V)}`;
  },
  check: L => `(1) hai cách đáp cùng ý, khác sắc thái thật và đều là ${L.name} tự nhiên? (2) "best" đúng với quan hệ nêu trong "setup"? (3) mọi câu đúng trình độ?`,
  schema(learn, L, I) {
    const way = `{ "say": ${L_SPEC(L, I)}, "reply": ${L_SPEC(L, I)}, "use": "<dùng khi nào>" }`;
    return baseSchema(L, I, `  "situations": [ { "setup": "<tình huống bằng ${I.name}>", "cue": ${L_SPEC(L, I)}, "polite": ${way}, "casual": ${way}, "diff": "<khác nhau>", "best": "<polite | casual>", "reason": "<vì sao>" } ]`);
  },
  clean(raw, K) {
    const { c, line, req, done } = cleanBase(raw, K); let bad = 0;
    const way = w => ({ say: line(w && w.say), reply: line(w && w.reply), use: S(w && w.use) });
    c.situations = arrOf(raw.situations).map(s => ({ setup: S(s && s.setup), cue: line(s && s.cue), polite: way(s && s.polite), casual: way(s && s.casual), diff: S(s && s.diff), best: /casual|than mat/.test(fold(s && s.best)) ? 'casual' : 'polite', reason: S(s && s.reason) }))
      .filter(s => { const ok = s.polite.say.t && s.casual.say.t; if (!ok) bad++; return ok; }).slice(0, 5);
    if (!c.situations.length) throw new Error('Nội dung mẫu 4 phải có mảng "situations" gồm đủ "polite.say" và "casual.say".');
    c.situations.forEach(s => [s.cue, s.polite.say, s.polite.reply, s.casual.say, s.casual.reply].forEach(l => l.t && req(l)));
    if (bad) K.W.push(bad + ' tình huống bị bỏ vì thiếu một trong hai cách đáp.');
    checkMust(raw, K, c.situations.flatMap(s => [s.cue, s.polite.say, s.polite.reply, s.casual.say, s.casual.reply]));
    return done();
  },
  build(c, K) {
    const X = xKit(c, K), { L, I, ui } = K, { U } = X, seed = K.seed || 0;
    X.open();
    X.title(U.branch[0], U.branch[0], U.branch[1]);
    c.situations.forEach((q, i) => {
      const n = i + 1, order = (seed + i) % 2 ? ['casual', 'polite'] : ['polite', 'casual'], tag = U.sit + ' ' + n;
      order.forEach((key, j) => {
        const w = q[key], label = U.way + ' ' + 'AB'[j] + ' · ' + U[key], s = X.duo('Nhánh ' + n + 'AB'[j]), { b } = s; let cur = .4;
        if (j === 0 && q.setup) { const t = s.act('B', q.setup, cur, I); X.pan(b, 'xset', q.setup, I.code, 'sub', 82, 14, 44, cur, t.dur + .2, 50, 80); cur = t.end + .4; }
        if (q.cue.t) { const t = s.act('B', q.cue.r || q.cue.t, cur); s.sub(q.cue, ui.host, cur, t.dur + .2); cur = t.end + .5; }
        const a = s.act('A', w.say.r || w.say.t, cur); b.sfx('pop', cur, .3); s.sub(w.say, K.cast.partner.name, cur, a.dur + .3); cur = a.end + .7;
        if (w.reply.t) { const t = s.act('B', w.reply.r || w.reply.t, cur); s.sub(w.reply, ui.host, cur, t.dur + .3); s.react('B', /vui|cuoi|happy|smile/, cur); cur = t.end; }
        b.dlg('xh', tag + ' · ' + label, I.code, ui.host, { size: 40, color: key === 'polite' ? COL.pt : COL.tr, x: 50, y: 8 }, 0, b.end + .4);
        s.done();
      });
      { // so sánh hai cách
        const h = X.host('So sánh ' + n), { b, ch } = h; let cur = .4;
        cur = b.say(ch, U.compare, 'I', cur).end + .4;
        const at = order.map((key, j) => { const a0 = cur, t = b.say(ch, q[key].say.r || q[key].say.t, 'T', cur); cur = t.end + .3; if (q[key].use) cur = b.say(ch, U.useWhen + ': ' + q[key].use, 'I', cur).end + .5; return { key, j, a0 }; });
        const d0 = cur; if (q.diff) cur = b.say(ch, q.diff, 'I', cur).end + .5;
        const end = cur + .4;
        b.bump(end);
        b.dlg('xh', tag + ' · ' + U.compare, I.code, ui.host, { size: 40, color: COL.head, x: X.left.x, y: 6 }, 0, end + .4);
        at.forEach(({ key, j, a0 }) => {
          const w = q[key], top = 10 + j * 33, d = end + .4 - a0;
          X.pan(b, 'xl' + j, U[key] + (w.use ? ' · ' + w.use : ''), I.code, 'head', top + 2.5, 5, 32, a0, d);
          X.block(b, 'xw' + j, w.say, key === 'polite' ? 'good' : 'tgt', top + 5.8, a0, d, .75);
        });
        if (q.diff) X.pan(b, 'xdiff', q.diff, I.code, 'sub', 86, 17, 42, d0, end + .4 - d0);
        X.close(h, end);
      }
      { // người học chọn
        const h = X.host('Bạn chọn ' + n), { b, ch } = h;
        const t = b.say(ch, U.choose, 'I', .4), th = t.end + .4, as = th + 5;
        b.sfx('tick', th + 2, .35); b.sfx('correct', as - .2, .35);
        const best = q[q.best], r = b.say(ch, U.suggest + ': ' + U[q.best] + '. ' + q.reason, 'I', as), s2 = b.say(ch, best.say.r || best.say.t, 'T', r.end + .3), end = s2.end + .8;
        b.bump(end);
        b.dlg('xh', U.choose, I.code, ui.host, { size: fit(U.choose, 52, 1400), color: COL.head, x: X.left.x, y: 9 }, 0, end + .4);
        order.forEach((key, j) => X.pan(b, 'xo' + j, 'AB'[j] + ' · ' + q[key].say.t, L.code, 'tgt', 25 + j * 17, 14, 66, 0, as));
        for (let k = 0; k < 5; k++) b.dlg('xcd', String(5 - k), 'en', ui.host, { size: 120, color: COL.tr, x: X.left.x, y: 68, p: { anim: 'pop', animd: .25 } }, th + k, .95);
        X.pan(b, 'xbest', U.suggest + ': ' + U[q.best] + (q.reason ? ' — ' + q.reason : ''), I.code, 'pt', 19, 12, 44, as, end + .4 - as);
        X.block(b, 'xbs', best.say, 'good', 40, as, end + .4 - as);
        X.close(h, end);
      }
    });
    X.outroScene();
    return X.scenes;
  },
};

/* ---------- MẪU 5 — Ôn nhanh: flashcard · nghe và chọn · nói trong 5 giây ---------- */
TEMPLATES.mau5 = {
  ...X_BASE, id: 'mau5', name: 'Mẫu 5 — Ôn nhanh (flashcard · nghe chọn · nói trong 5 giây)',
  desc: 'Cho bài ÔN: mở đầu ngắn → ba trò (flashcard, nghe và chọn, nói trong 5 giây; thứ tự đổi theo tập) → kết. Không ghi chú, cảnh ngắn — xen giữa các bài dạy chính.',
  partsLabel: 'Số mục mỗi trò (0 = AI tự chia)',
  rules(learn, L, I) {
    const V = learn.V || pickVariety(learn, '');
    return `CẤU TRÚC VIDEO (Studio tự dựng — bạn CHỈ viết nội dung): video ÔN TẬP nhịp nhanh gồm flashcard, nghe và chọn, thử thách nói trong 5 giây. Không hội thoại, không ghi chú.

QUY TẮC NỘI DUNG:
- "cards": ${countRule(learn, 6, 8, 'flashcard', 12)} — từ / cụm ngắn đáng nhớ nhất (đối tượng L).
- "listen": ${countRule(learn, 3, 4, 'câu nghe', 8)} — "a" = câu ${L.name} sẽ được ĐỌC (đối tượng L, "tr" là đáp án đúng); "wrong" = ĐÚNG 2 nghĩa SAI bằng ${I.name}, gần giống để phải nghe kỹ, khác nghĩa đúng.
- "speak": ${countRule(learn, 3, 4, 'thử thách', 8)} — "q" = yêu cầu bằng ${I.name} (vd "Xin một ly nước"), "a" = câu ${L.name} mẫu nói được trong 5 giây.
- Danh sách từ vựng nhiều hơn số mục thì tăng số flashcard cho đủ.
${baseRules(learn, L, I, V)}`;
  },
  check: L => `(1) mọi câu ${L.name} đúng và đủ ngắn để ôn nhanh? (2) mỗi "listen" có đúng 2 đáp án nhiễu khác nghĩa đúng? (3) mỗi "speak.a" nói kịp trong 5 giây?`,
  schema(learn, L, I) {
    return baseSchema(L, I, `  "cards": [ ${L_SPEC(L, I)} ],
  "listen": [ { "a": ${L_SPEC(L, I)}, "wrong": ["<nghĩa sai 1>", "<nghĩa sai 2>"] } ],
  "speak": [ { "q": "<yêu cầu bằng ${I.name}>", "a": ${L_SPEC(L, I)} } ]`);
  },
  clean(raw, K) {
    const { c, line, req, done } = cleanBase(raw, K);
    c.cards = arrOf(raw.cards).map(line).filter(l => l.t && l.tr).slice(0, 12);
    const rl = arrOf(raw.listen);
    c.listen = rl.map(x => { const a = line(x && x.a); return { a, wrong: [...new Set(arrOf(x && x.wrong).map(S))].filter(w => w && keyOf(w) !== keyOf(a.tr)).slice(0, 2) }; }).filter(x => x.a.t && x.a.tr && x.wrong.length).slice(0, 8);
    c.speak = arrOf(raw.speak).map(x => ({ q: S(x && x.q), a: line(x && x.a) })).filter(x => x.q && x.a.t).slice(0, 8);
    if (!c.cards.length && !c.listen.length && !c.speak.length) throw new Error('Nội dung mẫu 5 phải có "cards", "listen" hoặc "speak".');
    [...c.cards, ...c.listen.map(x => x.a), ...c.speak.map(x => x.a)].forEach(req);
    if (arrOf(raw.cards).length > c.cards.length) K.W.push((arrOf(raw.cards).length - c.cards.length) + ' flashcard bị bỏ (thiếu chữ / nghĩa, hoặc quá 12 thẻ).');
    if (rl.length > c.listen.length) K.W.push((rl.length - c.listen.length) + ' câu “nghe và chọn” bị bỏ (thiếu nghĩa đúng / đáp án nhiễu).');
    c.review.vocab = c.cards;
    checkMust(raw, K, [...c.cards, ...c.listen.map(x => x.a), ...c.speak.map(x => x.a)]);
    return done();
  },
  build(c, K) {
    const X = xKit(c, K), { L, I, ui } = K, { U } = X, seed = K.seed || 0;
    X.open();
    const head = (b, tag, end) => b.dlg('xh', tag, I.code, ui.host, { size: 40, color: COL.head, x: X.left.x, y: 8 }, 0, end);
    const big = (b, key, tx, lang, color, y, size, s0, d) => { const t = wrap(tx, mostlyCJK(tx) ? 14 : 28); b.dlg(key, t, lang, ui.host, { size: fit(t, size, 1400), color, x: X.left.x, y, p: { anim: 'pop', animd: .3 } }, s0, d); };
    const answer = (b, line, s0, d) => X.block(b, 'xa', line, 'good', 56, s0, d);
    const games = {
      cards() {
        if (!c.cards.length) return;
        X.title(U.flash, U.flash, U.speed[1]);
        const back = seed % 2 === 1;   // tập lẻ: cho nghĩa, đoán từ
        c.cards.forEach((card, i) => {
          const h = X.host('Flashcard ' + (i + 1)), { b, ch } = h, tag = U.flash + ' ' + (i + 1) + '/' + c.cards.length;
          let cur = .2;
          if (back) cur = b.say(ch, card.tr, 'I', cur).end; else cur = b.say(ch, card.r || card.t, 'T', cur).end;
          const flip = cur + 2;
          const t = b.say(ch, card.r || card.t, 'T', flip); let e = t.end;
          if (!back) e = b.say(ch, card.tr, 'I', e + .2).end;
          const end = e + .4; b.bump(end); head(b, tag, end + .4);
          b.sfx('pop', flip, .3);
          big(b, 'xf', back ? card.tr : card.t, back ? I.code : L.code, back ? COL.tr : COL.tgt, 27, 120, 0, end + .4);
          b.dlg('xq', back ? U.sayIt : U.meaning, I.code, ui.host, { size: 46, color: COL.pt, x: X.left.x, y: 58 }, 0, flip);
          answer(b, back ? { ...card, tr: '' } : card, flip, end + .4 - flip);
          X.close(h, end);
        });
      },
      listen() {
        if (!c.listen.length) return;
        X.title(U.listen, U.listen, U.speed[1]);
        c.listen.forEach((q, i) => {
          const h = X.host('Nghe chọn ' + (i + 1)), { b, ch } = h, tx = q.a.r || q.a.t;
          const good = (seed + i) % (q.wrong.length + 1), opts = [...q.wrong]; opts.splice(good, 0, q.a.tr);
          const p = b.say(ch, U.pick, 'I', .2), t1 = b.say(ch, tx, 'T', p.end + .3), t2 = b.say(ch, tx, 'T', t1.end + .8, .85), th = t2.end + .3, as = th + 3;
          b.sfx('tick', th, .35); b.sfx('correct', as - .2, .35);
          const t3 = b.say(ch, tx, 'T', as + .2), end = t3.end + .8; b.bump(end);
          head(b, U.listen + ' ' + (i + 1) + '/' + c.listen.length, end + .4);
          opts.forEach((o, k) => {
            const y = 20 + k * 11, label = (k + 1) + ' · ' + o;
            X.pan(b, 'xo' + k, label, I.code, 'sub', y, 9.5, 48, t1.start, as - t1.start);
            X.pan(b, 'xo' + k, k === good ? '✓ ' + label : label, I.code, k === good ? 'good' : 'sub', y, 9.5, 48, as, end + .4 - as);
          });
          answer(b, { ...q.a, tr: '' }, as, end + .4 - as);
          X.close(h, end);
        });
      },
      speak() {
        if (!c.speak.length) return;
        X.title(U.speak, U.speak, U.speed[1]);
        c.speak.forEach((q, i) => {
          const h = X.host('Nói nhanh ' + (i + 1)), { b, ch } = h;
          const t = b.say(ch, q.q, 'I', .2), th = t.end + .4, as = th + 5;
          b.sfx('pop', th, .35); b.sfx('tick', th + 2, .35); b.sfx('correct', as - .2, .35);
          const a = b.say(ch, q.a.r || q.a.t, 'T', as), end = a.end + 1; b.bump(end);
          head(b, U.speak + ' ' + (i + 1) + '/' + c.speak.length, end + .4);
          big(b, 'xq', q.q, I.code, COL.tgt, 26, 80, 0, end + .4);
          b.dlg('xg', U.go, I.code, ui.host, { size: 46, color: COL.pt, x: X.left.x, y: 50 }, th, 5);
          for (let k = 0; k < 5; k++) b.dlg('xcd', String(5 - k), 'en', ui.host, { size: 150, color: COL.tr, x: X.left.x, y: 68, p: { anim: 'pop', animd: .25 } }, th + k, .95);
          answer(b, q.a, as, end + .4 - as);
          X.close(h, end);
        });
      },
    };
    const names = ['cards', 'listen', 'speak'];
    names.forEach((_, i) => games[names[(i + seed) % 3]]());
    X.outroScene();
    return X.scenes;
  },
};

/* ---- Đa dạng hóa theo số tập: giao diện chữ · cảnh mở đầu · ảnh đúng từ đang dạy ---- */
const SKINS = [   // [font, chữ gốc, phiên âm, nghĩa, tiêu đề, ghi chú]
  null,
  ['Roboto', '#fff6e5', '#ffc2a1', '#a8f0e0', '#ff9f80', '#ffe08a'],
  ['Montserrat', '#f2fbff', '#b7f46e', '#ffc1e3', '#7fd8ff', '#ffd166'],
  ['Georgia', '#fffdf5', '#d7c4ff', '#ffd27f', '#9be7b0', '#ffb3b3'],
];
function diversify(scenes, c, K, learn) {
  const ep = K.seed || 0, skin = SKINS[ep % SKINS.length];
  if (skin) {
    const map = new Map([COL.tgt, COL.rom, COL.tr, COL.head, COL.pt].map((v, i) => [v, skin[i + 1]]));
    for (const s of scenes) for (const t of s.tracks) for (const it of t.items) if (it.type === 'dlg') { it.color = map.get(it.color) || it.color; it.font = skin[0]; }
  }
  const h = scenes.findIndex(s => s.name.includes('Hook')), o = scenes.findIndex(s => s.name.includes('Mở đầu'));
  if (h >= 0 && o > h) {
    if (ep % 3 === 1) scenes.splice(h, 0, ...scenes.splice(o, 1));   // chào trước
    else if (ep % 3 === 2) scenes.splice(h, 1);                      // vào thẳng bài
  }
  const key = s => fold(String(s || '').replace(/\.(png|jpe?g|webp|gif)$/i, '').replace(/[。．.!?！？]/g, ''));
  const words = [], walk = o => { if (!o || typeof o !== 'object') return; if (typeof o.t === 'string' && o.t && o.tr) words.push(o); Object.values(o).forEach(walk); };
  walk(c);
  const pics = words.map(v => ({ v, m: (learn.images || []).find(m => [key(v.t), key(v.tr)].includes(key(m.name))) })).filter(x => x.m);
  for (const s of scenes) {
    const items = [];
    for (const it of s.tracks.flatMap(t => t.items).filter(x => x.type === 'tts').sort((a, b) => a.start - b.start)) {
      const p = pics.find(x => it.text.includes(x.v.r || x.v.t) || it.text.includes(x.v.t));
      if (!p) continue;
      const last = items[items.length - 1], start = last ? Math.max(it.start, r2(last.start + last.dur)) : it.start, dur = r2(Math.min(s.duration, it.start + it.dur + .8) - start);
      if (dur > .4) items.push({ id: K.uid(), type: 'img', media: p.m.id, name: p.m.name, w: 18, x: 84, y: 28, rot: 0, opacity: 1, rx: 0, ry: 0, zi: 1, sx: 1, sy: 1, lock: true, start, dur });
    }
    if (items.length) s.tracks.push({ id: K.uid(), key: 'img', items });
  }
  return scenes;
}

/* ---------- MẪU 6 — Câu chuyện trải nghiệm: một nhân vật đi qua nhiều địa điểm ---------- */
const MOOD = { happy: /vui|cuoi|happy|smile/, surprised: /ngac nhien|bat ngo|surprise|wow/, sad: /buon|lo lang|sad|worr/, nod: /gat|dong y|nod/ };
/* Giọng cho người đối thoại: [giọng nền (0 = nữ, 1 = nam), cao độ, tốc độ]. Nhân vật chính giữ giọng nữ gốc (1, 1).
   Edge đổi cao độ theo Hz: (cao độ − 1) × 100, nên các mức cách nhau đủ xa để nghe ra. */
const NPC_VOICES = { f: [[0, .8, .94], [0, 1.25, 1.05], [0, .9, 1.06]], m: [[1, 1, 1], [1, 1.22, 1.05], [1, .8, .93]] };
/* Diễn xuất mẫu 6: đi vào / đi ra bằng keyframe vị trí. Nếu clip “đi bộ” của bạn TỰ dịch chuyển (nhân vật đi quá xa) → đặt WALK_DIST = 0. */
const WALK_DIST = 1.7, WALK_SEC = 1.8;
function walkKf(K, ch, keys) {   // keys: [[giây, x, góc quay]]
  const kf = f => keys.map(([t, x, rot]) => ({ id: K.uid(), t: r2(t), v: f(x, rot), e: 'lin' }));
  ch.kf = { pos: kf(x => [r2(x), ch.y, ch.z]), rot: kf((x, rot) => [0, rot, 0]) };
}
/* Lấp idle / nói chuyện vào những chỗ KHÔNG có động tác cố định (đi, chào, vẫy). */
function fillAround(K, T, b, ch, talk, windows, acts) {
  const base = { clips: [] };
  K.loopClips(b, base, T.idle, talk, windows);
  b.later(() => {
    base.clips.forEach(c => {
      let from = c.start;
      const end = c.start + c.dur, add = to => { if (to - from > .05) ch.clips.push({ ...c, id: K.uid(), start: r2(from), dur: r2(to - from) }); };
      acts.forEach(a => { if (a.start < end && a.start + a.dur > from) { add(a.start); from = Math.max(from, a.start + a.dur); } });
      add(end);
    });
    ch.clips.push(...acts.map(a => ({ id: K.uid(), ...a })));
    ch.clips.sort((x, y) => x.start - y.start);
  });
}
/* Mẫu 6: biểu cảm theo tên. Câu không có "mood" thì đoán qua dấu câu / lời dịch, rồi mới xoay vòng. */
const M6_EX = { happy: /vui|cuoi|happy|smile|joy|hanh phuc/, laugh: /cuoi lon|cuoi to|haha|laugh|phan khich/, surprised: /ngac nhien|bat ngo|sung sot|surprise|wow/,
  sad: /buon|khoc|sad/, worried: /lo lang|lo au|boi roi|hoang|worr/, think: /suy nghi|thac mac|phan van|to mo|think/, shy: /ngai|xau ho|do mat|shy/,
  angry: /tuc gian|gian du|kho chiu|angry/, nod: /gat|dong y|nod/, wink: /nhay mat|wink/, calm: /binh thuong|tu nhien|neutral/ };
function m6Guess(l) {
  const t = fold(l.tr || ''), x = String(l.t || '');
  if (/xin loi|sorry/.test(t)) return 'shy';
  if (/cam on|thank|tuyet|ngon|great|delicious/.test(t)) return 'happy';
  if (/khong (co|duoc|thay)|het roi|quen|mat roi|lost|forgot/.test(t)) return 'worried';
  if (/[?？]\s*$/.test(x)) return 'think';
  if (/[!！]\s*$/.test(x)) return 'surprised';
  return '';
}
function m6Face(K, b, ch, ent, wants, i, start, dur, sync) {
  const list = (ent && ent.exprs) || [];
  for (const w of wants) {
    const hit = list.filter(e => M6_EX[w] && M6_EX[w].test(fold(e.name)));
    if (hit.length) { b.put('ex' + ch.id, { id: K.uid(), type: 'expr', ch: ch.id, expr: hit[i % hit.length].id, amt: 1, sync, rest: 0, mamp: .5, blink: true, start: r2(start), dur: r2(dur) }, false); K.stats.expr++; return true; }
  }
  // Tên biểu cảm không khớp từ khóa nào → vẫn gắn, xoay vòng và tránh mặt buồn / giận / lo.
  const calm = list.filter(e => ![M6_EX.sad, M6_EX.angry, M6_EX.worried].some(re => re.test(fold(e.name))));
  const any = calm.length ? calm : list;
  return m6Set(K, b, ch, any[i % (any.length || 1)], start, dur, sync);
}
/* Mẫu 6: cắt máy theo từng câu. Cỡ cảnh tự động (Studio tính khung theo chiều cao nhân vật nên không cắt đầu); cảnh hai người được lùi máy đủ rộng theo tỉ lệ khung. */
const M6_ANGLES = [['medium', 0, 0], ['close', 22, 0], ['medium', -28, 4], ['close', 0, -6], ['medium', 34, 8], ['close', -20, 0]];
function m6DirRules(learn) {
  const D = learn.dir; if (!D) return '';
  const list = a => (a && a.length ? a.map(x => JSON.stringify(x)).join(', ') : '(không có — bỏ trống)');
  return `\n\nĐẠO DIỄN: bạn chỉ đạo thêm ở NHỮNG CÂU QUAN TRỌNG (khoảng 1/3 số câu: mở cảnh, trở ngại, bất ngờ, giải quyết, chia tay); câu khác không ghi, Studio tự lo. Mỗi trường đều tuỳ chọn, thêm vào đối tượng câu trong "lines":
- "cam": { "shot": "wide" | "medium" | "close" | "xclose" | "two" (cả hai người), "yaw": -60..60 (góc ngang, 0 = chính diện), "pitch": -15..25 (dương = nhìn từ trên), "move": "none" | "push" | "pull" | "truckL" | "truckR" | "orbL" | "orbR" }. Máy quay người đang nói. Đổi cỡ cảnh theo cảm xúc; "xclose" tối đa một lần mỗi cảnh.
- "face" (nét mặt người nói) và "react" (nét mặt người nghe): CHỈ chọn đúng tên trong: ${list(D.exprs)}.
- "act" (cử chỉ người nói): CHỈ chọn đúng tên trong: ${list(D.clips)}.`;
}
/* Chỉ đạo của AI cho một câu; thiếu / sai thì trả null để dùng cách chọn tự động. */
const m6Named = (list, name) => (name && (list || []).find(x => fold(x.name) === fold(name))) || null;
const m6Num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
function m6Cam(c) {
  if (!c || !['wide', 'medium', 'close', 'xclose', 'two'].includes(c.shot)) return null;
  return { shot: c.shot, yaw: m6Num(c.yaw, -60, 60), pit: m6Num(c.pitch, -15, 25), mv: ['none', 'push', 'pull', 'truckL', 'truckR', 'orbL', 'orbR'].includes(c.move) ? c.move : undefined };
}
function m6Set(K, b, ch, m, start, dur, sync) {
  if (!m) return false;
  b.put('ex' + ch.id, { id: K.uid(), type: 'expr', ch: ch.id, expr: m.id, amt: 1, sync, rest: 0, mamp: .5, blink: true, start: r2(start), dur: r2(dur) }, false); K.stats.expr++; return true;
}
function m6Camera(K, b, shots, A, st) {
  b.later(total => {
    shots.forEach((q, i) => {
      const end = i + 1 < shots.length ? shots[i + 1].start : total;
      if (end - q.start < .1) return;
      const c = { ...(K.CAMD || {}), id: K.uid(), type: 'cam', target: (q.ch || A).id, shot: q.shot, fov: 35, yaw: q.yaw || 0, pit: q.pit || 0, hgt: 0, pin: 0, follow: q.two ? 0 : 1,
        mv: q.mv || (q.shot === 'wide' ? 'none' : 'push'), mva: .15, fxk: 'handheld', fxi: .25, tin: 0, tout: 0, start: r2(q.start), dur: r2(end - q.start) };
      if (q.two) {
        const mid = (st.A.x + st.B.x) / 2, z = (A.z + q.two.z) / 2, th = Math.tan(35 * Math.PI / 360);
        const d = Math.max(3.8, (Math.abs(st.A.x - st.B.x) / 2 + .9) / (th * (K.asp || 16 / 9)));
        Object.assign(c, { shot: 'free', fp: [r2(mid), 1.3, r2(z + d)], fa: [r2(mid), .9, r2(z)], ffov: 35, mv: 'none' });
      }
      b.put('cam', c, false);
    });
  });
}
TEMPLATES.mau6 = {
  id: 'mau6', story: true, full: false, name: 'Mẫu 6 — Câu chuyện trải nghiệm (nhiều địa điểm)',
  desc: 'Chỉ cần nhập chủ đề. Một câu chuyện liền mạch 8–12 cảnh, mỗi cảnh một địa điểm và một người đối thoại, kết bằng lời tự sự của nhân vật chính.',
  roles: { host: 'Nhân vật chính', partner: 'Người đối thoại đầu tiên' }, cast: { host: [], partner: [] },
  partsLabel: 'Số cảnh (0 = AI tự chia, 8–12)',
  rules(learn, L, I) {
    return `CẤU TRÚC VIDEO: một câu chuyện liền mạch như video luyện nghe “Ngày đầu tiên ở Tokyo”. MỘT nhân vật chính đi qua nhiều địa điểm theo trình tự thời gian, vào bài là hội thoại ngay (không giảng bài, không câu đố).
- ${countRule(learn, 8, 12, 'CẢNH', 14)} trong "scenes". Cảnh cuối: nhân vật chính một mình nghỉ ngơi, tự nói cảm nghĩ, nhắc lại vài việc trong ngày ("who": "", chỉ có s = "A").
- Mỗi cảnh còn lại: MỘT địa điểm cụ thể, MỘT người đối thoại (B), 10–16 câu: mở lời tự nhiên → hỏi / làm việc cần làm → một trở ngại hoặc bất ngờ nhỏ → giải quyết → cảm ơn và nói rõ sẽ đi đâu tiếp.
- Chi tiết cụ thể, đúng văn hoá nơi đó (giá tiền, giờ, số sân ga, tên món, cách làm). Gài 3 chi tiết ở cảnh trước rồi nhắc lại ở cảnh sau (lời dặn, món đồ, lời hẹn).
- "s": "A" = nhân vật chính, "B" = người đối thoại. Câu ngắn, đúng trình độ, lặp lại mẫu câu hữu ích một cách tự nhiên.
- "who" = vai của B bằng ${I.name}; người quay lại lần sau phải ghi y hệt. "sex" = giới tính của B: "f" (nữ) | "m" (nam). "place" = tên địa điểm bằng ${I.name}. "bg" = 2–3 từ khoá tìm ảnh nền (tiếng Việt và tiếng Anh, vd ["nhà ga","station"]). "mood" (ghi cho hầu hết các câu, đổi theo diễn biến): happy | laugh | surprised | sad | worried | think | shy | angry | nod.` + m6DirRules(learn);
  },
  check: L => `(1) các cảnh nối nhau hợp lý theo thời gian? (2) mỗi cảnh 10–16 câu (trừ cảnh cuối) và không cảnh nào lặp khuôn? (3) mọi "t" 100% ${L.name}, đúng trình độ?`,
  schema(learn, L, I) {
    const x = L_SPEC(L, I).replace('{', '{ "s": "A", "mood": "",');
    return `{ "title": "<tên bài, bằng ${I.name}>", "scenes": [ { "place": "…", "bg": ["…"], "who": "…", "sex": "f", "lines": [ ${x} ] } ], "meta": { "titles": ["…"], "description": "…", "tags": ["…"] } }`;
  },
  clean(raw, K) {
    const { c, req, done } = cleanBase(raw, K);
    c.scenes = arrOf(raw.scenes).map(sc => ({ place: S(sc && sc.place), who: S(sc && sc.who), sex: sc && (sc.sex === 'f' || sc.sex === 'm') ? sc.sex : '', bg: arrOf(sc && sc.bg).map(S).filter(Boolean),
      lines: arrOf(sc && sc.lines).map(l => ({ ...req(l), s: l && l.s === 'B' ? 'B' : 'A', mood: S(l && l.mood), face: S(l && l.face), react: S(l && l.react), act: S(l && l.act), cam: (l && l.cam) || null })).filter(l => l.t) })).filter(sc => sc.lines.length);
    if (!c.scenes.length) throw new Error('Kịch bản cần có "scenes", mỗi cảnh có "lines".');
    return done();
  },
  build(c, K) {
    const T = stageTools(c, K), { L, I, learn, cast } = K, H = cast.host, cat = K.cat;
    const picked = (learn.pool || []).map(id => cat.chars.find(x => x.id === id)).filter(Boolean);
    const others = [cast.partner, ...(picked.length ? picked : cat.chars)].filter((x, i, a) => x && x !== H && a.indexOf(x) === i);
    const roles = new Map(), voices = new Map(), used = { f: 0, m: 0 }, missing = [];
    c.scenes.forEach((s, n) => {
      const two = s.lines.some(l => l.s === 'B'), key = fold(s.who || s.place);
      if (two && !roles.has(key)) roles.set(key, others[roles.size % (others.length || 1)] || H);
      const npc = two ? roles.get(key) : null;
      if (two && !voices.has(key)) {   // mỗi vai một giọng riêng; vai quay lại giữ nguyên giọng
        const g = s.sex || (used.m <= used.f ? 'm' : 'f');
        voices.set(key, NPC_VOICES[g][used[g]++ % NPC_VOICES[g].length]);
      }
      const bg = (cat.bgs || []).find(b => s.bg.some(k => fold(b.name).includes(fold(k))));
      if (!bg) missing.push(s.bg[0] || s.place);
      const st = bg ? { ...T.X.dialog, bgt: 'img', bgm: bg.id, env: null, props: [] } : T.X.dialog;
      const A = K.char(H, st.A), B = npc && K.char(npc, st.B), b = K.scene('Hội thoại ' + (n + 1) + ' · ' + s.place, st, B ? [A, B] : [A]);
      const wave = K.clip(['vay-tay', 'vẫy tay', 'vay tay', 'wave']), walk = T.clips.walk, bow = T.clips.bow;
      const act = (list, m, start, dur, loop = false) => { if (m && dur > .05) list.push({ clip: m.id, start: r2(start), dur: r2(dur), loop }); };
      const acts = { A: [], B: [] }, last = n === c.scenes.length - 1;
      // Cứ 3 cảnh thì 1 cảnh người đối thoại bước tới, còn lại nhân vật chính bước vào.
      const comer = walk ? (B && n % 3 === 1 ? 'B' : 'A') : '';
      if (comer) act(acts[comer], walk, 0, WALK_SEC, true);
      const win = { A: [], B: [] }; let cur = comer ? WALK_SEC + .3 : .6;
      const pair = () => ({ start: 0, shot: 'wide', two: B });
      const shots = [comer ? { start: 0, ch: comer === 'B' ? B : A, shot: 'wide' } : B ? pair() : { start: 0, ch: A, shot: 'wide' }];
      if (wave) { const w = comer === 'B' ? 'B' : 'A'; act(acts[w], wave, cur, Math.min(wave.dur, 2)); }
      s.lines.forEach((l, i) => {
        const who = l.s === 'B' && B ? 'B' : 'A', ch = who === 'A' ? A : B, ent = who === 'A' ? H : npc, tx = l.r || l.t, d = K.est(tx, L);
        const [vi, pitch, rate] = who === 'A' ? [0, 1, 1] : voices.get(key);
        b.tts(ch, tx, L.code, L.voices[vi] || L.voices[0], cur, d, { pitch, rate });
        b.stack(l, cur, d, who, { x: 50, ys: BOT, sizes: [66, 46, 46], maxW: 1700 });
        const mood = M6_EX[l.mood] ? l.mood : m6Guess(l);
        if (!m6Set(K, b, ch, m6Named(ent && ent.exprs, l.face), cur, d + .2, true) && !m6Face(K, b, ch, ent, [mood, ['happy', 'calm', 'think'][(i + n) % 3], 'calm'], i, cur, d + .2, true)) K.expr(ch, ent, MAU1_EXPR[who][win[who].length ? 'rest' : 'first'], cur, d + .2);
        const lis = who === 'A' ? B : A, lent = who === 'A' ? npc : H;
        if (lis && d > .8 && !m6Set(K, b, lis, m6Named(lent && lent.exprs, l.react), cur + .35, d - .35, false)) m6Face(K, b, lis, lent, [{ surprised: 'surprised', sad: 'worried', worried: 'worried', laugh: 'happy', happy: 'happy' }[mood] || ['nod', 'think', 'happy'][(i + n) % 3], 'calm'], i, cur + .35, d - .35, false);
        const [shot, yaw, pit] = M6_ANGLES[(i + n * 2) % M6_ANGLES.length], at = Math.max(0, cur - .15);
        const q = B && i % 5 === 4 ? { ...pair(), start: at } : { start: at, ch, shot, pit, yaw: who === 'A' ? yaw : -yaw };
        const dc = m6Cam(l.cam);
        const want = !dc ? q : dc.shot === 'two' ? (B ? { ...pair(), start: at } : q) : { start: at, ch, shot: dc.shot, yaw: dc.yaw, pit: dc.pit, mv: dc.mv };
        // Mỗi câu thoại một clip camera. Cảnh không có người bước vào: clip của câu đầu thay luôn khung mở cảnh.
        if (i === 0 && !comer) shots[0] = { ...want, start: 0 };
        else shots.push(want);
        const gest = m6Named(cat.anims, l.act);
        if (gest) { const dur = Math.min(gest.dur || 2, d + .4); if (!acts[who].some(a => a.start < cur + dur && a.start + a.dur > cur)) act(acts[who], gest, cur, dur); }
                win[who].push([cur, cur + d]); cur += d + .5;
      });
      b.sfx('whoosh', 0, .25);
      b.dlg('lbl', s.place, I.code, K.ui.host, { size: 40, color: COL.head, x: 50, y: 8 }, 0, 3);
      // Kết cảnh: người đối thoại cúi chào, nhân vật chính đi sang địa điểm tiếp theo.
      const bowDur = bow ? Math.min(bow.dur, 1.8) : 0, leave = walk && !last ? cur + bowDur : null;
      if (B && !last) act(acts.B, bow, cur, bowDur);
      if (leave !== null) { act(acts.A, walk, leave, WALK_SEC, true); b.bump(leave + WALK_SEC); }
      else b.bump(cur + bowDur);
      if (leave !== null) shots.push({ start: cur, ch: A, shot: 'wide' });
      else if (B) shots.push({ ...pair(), start: cur });
      m6Camera(K, b, shots, A, st);
      // Đường đi: vào từ mép khung (A từ trái, B từ phải), ra về phía bên phải.
      const move = (ch, side, at, comes, goes) => {
        const off = at.x + side * WALK_DIST, keys = [];
        if (comes) keys.push([0, off, -side * 90], [WALK_SEC - .25, at.x, -side * 90], [WALK_SEC, at.x, at.rot]);
        if (goes !== null) keys.push([goes, at.x, at.rot], [goes + .25, at.x, 90], [goes + WALK_SEC, at.x + 4, 90]);
        if (keys.length) walkKf(K, ch, keys);
      };
      move(A, -1, st.A, comer === 'A', leave);
      if (B) move(B, 1, st.B, comer === 'B', null);
      fillAround(K, T, b, A, [T.clips.soft || T.talk, T.talk, T.clips.nod], win.A, acts.A);
      if (B) fillAround(K, T, b, B, [T.talk, T.clips.soft || T.talk, T.clips.nod], win.B, acts.B);
      T.scenes.push(b.finish(.8));
    });
    [H, ...new Set(roles.values())].forEach(x => { if (x && ((x.exprs) || []).length < 3) K.W.push('Nhân vật “' + x.name + '” có dưới 3 biểu cảm nên nét mặt ít thay đổi — thêm biểu cảm trong skin (vui, buồn, ngạc nhiên, suy nghĩ, ngại, lo lắng).'); });
    if (missing.length) K.W.push('Chưa có ảnh nền cho: ' + [...new Set(missing)].join(', ') + ' — thêm nền vào thư viện, đặt tên có từ khoá này rồi tạo lại.');
    return T.scenes;
  },
};

/* ---------- MẪU 7 — Hoà trộn: mỗi lần bốc ngẫu nhiên các khối của mẫu 1–6 rồi xáo thứ tự ---------- */
const rand = n => Math.floor(Math.random() * n);
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = rand(i + 1); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const MIX_CORE = ['parts', 'errors', 'situations', 'scenes'];                  // khối dạy chính
const MIX_SIDE = ['cards', 'listen', 'speak', 'extra', 'review'];             // khối luyện / điểm nhấn
/* count = 0 → 3–5 khối (1–2 khối chính); có số → đúng số khối đó (2–9) */
function mixPick(count) {
  const n = count > 0 ? Math.max(2, Math.min(9, Math.round(count))) : 3 + rand(3);
  const core = shuffle(MIX_CORE), side = shuffle(MIX_SIDE), nCore = Math.min(core.length, Math.max(n - side.length, 1 + rand(2)));
  return shuffle([...core.slice(0, nCore), ...side.slice(0, n - nCore)]);
}
const MIX_SPEC = (L, I) => {
  const l = L_SPEC(L, I), way = `{ "say": ${l}, "reply": ${l}, "use": "<dùng khi nào, ${I.name}>" }`, line = l.replace('{', '{ "s": "A", "mood": "",');
  return {
    parts: [`"parts": 2 PHẦN hội thoại cùng một câu chuyện. Mỗi phần: "title" (đối tượng L), "dialogue" 4 hoặc 6 câu luân phiên A rồi B, "notes" ĐÚNG 2 ghi chú. Mỗi ghi chú: "phrase" lấy từ hội thoại; "words" tách phrase thành 2–7 từ đúng thứ tự, ghép lại đủ cả câu; "blocks" 2–3 khối lời giảng, "say" gồm { "i": lời ${I.name} } và { "t": chữ ${L.name}, "rom" }, không viết chữ ${L.name} trong "i"; "point" ≤ 60 ký tự hoặc "".`,
      `"parts": [ { "title": ${l}, "dialogue": [ ${l} ], "notes": [ { "phrase": ${l}, "words": [ ${l} ], "blocks": [ { "say": [ { "i": "…" }, { "t": "…", "rom": "" } ], "point": "" } ] } ] } ]`],
    errors: [`"errors": 3 lỗi người nói ${I.name} hay mắc. "cue" = câu người dạy nói; "wrong" = câu đáp SAI đúng một chỗ ("tr" = ý muốn nói); "right" = câu đã sửa; "key" = chỗ sai → chỗ đúng (≤ 30 ký tự); "why" = lý do bằng ${I.name}, không chứa chữ ${L.name}.`,
      `"errors": [ { "cue": ${l}, "wrong": ${l}, "right": ${l}, "key": "…", "why": "…" } ]`],
    situations: [`"situations": 2 tình huống, mỗi tình huống có hai cách đáp "polite" và "casual" cùng ý khác sắc thái; "setup" ≤ 90 ký tự ${I.name}; "diff" = khác nhau chỗ nào; "best" = "polite" hoặc "casual"; "reason" = vì sao.`,
      `"situations": [ { "setup": "…", "cue": ${l}, "polite": ${way}, "casual": ${way}, "diff": "…", "best": "polite", "reason": "…" } ]`],
    scenes: [`"scenes": 3 cảnh truyện ngắn theo trình tự thời gian, mỗi cảnh một địa điểm. "s": "A" = nhân vật chính, "B" = người đối thoại; 6–10 câu mỗi cảnh, có một trở ngại nhỏ; "place", "who" bằng ${I.name}; "bg" = 2–3 từ khoá ảnh nền (Việt và Anh); "mood" = happy | surprised | sad | nod | "".`,
      `"scenes": [ { "place": "…", "bg": ["…"], "who": "…", "lines": [ ${line} ] } ]`],
    cards: [`"cards": 5–6 flashcard (từ / cụm ngắn, có "tr").`, `"cards": [ ${l} ]`],
    listen: [`"listen": 3 câu nghe và chọn; "a" = câu được đọc, "wrong" = ĐÚNG 2 nghĩa sai gần giống bằng ${I.name}.`, `"listen": [ { "a": ${l}, "wrong": ["…", "…"] } ]`],
    speak: [`"speak": 3 thử thách nói trong 5 giây; "q" = yêu cầu bằng ${I.name}, "a" = câu mẫu.`, `"speak": [ { "q": "…", "a": ${l} } ]`],
    extra: [`"extra": MỘT điểm nhấn: "kind" = "pitfall" (a = hay nói sai, b = đúng) hoặc "nuance" (a = thân mật, b = lịch sự); "intro", "why" bằng ${I.name}.`,
      `"extra": { "kind": "pitfall", "intro": "…", "a": ${l}, "b": ${l}, "why": "…" }`],
    review: [`"review": "vocab" 6–9 từ, "phrases" 3–5 câu, "quiz" 3 câu ("q" bằng ${I.name}, "a" đối tượng L), chỉ dùng nội dung đã có trong bài.`,
      `"review": { "vocab": [ ${l} ], "phrases": [ ${l} ], "quiz": [ { "q": "…", "a": ${l} } ] }`],
  };
};

TEMPLATES.mau7 = {
  ...X_BASE, id: 'mau7', mix: true, name: 'Mẫu 7 — Hoà trộn ngẫu nhiên (tổng hợp mẫu 1–6)',
  desc: 'Mỗi lần tạo: bốc ngẫu nhiên vài khối (hội thoại + ghi chú · nghe thử / nói theo · sửa lỗi · phân nhánh · truyện · flashcard · nghe chọn · nói 5 giây · điểm nhấn · ôn tập) và xáo thứ tự. Muốn đổi khối thì tạo prompt mới; cùng JSON mà dựng lại thì thứ tự và kiểu hội thoại đổi.',
  partsLabel: 'Số khối (0 = ngẫu nhiên 3–5)',
  rules(learn, L, I) {
    const V = learn.V || pickVariety(learn, ''), spec = MIX_SPEC(L, I);
    learn.mixMods = mixPick(+learn.parts || 0);
    return `CẤU TRÚC VIDEO (Studio tự dựng và tự xáo thứ tự — bạn CHỈ viết nội dung): hook → mở đầu → chủ đề → các khối dưới đây → kết.
Video hôm nay CHỈ gồm các khối sau (viết đủ, không thêm khối khác). Mỗi khối phải hiểu được dù đứng trước hay sau khối khác, và cùng xoay quanh một chủ đề:
${learn.mixMods.map(m => '- ' + spec[m][0]).join('\n')}
- Không nói "như ở phần trước", "cuối bài" trong lời giảng vì thứ tự sẽ bị xáo. Không lặp lại cùng một câu ví dụ giữa các khối (trừ khối ôn tập).
${baseRules(learn, L, I, V)}`;
  },
  check: L => `(1) đủ đúng các khối được yêu cầu? (2) mọi câu ${L.name} đúng và đúng trình độ? (3) các khối không lặp nội dung của nhau?`,
  schema(learn, L, I) {
    const spec = MIX_SPEC(L, I), mods = learn.mixMods || mixPick(+learn.parts || 0);
    return baseSchema(L, I, mods.map(m => '  ' + spec[m][1]).join(',\n'));
  },
  clean(raw, K) {
    const { c, line, done } = cleanBase(raw, K), r = { ...raw, must: [] }, has = k => arrOf(raw[k]).length > 0;
    const run = (id, keys) => { const x = TEMPLATES[id].clean(r, K); keys.forEach(k => { c[k] = x[k]; }); };
    c.parts = []; c.errors = []; c.situations = []; c.scenes = []; c.cards = []; c.listen = []; c.speak = []; c.extra = null;
    if (has('errors')) run('mau3', ['errors']);
    if (has('situations')) run('mau4', ['situations']);
    if (has('scenes')) run('mau6', ['scenes']);
    if (has('cards') || has('listen') || has('speak')) run('mau5', ['cards', 'listen', 'speak']);
    const rv = raw.review || {}, lines = v => arrOf(v).map(line).filter(l => l.t);
    c.review = { vocab: lines(rv.vocab), phrases: lines(rv.phrases), quiz: arrOf(rv.quiz).map(q => ({ q: S(q && q.q), a: line(q && q.a) })).filter(q => q.q && q.a.t) };
    if (has('parts')) {
      const n = K.W.length, x = TEMPLATES.mau1.clean(r, K);
      c.parts = x.parts;
      K.W.splice(n, K.W.length - n, ...K.W.slice(n).filter(w => !w.includes('“extra”')));
    }
    const ex = raw.extra;
    if (ex) { const e = { kind: /nuance/.test(fold(ex.kind)) ? 'nuance' : 'pitfall', intro: S(ex.intro), a: line(ex.a), b: line(ex.b), why: S(ex.why) }; if (e.a.t && e.b.t) c.extra = e; }
    if (![c.parts, c.errors, c.situations, c.scenes, c.cards, c.listen, c.speak, c.review.vocab, c.review.quiz].some(a => a.length) && !c.extra)
      throw new Error('Nội dung mẫu 7 chưa có khối nào (parts / errors / situations / scenes / cards / listen / speak / extra / review).');
    const said = [];
    const walk = o => { if (!o || typeof o !== 'object') return; if (o.wrong && o.right) { walk(o.cue); walk(o.right); return; } if (typeof o.t === 'string') said.push(o); Object.values(o).forEach(walk); };
    walk([c.parts.map(p => p.dialogue), c.errors, c.situations, c.scenes, c.cards, c.listen, c.speak]);
    checkMust(raw, K, said);
    done();
    K.W.splice(0, K.W.length, ...new Set(K.W));
    return c;
  },
  build(c, K) {
    const T = stageTools(c, K), base = K.learn, seed = K.seed;
    const none = { parts: [], errors: [], situations: [], scenes: [], cards: [], listen: [], speak: [], extra: null, review: { vocab: [], phrases: [], quiz: [] } };
    const unit = (id, data, extra = {}) => ({ id, data: { ...c, ...none, ...data }, ...extra });
    const core = [
      ...c.parts.map(p => unit(Math.random() < .5 ? 'mau1' : 'mau2', { parts: [p] }, { part: true })),
      ...(c.errors.length ? [unit('mau3', { errors: c.errors })] : []),
      ...(c.situations.length ? [unit('mau4', { situations: c.situations })] : []),
      ...(c.scenes.length ? [unit('mau6', { scenes: c.scenes })] : []),
    ];
    const side = [
      ...['cards', 'listen', 'speak'].filter(k => c[k].length).map(k => unit('mau5', { [k]: c[k] })),
      ...(c.extra ? [unit('mau1', { extra: c.extra })] : []),
    ];
    let list = shuffle([...core, ...side]);
    const first = list.findIndex(u => core.includes(u));                 // luôn mở bằng một khối dạy chính
    if (first > 0) list.unshift(...list.splice(first, 1));
    const parts = core.filter(u => u.part); let pi = 0;                  // các phần hội thoại giữ đúng thứ tự câu chuyện
    list = list.map(u => (u.part ? parts[pi++] : u));
    if (c.review.vocab.length || c.review.phrases.length || c.review.quiz.length) list.push(unit('mau1', { review: c.review }));   // ôn tập để cuối
    T.hookScene(); T.introScenes();
    let partNo = 0;
    for (const u of list) {
      K.noFrame = true; K.partBase = u.part ? partNo++ : 0;
      K.learn = { ...base, tpl: u.id, full: false };
      K.seed = seed + rand(1000);
      T.scenes.push(...TEMPLATES[u.id].build(u.data, K));
    }
    K.noFrame = false; K.partBase = 0; K.learn = base; K.seed = seed;
    T.outroScene();
    return T.scenes;
  },
};

/* ================= 4 · PROMPT + CHUẨN HÓA ================= */
/** learn = { lang, ilang, level, tpl, parts, host, partner, rom, tr, split } */
export function buildPrompt(brief, learn = {}) {
  const L = LANGS[learn.lang] || LANGS[DEFAULT_LANG], I = LANGS[learn.ilang] || LANGS[DEFAULT_ILANG], T = TEMPLATES[learn.tpl] || TEMPLATES[DEFAULT_TEMPLATE];
  const lvl = L.levels.some(l => l[0] === learn.level) ? learn.level : L.levels[0][0];
  learn = { ...learn, V: pickVariety(learn, brief) };   // biến thể mở đầu / câu đố / bối cảnh / điểm nhấn của tập này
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

${T.story ? '' : `CHỐNG NỘI DUNG CHUNG CHUNG (bắt buộc):
- Xoay quanh MỘT tình huống cụ thể có trở ngại thật và cách giải quyết (chi tiết rõ: món gì, giá bao nhiêu, hiểu nhầm gì). Lời giảng nêu VÌ SAO nói như vậy, khi nào KHÔNG dùng, lỗi người nói ${I.name} hay mắc. Không viết câu sáo rỗng áp vào bài nào cũng được.
- Không bịa trải nghiệm cá nhân, số liệu.
`}${learn.mine ? '- GÓC NHÌN CỦA TÁC GIẢ (đây là phần riêng của kênh): "' + learn.mine + '". Đưa ý này vào phần mở đầu và ít nhất một ghi chú giải thích, giữ đúng ý, không thêm chi tiết.\n' : ''}${(learn.history || []).length ? '- CÁC BÀI ĐÃ LÀM, không lặp tình huống, tiêu đề, cách mở đầu: ' + learn.history.map(h => h.title + (h.hook ? ' / ' + h.hook : '')).join(' | ') + '\n' : ''}
TỰ KIỂM TRA TRƯỚC KHI TRẢ LỜI: ${T.check ? T.check(L) + ' Thiếu mục nào thì sửa rồi mới trả.' : `(1) mọi mục trong Ý TƯỞNG đã được dạy, và nếu có danh sách từ vựng thì từng mục đều nằm trong hội thoại? (2) mọi "t" đều 100% ${L.name} và đúng trình độ ${lvl}? (3) ${L.rom ? 'mọi "t" đều có "rom" đúng hệ ' + L.rom + '? (4) ' : ''}mọi câu đều có "tr"? (${L.rom ? 5 : 4}) mỗi ghi chú có "blocks" và khối 1 không chép lại "phrase"? Thiếu mục nào thì sửa rồi mới trả.`}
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
  const c = T.clean(raw, K);
  K.seed = T.mix ? rand(1e6) : seedOf(learn, c.title);   // mẫu 7: mỗi lần dựng một kiểu
  K.ui = { ...K.ui, ...Object.fromEntries(['thanks', 'see', 'reviewSub', 'think'].map(k => [k, vary(K, k, K.ui[k])])) };
  K.theme = pickTheme(cat, learn, c, K.seed);   // bối cảnh xoay vòng theo chủ đề / số tập
  if (K.theme) { if (learn.amb === undefined) learn.amb = 'none'; }   // trong nhà: bỏ tiếng chim hót
  else if (!T.story) K.W.push('Thư viện chưa có NỀN nào tên chứa: lớp học / quán cà phê / văn phòng / cửa hàng / nhà bếp — video vẫn dùng sân nhà cũ (dễ bị coi là lặp). Hãy thêm nền ảnh và đặt tên theo bối cảnh.');
  const scenes = diversify(T.build(c, K), c, K, learn);
  return { title: c.title.slice(0, 80), scenes, warnings: [...new Set(K.W)], film: null, exprCount: K.stats.expr, subCount: K.stats.sub, vocabCount: c.review.vocab.length, learn: true, meta: c.meta, theme: K.theme ? K.theme.id : null, seed: K.seed };
}
