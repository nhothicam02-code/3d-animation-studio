# Dùng không cần git (kho dữ liệu cục bộ)

Mở **Thư viện → ⚙ Kho dữ liệu** và chọn nơi lưu nhân vật, thư viện, dự án:

| Chế độ | Dữ liệu nằm ở | Dùng được trên |
| --- | --- | --- |
| 📁 Thư mục trên máy | một thư mục bạn chọn (chính thư mục dự án có `library/`, `characters/`, `projects/` cũng được) | Chrome/Edge máy tính, Chrome Android |
| 🌐 Trong trình duyệt | IndexedDB của trình duyệt | mọi nơi, kể cả iPhone/Safari |
| ☁ GitHub | repo như trước (cần token) | mọi nơi |

- **Chuyển máy**: ở chế độ thư mục thì chép thư mục; ở chế độ trình duyệt dùng **⬇ Xuất ZIP** rồi **⬆ Nhập ZIP** ở máy kia.
- **Đưa dữ liệu cũ từ GitHub về**: tải “Download ZIP” của repo, rồi **Nhập ZIP** (tự bỏ thư mục gốc `repo-main/` và các file mã nguồn).
- Mở lại trình duyệt, Chrome có thể quên quyền thư mục: bấm nút **🔓 Cấp quyền** hiện ở đáy trang.
- Trang là ES module nên **không mở được bằng cách bấm đúp `index.html` (file://)**. Hãy chạy `chay-windows.bat` / `chay-mac-linux.command` (cần Python), hoặc đưa cả thư mục lên bất kỳ chỗ host tĩnh nào (GitHub Pages, Netlify, ...) rồi mở link đó trên điện thoại.

---

# Nhân vật tách mesh + đồ skin ôm cơ thể

Chép đè các file này vào repo (giữ nguyên đường dẫn):
- js/character-pack.js   (MỚI)  tách model theo mesh, dựng lại từ json, bind đồ skin
- js/model-loader.js            nhận <tên>.character.json như một nhân vật
- js/character-kit.js           listModels thấy gói; đồ skin bám xương nhân vật
- library.html                  upload: tách mesh, đặt tên nhân vật
- custom.html                   mục "Phần cơ thể" (ẩn mesh bị áo che), đồ skin

## Upload nhân vật
Thư viện → Thêm item → Nhân vật → chọn file glb → (tick "Tách theo từng mesh") → nhập tên (trống = tên file).
Kết quả trên GitHub:
  characters/<tên>.character.json   xương + danh sách mesh
  characters/<tên>/<mesh>.glb       mỗi mesh 1 file
  characters/<tên>/animations.json  clip có sẵn trong model (nếu có)
Các trang khác (studio, apply, motion-lab, index) tự thấy "<tên>.character.json" trong danh sách nhân vật.

## Áo / váy / quần ôm cơ thể
Xuất từ Blender CÙNG armature (tên xương giống nhân vật), cùng pose gốc (T/A-pose), scale 1, KHÔNG xoá xương,
có skin weight. Upload vào danh mục Áo/Quần/Váy... Custom tự nhận khi >= 50% tên xương trùng.
Xương riêng của đồ (vạt áo, dây...) mà nhân vật không có sẽ được giữ và gắn dưới xương cha tương ứng.
Đồ skin chỉnh được Vị trí / Xoay / Tỉ lệ ở bảng bên phải như đồ thường: phép chỉnh áp lên dáng gốc TRƯỚC khi skin nên đồ vẫn biến dạng và chạy theo xương.
- Xoay và tỉ lệ quanh tâm hộp bao của đồ; Vị trí tính theo trục thế giới ở pose gốc.
- Tỉ lệ của đồ skin: 1 = nguyên bản (đồ lưu từ bản cũ tự quy về 1). Nút "Đặt lại" trả về nguyên bản.
- Ô chọn xương bị khoá với đồ skin (đồ bám cả bộ xương).

Đồ không có skin (mũ, tóc, kính, giày...) vẫn gắn cứng vào 1 xương như cũ.

## Giày / tất gắn cứng: tự tách trái – phải
Một file giày chứa cả đôi (không skin) sẽ được tự tách làm hai nửa khi nhập ở trang Custom (mục Giày, Tất):
- "Giày trái" gắn vào xương bàn chân trái, "Giày phải" gắn vào bàn chân phải → mỗi chiếc đi theo chân của nó.
- Tách theo khoảng hở giữa hai chiếc. Nếu hai chiếc dính liền thành một khối thì cắt theo mặt phẳng giữa (chỉ khi hộp bao đủ rộng giống một cặp).
- Nếu file xuất cùng hệ trục với nhân vật (gần xương bàn chân) thì mỗi chiếc nằm đúng chỗ gốc; không thì căn tâm vào xương, chỉnh vị trí ở bảng bên phải như đồ thường.
- Muốn giữ nguyên một mảnh: bỏ tick "Tự tách giày/tất gắn cứng thành trái – phải" trước khi nhập.
- Một chiếc giày đơn, hoặc đồ có skin, không bị tách.
- Dữ liệu lưu vẫn là 1 file giày + 2 piece có trường `split: "l" | "r"`; studio.html dựng lại đúng khi nạp.

File thay đổi: js/pair-split.js (MỚI), js/character-kit.js, custom.html, studio.html.

## Vật lý vải (váy, áo choàng, khăn, vạt áo…)
Trang Custom → chọn một món → tick "🧵 Vật lý vải (áp dụng cả bộ)". Thông số lưu theo bộ (trường `phys` trong json nhân vật) và studio.html tự chạy khi dựng cảnh, kể cả lúc xuất video.
- Đồ CỨNG (không skin, vd váy dạng mesh): lưới hạt 16×6 bám vào eo, mô phỏng lò xo + ràng buộc khoảng cách + va chạm với MESH THÂN nhân vật; độ lệch được nội suy lên toàn bộ đỉnh trong vertex shader nên mesh nặng vẫn mượt. Lưới hình trụ quanh tâm hộp bao, hợp váy / áo choàng / khăn; hàng trên cùng ghim cứng.
- Đồ SKIN có xương riêng (vạt váy, dây, đuôi áo): các xương riêng đó đung đưa kiểu spring-bone. Đồ skin không có xương riêng chưa mô phỏng được: thêm xương vạt trong Blender rồi xuất lại.
- Thông số: Độ cứng (kéo về dáng gốc), Độ nặng (trọng lực), Cản gió, Biên độ tối đa (cm), Va chạm cơ thể / Độ dày va chạm thân. "Thả lại vải" đặt về dáng gốc.
- Kéo thanh thời gian / đổi cảnh nhảy xa → vải tự đặt lại. Bóng đổ và chọn bằng chuột vẫn theo dáng gốc (chưa theo vải).
- Gọi trong code: `K.stepPhysics(dt)` mỗi khung hình sau khi cập nhật animation (custom.html, studio.html đã gọi).

File thay đổi: js/cloth-physics.js (MỚI), js/character-kit.js, custom.html, studio.html.

## Vật lý tóc và đuôi
Dùng chung ô "🧵 Vật lý vải / tóc / đuôi" ở trang Custom. Bộ thuộc danh mục **Tóc** hoặc **Đuôi** tự dùng kiểu **Chuỗi**; muốn dùng cho dải / dây / khăn dài ở danh mục khác thì chọn "Kiểu mô phỏng → Chuỗi". Thông số lưu theo bộ (`phys` trong json nhân vật, thêm `mode`, `sway`, `flip`), studio.html tự chạy, kể cả lúc xuất video.
- Đồ CỨNG (tóc đuôi ngựa, tóc dài, đuôi mèo / cáo / quỷ, hoặc file nhập không skin): tìm trục dài của mesh, đặt chuỗi 10 hạt dọc trục đó. Đầu gần xương gắn hơn là GỐC (ghim cứng), ngọn mềm dần; mỗi đỉnh được xoay + dời theo hạt gần nó trong vertex shader nên mesh nặng vẫn mượt. Độ dài chuỗi không giãn.
- Va chạm với mesh thân (tóc không xuyên vai / lưng, đuôi không xuyên đùi).
- **Vẫy / bay nhẹ tự nhiên**: lực ngang theo sin (đuôi ~1,3 Hz, tóc ~0,7 Hz) để đuôi vẫy, tóc đung đưa kể cả khi nhân vật đứng yên. Mặc định 0%.
- **Đảo đầu gốc**: đồ nhập từ file có thể bị ghim nhầm đầu (tóc buộc vào ngọn thay vì chân tóc) → bấm để đổi.
- Mảnh quá tròn / ngắn (mũ tóc ôm đầu, đuôi thỏ pompom) tự đứng yên, giao diện có ghi chú.
- Đồ SKIN có xương riêng (xương tóc, xương đuôi): spring-bone như cũ nhưng ngọn mềm hơn gốc, có va chạm mesh thân và vẫy tự nhiên. Đồ skin không có xương riêng chưa mô phỏng được: thêm chuỗi xương tóc / đuôi trong Blender rồi xuất lại.
- Mặc định cho tóc / đuôi: Độ cứng 30%, Cản gió 6%, Biên độ 50 cm (kiểu Lưới vải giữ mặc định cũ). Đổi kiểu mô phỏng thì thông số về mặc định của kiểu mới.
- Bóng đổ và chọn bằng chuột vẫn theo dáng gốc; pháp tuyến chưa uốn theo nên khi vẫy mạnh ánh sáng hơi phẳng.
- Kéo thanh thời gian / đổi cảnh nhảy xa → tóc và đuôi tự đặt lại. Gọi trong code vẫn là `K.stepPhysics(dt)` mỗi khung hình.
- Kiểm thử lõi mô phỏng (không cần trình duyệt): `node tests/strand-core.test.mjs`.

File thay đổi: js/strand-core.js (MỚI), js/cloth-physics.js, js/character-kit.js, custom.html, tests/strand-core.test.mjs (MỚI). studio.html không cần sửa.

## Bao tay trái / bao tay phải (2 danh mục riêng)
Danh mục mới **Bao tay trái** (`gloveL`) và **Bao tay phải** (`gloveR`) nằm cạnh "Bao tay (đôi)" (giữ lại để nhân vật đã lưu vẫn mở được). Có ở Custom và ở Kho tài nguyên (upload đồ vào đúng danh mục).
- **Gắn cứng vào xương**: nhập file không skin → tự gắn vào bàn tay đúng bên (trái → xương bàn tay trái, phải → bàn tay phải). Nếu file xuất cùng hệ trục với nhân vật (nằm gần bàn tay) thì giữ đúng chỗ gốc; nếu không thì căn tâm vào bàn tay, chỉnh Vị trí / Xoay / Tỉ lệ ở bảng bên phải. Bao tay gắn cứng chỉ xoay theo bàn tay, ngón tay không cử động (giao diện có nhắc).
- **Nhập có skin cùng bộ xương** (như áo, váy, quần): xuất từ Blender cùng armature, cùng pose gốc, scale 1, có skin weight, giữ xương ngón tay → Custom tự nhận khi ≥ 50% tên xương trùng, bao tay biến dạng và cử động ngón theo nhân vật. Chỉnh vị trí / xoay / tỉ lệ như đồ skin khác; ẩn phần bàn tay bị che ở mục "Phần cơ thể".
- Mẫu dựng sẵn: Bao tay trái / phải, Bao tay dài trái / phải.
- Mỗi danh mục là một bộ riêng: đeo bao tay trái kiểu A, bao tay phải kiểu B được.

File thay đổi: js/character-kit.js, custom.html.

## Skin & biểu cảm (hệ mới)
**Kho skin** (`skins.html`, mở từ Kho tài nguyên › “Skin & biểu cảm”): mỗi skin = 1 ảnh texture nền + danh sách biểu cảm (Vui, Buồn, Giận…, mỗi biểu cảm là 1 file ảnh cùng khung UV với ảnh nền).
Thêm / đổi tên / thay ảnh / xóa skin và từng biểu cảm. Dữ liệu: `library/skins.json`, ảnh: `library/skins/<id skin>/`.

**Custom**: mục **Skin** ở sidebar phải — chọn *Mặc định* (texture gốc của model GLB) hoặc một skin trong kho, rồi chọn **material** để áp ảnh lên.
Có ô xem thử biểu cảm (không lưu). Lưu trong file nhân vật: `skin: {id, mat}`.

**Studio**: tab Nguồn › **+ Biểu cảm**. Chọn nhân vật rồi chọn biểu cảm của skin nhân vật đó; mỗi biểu cảm là một clip trên timeline.
Clip có thể chồng lên nhau (đặt ở các track khác nhau): track dưới vẽ trước, track trên vẽ sau. “Độ đậm” (0–1) là độ trong suốt của lớp biểu cảm.
Ảnh biểu cảm nên là PNG nền trong suốt nếu muốn xếp chồng (ví dụ mắt + miệng riêng); nếu là ảnh kín toàn bộ thì clip trên cùng che các clip dưới.

File: js/skin-kit.js (MỚI), skins.html (MỚI), custom.html, studio.html, library.html.

## Độ bóng & tương phản (Custom)
**Custom** → chọn "Cơ thể gốc" ở danh sách *Đồ đã mặc* → mục **✨ Độ bóng & tương phản** (ngay dưới Màu da).
- **Độ bóng** −100…+100: > 0 giảm roughness + tăng phản chiếu môi trường (bóng hơn); < 0 tăng roughness và giảm phản chiếu môi trường / metalness / clearcoat / specular (lì hơn; −100 = hết bóng). 0 = như model gốc.
- **Kim loại** −100…+100: −100 = không kim loại (metalness 0), 0 = như model gốc, +100 = kim loại hoàn toàn (metalness 1). Three.js giới hạn 0–1 nên model gốc đã =1 chỉ giảm xuống được.
- **IOR (chiết suất)** 1.00…2.33: 1.50 = như model gốc. Quyết định độ phản xạ bề mặt của vật liệu không kim loại (F0 = ((IOR−1)/(IOR+1))²: 1.5 → 4%, 2.0 → 11%, 2.33 → 16%; 1.0 → không phản xạ). Vật liệu kim loại gần như không đổi. Material có sẵn `ior` (MeshPhysicalMaterial) thì đặt thẳng, còn MeshStandardMaterial thì thay hằng F0 trong shader bằng uniform (kéo mượt, không biên dịch lại). Về 1.50 là trả lại giá trị gốc của model.
- **Riêng từng món đồ**: chọn món (hoặc bấm vào món trên màn hình) → mục “✨ Độ bóng · kim loại · IOR · độ đục” trong bảng *Chỉnh mảnh đã chọn*. Áp dụng cả bộ, lưu vào `items[].finish` = `{gloss, metal, alpha, ior}`; bấm “↺ Về mặc định” để trả về như model gốc. Studio dùng lại đúng thông số.
- **Riêng skin**: chọn skin ở mục Skin → “✨ … của skin”. Chỉ áp lên material mà skin gắn vào (ghi đè phần chỉnh chung của thân), lưu vào `skin.finish`. Đổi sang skin khác thì thông số riêng này được đặt lại.
- Thứ tự áp: thân gốc (chung) → skin (đè lên material của skin) → từng món đồ (chỉ vật liệu của món đó). Code dùng chung nằm ở `js/finish-kit.js`.
- **Độ đục (alpha)** 0…100%: 100 = như model gốc, giảm dần là trong suốt dần (nhân với opacity gốc, tự bật transparent). Vật trong suốt chồng nhau có thể sắp xếp lớp chưa hoàn hảo.
- **Độ tương phản** −100…+100: kéo giãn / co màu albedo (texture × màu) quanh xám trung bình (×3 ở +100, ×⅓ ở −100). Chạy trên GPU qua uniform nên kéo thanh trượt mượt, không biên dịch lại shader.
- **Áp lên material**: mặc định mọi material của thân; hoặc chọn một material riêng (ví dụ chỉ áo / chỉ da).
- Lưu trong file nhân vật: `finish: {gloss, contrast, metal, alpha, ior, mat}` (gloss/contrast/metal −1…1, alpha 0…1, ior 1…2.33); Studio áp lại khi dựng cảnh, kể cả lúc xuất video. Nhân vật cũ không có trường này vẫn mở bình thường.
- Chỉ áp lên material của model gốc (không đụng đồ đã mặc). Độ bóng thấy rõ nhất khi cảnh có đèn / môi trường phản chiếu.

File thay đổi: js/skin-kit.js (`defaultFinish`, `cleanFinish`, `applyFinish`), custom.html, studio.html (đổi `skin-kit.js?v=fin6`).

## Tab 🎥 Camera trong Film Studio (clip camera nhắm vào mặt đối tượng)

Camera là một **clip nằm trên track** như chữ, ảnh, hiệu ứng… (track chỉ có clip camera được gắn nhãn “🎥 Camera”).

### Cách dùng
1. Mở tab **🎥 Camera**, chọn **đối tượng** (nhân vật hoặc mô hình trong cảnh).
2. Chọn **cỡ cảnh**: Toàn cảnh · Trung cảnh · Cận cảnh · Đặc tả.
3. Đặt đường chạy ở thời điểm muốn bắt đầu rồi bấm **＋ Thêm clip camera tại đường đỏ**. Kéo / kéo giãn khối trên timeline như mọi clip khác; bấm vào khối để sửa lại trong tab Camera.
4. Trong lúc clip chạy, camera đặt **thẳng trước mặt** đối tượng (theo hướng mặt của nhân vật, mặt trước = trục +Z của mô hình) và **bám theo đầu** khi nhân vật di chuyển. Ngoài clip, khung hình trở về góc nhìn thường (kéo / zoom như cũ). Khi một clip camera đang chạy, kéo chuột trong khung không xoay camera được.

### Thông số
- **Góc ngang** (0 = chính diện, + = lệch sang phải khung hình), **độ cao camera**, **ống kính (FOV)**.
- **Chuyển động**: tiến vào, lùi ra, quay quanh trái / phải, cẩu lên / hạ xuống, trượt ngang, dolly zoom (Vertigo) — kèm thanh “Mức độ”.
- **Hiệu ứng rung / nhịp**: cầm tay, rung mạnh, đung đưa, nhịp tim, trôi chậm — kèm cường độ. Tất cả tính theo thời gian nên tua và xuất video cho kết quả giống hệt xem trước.
- **Chuyển mượt vào / ra**: số giây trượt từ góc trước đó (hoặc góc thường) sang clip này; 0 = cắt thẳng. Hai clip nối liền nhau sẽ trượt từ cuối clip trước sang đầu clip sau.
- **Hiệu ứng ống kính kèm theo**: thêm nhanh viền đen điện ảnh, tối viền, nhiễu hạt, phủ màu vào timeline đúng khoảng thời gian của clip.
- Các hiệu ứng camera ở tab ✨ Hiệu ứng (rung, lia, orbit, zoom…) vẫn dùng được và **cộng dồn** lên clip camera.
- Nếu hai clip camera chồng thời gian, clip bắt đầu sau được ưu tiên.

## Nhép miệng theo thoại
Miệng trong ảnh biểu cảm là miệng MỞ; khi nhân vật nói, vùng miệng co dọc về đường môi: mở dần đầu câu → giữ mở, dao động nhẹ theo độ to nhỏ giọng (khe giữa các từ < 0,3 s không đóng) → khép dần cuối câu.
- Trang Kho skin → mỗi biểu cảm có nút "🗣 Miệng": kéo chuột khoanh vùng quanh miệng (rộng hơn miệng một chút, chừa da), chỉnh đường môi khép / độ khép / độ mềm viền, kéo "Độ mở" xem thử. "Lưu làm mặc định cả skin" cho biểu cảm chưa khoanh riêng.
- Studio: khối giọng đọc (tts) chọn "Nhân vật nói" (cảnh chỉ có 1 nhân vật thì tự hiểu); cần đã có file giọng. Clip biểu cảm có: "Nhép miệng theo thoại" (tắt cho clip cười lớn…), "Miệng khi không nói" (0 = khép, 1 = như ảnh biểu cảm), "Biên độ nhép" tính theo **phần trăm độ mở của chính cái miệng** (0 = đứng yên, mặc định 0,5, 1 = khép hẳn); dao động luôn quét đủ khoảng này dù giọng to hay nhỏ. Miệng bè ngang như miệng sợ hãi khép ít thì tăng lên 0,8–1, miệng tròn nhỏ để 0,3–0,5.
- Độ mở tính trước từ âm lượng giọng nên kéo timeline và xuất video đều khớp.
File thay đổi: js/skin-kit.js, skins.html, studio.html.

## Tự động nháy mắt xuyên suốt cảnh
Nhân vật tự nháy mắt lâu lâu suốt cảnh, biểu cảm và nhép miệng vẫn chạy như cũ (vùng mắt và vùng miệng độc lập nhau).
- Trang Kho skin → mỗi biểu cảm có hai nút **"👁 Mắt trái"** và **"👁 Mắt phải"**: khoanh riêng từng mắt (mắt còn lại hiện khung xám nét đứt để đối chiếu, xem thử co cả hai), nên texture có mũi / miệng nằm ngang tầm mắt cũng không bị kéo méo khi nháy. Chừa lông mày, đừng khoanh dính mũi hay miệng, chỉnh đường mi khép / độ khép / độ mềm viền, kéo "Độ mở" xem thử. "Lưu làm mặc định cả skin" cho biểu cảm chưa khoanh riêng. Mắt trong ảnh biểu cảm là mắt MỞ; khi nháy, vùng này co dọc về đường mi.
- Studio → chọn nhân vật → tab Thuộc tính: "Tự động nháy mắt cả cảnh" (mặc định bật) và "Nháy trung bình mỗi (giây)" (mặc định 4). Skin chưa khoanh vùng mắt thì không nháy.
- Clip biểu cảm có ô "Tự nháy mắt trong clip này": tắt cho biểu cảm đã nhắm mắt / cười híp để khỏi nháy chồng lên.
- Nhịp nháy tính theo thời gian và id nhân vật (thỉnh thoảng nháy đúp), nên tua và xuất video cho kết quả giống hệt xem trước.

## Va chạm vải / tóc / đuôi bằng mesh thân (thay capsule)
Bỏ hẳn cách tính cũ (các capsule đùi / cẳng chân / hông / tay xấp xỉ + bán kính đo lại + bộ nhớ "khoảng xa nhất từng thấy"). Giờ collider là CHÍNH mesh thân của nhân vật.
- **js/body-collider.js (MỚI)**: lấy mọi SkinnedMesh của nhân vật (không phải đồ mặc, kể cả mesh đang bị ẩn vì bị áo che; bỏ mắt / lông mi / lông mày / răng / lưỡi / tóc gốc của model), chọn ~9.000 đỉnh rải đều (~1,5 cm/đỉnh) kèm pháp tuyến + trọng số xương. Mỗi khung skin các đỉnh mẫu theo xương hiện tại (~0,7 ms) rồi xếp vào lưới băm → hỏi "cách mặt thân bao xa, về phía nào" gần như tức thì. Một nhân vật dùng chung một collider cho mọi món đồ.
- **Không xuyên thịt**: hạt vải / chuỗi tóc / đầu xương bị đẩy ra theo pháp tuyến mặt thân tới khi cách mặt ≥ lớp đệm (1,5 cm × "Độ dày va chạm thân"). Điểm giữa mỗi cạnh lưới váy cũng được kiểm tra, nên giữa hai hạt không còn thịt lòi ra.
- **Giữ dáng gốc**: lúc dựng, đo khoảng cách thật từ vải tới mặt thân ở dáng gốc (rest). Đồ ôm sát không bị đẩy phồng; đồ rộng giữ lớp đệm; không hạt nào được lún sâu hơn dáng gốc. Xương riêng của đồ skin (spring-bone) đo một lần lúc khởi tạo / thả lại.
- **Body Shape**: chỉnh tỉ lệ cơ thể sửa đỉnh trực tiếp nên collider tự dựng lại (sau 0,25 s ngừng kéo) và vải đo lại khoảng cách gốc theo thân mới.
- Nhân vật không có mesh skin nào (hoặc mesh không có skin weight) → không có va chạm thân (vải vẫn chạy, chỉ không đẩy ra khỏi thân).
- Kiểm thử lõi chuỗi: `node tests/strand-core.test.mjs` (hàm va chạm giờ là callback `hit`).

- **Tóc / đuôi không va chạm với ĐẦU** (mẫu thuộc xương đầu và xương con của nó bị bỏ qua) nhưng vẫn va chạm cổ, vai, lưng, tay: tóc vốn ôm da đầu nên chạm đầu làm tóc bị đẩy lệch.

File thay đổi: js/body-collider.js (MỚI), js/cloth-physics.js, js/strand-core.js, js/character-kit.js (đổi `?v=phys4`), tests/strand-core.test.mjs. custom.html / studio.html không cần sửa.

## Thanh vẫy cho mọi loại đồ + tóc mái có vật lý nhẹ
- **Vẫy / bay nhẹ tự nhiên** giờ hiện ở MỌI kiểu mô phỏng (trước chỉ hiện với Chuỗi): áo, váy, áo choàng, khăn, phụ kiện (lưới vải), đồ skin có xương riêng (spring-bone), tóc, đuôi. 0% = tắt (mặc định).
- **Độ thoáng gốc / tóc mái** (mới, chỉ hiện với kiểu Chuỗi, trường `rootFree` trong `phys`, mặc định 35%): cho vùng gần gốc tóc (tóc mái, mảnh sát trán) đung đưa theo vật lý.
  - Nới lò xo của các hạt sát gốc, cho lực vẫy lan về phía gốc, kéo vùng "giữ cứng theo đầu" lên sát gốc hơn. Hạt 0 vẫn ghim cứng vào xương nên tóc không bong khỏi đầu.
  - 0% = gốc cứng như bản cũ. Càng cao tóc mái càng bay, nhưng khi quay đầu RẤT mạnh có thể lộ da đầu thoáng qua (bài kiểm tra quay ≈ 11 rad/s: 0% → 2%, 35% → 7%, 50% → 12% diện tích da đầu không được che ở khung xấu nhất). Thấy lộ da đầu thì giảm thanh này.
  - Đồ cũ chưa lưu `rootFree` tự lấy mặc định 35%.
- Kiểm thử: `node tests/strand-core.test.mjs`, `FREE=0.35 node tests/scalp-exposure.mjs`.
File thay đổi: js/strand-core.js, js/cloth-physics.js, js/character-kit.js (đổi `?v=phys8`), custom.html, studio.html (đổi `?v=phys8`), tests/strand-core.test.mjs, tests/scalp-exposure.mjs.

## Nháy mắt khi chuyển biểu cảm (studio)
Khi một clip biểu cảm bắt đầu và biểu cảm hiển thị thay đổi, nhân vật nháy mắt MỘT cái, mắt nhắm hẳn đúng lúc đổi ảnh (≈ 0,065 s sau khi bắt đầu nháy) nên cú đổi không bị lộ. Tính theo thời gian nên tua và xuất video giống hệt xem trước.
- Mỗi clip biểu cảm có ô "Nháy mắt một cái khi chuyển sang biểu cảm này" (mặc định bật; trường `tblink`). Clip tắt "Tự nháy mắt trong clip này" thì cũng không nháy khi chuyển vào.
- Cần skin đã khoanh vùng mắt (như nháy tự động). Clip ở đúng 0 s không nháy.
File thay đổi: studio.html.

## Tóc mái bay rõ hơn + mượt hơn (phys9)
- Lò xo các hạt sát gốc mềm hơn nữa, lực vẫy lan sâu về phía gốc; "Độ thoáng gốc / tóc mái" mặc định 45%. 
- Thêm bước làm mượt đường cong tóc (kéo độ lệch mỗi hạt về trung bình hai hạt kề) → hết gấp khúc / giật vùng gốc.
- Bài kiểm tra quay đầu rất mạnh: ở 45% diện tích da đầu không được che tối đa ≈ 11%; thấy lộ da đầu thì kéo thanh xuống.
File thay đổi: js/strand-core.js, js/cloth-physics.js, js/character-kit.js, custom.html, studio.html (đổi ?v=phys9), tests/scalp-exposure.mjs.

## Tóc / đuôi không xuyên áo và thân
Trước đây tóc chỉ va chạm với mesh thân; áo, váy, quần (đồ skin) bị bỏ qua nên tóc rủ lên áo là lọt vào trong vải. Giờ:
- **Đồ skin đang mặc là collider của tóc / đuôi** (và spring-bone tóc / đuôi). Áo, váy, quần, khăn… đều tính; tóc, đuôi, mũ, mặt nạ, hoa tai thì không (`userData.pieceSlot`, gắn ở character-kit.js). Vải / váy vẫn chỉ va chạm với thân như cũ, không bị áo đẩy.
- Điều kiện: đồ skin phải cùng armature và cùng pose gốc với thân (xương hông trùng trong không gian bind, lệch > 3% chiều cao thì món đó bị bỏ qua). Đồ không skin (gắn cứng vào 1 xương) chưa làm collider.
- **Lớp đệm theo độ dày tóc**: mỗi hạt có bán kính khối tóc quanh nó (`fit.rad`), lớp đệm = max(1,5 cm × "Độ dày va chạm thân", 60% bán kính, tối đa 4 cm). Mặt tóc nhô ra khỏi đường tâm không còn ló vào áo / thân. Vẫn bị chặn trên bởi khoảng cách ở dáng gốc nên tóc ôm sát không bị đẩy phồng.
- Mặc / cởi / ẩn đồ → collider tự dựng lại trong ≤ 0,25 s.
- Ba hạt sát gốc vẫn không va chạm (để tóc ôm da đầu).
- Nếu vẫn thấy xuyên chỗ nào đó: tăng "Độ dày va chạm thân" hoặc giảm "Biên độ tối đa" / "Vẫy".

File thay đổi: js/body-collider.js, js/cloth-physics.js, js/strand-core.js, js/character-kit.js, studio.html (chỉ đổi ?v=phys10), tests/strand-core.test.mjs, tests/_stubs/loader.mjs.

## Sửa: Độ thoáng gốc không còn tự làm tóc vẫy + tóc bớt xuyên áo (phys11)
- **Độ thoáng gốc** chỉ nới vùng gốc được phản ứng (theo chuyển động đầu / trọng lực / thanh Vẫy). Bỏ gió nền: **Vẫy = 0 thì tóc không tự đung đưa**, kéo độ thoáng lên cao cũng vậy.
- Va chạm tóc / đuôi kiểm tra thêm **điểm giữa mỗi đoạn** giữa hai hạt (trước chỉ kiểm tra 10 hạt nên tóc vắt giữa hai hạt lọt vào áo).
- Giảm độ cho phép lún sâu hơn dáng gốc từ 1,5 cm xuống 0,5 cm.
- Tóc vẫn xuyên: tăng "Độ dày va chạm thân", giảm "Biên độ tối đa". Lưu ý: nếu ở dáng gốc tóc đã nằm trong áo thì collider coi đó là dáng chuẩn.
File thay đổi: js/cloth-physics.js (+ đổi ?v=phys11 ở character-kit.js, studio.html).

## Sửa: xuất video bị mất tiếng thoại ở các cảnh sau
Nguyên nhân: thoại có `off` (bắt đầu phát từ giây thứ `off` của file giọng — do "Tách cảnh" tạo ra). Khi tạo lại giọng, file mới ngắn hơn mà `off` cũ vẫn còn → vượt quá cuối file → thoại bị bỏ qua (câm) cả khi xem lẫn khi xuất.
- Tạo / tạo lại giọng giờ đặt `off = 0`.
- Xem trước, nhép miệng và xuất video: nếu `off` vượt độ dài file thì coi như 0 (project cũ tự hết câm, không cần sửa tay).
- Lỗi giải mã âm thanh khi xuất giờ báo ra console thay vì nuốt im lặng.
File thay đổi: studio.html.

## Sửa: biểu cảm mới upload ở Kho skin không hiện trong Studio
Nguyên nhân: danh sách skin được nhớ suốt đời trang; nút "↻ Làm mới thư viện" không xoá nó và cũng không dựng lại nhân vật nên biểu cảm mới không tới.
- "↻ Làm mới thư viện" giờ tải lại danh sách skin; nếu biểu cảm của nhân vật đang trong cảnh đã đổi thì tự dựng lại cảnh.
- Mỗi lần tải / đổi cảnh, danh sách skin được tải lại nếu bản đang giữ cũ hơn 3 giây.
File thay đổi: studio.html.

## Tóc chạm áo / thân: không xuyên, dội ngược mượt (phys13)
Trước đây khi tóc đụng áo, hạt tóc bị "chiếu" thẳng ra mặt theo pháp tuyến của một điểm mẫu gần nhất rồi Verlet tự hiểu phần dịch đó là vận tốc → tóc bị hất bật ra, ép sát thì rung li ti, vai vung nhanh thì tóc vẫn lọt vào áo vài khung.
- **Pháp tuyến + khoảng cách nội suy mượt** (`BodyCollider.contact` / `restContact`, js/body-collider.js): lấy trung bình có trọng số Gauss (σ ≈ 1 cm) của các mẫu quanh điểm hỏi (chỉ mẫu cùng phía) nên khi tóc trượt trên mặt áo, hướng đẩy đổi liên tục, không nhảy giữa các mẫu cách nhau 1,5 cm.
- **Phản xạ vận tốc** (`contactResolve`, js/strand-core.js): vùng đệm 2 cm phía ngoài mặt — tóc đi vào càng gần mặt càng bị hãm (smoothstep) nên chậm dần rồi mới chạm. Chạm / lún thì dời ra đúng độ lún (≤ 3 cm / bước) và đặt lại vận tốc: thành phần đi vào bị đảo theo hệ số nảy, thành phần trượt bị hãm 12%. Vào chậm (nằm sát mặt dưới trọng lực) thì dính êm, không nảy → không rung li ti.
- **Giải va chạm cuối khung** cho tóc (`StrandChain.hardResolve`): vai / tay hất nhanh hơn 3 cm / khung thì được đẩy tới 12 cm, phần vận tốc cộng thêm bị chặn nên tóc bị hất đi êm chứ không bật. Va chạm là lượt cuối, ràng buộc độ dài không kéo tóc ngược vào áo.
- Thanh **“Độ dội khi tóc chạm áo / thân”** (`phys.bounce`, mặc định 10%, chỉ hiện với tóc / đuôi / dải): chạm là không xuyên tiếp, vật trượt dọc theo bề mặt; 0% = dính êm, 100% = dội nhiều nhất nhưng vẫn nhẹ (hệ số phản xạ ≤ 0,25). Váy / áo dạng lưới và spring-bone của váy / áo / tóc dùng cùng kiểu tiếp xúc: bỏ thành phần vận tốc đâm vào mặt, giữ thành phần trượt, phần bị đẩy ra không còn biến thành xung hất ngược (xem `slide()` và `contactResolve()`).
- Chuyển động tiếp xúc tự nhiên (chống rung lên xuống): vải / spring-bone đo khoảng cách bằng `contact()` nội suy mượt (không dùng `probe()` nhảy bậc giữa các mẫu), chậm dần trong vùng đệm 2 cm trước khi chạm, trượt dọc mặt khi di chuyển, và có ma sát tĩnh (`stick` / `stickV` trong `CONTACT_DEFAULT`) để dừng hẳn khi gần như đứng yên. Chỉnh `stick` (0 = tắt, 1 = dừng cứng) nếu muốn vải trôi lâu hơn hoặc dừng nhanh hơn.
- Số đo (tests/hair-contact.mjs, tóc vung vào hình cầu bán kính 8 cm): lún tối đa 10,5 / 82,9 / 27,8 mm → 0 mm; tỉ lệ tốc độ ra / vào khi vung nhanh 1,6 (bị hất thêm năng lượng) → 0,44; gia tốc đỉnh khi chạm vừa 8,9 → 4,7 mm / khung².
- Vẫn thấy tóc xuyên: tăng “Độ dày va chạm thân”. Nếu ở dáng gốc tóc đã nằm trong áo thì collider coi đó là dáng chuẩn (như phys11).


## Cơ thể gốc là một mục chọn được · tỉ lệ xương riêng từng item · màu da
**Cơ thể gốc** nằm đầu danh sách “Đồ đã mặc” (🧍), chọn như mọi item (bấm vào hàng, hoặc bấm thẳng vào thân trên màn hình). Khi chọn nó, cột phải hiện bảng **Chỉnh cơ thể gốc**:
- 🎨 **Màu da**: chọn màu / mẫu nhanh, “Độ phủ màu” (0% = màu gốc), “Áp lên material” (Tự nhận da · Tất cả · một material cụ thể). Màu pha vào `color` của material nên nhân với texture, chạy cùng skin / biểu cảm. Lưu trong json nhân vật: `tone: {color, amt, mat}`; Studio áp lại đúng màu khi dựng cảnh / xuất video.
- **Skin** (texture + biểu cảm), **Tỉ lệ cơ thể** (như cũ, áp lên thân gốc) và **Phần cơ thể** (ẩn mesh bị che) được chuyển vào bảng này.
- Nút 👁 ở hàng Cơ thể gốc = ô “Thân” dưới khung xem.

**Ô “📐 Co giãn theo cơ thể gốc (áp dụng cả bộ)”** của đồ skin:
- **Tick**: hoạt động như cũ — đồ biến dạng giống hệt thân gốc theo “Tỉ lệ cơ thể” của Cơ thể gốc.
- **Không tick**: đồ KHÔNG theo thân gốc; hiện bảng **🧬 Tỉ lệ xương riêng của món này** (cùng các vùng đầu, cổ, vai, ngực, eo, hông, tay, đùi…). Chỉ món đó co giãn theo các vùng xương bạn chỉnh, thân gốc và đồ khác không đổi. Lưu trong json: `items[].shape` (cùng định dạng `body`); vùng để 100% tự được bỏ khi lưu.
- Đồ gắn cứng vào 1 xương (không skin) vẫn không co giãn theo xương được (dùng ô “Tỉ lệ” như cũ).

Kỹ thuật: `body-shape.js` chọn bộ biến dạng cho từng mesh — thân gốc và đồ tick followBody dùng shape thân; đồ không tick dùng `userData.ownShape` (character-kit đặt từ `group.shape`); đồ không có shape riêng giữ nguyên. `skin-kit.js` thêm `applyTone(model, tone)`, `cleanTone`, `defaultTone`.

File thay đổi: js/body-shape.js, js/character-kit.js, js/skin-kit.js, custom.html, studio.html.

## Tỉ lệ xương: chỉnh theo Dài · Rộng · Sâu (mọi vùng)
Mỗi vùng ở “Tỉ lệ cơ thể” (Cơ thể gốc) và “Tỉ lệ xương riêng của món này” giờ có thanh chính + mục **Chỉnh riêng dài / rộng / sâu** (tự mở khi vùng đã chỉnh):
- **Dài** (`y`): theo chiều xương — tay, vai, đùi, cẳng chân, bàn tay, bàn chân; với thân là chiều cao (cổ, ngực, eo, hông, đầu…).
- **Rộng** (`x`) = ngang · **Sâu** (`z`) = trước–sau (bàn chân: Sâu = độ dày). Tính theo trục thế giới ở pose gốc.
- Thanh chính (`k`): thân = nhân vào rộng + sâu; tay / chân / vai = độ dày. Dữ liệu đã lưu trước đây (chỉ có `k`, `x`, `y`, `z` cũ) mở ra giống hệt như cũ.
- **Dài của đoạn xương** (vai, tay, đùi, cẳng chân, cổ, ngực, eo) kéo dãn đoạn đó và **dời cứng phần phía sau** (bàn tay, bàn chân, đầu, vai…) theo nên không hở ở khớp: tay dài ra thì bàn tay ra xa theo; ngực dài ra thì cổ, đầu, vai, tay nâng lên.
- Chỉ sửa đỉnh mesh, xương và animation vẫn nguyên. Hạn chế: bàn tay / bàn chân vẫn xoay quanh khớp gốc, nên kéo dài tay / chân rất nhiều rồi gập cổ tay / cổ chân mạnh thì khớp hơi lệch. Hông chỉ co giãn quanh điểm (không dời phần khác).
- Kiểm thử không cần trình duyệt: `node tests/body-shape.test.mjs`.
File thay đổi: js/body-shape.js, custom.html và studio.html (chỉ đổi `?v=shape2` để trình duyệt nạp bản mới), tests/body-shape.test.mjs (MỚI).

## 🪄 Kịch bản AI trong Film Studio (ý tưởng → cảnh)

Tab **Kịch bản AI** (cạnh tab Nguồn) biến một đoạn ý tưởng thành các cảnh có sẵn nhân vật, hành động, camera, hiệu ứng, thoại và nhạc — dùng đúng thư viện của bạn.

### Cách dùng
1. Gõ ý tưởng, chọn số cảnh (và tổng số giây nếu muốn).
2. **Không cần API key:** bấm “📋 Sao chép prompt”, dán vào Claude / ChatGPT, rồi dán JSON trả về vào ô bên dưới và bấm “✚ Tạo cảnh từ JSON”.
   *(Tùy chọn, nâng cao)* nhập API key Anthropic và bấm “🪄 Tạo bằng Claude” (key chỉ lưu trong localStorage, như token GitHub).
3. Studio thêm cảnh mới vào cuối (hoặc thay toàn bộ nếu tick ô “Thay toàn bộ”). Mục AI bịa ra ngoài danh mục sẽ bị bỏ và liệt kê trong phần cảnh báo.
4. Bấm “🎙 Tạo giọng & căn lại” để sinh giọng và dời timeline theo độ dài thoại, rồi “💬 Tự tạo / cập nhật phụ đề”.

Prompt quá dài, sao chép bị cắt? Bấm **⬇ Tải prompt (.txt)** để lấy file, rồi chép từ file hoặc tải file lên chatbot. JSON dài cũng có thể nạp bằng **📂 Mở file JSON…** thay vì dán.

### Nền ảnh / video từ thư viện
Prompt có thêm **DANH SÁCH NỀN** (id | tên | loại) lấy từ mục **Ảnh nền** và **Video nền** của Kho tài nguyên. AI điền id vào trường `"bgm"` của từng cảnh; Studio tự đặt vào cảnh (tab Nền hiện đúng mục đã chọn, đổi lại được như thường).
- Ảnh → nền **Ảnh**; video → nền **Video** (lặp theo thời gian cảnh); ảnh có chữ `360`, `pano` hoặc `equirect` trong **tên** → nền **🌐 Ảnh 360°**. Muốn AI hiểu là 360° thì đặt tên ảnh có “360”.
- Màu `"bg"` vẫn được giữ làm màu dự phòng (khi file nền chưa tải được).
- AI ghi id / tên nền không có trong thư viện → bỏ, giữ màu nền và liệt kê trong cảnh báo. Nếu AI lỡ ghi id nền vào `"bg"` thay vì `"bgm"` thì Studio vẫn nhận.
- Danh sách nền cắt ở 120 mục đầu để prompt không quá dài. Tên nền càng mô tả rõ (“Phòng học buổi sáng”, “Phố đêm mưa”) thì AI chọn càng đúng.
- Cảnh nối tiếp cùng địa điểm: AI được yêu cầu dùng lại cùng id.
File thay đổi: js/script-kit.js, studio.html, tests/script-kit.test.mjs.

### Thẻ @nhân vật khi gõ ý tưởng
Trong ô **Ý tưởng / cốt truyện**, gõ **@** để mở danh sách nhân vật đã lưu (✦ Custom và nhân vật gốc); gõ tiếp vài chữ để lọc (không cần dấu: `@mai` → Cô Mai).
- Chọn bằng chuột, hoặc ↑ ↓ rồi **Enter / Tab**; **Esc** để đóng. Trên điện thoại bấm nút **“@ Gắn nhân vật”**.
- Ví dụ: `@Cô Mai đi dưới mưa, gặp @Minh, hai người chào nhau rồi cùng bước đi…`
- Dưới ô gõ có chip “Gửi cho AI 2/30 nhân vật”; bấm ✕ trên chip để gỡ thẻ (chữ vẫn giữ lại, chỉ bỏ dấu @).
- **Có gắn thẻ** → prompt chỉ liệt kê đúng các nhân vật đó (kèm dòng yêu cầu không thêm nhân vật khác), nên ngắn hơn và AI không chọn lung tung. Dấu @ được bỏ khỏi câu ý tưởng trong prompt.
- **Không gắn thẻ** → như trước: đưa cả thư viện nhân vật cho AI.
- Khi nạp JSON, Studio vẫn tra theo cả thư viện nên bước “Tạo cảnh” không đổi.
- Tên có dấu cách (“Cô Mai”) vẫn nhận đúng; thẻ dính vào chữ khác (email `a@Hero.com`) không bị tính.
File thay đổi: js/script-kit.js (`findMentions`, `stripMentions`, `buildPrompt`), studio.html (đổi `?v=ai3`), tests/script-kit.test.mjs.

### Lọc clip theo từ khóa (prompt nhẹ hơn)
Thư viện nhiều clip làm prompt rất dài, file .txt vẫn nặng? Gõ từ khóa vào ô **Lọc clip theo từ khóa** (phía trên “Số cảnh”): prompt chỉ liệt kê các clip khớp.
- Không phân biệt hoa-thường và dấu: `chay` khớp “Chạy nhanh”. Khớp theo tên hoặc id clip.
- **Dấu phẩy / chấm phẩy / xuống dòng = HOẶC**: `đi, chạy, ngồi` → clip có “đi” hoặc “chạy” hoặc “ngồi”.
- **Dấu cách = VÀ**: `vẫy tay` → clip có cả “vẫy” lẫn “tay”.
- Dưới ô có dòng đếm trực tiếp: “Gửi cho AI 12/250 clip khớp từ khóa · prompt ≈ 3.037 ký tự”. Không clip nào khớp thì báo đỏ và không tạo prompt.
- Để trống = như trước (gửi tối đa 250 clip đầu). Prompt có ghi chú “Đã lọc theo từ khóa … 12/250 clip” để AI biết danh sách đã được rút gọn.
- Mẹo: kịch bản nào chỉ cần vài kiểu chuyển động thì lọc đúng những kiểu đó; có thể kết hợp với thẻ @nhân vật để prompt ngắn hơn nữa.
File thay đổi: js/script-kit.js (`parseClipFilter`, `filterClips`, `buildPrompt` thêm `animFilter`), studio.html (đổi `?v=ai4`), tests/script-kit.test.mjs.

### 🎬 Phim hoàn chỉnh (mở đầu · diễn biến · kết thúc)
Ở đầu tab **Kịch bản AI** có ô **Kiểu kịch bản**: chọn **🎬 Phim hoàn chỉnh** thay vì **🎞 Cảnh rời** (như cũ). Các bước còn lại (sao chép prompt → dán JSON → Tạo cảnh) giữ nguyên.
Khi chọn phim, hiện thêm: **Thể loại**, **Số tình huống hài tối thiểu** (mặc định 3), **Thông điệp muốn gửi gắm** (để trống = AI tự chọn). Số cảnh 5–30 (tự đặt 8 và 90 giây nếu đang để mặc định), Studio chia ~17% mở đầu · phần lớn diễn biến · ~25% kết thúc.

Prompt phim bắt buộc AI viết đủ:
- **🎣 Hook** — cảnh đầu phải túm người xem trong 5 giây đầu, có hành động / thoại ở giây 0–2, không mở bằng chào hỏi.
- **Mở đầu** — nhân vật chính, điều họ MUỐN, gài sẵn chi tiết nhỏ (`foreshadow`), kết bằng sự kiện khởi động (`incite`).
- **⚔️ Mâu thuẫn & xung đột** — mâu thuẫn bên trong (niềm tin / nỗi sợ) + bên ngoài (người / hoàn cảnh); mỗi cảnh khó hơn cảnh trước, có cú đảo chiều giữa phim và khoảnh khắc tồi tệ nhất (`crisis`).
- **😂 Hài hước** — ≥ N tình huống gây cười rải đều (hài hình thể dùng clip của thư viện, hài thoại, hài tình huống, running gag), không phá căng thẳng; liệt kê vào `gags`.
- **🌀 Kết bất ngờ** — sau cao trào (`climax`) là cú ngoặt (`twist`) không ai đoán được nhưng hợp lý nhờ chi tiết đã gài (`foreshadow` → `payoff`); cấm kiểu “chỉ là giấc mơ”. Cuối cùng là hình ảnh / câu thoại dư âm (`resolve`).
- **🌅 Ý nghĩa & giá trị** — thông điệp 1 câu (`theme`), thể hiện bằng lựa chọn của nhân vật, nhân vật thay đổi từ đầu đến cuối.

JSON phim có thêm: `logline`, `genre`, `hook`, `conflict`, `twist`, `theme` ở cấp phim; mỗi cảnh có `act` (open | develop | end), `beat` (hook, setup, incite, conflict, comedy, escalate, crisis, climax, twist, resolve), `note`, `gags`, `foreshadow`, `payoff`.
Sau khi tạo cảnh:
- Tên cảnh có biểu tượng vai trò ở đầu (🎣 🎬 ⚡ ⚔️ 😂 🔥 💥 🏔️ 🌀 🌅) để nhìn thanh cảnh là thấy nhịp phim.
- Studio in tóm tắt phim (logline, hook, mâu thuẫn, cú ngoặt, thông điệp) và **tự kiểm cấu trúc**: cảnh đầu có bắt đầu trong 3 giây không, có mâu thuẫn / xung đột / crisis, đủ số gag, có twist trong 3 cảnh cuối, twist có gài (`foreshadow`) và bật (`payoff`), có thông điệp, đủ 3 hồi. Mục nào thiếu hiện trong phần ⚠ — dán lại cho AI kèm câu “sửa các mục còn thiếu” là được.
- Gọi API trực tiếp dùng `max_tokens` 16000 cho phim (phim dài hơn cảnh rời).
File thay đổi: js/script-kit.js (`filmPlan`, `checkFilm`, `buildPrompt` thêm `mode/genre/humor/theme`, `normalize` trả thêm `film`), studio.html (đổi `?v=ai5`), tests/script-kit.test.mjs.

### Giới hạn
- AI chỉ **sắp đặt** bằng những gì bạn có (nhân vật, clip, FX, âm thanh); nó không tự tạo chuyển động mới.
- Camera chỉ nhắm vào nhân vật (clip camera hiện có).
- Logic nằm ở `js/script-kit.js`, có test: `node tests/script-kit.test.mjs`.

## Chế độ 2D nét vẽ (Studio)

Biến cả khung hình (nền + nhân vật) thành tranh vẽ tay 2D: tô màu phẳng theo mức sáng, viền mực quanh vật thể, nét run nhẹ và hạt giấy.

- Thêm: Studio › Hiệu ứng › nhóm “Màn hình (điện ảnh)” › **✏️ 2D nét vẽ (hoạt hình tay)**, hoặc nút “✏️ 2D nét vẽ” trong phần hiệu ứng ống kính của clip camera. Là một khối trên timeline: kéo dài / ngắn để chọn đoạn video muốn thành 2D; “Hiện dần / Tắt dần” để chuyển mượt 3D ↔ 2D.
- **Cường độ** = mức pha giữa 3D và 2D (1 = hoàn toàn 2D). Các thanh: độ đậm và độ dày nét viền (px ở 1080p), số mức tô màu (2–10; ít mức = giống tranh cắt giấy), độ phẳng màu (0 giữ bóng 3D), độ mềm mép giữa các mức, độ rực màu, hạt giấy / nét bút chì, run nét vẽ tay, nhịp vẽ lại nét (khung/giây; 12 = kiểu hoạt hình vẽ tay, 0 = đứng yên). Màu nét chọn được (mặc định nâu đen).
- Chạy chung đường hậu kỳ với “Mờ ảo” và “Biến dạng không khí” trong `js/env-kit.js` nên áp cho cả xem trước, chụp ảnh và xuất video; viền đen / nhiễu hạt / tối viền vẫn chạy sau cùng. Nét viền tính từ khác biệt màu giữa các điểm ảnh lân cận (không dùng depth), nên chỗ hai vùng cùng màu và cùng độ sáng sẽ không có nét. Dùng nhiều khối 2D chồng nhau thì khối đậm nhất thắng.
- Mẹo: model sáng đều + màu tương phản rõ cho nét viền sạch nhất; nền ảnh nhiều chi tiết nhỏ sẽ ra nhiều nét, giảm “Độ đậm nét viền” hoặc tăng “Hạt giấy” nếu thấy rối.

## Kịch bản AI: góc quay đa dạng

Mỗi khối `camera` trong JSON AI ngoài `shot` (wide / medium / close / xclose) còn nhận: `angle` (eye, low, high, quarterL, quarterR, profileL, profileR, backL, backR, back) hoặc số `yaw` (−180…180) và `height` (−1…1); `fov` (15–90); `amount` (0–2, độ mạnh của `move`). Các trường này khớp với “Góc ngang / Độ cao camera / FOV” của clip camera trong Studio. Camera vẫn bám vào nhân vật (`target`) nên AI không cần đưa tọa độ. Prompt yêu cầu 2–4 khối camera mỗi cảnh, hai khối liền nhau phải khác cỡ cảnh hoặc góc. “Góc tự do” (`free`) cố ý không đưa cho AI vì cần tọa độ thế giới tuyệt đối; muốn dùng thì chỉnh tay trong Studio.

## Camera Đặc tả / Cận cảnh ghim vào mắt

Clip camera cỡ **Đặc tả** và **Cận cảnh** giờ nhắm và tiến vào (push / vertigo / orbit…) quanh **mắt** thay vì đỉnh đầu. Điểm mắt lấy từ xương mắt của model (tên có “eye”, bỏ qua lông mày / mi / target) và lấy trung bình hai mắt; model không có xương mắt (vd. Mixamo) thì ước lượng = xương đầu + 38% chiều cao đầu (`EYEK` trong `studio.html`, tăng / giảm nếu mắt hay lệch). Toàn cảnh / Trung cảnh giữ nguyên. Cận cảnh vẫn giữ cơ chế không cắt mất đỉnh đầu khi tiến vào. Thanh mới **“Dời khung (− xuống, + lên)”** (`pin`) đẩy cả điểm nhắm lên / xuống theo chiều cao khung hình, dùng để tinh chỉnh khi ước lượng chưa trúng mắt; khác “Độ cao camera” (`hgt`) chỉ nâng / hạ máy quay.


## Tư thế mặc định của nhân vật Custom (thay T-pose)

Trong **Custom nhân vật**, dưới thanh “Xem trước hoạt ảnh” có khối **Tư thế mặc định (Studio)**: chọn một clip → bấm ▶ Phát → bấm Ⅱ tạm dừng ở khung muốn giữ → bấm **📌 Lấy khung đang xem** (đứng yên ở tư thế đó), hoặc **🔁 Lặp clip đang chọn** (vd. clip idle thở / đung đưa, chạy liên tục). **✕ Bỏ** để về T-pose. Nhớ **Lưu & đồng bộ GitHub** — tư thế lưu trong file nhân vật (`idle`: `{clip, time, loop}`).

Trong Studio, nhân vật dùng tư thế này khi chưa có clip hành động nào (trước clip đầu tiên) và khi một clip không lặp đã chạy hết. Clip hành động trên timeline vẫn ưu tiên như cũ. Nhân vật gốc (không phải Custom) không có tư thế mặc định. Mở lại cảnh trong Studio (hoặc tải lại trang) sau khi lưu nhân vật để nhận tư thế mới.

## Clip mẫu: đứng thở / nói chuyện / nghe

Thư mục `library/animations/` có 6 clip tạo sẵn (danh mục Idle, xương Mixamo nên retarget cho mọi nhân vật như clip Mixamo thường): *Đứng thở · tay thả tự nhiên*, *dồn trọng tâm*, *chắp tay trước bụng*, *Nói chuyện · nhẹ nhàng (một tay)*, *sôi nổi (hai tay)*, *Đứng nghe · gật đầu nhẹ*. Danh sách nằm ở `library/sample-animations.json`; Custom nhân vật và Studio tự gộp vào danh sách clip (không cần sửa `manifest.json`, id trùng thì bỏ qua). Muốn dùng làm tư thế mặc định: Custom nhân vật → chọn clip → 🔁 Lặp clip đang chọn. Clip chạy lặp mượt (khung cuối = khung đầu), chưa có chuyển động ngón tay.

## 💬😀 Kịch bản AI: phụ đề và biểu cảm trong JSON

Mỗi cảnh trong JSON có thêm:
- `"speech": [{ "who": "A", "text": "...", "start": 1 }]` → Studio tạo **khối giọng đọc** và **tự tạo luôn một khối phụ đề** (tên người nói + lời thoại, kiểu chữ lấy từ cài đặt phụ đề của Studio). Phụ đề gắn với giọng (`from`), nên sau khi bấm “🎙 Tạo giọng & căn lại” hãy bấm “💬 Tự tạo / cập nhật phụ đề” ở tab Nguồn để phụ đề khớp giờ giọng thật.
- `"subtitles": [{ "who": "A", "text": "Sáng hôm sau…", "start": 0, "dur": 3 }]` → chú thích / lời dẫn không có giọng đọc (`who` bỏ trống = không hiện tên). Các dòng chồng giờ tự xếp sang track phụ đề khác.
- `"expressions": [{ "who": "A", "expr": "<id hoặc tên biểu cảm>", "start": 0, "dur": 3 }]` → đổi nét mặt theo cảm xúc. Chỉ có khi nhân vật Custom đã gắn skin có biểu cảm (danh sách biểu cảm được đưa vào prompt cho đúng nhân vật); nhân vật chưa có skin thì AI không viết mục này.
- Tắt phụ đề tự động: truyền `subs: false` cho `SKIT.normalize` (ctx).
- Test: `node tests/script-kit.test.mjs`.

## ✨ Kịch bản AI: tự sáng tạo hành động (xương cả cơ thể)

Tab **Kịch bản AI** có ô **“Hành động của nhân vật”**:

| Chế độ | AI làm gì |
|---|---|
| 📚 Chỉ dùng clip có sẵn | Như cũ: chỉ chọn clip trong thư viện. |
| ✨ Ưu tiên clip có sẵn · thiếu thì tự sáng tạo (mặc định) | AI phân tích nội dung → có clip thật sự khớp thì dùng, **không có thì tự thiết kế** chuyển động. |
| 🎨 AI tự sáng tạo toàn bộ | Không gửi danh sách clip thư viện (prompt nhẹ hơn); mọi hành động do AI thiết kế. Hành động đã tạo trước đó trong phim vẫn được liệt kê để dùng lại. |

**AI viết gì.** Ngoài `scenes`, JSON có thêm khối `customActions`. Mỗi hành động là các **key** (tư thế) theo thời gian; mỗi key ghi **góc (độ)** của các khớp: `hips`, `spine`, `spine1`, `spine2`, `neck`, `head`, `lSho`/`rSho`, `lArm`/`rArm`, `lFore`/`rFore`, `lHand`/`rHand`, `lUp`/`rUp`, `lLeg`/`rLeg`, `lFoot`/`rFoot` (20 xương), cộng `root` (`x`, `z`, `lift`). Trong cảnh, `actions[].clip` trỏ tới `id` của hành động đó (hoặc viết thẳng `"custom": {…}` trong action). Quy ước góc chi tiết nằm sẵn trong prompt (hàm `actionGuide` ở `js/action-kit.js`): VD tay `elev` 0 = buông, 90 = ngang, 180 = giơ trời; `az` 0 = ra trước, 90 = dạng ra bên; gối `bend` 90 = gập vuông; `hips.bend −90` = nằm ngửa.

**Studio chạy thẳng.** Bấm “Tạo cảnh từ JSON” → Studio kiểm tra từng hành động (kẹp góc theo giới hạn cơ thể người, bỏ xương / tham số lạ và báo cảnh báo), lưu **định nghĩa gọn** vào dự án (`P.genClips`, vài KB mỗi hành động) rồi dựng clip xương khi phát / xuất video. Hành động hiện chung danh sách clip với dấu ✨ — chọn, thay thế, kéo dài, lặp như clip thường, và dùng lại cho nhân vật khác (retarget như clip thư viện). Nhập lại cùng kịch bản thì dùng lại hành động cũ; cùng `id` nhưng nội dung khác thì thêm `-2`, `-3`… không ghi đè.

**Tự chạm sàn.** Mỗi khung, Studio dựng khung xương theo tỉ lệ Mixamo, tìm điểm thấp nhất (chân, mông, lưng, tay…) rồi tịnh tiến hông cho vừa chạm sàn: ngồi, quỳ, ngồi xổm, nằm, chống tay đều đúng độ cao, không bay / không lún. Muốn nhảy thì khai `root.lift` (mét). Đặt `"ground": false` trong hành động để tắt tự chạm sàn.

**Nội suy.** Mặc định `flow` (mượt liên tục, không vọt qua giá trị key); mỗi key có thể đặt `ease`: `smooth` · `linear` · `in` · `out` · `back` (vọt nhẹ) · `hold` (giữ dáng rồi bật). `loop: true` tự khép vòng cho liền mạch. Tham số không ghi bắt đầu từ dáng đứng thả lỏng.

**Giới hạn.** Chưa có ngón tay, mặt (biểu cảm vẫn dùng tab Skin & biểu cảm) và không có chạm vật thể (cầm đồ, ngồi lên ghế bằng mô hình): chân vẫn chạm **sàn**, nên ngồi ghế cao thì đặt ghế khớp độ cao hông hoặc chỉnh `root.lift`. Tối đa 24 hành động / kịch bản, 48 key / hành động, 30 giây / hành động. Chất lượng chuyển động phụ thuộc AI: nếu dáng lạ, xem cảnh báo sau khi tạo rồi nhờ AI sửa key tương ứng.

Test: `node tests/action-kit.test.mjs` (quy ước trục, đối chiếu với clip thư viện, chạm sàn, nội suy, nối vào kịch bản).

## 🎭 Biểu cảm theo mesh · chỉnh UV (trang Custom)

Ở Custom › cột phải › **Cơ thể gốc** › mục **Skin**: chọn skin (có ảnh nền) thì hiện hộp **“Biểu cảm theo mesh · chỉnh UV”**.

1. **Chọn mesh**: tick mesh muốn phủ biểu cảm. Bấm tên mesh trong danh sách, hoặc bấm thẳng lên mô hình, để chọn mesh cần chỉnh (mesh được viền vàng). Không tick mesh nào = phủ cả material như trước.
2. **Ảnh tham chiếu**: khung vuông hiện ảnh skin nền + biểu cảm đang xem thử (đổi ở ô “Ảnh tham chiếu”), đặt đè lên **lưới UV màu tím** của mesh. Khung vàng đứt = viền ảnh sau khi chỉnh, chấm vàng lớn = tâm xoay, chấm nhỏ = mép trên của ảnh.
3. **Chỉnh**: kéo trong khung để dời · lăn chuột để thu phóng · giữ Shift + kéo để xoay; hoặc dùng thanh trượt / ô số (Vị trí X, Y · Phóng X, Y · Xoay°), nút Lật ngang / dọc, Về giữa, Đặt lại mesh. Mọi thay đổi hiện **ngay trên mô hình**.
4. **Lưu**: bấm Lưu nhân vật như thường; cấu hình nằm ở `skin.meshes` trong file nhân vật. Studio dùng chung `skin-kit.js` nên tự đọc lại cấu hình này.

Ghi chú: vị trí/phóng tính theo khung UV (1 = cả ô 0–1), trục Y hướng xuống như ảnh. “Ngoài ảnh” chọn *kẹp mép* (kéo dãn viền ảnh) hoặc *lặp lại*. Mesh nhiều material: biểu cảm phủ lên mọi material của mesh đó.

**UV riêng cho từng biểu cảm + cảm ứng hai ngón.** Khi ô “Ảnh tham chiếu” đang để *Chỉ skin nền*, bạn chỉnh **UV chung** của mesh. Chọn một biểu cảm rồi chỉnh thì UV được lưu **riêng cho biểu cảm đó** (`skin.exprUv`); biểu cảm nào chưa chỉnh riêng sẽ dùng UV chung. Nút “↺ Về UV chung” xoá UV riêng của biểu cảm đang chọn. Studio tự đổi UV khi biểu cảm trên timeline đổi. Trên điện thoại: 1 ngón kéo để dời; 2 ngón chụm/xoè để phóng, xoay hai ngón để xoay, kéo hai ngón để dời.

## Vẽ lên texture (cọ, chọn màu, tẩy, đổ màu)
**Kho skin** (`skins.html`) → mở một skin → nút **🖌 Vẽ lên ảnh nền** (ở mục Ảnh texture nền) hoặc **🖌 Vẽ** dưới từng biểu cảm. Trình vẽ mở toàn màn hình; bấm **💾 Ghi đè bản cũ** để thay ảnh trong skin bằng bản vừa vẽ.
- **Công cụ**: Cọ (B) · Tẩy (E) · Chọn màu / pipette (I, hoặc giữ Alt khi đang dùng cọ) · Đổ màu (G, có dung sai) · Kéo (H, hoặc giữ Space / chuột giữa).
- **Loại cọ**: Tròn (chỉnh độ cứng) · Vuông pixel · Bút dẹt (chỉnh góc) · Phun sơn · Phấn / cọ khô · Bọt biển. Tẩy dùng chung các loại cọ này.
- **Thông số**: Độ to 1–600 px (phím [ ]) · Độ đậm (opacity) · Độ cứng · Làm mượt nét · Đối xứng trái–phải · Cảm ứng lực bút (kích thước theo lực nhấn).
- **Màu**: ô chọn màu + nhập mã hex, bảng màu có sẵn (kèm tông da), 18 màu dùng gần nhất, nút 🎯 lấy màu bất kỳ trên màn hình (trình duyệt hỗ trợ EyeDropper).
- **Độ đậm tính theo từng nét**: một nét tự đè lên chính nó không bị đậm dần; chỉ khi bạn nhấc bút rồi vẽ nét mới thì mới chồng màu.
- Hoàn tác / làm lại (Ctrl+Z / Ctrl+Shift+Z), zoom (lăn chuột, nút −/＋, 0 = vừa khung, 1 = 100%, hai ngón tay trên điện thoại), **↺ Hoàn nguyên** về bản đã lưu gần nhất, **⬇ Tải PNG** để lấy bản sao về máy.
- Vẽ biểu cảm: ảnh nền hiện bên dưới để căn vị trí (tắt được bằng ô “Hiện ảnh nền bên dưới”). Ảnh biểu cảm PNG nền trong suốt vẫn giữ trong suốt; dùng Tẩy để xoá về trong suốt.
- **Cách ghi đè**: tải PNG mới (kích thước giữ nguyên) → skin trỏ sang file mới → xóa file cũ, giống nút “Thay ảnh”, nên không bị cache bản cũ. Ảnh lưu luôn là PNG (tối đa 20 MB). Cần GitHub token như các thao tác sửa khác.
- Phạm vi: vẽ trực tiếp trên ảnh texture 2D (UV). Texture “Mặc định” nằm trong file GLB của nhân vật chưa vẽ được — muốn vẽ, xuất ảnh texture đó thành ảnh rồi thêm làm ảnh nền của một skin.

File thay đổi: js/paint-kit.js (MỚI, độc lập, không phụ thuộc three / GitHub), skins.html.

## Nhập ảnh gộp biểu cảm (1 ảnh chứa nhiều biểu cảm)
**Kho skin** → mở skin (cần có ảnh nền) → mục Biểu cảm → **🧩 Nhập ảnh gộp** → chọn ảnh gộp. Cửa sổ nhập mở ra:
1. **Cắt lưới**: tự đoán số cột × hàng (ví dụ 4 × 3), sửa lại nếu sai.
2. **Xóa nền & căn**: nền của ô được xóa (chỉ phần nền nối liền với viền ô; tròng trắng, trong miệng… được giữ; má hồng giữ dạng mờ). Kéo trên ảnh để dời, lăn chuột / thanh “Cỡ” để phóng, bật “Chồng mờ 50%” để căn mắt – miệng khớp ảnh nền. Phép căn dùng chung cho mọi ô.
3. **Chọn biểu cảm**: tick ô cần nhập, đặt tên từng biểu cảm, bấm **Nhập … biểu cảm vào skin**. Mỗi ô thành một ảnh PNG trong suốt cùng cỡ ảnh nền (đúng khung UV) và tải lên như biểu cảm thường.
- Sau khi nhập, mỗi biểu cảm vẫn dùng được 🗣 Miệng / 👁 Mắt để khoanh vùng nhép / nháy; 🖌 Vẽ để chỉnh lại từng ảnh.
- Cần đúng bố cục: các ô trong ảnh gộp phải cùng một bố cục khuôn mặt (mắt, miệng cùng chỗ giữa các ô), nếu không từng ô phải nhập riêng.

File thay đổi: js/sheet-kit.js (MỚI), skins.html.

### Nhiều ảnh gộp (Atlas 36 biểu cảm)
- Mục 3 có **Bộ tên**: Atlas 01–04 theo prompt “36 biểu cảm” (thứ tự trái → phải, trên → dưới, 9 ô mỗi Atlas). Tự chọn Atlas đầu tiên chưa có trong skin, nên nhập lần lượt 4 ảnh là tên tự khớp. Vẫn sửa được từng tên.
- Tên "Bình thường" (Atlas 01, ô 1) được Studio dùng làm biểu cảm mặc định; AI viết kịch bản cũng chọn biểu cảm theo tên → nên để tên đúng, không trùng.
- **Nhớ phép căn + lưới** sau mỗi lần nhập (cùng cỡ ảnh nền): ảnh gộp tiếp theo mở ra là căn sẵn; nút “Đặt lại căn” để về mặc định.
- Tên trùng với biểu cảm đã có (hoặc trùng nhau trong danh sách) sẽ được hỏi xác nhận trước khi nhập.
- Ảnh gần vuông tự lấy lưới 3 × 3.
- Căn ô trên điện thoại: **1 ngón** dời · **2 ngón** chụm / xoè để phóng, xoay hai ngón để xoay, kéo hai ngón để dời. Máy tính: kéo dời, lăn chuột phóng, Shift + kéo xoay. Có thêm thanh “Xoay” (±180°), lưu cùng phép căn.
- **Che ảnh nền quanh mặt** (mặc định 90): nếu ảnh nền của skin đã vẽ sẵn mắt / mày / miệng / má, ảnh biểu cảm trong suốt sẽ để chúng lọt qua → bị chồng hai lớp mắt. Mục này phủ màu nền của ô lên vùng quanh mặt (viền mờ) để che chúng. Ảnh nền đã xóa sạch mặt (chỉ còn da) thì đặt 0 để tránh lộ vệt elip khi màu nền hai ảnh lệch nhau. Cách gốc rễ: dùng 🖌 Vẽ xóa mắt / mày / miệng trên ảnh nền.

## Vùng mắt trái / phải (skin)
- Dữ liệu skin / biểu cảm có thêm `eyeL` (mắt trái) và `eyeR` (mắt phải), cùng định dạng `{x, y, w, h, a, min, f}` như vùng miệng. Mỗi mắt co độc lập khi nháy.
- Thứ tự ưu tiên cho một biểu cảm: `eyeL` / `eyeR` của biểu cảm → `eyeL` / `eyeR` mặc định của skin → (dữ liệu cũ) `eye` một vùng chung. Skin cũ chỉ có `eye` vẫn nháy bình thường; nút "👁 Mắt (cũ)" chỉ hiện khi biểu cảm còn vùng cũ để bạn xem / xóa. Khoanh `eyeL` / `eyeR` cho biểu cảm thì vùng cũ của biểu cảm đó không còn được dùng.
- Nhớ khoanh **đủ hai bên** (có thể "Lưu làm mặc định cả skin" cho mỗi bên). Mới khoanh một bên thì chỉ mắt đó nháy.
- Sau khi cập nhật bấm ↻ Làm mới thư viện ở Studio. Các trang đã đổi `skin-kit.js?v=uv3` để trình duyệt tải bản mới.

## Đổi nhân vật trong studio
Studio → tab **Nhân vật** → mục "Trong cảnh" → bấm **⇄ Đổi** cạnh nhân vật cần thay → bấm một nhân vật khác (Custom hoặc gốc) trong danh sách. Model được thay tại chỗ, giữ nguyên vị trí, xoay, tỉ lệ, clip, keyframe, khối giọng đọc / biểu cảm. Tên được đổi theo nhân vật mới trừ khi bạn đã tự đặt tên. Bấm "Huỷ" để thoát chế độ đổi. Biểu cảm chỉ hiện nếu nhân vật mới có skin.

File thay đổi: studio.html.

## ✋ Tạo clip thủ công (chỉnh từng xương)
Tab **Clip** → chọn một nhân vật → nút **✋ Tạo clip thủ công (chỉnh từng xương)** (nằm trên khối "✨ Tạo clip tùy chỉnh bằng AI"). Màn hình chuyển sang trình tạo clip: bảng xương thay cho bảng bên phải, timeline clip thay cho timeline phim; khung 3D vẫn hiện nhân vật đang được chỉnh.
- **Chọn xương** (Thân, Đầu, Tay trái / phải, Chân trái / phải, Dịch chuyển cả người) → kéo thanh trượt hoặc gõ số. Chấm cam trên nút xương = xương đó đã có key.
- **Key tự đặt theo từng xương**: chỉnh một thanh trượt tại đường đỏ, studio chỉ ghi key cho đúng tham số đó (xương khác không bị thêm key). Tham số chưa có key thì giữ dáng mặc định. Dời đường đỏ (bấm / kéo trên thước giây) sang thời điểm khác rồi chỉnh tiếp: các key tự nối thành chuyển động mượt.
- **Timeline**: dòng "Tất cả key", dòng của xương đang chọn và từng dòng cho mỗi tham số của xương đó. Kéo ◆ để dời key; ◆ Thêm key xương (đặt key cho xương đang chọn, giữ nguyên số đo hiện tại), ◆ Key cả người (đặt key cho tất cả xương, xương nào đã có key thì giữ nguyên), ⧉ Nhân đôi, 🗑 Xóa key xương (chỉ bỏ key của xương đang chọn tại đường đỏ), 🗑 Xóa cả key (bỏ mọi xương trong key đó), ◀ Key / Key ▶ để nhảy giữa các key; chọn kiểu nội suy (mượt, đều, giữ rồi nhảy…) cho đoạn bắt đầu từ key đang chọn. Có ↶ ↷ hoàn tác / làm lại và thanh Zoom.
- **▶ Chạy thử** phát clip trên nhân vật; đường đỏ chạy theo. Dừng lại để chỉnh tiếp tại đúng thời điểm đó.
- Tùy chọn: độ dài (0,5–30 s), **Lặp được**, **Tự chạm sàn** (bỏ tick nếu muốn nhảy khỏi sàn), tab "Dịch chuyển" để đi tới / lùi, sang ngang hoặc nhấc người lên.
- **⇋ Sang bên kia** chép số đo tay / chân sang bên đối xứng; **↺ Đặt lại** đưa xương về dáng mặc định tại đường đỏ.
- **➕ Thêm vào dự án & timeline**: lưu clip trong dự án (hiện trong danh sách clip với dấu ✨) và đặt luôn lên timeline của nhân vật tại đường đỏ; bấm lại sau khi chỉnh tiếp thì cập nhật clip cũ. **☁ Lưu lên Git** giống clip AI: clip vào thư viện, dùng được ở dự án khác (cần token ở trang Thư viện).
- Có bản nháp AI đang xem thử? Nút **✎ Chỉnh tay bản nháp** mở bản nháp đó để sửa tiếp.
- Tối đa 48 key mỗi clip. Chọn đối tượng khác trong khung 3D sẽ thoát trình tạo (hỏi xác nhận nếu chưa lưu khi bấm ✕ Thoát).
- Clip dựng bằng góc khớp của 20 xương (cùng hệ với clip AI) nên chạy trên mọi nhân vật; không chỉnh được ngón tay, tóc hay xương phụ.
- Kiểm thử lõi: `node tests/clip-maker.test.mjs`.

### 🤖 Nhờ AI thiết kế ngay trong trình tạo clip
Đầu bảng xương có mục **🤖 Nhờ AI thiết kế (Claude, ChatGPT, Gemini, Dola…)**:
1. Gõ mô tả hành động (vd "gãi đầu bối rối rồi nhún vai, khoảng 3 giây"). Tick **Gửi kèm clip hiện tại** nếu muốn AI sửa tiếp clip đang làm thay vì làm mới.
2. **📋 Sao chép prompt cho AI** → dán vào chatbot nào cũng được (prompt có đủ quy ước góc khớp, ví dụ và định dạng JSON cần trả về).
3. Dán câu trả lời của AI vào ô số 2 (có kèm chữ giải thích hoặc hàng rào ```json cũng được) → **🎬 Áp dụng & chạy thử**: clip thay vào trình chỉnh, chạy thử ngay trên nhân vật; góc vượt giới hạn cơ thể bị kẹp lại và có cảnh báo.
4. Chỉnh tiếp bằng tay (xương, key, timeline) hoặc ↶ hoàn tác về bản trước khi áp dụng.
Hàm thuần: `aiPrompt`, `parseAI`, `compactDef` trong js/clip-maker.js (có test).

### Ở trang Thư viện (index.html)
Animation → **＋ Thêm clip** → ô "…hoặc tự tạo clip từ đầu": chọn nhân vật xem trước → **✋ Tạo clip thủ công**. Mở trình tạo clip toàn màn hình (khung 3D bên trái, bảng xương bên phải, timeline bên dưới) với cách dùng như trong Studio. Kéo chuột trong khung 3D để xoay camera. Bấm **☁ Lưu lên Git & danh sách clip** (cần token ở ⚙ Cài đặt): clip được lưu cùng thumbnail và đăng ký vào thư viện; bấm lưu lại sau khi chỉnh tiếp thì cập nhật đúng clip đó. Clip lưu kèm dữ liệu góc khớp (`action`) trong file JSON; hiện chưa có nút mở lại clip đã lưu để chỉnh tiếp.
File thay đổi: js/clip-maker.js (MỚI), studio.html, index.html, tests/clip-maker.test.mjs (MỚI).

## AI diễn xuất tự nhiên (12 nguyên tắc animation)

Prompt "hành động tự sáng tạo" (`actionGuide` trong `js/action-kit.js`, dùng cho cả Clip Maker lẫn kịch bản JSON) có thêm mục **NGUYÊN TẮC DIỄN XUẤT**: AI được dặn áp dụng chuẩn bị (anticipation), chồng chéo / kéo theo (các khớp tới đích lệch nhau: hông → lưng → cổ → đầu → tay), dư chấn (settle, ease `back`), vào chậm ra chậm và nhịp theo cảm xúc, cung chuyển động, hành động phụ (thở, dồn trọng tâm khi giữ dáng), bất đối xứng, cường điệu vừa đủ, tạo dáng theo tính cách. Squash & stretch không áp dụng cho khung xương.

- Có thêm công thức mẫu đã kiểm bằng khung xương: **cúi người / cúi chào** (15° / 30° / 45°), **chắp tay trước bụng**, **ngượng ngùng chắp tay cúi đầu**, **ngượng che mặt**.
- Mẫu JSON trong prompt đổi thành "Cúi chào lịch sự" (chuẩn bị → thân đi trước → cổ đầu trễ → tay trễ → dư chấn → giữ dáng có thở → ngẩng lên chậm).
- Mẹo: mỗi tham số có đường cong riêng nên một key chỉ cần ghi khớp muốn đổi; lệch `t` giữa các nhóm khớp là cách tạo chồng chéo.
- Giới hạn vẫn như cũ: chưa có ngón tay, biểu cảm mặt, chạm vật thể; chất lượng còn phụ thuộc AI bạn dùng. Thử mô tả như "cúi chào lịch sự", "ngượng ngùng che mặt", rồi bấm sửa clip để AI tinh chỉnh tiếp.
- Test: `node tests/acting-guide.test.mjs`.

### Bước 0 "nghĩ như diễn viên" + cảm xúc giận (bản 6)

- Prompt buộc AI nghĩ thầm trước khi dựng key: liệt kê 3–5 hành vi người thật hay làm với cảm xúc đó, chọn 2–3, xếp thành chuỗi đầu – giữa – cuối, rồi mới đổi thành key. Có bảng gợi ý hành vi cho giận, ngượng, buồn, vui, sợ / giật mình.
- Công thức mới đã kiểm bằng khung xương: **chống nạnh** (cổ tay ngang eo, khuỷu dạng ~0.38 m), **dậm chân** (chân nhấc ~0.18 m, thân không bị kéo lên / lún; hạ chân nhanh ease `in`, dư chấn ease `back`), **thở hắt ra**, **giận nén** (hít vào → dồn xuống → run nhẹ → thở hắt) và **giận bùng** (hít vào → bùng → dậm chân → dư chấn).
- Công thức "giận" một dòng cũ được thay bằng hai công thức trên. Chưa có ngón tay nên "nắm tay" thể hiện bằng cẳng tay gập + cổ tay hơi gập; cau mày / nghiến răng vẫn dùng tab Skin & biểu cảm.
- Chống nạnh kiểm được vị trí cổ tay và khuỷu, chưa kiểm được bàn tay chạm hông (chưa có va chạm bàn tay).

### Xoay vòng / đi xoay vòng, clip nhiều pha (bản 7)

- Nguyên nhân clip "xoay một vòng vui vẻ" trông như bệ xoay: prompt chưa có công thức xoay, `hips.twist` chỉ tới ±180° nên AI xoay cả người như một khối, chân khép, không bước. Giờ có công thức **Xoay một vòng vui vẻ** (nhún chuẩn bị → kiễng gót, tay dang → xoay với hai chân bước luân phiên → nhún đỡ → dư chấn) và **Đi / chạy xoay vòng tròn** (hướng + `root.x`, `root.z` đi theo vòng tròn bán kính R).
- Xoay trọn 360° dùng key `+180` rồi key sát sau (0.03 s) `-180` với ease `hold`: hai hướng này trùng nhau nên không giật. Đã kiểm bằng test: xoay đủ 360°, không khung nào nhảy hướng quá 14°, có nhấc chân bước, đi vòng về đúng chỗ xuất phát.
- Clip có xoay quanh trục đứng phải để `lockLegs: false` (bỏ tick "Khóa chân" trong Clip Maker); lời nhắc cuối prompt đã thêm "xoay người / xoay vòng / quay tròn".
- Số key: động tác nhiều bước chân / nhiều pha cần 12–24 key (tối đa 48) và mỗi lần đổi pha phải có ≥ 2 key trung gian.
- Chưa làm: công thức trượt ngã, đứng dậy từ nằm, chạy.

### Cảnh báo tự động sau khi AI sinh clip (bản 8)

Bấm "Áp dụng & chạy thử" xong, dưới thông báo sẽ có thêm các dòng `⚠ Gợi ý:` (hàm `lintAction` trong `js/action-kit.js`, gom qua `aiNotes` trong `js/clip-maker.js`). Chỉ là gợi ý, clip vẫn chạy bình thường. Áp dụng cho mọi hành động, không riêng xoay:

- Thân đổi nghiêng / gập hơn 60° trong 0.4 s (đứng ↔ nằm, ngã, bật dậy) mà thiếu key trung gian.
- Còn bật "Khóa chân" nhưng hips xoay (twist ≥ 45°) hoặc nằm / nghiêng / gập (≥ 60°): chân không xoay / không nằm theo.
- hips.twist nhảy hơn 200° giữa hai key mà không có `hold`: thân sẽ quay ngược.
- Mô tả có "xoay / đi một vòng" nhưng thân chưa xoay đủ ≈ 360°.
- Mô tả có đi, chạy, bước, nhảy, dậm, trượt, ngã… mà hai chân gần như đứng yên; có đi / chạy mà nhân vật không dịch chuyển.
- Đứng yên hoàn toàn từ 1.5 s trở lên (dễ trông như tượng); clip dài mà quá ít key.

Cách dùng: thấy cảnh báo nào thì dán nguyên dòng đó cho AI kèm JSON và nhờ sửa đúng chỗ ấy. Lưu ý lint chỉ nhìn hình học nên không phát hiện được dáng "không giống" về cảm xúc; trường hợp đó vẫn cần xem clip.

### Sửa lỗi: tab Animation bấm Chi tiết / Sửa không phản ứng (bản 9)

- Nguyên nhân: trong `index.html` thiếu một thẻ `</div>` ở cuối cửa sổ "Thêm animation clip", nên cửa sổ **Chi tiết** và khung **Tạo / sửa clip** bị nằm lọt bên trong cửa sổ đó. Cửa sổ cha đang ẩn nên con có bật cũng không hiện; bấm **Thêm clip** làm cửa sổ cha hiện ra thì chúng mới hiện theo.
- Đã thêm `</div>` đúng chỗ. Test mới `tests/index-structure.test.mjs` kiểm bốn lớp phủ (settingsModal, importModal, detailModal, cmOv) phải nằm ngang hàng nhau, không lọt vào nhau.
- Đã tăng số phiên bản import (`action-kit.js?v=ak3`, `clip-maker.js?v=cm7`) trong `index.html` và `studio.html` để trình duyệt không dùng bản cũ trong cache. Nếu `js/script-kit.js` của bạn cũng import `action-kit.js?v=ak2` thì đổi thành `?v=ak3` cho prompt của Studio dùng bản mới.


## Nhờ AI tạo ảnh (Kho tài nguyên)
Kho tài nguyên → thanh trái → **🤖 Nhờ AI tạo ảnh** (hoặc mở `library.html?ai=pano`, `?ai=normal`, `?ai=expr`). Không cần API key: tạo prompt chuẩn → dán vào Claude / ChatGPT / Gemini / Dola… → tải ảnh về → kiểm tra rồi đưa vào kho.
- **🖼️ Ảnh thường**: cảnh nền 2D (có khu sàn phẳng cho nhân vật đứng + mốc tỉ lệ người: cửa ~2 m, bàn ~0,75 m → nhân vật đưa vào không quá to, không lún / lơ lửng) hoặc đồ vật rời nền trơn.
- **🌐 Ảnh 360° chuẩn**: prompt equirectangular 2:1, máy cao 1,5 m, khu đứng 4 × 4 m cách máy 2 m, mỗi hướng 1–3 vật. Số mét được quy ra % vị trí trên ảnh bằng phép chiếu thật (vd. 38–63% ngang, 58–70% dọc). Bước ③: ép về 2:1, làm mượt mép nối trái–phải (đo độ lệch mép trước / sau), làm phẳng đỉnh / đáy, xem chỗ nối (dịch nửa vòng) và khung vùng nhân vật đứng (đỏ, phải trống) rồi tải lên mục **Ảnh nền** (tên thêm “(360°)”). Trong Studio: Nền → 🌐 Ảnh 360° → Thư viện GitHub; “độ cao máy chụp” = số mét đã nhập.
- **🙂 Ảnh biểu cảm (36)**: 4 prompt Atlas (9 biểu cảm / atlas, lưới 3 × 3, tên khớp bộ 36 trong Skin & biểu cảm), mỗi biểu cảm có công thức mắt – mày – miệng riêng. Atlas 02–04: đính kèm cả ảnh gốc lẫn Atlas 01 để giữ tọa độ. Có ô chọn màu nền (màu da). Ảnh nhận về được phủ lưới 3 × 3 để kiểm tra, rồi nhập ở trang Skin & biểu cảm.
- Prompt có hai bản English / Tiếng Việt; nút “Tải .txt” khi sao chép bị cắt.

File thay đổi: js/ai-image-kit.js (MỚI), library.html, tests/ai-image-kit.test.mjs (MỚI). Kiểm thử lõi (không cần trình duyệt): `node tests/ai-image-kit.test.mjs`.

## Studio › Đổi cả bài › Chép bối cảnh: nền 360° kèm thông số
Tích “Nền” giờ chép luôn thông số ảnh 360° của cảnh nguồn (xoay, độ sáng, ánh sáng phản chiếu, khoá nền, thu phóng, nền co giãn, độ cao máy chụp / gắn sàn, nâng hạ nền) sang cảnh đích; trước đây chỉ chép ảnh. Bầu cảnh, sương, cây cối… vẫn chỉ chép khi tích “Môi trường”. File thay đổi: studio.html.

## 📎 Dính đồ vật / nhân vật vào nhân vật (Studio)
Đặt đường đỏ tại lúc muốn dính → chọn đồ vật (hoặc nhân vật được dính vào) → bấm **📎 Dính** trên thanh timeline. Ở tab Thuộc tính chọn vật đem dính, nhân vật, chỗ dính, cỡ, độ lệch và góc xoay. Kéo / kéo dãn / Split khối để đổi thời gian; hết khối thì vật về chỗ cũ. File: js/attach-kit.js (MỚI), studio.html.

## Danh mục Đầu: thay đầu thân gốc, biểu cảm như khuôn mặt
Danh mục **Đầu** (`head`, 🗣️) nằm đầu danh sách đồ (Kho tài nguyên và Custom). Dùng khi thân gốc **không có đầu** hoặc muốn đổi sang đầu khác.
- **Gắn**: mặc định vào xương `head`. Đầu có skin cùng bộ xương thì chạy theo xương như áo / quần; đầu không skin thì gắn cứng vào xương đầu (chỉnh Vị trí / Xoay / Tỉ lệ ở bảng bên phải).
- **Biểu cảm**: chọn skin ở Custom → mesh của đồ “Đầu” nhận đúng texture ghép của skin (ảnh nền + biểu cảm + nháy mắt + nhép miệng, kể cả khi Studio chạy clip biểu cảm / giọng đọc). **UV của đầu phải cùng khung UV với ảnh skin** (giống khuôn mặt thân gốc). Ưu tiên mesh có tên / material chứa face, head, skin, mặt, đầu; không có thì mọi mesh có UV.
- **Thân không đầu**: ở “Áp lên material” chọn **Không phủ lên thân (chỉ đồ “Đầu”)** → biểu cảm chỉ chạy trên đầu, không đè lên texture thân. Thân không có material nào thì tự chọn như vậy.
- **Ẩn đầu gốc**: lần đầu thêm đồ “Đầu”, mesh thân gốc tên giống head / face / eye / mouth / teeth… tự bị ẩn (tóc giữ lại). Chỉnh lại ở “Phần cơ thể”. Studio giờ áp luôn danh sách phần đã ẩn này.
- Không là collider của tóc / đuôi (như mũ, mặt nạ).
- Chưa có: màu da (“Màu da”) không tự áp lên đầu thay thế; chỉnh bằng màu / độ bóng riêng của món.

File thay đổi: js/character-kit.js, js/skin-kit.js, js/body-collider.js, custom.html, studio.html, skins.html (đổi số phiên bản import).

## Trang Texture đầu (texture-dau.html): ảnh khuôn mặt → tự trải UV
Mở từ Kho tài nguyên / Skin & biểu cảm / Custom. Mục tiêu: có một mô hình đầu + một ảnh khuôn mặt (mắt, mày, mũi, miệng vẽ sẵn trên nền da) → UV tự tính để ảnh nằm đúng lên mặt, xuất GLB có texture nhúng.
1. **Mô hình đầu**: chọn file (.glb .gltf .fbx .obj …), kéo thả vào khung 3D, hoặc lấy từ Kho (danh mục “Đầu”). Mesh tên giống mặt / đầu / da được tick sẵn, tóc không tick; chỉnh trong danh sách mesh.
2. **Ảnh khuôn mặt**: chọn file, hoặc chọn ngay ảnh nền / biểu cảm của một skin có sẵn; ảnh vuông, viền ngoài là màu da phẳng (trang tự chọn góc phẳng nhất để tô sau gáy / hai bên). Ảnh quá 2048 px được thu nhỏ.
3. **Cách trải**: *Phẳng* (chiếu từ trước, khuyên dùng; sau gáy lấy màu da, không in lại mặt), *Trụ*, *Cầu* (quấn quanh đầu, chỉnh góc phủ). Hướng mặt tự dò theo mesh mắt / miệng, sai thì chọn lại (+Z, −Z, +X, −X; trục đứng là Y). Chỉnh Phóng / Giãn / Dịch / Xoay / Lật cho mắt vào đúng chỗ, thấy ngay trên mô hình và bản đồ UV. Vùng mặt được lấy tự động từ phần đỉnh hướng ra trước của các mesh đã tick.
4. **Xuất / lưu**: Tải GLB; Lưu vào Kho (library/assets/head/…); Lưu ảnh làm skin (library/skins/…, rồi thêm biểu cảm ở Skin & biểu cảm). UV theo chuẩn glTF (v từ trên xuống, ảnh trên cùng = v 0) nên khớp với ảnh skin / biểu cảm cùng khung.
- Lưu ý: xuất GLB gồm cả xương và animation của file gốc; mesh không tick giữ nguyên UV và vật liệu cũ. Mô hình cần ít nhất một mesh có đỉnh; UV cũ của mesh được tick bị thay.
- Kiểm thử phần toán: `node tests/head-uv.test.mjs`.

File thay đổi: texture-dau.html (MỚI), js/head-uv.js (MỚI), tests/head-uv.test.mjs (MỚI), library.html, skins.html, custom.html (thêm link).

## Clip hiện trường: gizmo xương có IK, xoay ổn định, thu phóng biên độ
- Ba nút ✥ ⟳ ⤢ ở góc phải giờ điều khiển gizmo xương khi đang tạo clip hiện trường:
  - **✥ Di chuyển (IK)**: kéo mũi tên (đỏ X · xanh Y · lam Z) hoặc chấm trắng để kéo bàn tay / bàn chân / khuỷu / gối / đầu / cổ / ngực tới điểm muốn, các khớp phía trên tự gập theo (có giới hạn khớp, tính cả khóa chân). Chọn **Hông** để dời cả người.
  - **⟳ Xoay**: kéo vòng; góc cộng dồn từng bước nhỏ nên không nhảy khi vòng nhìn nghiêng; có giảm chấn gần điểm kỳ dị (tay / chân buông thẳng). Giữ Shift = bước 15°.
  - **⤢ Biên độ**: kéo ô vuông ra xa = chuyển động của xương đang chọn mạnh hơn, vào gần = nhẹ hơn, về tâm = trả về tư thế gốc.
- Ô **Tinh** trên thanh công cụ: kéo chậm khoảng 3 lần.
- Chấm xương được chọn theo khoảng cách gần nhất trên màn hình (30 px khi chạm) nên ít chọn nhầm chấm đùi thay vì bàn tay.
- Kiểm thử: `node tests/ik.test.mjs`, `node tests/gizmo-solve.test.mjs`.
File thay đổi: js/action-kit.js (`solveIK`, `scaleBoneParams`, `damp`; đổi `?v=ak8`), js/clip-maker.js (`gizSetMany`, `lockOpt`; đổi `?v=cm14`), studio.html, index.html (chỉ đổi số phiên bản), tests/ik.test.mjs (MỚI).

## Sửa: trang Animation › Tạo clip thủ công không hiện nhân vật Custom
- `cmRebuild` (index.html) gọi `mapClip` khi nhân vật còn nằm trong khung bọc đã co / xoay của `normalizeModel`, nên chiều cao hông tính theo toạ độ thế giới bị sai và nhân vật bị đặt sát sàn (biến mất). Giờ đưa khung bọc về scale 1, không xoay, vị trí 0 trong lúc `mapClip` rồi trả lại — giống `getClip` ở Studio.
File thay đổi: index.html.
