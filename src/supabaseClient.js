import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export const CLOUD_TABLE = 'workneo_data';
export const AUTH_REDIRECT_URL = import.meta.env.VITE_AUTH_REDIRECT_URL || 'https://andermuchael-glitch.github.io/WORKNEO/';

export async function loadCloudData(userId) {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data, error } = await supabase
    .from(CLOUD_TABLE)
    .select('user_id,lists,reports,updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveCloudData(userId, lists, reports) {
  if (!supabase) throw new Error('Supabase não configurado.');
  const updatedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from(CLOUD_TABLE)
    .upsert(
      {
        user_id: userId,
        lists,
        reports,
        updated_at: updatedAt,
      },
      { onConflict: 'user_id' }
    )
    .select('user_id,lists,reports,updated_at')
    .single();
  if (error) throw error;
  return data;
}

export function subscribeToCloud(userId, onData, onStatus) {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('workneo-sync-' + userId)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: CLOUD_TABLE,
        filter: 'user_id=eq.' + userId,
      },
      payload => {
        if (payload.eventType === 'DELETE') {
          onData(null);
          return;
        }
        onData(payload.new);
      }
    )
    .subscribe(status => onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
}


export async function ensureWorkspace(){
  if(!supabase) throw new Error('Supabase não configurado.');
  const {data,error}=await supabase.rpc('ensure_workneo_workspace');
  if(error) throw error;
  return data;
}

export async function loadWorkspaceData(workspaceId){
  if(!supabase) throw new Error('Supabase não configurado.');
  const {data,error}=await supabase.rpc('get_workneo_workspace_data',{p_workspace_id:workspaceId});
  if(error) throw error;
  return data;
}

const stableJson=value=>{
  if(Array.isArray(value))return '['+value.map(stableJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableJson(value[key])).join(',')+'}';
  return JSON.stringify(value);
};
const sameJson=(a,b)=>stableJson(a)===stableJson(b);
const mergeById=(base=[],local=[],remote=[],nested=[])=>{
  const bm=new Map((base||[]).filter(x=>x?.id!=null).map(x=>[String(x.id),x]));
  const lm=new Map((local||[]).filter(x=>x?.id!=null).map(x=>[String(x.id),x]));
  const rm=new Map((remote||[]).filter(x=>x?.id!=null).map(x=>[String(x.id),x]));
  const ids=[...new Set([...bm.keys(),...lm.keys(),...rm.keys()])],out=[];
  for(const id of ids){
    const b=bm.get(id),l=lm.get(id),r=rm.get(id);
    const lc=!sameJson(l,b),rc=!sameJson(r,b);
    let value;
    if(!lc)value=r;
    else if(!rc)value=l;
    else if(l==null&&r==null)value=undefined;
    else if(l==null)value=r;
    else if(r==null)value=l;
    else value=mergeRecord(b||{},l,r,nested);
    if(value!==undefined)out.push(value);
  }
  // Preservar elementos legados sem id, sem descartá-los.
  const noIdLocal=(local||[]).filter(x=>x?.id==null),noIdRemote=(remote||[]).filter(x=>x?.id==null);
  return [...out,...noIdRemote,...noIdLocal.filter(x=>!noIdRemote.some(y=>sameJson(x,y)))];
};
const mergeRecord=(base={},local={},remote={},nested=[])=>{
  const out={...remote};
  const keys=new Set([...Object.keys(base||{}),...Object.keys(local||{}),...Object.keys(remote||{})]);
  for(const key of keys){
    if(nested.includes(key)){
      out[key]=mergeById(base?.[key]||[],local?.[key]||[],remote?.[key]||[],key==='items'?['items','returns']:[]);
      continue;
    }
    const b=base?.[key],l=local?.[key],r=remote?.[key];
    const lc=!sameJson(l,b),rc=!sameJson(r,b);
    if(lc&&!rc){if(l===undefined)delete out[key];else out[key]=l;}
    // Se ambos alteraram o mesmo campo, prevalece o valor do servidor.
    // Isso evita que um dispositivo atrasado desfaça uma alteração mais recente.
  }
  return out;
};
export function mergeWorkspaceSnapshots(baseLists,baseReports,localLists,localReports,remoteLists,remoteReports){
  return {
    lists:mergeById(baseLists,localLists,remoteLists,['items']),
    reports:mergeById(baseReports,localReports,remoteReports,['items','returns'])
  };
}
export async function saveWorkspaceData(workspaceId,lists,reports,base={}){
  if(!supabase) throw new Error('Supabase não configurado.');
  let expected=base.updated_at||null;
  let baseLists=Array.isArray(base.lists)?base.lists:[];
  let baseReports=Array.isArray(base.reports)?base.reports:[];
  let desiredLists=lists,desiredReports=reports,conflictsResolved=false;
  for(let attempt=0;attempt<6;attempt++){
    const {data,error}=await supabase.rpc('save_workneo_workspace_data_safe',{
      p_workspace_id:workspaceId,
      p_expected_updated_at:expected,
      p_base_lists:baseLists,
      p_base_reports:baseReports,
      p_lists:desiredLists,
      p_reports:desiredReports
    });
    if(error)throw error;
    if(!data?.conflict)return {...data,conflictsResolved};
    conflictsResolved=true;
    const current=data.current||{};
    const merged=mergeWorkspaceSnapshots(
      baseLists,baseReports,desiredLists,desiredReports,
      current.lists||[],current.reports||[]
    );
    baseLists=current.lists||[];
    baseReports=current.reports||[];
    expected=current.updated_at||null;
    desiredLists=merged.lists;
    desiredReports=merged.reports;
  }
  throw new Error('Há lançamentos simultâneos em outros dispositivos. Seus dados locais foram preservados, mas a sincronização precisa ser repetida. Não feche esta tela.');
}

export async function listWorkspaceMembers(workspaceId){
  if(!supabase) return [];
  const {data,error}=await supabase.rpc('list_workneo_members',{p_workspace_id:workspaceId});
  if(error) throw error;
  return Array.isArray(data)?data:[];
}

export async function addWorkspaceMember(workspaceId,email,displayName=''){
  if(!supabase) throw new Error('Supabase não configurado.');
  const {data,error}=await supabase.rpc('add_workneo_member',{
    p_workspace_id:workspaceId,p_email:email,p_display_name:displayName||null
  });
  if(error) throw error;
  return data;
}

export async function setWorkspaceMemberRole(workspaceId,userId,role){
  if(!supabase) throw new Error('Supabase não configurado.');
  const {data,error}=await supabase.rpc('set_workneo_member_role',{
    p_workspace_id:workspaceId,p_user_id:userId,p_role:role
  });
  if(error) throw error;
  return data;
}

export async function removeWorkspaceMember(workspaceId,userId){
  if(!supabase) throw new Error('Supabase não configurado.');
  const {data,error}=await supabase.rpc('remove_workneo_member',{
    p_workspace_id:workspaceId,p_user_id:userId
  });
  if(error) throw error;
  return data;
}

export function subscribeToWorkspaceData(workspaceId,onData,onStatus){
  if(!supabase||!workspaceId) return ()=>{};
  let alive=true;
  let loading=false;
  let reloadRequested=false;
  let channelConnected=false;
  let lastVersion='';
  const loadFull=async()=>{
    if(!alive)return;
    if(loading){reloadRequested=true;return;}
    loading=true;
    try{
      do{
        reloadRequested=false;
        const {data,error}=await supabase.rpc('get_workneo_workspace_data',{p_workspace_id:workspaceId});
        if(error)throw error;
        if(!alive)return;
        const version=String(data?.updated_at||'');
        if(version!==lastVersion){
          lastVersion=version;
          onData(data);
        }
      }while(reloadRequested&&alive);
    }catch(error){
      if(alive)onStatus?.('CHANNEL_ERROR',error);
    }finally{
      loading=false;
      if(reloadRequested&&alive)void loadFull();
    }
  };

  const channel=supabase
    .channel('workneo-sync-'+workspaceId)
    .on('postgres_changes',{
      event:'*',
      schema:'public',
      table:'workneo_sync_events',
      filter:'workspace_id=eq.'+workspaceId
    },payload=>{
      const version=String(payload?.new?.updated_at||'');
      if(version&&version===lastVersion)return;
      void loadFull();
    })
    .subscribe(status=>{
      if(!alive)return;
      channelConnected=status==='SUBSCRIBED';
      onStatus?.(status);
      // Ao reconectar, recupera qualquer alteração ocorrida enquanto estava offline.
      if(channelConnected)void loadFull();
    });

  // Primeira carga independente do tempo de conexão do WebSocket.
  void loadFull();

  // Fallback econômico: consulta a versão somente quando o Realtime estiver desconectado.
  const fallbackTimer=setInterval(async()=>{
    if(!alive||channelConnected||loading)return;
    try{
      const {data,error}=await supabase.rpc('get_workneo_workspace_version',{p_workspace_id:workspaceId});
      if(error)throw error;
      if(!alive)return;
      const version=String(data?.updated_at||'');
      if(version&&version!==lastVersion)await loadFull();
    }catch(error){
      if(alive)onStatus?.('CHANNEL_ERROR',error);
    }
  },15000);

  const handleOnline=()=>{if(alive)void loadFull();};
  if(typeof window!=='undefined')window.addEventListener('online',handleOnline);
  return ()=>{
    alive=false;
    clearInterval(fallbackTimer);
    if(typeof window!=='undefined')window.removeEventListener('online',handleOnline);
    supabase.removeChannel(channel);
  };
}
