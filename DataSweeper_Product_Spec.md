# DataSweeper — Product & Technical Specification

> **Phiên bản:** 0.1 · Bản đề xuất thiết kế sản phẩm  
> **Nền tảng:** iOS, Android, Windows, macOS; Linux là mục tiêu mở rộng  
> **Định hướng:** Local-first, privacy-first, minimal UI, extensible architecture  
> **Tên làm việc:** DataSweeper (có thể thay đổi)

## 1. Tổng quan sản phẩm

### 1.1. Ý tưởng

DataSweeper là ứng dụng giúp người dùng dọn dẹp và tổ chức dữ liệu cá nhân thông qua cơ chế tương tác dạng thẻ (card-based interaction), tương tự thao tác quẹt trái/phải của Tinder. Thay vì duyệt từng thư mục, mở từng tệp và thực hiện nhiều bước để xóa, người dùng có thể xem trước nội dung và đưa ra quyết định nhanh trên một giao diện thống nhất.

- **Quẹt trái:** đánh dấu dữ liệu cần loại bỏ.
- **Quẹt phải:** quyết định giữ lại dữ liệu.
- **Bỏ qua:** chưa đưa ra quyết định, có thể xem lại sau.
- **Hoàn tác:** hủy quyết định vừa thực hiện.

Đối tượng được duyệt không chỉ là ảnh mà còn có thể là video, âm thanh, PDF, Word, bảng tính, slide, văn bản, tệp mã nguồn, tệp nén và các loại dữ liệu khác. Mỗi loại dữ liệu có cách hiển thị riêng, nhưng chia sẻ cùng một cơ chế ra quyết định.

Ứng dụng cung cấp hai chế độ cốt lõi độc lập: **Swipe Mode** để duyệt từng đối tượng và **Similar Mode** để xem, so sánh các nhóm dữ liệu giống nhau. Ở chế độ tương đồng, người dùng nhìn thấy nhiều ảnh cùng lúc và tự quyết định bản nào được giữ lại.

### 1.2. Vấn đề cần giải quyết

| Vấn đề | Hướng giải quyết |
|---|---|
| Có hàng nghìn ảnh, ảnh chụp màn hình và video không còn cần thiết | Duyệt liên tục, mỗi lần chỉ xử lý một đối tượng |
| Dữ liệu phân tán trong nhiều thư mục và nhiều định dạng | Tạo phiên dọn dẹp theo nguồn, thư mục, loại hoặc bộ lọc |
| Có nhiều ảnh gần giống nhau nhưng khó chọn ảnh tốt nhất | Gom nhóm ảnh tương đồng, hiển thị cạnh nhau và gợi ý bản nên giữ |
| Lo xóa nhầm tài liệu hoặc ảnh quan trọng | Đánh dấu trước, xác nhận sau, hoàn tác và ưu tiên thùng rác hệ thống |
| Các công cụ dọn dẹp thường có UI phức tạp | Tập trung vào nội dung và quyết định, chỉ hiển thị thông tin cần thiết |
| Công cụ chỉ dành riêng cho ảnh hoặc một nền tảng | Xây dựng lõi xử lý không phụ thuộc vào định dạng và nguồn dữ liệu |

### 1.3. Giá trị cốt lõi

1. **Đơn giản:** mỗi thao tác có ý nghĩa rõ ràng, không cần học một quy trình phức tạp.
2. **Nhanh:** giảm số thao tác cần thiết để xem và quyết định về một tệp.
3. **Tổng quát:** một cơ chế tương tác áp dụng cho nhiều loại dữ liệu, nhiều nguồn và nhiều thiết bị.
4. **An toàn:** người dùng luôn có quyền kiểm soát hành động có khả năng làm mất dữ liệu.
5. **Riêng tư:** ưu tiên quét, tạo thumbnail, so sánh và lưu quyết định ngay trên thiết bị.
6. **Có khả năng mở rộng:** bổ sung loại dữ liệu, phương thức so sánh hoặc nguồn mới mà không viết lại giao diện và logic phiên.

### 1.4. Đối tượng người dùng

- Người dùng điện thoại có thư viện ảnh/video lớn, nhiều ảnh trùng hoặc ảnh chụp màn hình.
- Sinh viên, nhân viên văn phòng cần dọn Downloads, Desktop, tài liệu học tập và bản nháp.
- Nhiếp ảnh gia, người sáng tạo nội dung cần lựa chọn ảnh từ nhiều lần chụp gần giống nhau.
- Người dùng kỹ thuật có nhiều project, bản build, tệp nén hoặc tài liệu phân tán.

### 1.5. Phạm vi và giới hạn

DataSweeper là **công cụ hỗ trợ quyết định giữ hoặc loại bỏ dữ liệu**, không phải công cụ tự động tối ưu hệ điều hành, antivirus, trình quản lý tệp toàn diện hay dịch vụ sao lưu. Ứng dụng không xóa dữ liệu ngoài phạm vi người dùng cấp quyền, không tự động dọn tệp hệ thống và không suy luận rằng tệp ít sử dụng chắc chắn không quan trọng.

---

## 2. Mô hình sản phẩm trừu tượng

### 2.1. Khái niệm trung tâm: Data Item

Thay vì coi `Photo`, `Video` hay `PDF` là các đối tượng độc lập với logic riêng biệt, hệ thống coi mọi đơn vị có thể được xem xét là một `DataItem`.

```text
DataItem
├── Identity          Định danh đối tượng trong nguồn
├── Source            Nơi dữ liệu tồn tại và cơ chế truy cập
├── Metadata          Tên, loại, kích thước, thời gian, thuộc tính bổ sung
├── ContentReference  Tham chiếu nội dung, không bắt buộc lưu bản sao
├── Capabilities      Các thao tác thực sự được nguồn cho phép
├── Preview           Cách biểu diễn trực quan
└── Fingerprints      Dấu vân tay phục vụ nhận diện trùng/tương đồng
```

Ví dụ, ảnh trong thư viện iOS không nhất thiết có đường dẫn tệp thông thường; nó có thể được truy cập bằng định danh PhotoKit. Tệp trên Android có thể được biểu diễn bằng URI. Tệp trên máy tính có thể có đường dẫn và định danh filesystem. Data Item không yêu cầu tất cả các nguồn phải có cùng phương thức truy cập.

### 2.2. Các chiều phân loại độc lập

| Chiều | Ví dụ |
|---|---|
| Nguồn (Source) | Local filesystem, Photos library, Android MediaStore, Documents provider, cloud drive trong tương lai |
| Phạm vi (Scope) | Thư mục Downloads, album Camera, tập tệp do người dùng chọn |
| Loại (Kind) | Image, video, PDF, document, spreadsheet, presentation, text, audio, archive, unknown |
| Chế độ (Mode) | Swipe, Similar, exact duplicates (bộ lọc trong Similar) |
| Thứ tự (Ordering) | Theo thời gian, tên, kích thước, hoặc ngẫu nhiên |
| Quyết định (Decision) | Keep, Remove, Skip, Undecided |
| Hành động thực thi (Operation) | Trash, delete, restore; phụ thuộc khả năng nguồn |

Các chiều có thể kết hợp tự do. Ví dụ: `Downloads + PDF + Swipe + largest first` hoặc `Photo library + Image + Similar + last 30 days`.

### 2.3. Tách quyết định khỏi hành động vật lý

`REMOVE` là ý định của người dùng, không đồng nghĩa với tệp đã bị xóa. `TRASH` và `DELETE` mới là hành động thay đổi dữ liệu nguồn. Tách hai lớp giúp hoàn tác nhanh, xem lại quyết định, hỗ trợ phiên dài và xử lý quyền khác nhau trên từng nền tảng.

```text
DataItem → Preview → Decision → Review → ActionPlan → Source operation
```

### 2.4. Các loại dữ liệu mở rộng trong tương lai

Kiến trúc có thể mở rộng cho email, ghi chú, bookmark, cloud objects hoặc bản nháp trong ứng dụng khác nếu có API và quyền phù hợp. Không giả định các đối tượng này đều có kích thước, đường dẫn, thùng rác hoặc cách so sánh giống tệp thông thường. Một adapter mới phải công bố rõ năng lực và phạm vi hành động của nó.

---

## 3. Kiến trúc thông tin và điều hướng

Giao diện chính chỉ cần ba khu vực: **Home**, **Review** và **Settings**. Màn hình phiên dọn dẹp và màn hình so sánh xuất hiện theo ngữ cảnh thay vì tạo nhiều tab.

```mermaid
flowchart TD
    H[Home] --> S[Chọn nguồn và phạm vi]
    H --> R[Tiếp tục phiên trước]
    S --> F[Chọn loại và bộ lọc]
    F --> M{Chọn chế độ}
    M --> W[Swipe Mode]
    M --> G[Similar Mode]
    W --> Q[Review quyết định]
    G --> Q
    Q --> C[Xác nhận thực thi]
    C --> T[Kết quả và lỗi nếu có]
    T --> H
    R --> M
    H --> X[Settings]
```

Trên mobile, có thể sử dụng thanh điều hướng dưới cùng gồm Home, Review và Settings, nhưng ẩn thanh này khi người dùng đang quẹt hoặc so sánh. Trên desktop, sử dụng sidebar mảnh hoặc thanh công cụ trên cùng; khu vực trung tâm dành cho dữ liệu. Không cần dashboard nhiều biểu đồ, bảng xếp hạng hay feed.

## 4. Luồng sử dụng cốt lõi

### 4.1. Lần đầu sử dụng

1. Mở ứng dụng và thấy hai chế độ: **Swipe** và **Similar**.
2. Người dùng chọn nguồn dữ liệu (ví dụ Photos hoặc một thư mục).
3. Ứng dụng giải thích ngắn gọn mục đích cấp quyền và yêu cầu quyền đúng thời điểm.
4. Người dùng chọn loại tệp và bộ lọc nếu muốn.
5. Ứng dụng quét metadata, bắt đầu hiển thị các tệp đã sẵn sàng mà không cần chờ quét toàn bộ.
6. Người dùng thực hiện quyết định.
7. Khi kết thúc, ứng dụng hiển thị các mục dự định loại bỏ, số lượng và dung lượng ước tính.
8. Người dùng xác nhận; ứng dụng thực thi các thao tác được phép và báo kết quả thật.

Không bắt buộc đăng ký tài khoản, không yêu cầu cấp tất cả quyền ngay lần mở đầu tiên.

### 4.2. Mobile — ưu tiên loại dữ liệu

Màn hình Home hiển thị các nhóm dữ liệu có thể truy cập, ví dụ Photos, Videos, Documents, Audio, Other. Người dùng chọn nhóm, sau đó chọn nguồn cụ thể nếu cần. Documents và Other mở trình chọn tệp/thư mục của hệ điều hành nếu ứng dụng chưa có quyền truy cập.

Bộ lọc tùy chọn: ảnh chụp màn hình, album, ảnh gần đây, video lớn, tháng/năm, kích thước. Chỉ hiện bộ lọc mà nguồn thực sự hỗ trợ. Có nút **Start** để vào Swipe hoặc Similar, và lựa chọn tiếp tục phiên trước.

### 4.3. Desktop — ưu tiên thư mục

Người dùng chọn thư mục qua native folder picker hoặc kéo thả thư mục vào ứng dụng. Các thư mục gần đây chỉ lưu tham chiếu và được kiểm tra lại quyền truy cập khi mở.

Có thể lựa chọn duyệt thư mục con, lọc loại tệp, sắp xếp theo kích thước hoặc ngày sửa đổi. Mặc định không đi theo symbolic link/junction và không vượt phạm vi thư mục đã chọn. Cho phép chọn nhiều thư mục ở phiên bản mở rộng.

Ví dụ: dọn toàn bộ PDF trong Downloads có kích thước trên 5 MB; hoặc so sánh ảnh trong hai thư mục sao lưu đã cấp quyền.

### 4.4. Phiên dọn dẹp (Cleaning Session)

Phiên lưu phạm vi, loại tệp, mode, danh sách mục ổn định, vị trí hiện tại, trạng thái và nhật ký quyết định. Khi thoát ứng dụng, phiên có thể được tiếp tục. Các tệp mới phát sinh không tự động chen vào danh sách đang duyệt; người dùng chủ động làm mới hoặc bắt đầu phiên khác.

Một phiên có thể ở trạng thái `SCANNING`, `ACTIVE`, `PAUSED`, `REVIEWING`, `APPLYING`, `COMPLETED` hoặc `CANCELLED`. Khi app bị đóng giữa lúc thực thi, phiên cần đối chiếu trạng thái nguồn trước khi cho phép thử lại, không tự động xóa lần hai.

---

## 5. Swipe Mode — duyệt từng dữ liệu

### 5.1. Mục đích

Swipe Mode dành cho việc xử lý nhiều đối tượng độc lập với tốc độ cao. Chỉ một thẻ chính được hiển thị tại một thời điểm. Người dùng tập trung vào nội dung hiện tại thay vì phải nhìn một danh sách dài.

### 5.2. Thao tác

| Hành động | Mobile | Desktop | Ý nghĩa |
|---|---|---|---|
| Keep | Quẹt phải / nút ✓ | Mũi tên phải / nút ✓ | Giữ nguyên dữ liệu, ghi quyết định |
| Remove | Quẹt trái / nút × | Mũi tên trái / nút × | Đưa vào danh sách chờ loại bỏ |
| Skip | Nút Skip | Space khi không ở trình preview | Chưa quyết định, đưa vào danh sách xem sau |
| Undo | Nút hoàn tác | Ctrl/Cmd + Z | Đảo quyết định chưa thực thi gần nhất |
| Preview | Chạm thẻ / mở rộng | Enter / click | Mở nội dung chi tiết |
| Pause | Nút quay lại | Esc khi phù hợp | Lưu phiên và trở về Home |

Các phím tắt không được kích hoạt khi người dùng đang nhập văn bản, điều khiển video, đọc PDF hoặc khi hộp thoại hệ thống đang mở. Tất cả chức năng phải sử dụng được bằng nút, không phụ thuộc bắt buộc vào gesture.

### 5.3. Anatomy của thẻ

```text
┌─────────────────────────────────┐
│  ‹       Photos         24/180 │
│  ━━━━━━━──────────────────────  │
│                                 │
│  ┌───────────────────────────┐  │
│  │                           │  │
│  │        FILE PREVIEW       │  │
│  │                           │  │
│  └───────────────────────────┘  │
│  IMG_2048.jpg                   │
│  4.2 MB · 12 Dec 2026           │
│                                 │
│       ×          ↶          ✓   │
│              Bỏ qua             │
│                                 │
│  Chờ loại bỏ: 8 · 32 MB   Review│
└─────────────────────────────────┘
```

Thẻ có vùng preview lớn, tên tệp, thông tin tối thiểu, tiến độ và các hành động. Chi tiết như đường dẫn, độ phân giải, ngày tạo, codec và nguồn mở trong panel riêng. Không ép crop ảnh: dùng contain mặc định; cho phép zoom và xem nguyên kích thước khi cần.

### 5.4. Cơ chế gesture

- Khi kéo, thẻ di chuyển theo ngón tay, xoay nhẹ và hiện nhãn `KEEP` hoặc `REMOVE` theo hướng.
- Quyết định chỉ được ghi khi thả tay vượt ngưỡng khoảng cách hoặc vận tốc đủ rõ (ngưỡng ban đầu đề xuất 25–35% chiều rộng thẻ; điều chỉnh bằng thử nghiệm UX).
- Nếu không đủ ngưỡng, thẻ trở về vị trí cũ, không ghi quyết định.
- Khi zoom, pan, đọc PDF, kéo thanh tiến độ video hoặc cuộn văn bản, vô hiệu gesture quẹt của thẻ để tránh xóa nhầm.
- Có haptic nhẹ tùy thiết bị, animation ngắn khoảng 150–220 ms và hỗ trợ Reduce Motion.
- Không phát popup xác nhận ở từng lần quẹt; xác nhận thực thi tập trung ở Review.

### 5.5. Trạng thái kết thúc

Khi hết danh sách, hiển thị số đã giữ, số chờ loại bỏ, số bỏ qua và dung lượng dự kiến. Người dùng chọn xem lại các mục Skip, Review hoặc lưu phiên. Không tự động xóa dù đã xử lý hết tất cả thẻ.

---

## 6. Similar Mode — lựa chọn giữa dữ liệu giống nhau

### 6.1. Mục đích

Chế độ này độc lập với Swipe Mode. Đơn vị tương tác là một **nhóm dữ liệu tương đồng** (Similarity Group), thay vì một tệp. MVP tập trung vào ảnh; trùng khớp tuyệt đối của các định dạng khác có thể sử dụng chung pipeline. Không ép mọi loại dữ liệu vào cơ chế so sánh ảnh.

### 6.2. Phân biệt hai mức tương đồng

| Loại | Ý nghĩa | Ví dụ |
|---|---|---|
| Exact duplicate | Nội dung byte của các tệp giống nhau sau khi kiểm tra | Hai bản sao của cùng file PDF |
| Near duplicate | Nội dung hình ảnh gần giống nhau nhưng không nhất thiết giống byte | Ảnh chụp liên tiếp, bản nén hoặc ảnh chỉnh nhẹ |

Không coi ảnh cùng chủ đề hoặc cùng người là ảnh trùng. Các ảnh tương đồng có thể mang ý nghĩa khác nhau; điểm tương đồng không phải căn cứ để tự động xóa.

### 6.3. Luồng sử dụng

1. Chọn nguồn ảnh và phạm vi cần phân tích.
2. Hệ thống tạo dấu vân tay, tìm ứng viên, xác minh mức tương đồng và tạo các nhóm.
3. Hiển thị mỗi nhóm dưới dạng lưới hoặc hai ảnh cạnh nhau, tùy màn hình.
4. Người dùng chọn một hoặc nhiều ảnh cần giữ. Có thể đánh dấu các ảnh còn lại để loại bỏ sau khi xem xét.
5. Hệ thống cho phép zoom, so sánh chi tiết, xem kích thước và ngày chụp, chọn giữ tất cả hoặc bỏ qua nhóm.
6. Chuyển sang nhóm tiếp theo; mọi quyết định được lưu vào cùng Review pipeline.

Mặc định không chọn ảnh để xóa. Ảnh được đề xuất giữ chỉ mang nhãn gợi ý và không tự động tạo quyết định loại bỏ. Khi nhấn **Giữ mục đã chọn**, giao diện xác nhận rõ số mục còn lại sẽ được đưa vào Review. Không cho đánh dấu loại bỏ toàn nhóm bằng thao tác tắt trong Similar Mode; muốn xóa toàn bộ cần một hành động riêng, rõ ràng ở Review.

### 6.4. Wireframe mobile

```text
┌─────────────────────────────────┐
│ ‹      Similar           3/15  │
│ 4 ảnh gần giống nhau            │
│                                 │
│ ┌────────────┐ ┌─────────────┐ │
│ │    A       │ │     B       │ │
│ │  4.2 MB    │ │   3.8 MB    │ │
│ │ [ ]        │ │ [✓] Gợi ý   │ │
│ └────────────┘ └─────────────┘ │
│ ┌────────────┐ ┌─────────────┐ │
│ │    C       │ │     D       │ │
│ │  2.1 MB    │ │   3.9 MB    │ │
│ │ [ ]        │ │ [ ]         │ │
│ └────────────┘ └─────────────┘ │
│                                 │
│ Giữ: 1 · Còn lại: 3             │
│ [Giữ mục đã chọn]               │
│ Giữ tất cả          Bỏ qua nhóm│
└─────────────────────────────────┘
```

Dấu chọn trong wireframe minh họa trạng thái sau khi người dùng chọn ảnh B, không phải mặc định do thuật toán chọn. Với nhóm lớn, dùng virtualized grid và bộ đếm selection; không bỏ qua ảnh chỉ vì chưa cuộn tới.

### 6.5. Wireframe desktop

```text
┌────────────────────────────────────────────────────────────────────┐
│ DataSweeper      Similar / Pictures           Nhóm 3/15    Review │
├──────────────┬───────────────────────────────┬─────────────────────┤
│ Nhóm ảnh     │  ┌───────────┐ ┌───────────┐ │  Chi tiết ảnh B     │
│ 01 · 3 ảnh   │  │     A     │ │     B     │ │  4032 × 3024        │
│ 02 · 2 ảnh   │  │           │ │     ✓     │ │  3.8 MB             │
│ 03 · 4 ảnh   │  └───────────┘ └───────────┘ │  12/12/2026         │
│ ...          │  ┌───────────┐ ┌───────────┐ │  Gợi ý: nét hơn     │
│              │  │     C     │ │     D     │ │  [Mở ảnh đầy đủ]    │
│              │  └───────────┘ └───────────┘ │                     │
├──────────────┴───────────────────────────────┴─────────────────────┤
│ Giữ tất cả          Bỏ qua           Giữ mục đã chọn (1)           │
└────────────────────────────────────────────────────────────────────┘
```

Sidebar nhóm và panel metadata là thành phần có thể thu gọn, không cần hiện ở cửa sổ hẹp. Khi chọn hai ảnh, có thể mở Compare View với zoom/pan đồng bộ và đánh dấu riêng từng ảnh.

### 6.6. Gợi ý ảnh nên giữ (Best Pick)

Gợi ý dựa trên các thuộc tính có thể giải thích: độ phân giải hữu dụng, độ nét ước tính, độ phơi sáng, tín hiệu nén, cờ yêu thích do người dùng đặt hoặc thuộc tính bản gốc/bản chỉnh sửa khi nguồn cung cấp.

Ví dụ công thức thử nghiệm với các tín hiệu đã chuẩn hóa theo nhóm:

```text
score = 0.30 * sharpness
      + 0.25 * resolution
      + 0.15 * exposure_quality
      + 0.15 * compression_quality
      + 0.15 * user_preference
```

Trọng số chỉ là điểm xuất phát, chưa phải mô hình đã được đánh giá. Tín hiệu thiếu cần được bỏ khỏi tổng và chuẩn hóa lại trọng số, không gán điểm 0 tùy tiện. Không dùng kích thước file đơn thuần để kết luận chất lượng ảnh. Nếu điểm gần nhau hoặc chất lượng không chắc chắn, không đưa ra gợi ý mạnh. Ảnh yêu thích hoặc đã bảo vệ cần cảnh báo bổ sung trước khi đưa vào danh sách loại bỏ.

---
## 7. Hệ thống Preview đa định dạng

### 7.1. Nguyên tắc

Card Shell quản lý gesture, trạng thái, metadata chung và nút quyết định. Nội dung bên trong do `PreviewRenderer` phù hợp với kiểu dữ liệu đảm nhiệm. Renderer không có quyền xóa dữ liệu. Nếu không tạo được preview, card vẫn hiển thị metadata và nút mở bằng ứng dụng bên ngoài (nếu hệ điều hành hỗ trợ), nhưng không khuyến khích quyết định loại bỏ khi người dùng chưa biết nội dung.

| Loại | Preview mặc định | Xem chi tiết |
|---|---|---|
| JPG, PNG, WebP, HEIC | Thumbnail đúng tỷ lệ, đúng orientation | Zoom, pan, ảnh đầy đủ |
| GIF, ảnh động, Live Photo | Khung đại diện, nhãn ảnh động | Phát nội dung động nếu hỗ trợ; xử lý Live Photo như một asset |
| MP4, MOV và video khác | Poster frame, thời lượng, độ phân giải | Play/pause, seek, âm lượng; không tự phát |
| PDF | Trang đầu, số trang nếu đọc được | Cuộn, chuyển trang, zoom |
| DOCX, ODT | Văn bản trích xuất hoặc thumbnail của hệ thống | Preview native/renderer phù hợp; không thực thi macro |
| PPTX | Thumbnail slide đầu nếu hỗ trợ | Chuyển slide hoặc mở ứng dụng ngoài |
| XLSX, CSV | Một vùng dữ liệu nhỏ, tên sheet nếu có | Xem bảng giới hạn dòng/cột; không thực thi công thức ngoài hoặc liên kết |
| TXT, MD, JSON, XML, source code | Đoạn đầu văn bản, syntax highlight nếu phù hợp | Cuộn và đọc ở chế độ read-only |
| MP3, WAV, M4A | Icon, thời lượng, metadata | Play/pause, seek |
| ZIP, 7z, RAR | Icon và danh sách mục giới hạn nếu đọc được | Xem tên tệp, không tự giải nén |
| Không hỗ trợ, tệp mã hóa hoặc lỗi | Icon, tên, size và trạng thái | Mở ngoài hoặc bỏ qua |

Preview là best-effort, không cam kết render giống ứng dụng Office cho mọi tài liệu. Tệp bị khóa, hỏng, định dạng độc quyền hoặc codec chưa hỗ trợ phải có fallback rõ ràng.

### 7.2. Renderer contract

```typescript
interface PreviewRenderer {
  id: string;
  supports(item: DataItem): boolean;
  createPreview(item: DataItem, request: PreviewRequest,
                signal: AbortSignal): Promise<PreviewResult>;
}

type PreviewRequest = {
  purpose: 'thumbnail' | 'card' | 'detail';
  maxWidth: number;
  maxHeight: number;
};

type PreviewResult =
  | { state: 'ready'; handle: PreviewHandle }
  | { state: 'unavailable'; reason: string }
  | { state: 'needs_download'; estimatedBytes?: number };
```

`PreviewHandle` là tham chiếu có vòng đời hữu hạn (native image, local cache key, stream handle...). UI phải giải phóng handle khi không còn dùng. Không truyền toàn bộ file video hoặc PDF lớn vào bộ nhớ UI.

### 7.3. Bảo mật nội dung preview

- Đọc định dạng bằng thư viện parser có giới hạn kích thước, thời gian và tài nguyên.
- Không chạy executable, script, macro hoặc mã nguồn của tệp.
- Không tự tải tài nguyên mạng trong HTML, Office, SVG hay Markdown; sanitize nội dung có khả năng thực thi.
- Không tự giải nén archive; giới hạn số mục đọc để tránh zip bomb và không ghi tệp từ đường dẫn bên trong archive.
- Sử dụng process isolation/sandbox khi khả thi đối với renderer phức tạp trên desktop.
- Cache thumbnail trong vùng riêng của app, có giới hạn dung lượng, chức năng xóa cache và tùy chọn tắt cache lưu lâu dài.

---

## 8. Review, Trash và bảo vệ dữ liệu

### 8.1. Review là hàng đợi quyết định, không phải thùng rác

Review hiển thị các tệp được đánh dấu Remove, cùng bộ lọc theo loại, nhóm và nguồn. Có thể mở preview, đổi quyết định sang Keep, bỏ chọn hàng loạt, chọn lại các mục, hoặc hủy toàn bộ kế hoạch. Review không chứa bản sao dữ liệu nếu không cần thiết.

```text
Review
  42 mục dự định loại bỏ · 1.24 GB ước tính
  [ ] IMG_1024.jpg             3.2 MB
  [ ] report-old.pdf            8 MB
  [ ] screen-recording.mov     210 MB
  ...
  [Chuyển 42 mục vào thùng rác]
```

Khi không có khả năng chuyển vào thùng rác, không gộp xóa vĩnh viễn vào cùng một nút có nhãn Trash. Tách các mục không hỗ trợ, giải thích lý do, cho phép người dùng bỏ qua hoặc xác nhận xóa vĩnh viễn riêng. Nếu nguồn chỉ đọc, cung cấp danh sách để người dùng tự thao tác bên ngoài app; không báo đã xóa.

### 8.2. Quy trình thực thi

1. Tạo `ActionPlan` từ các quyết định còn hiệu lực. Plan cố định danh sách đối tượng, loại hành động và thông tin kiểm tra phiên bản.
2. Preflight kiểm tra quyền, khả năng, định danh, trạng thái hiện tại, dung lượng và rủi ro đặc biệt.
3. Hiển thị những mục bị thay đổi sau khi duyệt, không còn truy cập được, read-only hoặc có cảnh báo.
4. Người dùng xác nhận đúng danh sách còn hợp lệ. Yêu cầu xác nhận của hệ điều hành nếu nguồn bắt buộc.
5. Thực thi theo adapter, theo nhóm nguồn và operation phù hợp; ghi nhật ký trước/sau thao tác.
6. Kiểm tra kết quả từng mục, phân biệt thành công, bị từ chối, thất bại, biến mất và không xác định.
7. Hiển thị báo cáo; chỉ đưa mục thất bại còn hợp lệ vào kế hoạch thử lại sau khi đối chiếu.

Không đảm bảo một batch qua nhiều nguồn là transaction nguyên tử. Một số mục có thể thành công trong khi mục khác thất bại. Không rollback bằng cách tự ý ghi đè dữ liệu tại đường dẫn cũ.

### 8.3. Hoàn tác và khôi phục

| Thời điểm | Cơ chế |
|---|---|
| Trước khi xác nhận Review | Undo tức thì bằng decision log |
| Đã đưa vào thùng rác | Khôi phục qua adapter nếu có API và định danh phù hợp; nếu không, chỉ dẫn mở thùng rác hệ thống |
| Đã xóa vĩnh viễn | Không cam kết khôi phục; cảnh báo trước khi thực thi |

Không tạo thùng rác riêng mặc định, vì việc sao chép các tệp lớn có thể làm tăng dung lượng và gây mất nhất quán. Không sử dụng copy-then-delete làm fallback tự động cho thao tác trash thất bại.

### 8.4. Phòng tránh mất dữ liệu

- Chỉ xử lý nguồn/phạm vi người dùng chủ động cấp quyền.
- Mặc định loại khỏi phạm vi quét thư mục hệ thống, vùng cấu hình ứng dụng, thư mục hidden, metadata version control như `.git`, symbolic link/junction và các vùng đặc biệt. Cho phép một số thư mục hidden không nhạy cảm được opt-in sau cảnh báo; không mở rộng sang vùng hệ thống.
- Cảnh báo đối với thư mục đồng bộ cloud: xóa tại máy có thể lan sang cloud và các thiết bị khác. Không đồng nhất thao tác xóa với chức năng giải phóng bản tải xuống local của nhà cung cấp.
- Không đi theo symlink, mount point ngoài scope hoặc tự đổi quyền hệ thống.
- Không dùng tên/đường dẫn làm định danh duy nhất. Nếu tệp đã đổi nội dung, bị thay thế, di chuyển hoặc trùng đường dẫn với tệp mới, cần kiểm tra lại và yêu cầu người dùng duyệt lại nếu không chắc chắn.
- Hard link, APFS clone, dữ liệu cloud-only hoặc asset có nhiều thành phần khiến dung lượng giải phóng thực tế có thể khác kích thước logic. Dùng nhãn `ước tính`, không cộng lặp cùng asset xuất hiện trong nhiều album.
- Không tuyên bố dung lượng đã giải phóng ngay khi mới đưa vào thùng rác. Chỉ ghi nhận thay đổi free space nếu đo được và mô tả giới hạn của phép đo.

### 8.5. Kết quả phiên

Ví dụ: `38 mục đã chuyển vào thùng rác · 2 mục bị từ chối · 2 mục đã thay đổi, cần xem lại`. Hiển thị dung lượng của các mục được chuyển, không đánh đồng với dung lượng thực tế đã giải phóng. Cung cấp nút xem chi tiết, thử lại mục lỗi hoặc mở thùng rác nếu hệ điều hành hỗ trợ.

---

## 9. Thiết kế UI/UX và Design System

### 9.1. Định hướng thẩm mỹ

Minimalism theo hướng content-first: bề mặt trung tính, typography đơn giản, nhiều khoảng trống, chỉ dùng màu để thể hiện quyết định hoặc trạng thái. Tránh gradient, glassmorphism, dashboard nhiều widget và các hiệu ứng trang trí không có chức năng. Không sao chép nhận diện thương hiệu Tinder; chỉ kế thừa mô hình tương tác swipe.

### 9.2. Token thiết kế đề xuất

| Token | Light | Dark | Vai trò |
|---|---|---|---|
| background | `#F7F7F5` | `#141414` | Nền chính |
| surface | `#FFFFFF` | `#202020` | Card và panel |
| text-primary | `#171717` | `#F5F5F5` | Nội dung chính |
| text-secondary | `#606060` | `#A3A3A3` | Metadata |
| border | `#E2E2DF` | `#383838` | Phân cách nhẹ |
| keep | `#207A4D` | `#62C98B` | Giữ |
| remove | `#B43C3C` | `#F18A8A` | Loại bỏ |
| focus | `#365BD5` | `#91A8FF` | Focus bàn phím |

Dùng system font hoặc Inter; tiêu đề 20–24, body 14–16, metadata 12–13 (đơn vị theo platform). Spacing theo thang 4, 8, 12, 16, 24, 32; radius card khoảng 16–20; icon nét đơn giản. Kích thước vùng chạm tối thiểu đề xuất 44×44 pt trên iOS, 48×48 dp trên Android. Kiểm tra contrast thực tế và không chỉ dùng màu phân biệt Keep/Remove: có icon, nhãn và trạng thái accessible.

### 9.3. Màn hình Home mobile

```text
┌─────────────────────────────────┐
│ DataSweeper                  ⚙ │
│ Dọn dẹp dữ liệu                 │
│                                 │
│ [Tiếp tục phiên trước   →]      │
│                                 │
│ Chọn loại dữ liệu               │
│ [ Photos    ] [ Videos      ]   │
│ [ Documents ] [ Audio       ]   │
│ [ Other     ] [ All allowed ]   │
│                                 │
│ Chọn chế độ                     │
│ (●) Swipe       ( ) Similar     │
│                                 │
│ [Bắt đầu]                       │
│                                 │
│ Home         Review      Settings│
└─────────────────────────────────┘
```

Các nguồn chưa cấp quyền hiển thị trạng thái `Chọn nguồn` thay cho số lượng giả định. `All allowed` chỉ gồm dữ liệu app thực sự truy cập được. Nếu chọn Similar với loại chưa hỗ trợ near-duplicate, giao diện hiển thị Exact duplicates nếu hỗ trợ hoặc giải thích giới hạn.

### 9.4. Màn hình Home desktop

```text
┌──────────────────────────────────────────────────────────────┐
│ DataSweeper                                          Settings│
├─────────────┬────────────────────────────────────────────────┤
│ Home        │                                                │
│ Review      │       Chọn thư mục cần dọn dẹp                  │
│             │       ┌──────────────────────────────┐         │
│ Recent      │       │  Kéo thả thư mục vào đây     │         │
│ Downloads   │       │  [Chọn thư mục]              │         │
│ Documents   │       └──────────────────────────────┘         │
│             │       Type: All files  ▾                       │
│             │       [✓] Bao gồm thư mục con                  │
│             │       [ Swipe ]  [ Similar ]                   │
│             │       [Bắt đầu]                                │
└─────────────┴────────────────────────────────────────────────┘
```

### 9.5. Desktop Swipe layout

```text
┌──────────────────────────────────────────────────────────────┐
│ ‹ Downloads / PDF                        24/180     Review │
├─────────────┬─────────────────────────────────┬──────────────┤
│ Scope       │                                 │ Metadata     │
│ Downloads   │        ┌───────────────┐        │ report.pdf   │
│ PDFs        │        │    PREVIEW    │        │ 8.2 MB       │
│             │        │               │        │ 24 pages     │
│             │        └───────────────┘        │ Show in folder│
│             │          ×     ↶     ✓           │              │
│             │            Skip                 │              │
├─────────────┴─────────────────────────────────┴──────────────┤
│ ← Remove  → Keep  Ctrl+Z Undo               8 chờ loại bỏ    │
└──────────────────────────────────────────────────────────────┘
```

Sidebar và metadata panel có thể ẩn để tăng diện tích preview. Không để cử chỉ drag-and-drop file ra ngoài xung đột với thao tác quẹt card. Desktop hỗ trợ phím tắt như một tương tác chính, thay vì phóng to nguyên giao diện mobile.

### 9.6. Các trạng thái giao diện cần thiết

| Trạng thái | Cách xử lý |
|---|---|
| Loading/scanning | Hiện skeleton, tiến độ nếu xác định được, cho hủy |
| Empty | Giải thích không tìm được mục phù hợp, nút đổi bộ lọc |
| No permission | Nêu nguồn bị giới hạn, nút cấp lại quyền hoặc chọn nguồn khác |
| Read-only | Hiển thị nhãn chỉ đọc, không hứa xóa được |
| Preview unavailable | Icon và metadata, mở ngoài hoặc Skip |
| Offline/cloud-only | Giải thích phải tải nội dung nếu muốn preview, không tải tự động |
| File changed | Loại khỏi kế hoạch cũ, yêu cầu duyệt lại |
| Partial failure | Báo thành công và thất bại theo từng mục, không hiển thị success toàn bộ |
| Scan interrupted | Lưu tiến độ hợp lệ và cho tiếp tục khi đủ quyền |

### 9.7. Accessibility và localization

Hỗ trợ screen reader, điều hướng bàn phím, focus ring, nhãn ngữ nghĩa đầy đủ cho icon, phóng to chữ, Reduce Motion, theme hệ thống. Gesture có nút tương đương. Định dạng ngày, dung lượng, số thập phân theo locale; tách UI strings khỏi core. MVP có thể hỗ trợ tiếng Việt và tiếng Anh. Không dựa vào haptic hoặc màu như tín hiệu duy nhất.

---

## 10. Kiến trúc hệ thống

### 10.1. Logical architecture

```mermaid
flowchart TB
    UI[Responsive UI / Gesture / Keyboard]
    APP[Application layer: use cases & session orchestration]
    CORE[Domain: DataItem, Decision, Group, ActionPlan]
    PORTS[Ports: Source, Preview, Similarity, Repository]
    SRC[Source adapters: Filesystem, PhotoKit, MediaStore, Documents]
    PR[Preview renderers: Image, Video, PDF, Text, Office fallback]
    SIM[Similarity engine: exact hash, perceptual hash, verify]
    DB[(Local database / cache)]
    OS[Native OS APIs and file providers]
    UI --> APP
    APP --> CORE
    APP --> PORTS
    PORTS --> SRC
    PORTS --> PR
    PORTS --> SIM
    PORTS --> DB
    SRC --> OS
    PR --> SRC
    SIM --> SRC
```

UI không gọi trực tiếp API xóa file. Application layer điều phối use case; domain không phụ thuộc framework giao diện hoặc API cụ thể của OS; infrastructure triển khai các port. Adapter chỉ xuất thông tin và thao tác trong phạm vi capability đã công bố.

### 10.2. Module

| Module | Trách nhiệm |
|---|---|
| Source Manager | Đăng ký nguồn, quản lý scope, permission, capability và thay đổi dữ liệu |
| Scanner | Liệt kê metadata dạng stream, phân trang, hủy quét và theo dõi lỗi |
| Type Resolver | Chuẩn hóa MIME/UTType/extension và kiểm tra signature khi cần |
| Preview Registry | Chọn renderer, quản lý vòng đời preview, fallback |
| Session Engine | Tạo phiên, snapshot danh sách, queue, vị trí, tiếp tục phiên |
| Decision Engine | Keep/Remove/Skip/Undo, log, giữ trạng thái nhất quán |
| Similarity Engine | Fingerprint, candidate retrieval, verify, grouping, score |
| Review Engine | Tạo action plan, preflight, cảnh báo và xác nhận |
| Operation Executor | Thực thi qua adapter, ghi trạng thái, đối chiếu và retry có kiểm soát |
| Local Repository | Lưu metadata, quyết định, cache index, migration |
| Settings & Privacy | Cấu hình, quản lý cache, quyền, telemetry opt-in |

### 10.3. Mô hình dữ liệu tham khảo

Đoạn TypeScript sau là đặc tả interface độc lập ngôn ngữ; nếu chọn Flutter, triển khai tương đương trong Dart. Không phải mã nguồn hoàn chỉnh chạy được.

```typescript
type DataKind = 'image' | 'video' | 'audio' | 'pdf' | 'document'
  | 'spreadsheet' | 'presentation' | 'text' | 'archive' | 'unknown';

type Capability = 'read' | 'preview' | 'trash' | 'delete' | 'restore';

type DataItem = {
  id: string;                    // ID nội bộ, duy nhất theo repository
  sourceId: string;
  nativeRef: string;             // opaque, adapter quản lý
  versionToken?: string;         // token của snapshot, không giả định có ở mọi nguồn
  displayName: string;
  kind: DataKind;
  mimeType?: string;
  logicalSizeBytes?: number;
  createdAt?: string;
  modifiedAt?: string;
  locationLabel?: string;        // metadata hiển thị, không dùng làm quyền truy cập
  capabilities: Capability[];
  attributes: Record<string, unknown>;
};

type Decision = 'keep' | 'remove' | 'skip' | 'undecided';

type CleaningSession = {
  id: string;
  scopeIds: string[];
  kindFilter: DataKind[];
  mode: 'swipe' | 'similar';
  filters: SessionFilter;
  status: SessionStatus;
  cursor: number;
  createdAt: string;
  updatedAt: string;
};

type DecisionEvent = {
  id: string;
  sessionId: string;
  itemId: string;
  previous: Decision;
  next: Decision;
  sequence: number;
  timestamp: string;
  groupId?: string;
  reversalOf?: string;
};

type SimilarityGroup = {
  id: string;
  sessionId: string;
  algorithmVersion: string;
  type: 'exact' | 'near';
  representativeId: string;
  members: { itemId: string; similarity?: number }[];
  suggestedKeepId?: string;
};

type PlannedOperation = {
  id: string;
  itemId: string;
  sourceId: string;
  expectedVersion?: string;
  kind: 'trash' | 'delete';
  status: 'pending' | 'in_progress' | 'applied' | 'failed'
    | 'denied' | 'stale' | 'missing' | 'unknown';
  errorCode?: string;
  restoreRef?: string;
};
```

Capabilities trong DataItem là snapshot phục vụ UI, không thay thế bước kiểm tra trực tiếp ngay trước khi thực thi. `nativeRef` chỉ được xử lý trong adapter; không gửi lên server hoặc đưa vào telemetry.

### 10.4. Source Adapter contract

```typescript
interface DataSourceAdapter {
  readonly sourceType: string;
  list(scope: Scope, filter: SessionFilter,
       signal: AbortSignal): AsyncIterable<DataItem>;
  stat(nativeRef: string): Promise<DataItem | null>;
  openRead(nativeRef: string, signal: AbortSignal): Promise<ReadHandle>;
  capabilities(nativeRef: string): Promise<Capability[]>;
  preflight(ops: PlannedOperation[]): Promise<PreflightResult>;
  execute(ops: PlannedOperation[], authorization: UserAuthorization):
    Promise<OperationResult[]>;
  restore?(restoreRef: string): Promise<OperationResult>;
}
```

`UserAuthorization` đại diện sự đồng ý đã được UI thu thập cho plan cố định và không thay thế yêu cầu consent của OS. `ReadHandle` có thể là stream, file descriptor hoặc API đọc nội dung phù hợp, với giới hạn và cơ chế đóng handle. `execute` chỉ được gọi từ pipeline xác nhận. Nếu adapter không thể cung cấp version token đủ đáng tin cậy, cần dùng các tín hiệu stat/fingerprint hợp lệ hoặc đánh dấu cần duyệt lại.

### 10.5. Plugin registry

```text
DataSourceRegistry
  ├── LocalFilesystemAdapter
  ├── IOSPhotoLibraryAdapter
  ├── IOSDocumentProviderAdapter
  ├── AndroidMediaStoreAdapter
  └── AndroidDocumentProviderAdapter

PreviewRegistry
  ├── ImageRenderer
  ├── VideoRenderer
  ├── PdfRenderer
  ├── TextRenderer
  └── GenericMetadataRenderer

SimilarityRegistry
  ├── ExactContentStrategy
  └── ImageNearDuplicateStrategy
```

Mỗi strategy nhận `DataItem` và đọc nội dung qua adapter. Bổ sung CloudDriveAdapter hoặc AudioSimilarityStrategy về sau mà không thay đổi Swipe UI. Không xây hệ thống tải plugin tùy ý từ Internet trong MVP; registry tĩnh giúp kiểm soát bảo mật và giảm phức tạp.

### 10.6. Local database

| Bảng | Dữ liệu chính |
|---|---|
| `sources` | Định danh nguồn, loại adapter, trạng thái cấp quyền |
| `scopes` | Phạm vi và tham chiếu native đã cấp quyền |
| `items` | Metadata, native ref, version, kind, khả năng, lần nhìn thấy |
| `sessions` | Mode, bộ lọc, trạng thái, cursor |
| `session_items` | Snapshot thứ tự, item ID, decision hiện tại |
| `decision_events` | Event log có thứ tự, undo/reversal |
| `fingerprints` | Algorithm/version, item version, hash hoặc đặc trưng |
| `similarity_groups` | Đại diện, loại tương đồng, session ID |
| `group_members` | Thành viên, điểm tương đồng với đại diện |
| `action_plans` | Danh sách thực thi, trạng thái, mốc xác nhận |
| `operations` | Kết quả từng mục, error code, restore ref |
| `preview_cache_index` | Cache key, kích thước, version, last access |

Dùng transaction SQLite để lưu decision event và cập nhật trạng thái session item đồng thời. Index theo source/native identity, session/order, decision, fingerprint type/version. Không lưu full image hoặc video trong bảng DB. Không lưu bản text trích xuất lâu dài nếu chỉ cần preview tức thời.

### 10.7. Xử lý nhất quán và concurrency

Quét và tạo preview chạy nền trong tiến trình app hoặc native worker, tách khỏi UI thread. Giới hạn concurrency theo bộ nhớ, nhiệt độ và tài nguyên I/O. Worker hỗ trợ cancellation; không để tác vụ cũ ghi vào phiên mới. Một operation đã có trạng thái `in_progress` phải được reconcile sau crash trước khi retry. Với nguồn native cần prompt, xếp hàng thao tác theo quy tắc hệ điều hành; không mở nhiều hộp thoại quyền đồng thời. Nếu hai phiên cùng tham chiếu một item, thay đổi nguồn phải invalidate cả hai snapshot.

---

## 11. Thuật toán nhận diện trùng lặp và tương đồng

### 11.1. Exact duplicate — áp dụng cho dữ liệu có thể đọc nội dung

```text
Enumerate readable items
  → group by logical byte size when known
  → optional partial hash for candidate filtering
  → compute full SHA-256 for candidates
  → group equal full hashes
  → optional byte-by-byte verification before destructive decisions
```

Chỉ hash nội dung thật khi quyền và nguồn cho phép. Không dùng tên file, ngày chụp, thumbnail hay partial hash làm kết luận trùng tuyệt đối. Các mục có kích thước chưa biết đi qua luồng riêng hoặc không được so sánh nếu chưa đọc được. Asset nhiều thành phần (Live Photo, RAW+JPEG theo cách nguồn nhóm) cần strategy riêng; không đánh đồng hash của một thành phần với toàn bộ asset. Giữ metadata và nguồn trong nhóm để người dùng quyết định giữ bản nào ngay cả khi bytes giống nhau.

### 11.2. Near duplicate ảnh — pipeline đề xuất

```mermaid
flowchart LR
    A[Image asset] --> B[Decode thumbnail / EXIF orientation]
    B --> C[Compute pHash / dHash]
    C --> D[Candidate index]
    D --> E[Verify visual similarity]
    E --> F[Conservative clustering]
    F --> G[Optional quality ranking]
    G --> H[Human comparison]
```

1. Decode ảnh xuống kích thước giới hạn, xử lý EXIF orientation, dùng biểu diễn màu nhất quán. Không chỉnh sửa bản gốc.
2. Tạo perceptual hash, ví dụ pHash 64-bit dựa trên DCT hoặc dHash. Hash bền hơn so với byte hash đối với một số thay đổi nhỏ, nhưng không bảo đảm chịu được crop/rotation/chỉnh sửa mạnh.
3. Tìm ứng viên bằng khoảng cách Hamming. Ví dụ thử nghiệm `d ≤ 6` cho hash 64-bit, không dùng ngưỡng này như tiêu chuẩn chính thức trước khi benchmark.
4. Xác minh ứng viên bằng đặc trưng bổ sung, ví dụ tỷ lệ khung hình, similarity trên ảnh đã căn chỉnh, SSIM hoặc color histogram. Timestamp chỉ dùng làm tín hiệu ưu tiên, không loại bỏ cứng các bản sao được tạo vào thời điểm khác.
5. Tạo nhóm thận trọng. Không dùng connected components đơn thuần vì A giống B và B giống C chưa chắc A giống C. Yêu cầu mỗi thành viên đạt ngưỡng với đại diện và kiểm tra độ phân tán hoặc complete-link trong nhóm nhỏ.
6. Xếp hạng chất lượng nếu đủ tín hiệu và hiển thị toàn bộ nhóm để người dùng quyết định.

### 11.3. Hamming distance

```text
distance(h1, h2) = popcount(h1 XOR h2)
similarity = 1 - distance(h1, h2) / 64
```

Similarity ở đây là độ gần của hash, không phải xác suất hai ảnh trùng. UI nên dùng nhãn `Trùng nội dung` hoặc `Ảnh gần giống` thay vì hiển thị % gây hiểu nhầm.

### 11.4. Hiệu năng tìm ứng viên

So sánh toàn bộ n ảnh với nhau có n(n−1)/2 cặp. Với 10.000 ảnh, khoảng 49.995.000 cặp. So sánh hash đơn giản có thể đủ cho prototype nhỏ, nhưng xác minh ảnh từng cặp không phù hợp với thư viện lớn. Có thể dùng BK-tree trên khoảng cách Hamming, multi-index hashing hoặc bucket theo thuộc tính, sau đó xác minh số ít ứng viên. Benchmark trước khi thêm index phức tạp; không mặc định một cấu trúc có độ phức tạp đảm bảo tốt trên mọi phân bố.

### 11.5. Có cần AI model không?

MVP không bắt buộc neural network. Exact hashing + perceptual hashing + xác minh ảnh là pipeline nhẹ, dễ giải thích và chạy local. Embedding từ MobileNet hoặc mô hình image encoder nhỏ có thể bổ sung khả năng tìm ứng viên khi ảnh đã crop/chỉnh sửa, nhưng semantic similarity có thể gom ảnh khác nhau chỉ vì cùng chủ đề. Vì vậy embedding chỉ dùng như candidate signal, không thay thế kiểm tra near-duplicate. Đánh giá thêm chi phí tải model, RAM, pin, license, và hiệu năng native trước khi đưa vào sản phẩm.

### 11.6. Các loại similarity trong tương lai

| Loại | Hướng mở rộng |
|---|---|
| Video | Hash frame lấy mẫu theo thời gian, thời lượng, căn chỉnh sequence; kiểm tra audio nếu cần |
| Audio | Audio fingerprint trên tín hiệu đã chuẩn hóa |
| Văn bản | Normalize có kiểm soát, shingle/MinHash hoặc SimHash; phân biệt văn bản gần giống và file giống byte |
| PDF | Text fingerprint và page image fingerprint; không đánh đồng tài liệu scan với bản text |
| Office | So sánh nội dung trích xuất với bảo toàn phân biệt phiên bản; metadata/format có thể quan trọng |

Những tính năng này không thuộc cam kết MVP. Các loại tài liệu có ý nghĩa phiên bản khác nhau không nên tự động chọn xóa chỉ vì nội dung tương tự.

### 11.7. Đánh giá thuật toán

Tạo dataset kiểm thử có nhãn thủ công gồm exact copies, ảnh burst, resize/compress, crop nhẹ, rotation, ảnh cùng người nhưng khác khoảnh khắc, cùng cảnh nhưng khác ngày, ảnh tài liệu và ảnh screenshot có chữ khác nhau. Chia train/tuning/test theo nguồn ảnh hoặc sự kiện để tránh leakage. Đo precision, recall ở mức cặp, tỷ lệ nhóm có thành viên không phù hợp, thời gian quét, peak memory và mức tiêu hao pin. Ưu tiên precision cao hơn recall trong Near Duplicate vì gợi ý sai có thể làm người dùng xóa mất ảnh khác biệt. Không có số liệu thực nghiệm ở giai đoạn đặc tả này.

---

## 12. Khả năng triển khai trên từng nền tảng

### 12.1. So sánh nguồn và giới hạn

| Nền tảng / nguồn | Cách truy cập đề xuất | Thao tác loại bỏ |
|---|---|---|
| iOS Photos | PhotoKit, quyền đọc/ghi phù hợp; tôn trọng limited library | `PHPhotoLibrary.performChanges` và yêu cầu xóa asset qua PhotoKit; OS quản lý xác nhận và Recently Deleted theo hành vi thực tế |
| iOS Files | `UIDocumentPickerViewController`, security-scoped URL, file coordination khi cần | Phụ thuộc file provider và quyền được cấp; không cam kết thùng rác/restore chung |
| Android Photos/Videos | MediaStore và quyền phù hợp theo phiên bản; chọn dữ liệu giới hạn khi cần | Android 11+ có cơ chế `createTrashRequest` / `createDeleteRequest`; yêu cầu người dùng theo OS |
| Android Documents | Storage Access Framework (SAF), document URI/tree URI được cấp quyền | Theo quyền và capability của DocumentsProvider; không giả định có trash |
| Windows local | Native folder picker và filesystem API | Ưu tiên Recycle Bin qua native shell operation; một số volume/path không hỗ trợ |
| macOS local | Native folder picker; security-scoped access khi sandbox yêu cầu | Ưu tiên native trash operation; xử lý quyền và volume không hỗ trợ |
| Linux local (mở rộng) | Native/portal folder picker và filesystem API | Sử dụng trash theo môi trường desktop/filesystem nếu hỗ trợ; không fallback xóa im lặng |

**Lưu ý quan trọng:** Android Photo Picker chủ yếu cấp quyền đọc đối tượng được chọn; không được coi URI của picker là quyền xóa. iOS và Android không cho phép ứng dụng thông thường tự do duyệt toàn bộ vùng lưu trữ hoặc dữ liệu private của ứng dụng khác. `READ_MEDIA_IMAGES` và `READ_MEDIA_VIDEO` còn chịu quy định phân phối của Google Play; cần đánh giá điều kiện quyền truy cập rộng trước khi phát hành. Hỗ trợ file picker theo nguồn khi quyền rộng không phù hợp. [1–6]

### 12.2. Chiến lược quyền

- Xin quyền đúng nhu cầu, không xin tất cả quyền ngay onboarding.
- Tách quyền đọc, truy cập lại sau khi khởi động, ghi/xóa và restore.
- Hiển thị library limited/partial như một trạng thái bình thường.
- Không yêu cầu all-files access Android chỉ để đơn giản hóa việc triển khai.
- Khi quyền bị thu hồi, dừng thao tác, đánh dấu mục inaccessible và cho phép cấp lại quyền.
- Với file provider, không nhập bản sao vào app rồi giả định đang xóa bản gốc. Phải giữ tham chiếu đúng đối tượng nguồn nếu quyền cho phép.

### 12.3. Stack đề xuất

| Lớp | Phương án ưu tiên | Lý do |
|---|---|---|
| UI đa nền tảng | Flutter + Dart | Một UI codebase cho mobile/desktop, phù hợp animation và layout responsive |
| Native bridge | Swift (iOS/macOS), Kotlin (Android), C++/native Windows bridge khi cần | Quyền, PhotoKit, MediaStore, file picker, recycle bin cần API riêng |
| Domain/application | Dart package độc lập Flutter widget | Dễ test và dùng chung logic giữa nền tảng |
| Database | SQLite thông qua thư viện hỗ trợ target platform | Lưu metadata, phiên, fingerprint và decision log local |
| Image processing | Native/Dart library đã benchmark; Rust FFI nếu có bottleneck | Tránh xây native core nặng trước khi đo |
| PDF/video/Office preview | Renderer/native plugin được đánh giá theo nền tảng | Có fallback; cần kiểm tra license, codec, parser và hỗ trợ desktop |
| Backend | Không bắt buộc cho MVP | Giảm chi phí, bảo mật và dependency mạng |

Flutter là lựa chọn đề xuất, không phải yêu cầu cứng. Một lựa chọn khác là native Swift/Kotlin cho mobile kết hợp Tauri hoặc native desktop. Cách đó có thể tối ưu integration OS hơn nhưng tăng công sức chia sẻ UI và duy trì hai hoặc nhiều codebase. Nếu nhóm ưu tiên Rust, có thể thêm Rust core qua FFI cho hashing, indexing và xử lý ảnh sau khi profiling; không cần dùng Rust ngay chỉ vì mục tiêu abstract.

Mọi thư viện cụ thể và quyền phát hành cần xác minh khi bắt đầu implementation. Không có prototype chạy thử để xác nhận mức độ tương thích hiện tại giữa các plugin và các OS version.

### 12.4. Cấu trúc repository gợi ý

```text
DataSweeper/
├── apps/
│   └── sweeper_app/              # Flutter app và native bridges
│       ├── lib/
│       │   ├── features/
│       │   │   ├── home/
│       │   │   ├── swipe/
│       │   │   ├── similar/
│       │   │   ├── review/
│       │   │   └── settings/
│       │   └── design_system/
│       ├── android/
│       ├── ios/
│       ├── windows/
│       └── macos/
├── packages/
│   ├── domain/                  # Entities, ports, pure logic
│   ├── application/             # Use cases
│   ├── source_adapters/
│   ├── preview_engine/
│   ├── similarity_engine/
│   └── local_repository/
├── tests/
│   ├── fixtures/
│   ├── integration/
│   └── benchmarks/
└── docs/
    ├── product-spec.md
    ├── architecture.md
    └── platform-capabilities.md
```

---

## 13. Yêu cầu phi chức năng

Các giá trị dưới đây là mục tiêu thiết kế/benchmark ban đầu, chưa được đo trên phần cứng thực tế.

| Yêu cầu | Mục tiêu |
|---|---|
| Responsive UI | Hướng đến 60 FPS khi quẹt trên thiết bị tham chiếu; theo dõi dropped frames |
| Quyết định | Ghi local không chặn animation; bảo đảm persistence trước khi báo đã lưu |
| First card | Mục tiêu khoảng ≤ 1 giây sau khi metadata và preview đầu tiên sẵn sàng, không tính prompt OS/tải cloud |
| Prefetch | 2–5 thẻ kế tiếp, điều chỉnh theo loại và memory pressure |
| Library lớn | Benchmark 1.000, 10.000 và 50.000 mục; không load toàn bộ full-size images |
| Cache | LRU giới hạn dung lượng (ví dụ 128–256 MB mobile, 512 MB desktop; có thể điều chỉnh) |
| Offline | Các tính năng cốt lõi hoạt động với dữ liệu local đã cấp quyền; cloud-only có giới hạn |
| Data integrity | Không thực thi remove nếu chưa xác nhận; không báo thành công khi chưa có kết quả nguồn |
| Resilience | Tiếp tục phiên sau đóng app, reconcile thao tác đang thực thi |
| Privacy | Không upload nội dung hay fingerprint mặc định; telemetry opt-in, không kèm path/tên file |

### 13.1. Tối ưu tài nguyên

Scanner trả metadata theo batch, UI cập nhật tăng dần; tạo thumbnail theo kích thước hiển thị, giải phóng preview cũ; dùng stream để hash file lớn. Similar scan ưu tiên dữ liệu local và không mặc định tải hàng nghìn cloud-only assets. Dùng fingerprint cache keyed theo item version + algorithm version. Invalidate cache khi nội dung đổi hoặc quyền bị thu hồi theo chính sách privacy. Cho phép pause scan và giới hạn worker trên mobile khi thiết bị nóng hoặc pin yếu. Không hứa quét tiếp khi hệ điều hành đình chỉ tiến trình.

### 13.2. Quyền riêng tư và threat model

Tài sản cần bảo vệ gồm nội dung tệp, thumbnail, tên/đường dẫn, fingerprint, permission tokens và decision history. Rủi ro gồm plugin preview thực thi nội dung độc hại, thao tác ngoài scope, quyền cũ, dữ liệu nhạy cảm lưu trong log/cache, và race condition khi tệp bị thay thế. Biện pháp: least privilege, kiểm tra scope/capability/version tại execution, sandbox parser, secure storage cho token nếu thích hợp, cache vùng riêng, tránh log nội dung và lọc telemetry. Cung cấp tùy chọn xóa lịch sử/cache độc lập với xóa tệp gốc. Không tuyên bố dữ liệu được mã hóa end-to-end khi MVP không có cơ chế đồng bộ.

---

## 14. Phạm vi MVP và roadmap

### 14.1. MVP Definition

MVP là phiên bản có đủ hai trải nghiệm cốt lõi, không chỉ là giao diện swipe giả lập. Người dùng có thể thực sự chọn dữ liệu local, xem trước, đánh dấu, so sánh ảnh tương đồng, review và thực thi thao tác được OS cho phép.

| Tính năng | Ưu tiên | Phạm vi MVP |
|---|---|---|
| Swipe / Keep / Remove / Skip / Undo | P0 | Mobile gesture, desktop keyboard/nút |
| Source picker | P0 | Desktop folder, mobile media/documents theo quyền |
| Filter theo loại | P0 | Image, video, PDF, document, text và other |
| Preview | P0 | Ảnh, video, PDF, text cơ bản; Office/other có fallback |
| Review và native operation | P0 | Xác nhận, capability check, trash ưu tiên, báo lỗi |
| Exact duplicates | P0 | Tệp đọc được và fingerprint hợp lệ |
| Similar photos | P0 | Near duplicates, group grid, giữ một/nhiều ảnh |
| Persistence | P0 | Lưu/tiếp tục phiên, decision log, reconcile |
| Minimal responsive UI | P0 | Light/dark, layout mobile/desktop, accessibility cơ bản |
| Best Pick nâng cao | P1 | Gợi ý dễ giải thích, không bắt buộc cho lõi |
| Compare View zoom đồng bộ | P1 | So sánh hai ảnh chi tiết |
| Office preview chuyên sâu | P1 | Native/renderer theo platform, fallback khi không hỗ trợ |
| Multiple scopes / advanced filters | P1 | Duyệt kết hợp nhiều folder/nguồn |
| Similar video/audio/text | P2 | Strategy riêng, cần benchmark |
| Cloud connectors, sync | P2 | Opt-in, permission rõ ràng, không đồng bộ lệnh xóa ngầm |

### 14.2. Các giai đoạn phát triển

| Giai đoạn | Kết quả cần đạt |
|---|---|
| 0 — Proof of concept | Kiểm chứng đọc/preview/trash thật ở một desktop OS và một mobile OS; test quyền bị từ chối và không có trash |
| 1 — Swipe core | Domain, session, renderer registry, decision engine, UI và bộ fixture |
| 2 — Safe operations | Review, plan, capability checks, journal, reconcile, partial failures |
| 3 — Similar Mode | Exact hash, pHash, candidate retrieval, nhóm, giao diện chọn giữ |
| 4 — Platform parity | Native adapters cho các OS còn lại, kiểm thử quyền/store policy, responsive layout |
| 5 — Beta | Kiểm thử thư viện lớn, benchmark, accessibility, tài liệu sử dụng, ký và phân phối app |
| 6 — Extension | Best Pick tốt hơn, Office renderer, thêm sources và similarity strategies |

Đề xuất khởi đầu với Windows hoặc macOS + Android để kiểm chứng kiến trúc trên hai kiểu nguồn khác nhau, sau đó tích hợp iOS/OS còn lại. Thứ tự này là lựa chọn kỹ thuật chưa dựa trên quy mô nhóm hoặc thiết bị test. Không ước lượng lịch phát hành khi chưa có thông tin nhân lực và kinh nghiệm.

### 14.3. Backlog theo epic

- **EP-01 Source:** picker, permission state, streaming scanner, stable identity, filter, protection rules.
- **EP-02 Preview:** registry, image renderer, video, PDF, text, generic fallback, cache và cancellation.
- **EP-03 Swipe:** card gesture, action buttons, keyboard, progress, pause, Undo và skip queue.
- **EP-04 Review:** pending list, deselect, preflight, native confirmation, action journal, results và restore guidance.
- **EP-05 Similar:** exact hash, image pHash, candidate index, verification, grouping, selection, group skip và optional Best Pick.
- **EP-06 Infrastructure:** SQLite migration, session recovery, crash handling, privacy, metrics, platform integration.
- **EP-07 UI/QA:** responsive components, localization, accessibility, benchmark, safety and release checks.

---

## 15. User stories và Acceptance Criteria

| ID | User story | Điều kiện nghiệm thu |
|---|---|---|
| US-01 | Tôi muốn chọn một thư mục trên desktop | Chỉ liệt kê tệp trong phạm vi, tôn trọng tùy chọn thư mục con; không đi qua symlink ra ngoài |
| US-02 | Tôi muốn dọn theo loại trên mobile | Chọn ảnh/video hoặc tài liệu từ nguồn được cấp quyền; không hiển thị dữ liệu ngoài quyền |
| US-03 | Tôi muốn quẹt trái để loại bỏ | Ghi Remove, tăng số pending, chuyển thẻ; tệp gốc chưa thay đổi |
| US-04 | Tôi muốn quẹt phải để giữ | Ghi Keep, chuyển thẻ, không di chuyển hay sửa dữ liệu gốc |
| US-05 | Tôi muốn sửa quyết định nhầm | Undo phục hồi đúng trạng thái và mục vừa xử lý; hỗ trợ event nhóm |
| US-06 | Tôi muốn xem nội dung file | Preview theo loại; có fallback khi lỗi; thao tác đọc không kích hoạt swipe |
| US-07 | Tôi muốn chọn giữa ảnh giống nhau | Nhóm hiển thị các ảnh, cho giữ nhiều ảnh, giữ tất cả, skip; không xóa khi chưa review |
| US-08 | Tôi muốn tìm bản sao thật sự | File giống bytes vào nhóm exact sau hash; file cùng tên khác nội dung không vào nhóm exact |
| US-09 | Tôi muốn kiểm tra trước khi loại bỏ | Review hiển thị mục, size ước tính, nguồn, cảnh báo, cho bỏ chọn và xác nhận |
| US-10 | Tôi muốn an toàn nếu file đổi sau khi quẹt | Preflight phát hiện thay đổi hoặc không xác minh được; không thực thi kế hoạch cũ trên mục đó |
| US-11 | Tôi muốn tiếp tục sau khi đóng app | Khôi phục session và quyết định đã lưu; đối chiếu operation chưa rõ trạng thái |
| US-12 | Tôi không muốn cấp toàn bộ quyền | Có thể chọn scope giới hạn, ứng dụng hoạt động với quyền hiện có và nêu rõ hạn chế |
| US-13 | Tôi muốn khôi phục file nếu có thể | App chỉ cung cấp restore khi khả năng thực tế hỗ trợ; nếu không, chỉ dẫn công cụ hệ thống |
| US-14 | Tôi muốn dọn dữ liệu offline | Duyệt/so sánh dữ liệu local không bắt buộc login hay mạng; cloud-only không tải ngầm |
| US-15 | Tôi muốn dùng bàn phím hoặc screen reader | Có đường đi tới toàn bộ thao tác cốt lõi không cần gesture, focus và nhãn rõ ràng |

---

## 16. Kế hoạch kiểm thử

### 16.1. Unit tests

Kiểm thử state machine, reducer quyết định, Undo/redo nội bộ nếu có, event nhóm nguyên tử ở local DB, filter, type resolver, hash, Hamming distance, grouping, score, registry fallback, capability validation và action plan immutability. Dùng mock adapter để mô phỏng permission denied, stale identity, unsupported trash, transient error.

### 16.2. Integration và end-to-end

| Case | Kết quả mong đợi |
|---|---|
| Quẹt 100 mục, Undo, đóng app, mở lại | Đúng thứ tự, không mất các quyết định đã xác nhận lưu |
| Quẹt trái một tệp quan trọng nhưng chưa Review | Tệp vẫn tồn tại nguyên vẹn |
| Xác nhận Review rồi từ chối dialog OS | Không báo xóa thành công, mục còn trong trạng thái phù hợp |
| File bị đổi nội dung trước khi xác nhận | Đánh dấu stale, yêu cầu duyệt lại |
| File bị đổi/replace giữa preflight và execute | Kiểm tra native gần thời điểm thực thi, từ chối khi identity không khớp; ghi nhận giới hạn race nếu API không bảo đảm |
| Thư mục chứa symlink ra ngoài scope | Không truy cập/xóa mục ngoài scope |
| Quyền bị thu hồi giữa scan | Dừng phần scan liên quan, app vẫn hoạt động với nguồn còn quyền |
| 1 batch có 3 thành công, 2 thất bại | Báo riêng từng kết quả, retry không lặp các mục đã thành công |
| App crash giữa batch | Khôi phục journal, đối chiếu trạng thái thực tế trước retry |
| Hai file cùng tên khác nội dung | Không gom exact duplicate |
| Ảnh cùng cảnh nhưng khác khoảnh khắc | Không tự xóa; đo false positives của grouping |
| Nhóm A~B, B~C nhưng A khác C | Clustering không gộp bừa theo transitive chain |
| Cloud-only file hoặc provider read-only | Không tự tải hay xóa, hiển thị trạng thái |
| USB/network drive tháo ra | Không ghi success giả, cho chọn lại nguồn |
| PDF lỗi, archive bomb, HTML script | Preview fallback, không thực thi mã, tài nguyên trong giới hạn |
| 50.000 tệp | UI còn phản hồi, RAM/cache trong mức benchmark, có thể hủy quét |

Chỉ dùng fixture hoặc thư mục thử nghiệm có backup để kiểm tra hành động xóa thật. Cần test trên thiết bị iOS/Android thật và các hệ thống desktop mục tiêu vì simulator/mock không đại diện đầy đủ quyền native và hành vi trash.

### 16.3. Usability testing

Quan sát người dùng chưa từng dùng app thực hiện ba nhiệm vụ: dọn 20 ảnh, tìm và chọn giữ giữa nhóm ảnh tương đồng, dọn một thư mục có nhiều định dạng. Đo thời gian hoàn thành, số lần thao tác sai, số lần cần Undo, khả năng hiểu sự khác nhau giữa Remove và Delete/Trash, tỷ lệ tìm được Review, mức độ tự tin khi xác nhận. Điều chỉnh gesture threshold, nhãn, thông tin preview và bố cục dựa trên kết quả.

---

## 17. Chỉ số đánh giá sản phẩm

| Nhóm | Chỉ số |
|---|---|
| Hiệu quả | Số mục đã xem/phút, thời gian hoàn thành phiên, số quyết định hữu ích |
| An toàn | Số lần Undo, số plan stale bị chặn, tỷ lệ thao tác bị từ chối/failed, sự cố mất dữ liệu ngoài ý muốn |
| Similarity | Precision/recall trên dataset nhãn, tỷ lệ nhóm bị bỏ qua, nhóm sai, thời gian xử lý |
| Hiệu năng | Time to first card, frame drops, scan throughput, peak memory, battery impact |
| Trải nghiệm | Tỷ lệ hoàn thành nhiệm vụ test, mức độ hiểu Review, phản hồi về preview và gesture |

Không tối ưu sản phẩm theo số file bị xóa như mục tiêu duy nhất; Keep cũng là một quyết định có giá trị. Không dùng gamification, streak hoặc thông báo gây áp lực khiến người dùng loại bỏ nhiều dữ liệu hơn cần thiết. Các chỉ số có thể lưu local và chỉ thu thập tổng hợp khi người dùng đồng ý.

## 18. Định hướng mở rộng và mô hình kinh doanh (tùy chọn)

Core Swipe, Review, Undo và bảo vệ dữ liệu nên luôn khả dụng. Nếu thương mại hóa, cân nhắc bản miễn phí cho dọn local cơ bản và bản trả phí một lần hoặc Pro cho xử lý thư viện lớn, advanced comparison, rule/filter nâng cao và nhiều nguồn. Không đặt việc khôi phục hoặc ngăn xóa nhầm sau paywall. Chưa có cơ sở chốt giá hay mô hình subscription; xác thực nhu cầu bằng prototype trước.

Các hướng mở rộng ưu tiên: auto-tag và smart collections nhưng vẫn do người dùng chọn; thêm provider cloud; mở rộng các chiến lược similarity; tùy chọn move/archive thay vì xóa; đồng bộ metadata quyết định giữa thiết bị nếu có consent và giải quyết conflict. Mọi thao tác xóa phải giữ xác nhận rõ ràng theo thiết bị/nguồn, không tự động áp dụng quyết định từ máy khác.

## 19. Rủi ro, quyết định thiết kế và các câu hỏi mở

| Rủi ro | Biện pháp / việc cần xác minh |
|---|---|
| API mobile không cho quét/xóa toàn bộ dữ liệu | Capability-aware adapter, proof of concept theo OS, quyền tối thiểu, review policy store |
| Xóa nhầm vì gesture | Remove là pending, undo, review, xác nhận native, kiểm tra file identity |
| Ảnh không thực sự trùng bị gom cùng | Xác minh thêm, ngưỡng thận trọng, human-in-the-loop |
| Preview Office/codec khác nhau | Kiểm chứng renderer từng OS, fallback đọc metadata/mở ngoài |
| Dung lượng báo sai | Ước tính size logic, phân biệt trash và free space, tránh đếm trùng asset |
| Chi phí duy trì nhiều nền tảng | Chia sẻ domain/UI, giữ native adapter mỏng, phát triển theo từng target |
| Abstract quá mức | Chỉ trừu tượng hóa những khác biệt thực tế đã xuất hiện; chưa xây plugin marketplace hay hệ thống cloud phức tạp |

Các quyết định đề xuất thêm ngoài yêu cầu gốc gồm: tên DataSweeper; mặc định quẹt trái Remove, phải Keep; loại bỏ qua Review thay vì xóa ngay; local-first; lựa chọn Flutter; exact duplicate cho nhiều định dạng; không tự động xóa theo điểm tương đồng; hỗ trợ Windows/macOS/iOS/Android trước Linux. Tất cả có thể điều chỉnh sau thử nghiệm.

Các vấn đề chưa chốt: OS/version tối thiểu, mức độ preview Office thực sự cần ở MVP, bộ thư viện cụ thể, khả năng truy cập media rộng trên Google Play, bộ thiết bị benchmark, yêu cầu đa ngôn ngữ, pricing và quy mô nhóm. Không có thử nghiệm thực tế hoặc số liệu mô hình ở bản đặc tả này; các ngưỡng, trọng số và mục tiêu hiệu năng là giả thuyết thiết kế.

## 20. Kết luận định hướng triển khai

DataSweeper không nên được xây như một ứng dụng xóa ảnh có thêm vài định dạng file. Cách tiếp cận phù hợp là xây dựng **một engine hỗ trợ quyết định trên dữ liệu**, với `DataItem`, `DataSourceAdapter`, `PreviewRenderer`, `SimilarityStrategy` và `DecisionEngine` là các điểm mở rộng chính.

Hai trải nghiệm chính cần giữ đơn giản: Swipe xử lý từng mục, Similar xử lý từng nhóm. Mobile ưu tiên chọn loại dữ liệu, desktop ưu tiên thư mục, nhưng cả hai dùng cùng domain, session, decision và review pipeline. Khác biệt giữa hệ điều hành được xử lý ở adapter, không bị che giấu bằng lời hứa truy cập/xóa đồng nhất.

Tiêu chuẩn quan trọng nhất để hoàn thành MVP: người dùng có thể duyệt và quyết định nhanh, nhìn thấy dữ liệu giống nhau cùng lúc, hiểu chính xác những gì sắp bị loại bỏ, và không mất quyền kiểm soát dữ liệu trong suốt quá trình.

---

## Phụ lục A — Tài liệu tham khảo triển khai nền tảng

Các nguồn chính thức dưới đây được đối chiếu ngày 12/12/2026. Chúng hỗ trợ các nhận định về quyền và file provider, không chứng minh prototype đã triển khai thành công.

1. Apple Developer — PHPhotoLibrary: https://developer.apple.com/documentation/photos/phphotolibrary
2. Apple Developer — Requesting Changes to the Photo Library: https://developer.apple.com/documentation/photokit/requesting-changes-to-the-photo-library
3. Apple Developer — Providing access to directories: https://developer.apple.com/documentation/uikit/providing-access-to-directories
4. Android Developers — Access media files from shared storage: https://developer.android.com/training/data-storage/shared/media
5. Android Developers — MediaStore API reference: https://developer.android.com/reference/android/provider/MediaStore
6. Android Developers — Photo picker: https://developer.android.com/training/data-storage/shared/photo-picker

