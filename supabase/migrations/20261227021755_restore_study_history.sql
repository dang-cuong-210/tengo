-- Pending migration, exercised in disposable database tests only.
-- Do not apply to production until reviewed and explicitly approved.
-- Only the authenticated Edge handler may call this service-role RPC.
create function public.restore_study_history(
  p_user_id uuid, p_language_id uuid, p_document jsonb, p_bindings jsonb, p_accept_changed boolean
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  lang_code text; k public.knowledge_items; src jsonb; entry jsonb; target jsonb;
  source_items jsonb; knowledge_map jsonb='{}'::jsonb;
  card_map jsonb; session_map jsonb; answer_map jsonb;
  card_row public.review_cards; answer_row public.practice_answers;
  old_revision timestamptz; new_revision timestamptz; original_revision timestamptz;
  card_id uuid; session_id uuid; answer_id uuid; request_id uuid; knowledge_id uuid;
  n timestamptz=statement_timestamp(); cutoff timestamptz=n+interval '5 minutes';
  total integer; kc integer; cc integer; sc integer; ac integer; lc integer;
  algorithm constant text='ts-fsrs@6.0.1/FSRS-7/tengo-1';
begin
  if p_user_id is null or p_language_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_accept_changed is null or jsonb_typeof(p_document) is distinct from 'object'
    or p_document->>'format' is distinct from 'tengo-study-history-export'
    or p_document->>'version' is distinct from '1'
    or jsonb_typeof(p_bindings) is distinct from 'array'
    or jsonb_typeof(p_document->'knowledge') is distinct from 'array'
    or jsonb_typeof(p_document->'cards') is distinct from 'array'
    or jsonb_typeof(p_document->'sessions') is distinct from 'array'
    or jsonb_typeof(p_document->'answers') is distinct from 'array'
    or jsonb_typeof(p_document->'review_logs') is distinct from 'array'
    or octet_length(p_document::text)+octet_length(p_bindings::text)>2097152
  then raise exception 'Invalid restore document' using errcode='22023'; end if;
  kc=jsonb_array_length(p_document->'knowledge');cc=jsonb_array_length(p_document->'cards');
  sc=jsonb_array_length(p_document->'sessions');ac=jsonb_array_length(p_document->'answers');
  lc=jsonb_array_length(p_document->'review_logs');total=kc+cc+sc+ac+lc;
  if total>1000 or cc+sc=0 or jsonb_array_length(p_bindings)<>kc then
    raise exception 'Invalid restore size' using errcode='22023';
  end if;

  -- Same workspace mutex as practice_command and commit_fsrs_review.
  select l.language_code into lang_code from public.language_settings g
    join public.languages l on l.id=g.language_id and l.user_id=g.user_id
    where g.user_id=p_user_id and g.language_id=p_language_id and not l.is_archived for update of g;
  if not found then raise exception 'Workspace unavailable' using errcode='42501'; end if;
  if lower(lang_code) is distinct from lower(p_document->'language'->>'code') then
    raise exception 'Language mismatch' using errcode='22023';
  end if;
  if exists(select 1 from public.review_cards where user_id=p_user_id and language_id=p_language_id)
    or exists(select 1 from public.review_logs where user_id=p_user_id and language_id=p_language_id)
    or exists(select 1 from public.practice_sessions where user_id=p_user_id and language_id=p_language_id)
    or exists(select 1 from public.practice_answers where user_id=p_user_id and language_id=p_language_id)
  then raise exception 'Destination already has study history' using errcode='40001'; end if;

  if (select count(distinct e->>'ref') from jsonb_array_elements(p_document->'knowledge') e)<>kc
    or (select count(distinct e->>'ref') from jsonb_array_elements(p_document->'cards') e)<>cc
    or (select count(distinct e->>'ref') from jsonb_array_elements(p_document->'sessions') e)<>sc
    or (select count(distinct e->>'ref') from jsonb_array_elements(p_document->'answers') e)<>ac
    or (select count(distinct e->>'ref') from jsonb_array_elements(p_document->'review_logs') e)<>lc
    or (select count(distinct e->>'knowledge_ref') from jsonb_array_elements(p_bindings) e)<>kc
    or (select count(distinct (e->>'target_id')::uuid) from jsonb_array_elements(p_bindings) e)<>kc
  then raise exception 'Duplicate or missing reference' using errcode='22023'; end if;
  select coalesce(jsonb_object_agg(e->>'ref',e),'{}'::jsonb) into source_items
    from jsonb_array_elements(p_document->'knowledge') e;
  -- Lock content in stable order. Re-check the exact target revisions observed
  -- during preflight and do not allow binding to another account/workspace.
  for entry in select e from jsonb_array_elements(p_bindings) e order by (e->>'target_id')::uuid loop
    src=source_items->(entry->>'knowledge_ref');
    if src is null or src->>'deleted_at' is not null then
      raise exception 'Missing or deleted source knowledge' using errcode='22023';
    end if;
    select * into k from public.knowledge_items where id=(entry->>'target_id')::uuid
      and user_id=p_user_id and language_id=p_language_id and deleted_at is null for share;
    if not found then raise exception 'Knowledge unavailable' using errcode='42501'; end if;
    if k.updated_at is distinct from (entry->>'target_revision')::timestamptz
      or k.kind is distinct from src->>'kind' or k.title is distinct from src->>'title'
      or k.normalized_title is distinct from src->>'normalized_title'
    then raise exception 'Knowledge changed' using errcode='40001'; end if;
    old_revision=(src->>'updated_at')::timestamptz;
    if old_revision is null or (old_revision<>k.updated_at and not p_accept_changed) then
      raise exception 'Content requires confirmation' using errcode='40001';
    end if;
    knowledge_map=knowledge_map||jsonb_build_object(entry->>'knowledge_ref',
      jsonb_build_object('id',k.id,'source_revision',old_revision,'target_revision',k.updated_at));
  end loop;

  -- New IDs are generated server-side; no source IDs or account IDs are reused.
  select coalesce(jsonb_object_agg(e->>'ref',gen_random_uuid()),'{}'::jsonb) into card_map
    from jsonb_array_elements(p_document->'cards') e;
  select coalesce(jsonb_object_agg(e->>'ref',gen_random_uuid()),'{}'::jsonb) into session_map
    from jsonb_array_elements(p_document->'sessions') e;
  select coalesce(jsonb_object_agg(e->>'ref',jsonb_build_object('id',gen_random_uuid(),'request_id',gen_random_uuid())),'{}'::jsonb)
    into answer_map from jsonb_array_elements(p_document->'answers') e;

  for entry in select e from jsonb_array_elements(p_document->'cards') e loop
    target=knowledge_map->(entry->>'knowledge_ref');
    if target is null or entry->>'algorithm_version' is distinct from algorithm
      or (entry->>'last_review_at')::timestamptz>cutoff then
      raise exception 'Invalid card' using errcode='22023';
    end if;
    original_revision=(entry->>'content_revision')::timestamptz;
    old_revision=(target->>'source_revision')::timestamptz;
    new_revision=(target->>'target_revision')::timestamptz;
    -- Rebind only a card that was current in the source. A stale card stays
    -- stale so the normal refresh workflow must run before another review.
    if original_revision<>old_revision and original_revision=new_revision then
      raise exception 'Stale source revision collision' using errcode='40001';
    end if;
    insert into public.review_cards(id,user_id,language_id,knowledge_item_id,direction,content_revision,
      revision,stability,stability_fast,difficulty,due_at,last_review_at,repetitions,lapses,state,schedule_status,
      learning_step,scheduled_days,suspended,algorithm_version,created_at,updated_at)
    values((card_map->>(entry->>'ref'))::uuid,p_user_id,p_language_id,(target->>'id')::uuid,
      entry->>'direction',case when original_revision=old_revision then new_revision else original_revision end,
      (entry->>'revision')::int,(entry->>'stability')::float8,(entry->>'stability_fast')::float8,
      (entry->>'difficulty')::float8,(entry->>'due_at')::timestamptz,(entry->>'last_review_at')::timestamptz,
      (entry->>'repetitions')::int,(entry->>'lapses')::int,(entry->>'state')::smallint,entry->>'schedule_status',
      (entry->>'learning_step')::int,(entry->>'scheduled_days')::float8,(entry->>'suspended')::boolean,
      algorithm,(entry->>'created_at')::timestamptz,(entry->>'updated_at')::timestamptz);
  end loop;
  for entry in select e from jsonb_array_elements(p_document->'sessions') e loop
    if entry->>'ended_at' is null or (entry->>'ended_at')::timestamptz>cutoff or (entry->>'started_at')::timestamptz>cutoff then
      raise exception 'Open or future session' using errcode='22023';
    end if;
    insert into public.practice_sessions(id,user_id,language_id,mode,started_at,ended_at,answer_count,correct_count,total_response_ms)
    values((session_map->>(entry->>'ref'))::uuid,p_user_id,p_language_id,entry->>'mode',
      (entry->>'started_at')::timestamptz,(entry->>'ended_at')::timestamptz,
      (entry->>'answer_count')::int,(entry->>'correct_count')::int,(entry->>'total_response_ms')::bigint);
  end loop;
  for entry in select e from jsonb_array_elements(p_document->'answers') e loop
    target=answer_map->(entry->>'ref');
    card_id=(card_map->>(entry->>'card_ref'))::uuid;
    session_id=(session_map->>(entry->>'session_ref'))::uuid;
    knowledge_id=(knowledge_map->(entry->>'knowledge_ref')->>'id')::uuid;
    if session_id is null or knowledge_id is null or (entry->>'answered_at')::timestamptz>cutoff
      or (entry->>'mode'='fsrs' and card_id is null)
      or (entry->>'mode'='manual' and entry->>'card_ref' is not null) then
      raise exception 'Invalid answer link' using errcode='22023';
    end if;
    insert into public.practice_answers(id,user_id,language_id,session_id,knowledge_item_id,card_id,request_id,mode,is_correct,response_ms,answered_at)
    values((target->>'id')::uuid,p_user_id,p_language_id,session_id,knowledge_id,card_id,(target->>'request_id')::uuid,
      entry->>'mode',(entry->>'is_correct')::boolean,(entry->>'response_ms')::int,(entry->>'answered_at')::timestamptz);
  end loop;
  for entry in select e from jsonb_array_elements(p_document->'review_logs') e loop
    card_id=(card_map->>(entry->>'card_ref'))::uuid;
    session_id=(session_map->>(entry->>'session_ref'))::uuid;
    target=answer_map->(entry->>'answer_ref');
    answer_id=(target->>'id')::uuid;request_id=(target->>'request_id')::uuid;
    select * into card_row from public.review_cards where id=card_id and user_id=p_user_id and language_id=p_language_id;
    if not found then raise exception 'Card reference missing' using errcode='22023'; end if;
    select * into answer_row from public.practice_answers where id=answer_id and user_id=p_user_id and language_id=p_language_id;
    if not found or answer_row.card_id is distinct from card_id or answer_row.session_id is distinct from session_id
      or answer_row.mode<>'fsrs' or answer_row.response_ms is distinct from (entry->>'response_ms')::int
      or answer_row.is_correct is distinct from ((entry->>'rating')::int>=2)
      or answer_row.answered_at is distinct from (entry->>'reviewed_at')::timestamptz
      or entry->>'algorithm_version' is distinct from algorithm
      or entry->'before_state'->>'algorithm_version' is distinct from algorithm
      or entry->'after_state'->>'algorithm_version' is distinct from algorithm
      or (entry->'before_state'->>'revision')::int is distinct from (entry->>'expected_revision')::int
      or (entry->'after_state'->>'revision')::int is distinct from (entry->>'expected_revision')::int+1
      or (entry->'after_state'->>'revision')::int>card_row.revision
      or (entry->>'was_new')::boolean is distinct from ((entry->'before_state'->>'state')::int=0)
    then raise exception 'Invalid review link' using errcode='22023'; end if;
    insert into public.review_logs(user_id,language_id,card_id,answer_id,session_id,request_id,rating,response_ms,
      expected_revision,reviewed_at,study_date,timezone,was_new,desired_retention,algorithm_version,scheduler_config,before_state,after_state)
    values(p_user_id,p_language_id,card_id,answer_id,session_id,request_id,(entry->>'rating')::smallint,
      (entry->>'response_ms')::int,(entry->>'expected_revision')::int,(entry->>'reviewed_at')::timestamptz,
      (entry->>'study_date')::date,entry->>'timezone',(entry->>'was_new')::boolean,
      (entry->>'desired_retention')::float8,algorithm,entry->'scheduler_config',
      (entry->'before_state')||jsonb_build_object('id',card_id,'user_id',p_user_id,'language_id',p_language_id,'knowledge_item_id',card_row.knowledge_item_id),
      (entry->'after_state')||jsonb_build_object('id',card_id,'user_id',p_user_id,'language_id',p_language_id,'knowledge_item_id',card_row.knowledge_item_id));
  end loop;

  -- Verify actual relational and aggregate consistency before committing.
  if exists(select 1 from public.practice_answers a join public.practice_sessions s on s.id=a.session_id
      left join public.review_cards c on c.id=a.card_id
      where a.user_id=p_user_id and a.language_id=p_language_id
      and (a.mode<>s.mode or (a.card_id is not null and a.knowledge_item_id<>c.knowledge_item_id)))
    or exists(select 1 from public.practice_answers a where a.user_id=p_user_id and a.language_id=p_language_id and a.mode='fsrs'
      and not exists(select 1 from public.review_logs l where l.answer_id=a.id))
    or exists(select 1 from public.practice_sessions s left join lateral
      (select count(*) n,count(*) filter(where a.is_correct) correct,coalesce(sum(a.response_ms),0) ms
       from public.practice_answers a where a.session_id=s.id) x on true
      where s.user_id=p_user_id and s.language_id=p_language_id
      and (s.answer_count<>x.n or s.correct_count<>x.correct or s.total_response_ms<>x.ms))
  then raise exception 'Restore history inconsistent' using errcode='23514'; end if;
  return jsonb_build_object('cards',cc,'logs',lc,'sessions',sc,'answers',ac);
end; $$;
revoke all on function public.restore_study_history(uuid,uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.restore_study_history(uuid,uuid,jsonb,jsonb,boolean) to service_role;
