-- Audit of the finished schema. Run after stub.sql and all migrations.
\set ON_ERROR_STOP on
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;

select pg_temp.check(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 'every public table has row level security');
select pg_temp.check(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
    and has_table_privilege('anon', c.oid, 'select, insert, update, delete')), 'signed-out visitors have no table access');
select pg_temp.check(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prorettype <> 'trigger'::regtype
    and has_schema_privilege('anon', n.oid, 'usage') and has_function_privilege('anon', p.oid, 'execute')
    -- The one exception: the public maintenance notice (the switch and its announcement only).
    and p.oid::regprocedure::text <> 'maintenance_status()'), 'signed-out visitors can call no other function');
select pg_temp.check(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(p.proconfig::text like '%search_path=%', false)), 'every security definer function pins search_path');

insert into auth.users values ('00000000-0000-0000-0000-00000000000a', '{"display_name":"Host"}');
set role authenticated;
select set_config('request.uid', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.check((select bool_and(public.allow_video_token()) from generate_series(1, 20)), '20 token requests allowed');
select pg_temp.check(not public.allow_video_token(), '21st request refused');
