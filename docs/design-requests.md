# Những phần cần bạn thiết kế thêm

Prototype hiện tại đã có: Swipe, Similar, Review, và các hộp thoại Choose folder, Preview, Confirm, About. App đã dựng đúng theo các phần này. Dưới đây là những màn hình và trạng thái mà spec yêu cầu (hoặc app cần để dùng được) nhưng design chưa có.

## Cách gửi design

- Tốt nhất là bổ sung vào chính file `design/Sorta_Transparent_Logo.html` (giữ class và token hiện có). `pnpm design:sync` trích CSS, icon, ảnh trực tiếp từ file này.
- Khung tham chiếu: desktop 1440×900, nhỏ nhất 960×720.
- Giao diện đang dùng tiếng Anh như design.

## P0: thiếu thì app khó dùng

| # | Cần thiết kế | Nội dung cần có | App đang làm tạm |
|---|---|---|---|
| 1 | **Lần đầu mở app** (chưa có thư mục) | Lời giới thiệu ngắn, nút chọn thư mục, vùng kéo thả | Khối `.empty` "Choose a folder." + nút Add folder |
| 2 | **Trạng thái đang kéo thả** thư mục vào cửa sổ | Lớp phủ hoặc viền báo "thả vào đây" | Kéo thả chạy được nhưng không có phản hồi hình ảnh |
| 3 | **Quản lý nguồn** | Danh sách thư mục, **gỡ một thư mục**, bật/tắt thư mục con, thư mục không truy cập được, quét lại | Hộp Choose folder + nút Add folder. Chỉ gỡ được bằng Reset session (gỡ tất cả). Luôn quét cả thư mục con |
| 4 | **Xem lại mục đã Skip** và màn **kết thúc phiên** | Số đã giữ / chờ xóa / bỏ qua / dung lượng; nút xem lại mục Skip; nút sang Review | Khối "All caught up.". **Mục đã Skip chỉ quay lại được bằng Undo hoặc Reset** |
| 5 | **Đang quét** và **đang so sánh** | Thanh tiến độ, số file, nút hủy | Khối `.empty` "Scanning…" / "Comparing files…" + số đếm, chưa có nút hủy |
| 6 | **Kết quả sau khi chuyển vào Trash** | Đang chạy; danh sách thành công / thất bại / đã bị thay đổi theo từng file; thử lại; mở Trash | Một dòng toast, ví dụ "3 moved to Trash · 1 failed" |

## P1: nên có

| # | Cần thiết kế | Nội dung cần có |
|---|---|---|
| 7 | **Preview chi tiết** | Zoom/pan ảnh, chuyển trang PDF, nút "Show in folder", nút "Open with another app" khi không xem được |
| 8 | **Không xem được preview** | File hỏng, HEIC/TIFF, file khóa. Hiện là khối "No preview" mượn kiểu khối Archive |
| 9 | **Review nâng cao** | Bấm dòng để xem file, lọc theo loại/thư mục, chọn nhiều để bỏ đánh dấu, hủy cả kế hoạch |
| 10 | **File không thể vào Trash** | Ổ chỉ đọc hoặc không hỗ trợ Trash: giải thích lý do. Nếu muốn có xóa vĩnh viễn thì cần một xác nhận riêng |
| 11 | **Similar nâng cao** | Compare View 2 ảnh (zoom đồng bộ), panel thông tin (độ phân giải, ngày), danh sách nhóm, nhãn "Suggested", phân biệt "trùng nội dung" và "gần giống", thumbnail cho file không phải ảnh |
| 12 | **Sắp xếp và bộ lọc** | Mới/cũ/lớn nhất/tên; lọc theo kích thước, thời gian. Hiện cố định: mới nhất trước |
| 13 | **Settings** (thay hộp About) | Thư mục con, xóa lịch sử và cache, giới thiệu, phím tắt |

## P2: cân nhắc

- Cảnh báo thư mục đồng bộ cloud (xóa ở máy có thể xóa trên cloud).
- Mục **Audio** trong File type (hiện audio và file nén nằm trong "Other").
- Dark mode: spec có bảng màu, design chỉ có bản sáng.
- Thanh tiêu đề tùy biến (hiện dùng thanh của hệ điều hành).
- Icon app riêng, vuông 512×512 (hiện cắt từ logo).

## Lỗi nhỏ thấy trong design hiện tại

- Preview file text: nhãn `TXT` đè lên dòng chữ đầu tiên. App giữ nguyên đúng như design.
- `design/Sorta_Logo_Transparent.png` và `Sorta_Symbol_Transparent.png` có nền trong suốt bị lỗi (đốm đen/trắng). App dùng logo sạch nhúng trong file HTML; nên xuất lại hai file PNG này.
