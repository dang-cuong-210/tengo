# Safari trên iPhone vật lý — checklist nghiệm thu

Trạng thái: **CHƯA THỰC HIỆN TRÊN IPHONE THẬT**. Playwright WebKit, viewport nhỏ và IME tổng hợp không thay thế kiểm thử thiết bị. Chỉ đánh dấu sau khi thao tác trên iPhone vật lý.

## Chuẩn bị và bằng chứng

- [ ] Ghi model iPhone, phiên bản iOS/Safari, ngày kiểm tra và mạng Wi-Fi/di động.
- [ ] Ghi Preview URL và commit đúng theo báo cáo Phase 2.6; hoàn tất Vercel Authentication bằng tài khoản có quyền.
- [ ] Dùng tài khoản QA riêng trên Tengo Development; không dùng dữ liệu học cá nhân để thử xóa/sửa.
- [ ] Ghi screenshot hoặc mô tả kết quả từng nhóm, kèm lỗi nếu có. Không đưa mật khẩu/token vào bằng chứng.

| Thông tin              | Giá trị do người kiểm thử điền |
| ---------------------- | ------------------------------ |
| Model / iOS / Safari   | Chưa kiểm tra                  |
| Preview / commit       | Chưa kiểm tra                  |
| Wi-Fi / di động / ngày | Chưa kiểm tra                  |
| Kết quả / ảnh / lỗi    | Chưa kiểm tra                  |

## Bố cục, bàn phím và vùng cuộn

- [ ] Portrait ở kích thước tương đương 320, 375, 390, 430 px khi có thiết bị phù hợp; ghi kích thước thực tế, không suy ra đã kiểm tra bốn thiết bị từ một máy.
- [ ] Login, onboarding, Dashboard, Library, category, detail, Editor, tags, collections và settings không tràn ngang; nav không che nội dung.
- [ ] Thu/phóng thanh địa chỉ Safari, cuộn lên/xuống và chuyển portrait/landscape: header, safe area và nút Lưu/Hủy vẫn chạm được.
- [ ] Mở bàn phím từ trường đầu, cuối form, nhiều ví dụ và ghi chú dài: trường đang nhập và vùng cuộn hoạt động; không bị zoom ngoài ý muốn.
- [ ] Đóng bàn phím, dùng Next/Done và quay lại trường trước: nội dung không mất và không submit ngoài ý muốn.
- [ ] Dialog xóa kiến thức/tag/collection: nội dung và nút vừa màn hình, cuộn được, Hủy không xóa; thao tác xác nhận chỉ trên dữ liệu QA.
- [ ] Light, dark và system theme giữ độ đọc được; kiểm tra đổi theme hệ thống khi trang đang mở.

## Japanese, Chinese và English

- [ ] Bàn phím Nhật kana/romaji: nhập, chọn ứng viên kanji, sửa đoạn giữa câu và Enter để chốt ứng viên; không tự Lưu khi đang composition.
- [ ] Bàn phím Trung pinyin: nhập, chọn chữ Hán/ứng viên nhiều từ và Enter/Done; không mất ký tự hoặc tự Lưu.
- [ ] English autocorrect, dấu nháy, emoji, dấu tiếng Việt và dán văn bản CJK nhiều dòng giữ đúng nội dung.
- [ ] Thêm/xóa dòng ví dụ, đổi focus và cuộn khi đang nhập; tag suggestion và search không phá composition.

## Dữ liệu, bản nháp và session

- [ ] Tạo, xem, sửa và soft delete mục QA; danh sách, số đếm và Detail phản ánh kết quả sau lưu.
- [ ] Tiêu đề trùng trong workspace hiển thị đúng mục cũ; mở mục rồi quay lại vẫn khôi phục được bản nhập. Workspace khác không lộ mục đó.
- [ ] Nhập nháp chưa hợp lệ, reload, đóng tab/Safari rồi mở lại cùng URL: có lựa chọn khôi phục và giữ nguyên nội dung.
- [ ] Nháp tạo mới và từng mục chỉnh sửa tách riêng; chuyển workspace rồi quay lại đúng nháp. Xóa nháp cần xác nhận; lưu server thành công xóa nháp tương ứng.
- [ ] Đăng xuất A, đăng nhập B: không hiển thị dữ liệu/nháp A. Đăng nhập lại A: đọc dữ liệu đã lưu và chỉ khôi phục nháp A.
- [ ] Sửa server từ một phiên QA khác, trở lại bản nháp cũ: có cảnh báo, không tự ghi đè; đối chiếu và chọn hành động trước khi Lưu.
- [ ] Thử mất Wi-Fi/di động trong lúc đọc/lưu: thông báo rõ, bản nhập còn; kết nối lại và retry không tạo bản trùng.
- [ ] Phiên hết hạn/refresh bị thu hồi: trở về đăng nhập hoặc thông báo hết hạn rõ ràng; đăng nhập lại đọc đúng dữ liệu.
- [ ] Safari private mode hoặc storage bị chặn/đầy: ghi nhận khả năng lưu nháp thực tế; không coi nháp là đã đồng bộ Supabase.
- [ ] Sau nghiệm thu, đăng xuất, xóa nháp QA và dọn tài khoản/dữ liệu QA; kiểm tra dữ liệu Foundation cá nhân không đổi.

## Đối chiếu với tự động hóa

CI chạy toàn bộ Chromium và WebKit cùng các ca mobile ở bốn chiều rộng, short viewport 500 px, IME tổng hợp, modal, retry mạng và refresh token bị từ chối. Kiểm thử bản build thật xác nhận tải route theo nhu cầu, deep link, lỗi chunk có lối tải lại và nháp vẫn khôi phục được. Thời gian bàn phím, safe area và vòng đời ứng dụng iOS vẫn cần các bước thủ công phía trên.

## Ôn ngoại tuyến

- [ ] Chuẩn bị trang và lưu bộ ôn QA trên Safari, thêm Tengo Offline vào màn hình chính, sau đó kiểm tra mở lại ở chế độ máy bay.
- [ ] Đánh dấu thẻ khó, bật Chỉ ôn thẻ khó, kết hợp tìm kiếm/loại kiến thức, bỏ dấu và quay lại toàn bộ thẻ; không đổi dữ liệu FSRS hoặc bộ JSON gốc.
- [ ] Mở lại bộ đã lưu sau khi đóng/reload: dấu khó của bộ đã lưu được khôi phục; tệp chưa lưu không để lại dấu.

- [ ] Với bộ ôn đã lưu, chuyển thẻ và đổi chiều ôn, đợi thông báo đã lưu vị trí, đóng và mở lại ở chế độ máy bay: đúng thẻ gốc, đúng chiều ôn, đáp án ẩn, tìm kiếm đặt lại, dấu khó được khôi phục. Thử Ôn từ đầu, thay bộ và xóa bộ; vị trí cũ không được áp dụng sang bộ khác.

- [ ] Đánh dấu nhiều thẻ, đóng và mở lại bộ đã lưu trong chế độ máy bay, lọc riêng thẻ khó. Bỏ dấu thẻ khó cuối cùng khi bộ lọc đang bật; sau khi mở lại, số thẻ khó phải bằng 0. Thay hoặc xóa bộ phải xóa dấu liên quan.

- [ ] Trộn thẻ, đi hết bộ và xác nhận mỗi thẻ xuất hiện đúng một lần; tìm kiếm/loại/thẻ khó không làm trộn lại thứ tự. Tắt trộn để trở về thứ tự gốc. Tự đánh giá sau khi xem đáp án; đánh giá lại một thẻ chỉ thay kết quả cũ. Ôn từ đầu hoặc đóng bộ xóa thống kê phiên, không xóa dấu khó và không đổi FSRS. Mở lại bộ đã lưu khôi phục đúng thẻ theo thứ tự gốc.

- [ ] Lưu kết quả phiên khi ngoại tuyến, sửa mức tự đánh giá và cập nhật cùng phiên không tạo bản trùng; mở lại lịch sử theo ngày và tổng lượt xem/nhớ/chưa nhớ. Đóng hoặc ôn từ đầu mà chưa lưu thì không tạo lịch sử. Xóa bộ ôn không xóa lịch sử tổng hợp; xóa lịch sử có xác nhận và không đổi bộ ôn hay FSRS.

- [ ] Trong Lịch sử ôn, chuyển 7/30 ngày và đối chiếu tổng phiên, lượt xem, tỷ lệ tự đánh giá Nhớ và chi tiết từng ngày với lịch sử thật; kiểm tra ngày trống, ranh giới tháng/năm, chế độ tối và màn 320 px. Mở ngoại tuyến, xóa lịch sử và xác nhận biểu đồ về trạng thái trống, không thay đổi bộ ôn hay FSRS.
