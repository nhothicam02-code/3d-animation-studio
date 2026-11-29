# Mặt bằng mesh rời: mày · mắt · mũi · miệng

## 1. Blender
Thêm 4 mesh rời, tên đúng (không phân biệt hoa/thường, đuôi .001 được):
`mesh_brows`, `mesh_eyes`, `mesh_nose`, `mesh_mouth`

- Ôm sát mặt, đẩy ra khỏi da ~0,5–1 mm theo pháp tuyến (runtime còn có polygonOffset chống z-fighting).
- **UV phủ trọn 0..1**: mesh là "cửa sổ", cả hai mắt / hai mày nằm chung 1 ảnh.
- Skin cùng trọng số với đầu (và hàm nếu có) để chạy theo đầu. Mesh chưa skin sẽ bị báo.
- Material gốc để gì cũng được: runtime thay bằng material trong suốt không đổ sáng khi có kiểu được chọn.
- Không Decimate / Remesh / gộp 4 mesh này vào đầu.

## 2. Thư viện ảnh
```
facepacks/<bộ phận>/<id kiểu>/<cảm xúc>/01.png, 02.png, …
  <bộ phận>: brows | eyes | nose | mouth
  <id kiểu>: kiểu dáng, ví dụ mat-to-xanh   ← nhân vật chỉ lưu id này
  <cảm xúc>: binh-thuong, chop, khoc, cuoi…  ← biểu cảm chỉ lưu tên này
```
- Mọi PNG của cùng 1 bộ phận phải **cùng kích thước** (vd. mắt 512×256), nền trong suốt.
- Mỗi kiểu nên có `binh-thuong` (dự phòng khi thiếu cảm xúc được gọi).
- Miệng: thư mục `nhep/` (khép → mở to) dùng khi nhân vật đang nói.
- Thêm/xoá ảnh xong, ghi `facepacks/manifest.json` bằng `syncPackManifest(lib)` (trong `js/face-meshes.js`).

## 3. Cách dùng (3 bước)
1. **Kho tài nguyên → Biểu cảm khuôn mặt → Mắt / Lông mày / Mũi / Miệng**
   - “＋ Thêm kiểu mới”: đặt tên kiểu (thành id), đặt tên biểu cảm đầu tiên (Bình thường…), chọn các PNG nền trong suốt.
   - Bấm một kiểu để xem mọi biểu cảm của nó; “＋ Thêm biểu cảm”, “＋ Ảnh” (nối thêm khung), “Xóa” (biểu cảm / cả kiểu).
   - Mọi ảnh của một kiểu phải cùng kích thước (thư viện kiểm tra khi tải lên).
2. **Custom → Khuôn mặt**: chọn kiểu cho từng bộ phận (hoặc “giữ texture gốc”). Ô “Xem thử cảm xúc” cho xem ngay trên model. Bấm Lưu nhân vật.
3. **Studio**: trong item Biểu cảm của nhân vật Custom, mục “Biểu cảm của nhân vật” tự liệt kê mọi cảm xúc có trong các kiểu đã chọn (😀 Bình thường, Chớp mắt, Khóc, Cười…). Chọn cảm xúc nào, mắt/mày/mũi/miệng đều lấy ảnh của **đúng kiểu đã chọn ở Custom**; bộ phận nào kiểu đó chưa có cảm xúc ấy thì dùng “Bình thường”.
   - Không có biểu cảm nào chạy: mặt hiện “Bình thường” và tự chớp mắt (nếu kiểu mắt có `chop`).
   - Có giọng đọc (TTS) bật nhép: miệng đổi khung theo độ lớn tiếng (cần thư mục `nhep` hoặc bộ miệng ≥ 2 khung).

## 4. Dữ liệu
Nhân vật (`characters/custom/<id>.json`):
```json
"facePacks": {"brows": "mayrong", "eyes": "mat-to-xanh", "nose": "mui-nho", "mouth": "mieng-meo"}
```
Studio dùng id biểu cảm `c:emo:<cảm xúc>` (tự sinh, không cần lưu). Biểu cảm v3 tự soạn (mắt cười + miệng buồn…) vẫn hỗ trợ trong runtime:
```json
{"v": 3, "id": "x", "name": "Cười buồn", "parts": {"eyes": {"emo": "cuoi"}, "mouth": {"emo": "buon"}}}
```
Bộ phận không nêu trong `parts` thì mesh đó bị ẩn. Biểu cảm v2 / keyshape cũ vẫn chạy như trước.

## 5. Code
- `js/face-packs-core.js`: lõi thuần (tra khung, nhép, chớp mắt, cảm xúc theo kiểu). Test: `node tests/face-packs-core.test.mjs`.
- `js/face-meshes.js`: quét thư viện (`packLib`, `syncPackManifest`), nạp texture (flipY = false), `inspectFaceMeshes`, `createPackDriver`.
- `js/face-runtime.js`: `fx.ready`, `fx.get('emo:khoc')`, `fx.meshes()`, `fx.setPacks({...})` (thay toàn bộ), `fx.preload(id)`.
- `custom.html`: mục “Khuôn mặt”. `library.html`: nhóm “Biểu cảm khuôn mặt”. `studio.html`: chờ `fx.ready`, mặt mặc định + nhép khi không có biểu cảm.

## 6. Lưu ý
- “Ẩn thân” và danh sách ẩn mesh trong Custom bỏ qua 4 mesh mặt này.
- Chưa chạy thử trên trình duyệt thật (môi trường làm việc không có WebGL/mạng): hãy thử với 1 nhân vật có đủ mesh rồi báo lỗi nếu có.
