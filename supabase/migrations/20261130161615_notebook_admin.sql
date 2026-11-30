-- Additive: no customer/photo/order/bill rows are deleted or rewritten.
-- Provision the approved admin UUID separately after verifying the Auth account.
begin;
create schema notebook_private;
revoke all on schema notebook_private from public,anon,authenticated,service_role;
create table notebook_private.admins (
 user_id uuid primary key references auth.users(id), created_at timestamptz not null default now()
);
create table notebook_private.control (
 singleton boolean primary key default true check(singleton), paused boolean not null default false,
 media_verified boolean not null default false,
 changed_at timestamptz not null default now(), changed_by uuid references auth.users(id)
);
insert into notebook_private.control(singleton) values(true);
create table notebook_private.audit (
 id bigint generated always as identity primary key, actor uuid not null references auth.users(id),
 action text not null, target text not null, reason text not null default '', created_at timestamptz not null default now()
);
alter table notebook_private.admins enable row level security;
alter table notebook_private.control enable row level security;
alter table notebook_private.audit enable row level security;
revoke all on all tables in schema notebook_private from public,anon,authenticated,service_role;
revoke all on all sequences in schema notebook_private from public,anon,authenticated,service_role;

create function public.notebook_is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from notebook_private.admins a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and u.email_confirmed_at is not null);
$$;
create function public.notebook_shop_open() returns boolean
language sql stable security definer set search_path='' as $$
 select not paused from notebook_private.control where singleton;
$$;
create function public.notebook_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 return (select jsonb_build_object('is_admin',public.notebook_is_admin(),'paused',paused,
 'media_verified',media_verified,'changed_at',changed_at) from notebook_private.control where singleton);
end$$;
-- Restrictive policies preserve all existing owner predicates. Admin inspection uses
-- dedicated read-only/audited RPCs, not a permissive cross-owner table policy.
do $$declare t text;begin
 foreach t in array array['customers','measurements','orders','bills','bill_items'] loop
  execute format('create policy notebook_active on public.%I as restrictive for all to authenticated using ((select public.notebook_shop_open()) and not (select public.notebook_is_admin())) with check ((select public.notebook_shop_open()) and not (select public.notebook_is_admin()))',t);
 end loop;
end$$;
-- Also block privileged RPC/service-role writes while paused (they bypass RLS).
create function notebook_private.guard_write() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.notebook_shop_open() then raise exception 'Shop access is paused. Contact the administrator.';end if;
 if public.notebook_is_admin() then raise exception 'Administrator inspection is read-only.';end if;
 return new;
end$$;
do $$declare t text;begin
 foreach t in array array['customers','measurements','orders','bills','bill_items'] loop
  execute format('create trigger notebook_access_guard before insert or update or delete on public.%I for each row execute function notebook_private.guard_write()',t);
 end loop;
end$$;
-- Rename the original implementations and remove direct API access. Wrappers check
-- pause on EVERY invocation, including retries returning an existing saved record.
alter function public.save_notebook_order(uuid,uuid,uuid,date,text) set schema notebook_private;
alter function public.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) set schema notebook_private;
revoke all on function notebook_private.save_notebook_order(uuid,uuid,uuid,date,text),notebook_private.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) from public,anon,authenticated,service_role;
create function public.save_notebook_order(p_id uuid,p_customer uuid,p_measurement uuid,p_date date,p_instructions text) returns public.orders
language plpgsql security definer set search_path='' as $$begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 return notebook_private.save_notebook_order(p_id,p_customer,p_measurement,p_date,p_instructions);
end$$;
create function public.save_notebook_bill(p_id uuid,p_customer uuid,p_order uuid,p_date date,p_items jsonb,p_discount bigint,p_advance bigint) returns jsonb
language plpgsql security definer set search_path='' as $$begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if not public.notebook_shop_open() or public.notebook_is_admin() then raise exception 'Shop access is paused or read-only.';end if;
 return notebook_private.save_notebook_bill(p_id,p_customer,p_order,p_date,p_items,p_discount,p_advance);
end$$;
create function public.notebook_admin_pause(p_paused boolean,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$begin
 if not public.notebook_is_admin() then raise exception 'Administrator access required';end if;
 if p_paused is null or p_reason is null or length(trim(p_reason)) not between 3 and 500 then raise exception 'Enter a reason (3–500 characters).';end if;
 perform 1 from notebook_private.control where singleton for update;
 if p_paused and not (select media_verified from notebook_private.control where singleton) then
  raise exception 'Photo Worker update must be verified before pausing is enabled.';
 end if;
 update notebook_private.control set paused=p_paused,changed_at=now(),changed_by=auth.uid() where singleton;
 insert into notebook_private.audit(actor,action,target,reason) values(auth.uid(),case when p_paused then 'pause' else 'resume' end,'shop',trim(p_reason));
 return public.notebook_access();
end$$;
create function public.notebook_admin_records(p_table text,p_page integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$declare result jsonb; n bigint;begin
 if not public.notebook_is_admin() then raise exception 'Administrator access required';end if;
 if p_table is null or p_table not in ('customers','measurements','orders','bills','bill_items') or p_page is null or p_page not between 0 and 100000 then raise exception 'Invalid records request';end if;
 execute format('select count(*) from public.%I',p_table) into n;
 execute format('select coalesce(jsonb_agg(to_jsonb(r)-''request_hash''-''content_hash''-''image_key''),''[]''::jsonb) from (select * from public.%I order by created_at desc,id limit 25 offset $1) r',p_table) into result using p_page*25;
 insert into notebook_private.audit(actor,action,target) values(auth.uid(),'inspect',p_table||':page:'||p_page);
 return jsonb_build_object('rows',result,'count',n);
end$$;
create function public.notebook_admin_audit(p_page integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$declare result jsonb;begin
 if not public.notebook_is_admin() then raise exception 'Administrator access required';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'Invalid audit request';end if;
 -- Do not log audit reads recursively. Other successful inspections/photo access and
 -- pause/resume actions are append-only and cannot be edited by API roles.
 select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into result from
 (select * from notebook_private.audit order by id desc limit 25 offset p_page*25) r;
 return result;
end$$;
-- Called by the Worker with the END USER bearer token, never service_role auth.
create function public.notebook_media_access(p_photo uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$declare result public.measurements; admin boolean;begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 admin=public.notebook_is_admin();
 if not admin and not public.notebook_shop_open() then raise exception 'Shop access is paused. Contact the administrator.';end if;
 if p_photo is null then
  if admin then raise exception 'Administrator inspection is read-only.';end if;
  return jsonb_build_object('owner_id',auth.uid());
 end if;
 select * into result from public.measurements where id=p_photo and upload_state='ready' and (owner_id=auth.uid() or admin);
 if result.id is null then return null;end if;
 if admin then insert into notebook_private.audit(actor,action,target) values(auth.uid(),'view_photo',p_photo::text);end if;
 return jsonb_build_object('owner_id',result.owner_id,'image_key',result.image_key);
end$$;
revoke all on function notebook_private.guard_write() from public,anon,authenticated,service_role;
revoke all on function public.notebook_is_admin(),public.notebook_shop_open(),public.notebook_access(),public.notebook_admin_pause(boolean,text),public.notebook_admin_records(text,integer),public.notebook_admin_audit(integer),public.notebook_media_access(uuid),public.save_notebook_order(uuid,uuid,uuid,date,text),public.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function public.notebook_is_admin(),public.notebook_shop_open(),public.notebook_access(),public.notebook_admin_pause(boolean,text),public.notebook_admin_records(text,integer),public.notebook_admin_audit(integer),public.notebook_media_access(uuid),public.save_notebook_order(uuid,uuid,uuid,date,text),public.save_notebook_bill(uuid,uuid,uuid,date,jsonb,bigint,bigint) to authenticated;
commit;
