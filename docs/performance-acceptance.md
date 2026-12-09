# Phase 2.6 — Performance và nghiệm thu

## Phân tích và thay đổi

Base `6ff0d30c220c48992b17b60c5d6d01d9ae66ad9a` đã lazy-load Library. Auth, Dashboard, onboarding và settings vẫn được import tĩnh; bundle chính chứa cả React/Router, Supabase và Zod nên vượt 500 KB.

Các route Auth/callback, Dashboard, onboarding, settings/account/languages nay dùng `React.lazy` ở cấp module. Suspense trong AppLayout giữ navigation khi nội dung route đang tải; outer boundary phục vụ trang public/onboarding. ErrorBoundary hiện có vẫn cung cấp Tải lại khi tải chunk lỗi. Các trang placeholder nhỏ giữ import tĩnh để tránh thêm request không cần thiết.

Vite 8/Rolldown tách React runtime/Router, Supabase và validation thành các chunk dùng chung theo package. Không tăng ngưỡng cảnh báo, không bỏ chức năng, font CJK hoặc validation.

QA ảnh 320 px phát hiện `body` có min-width cứng 320 px gây tràn khi scrollbar dọc chiếm chiều rộng. Đã bỏ giới hạn này, kiểm tra theo `documentElement.clientWidth` và thêm ca reserved scrollbar gutter ở cả bốn kích thước; không che nội dung bằng overflow hidden.

Nguồn hướng dẫn: [React lazy](https://react.dev/reference/react/lazy), [Vite production build](https://vite.dev/guide/build), [Rolldown manual code splitting](https://rolldown.rs/in-depth/manual-code-splitting).

## Số đo trước/sau

Đo asset cuối cùng đã ghi ra `dist`, cùng dependencies, môi trường Development và Vite build có manifest. Gzip dùng `node:zlib.gzipSync` với cùng cấu hình mặc định; có thể chênh nhẹ con số gzip do reporter Vite hiển thị. KB ở đây là 1.000 byte.

| Chỉ số JavaScript                |   Base 2.5 |  Phase 2.6 |
| -------------------------------- | ---------: | ---------: |
| Entry                            | 646,758 KB |  58,500 KB |
| Chunk lớn nhất                   | 646,758 KB | 257,900 KB |
| Đồ thị import tĩnh ban đầu       | 646,758 KB | 626,785 KB |
| Gzip đồ thị tĩnh ban đầu         | 186,064 KB | 182,857 KB |
| Tất cả JS, kể cả route chưa dùng | 726,056 KB | 730,602 KB |
| Gzip tất cả JS                   | 216,092 KB | 224,343 KB |

Entry giảm khoảng 91%; tổng JS tĩnh ban đầu giảm khoảng 3,1% (gzip khoảng 1,7%). Tổng toàn bộ JS tăng khoảng 0,6% và tổng gzip tăng khoảng 3,8% do overhead các chunk. Không diễn giải mức giảm entry thành tốc độ tải nhanh hơn 91%. Đồ thị tĩnh chưa gồm các route lazy được chọn sau khi React render, CSS, fonts hoặc dữ liệu API. LCP/INP và hiệu năng mạng trên iPhone thật chưa được đo.

Không còn chunk JS vượt ngưỡng cảnh báo 500 KB. Thư viện dùng chung có thể tái sử dụng cache giữa route/deployment khi nội dung không đổi. Các phép đo và request cold-load của bản build được lưu riêng trong báo cáo nghiệm thu.

## Kiểm thử có thể lặp lại

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
npm run test:e2e
npm run test:e2e -- --browser=webkit
npm run test:built
```

CI chạy toàn bộ E2E trên cả hai trình duyệt. `acceptance.spec.ts` kiểm tra 320/375/390/430 px, form đa ngôn ngữ, IME tổng hợp, viewport giảm chiều cao, hit target của Save, dialog, nav, lỗi mạng, refresh token bị từ chối và đăng nhập lại đọc server mới.

`test:built` tạo một build riêng chỉ dùng HTTP fixtures local, chạy trên Chromium và WebKit. Kiểm tra route chưa dùng không tải khi login; điều hướng và deep-link reload tải đúng chunk; lỗi tải Editor có lối Tải lại và khôi phục được nháp. Build test không sử dụng credentials hosted và không thay đổi `dist` dùng triển khai.

`scripts/bundle-report.mjs` đi theo toàn bộ manifest imports để cộng JS tĩnh, đồng thời đo tất cả file JS thực. Build test kiểm tra ngân sách entry <100.000 byte, chunk lớn nhất <300.000 byte và đồ thị tĩnh <640.000 byte; các route chính phải tiếp tục là dynamic entry. Ngân sách này không thay thế kiểm thử tốc độ trên thiết bị.

Hosted QA là opt-in riêng qua file credentials bên ngoài Git, chỉ nhận tài khoản QA `.invalid` đúng prefix và project Development cố định. Bao gồm RLS/CRUD, quan hệ, duplicate, account/workspace isolation và điều kiện cập nhật revision. Sau nghiệm thu phải dọn QA và so sánh Foundation trước/sau.

## Giới hạn nghiệm thu

[Checklist Safari trên iPhone vật lý](iphone-acceptance.md) có trạng thái **chưa thực hiện** cho đến khi có người thao tác thiết bị. WebKit, short viewport và synthetic composition không xác nhận bàn phím iOS, safe area, vòng đời đóng/mở Safari hoặc tốc độ mạng thật.

Nháp vẫn thuộc cùng browser/profile/origin, không chuyển sang Preview URL khác. Duplicate vẫn dựa vào loại/tiêu đề chuẩn hóa. Không thêm migration hoặc thay đổi RLS, Production, Tanooki và Automatic Deployments.
