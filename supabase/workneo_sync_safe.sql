-- WORKNEO · sincronização segura para vários dispositivos
-- Execute este arquivo UMA vez no Supabase SQL Editor.
-- Não apaga nem recria listas, relatórios ou pedidos existentes.

create or replace function public.save_workneo_workspace_data_safe(
  p_workspace_id uuid,
  p_expected_updated_at timestamptz,
  p_base_lists jsonb,
  p_base_reports jsonb,
  p_lists jsonb,
  p_reports jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
set statement_timeout='60s'
as $$
declare
  v_user uuid := (select auth.uid());
  v_owner uuid;
  v_role text;
  v_old public.workneo_data;
  v_exists boolean := false;
  v_updated timestamptz := clock_timestamp();
  v_has_deleted_list boolean := false;
  v_has_deleted_report boolean := false;
  v_has_deleted_item boolean := false;
begin
  if v_user is null then raise exception 'Não autenticado'; end if;
  if jsonb_typeof(p_lists)<>'array' or jsonb_typeof(p_reports)<>'array'
     or jsonb_typeof(p_base_lists)<>'array' or jsonb_typeof(p_base_reports)<>'array' then
    raise exception 'Dados inválidos para sincronização';
  end if;

  -- Serializa gravações da equipe; a comparação de versão impede sobrescrita.
  perform 1 from public.workneo_workspaces where id=p_workspace_id for update;

  select w.owner_user_id,m.role into v_owner,v_role
  from public.workneo_workspaces w
  join public.workneo_workspace_members m
    on m.workspace_id=w.id and m.user_id=v_user and m.active
  where w.id=p_workspace_id;

  if v_owner is null then raise exception 'Sem acesso à equipe'; end if;

  select * into v_old from public.workneo_data where user_id=v_owner for update;
  v_exists := found;

  if (v_exists and p_expected_updated_at is distinct from v_old.updated_at)
     or (not v_exists and p_expected_updated_at is not null) then
    return jsonb_build_object(
      'conflict',true,
      'current',jsonb_build_object(
        'workspace_id',p_workspace_id,
        'user_id',v_owner,
        'lists',case when v_exists then coalesce(v_old.lists,'[]'::jsonb) else '[]'::jsonb end,
        'reports',case when v_exists then coalesce(v_old.reports,'[]'::jsonb) else '[]'::jsonb end,
        'updated_at',case when v_exists then v_old.updated_at else null end
      )
    );
  end if;

  -- Expande cada JSON uma única vez. A versão anterior reabria os arrays
  -- dentro de subconsultas correlacionadas, ficando muito lenta com histórico grande.
  if v_role<>'admin' and v_exists then
    with
      old_lists as materialized (
        select x as item from jsonb_array_elements(coalesce(v_old.lists,'[]'::jsonb)) x
      ),
      new_lists as materialized (
        select x as item from jsonb_array_elements(p_lists) x
      ),
      old_reports as materialized (
        select x as item from jsonb_array_elements(coalesce(v_old.reports,'[]'::jsonb)) x
      ),
      new_reports as materialized (
        select x as item from jsonb_array_elements(p_reports) x
      ),
      old_items as materialized (
        select ol.item->>'id' as list_id, oi.item->>'id' as item_id
        from old_lists ol
        cross join lateral jsonb_array_elements(coalesce(ol.item->'items','[]'::jsonb)) oi(item)
      ),
      new_items as materialized (
        select nl.item->>'id' as list_id, ni.item->>'id' as item_id
        from new_lists nl
        cross join lateral jsonb_array_elements(coalesce(nl.item->'items','[]'::jsonb)) ni(item)
      )
    select
      exists(
        select 1 from old_lists o
        where not exists(select 1 from new_lists n where n.item->>'id'=o.item->>'id')
      ),
      exists(
        select 1 from old_reports o
        where not exists(select 1 from new_reports n where n.item->>'id'=o.item->>'id')
      ),
      exists(
        select 1 from old_items o
        where not exists(
          select 1 from new_items n
          where n.list_id=o.list_id and n.item_id=o.item_id
        )
      )
    into v_has_deleted_list,v_has_deleted_report,v_has_deleted_item;

    if v_has_deleted_list then raise exception 'Somente o administrador pode excluir listas.'; end if;
    if v_has_deleted_report then raise exception 'Somente o administrador pode excluir relatórios.'; end if;
    if v_has_deleted_item then raise exception 'Somente o administrador pode excluir itens da lista.'; end if;
  end if;

  insert into public.workneo_data(user_id,lists,reports,updated_at)
  values(v_owner,p_lists,p_reports,v_updated)
  on conflict (user_id) do update
  set lists=excluded.lists,reports=excluded.reports,updated_at=excluded.updated_at;

  return jsonb_build_object(
    'conflict',false,
    'workspace_id',p_workspace_id,
    'user_id',v_owner,
    'lists',p_lists,
    'reports',p_reports,
    'updated_at',v_updated
  );
end;
$$;

revoke all on function public.save_workneo_workspace_data_safe(uuid,timestamptz,jsonb,jsonb,jsonb,jsonb) from public;
grant execute on function public.save_workneo_workspace_data_safe(uuid,timestamptz,jsonb,jsonb,jsonb,jsonb) to authenticated;

-- Bloqueia versões antigas do aplicativo que ainda fazem substituição integral sem
-- controle de versão. Isso impede que um aparelho desatualizado sobrescreva a equipe.
create or replace function public.save_workneo_workspace_data(
  p_workspace_id uuid,
  p_lists jsonb,
  p_reports jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
begin
  raise exception 'Esta versão do WORKNEO não pode mais gravar com segurança. Atualize o aplicativo para continuar sincronizando.';
end;
$$;

revoke all on function public.save_workneo_workspace_data(uuid,jsonb,jsonb) from public;
grant execute on function public.save_workneo_workspace_data(uuid,jsonb,jsonb) to authenticated;

-- Atualiza imediatamente o cache de funções do PostgREST/Supabase.
notify pgrst, 'reload schema';


-- Versao leve para os dispositivos detectarem alteracoes remotas sem baixar
-- listas e relatorios completos a cada verificacao.
create or replace function public.get_workneo_workspace_version(
  p_workspace_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_owner uuid;
  v_updated timestamptz;
begin
  select w.owner_user_id
    into v_owner
  from public.workneo_workspaces w
  where w.id=p_workspace_id
    and exists (
      select 1
      from public.workneo_workspace_members m
      where m.workspace_id=w.id
        and m.user_id=(select auth.uid())
        and m.active=true
    );

  if v_owner is null then
    raise exception 'Sem acesso a equipe';
  end if;

  select d.updated_at
    into v_updated
  from public.workneo_data d
  where d.user_id=v_owner;

  return jsonb_build_object(
    'workspace_id',p_workspace_id,
    'updated_at',v_updated
  );
end;
$$;

revoke all on function public.get_workneo_workspace_version(uuid) from public;
grant execute on function public.get_workneo_workspace_version(uuid) to authenticated;

notify pgrst, 'reload schema';
