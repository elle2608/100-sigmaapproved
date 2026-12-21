create table if not public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  answer_length text not null default 'normal',
  explanation_level text not null default 'standard',
  examples_ratio text not null default 'balanced',
  adaptive_difficulty boolean not null default true,
  grade text,
  state text,
  subjects text[] not null default '{}',
  reminders boolean not null default true,
  notifications boolean not null default true,
  gamification boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

drop policy if exists "users manage own preferences" on public.user_preferences;
create policy "users manage own preferences"
  on public.user_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not public.user_rewards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp integer not null default 0,
  level integer not null default 1,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.user_rewards enable row level security;

drop policy if exists "users read own rewards" on public.user_rewards;
create policy "users read own rewards"
  on public.user_rewards for select
  using (auth.uid() = user_id);

create table if not public.reward_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity text not null,
  idempotency_key text not null,
  xp integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

alter table public.reward_events enable row level security;

drop policy if exists "users read own reward events" on public.reward_events;
create policy "users read own reward events"
  on public.reward_events for select
  using (auth.uid() = user_id);

create or replace function public.apply_reward(p_activity text, p_idempotency_key text)
returns table(xp integer, level integer, awarded integer)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  awarded_xp integer;
  total_xp integer;
  new_level integer;
begin
  if uid is null then
    raise exception 'authentication required';
  end if;

  awarded_xp := case p_activity
    when 'quiz_completed' then 20
    when 'study_note_created' then 15
    when 'learning_unit_completed' then 10
    when 'difficult_topic_mastered' then 25
    when 'exam_completed' then 40
    when 'learning_goal_reached' then 30
    else 0
  end;

  if awarded_xp = 0 then
    raise exception 'unknown reward activity';
  end if;

  if exists (
    select 1 from public.reward_events
    where user_id = uid and idempotency_key = p_idempotency_key
  ) then
    select r.xp, r.level into total_xp, new_level
    from public.user_rewards r where r.user_id = uid;
    xp := coalesce(total_xp, 0);
    level := coalesce(new_level, 1);
    awarded := 0;
    return next;
    return;
  end;

  insert into public.reward_events (user_id, activity, idempotency_key, xp)
  values (uid, p_activity, p_idempotency_key, awarded_xp);

  insert into public.user_rewards (user_id, xp, level)
  values (uid, awarded_xp, 1)
  on conflict (user_id) do update
    set xp = public.user_rewards.xp + awarded_xp,
        updated_at = now();

  select r.xp, r.level into total_xp, new_level
  from public.user_rewards r where r.user_id = uid;

  new_level := 1 + greatest(0, floor(sqrt(total_xp / 100.0))::integer);
  update public.user_rewards
    set level = new_level, updated_at = now()
  where user_id = uid;

  select r.xp, r.level into total_xp, new_level
  from public.user_rewards r where r.user_id = uid;

  xp := total_xp;
  level := new_level;
  awarded := awarded_xp;
  return next;
end;
$$;

grant execute on function public.apply_reward(text, text) to authenticated;
