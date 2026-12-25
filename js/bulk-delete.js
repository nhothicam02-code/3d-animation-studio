// Chọn nhiều + xoá vĩnh viễn hàng loạt, dùng chung cho Thư viện (index.html) và Kho tài nguyên (library.html).
const CSS = `.bsel{outline:3px solid #ffcc29!important;outline-offset:-3px}[data-sel]{cursor:pointer}.picking [data-sel] button,.picking [data-sel] a{pointer-events:none;opacity:.4}
.bbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.bbar[hidden]{display:none}`;

/** grid: khung chứa thẻ [data-sel]; all(): mọi id khớp bộ lọc (cả các trang); remove(ids, say): xoá, trả về danh sách lỗi. */
export function bulkPicker({grid, toolbar, all, remove}) {
  if (!document.getElementById('bulkCss')) document.head.insertAdjacentHTML('beforeend', '<style id="bulkCss">' + CSS + '</style>');
  const sel = new Set(); let on = false, busy = false;
  const make = (text, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (cls) b.className = cls; return b; };
  const toggle = make('☑ Chọn nhiều'), bar = document.createElement('span'), every = make('Chọn tất cả'), del = make('', 'danger'), st = document.createElement('span');
  bar.className = 'bbar'; bar.hidden = true; st.className = 'muted'; bar.append(every, del, st); toolbar.append(toggle, bar);
  const paint = () => {
    for (const c of grid.querySelectorAll('[data-sel]')) c.classList.toggle('bsel', on && sel.has(c.dataset.sel));
    del.textContent = '🗑 Xoá ' + sel.size + ' mục'; del.disabled = busy || !sel.size;
  };
  toggle.onclick = () => { if (busy) return; on = !on; sel.clear(); st.textContent = ''; bar.hidden = !on; toggle.textContent = on ? '✕ Thôi chọn' : '☑ Chọn nhiều'; grid.classList.toggle('picking', on); paint(); };
  every.onclick = () => { const ids = all(), full = ids.every(i => sel.has(i)); ids.forEach(i => full ? sel.delete(i) : sel.add(i)); paint(); };
  grid.addEventListener('click', e => {
    const c = on && e.target.closest('[data-sel]'); if (!c) return;
    e.preventDefault(); e.stopPropagation(); if (busy) return;
    sel.has(c.dataset.sel) ? sel.delete(c.dataset.sel) : sel.add(c.dataset.sel); paint();
  }, true);
  del.onclick = async () => {
    busy = true; paint();
    try {
      const failed = await remove([...sel], t => { st.textContent = t; });
      if (failed) { sel.clear(); st.textContent = failed.length ? 'Lỗi ' + failed.length + ' mục: ' + failed.slice(0, 3).join(' | ') : '✓ Đã xoá.'; }
    } catch (e) { st.textContent = 'Chưa xoá xong: ' + e.message; }
    busy = false; paint();
  };
  new MutationObserver(paint).observe(grid, {childList: true});
  paint();
}

export const askDelete = (names, extra = '') => confirm('Xoá VĨNH VIỄN ' + names.length + ' mục?\n\n• ' + names.slice(0, 8).join('\n• ') + (names.length > 8 ? '\n… và ' + (names.length - 8) + ' mục khác' : '') + '\n\nFile sẽ bị xoá khỏi kho (trên GitHub vẫn khôi phục được từ lịch sử commit).' + extra);

/** Xoá một nhân vật. c = {custom, id, file, name, thumb} */
export async function deleteCharacter(K, M, c) {
  const thumb = c.thumb && !/^data:/.test(c.thumb) ? c.thumb.replace(/^\.\//, '') : '';
  if (c.custom) {
    const dataPath = 'characters/custom/' + c.id + '.json', doc = await K.readJSON(dataPath, null), files = [];
    for (const g of (doc && doc.items) || []) for (const p of g.pieces || []) { const f = p.file && p.file.path; if (f && f.startsWith('characters/items/' + c.id + '-')) files.push(f); }
    await K.ghDeleteMany(files, 'Delete custom item of ' + c.name);
    if (thumb) await K.ghDelete(thumb, 'Delete custom character thumbnail ' + c.name);
    await K.ghDelete(dataPath, 'Delete custom character ' + c.name);
    const idx = (await K.readJSON('characters/custom/index.json', null)) || {version: 1, characters: []};
    idx.characters = (idx.characters || []).filter(x => x.id !== c.id);
    await K.ghPutText('characters/custom/index.json', JSON.stringify(idx, null, 2), 'Delete custom character ' + c.name);
  } else {
    const path = 'characters/' + c.file;
    if (M.isPackFile(c.file)) { const man = await K.readJSON(path, null); if (man && man.folder) await K.ghDeleteTree('characters/' + man.folder, 'Delete character parts ' + c.name); }
    if (thumb) await K.ghDelete(thumb, 'Delete character thumbnail ' + c.name);
    await K.ghDelete(path, 'Delete character ' + c.file);
    const m = await K.readJSON('library/manifest.json', null);
    if (m && m.characters && m.characters[c.file]) { delete m.characters[c.file]; await K.ghPutText('library/manifest.json', JSON.stringify(m, null, 2), 'Delete character ' + c.file + ' from manifest'); }
  }
}
