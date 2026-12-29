-- Manual QRIS payments with proof, verified by a Super Admin. Run once, after 0009.

-- Plans: lifetime has no duration; prices are whole rupiah.
alter table public.premium_plans alter column duration_days drop not null;
insert into public.premium_plans (id, duration_days) values ('lifetime', null);
comment on column public.premium_plans.price_minor is 'Whole rupiah (IDR). Null until a price is set.';

alter table public.premium_transactions drop constraint premium_transactions_status_check;
alter table public.premium_transactions
  add constraint premium_transactions_status_check check (status in ('pending', 'approved', 'rejected', 'paid', 'failed', 'refunded')),
  add column duration_days int,
  add column payer_note text,
  add column proof_path text unique,
  add column reviewed_by uuid,
  add column reviewed_at timestamptz,
  add column review_note text,
  add constraint manual_needs_proof check (provider <> 'qris_manual'
    or (proof_path is not null and char_length(btrim(coalesce(payer_note, ''))) >= 3));
create unique index one_pending_payment on public.premium_transactions (user_id) where status = 'pending';

create table public.payment_settings (
  id boolean primary key default true check (id),
  qris_path text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.payment_settings (id) values (true);
alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from anon, authenticated;
grant select on public.payment_settings to authenticated;
create policy payment_settings_read on public.payment_settings for select to authenticated using (true);

-- Super Admin with a recent two-factor check.
create function private.require_super() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if public.my_admin_role() <> 'super_admin' then raise insufficient_privilege; end if;
end $$;
create function private.is_super_session() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return true;
exception when insufficient_privilege then return false;
end $$;
-- Caps how many proof files one account can store.
create function private.proof_room(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from storage.objects where bucket_id = 'payment-proofs' and name like uid::text || '/%') < 20
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('qris', 'qris', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
 ('payment-proofs', 'payment-proofs', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']);

create policy qris_admin_select on storage.objects for select to authenticated using (bucket_id = 'qris' and private.is_super_session());
create policy qris_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'qris' and private.is_super_session());
create policy qris_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'qris' and private.is_super_session());

-- Payers add files to their own folder only; no changing or removing afterwards.
create policy proofs_select on storage.objects for select to authenticated using (
  bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_super_session()));
create policy proofs_insert_own on storage.objects for insert to authenticated with check (
  bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '\.(jpg|png|webp)$' and not private.is_blocked((select auth.uid())) and private.proof_room((select auth.uid())));

create function public.admin_set_plan(p_plan text, p_price bigint, p_active boolean, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if p_price is not null and p_price not between 1000 and 100000000 then raise exception 'bad_price'; end if;
  update public.premium_plans set price_minor = p_price, is_active = coalesce(p_active, true) where id = p_plan;
  if not found then raise exception 'not_found'; end if;
  perform public.record_admin_event(auth.uid(), 'plan_updated', p_plan, 'success', p_ip, p_request,
    coalesce(p_price::text, 'no price') || case when p_active then '' else ' (hidden)' end);
end $$;

create function public.admin_set_qris(p_path text, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_super();
  if not exists (select 1 from storage.objects where bucket_id = 'qris' and name = p_path) then raise exception 'not_found'; end if;
  update public.payment_settings set qris_path = p_path, updated_at = now(), updated_by = auth.uid() where id;
  perform public.record_admin_event(auth.uid(), 'qris_updated', p_path, 'success', p_ip, p_request);
end $$;

create function public.submit_payment(p_plan text, p_amount bigint, p_proof text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); plan public.premium_plans; note_text text := left(btrim(coalesce(p_note, '')), 500);
begin
  if uid is null or private.is_blocked(uid) then raise insufficient_privilege; end if;
  if char_length(note_text) < 3 then raise exception 'note_required'; end if;
  if p_proof is null or (storage.foldername(p_proof))[1] is distinct from uid::text
     or not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_proof) then
    raise exception 'proof_required';
  end if;
  perform pg_advisory_xact_lock(hashtext('premium:' || uid::text));
  if not exists (select 1 from public.payment_settings where qris_path is not null) then raise exception 'payments_closed'; end if;
  select * into plan from public.premium_plans where id = p_plan and is_active and price_minor is not null;
  if plan.id is null then raise exception 'payments_closed'; end if;
  if p_amount is distinct from plan.price_minor then raise exception 'price_changed'; end if;
  if exists (select 1 from public.premium_entitlements where user_id = uid and revoked_at is null and ends_at is null) then
    raise exception 'already_lifetime';
  end if;
  if exists (select 1 from public.premium_transactions where user_id = uid and status = 'pending') then raise exception 'already_pending'; end if;
  if (select count(*) from public.premium_transactions where user_id = uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limited';
  end if;
  if exists (select 1 from public.premium_transactions where proof_path = p_proof) then raise exception 'proof_required'; end if;
  insert into public.premium_transactions (user_id, plan_id, duration_days, amount_minor, currency, status, provider, provider_ref, proof_path, payer_note)
  values (uid, plan.id, plan.duration_days, plan.price_minor, plan.currency, 'pending', 'qris_manual', p_proof, p_proof, note_text);
end $$;

-- One piece of logic for granting, used by manual grants and by approved payments. Callers check permission.
create function private.grant_premium(p_user uuid, p_days int, p_until timestamptz, p_source text, p_note text, p_actor uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare begins timestamptz := now(); ends timestamptz := p_until;
begin
  if private.is_blocked(p_user) then raise exception 'not_active'; end if;
  perform pg_advisory_xact_lock(hashtext('premium:' || p_user::text));
  if exists (select 1 from public.premium_entitlements where user_id = p_user and revoked_at is null and ends_at is null) then
    raise exception 'already_lifetime';
  end if;
  if p_days is not null then
    -- Added after any time already granted.
    select greatest(now(), coalesce(max(e.ends_at), now())) into begins from public.premium_entitlements e where e.user_id = p_user and e.revoked_at is null;
    ends := begins + make_interval(days => p_days);
  end if;
  insert into public.premium_entitlements (user_id, starts_at, ends_at, source, note, granted_by)
  values (p_user, begins, ends, p_source, p_note, p_actor);
  return ends;
end $$;

create or replace function public.admin_grant_premium(p_user uuid, p_note text, p_days int default null, p_until timestamptz default null,
  p_lifetime boolean default false, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare note_text text := left(btrim(coalesce(p_note, '')), 500); mail text; ends timestamptz;
begin
  perform private.require_super();
  select email into mail from auth.users where id = p_user;
  if mail is null then raise exception 'not_found'; end if;
  if char_length(note_text) < 3 then raise exception 'reason_required'; end if;
  if (p_days is not null)::int + (p_until is not null)::int + coalesce(p_lifetime, false)::int <> 1
     or p_days not between 1 and 3660 then raise exception 'bad_period'; end if;
  if p_until <= now() then raise exception 'past_time'; end if;
  ends := private.grant_premium(p_user, p_days, p_until, 'admin', note_text, auth.uid());
  perform public.record_admin_event(auth.uid(), 'premium_granted', mail, 'success', p_ip, p_request,
    coalesce('until ' || ends::text, 'lifetime') || ': ' || note_text);
end $$;

create function public.admin_review_payment(p_id bigint, p_approve boolean, p_note text default null, p_ip text default null, p_request text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.premium_transactions; mail text; note_text text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  perform private.require_super();
  select * into t from public.premium_transactions where id = p_id for update;
  if t.id is null or p_approve is null then raise exception 'not_found'; end if;
  if t.status <> 'pending' then raise exception 'already_reviewed'; end if;
  select email into mail from auth.users where id = t.user_id;
  if p_approve then
    if mail is null then raise exception 'not_found'; end if;
    perform private.grant_premium(t.user_id, t.duration_days, null, 'payment', 'QRIS #' || t.id, auth.uid());
  end if;
  update public.premium_transactions set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = note_text where id = t.id;
  perform public.record_admin_event(auth.uid(), case when p_approve then 'payment_approved' else 'payment_rejected' end,
    coalesce(mail, t.user_id::text), 'success', p_ip, p_request, '#' || t.id || ' ' || t.plan_id || ' ' || t.amount_minor || coalesce(': ' || note_text, ''));
end $$;

create function public.admin_payments(p_status text default 'pending') returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_super();
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
    select t.id, t.user_id, u.email, p.display_name, t.plan_id, t.amount_minor, t.currency, t.status, t.payer_note, t.proof_path, t.review_note, t.created_at
    from public.premium_transactions t
    left join auth.users u on u.id = t.user_id left join public.profiles p on p.id = t.user_id
    where p_status is null or t.status = p_status order by t.id desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.my_premium() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  return private.premium_summary(uid) || jsonb_build_object(
    'entitlements', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'starts_at', starts_at, 'ends_at', ends_at, 'source', source, 'revoked_at', revoked_at) order by id desc)
      from public.premium_entitlements where user_id = uid), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'plan_id', plan_id, 'amount_minor', amount_minor,
        'currency', currency, 'status', status, 'payer_note', payer_note, 'review_note', review_note) order by id desc)
      from public.premium_transactions where user_id = uid), '[]'::jsonb));
end $$;

revoke all on function private.require_super(), private.is_super_session(), private.proof_room(uuid),
  private.grant_premium(uuid, int, timestamptz, text, text, uuid) from public;
grant execute on function private.is_super_session(), private.proof_room(uuid) to authenticated;
do $$
declare f text;
begin
  foreach f in array array['admin_set_plan(text,bigint,boolean,text,text)', 'admin_set_qris(text,text,text)',
    'submit_payment(text,bigint,text,text)', 'admin_review_payment(bigint,boolean,text,text,text)', 'admin_payments(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
