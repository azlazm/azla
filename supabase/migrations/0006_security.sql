-- Rate limit for video tokens. Run once, after 0005.
create table private.token_requests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index token_requests_idx on private.token_requests (user_id, at);

-- Counts only the caller's own requests: at most 20 in 5 minutes.
create function public.allow_video_token() returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtext('token:' || uid::text));
  delete from private.token_requests where user_id = uid and at < now() - interval '5 minutes';
  if (select count(*) from private.token_requests where user_id = uid) >= 20 then return false; end if;
  insert into private.token_requests (user_id) values (uid);
  return true;
end $$;
revoke all on function public.allow_video_token() from public, anon;
grant execute on function public.allow_video_token() to authenticated;
