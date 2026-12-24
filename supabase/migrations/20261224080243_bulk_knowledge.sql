-- Batch metadata changes are atomic, scoped by authenticated owner and workspace.
create function public.bulk_knowledge_edit(p_language_id uuid, p_ids uuid[], p_action text, p_target uuid default null)
returns integer language plpgsql security invoker set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  n integer;
begin
  if owner_id is null or not exists (select 1 from public.languages where user_id=owner_id and id=p_language_id and not is_archived) then
    raise exception 'Workspace unavailable' using errcode='42501';
  end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 1000
    or p_action is null or p_action not in ('level','add_tag','remove_tag','add_topic','remove_topic','favorite','unfavorite','remember','relearn') then
    raise exception 'Invalid batch' using errcode='22023';
  end if;
  -- Lock in a stable order and reject the whole batch if an item is missing/out of scope.
  perform id from public.knowledge_items where user_id=owner_id and language_id=p_language_id
    and id=any(p_ids) and deleted_at is null order by id for update;
  get diagnostics n = row_count;
  if n <> cardinality(p_ids) then
    raise exception 'Selected items unavailable' using errcode='42501';
  end if;
  if p_action in ('level','add_tag','remove_tag') then
    perform id from public.tags where id=p_target and user_id=owner_id and language_id=p_language_id and deleted_at is null
      and (p_action <> 'level' or normalized_name ~ '^(n[1-5]|hsk[[:space:]]*[1-9]|[abc][12]|level[[:space:]]*:[[:space:]]*[^[:space:]].*)$') for share;
    if not found then raise exception 'Tag unavailable' using errcode='42501'; end if;
    if p_action='level' then
      update public.knowledge_tags kt set deleted_at=now() from public.tags t
      where kt.user_id=owner_id and kt.language_id=p_language_id and kt.knowledge_item_id=any(p_ids)
        and kt.deleted_at is null and kt.tag_id=t.id and t.user_id=owner_id and t.language_id=p_language_id
        and t.deleted_at is null and t.id<>p_target
        and t.normalized_name ~ '^(n[1-5]|hsk[[:space:]]*[1-9]|[abc][12]|level[[:space:]]*:[[:space:]]*[^[:space:]].*)$';
    end if;
    if p_action='remove_tag' then
      update public.knowledge_tags set deleted_at=now() where user_id=owner_id and language_id=p_language_id
        and knowledge_item_id=any(p_ids) and tag_id=p_target and deleted_at is null;
    else
      insert into public.knowledge_tags(user_id,language_id,knowledge_item_id,tag_id)
        select owner_id,p_language_id,id,p_target from unnest(p_ids) as ids(id)
        on conflict (user_id,language_id,knowledge_item_id,tag_id) where deleted_at is null do nothing;
    end if;
  elsif p_action in ('add_topic','remove_topic') then
    perform id from public.collections where id=p_target and user_id=owner_id and language_id=p_language_id and deleted_at is null for share;
    if not found then raise exception 'Topic unavailable' using errcode='42501'; end if;
    if p_action='remove_topic' then
      update public.collection_items set deleted_at=now() where user_id=owner_id and language_id=p_language_id
        and knowledge_item_id=any(p_ids) and collection_id=p_target and deleted_at is null;
    else
      insert into public.collection_items(user_id,language_id,knowledge_item_id,collection_id)
        select owner_id,p_language_id,id,p_target from unnest(p_ids) as ids(id)
        on conflict (user_id,language_id,collection_id,knowledge_item_id) where deleted_at is null do nothing;
    end if;
  elsif p_action in ('favorite','unfavorite') then
    update public.knowledge_items set favorite_at=case when p_action='favorite' then coalesce(favorite_at,now()) else null end
      where user_id=owner_id and language_id=p_language_id and id=any(p_ids);
  else
    update public.knowledge_items set memorized_at=case when p_action='remember' then coalesce(memorized_at,now()) else null end
      where user_id=owner_id and language_id=p_language_id and id=any(p_ids);
  end if;
  return n;
end; $$;
revoke all on function public.bulk_knowledge_edit(uuid,uuid[],text,uuid) from public,anon,authenticated;
grant execute on function public.bulk_knowledge_edit(uuid,uuid[],text,uuid) to authenticated;
