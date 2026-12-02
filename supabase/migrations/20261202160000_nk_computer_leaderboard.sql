create table public.nk_computer_wins (
  game_id uuid primary key,
  user_id uuid not null references public.nsg_player_profiles(user_id) on delete cascade,
  level text not null check (level in ('beginner', 'amateur', 'master'))
);
alter table public.nk_computer_wins enable row level security;
revoke all on public.nk_computer_wins from public, anon, authenticated;

create function public.nk_record_computer_win(p_game_id uuid, p_result jsonb, p_level text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  player_id uuid := auth.uid();
  recorded_user uuid;
begin
  if not exists (
    select 1 from auth.users u join public.nsg_player_profiles p on p.user_id = u.id
    where u.id = player_id and u.email_confirmed_at is not null and not u.is_anonymous
  ) then
    return false;
  end if;

  if p_level is null or p_level not in ('beginner', 'amateur', 'master')
    or p_result->>'phase' is distinct from 'complete'
    or p_result->>'winnerId' is null
    or p_result->>'winnerId' is distinct from p_result->>'humanId'
    or p_result->>'computerOpponents' is distinct from 'true' then
    return false;
  end if;

  insert into public.nk_computer_wins(game_id, user_id, level)
  values (p_game_id, player_id, p_level)
  on conflict (game_id) do nothing;
  select user_id into recorded_user from public.nk_computer_wins where game_id = p_game_id;
  return coalesce(recorded_user = player_id, false);
end;
$$;
revoke all on function public.nk_record_computer_win(uuid,jsonb,text) from public, anon;
grant execute on function public.nk_record_computer_win(uuid,jsonb,text) to authenticated;

create function public.nk_computer_leaderboard(p_level text)
returns table (rank bigint, name text, wins bigint)
language sql stable security definer set search_path = '' as $$
  with totals as (select user_id, count(*) wins from public.nk_computer_wins where level = p_level group by user_id)
  select rank() over (order by totals.wins desc), profile.display_name, totals.wins
  from totals join public.nsg_player_profiles profile using (user_id)
  order by totals.wins desc, profile.display_name, user_id limit 50
$$;
revoke all on function public.nk_computer_leaderboard(text) from public;
grant execute on function public.nk_computer_leaderboard(text) to anon, authenticated;
notify pgrst, 'reload schema';
