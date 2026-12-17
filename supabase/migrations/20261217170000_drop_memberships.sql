drop trigger name_orphaned_memberships on public.profiles;
drop function private.name_orphaned_memberships();

drop table public.memberships;

drop function private.limit_open_requests();
drop function private.stamp_membership();

drop type public.membership_status;
drop type public.payment_method;
