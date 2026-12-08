-- Nava private accounts, per-item optimistic sync and private audio storage.
create schema if not exists nava_private;
revoke all on schema nava_private from public, anon, authenticated;
create table public.nava_items (
 user_id uuid not null references auth.users(id) on delete cascade,
 id text not null check(length(id) between 1 and 150),
 kind text not null check(kind in ('note','folder')),
 payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=200000),
 version bigint not null default 1 check(version>0),
 deleted boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
alter table public.nava_items enable row level security;
revoke all on public.nava_items from public,anon,authenticated;
grant select,insert,update on public.nava_items to authenticated;
create policy nava_owner_read on public.nava_items for select to authenticated using ((select auth.uid())=user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true');
create policy nava_owner_insert on public.nava_items for insert to authenticated with check ((select auth.uid())=user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true');
create policy nava_owner_update on public.nava_items for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id and coalesce((select auth.jwt()->>'is_anonymous'),'false')<>'true');
create function public.nava_save_item(p_id text,p_kind text,p_payload jsonb,p_version bigint,p_deleted boolean default false)
returns public.nava_items language plpgsql security invoker set search_path='' as $$
declare saved public.nava_items;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if p_version=0 then
  insert into public.nava_items(user_id,id,kind,payload,deleted) values(auth.uid(),p_id,p_kind,p_payload,p_deleted)
  on conflict(user_id,id) do nothing returning * into saved;
 else
  update public.nava_items set payload=p_payload,deleted=p_deleted,version=version+1,updated_at=now()
  where user_id=auth.uid() and id=p_id and kind=p_kind and version=p_version returning * into saved;
 end if;
 if saved.id is null then raise exception 'NAVA_CONFLICT' using errcode='40001'; end if;
 return saved;
end $$;
revoke all on function public.nava_save_item(text,text,jsonb,bigint,boolean) from public,anon;
grant execute on function public.nava_save_item(text,text,jsonb,bigint,boolean) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nava-audio','nava-audio',false,4194304,array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/wav','audio/x-wav','audio/flac','audio/x-m4a','video/mp4','video/webm']);
create policy nava_audio_read on storage.objects for select to authenticated using (bucket_id='nava-audio' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy nava_audio_insert on storage.objects for insert to authenticated with check (bucket_id='nava-audio' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy nava_audio_update on storage.objects for update to authenticated using (bucket_id='nava-audio' and (storage.foldername(name))[1]=(select auth.uid()::text)) with check (bucket_id='nava-audio' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy nava_audio_delete on storage.objects for delete to authenticated using (bucket_id='nava-audio' and (storage.foldername(name))[1]=(select auth.uid()::text));
alter publication supabase_realtime add table public.nava_items;

-- Only the authenticated Edge Function's administrative client can manage secrets.
create table nava_private.connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 secret_id uuid not null,
 model text not null,
 tested_at timestamptz not null default now()
);
alter table nava_private.connections enable row level security;
revoke all on nava_private.connections from public,anon,authenticated;
grant usage on schema nava_private,vault to service_role;
grant all on nava_private.connections to service_role;
grant select on vault.decrypted_secrets to service_role;
grant select,delete on vault.secrets to service_role;
grant execute on function vault.create_secret(text,text,text,uuid),vault.update_secret(uuid,text,text,text,uuid) to service_role;
create function public.nava_key_get(p_user_id uuid) returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('apiKey',s.decrypted_secret,'model',c.model,'testedAt',c.tested_at)
 from nava_private.connections c join vault.decrypted_secrets s on s.id=c.secret_id where c.user_id=p_user_id;
$$;
create function public.nava_key_set(p_user_id uuid,p_api_key text,p_model text) returns boolean language plpgsql security invoker set search_path='' as $$
declare secret_uuid uuid;
begin
 if length(p_api_key) not between 20 and 512 or p_model !~ '^gemini-[a-zA-Z0-9._-]+$' then raise exception 'INVALID_CREDENTIALS'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 select secret_id into secret_uuid from nava_private.connections where user_id=p_user_id for update;
 if secret_uuid is null then secret_uuid:=vault.create_secret(p_api_key,'nava/'||p_user_id::text,'Nava visitor Gemini key');
 else perform vault.update_secret(secret_uuid,p_api_key); end if;
 insert into nava_private.connections(user_id,secret_id,model) values(p_user_id,secret_uuid,p_model)
 on conflict(user_id) do update set model=excluded.model,tested_at=now();
 return true;
end $$;
create function public.nava_key_delete(p_user_id uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare secret_uuid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 delete from nava_private.connections where user_id=p_user_id returning secret_id into secret_uuid;
 if secret_uuid is not null then delete from vault.secrets where id=secret_uuid; end if;
 return true;
end $$;
revoke all on function public.nava_key_get(uuid),public.nava_key_set(uuid,text,text),public.nava_key_delete(uuid) from public,anon,authenticated;
grant execute on function public.nava_key_get(uuid),public.nava_key_set(uuid,text,text),public.nava_key_delete(uuid) to service_role;

create policy nava_service_connections on nava_private.connections for all to service_role using (true) with check (true);
