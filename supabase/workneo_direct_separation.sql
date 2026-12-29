-- WORKNEO: fluxo direto para separação de produtos sem costura.
-- Execute no SQL Editor do Supabase. Não altera nem apaga dados existentes.
alter table public.workneo_order_items
  add column if not exists sublimator text,
  add column if not exists sublimated_at date,
  add column if not exists direct_separation_quantity numeric(12,2) not null default 0
    check (direct_separation_quantity >= 0),
  add column if not exists separation_completed_quantity numeric(12,2) not null default 0
    check (separation_completed_quantity >= 0);

comment on column public.workneo_order_items.sublimated_at is
  'Data em que os itens do fluxo direto foram sublimados.';
comment on column public.workneo_order_items.sublimator is
  'Nome do responsável pela sublimação dos itens encaminhados diretamente à separação.';
comment on column public.workneo_order_items.direct_separation_quantity is
  'Quantidade sublimada e encaminhada diretamente à separação, sem passar pela aba LISTAS/costura.';
comment on column public.workneo_order_items.separation_completed_quantity is
  'Quantidade de itens de fluxo direto cuja separação foi concluída.';
