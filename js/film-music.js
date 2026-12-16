/* Nhạc nền toàn phim: chạy liền qua các cảnh, tự lặp, chuyển bài mượt, nhỏ lại khi có thoại.
   Lưu ở P.film = {vol, duck, fade, tracks:[{id, media, sid}]} (sid = cảnh bắt đầu). */
const clamp = x => Math.min(1, Math.max(0, x)), RAMP = .3, EL = {};
const cfg = P => (P.film ||= { vol: 35, duck: 40, fade: 2, tracks: [] });

export function plan(P, durs = P.scenes.map(s => +s.duration || 0)) {
  const c = P.film; if (!c?.tracks.length) return null;
  const off = []; let total = 0; for (const d of durs) { off.push(total); total += d; }
  const list = c.tracks.map(k => ({ ...k, i: P.scenes.findIndex(s => s.id === k.sid) }))
    .filter(k => k.i >= 0 && k.media).sort((x, y) => x.i - y.i);
  const segs = list.map((k, n) => {
    const a = off[k.i], next = list[n + 1], b = next ? off[next.i] : total, f = Math.min(+c.fade || 0, (b - a) / 2);
    return { ...k, a, b, f, last: !next, end: next ? b + f : total };
  }).filter(g => g.b > g.a);
  const talk = P.scenes.flatMap((s, i) => s.tracks.flatMap(t => t.items).filter(x => x.type === 'tts')
    .map(x => [off[i] + +x.start, off[i] + +x.start + +x.dur]));
  return { segs, talk, total };
}

export function gain(c, g, talk, T) {
  const vin = g.f ? clamp((T - g.a) / g.f) : 1;
  const vout = !g.f ? 1 : clamp(g.last ? (g.b - T) / g.f : 1 - (T - g.b) / g.f);
  let near = 0; for (const [s, e] of talk) near = Math.max(near, clamp(1 - Math.max(s - T, T - e, 0) / RAMP));
  return clamp(c.vol / 100 * vin * vout * (1 - (1 - c.duck / 100) * near));
}

/* Nghe thử trong studio */
export function sync(P, si, t, playing, urlOf) {
  const p = P && plan(P), live = {};
  if (p) {
    const T = p.segs.length ? P.scenes.slice(0, si).reduce((n, s) => n + +s.duration, 0) + t : 0;
    for (const g of p.segs) {
      const u = urlOf(g.media); if (!u) continue;
      live[g.id] = 1;
      const e = EL[g.id] ||= Object.assign(new Audio(), { loop: true });
      if (e.dataset.u !== u) { e.dataset.u = u; e.src = u; }
      if (!playing || T < g.a || T >= g.end) { if (!e.paused) e.pause(); continue; }
      e.volume = gain(P.film, g, p.talk, T);
      const d = e.duration, want = d > 0 && isFinite(d) ? (T - g.a) % d : null;
      if (want !== null) { const x = Math.abs(e.currentTime - want); if (Math.min(x, d - x) > .5) e.currentTime = want; }
      if (e.paused) e.play().catch(() => {});
    }
  }
  for (const k in EL) if (!live[k]) { EL[k].pause(); delete EL[k]; }
}

/* Trộn vào video khi xuất */
export async function mix(oc, P, durs, urlOf, cache, SR) {
  const p = plan(P, durs); let n = 0;
  for (const g of p?.segs || []) {
    const u = urlOf(g.media); if (!u || g.end <= g.a) continue;
    try {
      const buf = cache[u] || (cache[u] = await new OfflineAudioContext(2, 1, SR).decodeAudioData(await (await fetch(u)).arrayBuffer()));
      const src = oc.createBufferSource(), vol = oc.createGain(), len = g.end - g.a, N = Math.ceil(len * 20) + 1;
      vol.gain.setValueCurveAtTime(Float32Array.from({ length: N }, (_, i) => gain(P.film, g, p.talk, g.a + len * i / (N - 1))), g.a, len);
      src.buffer = buf; src.loop = true; src.connect(vol).connect(oc.destination); src.start(g.a); src.stop(g.end); n++;
    } catch (e) { console.warn('film-music: bỏ qua', g.media, e); }
  }
  return n;
}

/* Bảng điều khiển trong tab Âm thanh */
const songs = media => media.filter(m => m.type === 'aud' && !/^giong-/.test(m.name) && (!m.lib || m.cat === 'bgmusic'));

export function panel(P, media, esc) {
  const c = cfg(P), opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  const num = (k, label, max) => `<label>${label}</label><input type="number" min="0" max="${max}" data-fm="${k}" value="${c[k]}">`;
  return '<label>🎼 Nhạc nền toàn phim</label>' + c.tracks.map((k, n) =>
    `<div class="r"><select data-fm="media" data-n="${n}">${opt('', '— chọn bài —', k.media)}${songs(media).map(m => opt(m.id, m.name, k.media)).join('')}</select>`
    + `<select data-fm="sid" data-n="${n}">${P.scenes.map((s, i) => opt(s.id, 'Từ cảnh ' + (i + 1), k.sid)).join('')}</select>`
    + `<button class="del" data-fmdel="${n}" title="Bỏ đoạn nhạc này">✕</button></div>`).join('')
    + '<button data-fmadd="1" style="width:100%">+ Thêm đoạn nhạc</button>'
    + (c.tracks.length ? num('vol', 'Âm lượng nhạc (%)', 100) + num('duck', 'Khi có giọng đọc, còn lại (%)', 100) + num('fade', 'Chuyển bài (giây)', 10)
      + '<button data-fmclean="1" style="width:100%">Gỡ nhạc nền riêng của từng cảnh</button>' : '')
    + '<div class="hint">Bấm ▶ Phim để nghe cả bài liền mạch.</div><hr>';
}

/* Trả về true nếu sự kiện thuộc bảng này */
export function handle(P, e, media, done) {
  const el = e.target.closest('[data-fm],[data-fmadd],[data-fmdel],[data-fmclean]'); if (!el) return false;
  const d = el.dataset, c = cfg(P);
  if (e.type === 'change' && d.fm) {
    if (d.n !== undefined) c.tracks[d.n][d.fm] = el.value;
    else c[d.fm] = Math.min(+el.max, Math.max(0, +el.value || 0));
  } else if (e.type === 'click' && d.fmadd) {
    const used = new Set(c.tracks.map(k => k.sid)), s = P.scenes.find(x => !used.has(x.id));
    if (s) c.tracks.push({ id: 'fm' + Date.now().toString(36), media: '', sid: s.id });
  } else if (e.type === 'click' && d.fmdel !== undefined) c.tracks.splice(+d.fmdel, 1);
  else if (e.type === 'click' && d.fmclean) {
    if (!confirm('Gỡ các mục nhạc nền đã đặt trong từng cảnh? Giọng đọc và hiệu ứng âm thanh được giữ nguyên.')) return true;
    const bg = new Set(media.filter(m => m.cat === 'bgmusic').map(m => m.id).concat('synth:focus'));
    for (const s of P.scenes) for (const t of s.tracks) t.items = t.items.filter(x => !(x.type === 'aud' && bg.has(x.media)));
  } else return true;
  done(); return true;
}
