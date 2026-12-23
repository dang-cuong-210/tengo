-- A memorized-only update must not invalidate the FSRS content revision.
create or replace function public.preserve_knowledge_content_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.memorized_at is distinct from old.memorized_at
    and new.title is not distinct from old.title
    and new.meaning is not distinct from old.meaning
    and new.notes is not distinct from old.notes
    and new.attributes is not distinct from old.attributes
    and new.kind is not distinct from old.kind
    and new.deleted_at is not distinct from old.deleted_at
    and new.user_id is not distinct from old.user_id
    and new.language_id is not distinct from old.language_id
  then
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
-- PostgreSQL runs same-kind triggers alphabetically, after touch_updated.
create trigger zz_preserve_knowledge_content_revision
before update on public.knowledge_items
for each row execute function public.preserve_knowledge_content_revision();

-- Exclude remembered cards before ranking/limiting, without changing cards or logs.
CREATE OR REPLACE FUNCTION public.practice_queue(p_language_id uuid, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 where c.user_id=auth.uid() and c.language_id=p_language_id and not c.suspended and k.deleted_at is null and k.memorized_at is null and c.content_revision=k.updated_at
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
 where c.user_id=auth.uid() and c.language_id=p_language_id and k.deleted_at is null and k.memorized_at is null and c.content_revision<>k.updated_at));
end; $function$;
