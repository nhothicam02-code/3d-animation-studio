/* js/store-ui.js — bảng “Kho dữ liệu” dùng chung (chọn thư mục / trình duyệt / GitHub, xuất–nhập ZIP). */
import * as S from './store.js?v=st1';

export function mountStorePanel(el, {onChange = () => location.reload()} = {}) {
  if (!el) return;
  const m = S.mode();
  el.innerHTML =
    '<div class="field"><label>Nơi lưu dữ liệu (nhân vật, thư viện, dự án)</label>' +
    '<select id="stMode">' +
    '<option value="folder"' + (m === 'folder' ? ' selected' : '') + (S.hasFolderApi ? '' : ' disabled') + '>📁 Thư mục trên máy' + (S.hasFolderApi ? '' : ' (trình duyệt này chưa hỗ trợ)') + '</option>' +
    '<option value="browser"' + (m === 'browser' ? ' selected' : '') + '>🌐 Trong trình duyệt này</option>' +
    '<option value="github"' + (m === 'github' ? ' selected' : '') + '>☁ GitHub (như trước)</option>' +
    '</select></div>' +
    '<div class="setting-note" id="stNote"></div>' +
    '<div class="row" id="stFolderRow" style="margin-top:10px"><button type="button" class="primary" id="stPick">📁 Chọn thư mục…</button><button type="button" id="stGrant">🔓 Cấp quyền lại</button></div>' +
    '<div class="row" id="stZipRow" style="margin-top:10px"><button type="button" id="stExport">⬇ Xuất ZIP</button><button type="button" id="stImport">⬆ Nhập ZIP</button><input type="file" id="stZipFile" accept=".zip,application/zip" hidden></div>' +
    '<div class="status" id="stStatus"></div>';
  const $ = id => el.querySelector('#' + id), say = (t, bad) => { const e = $('stStatus'); e.textContent = t; e.style.color = bad ? 'var(--red, #f87171)' : ''; };

  const NOTES = {
    folder: 'Chọn chính thư mục dự án (nơi có library/, characters/, projects/…) hoặc một thư mục trống. Mọi thứ lưu thẳng vào đó, không cần git. Chạy trên Chrome/Edge máy tính và Chrome Android.',
    browser: 'Dữ liệu nằm trong trình duyệt này (kể cả iPhone). Nhớ bấm “Xuất ZIP” định kỳ để sao lưu hoặc chuyển sang máy khác (“Nhập ZIP”). Xóa dữ liệu trình duyệt sẽ mất kho này.',
    github: 'Lưu lên GitHub bằng token ở phần bên dưới (cách cũ).'
  };
  async function refresh() {
    const cur = S.mode(), local = cur !== 'github';
    $('stNote').textContent = NOTES[cur];
    $('stFolderRow').style.display = cur === 'folder' ? '' : 'none';
    $('stZipRow').style.display = local ? '' : 'none';
    if (cur === 'folder') {
      const f = await S.folderStatus();
      say(f.state === 'none' ? 'Chưa chọn thư mục — bấm “Chọn thư mục…”.' : f.state === 'ok' ? 'Đang dùng thư mục: ' + f.name : 'Thư mục “' + f.name + '” cần cấp quyền lại sau khi mở lại trình duyệt — bấm “Cấp quyền lại”.', f.state !== 'ok');
    } else say('');
  }
  $('stMode').onchange = async () => { S.setMode($('stMode').value); await refresh(); if ($('stMode').value !== 'folder') onChange(); };
  $('stPick').onclick = async () => { try { const n = await S.pickFolder(); await refresh(); say('Đang dùng thư mục: ' + n); onChange(); } catch (e) { if (e.name !== 'AbortError') say(e.message, true); } };
  $('stGrant').onclick = async () => { try { const n = await S.grantFolder(); await refresh(); say('Đã cấp quyền: ' + n); onChange(); } catch (e) { say(e.message, true); } };
  $('stExport').onclick = async () => {
    try {
      say('Đang đóng gói…');
      const {blob, count} = await S.exportZip((i, n, p) => say('Đóng gói ' + i + '/' + n + ': ' + p));
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '3dis-data-' + new Date().toISOString().slice(0, 10) + '.zip';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say('✓ Đã xuất ' + count + ' file.');
    } catch (e) { say('Không xuất được: ' + e.message, true); }
  };
  $('stImport').onclick = () => $('stZipFile').click();
  $('stZipFile').onchange = async () => {
    const f = $('stZipFile').files[0]; $('stZipFile').value = ''; if (!f) return;
    try { const n = await S.importZip(f, (i, t, p) => say('Nhập ' + i + '/' + t + ': ' + p)); say('✓ Đã nhập ' + n + ' file.'); onChange(); }
    catch (e) { say('Không nhập được: ' + e.message, true); }
  };
  refresh();
}
