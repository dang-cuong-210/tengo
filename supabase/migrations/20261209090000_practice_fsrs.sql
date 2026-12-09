-- Phase 3.1. Additive: existing Foundation/Knowledge rows and policies are untouched.
-- No automatic card creation or synthetic review history. UTC timestamps throughout.
create table public.review_cards (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 language_id uuid not null, knowledge_item_id uuid not null,
 direction text not null check(direction in ('forward','reverse')),
 content_revision timestamptz not null, revision integer not null default 0 check(revision>=0),
 stability double precision not null default 0 check(stability between 0 and 3650000),
 stability_fast double precision not null default 0 check(stability_fast between 0 and 3650000),
 difficulty double precision not null default 0 check(difficulty between 0 and 10),
 due_at timestamptz not null default now(), last_review_at timestamptz,
 repetitions integer not null default 0 check(repetitions>=0), lapses integer not null default 0 check(lapses between 0 and repetitions),
 state smallint not null default 0 check(state between 0 and 3),
 schedule_status text not null default 'new' check(schedule_status in ('new','learning','review')),
 learning_step integer not null default 0 check(learning_step between 0 and 100),
 scheduled_days double precision not null default 0 check(scheduled_days between 0 and 36500),
 suspended boolean not null default false,
 algorithm_version text not null default 'ts-fsrs@6.0.1/FSRS-7/tengo-1',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,language_id,id), unique(user_id,language_id,knowledge_item_id,direction),
 foreign key(user_id,language_id,knowledge_item_id) references public.knowledge_items(user_id,language_id,id),
 check((state=0 and schedule_status='new' and repetitions=0 and last_review_at is null and stability=0 and stability_fast=0 and difficulty=0)
 or (state in (1,3) and schedule_status='learning' and repetitions>0 and last_review_at is not null and stability>0 and stability_fast>0 and difficulty>=1)
 or (state=2 and schedule_status='review' and repetitions>0 and last_review_at is not null and stability>0 and stability_fast>0 and difficulty>=1)),
 check(last_review_at is null or due_at>last_review_at)
);
create index review_cards_queue on public.review_cards(user_id,language_id,state,due_at,id) where not suspended;
create index review_cards_knowledge on public.review_cards(user_id,language_id,knowledge_item_id);

create table public.practice_sessions (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, language_id uuid not null,
 mode text not null check(mode in ('fsrs','manual')), started_at timestamptz not null default now(), ended_at timestamptz,
 answer_count integer not null default 0 check(answer_count>=0), correct_count integer not null default 0 check(correct_count between 0 and answer_count),
 total_response_ms bigint not null default 0 check(total_response_ms>=0),
 accuracy double precision generated always as (case when answer_count=0 then null else correct_count::double precision/answer_count end) stored,
 unique(user_id,language_id,id), foreign key(user_id,language_id) references public.languages(user_id,id),
 check(ended_at is null or ended_at>=started_at)
);
create index practice_sessions_workspace on public.practice_sessions(user_id,language_id,started_at desc);

create table public.practice_answers (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, language_id uuid not null,
 session_id uuid not null, knowledge_item_id uuid not null, card_id uuid,
 request_id uuid not null, mode text not null check(mode in ('fsrs','manual')),
 is_correct boolean not null, response_ms integer not null check(response_ms between 0 and 3600000), answered_at timestamptz not null default now(),
 unique(user_id,request_id), unique(user_id,language_id,id),
 foreign key(user_id,language_id,session_id) references public.practice_sessions(user_id,language_id,id),
 foreign key(user_id,language_id,knowledge_item_id) references public.knowledge_items(user_id,language_id,id),
 foreign key(user_id,language_id,card_id) references public.review_cards(user_id,language_id,id),
 check((mode='manual' and card_id is null) or (mode='fsrs' and card_id is not null))
);
create index practice_answers_session on public.practice_answers(user_id,language_id,session_id,answered_at);
create index practice_answers_knowledge on public.practice_answers(user_id,language_id,knowledge_item_id);

create table public.review_logs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, language_id uuid not null,
 card_id uuid not null, answer_id uuid not null, session_id uuid not null, request_id uuid not null,
 rating smallint not null check(rating between 1 and 4), response_ms integer not null check(response_ms between 0 and 3600000),
 expected_revision integer not null check(expected_revision>=0), reviewed_at timestamptz not null,
 study_date date not null, timezone text not null, was_new boolean not null,
 desired_retention double precision not null check(desired_retention between .70 and .99),
 algorithm_version text not null, scheduler_config jsonb not null check(jsonb_typeof(scheduler_config)='object'),
 before_state jsonb not null check(jsonb_typeof(before_state)='object'), after_state jsonb not null check(jsonb_typeof(after_state)='object'),
 unique(user_id,request_id), unique(card_id,expected_revision), unique(answer_id),
 foreign key(user_id,language_id,card_id) references public.review_cards(user_id,language_id,id),
 foreign key(user_id,language_id,answer_id) references public.practice_answers(user_id,language_id,id),
 foreign key(user_id,language_id,session_id) references public.practice_sessions(user_id,language_id,id)
);
create index review_logs_daily on public.review_logs(user_id,language_id,reviewed_at,was_new);
create index review_logs_card on public.review_logs(user_id,language_id,card_id,reviewed_at);

-- Reads are owner-only. All writes go through narrowly scoped transactions;
-- authenticated clients cannot directly change schedules, logs or aggregates.
do $$ declare t text; begin
 foreach t in array array['review_cards','review_logs','practice_sessions','practice_answers'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy own_select on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
 end loop;
end; $$;

-- Daily buckets are based on actual timestamps in the user's CURRENT timezone.
-- Stored timezone/study_date retain the original audit context. DST uses calendar days.
create function public.practice_queue(p_language_id uuid, p_limit integer default 100) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare g public.language_settings; tz text; n timestamptz=statement_timestamp(); day_start timestamptz; day_end timestamptz; new_used int; review_used int; result jsonb;
begin
 select s.* into g from public.language_settings s join public.languages l on l.id=s.language_id and l.user_id=s.user_id
 where s.user_id=auth.uid() and s.language_id=p_language_id and not l.is_archived;
 if not found then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 500 then raise exception 'Invalid queue limit' using errcode='22023'; end if;
 select timezone into strict tz from public.user_settings where user_id=auth.uid();
 day_start=(n at time zone tz)::date::timestamp at time zone tz;
 day_end=((n at time zone tz)::date+1)::timestamp at time zone tz;
 select count(*) filter(where was_new),count(distinct card_id) filter(where before_state->>'state'='2' and not exists(
 select 1 from public.review_logs first_review where first_review.user_id=auth.uid() and first_review.card_id=r.card_id and first_review.was_new and first_review.reviewed_at>=day_start and first_review.reviewed_at<day_end)) into new_used,review_used
 from public.review_logs r where user_id=auth.uid() and language_id=p_language_id and reviewed_at>=day_start and reviewed_at<day_end;
 select coalesce(jsonb_agg(to_jsonb(x)-'queue_rank'-'bucket_position' order by x.queue_rank,x.due_at,x.id),'[]'::jsonb) into result from (
 select ranked.* from (select c.*,case when c.state in (1,3) then 0 when c.state=2 then 1 else 2 end queue_rank,
 row_number() over(partition by c.state order by c.due_at,c.id) bucket_position
 from public.review_cards c join public.knowledge_items k on k.id=c.knowledge_item_id and k.user_id=c.user_id and k.language_id=c.language_id
 where c.user_id=auth.uid() and c.language_id=p_language_id and not c.suspended and k.deleted_at is null and c.content_revision=k.updated_at
 and c.algorithm_version='ts-fsrs@6.0.1/FSRS-7/tengo-1' and c.due_at<=n
 and (c.state in (1,3) or (c.state=0 and g.daily_new_items_goal>new_used) or (c.state=2 and (g.daily_review_goal>review_used or exists(
 select 1 from public.review_logs r where r.user_id=auth.uid() and r.card_id=c.id and r.reviewed_at>=day_start and r.reviewed_at<day_end))))
 ) ranked where (ranked.state<>0 or ranked.bucket_position<=greatest(0,g.daily_new_items_goal-new_used))
 and (ranked.state<>2 or ranked.bucket_position<=greatest(0,g.daily_review_goal-review_used) or exists(
 select 1 from public.review_logs r where r.user_id=auth.uid() and r.card_id=ranked.id and r.reviewed_at>=day_start and r.reviewed_at<day_end))
 order by ranked.queue_rank,ranked.due_at,ranked.id limit p_limit) x;
 return jsonb_build_object('server_now',n,'timezone',tz,'study_date',(n at time zone tz)::date,
 'desired_retention',g.desired_retention,'new_remaining',greatest(0,g.daily_new_items_goal-new_used),'review_remaining',greatest(0,g.daily_review_goal-review_used),
 'cards',result,'needs_refresh',(select coalesce(jsonb_agg(c.id),'[]'::jsonb) from public.review_cards c join public.knowledge_items k on k.id=c.knowledge_item_id
 where c.user_id=auth.uid() and c.language_id=p_language_id and k.deleted_at is null and c.content_revision<>k.updated_at));
end; $$;

create function public.practice_command(p_command text,p_language_id uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid(); k public.knowledge_items; c public.review_cards; s public.practice_sessions; a public.practice_answers; rid uuid;
begin
 if u is null then raise exception 'Authentication required' using errcode='42501'; end if;
 -- One workspace mutex, shared by review commits: daily caps, finish vs answer,
 -- replay and concurrent creation have one deterministic serialization order.
 perform 1 from public.language_settings g join public.languages l on l.id=g.language_id and l.user_id=g.user_id
 where g.user_id=u and g.language_id=p_language_id and not l.is_archived for update of g;
 if not found then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 if p_command='start' then
  insert into public.practice_sessions(id,user_id,language_id,mode) values((p_payload->>'session_id')::uuid,u,p_language_id,p_payload->>'mode') on conflict(id) do nothing;
  select * into s from public.practice_sessions where id=(p_payload->>'session_id')::uuid and user_id=u and language_id=p_language_id and mode=p_payload->>'mode';
  if not found then raise exception 'Session request conflict' using errcode='23505'; end if; return to_jsonb(s);
 elsif p_command='finish' then
  update public.practice_sessions set ended_at=coalesce(ended_at,statement_timestamp()) where id=(p_payload->>'session_id')::uuid and user_id=u and language_id=p_language_id returning * into s;
  if not found then raise exception 'Session unavailable' using errcode='42501'; end if; return to_jsonb(s);
 elsif p_command in ('ensure_card','refresh_card','suspend_card') then
  if p_command='ensure_card' then
   select * into k from public.knowledge_items where id=(p_payload->>'knowledge_item_id')::uuid and user_id=u and language_id=p_language_id and deleted_at is null for share;
   if not found then raise exception 'Knowledge unavailable' using errcode='42501'; end if;
   insert into public.review_cards(user_id,language_id,knowledge_item_id,direction,content_revision)
   values(u,p_language_id,k.id,p_payload->>'direction',k.updated_at) on conflict(user_id,language_id,knowledge_item_id,direction) do nothing;
   select * into c from public.review_cards where user_id=u and language_id=p_language_id and knowledge_item_id=k.id and direction=p_payload->>'direction';
  else
   select ki.* into k from public.knowledge_items ki join public.review_cards rc on rc.knowledge_item_id=ki.id
   where rc.id=(p_payload->>'card_id')::uuid and rc.user_id=u and rc.language_id=p_language_id and ki.deleted_at is null for share of ki;
   if not found then raise exception 'Knowledge unavailable' using errcode='42501'; end if;
   if p_command='refresh_card' and k.updated_at is distinct from (p_payload->>'content_revision')::timestamptz then raise exception 'Knowledge changed' using errcode='40001'; end if;
   update public.review_cards set content_revision=case when p_command='refresh_card' then k.updated_at else content_revision end,
   suspended=case when p_command='suspend_card' then (p_payload->>'suspended')::boolean else suspended end,
   revision=revision+1,updated_at=statement_timestamp() where id=(p_payload->>'card_id')::uuid and user_id=u and language_id=p_language_id returning * into c;
  end if;
  return to_jsonb(c);
 elsif p_command='manual_answer' then
  rid=(p_payload->>'request_id')::uuid;
  select * into a from public.practice_answers where user_id=u and request_id=rid;
  if found then
   if a.mode<>'manual' or a.language_id<>p_language_id or a.session_id<>(p_payload->>'session_id')::uuid
   or a.knowledge_item_id<>(p_payload->>'knowledge_item_id')::uuid or a.is_correct is distinct from (p_payload->>'is_correct')::boolean
   or a.response_ms<>(p_payload->>'response_ms')::int then raise exception 'Request ID reused' using errcode='23505'; end if;
   return to_jsonb(a);
  end if;
  select * into k from public.knowledge_items where id=(p_payload->>'knowledge_item_id')::uuid and user_id=u and language_id=p_language_id and deleted_at is null for share;
  if not found then raise exception 'Knowledge unavailable' using errcode='42501'; end if;
  select * into s from public.practice_sessions where id=(p_payload->>'session_id')::uuid and user_id=u and language_id=p_language_id and mode='manual' and ended_at is null for update;
  if not found then raise exception 'Session unavailable' using errcode='42501'; end if;
  insert into public.practice_answers(user_id,language_id,session_id,knowledge_item_id,request_id,mode,is_correct,response_ms)
  values(u,p_language_id,s.id,k.id,rid,'manual',(p_payload->>'is_correct')::boolean,(p_payload->>'response_ms')::int) returning * into a;
  update public.practice_sessions set answer_count=answer_count+1,correct_count=correct_count+a.is_correct::int,total_response_ms=total_response_ms+a.response_ms where id=s.id;
  return to_jsonb(a);
 else raise exception 'Invalid practice command' using errcode='22023'; end if;
end; $$;

-- Server-only commit: only the authenticated Edge Function computes FSRS.
-- All checks run BEFORE any mutation. Any insert/check failure rolls everything back.
create function public.commit_fsrs_review(p_user_id uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.review_cards; k public.knowledge_items; s public.practice_sessions; g public.language_settings; r public.review_logs; a public.practice_answers;
 n timestamptz=statement_timestamp(); t timestamptz=(p_payload->>'reviewed_at')::timestamptz; tz text; day_start timestamptz; day_end timestamptz; used int;
 req jsonb=p_payload->'request'; next jsonb=p_payload->'next'; lang uuid=(p_payload->'request'->>'language_id')::uuid;
begin
 if p_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select gs.* into g from public.language_settings gs join public.languages l on l.id=gs.language_id and l.user_id=gs.user_id
 where gs.user_id=p_user_id and gs.language_id=lang and not l.is_archived for update of gs;
 if not found then raise exception 'Workspace unavailable' using errcode='42501'; end if;
 select * into r from public.review_logs where user_id=p_user_id and request_id=(req->>'request_id')::uuid;
 if found then
  if r.language_id<>lang or r.card_id<>(req->>'card_id')::uuid or r.session_id<>(req->>'session_id')::uuid or r.expected_revision<>(req->>'expected_revision')::int
  or r.rating<>(req->>'rating')::int or r.response_ms<>(req->>'response_ms')::int then raise exception 'Request ID reused' using errcode='23505'; end if;
  return to_jsonb(r);
 end if;
 select ki.* into k from public.knowledge_items ki join public.review_cards rc on rc.knowledge_item_id=ki.id
 where rc.id=(req->>'card_id')::uuid and rc.user_id=p_user_id and rc.language_id=lang and ki.deleted_at is null for share of ki;
 if not found then raise exception 'Knowledge unavailable' using errcode='42501'; end if;
 select * into c from public.review_cards where id=(req->>'card_id')::uuid and user_id=p_user_id and language_id=lang for update;
 if c.revision is distinct from (req->>'expected_revision')::int or c.content_revision<>k.updated_at
 or c.content_revision is distinct from (p_payload->>'content_revision')::timestamptz then raise exception 'Card or knowledge changed' using errcode='40001'; end if;
 if c.suspended or c.due_at>n then raise exception 'Card not due' using errcode='23514'; end if;
 select * into s from public.practice_sessions where id=(req->>'session_id')::uuid and user_id=p_user_id and language_id=lang and mode='fsrs' and ended_at is null for update;
 if not found then raise exception 'Session unavailable' using errcode='42501'; end if;
 if t is null or abs(extract(epoch from n-t))>60 or t<c.last_review_at or (next->>'last_review_at')::timestamptz is distinct from t
 or (next->>'repetitions')::int<>c.repetitions+1 or (next->>'lapses')::int<c.lapses or (next->>'lapses')::int>c.lapses+1
 or p_payload->>'algorithm_version'<>'ts-fsrs@6.0.1/FSRS-7/tengo-1' or c.algorithm_version<>p_payload->>'algorithm_version'
 or g.desired_retention is distinct from (p_payload->>'desired_retention')::numeric then raise exception 'Invalid scheduling context' using errcode='23514'; end if;
 select timezone into strict tz from public.user_settings where user_id=p_user_id;
 if (n at time zone tz)::date<>(t at time zone tz)::date then raise exception 'Study day changed; retry' using errcode='40001'; end if;
 day_start=(n at time zone tz)::date::timestamp at time zone tz; day_end=((n at time zone tz)::date+1)::timestamp at time zone tz;
 -- Learning/relearning always remains available. Review cap counts distinct cards,
 -- not their same-day learning steps; new cards consume only the new-card cap.
 if c.state=0 then
  select count(*) into used from public.review_logs where user_id=p_user_id and language_id=lang and was_new and reviewed_at>=day_start and reviewed_at<day_end;
  if used>=g.daily_new_items_goal then raise exception 'Daily new limit reached' using errcode='23514'; end if;
 elsif c.state=2 and not exists(select 1 from public.review_logs where user_id=p_user_id and card_id=c.id and reviewed_at>=day_start and reviewed_at<day_end) then
  select count(distinct card_id) into used from public.review_logs log_row where user_id=p_user_id and language_id=lang and before_state->>'state'='2' and reviewed_at>=day_start and reviewed_at<day_end
  and not exists(select 1 from public.review_logs first_review where first_review.user_id=p_user_id and first_review.card_id=log_row.card_id and first_review.was_new and first_review.reviewed_at>=day_start and first_review.reviewed_at<day_end);
  if used>=g.daily_review_goal then raise exception 'Daily review limit reached' using errcode='23514'; end if;
 end if;
 update public.review_cards set stability=(next->>'stability')::float8,stability_fast=(next->>'stability_fast')::float8,difficulty=(next->>'difficulty')::float8,
 due_at=(next->>'due_at')::timestamptz,last_review_at=t,repetitions=(next->>'repetitions')::int,lapses=(next->>'lapses')::int,
 state=(next->>'state')::smallint,schedule_status=next->>'schedule_status',learning_step=(next->>'learning_step')::int,
 scheduled_days=(next->>'scheduled_days')::float8,revision=revision+1,updated_at=n where id=c.id;
 insert into public.practice_answers(user_id,language_id,session_id,knowledge_item_id,card_id,request_id,mode,is_correct,response_ms,answered_at)
 values(p_user_id,lang,s.id,k.id,c.id,(req->>'request_id')::uuid,'fsrs',(req->>'rating')::int>=2,(req->>'response_ms')::int,t) returning * into a;
 insert into public.review_logs(user_id,language_id,card_id,answer_id,session_id,request_id,rating,response_ms,expected_revision,reviewed_at,study_date,timezone,was_new,desired_retention,algorithm_version,scheduler_config,before_state,after_state)
 values(p_user_id,lang,c.id,a.id,s.id,a.request_id,(req->>'rating')::smallint,a.response_ms,(req->>'expected_revision')::int,t,
 (n at time zone tz)::date,tz,c.state=0,g.desired_retention,p_payload->>'algorithm_version',p_payload->'scheduler_config',to_jsonb(c),
 (select to_jsonb(rc) from public.review_cards rc where rc.id=c.id)) returning * into r;
 update public.practice_sessions set answer_count=answer_count+1,correct_count=correct_count+a.is_correct::int,total_response_ms=total_response_ms+a.response_ms where id=s.id;
 return to_jsonb(r);
end; $$;

revoke all on function public.practice_queue(uuid,integer),public.practice_command(text,uuid,jsonb),public.commit_fsrs_review(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.practice_queue(uuid,integer),public.practice_command(text,uuid,jsonb) to authenticated;
grant execute on function public.commit_fsrs_review(uuid,jsonb) to service_role;
-- Do not grant service_role DML here: the definer RPC is the only required write surface.
