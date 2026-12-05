-- Additive. Applied live as 20261205133030. Do not reapply. Existing records stay unchanged.
begin;
create table public.expenses (
 id uuid primary key,
 owner_id uuid not null references auth.users(id),
 expense_date date not null check(expense_date between '1900-01-01' and '2100-12-31'),
 amount bigint not null check(amount between 1 and 999999999),
 note text not null default '' check(length(note)<=1000),
 created_at timestamptz not null default now()
);
create index on public.expenses(owner_id,expense_date desc,created_at desc);
alter table public.expenses enable row level security;
create policy owner_expenses on public.expenses for select to authenticated using(owner_id=(select auth.uid()));
create policy notebook_active on public.expenses as restrictive for all to authenticated
 using((select public.notebook_shop_open()) and not (select public.notebook_is_admin()))
 with check((select public.notebook_shop_open()) and not (select public.notebook_is_admin()));
create trigger notebook_access_guard before insert or update or delete on public.expenses
 for each row execute function notebook_private.guard_write();
revoke all on public.expenses from public,anon,authenticated,service_role;
grant select on public.expenses to authenticated;

create function public.save_notebook_expense(p_id uuid,p_date date,p_amount bigint,p_note text)
returns public.expenses language plpgsql security definer set search_path='' as $$
declare result public.expenses; uid uuid=auth.uid();begin
 if uid is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_id is null or p_date is null or p_amount is null or p_amount not between 1 and 999999999
 or p_date not between '1900-01-01' and '2100-12-31' or p_note is null or length(trim(p_note))>1000 then
 raise exception 'Enter a valid date, expense amount and optional note (up to 1,000 characters).';end if;
 insert into public.expenses(id,owner_id,expense_date,amount,note)
 values(p_id,uid,p_date,p_amount,trim(p_note)) on conflict(id) do nothing;
 select * into result from public.expenses where id=p_id and owner_id=uid;
 if result.id is null or result.expense_date<>p_date or result.amount<>p_amount or result.note<>trim(p_note) then
 raise exception 'This save request was already used for different details';end if;
 return result;
end$$;

-- Aggregate on the server, never on a paginated list. Invoker + RLS isolates owners.
create function public.notebook_finance(p_month date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare first_day date=date_trunc('month',p_month)::date; next_month date=(first_day+interval '1 month')::date;
 income bigint; spent bigint; months jsonb;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_month is null or p_month not between '1900-01-01' and '2100-12-31' then raise exception 'Choose a valid month';end if;
 select coalesce(sum(total_amount),0) into income from public.bills where bill_date>=first_day and bill_date<next_month;
 select coalesce(sum(amount),0) into spent from public.expenses where expense_date>=first_day and expense_date<next_month;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.month desc),'[]'::jsonb) into months from (
  select to_char(expense_date,'YYYY-MM') as month,sum(amount) as amount
  from public.expenses group by to_char(expense_date,'YYYY-MM')
 ) m;
 return jsonb_build_object('income',income,'expenses',spent,'profit',income-spent,'months',months);
end$$;
revoke all on function public.save_notebook_expense(uuid,date,bigint,text),public.notebook_finance(date) from public,anon,authenticated,service_role;
grant execute on function public.save_notebook_expense(uuid,date,bigint,text),public.notebook_finance(date) to authenticated;
notify pgrst, 'reload schema';
commit;
