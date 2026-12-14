-- WORKNEO · módulo de Pedidos e Corte (fundação segura)
-- Execute somente depois de fazer backup do WORKNEO.
-- Este script cria tabelas novas e NÃO altera nem converte lists/reports existentes.
-- A importação/migração dos pedidos legados será feita pelo aplicativo após revisão.

create extension if not exists pgcrypto;

create table if not exists public.workneo_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workneo_workspaces(id) on delete cascade,
  order_number text not null,
  customer_name text,
  source_pdf_path text,
  source_pdf_name text,
  source text not null default 'manual' check (source in ('manual','pdf','legacy')),
  status text not null default 'open' check (status in ('open','in_progress','completed','archived')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, order_number, id)
);

create index if not exists workneo_orders_workspace_idx
  on public.workneo_orders(workspace_id, created_at desc);

create table if not exists public.workneo_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.workneo_orders(id) on delete cascade,
  product_code text,
  product_name text not null,
  color text not null default 'SEM COR',
  quantity numeric(12,2) not null check (quantity > 0),
  sewing_required boolean,
  legacy_cut_quantity numeric(12,2) not null default 0 check (legacy_cut_quantity >= 0),
  cut_quantity numeric(12,2) not null default 0 check (cut_quantity >= 0),
  sublimated_quantity numeric(12,2) not null default 0 check (sublimated_quantity >= 0),
  source_list_item_ids text[] not null default '{}',
  source_sewing_report_item_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (legacy_cut_quantity <= quantity),
  check (cut_quantity + legacy_cut_quantity <= quantity)
);

create index if not exists workneo_order_items_order_idx
  on public.workneo_order_items(order_id);

create table if not exists public.workneo_cut_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workneo_workspaces(id) on delete cascade,
  batch_name text,
  status text not null default 'planned' check (status in ('planned','in_progress','completed','cancelled')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.workneo_cut_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.workneo_cut_batches(id) on delete cascade,
  order_item_id uuid not null references public.workneo_order_items(id),
  planned_quantity numeric(12,2) not null check (planned_quantity > 0),
  completed_quantity numeric(12,2) not null default 0 check (completed_quantity >= 0),
  check (completed_quantity <= planned_quantity),
  unique(batch_id, order_item_id)
);

create table if not exists public.workneo_excess_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workneo_workspaces(id) on delete cascade,
  order_item_id uuid not null references public.workneo_order_items(id),
  requested_quantity numeric(12,2) not null check (requested_quantity > 0),
  approved_quantity numeric(12,2) not null check (approved_quantity >= 0),
  requested_by uuid not null references auth.users(id),
  approved_by uuid not null references auth.users(id),
  approved_at timestamptz not null default now(),
  reason text
);

alter table public.workneo_orders enable row level security;
alter table public.workneo_order_items enable row level security;
alter table public.workneo_cut_batches enable row level security;
alter table public.workneo_cut_batch_items enable row level security;
alter table public.workneo_excess_approvals enable row level security;

-- Acesso de leitura/escrita apenas a membros ativos do workspace.
drop policy if exists workneo_orders_member_access on public.workneo_orders;
create policy workneo_orders_member_access on public.workneo_orders
for all to authenticated
using (exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id=workneo_orders.workspace_id
    and m.user_id=(select auth.uid()) and m.active
))
with check (exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id=workneo_orders.workspace_id
    and m.user_id=(select auth.uid()) and m.active
));

drop policy if exists workneo_order_items_member_access on public.workneo_order_items;
create policy workneo_order_items_member_access on public.workneo_order_items
for all to authenticated
using (exists (
  select 1 from public.workneo_orders o
  join public.workneo_workspace_members m on m.workspace_id=o.workspace_id
  where o.id=workneo_order_items.order_id and m.user_id=(select auth.uid()) and m.active
))
with check (exists (
  select 1 from public.workneo_orders o
  join public.workneo_workspace_members m on m.workspace_id=o.workspace_id
  where o.id=workneo_order_items.order_id and m.user_id=(select auth.uid()) and m.active
));

drop policy if exists workneo_cut_batches_member_access on public.workneo_cut_batches;
create policy workneo_cut_batches_member_access on public.workneo_cut_batches
for all to authenticated
using (exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id=workneo_cut_batches.workspace_id
    and m.user_id=(select auth.uid()) and m.active
))
with check (exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id=workneo_cut_batches.workspace_id
    and m.user_id=(select auth.uid()) and m.active
));

drop policy if exists workneo_cut_batch_items_member_access on public.workneo_cut_batch_items;
create policy workneo_cut_batch_items_member_access on public.workneo_cut_batch_items
for all to authenticated
using (exists (
  select 1 from public.workneo_cut_batches b
  join public.workneo_workspace_members m on m.workspace_id=b.workspace_id
  where b.id=workneo_cut_batch_items.batch_id and m.user_id=(select auth.uid()) and m.active
))
with check (exists (
  select 1 from public.workneo_cut_batches b
  join public.workneo_workspace_members m on m.workspace_id=b.workspace_id
  where b.id=workneo_cut_batch_items.batch_id and m.user_id=(select auth.uid()) and m.active
));

-- Aprovações não podem ser criadas/editadas diretamente por colaboradores.
drop policy if exists workneo_excess_approvals_owner_read on public.workneo_excess_approvals;
create policy workneo_excess_approvals_owner_read on public.workneo_excess_approvals
for select to authenticated
using (exists (
  select 1 from public.workneo_workspaces w
  where w.id=workneo_excess_approvals.workspace_id
    and w.owner_user_id=(select auth.uid())
));

revoke all on public.workneo_excess_approvals from anon, authenticated;
grant select on public.workneo_excess_approvals to authenticated;
grant select, insert, update, delete on public.workneo_orders,
  public.workneo_order_items, public.workneo_cut_batches,
  public.workneo_cut_batch_items to authenticated;

-- Função de aprovação: somente owner_user_id pode registrar excedente.
create or replace function public.approve_workneo_cut_excess(
  p_workspace_id uuid,
  p_order_item_id uuid,
  p_requested_quantity numeric,
  p_approved_quantity numeric,
  p_reason text default null
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_approval_id uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if not exists (
    select 1 from public.workneo_workspaces w
    where w.id=p_workspace_id and w.owner_user_id=(select auth.uid())
  ) then raise exception 'Somente o proprietário pode aprovar excedentes'; end if;
  if p_requested_quantity <= 0 or p_approved_quantity < 0 then
    raise exception 'Quantidades inválidas';
  end if;
  if not exists (
    select 1 from public.workneo_order_items i
    join public.workneo_orders o on o.id=i.order_id
    where i.id=p_order_item_id and o.workspace_id=p_workspace_id
  ) then raise exception 'Item não pertence a este workspace'; end if;

  insert into public.workneo_excess_approvals(
    workspace_id,order_item_id,requested_quantity,approved_quantity,
    requested_by,approved_by,reason
  ) values (
    p_workspace_id,p_order_item_id,p_requested_quantity,p_approved_quantity,
    (select auth.uid()),(select auth.uid()),p_reason
  ) returning id into v_approval_id;
  return v_approval_id;
end;
$$;

revoke all on function public.approve_workneo_cut_excess(uuid,uuid,numeric,numeric,text) from public;
grant execute on function public.approve_workneo_cut_excess(uuid,uuid,numeric,numeric,text) to authenticated;

comment on table public.workneo_orders is
  'Pedidos normalizados do WORKNEO. A migração do legado deve ser feita pelo app com conferência.';
comment on column public.workneo_order_items.legacy_cut_quantity is
  'Quantidade considerada já cortada na migração de pedidos em andamento; não deve voltar ao planejamento.';
comment on column public.workneo_order_items.source_list_item_ids is
  'IDs de itens legados já lançados na lista e considerados cortados.';
comment on column public.workneo_order_items.source_sewing_report_item_ids is
  'IDs de itens já enviados à costura e considerados cortados.';
