# Duplicate Management & Draft Protection — Phase 2.5

Base: `1079f0e40f42e0c2b11fa4a83eb0be4bc83e9e00`, nhánh `feat/tengo-knowledge-library`.

## Nội dung trùng

Tái sử dụng `duplicateService.find` và RPC `find_knowledge_duplicates`: cùng workspace, cùng loại và tiêu đề chuẩn hóa theo hợp đồng Phase 2.1. Không phải kiểm tra tương đồng ngữ nghĩa. Truy vấn gợi ý chờ 450 ms và kết thúc IME; mục đang sửa được loại khỏi kết quả. Trước mỗi lần lưu vẫn kiểm tra mới, và unique constraint là lớp bảo vệ khi có race.

Thẻ trùng hiển thị tiêu đề, loại, cách đọc và nghĩa của kiến thức đã có. Người dùng có thể mở chi tiết hoặc đưa focus về tiêu đề để chỉnh sửa bản nhập. Bản nhập được giữ trong nháp. Không tự ghi đè, hợp nhất hoặc xóa kiến thức đã tồn tại. Lỗi kiểm tra trùng không cho phép bỏ qua preflight khi lưu.

## Bản nháp

Khóa: `tengo:knowledge-draft:v1:<userId>:<workspaceId>:<itemId|new>`. Một bản nháp tạo mới trên mỗi workspace, mỗi mục chỉnh sửa có khóa riêng. Đăng xuất không xóa nháp của chủ sở hữu; route guard và khóa theo tài khoản ngăn tài khoản khác đọc/hiển thị chúng. Cùng tài khoản có thể đăng nhập lại để khôi phục.

`draftStorage.ts` dùng envelope/schema Zod phiên bản 1: UID/workspace/item, revision UUID, thời điểm lưu, `baseUpdatedAt` và allowlist trường Knowledge Editor. Không serialize Session/User, mật khẩu hoặc token. SDK Auth vẫn dùng cơ chế session vốn có riêng, không thuộc namespace nháp.

- Lưu đồng bộ vào localStorage khi input thay đổi, kể cả nội dung đang nhập dở; không trim hoặc đổi chữ IME. Trạng thái ghi lỗi hiển thị rõ, giữ nội dung trong form và vẫn cho lưu Supabase khi hợp lệ.
- Giới hạn 256 KB UTF-8 cho mỗi envelope, tối đa 20 ví dụ với ID duy nhất. Dữ liệu hỏng, phiên bản khác hoặc scope sai không được đưa vào form.
- Khi mở lại có lựa chọn **Khôi phục bản nháp** hoặc **Xóa bản nháp**. Xóa có xác nhận và chỉ tác động local; dùng bản server sau đối chiếu cũng loại nháp tương ứng.
- Khi lưu Supabase thành công, xóa nháp. Nếu storage bị chặn hoặc có revision mới ở tab khác, giữ nháp đó, thông báo server đã lưu, khóa lưu lặp và cho mở kiến thức đã lưu.
- Kiểm tra revision local giúp phát hiện nháp đã đổi ở tab khác; không có cơ chế khóa nguyên tử hoặc đồng bộ nháp giữa nhiều tab/thiết bị.
- Cảnh báo rời trang khi còn thay đổi chưa đồng bộ. Điều hướng nội bộ giữ nháp đã ghi; hủy form không âm thầm xóa nháp.

## Xung đột server

Nháp giữ chính xác chuỗi `updated_at` làm base revision, không chuyển sang JavaScript Date làm mất microsecond. Form không tự thay thế bản nhập khi query refetch.

Khi bản server đổi, hiển thị bản hiện tại và link xem toàn bộ trong tab mới; khóa lưu cho đến khi người dùng chọn dùng bản server hoặc chủ động giữ nháp để chỉnh sửa trên revision mới. Không có merge tự động. Sau quyết định này vẫn cần bấm Lưu.

Trước update, đọc lại server. PATCH của Editor luôn thêm điều kiện `updated_at = baseUpdatedAt`, cùng `user_id`, `language_id`, ID và `deleted_at IS NULL`. Postgres kiểm tra điều kiện khi ghi; `PGRST116` do không còn hàng khớp không được coi là thành công. Form đọc lại để hiển thị xung đột, giữ nháp. Không thêm migration hoặc thay đổi RLS/schema.

Nếu mục đã bị xóa/không truy cập được, chỉ hiển thị nháp của đúng scope ở dạng văn bản có thể sao chép, không tự tạo lại bản server. Có thể chủ động xóa nháp local.

## Kiểm thử và giới hạn

Unit/service tests kiểm tra scope, JSON/schema, allowlist, quota, revision và điều kiện HTTP PATCH. PostgreSQL integration kiểm tra stale write bằng timestamp đầy đủ và các guard account/workspace. E2E `drafts.spec.ts` chạy cả Chromium và WebKit; workflow vẫn chạy toàn bộ hồi quy Phase 1–2.4.

Bản nháp chỉ ở cùng trình duyệt/profile và origin (scheme/host/port). Không tự chuyển sang Preview URL khác hoặc thiết bị khác. Private mode/chính sách trình duyệt/xóa dữ liệu có thể làm mất localStorage; nháp không thay thế bản lưu Supabase. Kiểm thử IME tổng hợp/WebKit không thay thế xác nhận trên iPhone thật.
