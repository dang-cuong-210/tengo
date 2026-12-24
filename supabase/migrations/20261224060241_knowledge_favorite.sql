-- Favorites are independent of remembrance and FSRS scheduling.
alter table public.knowledge_items add column if not exists favorite_at timestamptz;
create index if not exists knowledge_items_favorite_idx
  on public.knowledge_items (user_id, language_id, created_at desc, id)
  where deleted_at is null and favorite_at is not null;

-- Preserve the content revision for metadata-only changes, including idempotent
-- save/unsave calls. Real content edits or deletion must still change it.
create or replace function public.preserve_knowledge_content_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.title is not distinct from old.title
    and new.meaning is not distinct from old.meaning
    and new.notes is not distinct from old.notes
    and new.attributes is not distinct from old.attributes
    and new.kind is not distinct from old.kind
    and new.deleted_at is not distinct from old.deleted_at
    and new.user_id is not distinct from old.user_id
    and new.language_id is not distinct from old.language_id
    and new.created_at is not distinct from old.created_at
    and new.id is not distinct from old.id
  then
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
notify pgrst, 'reload schema';
