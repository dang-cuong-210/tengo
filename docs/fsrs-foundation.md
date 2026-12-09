# Phase 3.1 — FSRS Foundation

## Phạm vi và trạng thái

Nhánh `feat/tengo-practice-fsrs`, base `51dfc936647e972cc76f37ee93f995caaf11ed95`. Chưa có Practice UI hoặc AI Tutor. Không tự sinh thẻ cho kiến thức cũ, không sinh lịch sử học. Migration `20261209090000_practice_fsrs.sql` **chỉ kiểm thử local/CI**, chờ người dùng xác nhận trước khi áp dụng vào Supabase Development `rujqcmiuwskqvaixotma`. Edge Function cũng chưa deploy; service mới chưa thể sử dụng trên hosted trước hai bước này. Không thay đổi Production, Tanooki hoặc Automatic Deployments.

## Thư viện và khả năng tương thích

Pin chính xác `ts-fsrs@6.0.1` (MIT) và lockfile. Thư viện v6 mặc định dùng **FSRS-7**; phiên bản package khác với phiên bản model. Không viết lại công thức FSRS. Wrapper gọi `DefaultScheduler({version:'FSRS-7', desiredRetention, enableFuzz:false})` và `scheduler.review`.

Node local/CI 24 đáp ứng yêu cầu Node >=24. TypeScript 6 và Vite 8 giữ nguyên. Edge Function dùng Deno 2, npm imports được pin trong `deno.json` và `deno.lock`; kiểm tra entrypoint và chạy smoke tests Deno riêng. Không dùng native optimizer/binding. Frontend service chỉ import validation/DTO, không import scheduler hoặc server credentials. FSRS chưa được nối vào route nên không tăng bundle giao diện hiện tại.

Tham chiếu đã kiểm tra: [npm 6.0.1](https://www.npmjs.com/package/ts-fsrs/v/6.0.1), [quick start](https://open-spaced-repetition.github.io/ts-fsrs/guide/quick-start), [DefaultScheduler](https://open-spaced-repetition.github.io/ts-fsrs/guide/scheduler/default-scheduler), [state transitions](https://open-spaced-repetition.github.io/ts-fsrs/guide/state-transitions).

## Schema và quan hệ

| Bảng                | Nội dung                                                                                                                                                                                                    | Quan hệ / ràng buộc chính                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `review_cards`      | Một thẻ theo chiều; FSRS state, stability, stability_fast, difficulty, due_at, last_review_at, repetitions, lapses, learning_step, scheduled_days, content_revision, revision, suspended, algorithm_version | Unique `(user_id,language_id,knowledge_item_id,direction)`; FK composite đến knowledge; hai chiều có bộ nhớ độc lập |
| `practice_sessions` | mode `fsrs/manual`, started/ended, answer_count, correct_count, total_response_ms, accuracy generated                                                                                                       | FK composite đến workspace; session ID do caller tạo và giữ nguyên khi retry                                        |
| `practice_answers`  | request ID, đúng/sai, thời gian phản hồi, thời điểm server, knowledge/card/session                                                                                                                          | FK composite cùng user/workspace; manual có card_id null; unique `(user_id,request_id)`                             |
| `review_logs`       | rating, trước/sau, config, retention, phiên bản model/package, revision, thời điểm UTC, timezone và study_date audit                                                                                        | FK composite đến card/answer/session; unique request ID, answer ID và `(card_id,expected_revision)`                 |

UUID cho IDs; timestamps `timestamptz`. Index phục vụ queue theo user/workspace/state/due, lookup knowledge, lịch sử card/ngày và answers theo session/knowledge. CHECK chặn NaN/Infinity qua bounds hữu hạn, FSRS state/status không nhất quán, thời điểm due trước lần ôn và số đếm sai. Không thêm bảng/cột vào Foundation hoặc Knowledge. `desired_retention` mặc định .90 và goals đã có trong `language_settings` được tái sử dụng, không tạo cấu hình thứ hai.

Các bảng mới có RLS owner-only SELECT. Authenticated/anon không có quyền ghi trực tiếp. Hai RPC ghi dùng SECURITY DEFINER với search_path rỗng, kiểm tra ownership đầy đủ và grants tường minh: `practice_command` cho authenticated; `commit_fsrs_review` **chỉ service_role**. Đây là thay đổi có chủ đích so với service CRUD invoker của Phase 2 để bảo vệ transaction/aggregates/schedule server. Kiểm thử xác nhận không có hàm definer ngoài đúng hai hàm này và không cấp quyền commit cho client. Log/answer không có API sửa/xóa; xóa tài khoản cascade dọn dữ liệu liên quan. Không có retention/purge UI trong phase này.

## Kiến trúc service

`practiceService` → Supabase user JWT → `practice-review` Edge Function → Auth `getUser(token)` → đọc card/settings bằng JWT và RLS → `scheduleReview` gọi ts-fsrs → RPC `commit_fsrs_review` bằng client server riêng.

Caller chỉ gửi language/card/session IDs, expected_revision, rating 1–4, response_ms và UUID request_id. Không nhận user_id, timestamp, retention hoặc schedule từ client. Server chọn user từ JWT, clock và retention từ workspace. Service-role key chỉ lấy từ runtime env của Edge, không có VITE_ key hoặc credentials trong Git. Gateway JWT verification mặc định được giữ; handler vẫn xác minh JWT độc lập. Cần nghiệm thu gateway với signing key thực tế sau khi được phép deploy Development; không tắt bảo mật để cho qua.

RPC khóa `language_settings` theo workspace, rồi khóa knowledge/card/session. Ghi state, answer, log và aggregate session trong cùng transaction. Request cùng ID và cùng payload trả log cũ; payload khác bị 409. Request khác dùng revision cũ bị 409, không ghi đè. Retry sau lỗi mạng phải giữ nguyên request_id và payload; khi 409, đọc lại card/context trước hành động mới, không tự thay revision rồi chấm lại. Thẻ không đến hạn, suspended, session đã kết thúc hoặc mode sai bị từ chối. Retention hoặc nội dung thay đổi khi request đang bay cũng bị từ chối.

`practice_command`: ensure_card, refresh_card, suspend_card, start, finish, manual_answer. `practice_queue`: trả server_now, study_date/timezone, retention, remaining caps, thẻ đủ điều kiện và danh sách needs_refresh. `start`/`finish` idempotent; manual answers dùng request ID và transaction nhưng không ghi card hoặc review_logs. Accuracy FSRS tính Hard/Good/Easy là nhớ được, Again là không nhớ; manual dùng boolean người gọi cung cấp. Phiên chưa có câu trả lời có accuracy null, không giả định 0%/100%. response_ms là thời gian caller đo, giới hạn 0–3.600.000 ms, không phải phép đo chống gian lận.

## Ngày học và giới hạn

Lưu UTC, tính khoảng từ nửa đêm tới nửa đêm kế tiếp bằng timezone IANA trong `user_settings`; không cộng cố định 24 giờ. Ngày DST 23/25 giờ được kiểm thử. Log lưu timezone/study_date của lúc ghi; caps truy vấn timestamp trong ngày theo timezone hiện tại. Nếu tính lịch và commit qua hai ngày khác nhau, RPC trả conflict để đọc lại context. Thay timezone có thể đổi cách phân nhóm ngày; chưa có cơ chế chống lợi dụng đổi timezone.

Giới hạn mới tính theo **thẻ/chiều**, không phải số knowledge items. Review cap đếm distinct card đã ở Review; thẻ mới hôm nay không tiêu thụ đồng thời cap Review. Learning/Relearning và lượt ôn tiếp cùng ngày của thẻ đã được tính không bị khóa bởi cap. Queue chỉ là snapshot; transaction kiểm tra lại caps để ngăn vượt giới hạn khi nhiều tab cùng gửi.

## Kiến thức thay đổi hoặc bị xóa

Card lưu content_revision từ knowledge.updated_at. Khi kiến thức thay đổi, queue loại thẻ khỏi danh sách có thể chấm và trả needs_refresh; commit dùng revision cũ bị từ chối. `refreshCard` yêu cầu đúng revision nội dung người dùng đã đọc/xác nhận, tăng revision của card và **giữ nguyên bộ nhớ/lịch sử**. Chưa có tự động reset, merge hoặc reschedule khi sửa kiến thức; UI xác nhận sẽ thuộc giai đoạn sau.

Soft delete knowledge loại thẻ khỏi queue và chặn review/manual answer mới; lịch sử và bộ nhớ được giữ. Restore cũng đổi revision, cần refresh trước khi tiếp tục. Workspace archived chặn hành động mới. FK ngăn hard delete knowledge đang được tham chiếu; hard delete vốn không được cấp cho frontend Phase 2. Không thêm trigger vào bảng cũ để thay đổi dữ liệu người dùng.

## Kiểm thử và triển khai sau phê duyệt

`npm test`: golden schedules ở clock cố định cho cả bốn mức, New/Review/Relearning, retention, deterministic replay, DST/timezone, DTO chống giả schedule; handler Auth/HTTP/errors/replay; service → SDK → HTTP fixtures; toàn bộ unit Phase 1–2.

`npm run test:db`: migration nguyên bản trong PGlite; bảo toàn cả 9 bảng cũ, constraints/RLS/ownership, manual isolation, atomic rollback sau khi đã cập nhật card, idempotency, stale writes, knowledge lifecycle và daily limits. PGlite một connection **không** được dùng để tuyên bố đã kiểm tra MVCC concurrency.

`npm run test:db:postgres`: cùng suite và các race nhiều connection thật trên PostgreSQL 17 trong CI: cùng ID chỉ một answer/log; khác ID cùng revision chỉ một winner; hai thẻ cùng tranh cap ngày chỉ một winner. Runner chỉ chấp nhận database riêng `/tengo_fsrs_test` trên localhost và sẽ xóa schema của database test đó. Không trỏ vào Development. Các fixtures học tập chỉ nằm trong database test dùng một lần.

Chạy lint/typecheck/build, toàn bộ Chromium/WebKit hồi quy và built-route tests. Deno entrypoint check và hai runtime smoke tests không gọi hosted. Sau khi người dùng xác nhận: xác minh reference Development, áp dụng duy nhất migration đã review, deploy duy nhất function `practice-review` cùng commit vào Development, kiểm thử JWT thật với QA riêng rồi dọn sạch. Chưa thực hiện các bước hosted này; chưa xác nhận latency, gateway, PostgREST/RPC grants thực tế hoặc email/Auth hosted của phase mới. Không có Preview/Production deployment mới cho phase không có UI này.
