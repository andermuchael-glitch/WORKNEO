-- WORKNEO · Realtime imediato e seguro para toda a equipe
-- Execute UMA vez no SQL Editor do projeto Supabase atual.
-- Não apaga, recria ou altera pedidos, listas, relatórios ou workneo_data.

create table if not exists public.workneo_sync_events (
  workspace_id uuid primary key
    references public.workneo_workspaces(id) on delete cascade,
  updated_at timestamptz not null
);

alter table public.workneo_sync_events enable row level security;

drop policy if exists "WORKNEO membros podem receber eventos da equipe"
  on public.workneo_sync_events;

create policy "WORKNEO membros podem receber eventos da equipe"
on public.workneo_sync_events
for select
to authenticated
using (
  exists (
    select 1
    from public.workneo_workspace_members m
    where m.workspace_id = workneo_sync_events.workspace_id
      and m.user_id = (select auth.uid())
      and m.active = true
  )
);

revoke all on public.workneo_sync_events from anon;
revoke insert, update, delete on public.workneo_sync_events from authenticated;
grant select on public.workneo_sync_events to authenticated;

create or replace function public.notify_workneo_workspace_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.workneo_sync_events (workspace_id, updated_at)
  select w.id, new.updated_at
  from public.workneo_workspaces w
  where w.owner_user_id = new.user_id
  on conflict (workspace_id)
  do update set updated_at = excluded.updated_at;

  return new;
end;
$$;

revoke all on function public.notify_workneo_workspace_change() from public;

drop trigger if exists workneo_data_realtime_notify
  on public.workneo_data;

create trigger workneo_data_realtime_notify
after insert or update of lists, reports, updated_at
on public.workneo_data
for each row
execute function public.notify_workneo_workspace_change();

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'workneo_sync_events'
  ) then
    alter publication supabase_realtime
      add table public.workneo_sync_events;
  end if;
end
$$;

notify pgrst, 'reload schema';
