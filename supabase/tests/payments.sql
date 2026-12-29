-- Run on an empty plain PostgreSQL database after stub.sql and all migrations.
\set ON_ERROR_STOP on
insert into auth.users (id, raw_user_meta_data, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', '{}', 'boss@example.com', now()),
 ('00000000-0000-0000-0000-00000000000b', '{}', 'user@example.com', now()),
 ('00000000-0000-0000-0000-00000000000c', '{}', 'admin@example.com', now()),
 ('00000000-0000-0000-0000-00000000000d', '{}', 'other@example.com', now());
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.denied(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.refused(q text, reason text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> reason then raise; end if; raise notice 'ok: %', label; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
create function pg_temp.id(x text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || x)::uuid $$;
create function pg_temp.login(x text) returns void language sql as $$
  select set_config('request.uid', pg_temp.id(x)::text, false),
    set_config('request.jwt', jsonb_build_object('aal', 'aal2', 'amr', jsonb_build_array(
      jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, false); $$;
select public.bootstrap_super_admin('boss@example.com');
grant usage on schema public to anon, authenticated;
\set boss '00000000-0000-0000-0000-00000000000a'
\set proof '00000000-0000-0000-0000-00000000000b/one.jpg'
\set proof2 '00000000-0000-0000-0000-00000000000b/two.png'

set role authenticated;
select pg_temp.login('b');
select pg_temp.denied('insert into storage.objects (bucket_id, name) values (''qris'', ''x.png'')', 'users cannot upload a QRIS');
select pg_temp.denied('select public.admin_set_plan(''monthly'', 1000, true)', 'users cannot set prices');
select pg_temp.denied('select public.admin_set_qris(''x.png'')', 'users cannot set the QRIS');
insert into storage.objects (bucket_id, name) values ('payment-proofs', :'proof');
select pg_temp.denied('insert into storage.objects (bucket_id, name) values (''payment-proofs'', ''00000000-0000-0000-0000-00000000000d/x.jpg'')', 'no upload into another folder');
select pg_temp.denied('insert into storage.objects (bucket_id, name) values (''payment-proofs'', ''00000000-0000-0000-0000-00000000000b/x.exe'')', 'only image names');
select pg_temp.refused(format('select public.submit_payment(''monthly'', 25000, %L, ''Budi 10:00'')', :'proof'), 'payments_closed', 'closed until a QRIS exists');

select pg_temp.login('a');
insert into storage.objects (bucket_id, name) values ('qris', 'q1.png');
select public.admin_set_qris('q1.png');
select public.admin_set_plan('monthly', 25000, true);
select public.admin_set_plan('lifetime', 500000, true);
select pg_temp.refused('select public.admin_set_plan(''monthly'', 5, true)', 'bad_price', 'silly prices refused');
select public.admin_set_role(pg_temp.id('c'), 'admin', 'helper');

select pg_temp.login('b');
select pg_temp.refused(format('select public.submit_payment(''monthly'', 25000, %L, ''  '')', :'proof'), 'note_required', 'note is mandatory');
select pg_temp.refused('select public.submit_payment(''monthly'', 25000, null, ''Budi 10:00'')', 'proof_required', 'proof is mandatory');
select pg_temp.refused('select public.submit_payment(''monthly'', 25000, ''00000000-0000-0000-0000-00000000000b/missing.jpg'', ''Budi'')', 'proof_required', 'proof must really be uploaded');
select pg_temp.refused(format('select public.submit_payment(''yearly'', 25000, %L, ''Budi'')', :'proof'), 'payments_closed', 'plan without price cannot be bought');
select pg_temp.refused(format('select public.submit_payment(''monthly'', 1, %L, ''Budi'')', :'proof'), 'price_changed', 'amount comes from the database');
select public.submit_payment('monthly', 25000, :'proof', 'Budi, DANA, 10:00');
select pg_temp.check(public.my_premium() -> 'transactions' -> 0 ->> 'status' = 'pending', 'submission is pending');
select pg_temp.check(not (public.my_premium() ->> 'active')::boolean, 'submitting does not activate premium');
select pg_temp.refused(format('select public.submit_payment(''monthly'', 25000, %L, ''again'')', :'proof'), 'already_pending', 'one pending payment at a time');
select pg_temp.denied('update public.premium_transactions set status = ''approved''', 'payer cannot approve');
select pg_temp.denied('select public.admin_review_payment(1, true)', 'payer cannot approve by function');
select pg_temp.denied('select public.admin_payments()', 'payer cannot list payments');
with gone as (delete from storage.objects where bucket_id = 'payment-proofs' returning 1)
select pg_temp.check((select count(*) = 0 from gone), 'payer cannot remove a proof');

select pg_temp.login('d');
select pg_temp.check((select count(*) = 0 from storage.objects where bucket_id = 'payment-proofs'), 'others cannot see the proof');
select pg_temp.refused(format('select public.submit_payment(''monthly'', 25000, %L, ''mine'')', :'proof'), 'proof_required', 'cannot reuse another account''s proof');

select pg_temp.login('c');
select pg_temp.check((select count(*) = 0 from storage.objects where bucket_id = 'payment-proofs'), 'plain admin cannot see proofs');
select pg_temp.denied('select public.admin_review_payment(1, true)', 'plain admin cannot approve');

select pg_temp.login('a');
select pg_temp.check((select count(*) = 1 from storage.objects where bucket_id = 'payment-proofs'), 'super admin sees proofs');
select pg_temp.check(jsonb_array_length(public.admin_payments()) = 1, 'super admin sees the pending payment');
select public.admin_review_payment((public.admin_payments() -> 0 ->> 'id')::bigint, true);
select pg_temp.check((public.admin_premium(pg_temp.id('b')) ->> 'until')::timestamptz between now() + interval '29 days' and now() + interval '31 days', 'approval gives 30 days');
select pg_temp.refused('select public.admin_review_payment((public.admin_payments(''approved'') -> 0 ->> ''id'')::bigint, true)', 'already_reviewed', 'cannot approve twice');

select pg_temp.login('b');
insert into storage.objects (bucket_id, name) values ('payment-proofs', :'proof2');
select public.submit_payment('lifetime', 500000, :'proof2', 'Budi lifetime');
select pg_temp.login('a');
select public.admin_review_payment((public.admin_payments() -> 0 ->> 'id')::bigint, false, 'money not received');
select pg_temp.check(not (public.admin_premium(pg_temp.id('b')) ->> 'lifetime')::boolean, 'rejection grants nothing');
select pg_temp.login('b');
select pg_temp.check(public.my_premium() -> 'transactions' -> 0 ->> 'review_note' = 'money not received', 'payer sees the rejection reason');
insert into storage.objects (bucket_id, name) values ('payment-proofs', '00000000-0000-0000-0000-00000000000b/three.webp');
select public.submit_payment('lifetime', 500000, '00000000-0000-0000-0000-00000000000b/three.webp', 'paid again');
select pg_temp.login('a');
select public.admin_review_payment((public.admin_payments() -> 0 ->> 'id')::bigint, true);
select pg_temp.check((public.admin_premium(pg_temp.id('b')) ->> 'lifetime')::boolean, 'approval gives lifetime');
select pg_temp.check((select count(*) = 2 from public.admin_audit('payment_approved')), 'approvals are audited');
