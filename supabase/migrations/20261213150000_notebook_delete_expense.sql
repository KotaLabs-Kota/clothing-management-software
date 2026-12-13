-- Applied live as 20261213161143. Do not reapply there.
-- Add expense deletion without changing existing expenses.
begin;
create table notebook_private.deleted_expenses (
 id uuid primary key, owner_id uuid not null references auth.users(id)
);
alter table notebook_private.deleted_expenses enable row level security;
revoke all on notebook_private.deleted_expenses from public,anon,authenticated,service_role;
create function notebook_private.guard_expense_write() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if not public.notebook_shop_open() then raise exception 'Shop access is paused. Contact the administrator.';end if;
 if public.notebook_is_admin() then raise exception 'Administrator inspection is read-only.';end if;
 if tg_op='DELETE' then return old;end if;
 if tg_op='INSERT' then
  perform pg_advisory_xact_lock(hashtextextended(new.id::text,32));
  if exists(select 1 from notebook_private.deleted_expenses where id=new.id) then
   raise exception 'This expense was deleted. Start a new expense.';
  end if;
 end if;
 return new;
end$$;
revoke all on function notebook_private.guard_expense_write() from public,anon,authenticated,service_role;
drop trigger notebook_access_guard on public.expenses;
create trigger notebook_access_guard before insert or update or delete on public.expenses
 for each row execute function notebook_private.guard_expense_write();
create function public.delete_notebook_expense(p_id uuid,p_expected_amount bigint) returns void
language plpgsql security definer set search_path='' as $$
declare e public.expenses; uid uuid=auth.uid();begin
 if uid is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_id is null or p_expected_amount is null or p_expected_amount not between 1 and 999999999 then
  raise exception 'Reopen the expense list before deleting.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,32));
 select * into e from public.expenses where id=p_id and owner_id=uid for update;
 if e.id is null then
  if exists(select 1 from notebook_private.deleted_expenses where id=p_id and owner_id=uid) then return;end if;
  raise exception 'Expense not found. Reopen the expense list.';
 end if;
 if e.amount<>p_expected_amount then raise exception using errcode='40001',message='This expense changed on another device. Reopen it before deleting.';end if;
 insert into notebook_private.deleted_expenses(id,owner_id) values(e.id,uid);
 delete from public.expenses where id=e.id and owner_id=uid;
end$$;
revoke all on function public.delete_notebook_expense(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.delete_notebook_expense(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
