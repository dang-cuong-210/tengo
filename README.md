# Tengo — Beyond words.

Personal Language Learning Hub · 天語 · Phase 2.5 Duplicate Management & Draft Protection.

Library hỗ trợ CRUD kiến thức, tìm kiếm/bộ lọc lưu trong URL, tags/bộ sưu tập, xem nội dung trùng và lưu nháp local theo tài khoản/workspace/mục sửa. Xem [Duplicate & Draft Protection](docs/knowledge-drafts.md), [Search, Tags & Collections](docs/knowledge-organization.md), [Knowledge Editor](docs/knowledge-editor.md) và [Knowledge Database](docs/knowledge-database.md).

React + TypeScript strict + Vite + Tailwind CSS, React Router, Supabase Auth/PostgreSQL, Zod, TanStack Query và Lucide. UI ưu tiên iPhone; sidebar desktop, bottom navigation mobile, light/dark/system. Không có AI API, flashcards, FSRS hoặc số liệu học tập giả.

## Chạy ứng dụng

Yêu cầu Node.js 24 LTS và npm. Các phiên bản được pin chính xác trong package.json và package-lock.json.

```sh
npm ci
```

Sao chép `.env.example` thành `.env.local`, điền **project thử nghiệm được chỉ định**:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

Chỉ dùng publishable key `sb_publishable_…`; ứng dụng từ chối secret key và legacy JWT key. Không đưa database password hoặc service-role key vào frontend. Thiếu cấu hình sẽ hiển thị trang hướng dẫn, không tự chuyển sang dữ liệu mô phỏng.

```sh
npm run dev
```

Mở `http://127.0.0.1:5173`. Khi thay đổi biến môi trường, khởi động lại Vite. Bật HTTPS ở môi trường hosted.

## Database thử nghiệm

Migrations: `supabase/migrations/20261207210608_foundation.sql` và `supabase/migrations/20261208090000_knowledge_library.sql`. Phase 2.5 không thêm migration.

Với Docker và Supabase CLI đã cài:

```sh
npx supabase --help
npx supabase start
npx supabase db reset --local
```

`db reset --local` xóa dữ liệu **local**. Chỉ chạy trên database local thử nghiệm. Config được tạo bằng CLI, redirect localhost đã chỉnh cho port 5173. Email local mặc định không yêu cầu xác minh; có thể bật `[auth.email].enable_confirmations` để kiểm thử xác minh email với inbox local. Thiết lập mật khẩu tối thiểu 12 ký tự.

Với hosted Supabase development, xem `npx supabase link --help` và `npx supabase db push --help`, xác minh project ref trước khi link/push. Chưa có project nào được link trong repository này. Không chạy migration vào production nếu chưa được chấp thuận.

Có chín bảng application; bốn bảng Foundation:

| Bảng              | Mục đích                                                        |
| ----------------- | --------------------------------------------------------------- |
| profiles          | Tên, avatar, timestamps; khóa chính tham chiếu auth.users       |
| user_settings     | Theme, timezone, interface language, active workspace           |
| languages         | Workspace thuộc tài khoản, trình độ, thứ tự, trạng thái lưu trữ |
| language_settings | Mục tiêu riêng, retention mặc định 0.90                         |

Năm bảng Knowledge là `knowledge_items`, `tags`, `knowledge_tags`, `collections`, `collection_items`. Xem [schema và relationships](docs/knowledge-database.md) cho constraints, RLS, chuẩn hóa trùng lặp và soft delete.

Mọi bảng bật RLS. SELECT/INSERT/UPDATE chỉ cho owner; UPDATE có USING và WITH CHECK. Không cấp DELETE, quyền table cho anon, hoặc endpoint RPC cho PUBLIC/anon. Composite foreign key bảo vệ workspace và mục tiêu cùng owner. Constraints bảo vệ mã ngôn ngữ, mục tiêu, theme và timezone. updated_at tự động cập nhật. Archive/restore, reorder, tạo workspace và hoàn tất onboarding là transaction qua RPC `SECURITY INVOKER`, khóa theo tài khoản. Tạo profile/settings idempotent tại lần tải authenticated đầu tiên, không dùng trigger SECURITY DEFINER.

Trong Supabase Dashboard → Data API, bảo đảm schema `public` được expose và Data API bật. Migration cấp quyền table/function tường minh cho authenticated; grants và RLS là hai lớp riêng. Chạy Security/Performance Advisors sau khi áp dụng lên project thử nghiệm. Không bật anonymous sign-ins cho bản Phase 1.

TypeScript database contract nằm tại `src/lib/supabase/database.types.ts`. Contract hiện được viết theo migration; sau khi kết nối project, sinh lại bằng `supabase gen types typescript` và đối chiếu, không đưa generated output chứa credentials vào Git.

## Authentication và redirect URLs

Supabase → Authentication → URL Configuration:

- Site URL: origin chính xác của môi trường, ví dụ localhost hoặc domain preview được chỉ định.
- Allow list các URL sau cho localhost và domain Vercel preview thực tế:
  - `http://127.0.0.1:5173/auth/callback`
  - `http://127.0.0.1:5173/auth/callback?next=reset-password`
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/auth/callback?next=reset-password`
  - `https://<your-preview-domain>/auth/callback`
  - `https://<your-preview-domain>/auth/callback?next=reset-password`

Ứng dụng dùng PKCE; mở email xác minh/reset bằng cùng trình duyệt đã bắt đầu thao tác. SDK xử lý code khi khởi tạo client; callback đợi session trước khi điều hướng. Không nhận redirect tùy ý từ query string. Nếu email confirmation bật, đăng ký sẽ yêu cầu kiểm tra email. Cấu hình SMTP/provider thực tế và template redirect trước khi nghiệm thu email hosted. Chưa có Google/Apple OAuth.

Luồng: đăng ký → xác minh nếu bật → đăng nhập → initialize_account → onboarding → dashboard. Onboarding không chọn sẵn ngôn ngữ; lưu bản nháp có namespace theo user trên thiết bị, không lưu mật khẩu. Hoàn tất lưu dữ liệu vào database trong một transaction. Session được SDK khôi phục; route guard đợi session và workspace để tránh redirect loop.

## Kiến trúc

- `src/app`: providers, route guards, layout chung.
- `src/features`: auth/onboarding/dashboard/languages/settings và Library/Knowledge Editor; Practice/AI Tutor/Statistics có empty state rõ đang phát triển.
- `src/services`: auth, workspace, knowledge/tags/collections API và ánh xạ lỗi an toàn. UI không gọi Supabase trực tiếp.
- `src/hooks`: typed TanStack Query hooks, cache tách theo user; sign-out xóa cache.
- `src/lib`: Supabase client/types và Zod validation.
- `src/components`: form/navigation/loading/error boundary dùng chung.
- `src/styles/global.css`: semantic tokens, responsive và safe areas. Màu muted nội dung được làm đậm hơn palette tham chiếu để tăng tương phản.
- `tests/e2e`: browser tests với **network fixture chỉ trong tests**.
- `supabase/tests`: PostgreSQL integration và kiểm tra RLS thực thi SQL.

Active workspace được lưu trong user_settings; archive workspace đang học tự chuyển sang workspace khác hoặc null. Khôi phục workspace đầu tiên sẽ chọn lại nếu hiện chưa có workspace. Cài đặt được đọc lại khi focus cửa sổ/refresh; không dùng Supabase Realtime trong Phase 1. Timezone cập nhật theo thiết bị khi tải workspace.

## Kiểm thử

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run test:e2e -- --browser=webkit
npm run test:built
```

`test:db` chạy migration nguyên bản trên PostgreSQL nhúng PGlite sạch; fixture chỉ tạo auth.users, auth.uid và roles của môi trường test. Có hai user IDs để kiểm tra quyền chéo, transactions và constraints. Test này không xác nhận Supabase hosted Auth, email, PostgREST, Data API settings hoặc Docker full stack.

Playwright chạy SDK và UI thật, chặn API bằng fixture ở biên network. Không cần credentials và không gọi production. Các request và dữ liệu test nằm ngoài src. Tests chụp preview tại 320/375/390/430/768/1024/1440px; screenshot không phải dữ liệu tài khoản thực. Bản app không có demo mode. Browser tests mặc định Chromium; CI chạy toàn bộ thêm bằng WebKit. Cần kiểm tra bổ sung Safari/iPhone thật theo [checklist riêng](docs/iphone-acceptance.md).

Nếu chạy trong sandbox thay đổi cache browser theo process, đặt `PLAYWRIGHT_BROWSERS_PATH` đến thư mục ổn định rồi cài browser và chạy tests với cùng biến đó.

GitHub Actions chạy lint, typecheck, unit/component, PostgreSQL integration, build, toàn bộ E2E Chromium/WebKit và kiểm thử chunk của bản build thật trên cả hai browser. Build tạo artifact Vite; không deploy Production. Xem [đo bundle và hợp đồng nghiệm thu Phase 2.6](docs/performance-acceptance.md).

## Vercel preview và GitHub

Phase 3.1 bổ sung [FSRS Foundation](docs/fsrs-foundation.md): ts-fsrs 6.0.1 / FSRS-7, bốn bảng và Edge Function tính lịch server, chưa có Practice UI. Migration và function chỉ được triển khai Development sau khi người dùng duyệt SQL; không chạy migration hosted từ CI. CI bổ sung PostgreSQL 17 nhiều connection cho race/idempotency và Deno 2 check/runtime tests.

1. Tạo/chọn GitHub repository của bạn, thêm remote và push branch `feat/tengo-foundation`. Không force push/merge main.
2. Import repository vào Vercel, framework Vite, build `npm run build`, output `dist`.
3. Thêm hai biến VITE ở scope **Preview**, dùng Supabase development; cập nhật redirect allow list theo URL thực tế.
4. `vercel.json` cung cấp SPA rewrite cho deep links và các security headers cơ bản.
5. Kiểm tra direct refresh `/settings/languages`, auth confirmation, recovery và session trên preview. Đăng nhập hai tài khoản thật để kiểm tra Data API isolation bằng access token của từng tài khoản.
6. Chỉ deploy production sau khi người dùng xác nhận và các bước nghiệm thu hosted đã đạt.

## Tài liệu chính thức đã tham chiếu

[React](https://react.dev/learn), [Vite](https://vite.dev/guide/), [Tailwind Vite](https://tailwindcss.com/docs/installation/using-vite), [React Router](https://reactrouter.com/start/declarative/installation), [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview), [Zod](https://zod.dev/basics), [Vitest](https://vitest.dev/guide/), [Playwright](https://playwright.dev/docs/intro), [Supabase password auth](https://supabase.com/docs/guides/auth/passwords), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Data API security](https://supabase.com/docs/guides/api/securing-your-api), [Supabase changelog](https://supabase.com/changelog).

Xem các tài liệu trong `docs/` cho hợp đồng và phạm vi từng giai đoạn; báo cáo nghiệm thu hosted được lưu riêng, không chứa credentials.
