-- WORKNEO · correção: produtos sem costura não possuem registro de cor
alter table public.workneo_order_items
  alter column color drop not null,
  alter column color drop default;
