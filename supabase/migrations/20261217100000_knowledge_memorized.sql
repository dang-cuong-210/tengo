-- Mark knowledge as remembered without changing review history or content revisions.
alter table public.knowledge_items
  add column if not exists memorized_at timestamptz;
create index if not exists knowledge_items_active_memorized_idx
  on public.knowledge_items (user_id, language_id, created_at desc)
  where deleted_at is null and memorized_at is null;
