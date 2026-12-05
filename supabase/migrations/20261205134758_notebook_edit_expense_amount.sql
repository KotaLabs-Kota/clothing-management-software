-- Amount-only editing. Applied live as 20261205134758. Do not reapply.
-- Existing expense values are not changed by this migration.
begin;
create function public.update_notebook_expense_amount(p_id uuid,p_amount bigint,p_expected_amount bigint)
returns public.expenses language plpgsql security definer set search_path='' as $$
declare result public.expenses; uid uuid=auth.uid();begin
 if uid is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_id is null or p_amount is null or p_amount not between 1 and 999999999
 or p_expected_amount is null or p_expected_amount not between 1 and 999999999 then
 raise exception 'Enter an expense amount greater than zero, up to 9,999,999.99.';end if;
 select * into result from public.expenses where id=p_id and owner_id=uid for update;
 if result.id is null then raise exception 'Expense not found. Reopen the expense list.';end if;
 -- Repeating a successful request (e.g. lost response) is safe. Other stale edits fail.
 if result.amount=p_amount then return result;end if;
 if result.amount<>p_expected_amount then raise exception using errcode='40001',message='This expense changed on another device. Reopen it before editing.';end if;
 update public.expenses set amount=p_amount where id=p_id and owner_id=uid returning * into result;
 return result;
end$$;
revoke all on function public.update_notebook_expense_amount(uuid,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function public.update_notebook_expense_amount(uuid,bigint,bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
