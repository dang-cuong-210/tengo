-- Exactly four application tables; auth.users is managed by Supabase.
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check(char_length(display_name)<=80),
 avatar_url text check(avatar_url is null or (length(avatar_url)<=2048 and avatar_url ~ '^https://')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.languages (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 language_code text not null check(language_code ~ '^[a-z]{2,8}(-[a-z0-9]{2,8})*$' and length(language_code)<=35),
 name text not null check(length(trim(name)) between 1 and 80),
 native_name text not null check(length(trim(native_name)) between 1 and 80), icon text check(length(icon)<=80),
 proficiency_level text check(length(proficiency_level)<=40), sort_order integer not null default 0 check(sort_order>=0),
 is_archived boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,language_code), unique(user_id,id)
);
create index languages_owner_order on public.languages(user_id,is_archived,sort_order);
create table public.user_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 interface_language text not null default 'vi' check(interface_language in ('vi','en')),
 theme text not null default 'system' check(theme in ('system','light','dark')),
 timezone text not null default 'UTC' check(length(timezone) between 1 and 100), active_language_id uuid,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(user_id,active_language_id) references public.languages(user_id,id)
);
create index user_settings_active_language on public.user_settings(user_id,active_language_id);
create table public.language_settings (
 language_id uuid primary key, user_id uuid not null,
 daily_new_items_goal integer not null default 10 check(daily_new_items_goal between 1 and 100),
 daily_review_goal integer not null default 20 check(daily_review_goal between 1 and 500),
 daily_study_minutes integer not null default 15 check(daily_study_minutes between 1 and 480),
 desired_retention numeric not null default 0.90 check(desired_retention between 0.70 and 0.99),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(user_id,language_id) references public.languages(user_id,id) on delete cascade
);
create index language_settings_owner on public.language_settings(user_id,language_id);

create function public.touch_updated_at() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.updated_at=now(); return new; end; $$;
create function public.check_active_language() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.active_language_id is not null and not exists(select 1 from public.languages where id=new.active_language_id and user_id=new.user_id and not is_archived) then
 raise exception 'Active workspace must be owned and unarchived' using errcode='23514'; end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then raise exception 'Invalid timezone' using errcode='23514'; end if;
 return new;
end; $$;
create trigger valid_active before insert or update on public.user_settings for each row execute function public.check_active_language();

do $$ declare t text; owner_column text; begin
 foreach t in array array['profiles','user_settings','languages','language_settings'] loop
 owner_column=case when t='profiles' then 'id' else 'user_id' end;
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select, insert, update on public.%I to authenticated',t);
 execute format('create policy own_select on public.%I for select to authenticated using ((select auth.uid())=%I)',t,owner_column);
 execute format('create policy own_insert on public.%I for insert to authenticated with check ((select auth.uid())=%I)',t,owner_column);
 execute format('create policy own_update on public.%I for update to authenticated using ((select auth.uid())=%I) with check ((select auth.uid())=%I)',t,owner_column,owner_column);
 execute format('create trigger touch_updated before update on public.%I for each row execute function public.touch_updated_at()',t);
 end loop;
end; $$;

create function public.initialize_account() returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 insert into public.profiles(id) values(auth.uid()) on conflict(id) do nothing;
 insert into public.user_settings(user_id) values(auth.uid()) on conflict(user_id) do nothing;
end; $$;

create function public.create_language(p_language jsonb,p_goals jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 perform public.initialize_account();
 -- Serialize operations per account, including archive and reorder.
 perform 1 from public.user_settings where user_id=auth.uid() for update;
 insert into public.languages(user_id,language_code,name,native_name,proficiency_level,sort_order)
 values(auth.uid(),lower(trim(p_language->>'language_code')),p_language->>'name',p_language->>'native_name',nullif(p_language->>'proficiency_level',''),
 (select coalesce(max(sort_order),-1)+1 from public.languages where user_id=auth.uid())) returning id into result;
 insert into public.language_settings(language_id,user_id,daily_new_items_goal,daily_review_goal,daily_study_minutes,desired_retention)
 values(result,auth.uid(),coalesce((p_goals->>'daily_new_items_goal')::int,10),coalesce((p_goals->>'daily_review_goal')::int,20),coalesce((p_goals->>'daily_study_minutes')::int,15),coalesce((p_goals->>'desired_retention')::numeric,.90));
 update public.user_settings set active_language_id=result where user_id=auth.uid() and active_language_id is null;
 return result;
end; $$;

create function public.edit_language(p_id uuid,p_language jsonb,p_goals jsonb) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.user_settings where user_id=auth.uid() for update;
 update public.languages set name=p_language->>'name',native_name=p_language->>'native_name',language_code=lower(trim(p_language->>'language_code')),proficiency_level=nullif(p_language->>'proficiency_level','') where id=p_id and user_id=auth.uid();
 if not found then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 update public.language_settings set daily_new_items_goal=(p_goals->>'daily_new_items_goal')::int,daily_review_goal=(p_goals->>'daily_review_goal')::int,daily_study_minutes=(p_goals->>'daily_study_minutes')::int,desired_retention=(p_goals->>'desired_retention')::numeric where language_id=p_id and user_id=auth.uid();
end; $$;

create function public.archive_language(p_id uuid,p_archived boolean) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.user_settings where user_id=auth.uid() for update;
 if not exists(select 1 from public.languages where id=p_id and user_id=auth.uid()) then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 if p_archived then
 update public.user_settings set active_language_id=(select id from public.languages where user_id=auth.uid() and not is_archived and id<>p_id order by sort_order,created_at limit 1) where user_id=auth.uid() and active_language_id=p_id;
 end if;
 update public.languages set is_archived=p_archived where id=p_id and user_id=auth.uid();
 if not p_archived then update public.user_settings set active_language_id=p_id where user_id=auth.uid() and active_language_id is null; end if;
end; $$;
-- Keep the active selection valid even if a client updates languages directly.
create function public.reconcile_archive() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.is_archived and not old.is_archived then
 update public.user_settings set active_language_id=(select id from public.languages where user_id=new.user_id and not is_archived and id<>new.id order by sort_order,created_at limit 1) where user_id=new.user_id and active_language_id=new.id;
 end if;return new;
end; $$;
create trigger reconcile_archived after update of is_archived on public.languages for each row execute function public.reconcile_archive();

create function public.reorder_languages(p_ids uuid[]) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.user_settings where user_id=auth.uid() for update;
 if cardinality(p_ids)<>(select count(*) from public.languages where user_id=auth.uid() and not is_archived)
 or cardinality(p_ids)<>(select count(distinct id) from unnest(p_ids) as x(id))
 or exists(select 1 from unnest(p_ids) as x(id) where not exists(select 1 from public.languages l where l.id=x.id and l.user_id=auth.uid() and not l.is_archived)) then raise exception 'Invalid workspace order' using errcode='23514';end if;
 update public.languages l set sort_order=x.position-1 from unnest(p_ids) with ordinality as x(id,position) where l.id=x.id and l.user_id=auth.uid();
end; $$;

create function public.complete_onboarding(p_name text,p_languages jsonb,p_goals jsonb,p_active_code text,p_timezone text) returns void language plpgsql security invoker set search_path='' as $$
declare item jsonb; active_id uuid;
begin
 perform public.initialize_account();
 perform 1 from public.user_settings where user_id=auth.uid() for update;
 if length(trim(p_name)) not between 1 and 80 or jsonb_array_length(p_languages)<1 then raise exception 'Invalid onboarding' using errcode='23514'; end if;
 -- Idempotent on repeat submission, without replacing the user's existing goals.
 for item in select value from jsonb_array_elements(p_languages) loop
 if not exists(select 1 from public.languages where user_id=auth.uid() and language_code=lower(trim(item->>'language_code'))) then perform public.create_language(item,p_goals); end if;
 end loop;
 select id into active_id from public.languages where user_id=auth.uid() and language_code=lower(trim(p_active_code)) and not is_archived;
 if active_id is null then raise exception 'Select an active workspace' using errcode='23514'; end if;
 update public.user_settings set active_language_id=active_id,timezone=p_timezone where user_id=auth.uid();
 update public.profiles set display_name=trim(p_name) where id=auth.uid();
end; $$;

-- Trigger functions are not API endpoints. Explicit grants override permissive project defaults.
revoke all on function public.touch_updated_at(),public.check_active_language(),public.reconcile_archive() from public,anon,authenticated;
revoke all on function public.initialize_account(),public.create_language(jsonb,jsonb),public.edit_language(uuid,jsonb,jsonb),public.archive_language(uuid,boolean),public.reorder_languages(uuid[]),public.complete_onboarding(text,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.initialize_account(),public.create_language(jsonb,jsonb),public.edit_language(uuid,jsonb,jsonb),public.archive_language(uuid,boolean),public.reorder_languages(uuid[]),public.complete_onboarding(text,jsonb,jsonb,text,text) to authenticated;
grant usage on schema public to authenticated;

