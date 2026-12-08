-- Phase 2.1: additive only. No Foundation table, row, policy or RPC is changed.
-- Canonical identity deliberately preserves accents/punctuation. The original
-- title remains available; only the generated identity is folded.
create function public.normalize_knowledge_text(value text) returns text
language sql immutable strict parallel safe security invoker set search_path='' as $$
 select lower(btrim(regexp_replace(pg_catalog.normalize(value,'NFKC'),'[[:space:]]+',' ','g')))
$$;

create function public.knowledge_string_array_valid(value jsonb, max_items integer, max_length integer)
returns boolean language sql immutable parallel safe security invoker set search_path='' as $$
 select case when value is null then true when jsonb_typeof(value)<>'array' then false
 else jsonb_array_length(value)<=max_items and not exists (
   select 1 from jsonb_array_elements(value) x where jsonb_typeof(x)<>'string'
   or length(btrim(x #>> '{}')) not between 1 and max_length or public.normalize_knowledge_text(x #>> '{}')=''
 ) end
$$;
create function public.knowledge_examples_valid(value jsonb) returns boolean
language sql immutable parallel safe security invoker set search_path='' as $$
 select case when value is null then true when jsonb_typeof(value)<>'array' then false
 else jsonb_array_length(value)<=20 and not exists (
   select 1 from jsonb_array_elements(value) x where jsonb_typeof(x)<>'object'
   or not (x ? 'text') or jsonb_typeof(x->'text')<>'string'
   or length(btrim(x->>'text')) not between 1 and 2000 or public.normalize_knowledge_text(x->>'text')=''
   or (x ? 'translation' and (jsonb_typeof(x->'translation')<>'string' or length(x->>'translation')>2000))
   or x - array['text','translation'] <> '{}'::jsonb
 ) end
$$;
create function public.knowledge_attributes_valid(kind text, value jsonb) returns boolean
language plpgsql immutable parallel safe security invoker set search_path='' as $$
declare allowed text[]; field text;
begin
 if jsonb_typeof(value) is distinct from 'object' or octet_length(value::text)>100000 then return false; end if;
 allowed=case kind
 when 'vocabulary' then array['reading','part_of_speech','examples']
 when 'grammar' then array['pattern','explanation','examples']
 when 'kanji' then array['onyomi','kunyomi','stroke_count','radicals','examples']
 when 'hanzi' then array['pinyin','stroke_count','simplified','traditional','examples']
 when 'phrase' then array['reading','context','examples']
 when 'note' then array['body','format'] end;
 if allowed is null or value - allowed <> '{}'::jsonb then return false; end if;
 if not public.knowledge_examples_valid(value->'examples') then return false; end if;
 foreach field in array array['reading','pinyin','simplified','traditional','context','pattern','explanation','body','format'] loop
   if value ? field and (jsonb_typeof(value->field)<>'string' or public.normalize_knowledge_text(value->>field)='') then return false; end if;
 end loop;
 if value ? 'reading' and length(btrim(value->>'reading')) not between 1 and 200 then return false; end if;
 if value ? 'context' and length(btrim(value->>'context')) not between 1 and 2000 then return false; end if;
 if not public.knowledge_string_array_valid(value->'part_of_speech',20,80)
 or not public.knowledge_string_array_valid(value->'onyomi',30,100)
 or not public.knowledge_string_array_valid(value->'kunyomi',30,100)
 or not public.knowledge_string_array_valid(value->'radicals',20,80) then return false; end if;
 if value ? 'stroke_count' then
   if jsonb_typeof(value->'stroke_count')<>'number' then return false; end if;
   if (value->>'stroke_count')::numeric not between 1 and 64
   or (value->>'stroke_count')::numeric<>trunc((value->>'stroke_count')::numeric) then return false; end if;
 end if;
 if kind='grammar' and (not (value ?& array['pattern','explanation'])
   or length(btrim(value->>'pattern')) not between 1 and 500
   or length(btrim(value->>'explanation')) not between 1 and 10000) then return false; end if;
 if kind='hanzi' then
   if not(value ? 'pinyin') or length(btrim(value->>'pinyin')) not between 1 and 200 then return false; end if;
   foreach field in array array['simplified','traditional'] loop
     if value ? field and (char_length(value->>field)<>1 or (value->>field) !~ '^[㐀-䶿一-鿿豈-﫿𠀀-𲎯]$') then return false; end if;
   end loop;
 end if;
 if kind='note' and (not(value ? 'body') or length(btrim(value->>'body')) not between 1 and 50000
   or (value ? 'format' and value->>'format' not in ('plain','markdown'))) then return false; end if;
 return true;
end; $$;

create table public.knowledge_items (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 language_id uuid not null,
 kind text not null check(kind in ('vocabulary','grammar','kanji','hanzi','phrase','note')),
 title text not null check(length(btrim(title)) between 1 and 300),
 meaning text not null default '' check(length(meaning)<=10000),
 notes text not null default '' check(length(notes)<=20000),
 attributes jsonb not null default '{}'::jsonb check(public.knowledge_attributes_valid(kind,attributes)),
 normalized_title text generated always as (public.normalize_knowledge_text(title)) stored,
 search_vector tsvector generated always as (to_tsvector('simple'::regconfig,title || ' ' || meaning || ' ' || notes)) stored,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 foreign key(user_id,language_id) references public.languages(user_id,id),
 unique(user_id,language_id,id),
 check(normalized_title<>'' and octet_length(normalized_title)<=1800),
 check(kind not in ('vocabulary','kanji','hanzi','phrase') or public.normalize_knowledge_text(meaning)<>''),
 check(kind not in ('kanji','hanzi') or (char_length(title)=1 and title ~ '^[㐀-䶿一-鿿豈-﫿𠀀-𲎯]$'))
);
create unique index knowledge_items_active_identity on public.knowledge_items(user_id,language_id,kind,normalized_title) where deleted_at is null;
create index knowledge_items_workspace_kind on public.knowledge_items(user_id,language_id,kind,updated_at desc,id) where deleted_at is null;
create index knowledge_items_workspace_recent on public.knowledge_items(user_id,language_id,updated_at desc,id) where deleted_at is null;
create index knowledge_items_search on public.knowledge_items using gin(search_vector) where deleted_at is null;

create table public.tags (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 language_id uuid not null, name text not null check(length(btrim(name)) between 1 and 80),
 color text check(color ~ '^#[0-9A-Fa-f]{6}$'),
 normalized_name text generated always as (public.normalize_knowledge_text(name)) stored,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 foreign key(user_id,language_id) references public.languages(user_id,id), unique(user_id,language_id,id), check(normalized_name<>'' and octet_length(normalized_name)<=1800)
);
create unique index tags_active_name on public.tags(user_id,language_id,normalized_name) where deleted_at is null;
create table public.collections (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 language_id uuid not null, name text not null check(length(btrim(name)) between 1 and 120),
 description text not null default '' check(length(description)<=2000), sort_order integer not null default 0 check(sort_order>=0),
 normalized_name text generated always as (public.normalize_knowledge_text(name)) stored,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 foreign key(user_id,language_id) references public.languages(user_id,id), unique(user_id,language_id,id), check(normalized_name<>'' and octet_length(normalized_name)<=1800)
);
create unique index collections_active_name on public.collections(user_id,language_id,normalized_name) where deleted_at is null;
create index collections_workspace_order on public.collections(user_id,language_id,sort_order,id) where deleted_at is null;

create table public.knowledge_tags (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 language_id uuid not null, knowledge_item_id uuid not null, tag_id uuid not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 foreign key(user_id,language_id,knowledge_item_id) references public.knowledge_items(user_id,language_id,id),
 foreign key(user_id,language_id,tag_id) references public.tags(user_id,language_id,id)
);
create unique index knowledge_tags_active_pair on public.knowledge_tags(user_id,language_id,knowledge_item_id,tag_id) where deleted_at is null;
create index knowledge_tags_by_tag on public.knowledge_tags(user_id,language_id,tag_id,knowledge_item_id) where deleted_at is null;
create table public.collection_items (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 language_id uuid not null, collection_id uuid not null, knowledge_item_id uuid not null, position integer not null default 0 check(position>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 foreign key(user_id,language_id,collection_id) references public.collections(user_id,language_id,id),
 foreign key(user_id,language_id,knowledge_item_id) references public.knowledge_items(user_id,language_id,id)
);
create unique index collection_items_active_pair on public.collection_items(user_id,language_id,collection_id,knowledge_item_id) where deleted_at is null;
create index collection_items_order on public.collection_items(user_id,language_id,collection_id,position,id) where deleted_at is null;
create index collection_items_by_item on public.collection_items(user_id,language_id,knowledge_item_id) where deleted_at is null;

create function public.guard_library_scope() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.id is distinct from old.id or new.user_id is distinct from old.user_id or new.language_id is distinct from old.language_id then
   raise exception 'Library ownership and workspace are immutable' using errcode='23514';
 end if;
 new.created_at=old.created_at;
 if old.deleted_at is null and new.deleted_at is not null then new.deleted_at=now(); end if;
 return new;
end; $$;
-- FOR SHARE also conflicts with non-key parent updates. A concurrent parent
-- soft delete cannot race an attachment and leave an active dangling edge.
create function public.guard_library_relationship() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.deleted_at is not null then return new; end if;
 perform 1 from public.knowledge_items where id=new.knowledge_item_id and user_id=new.user_id and language_id=new.language_id and deleted_at is null for share;
 if not found then raise exception 'Active knowledge item unavailable in this workspace' using errcode='23514'; end if;
 if tg_table_name='knowledge_tags' then
   perform 1 from public.tags where id=new.tag_id and user_id=new.user_id and language_id=new.language_id and deleted_at is null for share;
 else
   perform 1 from public.collections where id=new.collection_id and user_id=new.user_id and language_id=new.language_id and deleted_at is null for share;
 end if;
 if not found then raise exception 'Active category unavailable in this workspace' using errcode='23514'; end if;
 return new;
end; $$;
create function public.soft_delete_library_relationships() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.deleted_at is null and new.deleted_at is not null then
   if tg_table_name='knowledge_items' then
     update public.knowledge_tags set deleted_at=new.deleted_at where user_id=new.user_id and language_id=new.language_id and knowledge_item_id=new.id and deleted_at is null;
     update public.collection_items set deleted_at=new.deleted_at where user_id=new.user_id and language_id=new.language_id and knowledge_item_id=new.id and deleted_at is null;
   elsif tg_table_name='tags' then
     update public.knowledge_tags set deleted_at=new.deleted_at where user_id=new.user_id and language_id=new.language_id and tag_id=new.id and deleted_at is null;
   else
     update public.collection_items set deleted_at=new.deleted_at where user_id=new.user_id and language_id=new.language_id and collection_id=new.id and deleted_at is null;
   end if;
 end if;
 return new;
end; $$;

do $$ declare t text; begin
 foreach t in array array['knowledge_items','tags','knowledge_tags','collections','collection_items'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select,insert,update on public.%I to authenticated',t);
   execute format('create policy own_select on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
   execute format('create policy own_insert on public.%I for insert to authenticated with check ((select auth.uid())=user_id)',t);
   execute format('create policy own_update on public.%I for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id)',t);
   execute format('create trigger library_scope before update on public.%I for each row execute function public.guard_library_scope()',t);
   execute format('create trigger touch_updated before update on public.%I for each row execute function public.touch_updated_at()',t);
 end loop;
 foreach t in array array['knowledge_tags','collection_items'] loop
   execute format('create trigger library_relationship before insert or update on public.%I for each row execute function public.guard_library_relationship()',t);
 end loop;
 foreach t in array array['knowledge_items','tags','collections'] loop
   execute format('create trigger library_soft_delete after update of deleted_at on public.%I for each row execute function public.soft_delete_library_relationships()',t);
 end loop;
end; $$;

create function public.find_knowledge_duplicates(p_language_id uuid,p_kind text,p_title text,p_exclude_id uuid default null)
returns setof public.knowledge_items language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.languages where user_id=auth.uid() and id=p_language_id) then
   raise exception 'Workspace unavailable' using errcode='42501';
 end if;
 if p_kind is null or p_kind not in ('vocabulary','grammar','kanji','hanzi','phrase','note')
 or p_title is null or length(btrim(p_title)) not between 1 and 300
 or public.normalize_knowledge_text(p_title)='' or octet_length(public.normalize_knowledge_text(p_title))>1800 then
   raise exception 'Invalid duplicate query' using errcode='22023';
 end if;
 return query select * from public.knowledge_items where user_id=auth.uid() and language_id=p_language_id
   and kind=p_kind and normalized_title=public.normalize_knowledge_text(p_title) and deleted_at is null
   and (p_exclude_id is null or id<>p_exclude_id) order by id;
end; $$;

-- No trigger/helper is an anonymous Data API endpoint. Pure CHECK/generated
-- helpers need authenticated EXECUTE for direct authenticated INSERT/UPDATE.
revoke all on function public.normalize_knowledge_text(text),public.knowledge_string_array_valid(jsonb,integer,integer),public.knowledge_examples_valid(jsonb),public.knowledge_attributes_valid(text,jsonb),public.guard_library_scope(),public.guard_library_relationship(),public.soft_delete_library_relationships(),public.find_knowledge_duplicates(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.normalize_knowledge_text(text),public.knowledge_string_array_valid(jsonb,integer,integer),public.knowledge_examples_valid(jsonb),public.knowledge_attributes_valid(text,jsonb),public.find_knowledge_duplicates(uuid,text,text,uuid) to authenticated;
