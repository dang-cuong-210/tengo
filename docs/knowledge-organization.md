# Search, Tags & Collections — Phase 2.4

Tiếp tục Knowledge Editor trên nhánh `feat/tengo-knowledge-library`, base `38a1013df46a39b52b6f7891f37186134ba4238b`.

## Tìm kiếm và lọc

Tái sử dụng `librarySearchFilter` và `knowledgeService.list`. Tìm chuỗi con literal trên các trường hiện có, hỗ trợ Nhật/Trung/Anh và chữ Hán; không chuyển sang tokenizer chỉ dành cho tiếng Anh. Ô tìm kiếm chờ 350 ms và chờ hoàn tất IME trước khi cập nhật URL.

URL lưu `q`, `kind`, nhiều `tag`, `collection`, `sort=newest|oldest|updated`. Nhiều tags dùng điều kiện **khớp tất cả**, kết hợp AND với danh mục, từ khóa và bộ sưu tập. Tối đa 10 tags mỗi truy vấn. ID/query không hợp lệ được bỏ qua hoặc bị Zod từ chối tại service. Mặc định mới nhất trước, khóa phụ `id` để phân trang ổn định.

Các empty inner embeds PostgREST trên `knowledge_tags` và `collection_items` lọc parent **trước** `range`; không lấy 100 liên kết rồi lọc client-side. Mỗi alias có phạm vi user/workspace và bỏ tombstone. React Query cache bao gồm đầy đủ điều kiện và phạm vi; link vào chi tiết giữ URL quay lại kết quả.

## Tags và bộ sưu tập

- `/library/tags`: tạo/đổi tên/đổi màu/xóa mềm tag; gợi ý các tên đã có. Constraint canonical trong database xử lý cả thao tác đồng thời; lỗi tên trùng hiển thị bằng tiếng Việt.
- `/library/collections`: tạo/đổi tên/mô tả/xóa mềm bộ sưu tập.
- Knowledge Detail: tìm tag đã tồn tại; gắn/gỡ nhiều tags và nhiều bộ sưu tập bằng checkbox. Dữ liệu kiến thức không bị nhân bản. Trạng thái chờ phản ánh thao tác, khóa thao tác lặp, rollback hiển thị nếu lỗi và refetch cache sau khi ghi.
- Collection Detail: mục “Sắp xếp & gỡ kiến thức” cho phép nhập vị trí số nguyên 0–2147483647, lưu và gỡ có xác nhận. Số nhỏ đứng trước, cùng vị trí theo ID liên kết. Đây là sắp xếp thủ công bằng nút và ô nhập, hỗ trợ bàn phím và thiết bị cảm ứng.
- Xóa tags/bộ sưu tập có xác nhận; chỉ xóa mềm parent và liên kết, giữ kiến thức gốc. Gắn lại dùng hàng liên kết mới theo hợp đồng Phase 2.1.

Không thêm migration, không đổi grants/RLS/schema, không dùng service-role ở frontend. Ghi dữ liệu đi qua các service hiện có, suy ra owner từ Supabase Auth; workspace đến từ context đã xác thực. Invalidation luôn theo user/workspace ban đầu, không trộn cache khi chuyển workspace.

## Kiểm thử

`npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run build`, `npm run test:e2e`. HTTP-boundary tests kiểm tra cấu trúc inner embeds, scoping, phân trang và thứ tự. `organization.spec.ts` kiểm tra CRUD metadata, IME/CJK, kết hợp bộ lọc/URL/Back, nhiều quan hệ, vị trí thủ công, lỗi/retry, cách ly workspace và responsive 320/390/1440 px; giữ hồi quy Phase 1–2.3.

`library.development.test.ts` chỉ chạy khi có explicit opt-in `TENGO_LIVE_QA=1`, hai tài khoản disposable đúng mẫu tên được allowlist và project reference đúng `rujqcmiuwskqvaixotma`. Credentials phải ở file ngoài repository, đường dẫn qua `TENGO_QA_CREDENTIALS`; báo cáo không ghi JWT/mật khẩu. Test gọi service/SDK/PostgREST thật, kiểm tra inner embeds và RLS hai tài khoản. Sau nghiệm thu Preview phải xóa đúng hai tài khoản thử qua Auth Admin, xác minh cascade cleanup và dữ liệu Foundation cá nhân còn nguyên. Không dùng tài khoản cá nhân để seed hay sửa học liệu.

CI chạy toàn bộ E2E Chromium và thêm `npx playwright test tests/e2e/organization.spec.ts --browser=webkit` để kiểm tra các luồng Phase 2.4 trên engine WebKit. Preview vẫn có Vercel Authentication; không tắt bảo vệ hay Automatic Deployments. Chỉ deploy CLI vào môi trường Preview. Chromium/WebKit responsive không thay thế kiểm thử Safari trên iPhone thật.
