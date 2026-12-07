# Tengo — Báo cáo Phase 1

Ngày báo cáo: 08/12/2026 (Asia/Tokyo).

Mã nguồn Phase 1 đã được triển khai và kiểm thử trong môi trường hiện có. **Chưa xác nhận hoàn tất toàn bộ tiêu chí nghiệm thu**, vì chưa có Supabase hosted development, tài khoản email thử nghiệm, GitHub remote và Vercel preview được chỉ định. Không thay đổi production database; không deploy hoặc push remote.

## Chức năng đã triển khai

* Supabase email/password register/login/logout, confirmation khi cấu hình, forgot/reset password, PKCE callback, session restore và route guards chờ session/data.
* Onboarding chọn nhiều ngôn ngữ, custom language, trình độ, mục tiêu và workspace mặc định; không chọn ngôn ngữ tự động. Bản nháp trên thiết bị theo user, thao tác hoàn tất atomic/idempotent.
* Thêm/chỉnh sửa workspace, tên/trình độ/mục tiêu, đổi workspace, thứ tự, archive/restore; tự chọn workspace hợp lệ khác hoặc null khi archive. Không hard delete.
* Dashboard chỉ hiển thị mục tiêu do người dùng thiết lập, không có progress/accuracy/streak giả.
* Settings tên, language management, light/dark/system, logout; timezone theo thiết bị và lưu database. Library, Practice, AI Tutor, Statistics có empty state và nhãn đang phát triển; không có AI API hoặc nút hành động giả.
* Mobile header/bottom navigation, safe-area, desktop sidebar, logo về dashboard, 404, deep-link SPA rewrite, loading/error/retry và error boundary. Label, focus ring, semantic forms, keyboard navigation dùng control HTML gốc.

## File quan trọng

| File / thư mục | Nội dung |
|---|---|
| src/app/router/Router.tsx | Public/protected routes, onboarding gate, trang thiếu cấu hình |
| src/app/providers/ | Session, theme sync |
| src/app/layouts/AppLayout.tsx | Desktop/mobile shell chung |
| src/components/navigation/Navigation.tsx | Workspace selector, sidebar/bottom links |
| src/features/auth/ | Auth forms, callback |
| src/features/onboarding/Onboarding.tsx | Setup, bản nháp theo user |
| src/features/languages/ | Workspace và mục tiêu |
| src/features/settings/ | Account, theme, quản lý ngôn ngữ |
| src/features/dashboard/Dashboard.tsx | Dashboard/empty states |
| src/services/ | Auth/data access và ánh xạ lỗi |
| src/hooks/useWorkspace.ts | Typed queries/mutations, cache theo user |
| src/lib/supabase/ | Client publishable key, database type contract |
| src/lib/validation/ | Zod schemas |
| src/styles/global.css | Tokens và responsive layouts |
| supabase/migrations/20261207210608_foundation.sql | Schema, RLS, grants, transaction RPCs |
| supabase/tests/integration.mjs | PostgreSQL integration/RLS tests |
| tests/e2e/ | Playwright + API fixtures chỉ dành cho test |
| .github/workflows/ci.yml | Lint/typecheck/tests/build/browser pipeline |
| vercel.json, .env.example, README.md | Routing, config, setup/deployment |

## Database và RLS

Migration được tạo bằng `supabase migration new foundation`, đã chạy nguyên bản trên **PostgreSQL nhúng PGlite sạch**. Chỉ có `profiles`, `user_settings`, `languages`, `language_settings` trong public schema. Có unique `(user_id, language_code)`, composite ownership foreign keys, indexes, constraints và TIMESTAMPTZ/updated_at triggers. Khởi tạo profile/settings bằng RPC invoker, không cần privileged auth.users trigger.

RLS/grants đã được thực thi với hai auth.users fixture riêng biệt: tài khoản thứ hai không đọc hoặc sửa dữ liệu tài khoản thứ nhất; không thể chuyển ownership, gán active workspace hoặc goals khác owner. Anonymous không có quyền table/RPC; authenticated không có hard delete. Tạo ngôn ngữ + goals và onboarding rollback đúng khi thất bại. Không có SECURITY DEFINER.

Chưa chạy trên Supabase local full stack/Docker hoặc hosted project. Chưa kiểm tra Data API settings, PostgREST schema cache, Supabase Advisors và JWT do hosted Auth phát hành. Các kiểm thử SQL không thay thế bước kiểm tra hosted bằng hai tài khoản thật.

## Kết quả kiểm thử thực chạy

| Kiểm tra | Kết quả |
|---|---|
| npm run lint | Đạt, không lỗi |
| npm run typecheck | Đạt, TypeScript strict |
| npm test | 2 files, 4 unit/component tests đạt |
| npm run test:db | 17 nhóm integration checks đạt trên PostgreSQL nhúng |
| npm run test:e2e | 14 Playwright tests đạt, 49.6 giây ở vòng mở rộng |
| npm run build | Production build thành công |
| npm audit | 0 vulnerabilities sau cập nhật dependency |
| git diff --check | Không có whitespace errors |

Playwright bao gồm register confirmation UI, forgot password neutral feedback, recovery callback/reset, logout, login/session refresh/protected routes; onboarding explicit selection/resume; add/edit/duplicate/archive/restore/switch workspace; profile/theme persistence; network loading/retry; no-workspace state và 404.

Tại **320, 390, 430, 768, 1024, 1440px**, kiểm tra dashboard, library deep-link refresh, logo về dashboard, các trang settings/practice/AI tutor/statistics không tràn ngang, chỉ một navigation hiển thị. Trên mobile, footer sau khi cuộn nằm phía trên bottom navigation. Các bài test này dùng SDK thật và network fixtures, không liên hệ Supabase hosted. Không khẳng định email đã được gửi hoặc dữ liệu đã lưu trên cloud.

Lần chạy browser ban đầu không khởi động được vì browser cache của sandbox thay đổi giữa các process. Đã cài browser vào thư mục ổn định và chạy lại; kết quả cuối 14/14 đạt. CLI mới yêu cầu thư mục cấu hình ngoài workspace; migration được khởi tạo bằng CLI tương thích trước đó, dependency cuối đã nâng về 3.5.0 và audit sạch. Không giữ bản CLI cũ có advisory trong lockfile cuối.

## Preview

Đã xem ảnh mobile 390px và desktop 1440px. Preview sử dụng tài khoản/dữ liệu fixture của test; các số 10/20/15 là **mục tiêu**, không phải tiến độ học tập.

* [Mobile 390px](preview-mobile.png)
* [Desktop 1440px](preview-1440.png)
* Ảnh toàn trang tại đủ 6 viewport: `preview-320.png`, `preview-390.png`, `preview-430.png`, `preview-768.png`, `preview-1024.png`, `preview-1440.png`.

Không có URL Vercel preview vì chưa triển khai. Chromium đã được kiểm thử; Safari/WebKit và iPhone thật chưa được kiểm thử.

## Git

Thư mục ban đầu trống, không có repository hoặc lịch sử để bảo toàn. Repository mới ở `outputs/tengo`, branch `feat/tengo-foundation`, không có remote.

| Commit | Nhóm công việc |
|---|---|
| 95298ee | chore: initialize Tengo foundation |
| e7c8233 | feat: add design system and responsive layouts |
| 92ad3d2 | feat: implement Supabase authentication |
| dd4e6b3 | feat: implement language workspaces |
| fada9bf | feat: add onboarding and user settings |
| 4aeaf39 | test: validate foundation and RLS policies |

Commit tài liệu cuối mang message `docs: document setup and deployment`; tra hash bằng `git log -1 --oneline` hoặc phản hồi giao hàng trong chat. Không force push hoặc merge main.

## Đối chiếu tiêu chí nghiệm thu

“Cục bộ” nghĩa là đã kiểm chứng bằng UI fixture hoặc PostgreSQL nhúng; không đồng nghĩa hosted end-to-end.

| Tiêu chí | Trạng thái và giới hạn |
|---|---|
| Đăng ký/đăng nhập | Triển khai; browser fixture đạt; hosted chưa xác nhận |
| Password reset | Triển khai; callback/reset UI đạt; email thật chưa xác nhận |
| Session refresh | Browser fixture đạt; hosted refresh token chưa xác nhận |
| Protected routes | Đạt cục bộ |
| Onboarding | Đạt browser + transaction SQL cục bộ |
| Quản lý nhiều ngôn ngữ | Đạt browser + SQL cục bộ |
| Chuyển workspace | Đạt cục bộ |
| Workspace sau đăng nhập lại | Database persistence và refresh đã kiểm thử; đăng nhập hosted lại chưa xác nhận |
| Settings đồng bộ database | SQL/API wiring đạt; hai thiết bị trên hosted chưa xác nhận |
| RLS giữa hai tài khoản | SQL roles/users đạt; hosted JWT/PostgREST chưa xác nhận |
| Migration sạch | Đạt trên embedded PostgreSQL; full Supabase chưa chạy |
| Mobile không tràn ngang | Đạt tại đủ 6 viewport đã nêu |
| Bottom nav không che thao tác cuối trang | Đạt browser cục bộ, safe area có CSS; iPhone thật chưa kiểm thử |
| Logo về dashboard | Đạt mobile và desktop |
| Desktop sidebar | Đạt 1024/1440px |
| Light/Dark/System | Đạt browser với database API fixtures |
| Không secrets trong repository | Không có key thật; .env được ignore, chỉ có fixtures test đánh dấu rõ |
| Không TypeScript errors | Đạt |
| Lint/tests/build | Đạt cục bộ; workflow GitHub chưa chạy |
| README setup/deployment | Hoàn thành |
| Báo cáo chưa kiểm chứng | Chính tài liệu này |

## Việc cần người dùng thực hiện

1. Chỉ định/cấu hình Supabase development, cung cấp URL và publishable key trong `.env.local`.
2. Áp dụng migration lên database thử nghiệm sạch; kiểm tra Data API/public schema/grants/RLS và Advisors.
3. Cấu hình Auth email/SMTP, password policy, Site URL và callback allow list đúng localhost/Vercel preview như README. Kiểm tra verification/reset email trong cùng trình duyệt theo PKCE.
4. Tạo hai tài khoản email thử nghiệm, chạy thật signup/login/reset/refresh, onboarding, đổi workspace, đăng xuất/đăng nhập lại; kiểm tra truy cập chéo qua REST bằng JWT của từng user và đồng bộ qua hai thiết bị.
5. Chỉ định GitHub remote để push branch/PR và chạy CI. Chọn Vercel project nếu muốn preview; kiểm tra deep-link refresh và callbacks trên URL thực tế.
6. Kiểm tra Safari/iPhone thật, safe area và keyboard. Duyệt release trước khi deploy production.

Phase 1 dừng tại đây. Không triển khai các tính năng Phase 2.
