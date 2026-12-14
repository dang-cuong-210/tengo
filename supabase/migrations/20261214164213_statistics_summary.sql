-- Workspace statistics. Read through the caller's RLS policies; no elevated access.
create function public.statistics_summary(
  p_language_id uuid, p_kind text default null, p_topic uuid default null,
  p_level uuid default null, p_page integer default 0
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $stats$
declare
  u uuid := auth.uid();
  tz text;
  at_time timestamptz := statement_timestamp();
  today date;
  filtered boolean := p_kind is not null or p_topic is not null or p_level is not null;
  result jsonb;
begin
  select s.timezone into tz from public.user_settings s
  join public.languages l on l.user_id = s.user_id
  where s.user_id = u and l.id = p_language_id and not l.is_archived;
  if u is null or tz is null then
    raise exception 'Workspace unavailable' using errcode = '42501';
  end if;
  if p_page is null or p_page < 0 then
    raise exception 'Invalid history page' using errcode = '22023';
  end if;
  today := (at_time at time zone tz)::date;

  with items as materialized (
    select k.id,k.kind,k.updated_at from public.knowledge_items k
    where k.user_id=u and k.language_id=p_language_id and k.deleted_at is null
      and (p_kind is null or k.kind=p_kind)
      and (p_topic is null or exists (
        select 1 from public.collection_items ci join public.collections c on c.id=ci.collection_id
        where ci.user_id=u and ci.language_id=p_language_id and ci.knowledge_item_id=k.id
          and ci.collection_id=p_topic and ci.deleted_at is null and c.deleted_at is null))
      and (p_level is null or exists (
        select 1 from public.knowledge_tags kt join public.tags t on t.id=kt.tag_id
        where kt.user_id=u and kt.language_id=p_language_id and kt.knowledge_item_id=k.id
          and kt.tag_id=p_level and kt.deleted_at is null and t.deleted_at is null))
  ), cards as materialized (
    select c.knowledge_item_id,c.state,c.due_at,c.last_review_at,c.stability,c.stability_fast,c.difficulty
    from public.review_cards c join items i on i.id=c.knowledge_item_id
    where c.user_id=u and c.language_id=p_language_id and not c.suspended and c.state<>0
      and c.content_revision=i.updated_at and c.algorithm_version='ts-fsrs@6.0.1/FSRS-7/tengo-1'
  ), states as (
    select knowledge_item_id,max(case state when 3 then 3 when 1 then 2 else 1 end) priority
    from cards group by knowledge_item_id
  ), answers as materialized (
    select a.session_id,a.is_correct,a.response_ms,(a.answered_at at time zone tz)::date as day
    from public.practice_answers a where a.user_id=u and a.language_id=p_language_id
      and (not filtered or a.knowledge_item_id in (select id from items))
  ), totals as (
    select session_id,count(*) as n,count(*) filter(where is_correct) as correct,sum(response_ms) as ms
    from answers group by session_id
  ), sessions as materialized (
    select s.id,s.mode,s.started_at,s.ended_at,coalesce(t.n,0) as count,
      coalesce(t.correct,0) as correct,coalesce(t.ms,0) as ms
    from public.practice_sessions s left join totals t on t.session_id=s.id
    where s.user_id=u and s.language_id=p_language_id and (not filtered or t.n is not null)
  ), history as (
    select * from sessions order by started_at desc,id limit 6 offset (6::bigint*p_page)
  ), memory as (
    -- Exact groups, no rounding. The client evaluates the pinned ts-fsrs curve.
    select extract(epoch from at_time-last_review_at) elapsed, stability,stability_fast,difficulty,count(*) n
    from cards where last_review_at is not null and stability>0 and stability_fast>0
    group by last_review_at,stability,stability_fast,difficulty
  ), daily as (
    select day,count(*) n from answers group by day
  ), future as (
    select (due_at at time zone tz)::date-today as delta,count(*) n
    from cards where due_at>at_time and due_at<((today+30)::timestamp at time zone tz)
    group by 1
  )
  select jsonb_build_object(
    'history',coalesce((select jsonb_agg(h order by h.started_at desc,h.id) from history h),'[]'::jsonb),
    'sessions',(select count(*) from sessions)
  ) || case when p_page>0 then '{}'::jsonb else jsonb_build_object(
    'today',today,'timezone',tz,'account',u,'workspace',p_language_id,
    'kinds',coalesce((select jsonb_object_agg(kind,n) from (select kind,count(*) n from items group by kind) v),'{}'::jsonb),
    'total',(select count(*) from items),
    'learned',(select count(*) from cards),'due',(select count(*) from cards where due_at<=at_time),
    'distribution',(select jsonb_build_array((select count(*) from items)-count(*),
       count(*) filter(where priority=2),count(*) filter(where priority=1),
       count(*) filter(where priority=3)) from states),
    'correct',(select count(*) from answers where is_correct),
    'ms',coalesce((select sum(response_ms) from answers),0),
    'days',coalesce((select jsonb_object_agg(day,n) from daily),'{}'::jsonb),
    'forecast',coalesce((select jsonb_object_agg(delta,n) from future),'{}'::jsonb),
    'memory',coalesce((select jsonb_agg(jsonb_build_array(elapsed,stability,stability_fast,difficulty,n)) from memory),'[]'::jsonb)
  ) end into result;
  return result;
end;
$stats$;
revoke all on function public.statistics_summary(uuid,text,uuid,uuid,integer) from public, anon, service_role;
grant execute on function public.statistics_summary(uuid,text,uuid,uuid,integer) to authenticated;
