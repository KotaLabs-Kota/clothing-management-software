-- ADDITIVE migration. Does not read, modify or delete legacy Firebase/IndexedDB data.
-- First inspect public schema. Existing tables with these names cause a full rollback,
-- rather than silently changing a live schema. Apply once in Supabase SQL Editor.
begin;
create sequence public.notebook_customer_code;
create sequence public.notebook_order_number;
create sequence public.notebook_bill_number;
create table public.customers (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id),
 customer_code text not null default ('KL-' || lpad(nextval('public.notebook_customer_code')::text,8,'0')) unique,
 name text not null check(length(trim(name)) between 1 and 120), phone text not null check(phone ~ '^[6-9][0-9]{9}$'),
 address text not null default '' check(length(address)<=500), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 unique(owner_id,phone),unique(id,owner_id)
);
create table public.measurements (
 id uuid primary key, owner_id uuid not null references auth.users(id), customer_id uuid not null,
 image_key text not null unique check(image_key like owner_id::text||'/'||customer_id::text||'/%'),
 measurement_date date not null check(measurement_date between '1900-01-01' and '2100-12-31'), notes text not null default '' check(length(notes)<=2000),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'), upload_state text not null default 'pending' check(upload_state in ('pending','ready')),
 created_at timestamptz not null default now(), unique(id,owner_id),unique(id,customer_id,owner_id),unique(owner_id,customer_id,content_hash),
 foreign key(customer_id,owner_id) references public.customers(id,owner_id)
);
create table public.orders (
 id uuid primary key, owner_id uuid not null references auth.users(id), customer_id uuid not null, measurement_id uuid not null,
 order_number text not null default ('ORD-'||lpad(nextval('public.notebook_order_number')::text,10,'0')) unique,
 order_date date not null check(order_date between '1900-01-01' and '2100-12-31'), instructions text not null default '' check(length(instructions)<=4000), status text not null default 'Recorded' check(status='Recorded'),
 created_at timestamptz not null default now(), unique(id,customer_id,owner_id),
 foreign key(customer_id,owner_id) references public.customers(id,owner_id), foreign key(measurement_id,customer_id,owner_id) references public.measurements(id,customer_id,owner_id)
);
-- All monetary values are integer paise. No floating-point money calculations.
create table public.bills (
 id uuid primary key, owner_id uuid not null references auth.users(id), customer_id uuid not null, order_id uuid,
 bill_number text not null default ('BILL-'||lpad(nextval('public.notebook_bill_number')::text,10,'0')) unique,
 bill_date date not null check(bill_date between '1900-01-01' and '2100-12-31'), subtotal bigint not null check(subtotal>=0), discount bigint not null check(discount between 0 and subtotal),
 total_amount bigint generated always as (subtotal-discount) stored,
 advance_amount bigint not null check(advance_amount between 0 and subtotal-discount), balance_amount bigint generated always as (subtotal-discount-advance_amount) stored,
 request_hash text not null, created_at timestamptz not null default now(), unique(id,owner_id),
 foreign key(customer_id,owner_id) references public.customers(id,owner_id),foreign key(order_id,customer_id,owner_id) references public.orders(id,customer_id,owner_id)
);
create table public.bill_items (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id), bill_id uuid not null,
 description text not null check(length(trim(description)) between 1 and 300), amount bigint not null check(amount between 0 and 999999999),
 created_at timestamptz not null default now(), foreign key(bill_id,owner_id) references public.bills(id,owner_id)
);
create index on public.customers(owner_id,created_at desc);create index on public.customers(owner_id,lower(name));
create index on public.measurements(owner_id,customer_id,created_at desc);create index on public.measurements(owner_id,upload_state,created_at);
create index on public.orders(owner_id,customer_id,created_at desc);create index on public.orders(owner_id,order_date);
create index on public.bills(owner_id,customer_id,created_at desc);create index on public.bills(owner_id,bill_date);create index on public.bills(order_id);
create index on public.bill_items(owner_id,bill_id);
create function public.notebook_touch_customer() returns trigger language plpgsql set search_path='' as $$begin new.updated_at=now();return new;end$$;
create trigger notebook_touch before update on public.customers for each row execute function public.notebook_touch_customer();
alter table public.customers enable row level security;alter table public.measurements enable row level security;alter table public.orders enable row level security;alter table public.bills enable row level security;alter table public.bill_items enable row level security;
create policy owner_customers on public.customers for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy owner_measurements on public.measurements for select to authenticated using(owner_id=(select auth.uid()));
create policy owner_orders on public.orders for select to authenticated using(owner_id=(select auth.uid()));
create policy owner_bills on public.bills for select to authenticated using(owner_id=(select auth.uid()));
create policy owner_bill_items on public.bill_items for select to authenticated using(owner_id=(select auth.uid()));
-- Explicit grants work even when automatic API grants are disabled in Supabase.
-- The photo Worker uses service_role (BYPASSRLS), so restrict its table capabilities here
-- as well as checking authenticated owner/customer IDs in the Worker itself.
grant usage on schema public to authenticated,service_role;
revoke all on public.customers,public.measurements,public.orders,public.bills,public.bill_items from public,anon,authenticated,service_role;
grant select on public.customers,public.measurements to service_role;
grant insert on public.measurements to service_role;
grant update(upload_state) on public.measurements to service_role;
revoke all on sequence public.notebook_customer_code,public.notebook_order_number,public.notebook_bill_number from public,anon,authenticated,service_role;
grant select on public.customers,public.measurements,public.orders,public.bills,public.bill_items to authenticated;
grant insert(name,phone,address) on public.customers to authenticated;grant update(name,phone,address,deleted_at) on public.customers to authenticated;
grant usage on sequence public.notebook_customer_code to authenticated;
create function public.save_notebook_order(p_id uuid,p_customer uuid,p_measurement uuid,p_date date,p_instructions text) returns public.orders
language plpgsql security definer set search_path='' as $$
declare result public.orders; uid uuid=auth.uid();begin
 if uid is null then raise exception 'Sign in required';end if;
 if length(p_instructions)>4000 then raise exception 'Instructions too long';end if;
 if not exists(select 1 from public.customers where id=p_customer and owner_id=uid and deleted_at is null) then raise exception 'Customer not available';end if;
 if not exists(select 1 from public.measurements where id=p_measurement and owner_id=uid and customer_id=p_customer and upload_state='ready') then raise exception 'Choose a saved photograph for this customer';end if;
 insert into public.orders(id,owner_id,customer_id,measurement_id,order_date,instructions) values(p_id,uid,p_customer,p_measurement,p_date,trim(p_instructions)) on conflict(id) do nothing;
 select * into result from public.orders where id=p_id and owner_id=uid;
 if result.id is null or result.customer_id<>p_customer or result.measurement_id<>p_measurement or result.order_date<>p_date or result.instructions<>trim(p_instructions) then raise exception 'This save request was already used for different details';end if;
 return result;end$$;
create function public.save_notebook_bill(p_id uuid,p_customer uuid,p_order uuid,p_date date,p_items jsonb,p_discount bigint,p_advance bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result public.bills; uid uuid=auth.uid(); item jsonb; total bigint=0; request text;begin
 if uid is null then raise exception 'Sign in required';end if;
 if not exists(select 1 from public.customers where id=p_customer and owner_id=uid and deleted_at is null) then raise exception 'Customer not available';end if;
 if p_order is not null and not exists(select 1 from public.orders where id=p_order and customer_id=p_customer and owner_id=uid) then raise exception 'Order belongs to another customer';end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Add between 1 and 50 work items';end if;
 for item in select * from jsonb_array_elements(p_items) loop
  if length(trim(item->>'description')) not between 1 and 300 or item->>'description' is null or jsonb_typeof(item->'amount') is distinct from 'number' or (item->>'amount')!~'^[0-9]+$' or (item->>'amount')::bigint not between 0 and 999999999 then raise exception 'Invalid work item';end if;
  total=total+(item->>'amount')::bigint;
 end loop;
 if p_discount is null or p_advance is null or p_discount not between 0 and total or p_advance not between 0 and total-p_discount then raise exception 'Check discount and advance amounts';end if;
 request=md5(jsonb_build_array(p_customer,p_order,p_date,p_items,p_discount,p_advance)::text);
 insert into public.bills(id,owner_id,customer_id,order_id,bill_date,subtotal,discount,advance_amount,request_hash) values(p_id,uid,p_customer,p_order,p_date,total,p_discount,p_advance,request) on conflict(id) do nothing returning * into result;
 if result.id is not null then
  for item in select * from jsonb_array_elements(p_items) loop insert into public.bill_items(owner_id,bill_id,description,amount) values(uid,p_id,trim(item->>'description'),(item->>'amount')::bigint);end loop;
 else select * into result from public.bills where id=p_id and owner_id=uid;end if;
 if result.id is null or result.request_hash<>request then raise exception 'This save request was already used for different details';end if;
 return to_jsonb(result)||jsonb_build_object('bill_items',(select jsonb_agg(to_jsonb(i) order by i.created_at,i.id) from public.bill_items i where bill_id=p_id and owner_id=uid));end$$;
revoke all on function public.save_notebook_order(uuid,uuid,uuid,date,text), public.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) from public,anon;
grant execute on function public.save_notebook_order(uuid,uuid,uuid,date,text),public.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) to authenticated;
comment on table public.measurements is 'References only. Private images are in R2. Pending upload reservations can be retried with same UUID. No automatic deletion.';
commit;
