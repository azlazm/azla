-- OPTIONAL, run once after 0020. Accounts suspended or banned BEFORE this update were also
-- blocked from signing in, so they cannot reach the appeal form. This lifts only that sign-in
-- block. Their restriction stays in place: they can read the reason and appeal, nothing else.
update auth.users set banned_until = null
where id in (select user_id from public.account_status where state in ('suspended', 'banned'));
