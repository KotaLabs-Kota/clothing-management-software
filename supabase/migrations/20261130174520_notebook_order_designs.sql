-- Additive private order attachments. No existing images or records are deleted.
begin;
alter table public.orders add column design_ids uuid[] not null default '{}';
create table public.order_designs (
 id uuid primary key, owner_id uuid not null references auth.users(id), customer_id uuid not null,
 order_id uuid, position integer not null default 0 check(position>=0),
 image_key text not null unique check(image_key like owner_id::text||'/'||customer_id::text||'/designs/%'),
 content_type text not null check(content_type in ('image/jpeg','image/png')),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),
 upload_state text not null default 'pending' check(upload_state in ('pending','ready')),
 created_at timestamptz not null default now(),
 foreign key(customer_id,owner_id) references public.customers(id,owner_id),
 foreign key(order_id,customer_id,owner_id) references public.orders(id,customer_id,owner_id)
);
create index on public.order_designs(owner_id,order_id,position);
alter table public.order_designs enable row level security;
create policy owner_order_designs on public.order_designs for select to authenticated
 using(owner_id=(select auth.uid()) and order_id is not null and upload_state='ready');
create policy notebook_active on public.order_designs as restrictive for all to authenticated
 using((select public.notebook_shop_open()) and not (select public.notebook_is_admin()))
 with check((select public.notebook_shop_open()) and not (select public.notebook_is_admin()));
create trigger notebook_access_guard before insert or update or delete on public.order_designs
 for each row execute function notebook_private.guard_write();
revoke all on public.order_designs from public,anon,authenticated,service_role;
grant select on public.order_designs to authenticated;
grant select,insert on public.order_designs to service_role;
grant update(upload_state) on public.order_designs to service_role;

-- Uploads are reserved privately first. Linking all ready attachments and creating
-- the order is one transaction. Retry IDs cannot change the saved manifest.
create function public.save_notebook_order_designs(p_id uuid,p_customer uuid,p_measurement uuid,p_date date,p_instructions text,p_designs uuid[]) returns public.orders
language plpgsql security definer set search_path='' as $$
declare result public.orders; n integer;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 if p_designs is null or array_position(p_designs,null) is not null or cardinality(p_designs)<>(select count(distinct x) from unnest(p_designs) x) then raise exception 'Invalid design selection';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into result from public.orders where id=p_id and owner_id=auth.uid();
 if result.id is not null then
  if result.design_ids is distinct from p_designs then raise exception 'This save request was already used for different designs';end if;
  return public.save_notebook_order(p_id,p_customer,p_measurement,p_date,p_instructions);
 end if;
 -- Stable lock ordering prevents two order saves from claiming the same design.
 perform 1 from public.order_designs where id=any(p_designs) order by id for update;
 select count(*) into n from public.order_designs where id=any(p_designs) and owner_id=auth.uid() and customer_id=p_customer and order_id is null and upload_state='ready';
 if n<>cardinality(p_designs) then raise exception 'Some designs are not ready or belong to another order/customer';end if;
 result=public.save_notebook_order(p_id,p_customer,p_measurement,p_date,p_instructions);
 update public.orders set design_ids=p_designs where id=result.id and owner_id=auth.uid() returning * into result;
 update public.order_designs d set order_id=result.id,position=s.ordinality::integer-1
 from unnest(p_designs) with ordinality s(id,ordinality) where d.id=s.id;
 return result;
end$$;
create function public.notebook_design_access(p_photo uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$declare result public.order_designs; admin boolean;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 admin=public.notebook_is_admin();
 if not admin and not public.notebook_shop_open() then raise exception 'Shop access is paused. Contact the administrator.';end if;
 if p_photo is null then
  if admin then raise exception 'Administrator inspection is read-only.';end if;
  return jsonb_build_object('owner_id',auth.uid());
 end if;
 select * into result from public.order_designs where id=p_photo and upload_state='ready' and order_id is not null and (owner_id=auth.uid() or admin);
 if result.id is null then return null;end if;
 if admin then insert into notebook_private.audit(actor,action,target) values(auth.uid(),'view_design',p_photo::text);end if;
 return jsonb_build_object('owner_id',result.owner_id,'image_key',result.image_key,'content_type',result.content_type);
end$$;
create or replace function public.notebook_admin_records(p_table text,p_page integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$declare result jsonb; n bigint;begin
 if not public.notebook_is_admin() then raise exception 'Administrator access required';end if;
 if p_table is null or p_table not in ('customers','measurements','orders','bills','bill_items','order_designs') or p_page is null or p_page not between 0 and 100000 then raise exception 'Invalid records request';end if;
 execute format('select count(*) from public.%I',p_table) into n;
 execute format('select coalesce(jsonb_agg(to_jsonb(r)-''request_hash''-''content_hash''-''image_key''),''[]''::jsonb) from (select * from public.%I order by created_at desc,id limit 25 offset $1) r',p_table) into result using p_page*25;
 insert into notebook_private.audit(actor,action,target) values(auth.uid(),'inspect',p_table||':page:'||p_page);
 return jsonb_build_object('rows',result,'count',n);
end$$;
revoke all on function public.save_notebook_order_designs(uuid,uuid,uuid,date,text,uuid[]),public.notebook_design_access(uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_notebook_order_designs(uuid,uuid,uuid,date,text,uuid[]),public.notebook_design_access(uuid) to authenticated;
comment on table public.order_designs is 'Private R2 references. Unlinked upload reservations remain for retry; no automatic deletion. Linked order designs are immutable through the API.';
commit;
