/* js/morph-face.js — biểu cảm, nhép miệng, nháy mắt bằng SHAPE KEY (morph target).
   Trả về đối tượng cùng giao diện với skin runtime (skin-kit.js) nên timeline Studio dùng y như skin.
   Không phụ thuộc three: chỉ đọc morphTargetDictionary / morphTargetInfluences. */
const norm = n => String(n || '').replace(/^.*[.:]/, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^(fclmth|fcleye|vrcv|viseme)/, '');

/* tên chuẩn → các cách đặt tên hay gặp (so sau khi norm: bỏ _ . khoảng trắng, chữ thường) */
const ALIAS = {
  A: ['moutha', 'a', 'aa'], I: ['mouthi', 'i', 'ih'], U: ['mouthu', 'u', 'ou'], E: ['mouthe', 'e', 'ee'], O: ['moutho', 'o', 'oh'],
  jaw: ['jawopen', 'mouthopen'], close: ['mouthclose'], smile: ['mouthsmile', 'smile'], frown: ['mouthfrown', 'frown'], grin: ['mouthgrin', 'grin'],
  blink: ['blink', 'eyeclose', 'eyesclosed'], blinkL: ['blinkl', 'blinkleft', 'eyeblinkleft'], blinkR: ['blinkr', 'blinkright', 'eyeblinkright'],
  eyeHappy: ['eyehappy', 'eyesmile'], eyeWide: ['eyewide'], eyeHalf: ['eyehalf', 'halflid'], eyeAngry: ['eyeangry'], eyeSad: ['eyesad'],
  browUp: ['browup'], browDown: ['browdown'], browAngry: ['browangry'], browSad: ['browsad'],
  joy: ['joy', 'fun', 'happy'], angry: ['angry'], sorrow: ['sorrow', 'sad'], surprised: ['surprised', 'surprise']
};
const VOWELS = ['A', 'I', 'U', 'E', 'O', 'jaw'];

/* [mã, tên, các phương án…]: lấy phương án đầu tiên model có ít nhất 1 key */
const PRESETS = [
  ['vui', 'Vui', {joy: 1}, {eyeHappy: 1, smile: 1}],
  ['cuoimim', 'Cười mỉm', {smile: 1}],
  ['cuoilon', 'Cười lớn', {eyeHappy: 1, grin: 1, A: .4}, {eyeHappy: 1, smile: 1, A: .5}],
  ['buon', 'Buồn', {sorrow: 1}, {eyeSad: 1, browSad: 1, frown: .8}],
  ['gian', 'Giận', {angry: 1}, {eyeAngry: 1, browAngry: 1, frown: .8}],
  ['ngacnhien', 'Ngạc nhiên', {surprised: 1}, {eyeWide: 1, browUp: 1, O: .6}],
  ['limdim', 'Lim dim', {eyeHalf: 1}],
  ['nhammat', 'Nhắm mắt', {blink: 1}, {blinkL: 1, blinkR: 1}],
  ['nhaymat', 'Nháy một mắt', {blinkL: 1, smile: .7}]
];

const clamp = v => Math.max(0, Math.min(1, +v || 0));

export function createMorphRuntime(model) {
  const meshes = [];
  model.traverse(o => {
    if (!o.isMesh || !o.morphTargetDictionary || !o.morphTargetInfluences) return;
    const names = Object.keys(o.morphTargetDictionary), keys = {};
    for (const [k, list] of Object.entries(ALIAS)) {
      for (const a of list) { const n = names.find(x => norm(x) === a); if (n !== undefined) { keys[k] = o.morphTargetDictionary[n]; break; } }
    }
    meshes.push({o, keys, names, base: null, last: null});
  });
  if (!meshes.length) return null;
  const has = k => meshes.some(m => m.keys[k] !== undefined);
  const raw = [...new Set(meshes.flatMap(m => m.names))];
  const list = [{id: 'morph:binhthuong', name: 'Bình thường', w: {}}];
  for (const [id, name, ...alts] of PRESETS) {
    const w = alts.find(a => Object.keys(a).some(has));
    if (w) list.push({id: 'morph:' + id, name, w});
  }
  for (const n of raw) list.push({id: 'key:' + n, name: '🔑 ' + n, raw: n});
  const byId = new Map(list.map(e => [e.id, e]));
  const mouth = VOWELS.find(has);

  /** Giá trị shape key của 1 mesh = giá trị clip animation đang đặt (base) + biểu cảm + nhép + nháy. */
  function values(m, act, open, blink) {
    const v = m.base.slice();
    for (const a of act) {
      const e = byId.get(a.id), amt = clamp(a.amt ?? 1);
      if (e.raw !== undefined) { const i = m.o.morphTargetDictionary[e.raw]; if (i !== undefined) v[i] += (1 - v[i]) * amt; continue; }
      if (!Object.keys(e.w).length) continue;   // “Bình thường”: để nguyên mặt của clip animation
      for (const [k, i] of Object.entries(m.keys)) v[i] += ((e.w[k] || 0) - v[i]) * amt;
    }
    if (open > .001 && mouth) {   // đang nói: miệng theo độ to của giọng
      for (const k of VOWELS.concat('close')) if (m.keys[k] !== undefined) v[m.keys[k]] *= 1 - open;
      if (m.keys[mouth] !== undefined) v[m.keys[mouth]] = Math.max(v[m.keys[mouth]], open);
    }
    if (blink > 0) for (const k of m.keys.blink !== undefined ? ['blink'] : ['blinkL', 'blinkR']) { const i = m.keys[k]; if (i !== undefined) v[i] = Math.max(v[i], blink); }
    return v;
  }
  function write(m, act, open, blink) {
    const cur = m.o.morphTargetInfluences;
    // khác với lần mình ghi trước = mixer vừa ghi giá trị mới của clip (mixer không ghi lại nếu giá trị của nó không đổi)
    if (!m.base) m.base = cur.slice();
    else for (let i = 0; i < cur.length; i++) if (cur[i] !== m.last[i]) m.base[i] = cur[i];
    const v = values(m, act, open, blink);
    for (let i = 0; i < cur.length; i++) cur[i] = v[i];
    m.last = v;
  }
  return {
    morph: true, list, defExpr: '', skin: {name: 'shape key', expressions: []},
    hasMouth: !!mouth, hasEye: has('blink') || has('blinkL') || has('blinkR'),
    preload: () => Promise.resolve(),
    apply(active, onReady, open, blink) {
      const act = (active || []).filter(a => byId.has(a.id));
      for (const m of meshes) write(m, act, open == null ? 0 : clamp(open), blink == null ? 0 : clamp(blink));
    },
    setHeads: () => false,
    dispose() { for (const m of meshes) if (m.base) m.base.forEach((x, i) => { m.o.morphTargetInfluences[i] = x; }); }
  };
}
