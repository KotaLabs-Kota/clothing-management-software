begin;
-- Preserve all existing bills, including any historical duplicates. Serialize
-- new linked bills on their parent order so two devices cannot bill it twice.
create function public.notebook_prevent_duplicate_order_bill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.order_id is not null then
    perform 1 from public.orders
      where id = new.order_id and owner_id = new.owner_id and customer_id = new.customer_id
      for update;
    if exists(select 1 from public.bills where order_id = new.order_id
      and owner_id = new.owner_id and id <> new.id) then
      raise exception using errcode = '23505', message = 'This order already has a bill. Open its saved bill.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.notebook_prevent_duplicate_order_bill() from public, anon, authenticated;
create trigger notebook_one_bill_per_order before insert on public.bills
for each row execute function public.notebook_prevent_duplicate_order_bill();
commit;
