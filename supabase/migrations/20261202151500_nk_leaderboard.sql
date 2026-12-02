create table public.nk_ranked_wins (
  room_code text not null,
  room_created_at timestamptz not null,
  revision integer not null,
  user_id uuid not null references public.nsg_player_profiles(user_id) on delete cascade,
  level text not null check (level in ('beginner','amateur','master')),
  primary key (room_code, room_created_at, revision)
);
alter table public.nk_ranked_wins enable row level security;
revoke all on public.nk_ranked_wins from public, anon, authenticated;
grant insert on public.nk_ranked_wins to service_role;

create function public.nk_record_ranked_win() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.nk_ranked_wins(room_code, room_created_at, revision, user_id, level)
  select new.code, new.created_at, new.revision, seat.user_id, new.level
  from public.nk_multiplayer_players seat
  join public.nsg_player_profiles profile on profile.user_id = seat.user_id
  where seat.room_code = new.code and seat.controller = 'human'
    and seat.user_id::text = new.game_state->>'winnerId'
    and new.level in ('beginner','amateur','master')
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.nk_record_ranked_win() from public, anon, authenticated;
create trigger nk_record_ranked_win after update of game_state on public.nk_multiplayer_rooms
for each row when (
  new.game_state->>'winnerId' is not null and old.game_state->>'winnerId' is null
)
execute function public.nk_record_ranked_win();

create function public.nk_leaderboard(p_level text)
returns table (rank bigint, name text, wins bigint)
language sql stable security definer set search_path = '' as $$
  with totals as (
    select user_id, count(*) wins from public.nk_ranked_wins
    where level = p_level group by user_id
  )
  select rank() over (order by totals.wins desc), profile.display_name, totals.wins
  from totals join public.nsg_player_profiles profile using (user_id)
  order by totals.wins desc, profile.display_name, user_id limit 50
$$;
revoke all on function public.nk_leaderboard(text) from public;
grant execute on function public.nk_leaderboard(text) to anon, authenticated;
notify pgrst, 'reload schema';
