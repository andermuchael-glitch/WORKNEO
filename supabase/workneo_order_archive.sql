-- Arquivamento reversível de pedidos concluídos.
-- Não remove pedidos, itens nem relatórios.
ALTER TABLE public.workneo_orders
ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS workneo_orders_workspace_archived_idx
ON public.workneo_orders (workspace_id, archived_at);
