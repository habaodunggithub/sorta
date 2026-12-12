# Những phần cần bạn xem lại trong design

Design 4.4 đã bổ sung hầu hết các màn hình trong danh sách trước (lần đầu mở app, kéo thả, quản lý nguồn, kết thúc phiên, đang quét, kết quả Trash, preview chi tiết, review nâng cao, compare, sort & filter, settings, dark mode). App đã dựng đúng theo đó.

## Cách gửi design

- Sửa trực tiếp file `design/new-design-4.4/Sorta_4.4_Dark_Glass_HD.html` (giữ class và token hiện có). `pnpm design:sync` trích CSS và icon từ file này.
- Khung tham chiếu: desktop 1440×900, nhỏ nhất 960×720.

## Chỗ app đang khác design theo yêu cầu của bạn

- Nút ▶ trên video nằm giữa khung, tam giác bằng kính. Prototype vẫn để nút ở mép trên; nên cập nhật file design cho khớp.

## Chưa có design, app đang làm tạm

| # | Cần thiết kế | App đang làm |
|---|---|---|
| 1 | File nén không phải ZIP (7z, RAR, tar) | Khối "Archive · contents cannot be listed" |
| 2 | File hoặc thư mục đã biến mất khi bấm mở | Một dòng toast |
| 3 | Chương trình, script khi bấm "Open with another app" | Toast "Sorta does not run programs" |
| 4 | Icon app riêng, vuông 512×512 | Cắt từ logo |
| 5 | Cảnh báo thư mục đồng bộ cloud (xóa ở máy có thể xóa trên cloud) | Chưa làm |
| 6 | Hộp chọn ứng dụng cho "Open with another app" | Hộp thoại "Open with", dùng lại `.modal` và `.sourcebtn` |

## Ghi chú

- Design đặt "Suggested" và chọn sẵn một ảnh trong Similar. Spec 6.3 muốn không chọn sẵn gì. Bạn chưa xác nhận.
- "Compare 2 files" luôn so hai ảnh đầu nhóm, đúng như prototype. Nhóm nhiều hơn 2 ảnh chưa có cách chọn cặp.
