# Tengo Phase 2.1 — Knowledge Database Foundation

## Phạm vi và trạng thái

Nhánh `feat/tengo-knowledge-library` bắt đầu từ Foundation đã nghiệm thu `aa12cf3a944146265d3e1aaa99c2af078545996f`. Không sửa giao diện, design system, Auth, workspace/onboarding, FSRS, flashcards hoặc AI Tutor. Không deploy Vercel. Migration hosted **chưa áp dụng**, chờ xác nhận của người dùng cho Development `rujqcmiuwskqvaixotma` sau khi xem kết quả local.

Migration mới: `supabase/migrations/20261208090000_knowledge_library.sql`. Migration Foundation giữ nguyên. Tất cả dữ liệu fixture chỉ nằm trong PostgreSQL/PGlite dùng một lần hoặc HTTP mock local.

## Schema Hybrid

Tất cả năm bảng có UUID `id`, `user_id`, `language_id` (workspace Foundation), `created_at`, `updated_at`, `deleted_at`. Chủ sở hữu, workspace và ID bất biến sau khi tạo. `created_at` không thay đổi khi update; trigger cập nhật `updated_at` và thời điểm soft delete đầu tiên.

| Bảng | Cột chính ngoài scope/timestamps | Relationships |
|---|---|---|
| knowledge_items | kind, title, meaning, notes, attributes JSONB, normalized_title generated, search_vector generated | (user_id, language_id) → languages(user_id, id) |
| tags | name, color nullable, normalized_name generated | Workspace riêng; nhiều-nhiều với kiến thức |
| knowledge_tags | knowledge_item_id, tag_id | Hai FK ghép (user_id, language_id, parent_id) tới item và tag |
| collections | name, description, sort_order, normalized_name generated | Workspace riêng; nhiều-nhiều với kiến thức |
| collection_items | collection_id, knowledge_item_id, position | Hai FK ghép (user_id, language_id, parent_id) tới collection và item |

```mermaid
erDiagram
    LANGUAGES ||--o{ KNOWLEDGE_ITEMS : workspace
    LANGUAGES ||--o{ TAGS : workspace
    LANGUAGES ||--o{ COLLECTIONS : workspace
    KNOWLEDGE_ITEMS ||--o{ KNOWLEDGE_TAGS : item
    TAGS ||--o{ KNOWLEDGE_TAGS : tag
    KNOWLEDGE_ITEMS ||--o{ COLLECTION_ITEMS : item
    COLLECTIONS ||--o{ COLLECTION_ITEMS : collection
```

`language_id` là UUID của workspace, không phải chuỗi mã ngôn ngữ. Tags và collections không dùng chung giữa các workspace. FK ghép chặn liên kết khác chủ hoặc khác workspace ngay ở database, kể cả khi bypass service. Foreign keys không dựa vào mỗi UUID parent đơn lẻ.

### Sáu loại và thuộc tính JSONB

| kind | Yêu cầu | Thuộc tính bổ sung được phép |
|---|---|---|
| vocabulary | title + meaning | reading, part_of_speech[], examples[] |
| grammar | title; attributes.pattern + explanation | examples[] |
| kanji | title đúng một chữ trong các khối Han; meaning | onyomi[], kunyomi[], stroke_count, radicals[], examples[] |
| hanzi | title đúng một chữ trong các khối Han; meaning; attributes.pinyin | stroke_count, simplified, traditional, examples[] |
| phrase | title + meaning | reading, context, examples[] |
| note | title; attributes.body | format: plain hoặc markdown |

Examples có `text` bắt buộc và `translation` tùy chọn. Stroke count là số nguyên 1–64. Unknown keys và thuộc tính của loại khác bị từ chối. Có giới hạn độ dài/mảng, JSONB tối đa 100.000 bytes ở DB; Zod kiểm tra bảo thủ trước ghi. Body ghi chú giữ indentation/newline. Title tối đa 300, meaning 10.000, notes 20.000; name tag 80, collection 120. Validation Zod và CHECK database cùng bảo vệ sáu loại; không cần tin frontend.

## Chuẩn hóa và phát hiện trùng

`normalize_knowledge_text` tại PostgreSQL là nguồn chuẩn: Unicode NFKC → gộp whitespace → trim → lowercase. Giữ dấu, punctuation và chữ gốc. Không bỏ dấu hoặc tự coi kana/Han đồng âm là cùng một từ.

- Knowledge identity: `(user_id, language_id, kind, normalized_title)` khi `deleted_at IS NULL`.
- Tag/collection name unique trong cùng user + workspace, khi còn active.
- Link item/tag và item/collection active không được lặp lại.
- Giới hạn canonical key 1.800 UTF-8 bytes để các ký tự NFKC nở dài không vượt giới hạn B-tree.
- `find_knowledge_duplicates` là RPC SECURITY INVOKER, chỉ authenticated, kiểm tra ownership của workspace, loại và title; hỗ trợ exclude ID khi chỉnh sửa.
- Preflight duplicate service chỉ để phản hồi sớm. Partial unique index quyết định cuối cùng khi nhiều yêu cầu ghi cùng lúc.

Ví dụ `ＴＥＳＴ　WORD` và `test word` trùng trong cùng loại/workspace; `café` và `cafe` khác nhau. Cùng title nhưng khác loại hoặc workspace được phép. Một từ nhiều nghĩa có thể giữ nhiều nghĩa trong cùng bản ghi; nếu cần mục riêng, title phải có biến thể phân biệt.

## Search và pagination

Partial B-tree indexes phục vụ user/workspace/kind, recent items, normalized category names, collection order và cả hai hướng membership. GIN index trên generated `search_vector` dùng dictionary `simple`, bao gồm title/meaning/notes. Knowledge service dùng PostgreSQL websearch, lọc owner + workspace + kind và phân trang ổn định bằng ID phụ. Các list mặc định 50, tối đa 100; offset được giới hạn.

Chưa có tokenizer chuyên biệt Nhật/Trung, fuzzy matching, semantic search hoặc search trong toàn bộ JSONB. Đây là tìm kiếm từ vựng cơ bản trên các cột chung; không tuyên bố đã có phân tách từ CJK nâng cao.

## Soft delete và integrity

Không cấp quyền hard DELETE cho authenticated. Soft delete item tự tombstone knowledge_tags và collection_items trong cùng transaction; soft delete tag/collection tombstone các membership tương ứng. Link active cần cả hai parent active và cùng scope, được kiểm tra bởi trigger với FOR SHARE để không lọt race khi parent đang bị xóa mềm.

Restore parent không âm thầm khôi phục memberships. Người gọi phải relink rõ ràng sau khi cả hai parent active. Restore có identity/name trùng bản ghi active thất bại bằng unique constraint, không ghi đè. Owner có thể đọc tombstones qua RLS; service mặc định ẩn và chỉ trả lịch sử khi `includeDeleted=true`. Soft delete là hành vi ứng dụng, không phải ranh giới quyền truy cập dữ liệu của chính chủ.

## Security

- RLS SELECT/INSERT/UPDATE cho cả năm bảng theo `auth.uid() = user_id`.
- Anonymous không có table privileges hoặc duplicate RPC EXECUTE.
- Authenticated không có hard DELETE; không có SECURITY DEFINER mới.
- Service lấy user ID bằng auth.getUser, không nhận user ID do caller cung cấp. Mọi query cá nhân đều lọc user và workspace; payload Zod strict không nhận owner/workspace/generated fields.
- Composite FKs chặn liên kết khác user/workspace; trigger chặn chuyển owner/workspace/identity.
- Hàm có search_path rỗng; helper CHECK/generated thuần dữ liệu chỉ cấp EXECUTE cho authenticated, không mở quyền dữ liệu.
- Không dùng service-role key trên frontend; không thêm credential hoặc environment variable.

## Service contracts

- `knowledgeService`: create, get, list, update, softDelete, restore. Update nhận đầy đủ editable payload để kind và attributes thay đổi cùng nhau, không shallow-merge JSONB sai loại.
- `duplicateService.find`: server-side canonical matching, có excludeId. Unique violation khi ghi/restore knowledge được chuyển thành KnowledgeDuplicateError; security errors được giữ nguyên.
- `tagService`: category CRUD/softDelete/restore; attach, detach và listForItem.
- `collectionService`: category CRUD/softDelete/restore; addItem, removeItem, setPosition và listItems (position rồi ID).
- Relationships đã tombstone có thể được thêm lại thành membership mới; service không hard-delete lịch sử. DB có thể restore link cũ khi tất cả parent hợp lệ.
- Types trong `src/types/knowledge.ts` và schema Database mở rộng. Database types được đồng bộ thủ công từ migration local; sau khi được phép migrate hosted, cần đối chiếu lại với `supabase gen types` của đúng project.

## File thay đổi

1. `supabase/migrations/20261208090000_knowledge_library.sql`
2. `supabase/tests/knowledge.mjs`
3. `supabase/tests/integration.mjs` — assertion chỉ đếm bốn bảng Foundation gốc khi tổng schema đã thành chín bảng; giữ các ca regression cũ.
4. `src/types/knowledge.ts`
5. `src/lib/supabase/database.types.ts`
6. `src/lib/validation/knowledge.ts`
7. `src/lib/validation/knowledge.test.ts`
8. `src/services/libraryScope.ts`
9. `src/services/knowledge.ts`
10. `src/services/tags.ts`
11. `src/services/collections.ts`
12. `src/services/duplicates.ts`
13. `src/services/knowledge.test.ts`
14. `package.json` — test:db chạy cả regression Foundation và Knowledge suite, CI hiện có tự chạy cả hai.
15. `docs/knowledge-database.md` — tài liệu này.

Các ảnh/báo cáo integration Phase 1 vốn chưa tracked được giữ nguyên và không đưa vào commit Phase 2.1. Không sửa migration Foundation, component giao diện, routes, CSS, dependency versions hoặc vercel.json.

## Kiểm thử và giới hạn xác minh

- 40 unit/service tests (gồm các test Phase 1): sáu loại, payload sai, unknown fields, bounds Unicode/JSONB, CRUD, owner scope, authenticated HTTP SDK boundary, duplicate RPC/unique violation, tag/collection và soft delete.
- 27 nhóm PostgreSQL Knowledge integration: upgrade có sẵn dữ liệu Foundation, CRUD sáu loại, validation DB, normalization/duplicates, search index, parent/link integrity, restore conflict, hai tài khoản, workspace, spoofed owner, anonymous, JWT claim rỗng, immutable identity và timestamps.
- 17 nhóm PostgreSQL Foundation regression giữ nguyên hành vi.
- 17 Playwright regression Foundation: Auth/recovery, onboarding, workspace/settings, error/retry, deep links và responsive 320/390/430/768/1024/1440.
- Lint, typecheck, build và secrets scan: xem kết quả thực thi trong báo cáo cuối. Build vẫn có cảnh báo chunk JS >500 KB từ Foundation; Phase 2.1 không đổi bundle giao diện.

PGlite chạy PostgreSQL và migration thực với role/auth.uid fixture trong memory; đây không phải test JWT/PostgREST thật trên hosted Supabase. Chưa chạy stress test nhiều connection. Hosted migration và kiểm thử Data API của các bảng mới sẽ chỉ thực hiện sau xác nhận. Không tạo dữ liệu học tập giả trong Development.

## Điều kiện trước khi áp dụng Development

1. Người dùng duyệt commit và xác nhận migration `20261208090000_knowledge_library.sql`.
2. Xác minh lại project ref **rujqcmiuwskqvaixotma**, migration history và baseline Foundation; không dựa vào tên hiển thị hoặc nhãn main/Production của Dashboard.
3. Áp dụng đúng migration này có transaction, không reset database hoặc chỉnh migration Foundation.
4. Kiểm tra schema/grants/RLS/relationships trên hosted, xác nhận dữ liệu Foundation không đổi và đối chiếu types. Mọi fixture hosted nếu cần phải được phê duyệt riêng; không tạo giả dữ liệu học tập để chứng minh CRUD.

Chưa thực hiện bước 2–4 trên hosted. Không có migration Production hoặc Tanooki trong phạm vi này.
