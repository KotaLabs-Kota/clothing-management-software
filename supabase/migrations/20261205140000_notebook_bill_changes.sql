-- Pending deployment. Latest-only bill edits/deletion; no existing bill values change.
begin;
-- The legacy general guard returns NEW, which suppresses DELETE rows. Preserve
-- the same access checks, returning OLD on DELETE for these two bill tables only.
create function notebook_private.guard_bill_write() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if not public.notebook_shop_open() then raise exception 'Shop access is paused. Contact the administrator.';end if;
 if public.notebook_is_admin() then raise exception 'Administrator inspection is read-only.';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end$$;
revoke all on function notebook_private.guard_bill_write() from public,anon,authenticated,service_role;
drop trigger notebook_access_guard on public.bills;
drop trigger notebook_access_guard on public.bill_items;
create trigger notebook_access_guard before insert or update or delete on public.bills for each row execute function notebook_private.guard_bill_write();
create trigger notebook_access_guard before insert or update or delete on public.bill_items for each row execute function notebook_private.guard_bill_write();
alter table public.bill_items add column position integer not null default 0 check(position>=0);
alter table public.bills add column revision bigint not null default 1;
alter table public.bills add column last_change_id uuid;
alter table public.bills add column last_change_hash text;
-- IDs only, not old bill contents. Prevent delayed create retries resurrecting deleted bills.
create table notebook_private.deleted_bills (
 id uuid primary key, owner_id uuid not null references auth.users(id)
);
alter table notebook_private.deleted_bills enable row level security;
revoke all on notebook_private.deleted_bills from public,anon,authenticated,service_role;
create function notebook_private.guard_deleted_bill() returns trigger
language plpgsql security definer set search_path='' as $$begin
 perform pg_advisory_xact_lock(hashtextextended(new.id::text,31));
 if exists(select 1 from notebook_private.deleted_bills where id=new.id) then
  raise exception 'This bill was deleted. Start a new bill.';
 end if;
 return new;
end$$;
revoke all on function notebook_private.guard_deleted_bill() from public,anon,authenticated,service_role;
create trigger notebook_bill_deleted_guard before insert on public.bills
for each row execute function notebook_private.guard_deleted_bill();

create function public.update_notebook_bill(p_id uuid,p_expected_revision bigint,p_change uuid,p_date date,p_items jsonb,p_discount bigint,p_advance bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare b public.bills; item jsonb; total bigint=0; item_position integer=0; fingerprint text;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_change is null or p_expected_revision is null or p_expected_revision<1 then raise exception 'Reopen this bill before editing.';end if;
 if p_date is null or p_date not between '1900-01-01' and '2100-12-31' then raise exception 'Choose a valid bill date';end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Add between 1 and 10 work items';end if;
 if jsonb_array_length(p_items) not between 1 and 10 then raise exception 'Add between 1 and 10 work items';end if;
 for item in select * from jsonb_array_elements(p_items) loop
  if length(trim(item->>'description')) not between 1 and 300 or item->>'description' is null or jsonb_typeof(item->'amount') is distinct from 'number' or (item->>'amount')!~'^[0-9]+$' or (item->>'amount')::bigint not between 0 and 999999999 then raise exception 'Invalid work item';end if;
  total=total+(item->>'amount')::bigint;
 end loop;
 if p_discount is null or p_advance is null or p_discount not between 0 and total or p_advance not between 0 and total-p_discount then raise exception 'Check discount and advance amounts';end if;
 fingerprint=md5(jsonb_build_array(p_date,p_items,p_discount,p_advance)::text);
 select * into b from public.bills where id=p_id and owner_id=auth.uid() for update;
 if b.id is null then raise exception 'Bill not found. Close and reopen the bill list.';end if;
 if b.last_change_id=p_change then
  if b.last_change_hash is distinct from fingerprint then raise exception 'Retry with the same details or reopen this bill.';end if;
 else
  if b.revision<>p_expected_revision then raise exception using errcode='40001',message='This bill changed on another device. Close and reopen it before editing.';end if;
  update public.bills set bill_date=p_date,subtotal=total,discount=p_discount,advance_amount=p_advance,
   revision=revision+1,last_change_id=p_change,last_change_hash=fingerprint where id=b.id returning * into b;
  delete from public.bill_items where bill_id=b.id and owner_id=auth.uid();
  for item in select * from jsonb_array_elements(p_items) loop
   insert into public.bill_items(owner_id,bill_id,description,amount,position) values(auth.uid(),b.id,trim(item->>'description'),(item->>'amount')::bigint,item_position);
   item_position=item_position+1;
  end loop;
 end if;
 return (to_jsonb(b)-'request_hash'-'last_change_hash')||jsonb_build_object('bill_items',(select jsonb_agg(to_jsonb(i) order by i.position,i.created_at,i.id) from public.bill_items i where bill_id=b.id and owner_id=auth.uid()));
end$$;

create function public.delete_notebook_bill(p_id uuid,p_expected_revision bigint) returns void
language plpgsql security definer set search_path='' as $$declare b public.bills;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,31));
 select * into b from public.bills where id=p_id and owner_id=auth.uid() for update;
 if b.id is null then
  if exists(select 1 from notebook_private.deleted_bills where id=p_id and owner_id=auth.uid()) then return;end if;
  raise exception 'Bill not found. Close and reopen the bill list.';
 end if;
 if p_expected_revision is null or b.revision<>p_expected_revision then raise exception using errcode='40001',message='This bill changed on another device. Close and reopen it before deleting.';end if;
 insert into notebook_private.deleted_bills(id,owner_id) values(b.id,auth.uid());
 delete from public.bill_items where bill_id=b.id and owner_id=auth.uid();
 delete from public.bills where id=b.id and owner_id=auth.uid();
end$$;
revoke all on function public.update_notebook_bill(uuid,bigint,uuid,date,jsonb,bigint,bigint),public.delete_notebook_bill(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.update_notebook_bill(uuid,bigint,uuid,date,jsonb,bigint,bigint),public.delete_notebook_bill(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
