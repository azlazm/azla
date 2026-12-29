-- The server reads the public price list and limits. Projects that do not grant new tables
-- automatically need this. Safe to run again. Run after 0011.
grant select on public.premium_plans, public.meeting_capacity_policies to service_role;
