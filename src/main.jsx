import React,{useEffect,useMemo,useRef,useState}from'react';
import{createRoot}from'react-dom/client';
import{Capacitor}from'@capacitor/core';
import{Filesystem,Directory}from'@capacitor/filesystem';
import{FileOpener}from'@capacitor-community/file-opener';
import html2pdf from'html2pdf.js';
import{MATERIAL_RULES}from'./materialRules.js';
import OrdersCut from './OrdersCut.jsx';
import{isSupabaseConfigured,supabase,loadCloudData,saveCloudData,subscribeToCloud,AUTH_REDIRECT_URL,ensureWorkspace,loadWorkspaceData,saveWorkspaceData,mergeWorkspaceSnapshots,listWorkspaceMembers,addWorkspaceMember,setWorkspaceMemberRole,removeWorkspaceMember,subscribeToWorkspaceData}from'./supabaseClient.js';
import{createProductionShare,listProductionShares,revokeProductionShare,loadPublicProductionShare,loadPublicProductionShareVersion,filterProductionRows}from'./productionShare.js';
import'./styles.css';

const PRODUCTS=["PORTA GARRAFA LITRÃO","PORTA GARRAFA 600","PORTA GARRAFA 600 SEM ZÍPER","PORTA ÁGUA E ISOTÔNICO","BOLSA DE MÃO","BOLSA MEIA LUA","BARMAT","BARMAT GRANDE","LANCHEIRA","BOLSA FEMININA","CASE CELULAR","CASE NOTEBOOK","CORRENTE PARA ÓCULOS","CASE TABLET","CARTEIRA FEMININA","COOLER TÉRMICO LATERAL","PORTA ESPUMANTE 975ML","ESTOJO","PORTA GARRAFA LONG NECK 355ML","LIXEIRA AUTOMOTIVA","PORTA LATA 350ML","PORTA LATA 473ML","PORTA LATA PALITO 269ML","PORTA LATA PALITO 350ML","KIT LUVA DE FORNO","MÁSCARA PROTETORA","MATEIRA","MATEIRA PEQUENA","MINI BAG GRANDE LATERAL","PORTA MOEDAS","MOCHILA INFANTIL","MOCHILA TÉRMICA","MOUSE PAD","MOUSE PAD GAMER","MUNHEQUEIRA","NECESSAIRE","NECESSAIRE GRANDE","POCHETE","PORTA COPOS","PROTETOR FACIAL","PORTA ÓCULOS","PORTA SQUEEZE","PORTA VINHO DUPLO","PORTA VINHO DUPLO C/ PORTA TAÇAS","PORTA VINHO SIMPLES","MOCHILA TRANSVERSAL","MINI BAG PEQUENA TRANSVERSAL","TAG PARA MALA","COOLER TÉRMICO GRANDE","COOLER TÉRMICO PEQUENO","TAPA OLHO","VISEIRA","LATA CAMISA","LONG CAMISA","CANGA DE PRAIA","CANGA DE PRAIA G","MARMITEIRA IMPERMEÁVEL","MOCHILA IMPERMEÁVEL","VISEIRA TURBANTE","ESTEIRA DE PRAIA","WINE CASE DELUXE","WINE BAG","CAPA DE MALA P","CAPA DE MALA M","CAPA DE MALA G","CHAVEIRO"];
const COLORS=["PRETO","ROYAL","MARINHO","VERMELHO","PINK","ROSA BEBÊ","VERDE","AMARELO","LILÁS","VERDE PALMEIRAS","BRANCO","CELESTE","LARANJA","VERDE ÁGUA","MARROM","CREME","BEGE","AZUL BEBÊ","CINZA"];
const SEAMSTRESSES=["ELENI","MARA","SANDRA","MIRIAN","MARINA","ADRIANA","DONA JOSI","JAMINA","JEFERSON","ANDRESSA","NAIR","COSTURA INTERNA"];
const SUBLIMADORES=["PEDRO","RICARLOS","CEZAR","GERENTE","JUNINHO","PEDRO NOVO","KAYO"];
const LISTS_KEY='workneo-clean-lists-v1',REPORTS_KEY='workneo-clean-sewing-reports-v1',PENDING_SYNC_KEY='workneo-pending-sync-v1';
const isEmptyList=l=>!Array.isArray(l?.items)||l.items.length===0;
const removeEmptyListsOnLoad=raw=>{
  const source=Array.isArray(raw)?raw:[];
  const cleaned=source.filter(l=>!isEmptyList(l));
  return {cleaned,removed:source.length-cleaned.length};
};

const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const isDirectToSeparation=item=>{const code=norm(item?.product_code||item?.code||'').replace(/[^A-Z0-9]/g,'');const product=norm(item?.product_name||item?.product||'').replace(/[^A-Z0-9]/g,'');return code==='PCOPO'||code==='MPAD'||code==='MPADGE'||code==='MPADGG'||code==='TOA'||product.includes('PORTACOPOS')||product.includes('MOUSEPAD')||product==='TOALHADEBANHO'};
const isNoColorProduct=item=>{const code=norm(item?.product_code||item?.code||'').replace(/[^A-Z0-9]/g,'');const product=norm(item?.product_name||item?.product||'').replace(/[^A-Z0-9]/g,'');return code==='PCOPO'||code==='MPAD'||code==='TOA'||product.includes('PORTACOPOS')||product.includes('MOUSEPAD')||product.includes('TOALHA');};
const read=(k,f=[])=>{try{const v=JSON.parse(localStorage.getItem(k)||'null');return Array.isArray(v)?v:f}catch{return f}};
const QUICK_LAUNCH_PREFS_KEY='workneo-quick-launch-prefs-v1';
const readQuickLaunchPrefs=()=>{try{const v=JSON.parse(localStorage.getItem(QUICK_LAUNCH_PREFS_KEY)||'{}');return{listId:String(v.listId||''),color:String(v.color||''),pedido:String(v.pedido||'')}}catch{return{listId:'',color:'',pedido:''}}};
const write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
const today=()=>new Date().toISOString().slice(0,10),n=v=>Math.max(0,Number(v)||0);
const fmt=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
const returnedQtyFor=(report,item)=>Math.min(n(item?.qty),Math.max(n(item?.returnedQty),(report?.returns||[]).reduce((sum,ret)=>sum+(ret.items||[]).filter(entry=>entry.itemId===item?.id).reduce((s,entry)=>s+n(entry.qty),0),0)));
const fmtDate=v=>{if(!v)return'—';const[y,m,d]=String(v).split('-');return d&&m&&y?d+'/'+m+'/'+y:v};
const useBlackTheme=()=>{const[blackTheme]=useState(true);useEffect(()=>{document.body.classList.add('theme-black');document.documentElement.classList.add('theme-black');try{localStorage.setItem('workneo-theme-v2','black')}catch{}},[]);return[blackTheme,()=>{}]};
const ruleMap=new Map(MATERIAL_RULES.map(([p,r])=>[norm(p),r]));
const MATERIAL_NAMES={fita_rigida:'FITA RÍGIDA',elastico:'ELÁSTICO',vies:'VIÉS',pompom:'POMPOM',elastico_rabo:'ELÁSTICO RABO DE GATO',cordas:'CORDAS POLIÉSTER',elastico_ff:'ELÁSTICO FF',gorgurao:'GORGURÃO',poliester:'POLIÉSTER',cadaraço:'CADARÇO',mosquetao:'MOSQUETÃO',fecho:'FECHO',passador:'PASSADOR',meia_argola:'MEIA ARGOLA',regulador:'REGULADOR FOCINHO DE PORCO',etiqueta:'ETIQUETA',velcro:'VELCRO',borracha_elastica:'BORRACHA ELÁSTICO',espuma:'ESPUMA',plastico_transparente:'PLÁSTICO TRANSPARENTE',forro_termico:'FORRO TÉRMICO',forro_impermeavel:'FORRO IMPERMEÁVEL',plastico_duro:'PLÁSTICO DURO',tela_bolso:'TELA DE BOLSO',forro_matelace:'FORRO MATELACÊ'};
const UNIT_KINDS=new Set(['mosquetao','fecho','passador','meia_argola','regulador','etiqueta','borracha_elastica','espuma','plastico_transparente','forro_termico','forro_impermeavel','plastico_duro','tela_bolso','forro_matelace']);
const HARDWARE=new Set(['mosquetao','fecho','passador','meia_argola','regulador']);
const NO_COLOR=new Set(['velcro','borracha_elastica','espuma','plastico_transparente','forro_termico','forro_impermeavel','plastico_duro','tela_bolso','forro_matelace']);
const isHardwareMaterial=material=>['mosquetao','fecho','passador','meiaargola','regulador','reguladorfocinhodeporco','etiqueta'].includes(String(material||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''));
const BACKUP_VERSION='WORKNEO-BACKUP-1';
const backupPayload=(lists,reports)=>({format:BACKUP_VERSION,app:'WORKNEO',createdAt:new Date().toISOString(),data:{lists,reports}});
const downloadBackup=(lists,reports,setMessage)=>{try{const payload=JSON.stringify(backupPayload(lists,reports),null,2);const blob=new Blob([payload],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='WORKNEO-backup-'+today()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage('Backup criado. Use este mesmo arquivo no PC ou no celular.')}catch(e){setMessage('Não foi possível criar o backup.')}};
const importBackup=(file,saveLists,saveReports,setMessage)=>{if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const payload=JSON.parse(String(reader.result||''));const data=payload?.data;if(payload?.app!=='WORKNEO'||payload?.format!==BACKUP_VERSION||!Array.isArray(data?.lists)||!Array.isArray(data?.reports))throw new Error('backup inválido');saveLists(data.lists);saveReports(data.reports);setMessage('Backup restaurado com sucesso. As listas e relatórios foram carregados.')}catch(e){setMessage('Arquivo de backup inválido ou incompatível com o WORKNEO.')}};reader.onerror=()=>setMessage('Não foi possível ler o arquivo.');reader.readAsText(file)};
const materialLabel=(kind,param,val)=>{if(kind==='linha')return{label:'LINHA — '+String(param).toUpperCase(),spec:'',unit:'M',raw:val,convert:false};if(kind==='ziper3'||kind==='ziper5')return{label:'ZÍPER Nº '+(kind==='ziper3'?'3':'5'),spec:param,unit:'UN',raw:val,convert:false};if(UNIT_KINDS.has(kind))return{label:MATERIAL_NAMES[kind]||kind.toUpperCase(),spec:param==='UNI'?'':param,unit:'UN',raw:val,convert:false};if(param==='largura')return null;return{label:MATERIAL_NAMES[kind]||kind.toUpperCase(),spec:param.toUpperCase()+' / PEÇA',unit:'M',raw:val,convert:true}};
const calculateMaterials=items=>{const out=[];for(const item of items){const rules=ruleMap.get(norm(item.product))||[];const pending={};for(const[kind,param,val,fixedColor]of rules){if(param==='largura'){pending[kind]=val;continue}const meta=materialLabel(kind,param,val);if(!meta)continue;const qty=n(item.qty)*n(val)/(meta.convert?100:1);let spec=meta.spec;if(pending[kind]!=null)spec='LARG. '+pending[kind]+' · '+spec;const color=fixedColor?.overrides?.[norm(item.color||'').toUpperCase()]||fixedColor?.default||fixedColor||((UNIT_KINDS.has(kind))?(param||'SEM COR'):(HARDWARE.has(kind)?(param||'SEM COR'):(item.color||'SEM COR')));out.push({key:[meta.label,spec,meta.unit,color].join('|'),material:meta.label,spec,unit:meta.unit,color,qty});}}const map=new Map();for(const x of out){const old=map.get(x.key);if(old)old.qty+=x.qty;else map.set(x.key,{...x})}return[...map.values()].sort((a,b)=>a.material.localeCompare(b.material)||a.spec.localeCompare(b.spec)||a.color.localeCompare(b.color))};
const groupProducts=items=>{const m=new Map();for(const x of items){const product=String(x.product||'—'),color=String(x.color||'SEM COR');const k=norm(product)+'|'+norm(color);let g=m.get(k);if(!g){g={product,color,qty:0,colors:new Set([color]),orders:new Set()};m.set(k,g)}g.qty+=n(x.qty);if(x.pedido)g.orders.add(x.pedido)}return[...m.values()].map(x=>({...x,colors:[x.color],orders:[...x.orders]})).sort((a,b)=>a.product.localeCompare(b.product)||a.color.localeCompare(b.color))};
const materialRows=(materials,filter)=>materials.filter(x=>filter(x));
const matrixHtml=(materials,title)=>{const rows=materialRows(materials,x=>!NO_COLOR.has(norm(x.material).toLowerCase())&&!isHardwareMaterial(x.material));const colors=[...new Set(rows.map(x=>x.color).filter(Boolean))];if(!rows.length)return'<h3>'+title+'</h3><p>Nenhum material.</p>';const groups=new Map();for(const x of rows){const separateBySpec=/^ZÍPER Nº/i.test(x.material);const k=x.material+'|'+x.unit+(separateBySpec?'|'+x.spec:'');let g=groups.get(k);if(!g){g={material:x.material,unit:x.unit,specs:new Set()};groups.set(k,g)}if(x.spec)g.specs.add(x.spec)}const body=[...groups.values()].map(g=>{const vals=colors.map(c=>rows.filter(x=>x.material===g.material&&x.unit===g.unit&&x.color===c&&(!/^ZÍPER Nº/i.test(g.material)||x.spec===[...g.specs][0])).reduce((s,x)=>s+x.qty,0));const specs=[...g.specs].join(' · ');return'<tr><td>'+g.material+'</td><td>'+specs+(g.unit?' ('+g.unit+')':'')+'</td>'+vals.map(v=>'<td>'+fmt(v)+'</td>').join('')+'</tr>'}).join('');return'<h3>'+title+'</h3><table><thead><tr><th>MATERIAL</th><th>ESPECIFICAÇÃO</th>'+colors.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';};
const simpleMaterialHtml=(materials,title,fn)=>{const rows=materialRows(materials,fn);if(!rows.length)return'<h3>'+title+'</h3><p>Nenhum material.</p>';const map=new Map();for(const x of rows){const k=x.material+'|'+x.unit;let g=map.get(k);if(!g)g={material:x.material,unit:x.unit,specs:new Set(),qty:0};if(x.spec)g.specs.add(x.spec);g.qty+=x.qty;map.set(k,g)}const body=[...map.values()].map(g=>'<tr><td>'+g.material+'</td><td>'+[...g.specs].join(' · ')+'</td><td>'+fmt(g.qty)+' '+g.unit+'</td></tr>').join('');return'<h3>'+title+'</h3><table><thead><tr><th>MATERIAL</th><th>ESPECIFICAÇÃO</th><th>TOTAL</th></tr></thead><tbody>'+body+'</tbody></table>';};
function PublicShare({data,loading,error,filters,setFilters,registeredOrders=[]}){
 const[blackTheme,toggleBlackTheme]=useBlackTheme();
 const[desktopView,setDesktopView]=useState(()=>{try{return localStorage.getItem('workneo-android-view')==='desktop'}catch{return false}});
 useEffect(()=>{try{localStorage.setItem('workneo-android-view',desktopView?'desktop':'mobile')}catch{}},[desktopView]);
 const reports=Array.isArray(data?.reports)?data.reports:[],lists=Array.isArray(data?.lists)?data.lists:[],share=data?.share||{};
 const normalizeOrderProgress=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/gi,'').toUpperCase();
 const registeredProgress=useMemo(()=>{
  const byOrder=new Map();
  const normalizeProduct=normalizeOrderProgress;
  const sumByOrderProduct=(source,orderNo,product,qty)=>{
   const orderKey=normalizeOrderProgress(orderNo),productKey=normalizeProduct(product);
   if(!orderKey||!productKey||!qty)return;
   const key=orderKey+'|'+productKey;
   source.set(key,(source.get(key)||0)+Math.max(0,n(qty)));
  };
  // O que ainda está na Lista já foi cortado e sublimado.
  const listedByOrderProduct=new Map(),directSeparationCompletedByOrderProduct=new Map();
  for(const list of lists||[])for(const item of (list.items||[])){
   sumByOrderProduct(listedByOrderProduct,item.pedido,item.product,item.qty);
   if(item.separationCompleted&&isDirectToSeparation(item))sumByOrderProduct(directSeparationCompletedByOrderProduct,item.pedido,item.product,item.qty);
  }
  // O relatório registra peças que saíram da Lista e foram enviadas à costura.
  // Portanto, soma-se o saldo ainda na Lista ao histórico enviado, sem duplicar fontes.
  const sewingByOrderProduct=new Map(),returnedByOrderProduct=new Map();
  for(const report of reports||[])for(const entry of (report.items||[])){
   const key=normalizeOrderProgress(entry.pedido)+'|'+normalizeProduct(entry.product);
   if(key==='|')continue;
   sewingByOrderProduct.set(key,(sewingByOrderProduct.get(key)||0)+Math.max(0,n(entry.qty)));
   returnedByOrderProduct.set(key,(returnedByOrderProduct.get(key)||0)+returnedQtyFor(report,entry));
  }
  for(const order of registeredOrders||[]){
   const orderKey=normalizeOrderProgress(order.order_number);if(!orderKey)continue;
   const rows=(order.workneo_order_items||[]).map(item=>{
    const productKey=normalizeProduct(item.product_name),requested=Math.max(0,n(item.quantity));
    const key=orderKey+'|'+productKey;
    const sentHistory=sewingByOrderProduct.get(key)||0;
    const returned=Math.min(requested,sentHistory,returnedByOrderProduct.get(key)||0);
    const sent=Math.min(requested,sentHistory);
    const sewing=Math.max(0,Math.min(requested,sentHistory)-returned);
    const listed=Math.min(requested,Math.max(0,listedByOrderProduct.get(key)||0));
    const completedAtList=Math.min(requested,listed+sentHistory);
    const manualCut=Math.max(0,n(item.legacy_cut_quantity)+n(item.cut_quantity));
    const cut=Math.min(requested,Math.max(manualCut,completedAtList));
    const explicitSublimated=Math.max(0,n(item.sublimated_quantity));
    const sublimated=Math.min(requested,Math.max(explicitSublimated,completedAtList));
    const pendingCut=Math.max(0,requested-cut);
    // Tudo que ainda não entrou na Lista fica aguardando sublimação.
    // A quantidade na Lista aguarda relatório/envio à costura.
    const awaitingSublimation=Math.max(0,requested-sublimated);
    const directToSeparation=isDirectToSeparation(item);
    const directSeparationQuantity=directToSeparation?Math.min(requested,Math.max(0,n(item.direct_separation_quantity))):0;
    const separationCompleted=directToSeparation?Math.min(directSeparationQuantity,Math.max(0,n(item.separation_completed_quantity),n(directSeparationCompletedByOrderProduct.get(key)||0))):0;
    const awaitingSeparation=directToSeparation?Math.max(0,directSeparationQuantity-separationCompleted):0;
    const sewingRequired=!directToSeparation&&item.sewing_required!==false;
    const pendingToSewing=sewingRequired?listed:0;
    return {product:item.product_name,code:item.product_code||'',color:item.color||'—',quantity:requested,cut,sublimated:Math.max(sublimated,directSeparationQuantity),listed,pendingCut,awaitingSublimation:directToSeparation?Math.max(0,requested-Math.max(sublimated,directSeparationQuantity)):awaitingSublimation,awaitingSeparation,separationCompleted,directSeparationQuantity,sublimator:item.sublimator||'',directToSeparation,sent,sewing,sewingRequired,pendingToSewing,returned,percentCut:requested?cut/requested*100:0,percentSublimated:requested?sublimated/requested*100:0};
   });
   const total=rows.reduce((sum,row)=>sum+row.quantity,0),cut=rows.reduce((sum,row)=>sum+row.cut,0),sublimated=rows.reduce((sum,row)=>sum+row.sublimated,0),pendingCut=rows.reduce((sum,row)=>sum+row.pendingCut,0),awaitingSublimation=rows.reduce((sum,row)=>sum+row.awaitingSublimation,0),awaitingSeparation=rows.reduce((sum,row)=>sum+row.awaitingSeparation,0),separationCompleted=rows.reduce((sum,row)=>sum+row.separationCompleted,0),listed=rows.reduce((sum,row)=>sum+row.listed,0),pendingToSewing=rows.reduce((sum,row)=>sum+row.pendingToSewing,0),sent=rows.reduce((sum,row)=>sum+row.sent,0),sewing=rows.reduce((sum,row)=>sum+row.sewing,0),sewingTotal=rows.reduce((sum,row)=>sum+(row.sewingRequired?row.quantity:0),0);
   byOrder.set(orderKey,{orderNumber:order.order_number,customer:order.customer_name||order.customer||'',rows,total,cut,sublimated,pendingCut,awaitingSublimation,awaitingSeparation,separationCompleted,listed,pendingToSewing,sent,sewing,sewingTotal,percentCut:total?cut/total*100:0,percentSublimated:total?sublimated/total*100:0});
  }
  return byOrder;
 },[registeredOrders,data?.reports,lists]);
 const search=String(filters.search||'').trim().toLowerCase();
 const onlySewing=Boolean(filters.onlySewing),showPending=Boolean(filters.showPending);
 const products=useMemo(()=>[...new Set([...reports.flatMap(r=>(r.items||[]).map(i=>i.product).filter(Boolean)),...lists.flatMap(l=>(l.items||[]).map(i=>i.product).filter(Boolean))])].sort((a,b)=>a.localeCompare(b,'pt-BR',{sensitivity:'base'})),[reports,lists]);
 const costureiras=useMemo(()=>[...new Set(reports.map(r=>r.costureira).filter(Boolean))].sort(),[reports]);
 const sublimadores=useMemo(()=>[...new Set([...reports.flatMap(r=>(r.items||[]).map(i=>i.sublimador)),...lists.flatMap(l=>(l.items||[]).map(i=>i.sublimador))].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR',{sensitivity:'base'})),[reports,lists]);
 const baseRows=useMemo(()=>{
   const clean={...filters};delete clean.search;delete clean.onlySewing;
   return filterProductionRows(data,clean);
 },[data,filters.startDate,filters.endDate,filters.costureira,filters.listId,filters.product]);
 const pendingItems=useMemo(()=>{
   // Pendente é somente o que ainda não foi enviado pela primeira vez.
   // Retornos ficam no campo SEPARAÇÃO e não voltam para o saldo da lista.
   const original=new Map();
   for(const l of lists){
     if(filters.listId&&l.id!==filters.listId)continue;
     for(const item of (l.items||[])){
       if(filters.product&&item.product!==filters.product)continue;
       const color=item.color||'SEM COR';
       const pedido=item.pedido||'SEM PEDIDO';
       const key=[l.id,item.product,color,pedido].join('|');
       const old=original.get(key);
       const qty=Math.max(0,Number(item.qty||0));
       if(old)old.original+=qty;
       else original.set(key,{key,listId:l.id,listName:l.name,product:item.product,color,pedido,cliente:item.cliente||item.customer||'',tracking:item.tracking||item.codigoAcompanhamento||'',original:qty});
     }
   }
   return [...original.values()].map(item=>({...item,pending:item.original})).filter(x=>x.pending>0).sort((a,b)=>norm(a.color).localeCompare(norm(b.color))||a.product.localeCompare(b.product)||a.pedido.localeCompare(b.pedido));
 },[lists,filters.listId,filters.product]);
 const rows=useMemo(()=>{
   const q=search;
   return baseRows.filter(row=>{
     const hay=[row.pedido,row.product,row.costureira,row.listName,row.cliente,row.tracking,row.createdBy?.name,row.createdBy?.email].join(' ').toLowerCase();
     if(q&&!hay.includes(q))return false;
     if(onlySewing&&Number(row.sewingQty||0)<=0)return false;
     return true;
   });
 },[baseRows,search,onlySewing]);
 const filteredPending=useMemo(()=>{
   return pendingItems.filter(item=>{
     if(!search)return true;
     const hay=[item.pedido,item.product,item.color,item.listName,item.cliente,item.tracking].join(' ').toLowerCase();
     return hay.includes(search);
   });
 },[pendingItems,search]);
 const separationReturns=useMemo(()=>{
   const out=[];
   const reportById=new Map(reports.map(report=>[report.id,report]));
   for(const r of reports) for(const ret of (r.returns||[])) for(const item of (ret.items||[])){
     out.push({key:r.id+'|'+ret.id+'|'+(item.itemId||item.product),reportId:r.id,returnId:ret.id,date:ret.date||r.date,product:item.product||'—',color:item.color||'SEM COR',pedido:item.pedido||'—',qty:Number(item.qty||0),costureira:r.costureira||'—',listName:r.listName||'—',archived:Boolean(ret.archived),archivedAt:ret.archivedAt||'',client:item.cliente||'',tracking:item.tracking||''});
   }
   return out.filter(x=>{
     const rr=reportById.get(x.reportId);
     if(filters.listId&&rr?.listId!==filters.listId)return false;
     if(filters.costureira&&x.costureira!==filters.costureira)return false;
     if(filters.startDate&&x.date<filters.startDate)return false;
     if(filters.endDate&&x.date>filters.endDate)return false;
     if(filters.product&&x.product!==filters.product)return false;
     if(search&&!([x.pedido,x.product,x.color,x.costureira,x.listName,x.client,x.tracking].join(' ').toLowerCase().includes(search)))return false;
     return true;
   }).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 },[reports,filters.listId,filters.costureira,filters.startDate,filters.endDate,filters.product,search]);
 const directSeparationEntries=useMemo(()=>[...registeredProgress.values()].flatMap(order=>order.rows.filter(row=>row.directToSeparation&&row.awaitingSeparation>0).map(row=>({key:'direct-'+normalizeOrderProgress(order.orderNumber)+'-'+normalizeOrderProgress(row.product),date:'',product:row.product,color:row.color,pedido:order.orderNumber,qty:row.awaitingSeparation,costureira:row.sublimator||'—',listName:'Pedidos e Corte',archived:false,direct:true}))),[registeredProgress]);
 const pendingSeparationReturns=useMemo(()=>[...separationReturns.filter(x=>!x.archived),...directSeparationEntries.filter(x=>!x.archived)],[separationReturns,directSeparationEntries]);
 const archivedSeparationReturns=useMemo(()=>[...separationReturns.filter(x=>x.archived),...directSeparationEntries.filter(x=>x.archived)],[separationReturns,directSeparationEntries]);
 const total=rows.reduce((s,r)=>s+Number(r.sewingQty||0),0);
 const pendingTotal=filteredPending.reduce((s,r)=>s+r.pending,0);
 const sentByKey=useMemo(()=>{
   const m=new Map();
   for(const r of baseRows){
     const key=[r.listId,r.product,r.color||'SEM COR',r.pedido||'SEM PEDIDO'].join('|');
     m.set(key,(m.get(key)||0)+Number(r.qty||0));
   }
   return m;
 },[baseRows]);
 const orders=useMemo(()=>{
   const map=new Map();
   const add=(pedido,patch)=>{
     const key=pedido||'SEM PEDIDO';
     const old=map.get(key);
     if(old){Object.assign(old,patch);return old}
     const item={pedido:key,cliente:patch.cliente||'',tracking:patch.tracking||'',sent:0,sewing:0,returned:0,pending:0,colors:new Set(),sentRows:[],pendingItems:[]};
     Object.assign(item,patch);map.set(key,item);return item;
   };
   for(const r of baseRows){
     const o=add(r.pedido||'SEM PEDIDO',{cliente:r.cliente||'',tracking:r.tracking||''});
     o.sent+=Number(r.qty||0);o.sewing+=Number(r.sewingQty||0);o.returned+=Number(r.returnedQty||0);o.sentRows.push(r);if(r.color)o.colors.add(r.color);
   }
   for(const p of pendingItems){
     const o=add(p.pedido,{cliente:p.cliente||'',tracking:p.tracking||''});
     o.pending+=p.pending;o.pendingItems.push(p);if(p.color)o.colors.add(p.color);
   }
   for(const registered of registeredOrders||[]){const key=registered.order_number||'SEM PEDIDO';const o=add(key,{cliente:registered.customer||'',tracking:''});o.registered=true;}
   return [...map.values()].filter(o=>{
     // Mostrar somente pedidos com saldo real na costura ou itens ainda pendentes.
     // Pedidos totalmente retornados/baixados não devem ocupar a lista principal.
     if(o.sewing<=0&&o.pending<=0&&!o.registered)return false;
     if(search){
       const hay=[o.pedido,o.cliente,o.tracking,...o.sentRows.map(r=>[r.product,r.listName,r.costureira].join(' ')),...o.pendingItems.map(r=>[r.product,r.color,r.listName].join(' ')),...(registeredProgress.get(normalizeOrderProgress(o.pedido))?.rows||[]).map(r=>[r.product,r.code,r.color].join(' '))].join(' ').toLowerCase();
       if(!hay.includes(search))return false;
     }
     if(onlySewing&&o.sewing<=0)return false;
     const registered=registeredProgress.get(normalizeOrderProgress(o.pedido));
     if(showPending&&o.pending<=0&&!(registered&&(registered.pendingCut>0||registered.awaitingSublimation>0)))return false;
     return true;
   }).sort((a,b)=>String(a.pedido).localeCompare(String(b.pedido),undefined,{numeric:true}));
 },[baseRows,pendingItems,search,onlySewing,showPending,registeredOrders,registeredProgress]);
 const [expandedOrder,setExpandedOrder]=useState('');
 const [expandedStageOrder,setExpandedStageOrder]=useState('');
 const [expandedVisualProducts,setExpandedVisualProducts]=useState({});
 const [orderViewMode,setOrderViewMode]=useState('colors');
 const [trackingTab,setTrackingTab]=useState('pedidos');
 const [showArchivedTrackingSeparation,setShowArchivedTrackingSeparation]=useState(false);
 const [materialsOpen,setMaterialsOpen]=useState(false);
 const [productionPanelOpen,setProductionPanelOpen]=useState(false);
 const [summaryOpen,setSummaryOpen]=useState(false);
 const [historyOpen,setHistoryOpen]=useState(false);
 const filteredReports=useMemo(()=>reports.filter(r=>{
   const date=String(r.date||'');
   const start=filters.startDate||'0000-01-01',end=filters.endDate||'9999-12-31';
   if(date<start||date>end)return false;
   if(filters.costureira&&r.costureira!==filters.costureira)return false;
   if(filters.listId&&r.listId!==filters.listId)return false;
   return true;
 }),[reports,filters.startDate,filters.endDate,filters.costureira,filters.listId]);
 const materialTotals=useMemo(()=>{
   const items=[];
   for(const r of filteredReports)for(const item of (r.items||[])){
     if(filters.product&&item.product!==filters.product)continue;
     items.push(item);
   }
   const mats=calculateMaterials(items),map=new Map();
   for(const m of mats){
     const key=m.material+'|'+m.spec+'|'+m.unit+'|'+m.color;
     const old=map.get(key);if(old)old.qty+=m.qty;else map.set(key,{...m,key});
   }
   return [...map.values()].sort((a,b)=>a.material.localeCompare(b.material)||a.spec.localeCompare(b.spec)||a.color.localeCompare(b.color));
 },[filteredReports,filters.product]);
 const productProductionSummary=useMemo(()=>{
   const start=filters.startDate||'0000-01-01',end=filters.endDate||'9999-12-31';
   const cells=new Map(),period=new Map(),dates=new Set(),pendingByProduct=new Map(),sentByProduct=new Map();
   // Saldo que continua nas listas representa sublimação concluída/aguardando envio à costura.
   for(const list of lists){
     if(filters.listId&&list.id!==filters.listId)continue;
     for(const item of (list.items||[])){
       if(filters.product&&item.product!==filters.product)continue;
       if(filters.sublimador&&item.sublimador!==filters.sublimador)continue;
       if(filters.costureira)continue;
       const date=String(item.createdAt||list.createdAt||today()).slice(0,10);
       if(date<start||date>end)continue;
       const qty=n(item.qty);
       if(qty<=0)continue;
       const product=String(item.product||'—'),key=date+'|'+product;
       cells.set(key,(cells.get(key)||0)+qty);
       period.set(product,(period.get(product)||0)+qty);
       pendingByProduct.set(product,(pendingByProduct.get(product)||0)+qty);
       dates.add(date);
     }
   }
   // Relatórios representam quantidades que já avançaram para a costura.
   for(const report of reports){
     const date=String(report.date||'');
     if(date<start||date>end)continue;
     if(filters.costureira&&report.costureira!==filters.costureira)continue;
     if(filters.listId&&report.listId!==filters.listId)continue;
     for(const item of (report.items||[])){
       if(filters.product&&item.product!==filters.product)continue;
       if(filters.sublimador&&item.sublimador!==filters.sublimador)continue;
       const product=String(item.product||'—'),qty=n(item.qty),key=date+'|'+product;
       cells.set(key,(cells.get(key)||0)+qty);
       period.set(product,(period.get(product)||0)+qty);
       sentByProduct.set(product,(sentByProduct.get(product)||0)+qty);
       dates.add(date);
     }
   }
   const products=[...period.keys()].sort((a,b)=>a.localeCompare(b));
   const daily=[...dates].sort((a,b)=>a.localeCompare(b)).map(date=>({date,values:products.map(product=>({product,qty:cells.get(date+'|'+product)||0})),total:products.reduce((sum,product)=>sum+(cells.get(date+'|'+product)||0),0)}));
   const pendingTotal=[...pendingByProduct.values()].reduce((sum,qty)=>sum+qty,0);
   const sentTotal=[...sentByProduct.values()].reduce((sum,qty)=>sum+qty,0);
   return {daily,products,period:products.map(product=>({product,qty:period.get(product)||0,pending:pendingByProduct.get(product)||0,sent:sentByProduct.get(product)||0})),total:pendingTotal+sentTotal,pendingTotal,sentTotal};
 },[lists,reports,filters.startDate,filters.endDate,filters.costureira,filters.listId,filters.product,filters.sublimador]);
 const statusFor=o=>{const registered=registeredProgress.get(normalizeOrderProgress(o.pedido));if(o.returned>0&&o.sewing>0)return'PARCIAL · COSTURA + SEPARAÇÃO';if(o.returned>0)return'EM SEPARAÇÃO';if(o.sewing>0&&registered?.listed>0)return'PARCIAL · COSTURA + AGUARDANDO COSTURA';if(o.sewing>0)return'NA COSTURA';if(registered?.listed>0)return'AGUARDANDO COSTURA';if(registered?.awaitingSublimation>0)return'AGUARDANDO SUBLIMAÇÃO';return o.pending>0?'AGUARDANDO COSTURA':'CONCLUÍDO'};
 const setFilter=(patch)=>setFilters({...filters,...patch});
 const resetFilters=()=>setFilters({startDate:'',endDate:'',costureira:share.share_type==='seamstress'?(share.costureira||''):'',product:'',sublimador:'',listId:share.share_type==='list'?(share.list_id||''):'',search:'',onlySewing:false});
 const scrollTo=id=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});
 const csvEscape=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const exportCsv=()=>{
   const header=['DATA','PRODUTO','ENVIADO','RETORNOU','NA COSTURA','COR','Nº PEDIDO','CLIENTE','ACOMPANHAMENTO','COSTUREIRA','LISTA','LANÇADO POR'];
   const body=rows.map(r=>[r.date,r.product,r.qty,r.returnedQty,r.sewingQty,r.color,r.pedido,r.cliente,r.tracking,r.costureira,r.listName,r.createdBy?.name||r.createdBy?.email||'']);
   const pendingHeader=['COR','PRODUTO','Nº PEDIDO','LISTA','PENDENTE'];
   const pendingBody=filteredPending.map(p=>[p.color,p.product,p.pedido,p.listName,p.pending]);
   const csv=[header,...body,[],pendingHeader,...pendingBody].map(row=>row.map(csvEscape).join(';')).join('\\r\\n');
   const blob=new Blob(["\ufeff"+csv],{type:'text/csv;charset=utf-8;'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='WORKNEO-acompanhamento-'+today()+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const printPage=()=>window.print();
 if(loading&&!data)return <main className="page"><section className="panel"><div className="empty">Carregando acompanhamento...</div></section></main>;
 if(error&&!data)return <main className="page"><section className="panel"><div className="empty"><h2>ERRO NO ACOMPANHAMENTO</h2><p>{error}</p><button className="primary" onClick={()=>window.location.reload()}>🔄 RECARREGAR</button></div></section></main>;
 const scopeLabel=share.share_type==='list'?'Lista específica':share.share_type==='seamstress'?'Costureira específica':'Produção geral';
 return <main className="page tracking-page">
   <section className="panel tracking-hero" id="inicio">
     <div className="section-head"><div><div className="eyebrow">🔗 ACOMPANHAMENTO DE PRODUÇÃO</div><h2>{scopeLabel}</h2><p>Consulte pedidos, etapas de corte/costura e materiais em uma única tela.</p></div><div className="status status-online">● ONLINE</div></div>
     <div className="tracking-actions">
       <button className="secondary-action" onClick={()=>scrollTo('pedidos')}>📦 PEDIDOS</button>
       <button className={'secondary-action '+(trackingTab==='separacao'?'active':'')} onClick={()=>{setTrackingTab('separacao');scrollTo('separacao')}}>📦 SEPARAÇÃO <b>({pendingSeparationReturns.length})</b></button>
       <button className="secondary-action" onClick={()=>scrollTo('pendentes')}>⏳ PENDENTES</button>
       <button className="secondary-action" onClick={()=>scrollTo('materiais')}>🧵 MATÉRIAS-PRIMAS</button>
       <button className="secondary-action" onClick={()=>scrollTo('resumo')}>📊 RESUMO</button>
       <button className="secondary-action" onClick={exportCsv}>⬇ EXPORTAR CSV</button>
       <button className="secondary-action" onClick={printPage}>🖨 IMPRIMIR</button>
       
     </div>
     <div className="tracking-search">
       <label className="search-field"><span>🔎</span><input value={filters.search||''} onChange={e=>{setFilter({search:e.target.value,product:''});setProductionPanelOpen(false);if(e.target.value.trim())window.setTimeout(()=>document.getElementById('resultados-busca')?.scrollIntoView({behavior:'smooth',block:'start'}),120)}} placeholder="Pesquisar pedido, cliente ou código de acompanhamento" aria-label="Pesquisar pedido, cliente ou código de acompanhamento"/>{filters.search&&<button type="button" className="clear-search" onClick={()=>setFilter({search:''})} aria-label="Limpar busca">×</button>}</label>
       <label className="tracking-toggle"><input type="checkbox" checked={onlySewing} onChange={e=>setFilter({onlySewing:e.target.checked})}/><span>Mostrar apenas pedidos na Costura</span></label>
     </div>
     <div className="status-filters" role="group" aria-label="Filtro rápido de status">
       <button className={!onlySewing&&!filters.showPending?'active':''} onClick={()=>setFilter({onlySewing:false,showPending:false})}>TODOS</button>
       <button className={onlySewing?'active':''} onClick={()=>setFilter({onlySewing:true,showPending:false})}>NA COSTURA</button>
       <button className={filters.showPending?'active':''} onClick={()=>setFilter({onlySewing:false,showPending:true})}>PENDENTES</button>
     </div>
     <div className="form-grid tracking-filters">
       <label>DATA INICIAL<input type="date" min={share.start_date||undefined} max={share.end_date||undefined} value={filters.startDate||''} onChange={e=>setFilter({startDate:e.target.value})}/></label>
       <label>DATA FINAL<input type="date" min={share.start_date||undefined} max={share.end_date||undefined} value={filters.endDate||''} onChange={e=>setFilter({endDate:e.target.value})}/></label>
       <label>COSTUREIRA<select disabled={share.share_type==='seamstress'} value={filters.costureira||''} onChange={e=>setFilter({costureira:e.target.value})}><option value="">Todas</option>{costureiras.map(x=><option key={x}>{x}</option>)}</select></label>
       <label>PRODUTO<select value={filters.product||''} onChange={e=>setFilter({product:e.target.value})}><option value="">Todos</option>{products.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>SUBLIMADOR<select value={filters.sublimador||''} onChange={e=>setFilter({sublimador:e.target.value})}><option value="">Todos</option>{sublimadores.map(x=><option key={x}>{x}</option>)}</select></label>
       <label>LISTA<select disabled={share.share_type==='list'} value={filters.listId||''} onChange={e=>setFilter({listId:e.target.value})}><option value="">Todas</option>{lists.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
     </div>
     <div className="actions"><button className="primary" onClick={resetFilters}>🔄 LIMPAR FILTROS</button></div>
   </section>

   <section className="panel" id="pedidos">
     <div className="section-head"><div><div className="eyebrow">🏭 VISÃO GERAL DA FÁBRICA</div><h2>Etapas de Produção</h2><p>Acompanhe cada produto do pedido até o retorno da costura. Os números são atualizados pelos lançamentos existentes.</p></div></div>
     {(()=>{
       const visibleOrders=[...registeredProgress.values()].filter(order=>!search||[order.orderNumber,order.customer,...order.rows.map(row=>row.product+' '+row.code)].join(' ').toLowerCase().includes(search));
       if(!visibleOrders.length)return <div className="empty">Nenhum pedido cadastrado por PDF corresponde à pesquisa.</div>;
       return <div className="visual-order-list">{visibleOrders.map(order=>{
         const sewingPercent=order.sewingTotal?Math.min(100,order.sent/order.sewingTotal*100):100;
         const pendingCutTotal=order.rows.reduce((sum,row)=>sum+row.pendingCut,0);
         const pendingSublimationTotal=order.rows.reduce((sum,row)=>sum+row.awaitingSublimation,0);
         const pendingSewingTotal=order.rows.filter(row=>!row.directToSeparation).reduce((sum,row)=>sum+Math.max(0,row.quantity-row.sent),0);
         const pendingReturnTotal=order.rows.filter(row=>!row.directToSeparation).reduce((sum,row)=>sum+Math.max(0,row.sewing-row.returned),0);
         return <article className="visual-order-card" key={'stages-'+normalizeOrderProgress(order.orderNumber)}>
           <header className="visual-order-head">
             <div className="visual-order-ident"><span className="visual-order-kicker">PEDIDO</span><strong>#{order.orderNumber}</strong><span>{order.customer||'Cliente não informado'}</span></div>
             <div className="visual-order-total"><strong>{fmt(order.total)}</strong><span>PEÇAS NO PEDIDO</span></div>
           </header>
           <div className="visual-order-overview">
             <div><span>✂️ CORTE</span><strong>{order.percentCut.toFixed(0)}%</strong><div className="visual-mini-track"><i style={{width:Math.min(100,order.percentCut)+'%'}}/></div></div>
             <div><span>🎨 SUBLIMAÇÃO</span><strong>{order.percentSublimated.toFixed(0)}%</strong><div className="visual-mini-track sublimation"><i style={{width:Math.min(100,order.percentSublimated)+'%'}}/></div></div>
             <div><span>🧵 ENVIO À COSTURA</span><strong>{sewingPercent.toFixed(0)}%</strong><div className="visual-mini-track sewing"><i style={{width:sewingPercent+'%'}}/></div></div>
           </div>
           <div className="visual-pending-summary">
             <div className="visual-pending-heading"><strong>⚠️ O QUE FALTA</strong><span>Priorize as etapas com peças pendentes</span></div>
             <div className="visual-pending-grid">
               <div className={pendingCutTotal?'has-pending':''}><span>✂️ FALTA CORTAR</span><b>{fmt(pendingCutTotal)}</b></div>
               <div className={pendingSublimationTotal?'has-pending':''}><span>🎨 AGUARDANDO SUBLIMAÇÃO</span><b>{fmt(pendingSublimationTotal)}</b></div>
               <div className={pendingSewingTotal?'has-pending':''}><span>📋 FALTA ENVIAR À COSTURA</span><b>{fmt(pendingSewingTotal)}</b></div>
               <div className={pendingReturnTotal?'has-pending':''}><span>📦 FALTA RETORNAR</span><b>{fmt(pendingReturnTotal)}</b></div>
             </div>
           </div>
           <div className="visual-product-list">{order.rows.map((row,i)=>{
             const productKey=normalizeOrderProgress(order.orderNumber)+'-'+i;
             const productExpanded=!!expandedVisualProducts[productKey];
             const stages=[
               {key:'cut',icon:'✂️',name:'CORTE',done:row.cut,pending:row.pendingCut,detail:row.pendingCut>0?'FALTA CORTAR':'CONCLUÍDO',tone:'cut'},
               {key:'sublimation',icon:'🎨',name:'SUBLIMAÇÃO',done:row.sublimated,pending:row.awaitingSublimation,detail:row.awaitingSublimation>0?'AGUARDANDO':'CONCLUÍDO',tone:'sublimation'}
             ];
             if(row.directToSeparation){
               stages.push({key:'separation',icon:'📦',name:'SEPARAÇÃO',done:row.separationCompleted,pending:row.awaitingSeparation,detail:row.awaitingSeparation>0?'AGUARDANDO SEPARAÇÃO':'CONCLUÍDO',tone:'separation'});
             }else{
               stages.push(
                 {key:'waiting',icon:'📋',name:'AGUARDANDO COSTURA',done:row.sent,pending:Math.max(0,row.quantity-row.sent),detail:row.listed>0?'NA FILA DE ENVIO':row.sent>0?'ENVIO INICIADO':'AGUARDANDO',tone:'waiting'},
                 {key:'sewing',icon:'🧵',name:'NA COSTURA',done:row.sewing,pending:Math.max(0,row.quantity-row.sewing),detail:row.sewing>0?'COM A COSTUREIRA':'AINDA NÃO RECEBIDO',tone:'sewing'},
                 {key:'separation',icon:'📦',name:'SEPARAÇÃO',done:row.returned,pending:Math.max(0,row.quantity-row.returned),detail:row.returned>0?'RETORNOU DA COSTURA':'AGUARDANDO RETORNO',tone:'separation'}
               );
             }
             const nextPending=stages.find(stage=>stage.pending>0);
             return <section className={'visual-product-card '+(productExpanded?'is-expanded':'is-collapsed')} key={'visual-product-'+i}>
               <button type="button" className="visual-product-head visual-product-toggle" onClick={()=>setExpandedVisualProducts(current=>({...current,[productKey]:!current[productKey]}))} aria-expanded={productExpanded}>
                 <div className="visual-product-title"><span className="visual-product-kicker">PRODUTO {i+1}</span><h3>{row.product}</h3><small>{row.code?row.code+' · ':''}{row.color!=='—'?'COR '+row.color+' · ':''}{row.directToSeparation?'VAI DIRETO PARA SEPARAÇÃO':'PASSA PELA COSTURA'}</small></div>
                 <div className="visual-product-quick"><span className="visual-product-quantity"><strong>{fmt(row.quantity)}</strong><small>PEÇAS</small></span><span className={'visual-product-pending '+(nextPending?'has-pending':'')}>{nextPending?'PRÓXIMA: '+nextPending.name+' · '+fmt(nextPending.pending):'✓ SEM PENDÊNCIAS'}</span><span className="visual-product-chevron">{productExpanded?'▲':'▼'}</span></div>
               </button>
               {productExpanded&&<div className="visual-stage-grid">{stages.map(stage=>{
                 const percent=row.quantity?Math.min(100,stage.done/row.quantity*100):0;
                 const isComplete=stage.done>=row.quantity&&row.quantity>0;
                 return <div className={'visual-stage visual-stage-'+stage.tone} key={stage.key}>
                   <div className="visual-stage-title"><span>{stage.icon}</span><b>{stage.name}</b></div>
                   <strong className="visual-stage-number">{fmt(stage.done)} <small>/ {fmt(row.quantity)}</small></strong>
                   <div className="visual-stage-track"><i style={{width:percent+'%'}}/></div>
                   <span className={'visual-stage-status '+(isComplete?'is-complete':stage.done>0?'is-progress':'is-waiting')}>{isComplete?'✓ CONCLUÍDO':stage.detail}</span>
                   {stage.pending>0&&<span className="visual-stage-pending">FALTAM {fmt(stage.pending)}</span>}
                 </div>;
               })}</div>}
             </section>;
           })}</div>
           <footer className="visual-order-foot"><span>✂️ Cortadas: <b>{fmt(order.cut)} / {fmt(order.total)}</b></span><span>🎨 Sublimadas: <b>{fmt(order.sublimated)} / {fmt(order.total)}</b></span><span>🧵 Na costura: <b>{fmt(order.sewing)}</b></span><span>📦 Em separação: <b>{fmt(order.returned+order.awaitingSeparation)}</b></span></footer>
         </article>;
       })}</div>;
     })()}
     <div className="section-head" style={{marginTop:22}}><div><div className="eyebrow">📦 CONTROLE POR PEDIDO</div><h2>Pedidos / Produção</h2><p>Clique em um pedido para expandir os detalhes e alternar entre totais e cores.</p></div></div>
     {orders.length?<div className="order-list">{orders.map(order=>{
       const status=statusFor(order),open=expandedOrder===order.pedido,registered=registeredProgress.get(normalizeOrderProgress(order.pedido));
       const sewingSent=registered?registered.rows.reduce((sum,row)=>sum+row.sent,0):0;
       const percentSewing=registered?.sewingTotal?Math.min(100,sewingSent/registered.sewingTotal*100):0;
       const productTotals=[...(()=>{const map=new Map();for(const r of order.sentRows){const key=norm(r.product||'—');const old=map.get(key)||{product:r.product||'—',sent:0,returned:0,sewing:0,pending:0};old.sent+=n(r.qty);old.returned+=n(r.returnedQty);old.sewing+=n(r.sewingQty);map.set(key,old)}for(const p of order.pendingItems){const key=norm(p.product||'—');const old=map.get(key)||{product:p.product||'—',sent:0,returned:0,sewing:0,pending:0};old.pending+=n(p.pending);map.set(key,old)}return map.values()})()];
       const pendingByProduct=[...order.pendingItems.reduce((map,p)=>{const key=norm(p.product||'—');const old=map.get(key)||{product:p.product||'—',qty:0};old.qty+=n(p.pending);map.set(key,old);return map},new Map()).values()];
       return <article className={'order-card '+(open?'expanded':'')} key={order.pedido}>
         <button className="order-header" onClick={()=>setExpandedOrder(open?'':order.pedido)} aria-expanded={open}>
           <div className="order-main"><strong>{order.pedido==='SEM PEDIDO'?'Pedido sem número':'Pedido '+order.pedido}</strong>{order.cliente&&<span>{order.cliente}</span>}{order.tracking&&<small>🔗 {order.tracking}</small>}</div>
           <div className="order-meta"><span className={'badge badge-'+status.toLowerCase().replace(/\s+/g,'-')}>{status==='NA COSTURA'?'✓ Na Costura':status==='PARCIAL'?'↗ Parcial — Costura + Pendente':status==='RETORNADO'?'↩ Retornado à Separação':status==='AGUARDANDO CORTE'?'⚠ Aguardando Corte':status==='AGUARDANDO SUBLIMAÇÃO'?'◷ Aguardando Sublimação':status==='SUBLIMADO'?'✓ Sublimado':'⚠ Pendente em Corte/Preparação'}</span>{registered?<div className="order-progress-indicators" style={{display:'flex',gap:7,flexWrap:'wrap',justifyContent:'flex-end'}}><span title="Percentual de peças cortadas" style={{fontSize:12,fontWeight:800,color:'#0d9488'}}>✂ Corte {registered.percentCut.toFixed(1).replace('.',',')}%</span><span title="Percentual de peças sublimadas" style={{fontSize:12,fontWeight:800,color:'#16a36a'}}>🎨 Sublimação {registered.percentSublimated.toFixed(1).replace('.',',')}%</span><span title="Percentual do pedido encaminhado à costura" style={{fontSize:12,fontWeight:800,color:'#60a5fa'}}>🧵 Costura {percentSewing.toFixed(1).replace('.',',')}%</span></div>:<b>{fmt(order.sent+order.pending)+' peças enviadas / pendentes'}</b>}<span className="chevron">{open?'▲':'▼'}</span></div>
         </button>
         {registered&&<div className="registered-order-progress" style={{padding:'10px 14px 13px',borderTop:'1px solid rgba(120,140,160,.22)'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><strong style={{fontSize:13}}>COMO ESTÁ ESTE PEDIDO?</strong><b style={{fontSize:18,color:'#16a36a'}}>{registered.percentCut.toFixed(1).replace('.',',')}%</b></div>
          <div style={{fontSize:12,fontWeight:700,marginTop:8}}>CORTE · {registered.percentCut.toFixed(1).replace('.',',')}%</div>
          <div style={{height:8,background:'#334155',borderRadius:20,overflow:'hidden',margin:'5px 0 9px'}}><div style={{height:'100%',width:registered.percentCut+'%',background:'#0d9488',borderRadius:20}}/></div>
          <div style={{fontSize:12,fontWeight:700}}>SUBLIMAÇÃO · {registered.percentSublimated.toFixed(1).replace('.',',')}%</div>
          <div style={{height:8,background:'#334155',borderRadius:20,overflow:'hidden',margin:'5px 0 7px'}}><div style={{height:'100%',width:registered.percentSublimated+'%',background:'#16a36a',borderRadius:20}}/></div>
          <small>{fmt(registered.cut)} de {fmt(registered.total)} peças cortadas · {fmt(registered.sublimated)} sublimadas · {registered.customer||'Cliente não informado'}</small>
          <div className="detail-grid" style={{marginTop:10}}>
           <div><span>✂️ FALTA CORTAR</span><b>{fmt(registered.pendingCut)}</b></div>
           <div><span>🎨 AINDA NÃO ENTROU NA LISTA · AGUARDANDO SUBLIMAÇÃO</span><b>{fmt(registered.awaitingSublimation)}</b></div>
           <div><span>📋 NA LISTA · AGUARDANDO COSTURA</span><b>{fmt(registered.rows.filter(r=>r.sewingRequired).reduce((s,r)=>s+r.listed,0))}</b></div>
           <div><span>📦 PORTA COPOS / MOUSE PAD · AGUARDANDO SEPARAÇÃO</span><b>{fmt(registered.awaitingSeparation)}</b></div>
           <div><span>✅ PORTA COPOS / MOUSE PAD · SEPARAÇÃO CONCLUÍDA</span><b>{fmt(registered.separationCompleted)}</b></div>
           <div><span>🧵 ESTÁ COM A COSTUREIRA</span><b>{fmt(registered.sewing)}</b></div>
           <div><span>📦 VOLTOU · AGUARDANDO SEPARAÇÃO</span><b>{fmt(registered.returned)}</b></div>
          </div>
         </div>}
         {open&&<div className="order-details">
           {registered&&<div className="detail-block"><h3>📋 Corte e sublimação do pedido cadastrado</h3><div className="table-wrap compact"><table><thead><tr><th>PRODUTO</th><th>PEDIDO (PDF)</th><th>CORTADO</th><th>FALTA CORTAR</th><th>AGUARDANDO SUBLIMAÇÃO (FORA DA LISTA)</th><th>AGUARDANDO COSTURA (NA LISTA)</th><th>AGUARDANDO SEPARAÇÃO (PCOPO / MPAD)</th><th>SEPARAÇÃO CONCLUÍDA</th><th>ENVIADO À COSTURA</th><th>NA COSTURA</th><th>EM SEPARAÇÃO (RETORNOU)</th><th>FALTA ENVIAR À COSTURA</th><th>STATUS</th></tr></thead><tbody>{registered.rows.map((r,i)=><tr key={r.product+'-'+i}><td><b>{r.product}</b><small>{r.code}{r.color!=='—'?' · '+r.color:''}</small></td><td>{fmt(r.quantity)}</td><td>{fmt(r.cut)}</td><td><b style={{color:r.pendingCut>0?'#dc6b35':'#16a36a'}}>{fmt(r.pendingCut)}</b></td><td>{fmt(r.awaitingSublimation)}</td><td><b>{fmt(r.sewingRequired?r.listed:0)}</b></td><td><b style={{color:r.awaitingSeparation>0?'#f59e0b':'inherit'}}>{fmt(r.awaitingSeparation)}</b></td><td>{fmt(r.separationCompleted)}</td><td>{fmt(r.sent)}</td><td><b>{fmt(r.sewing)}</b></td><td>{fmt(r.returned)}</td><td><b style={{color:r.pendingToSewing>0?'#dc6b35':'#16a36a'}}>{fmt(r.pendingToSewing)}</b></td><td>{[r.awaitingSublimation>0?fmt(r.awaitingSublimation)+' aguardando sublimação':'',r.sewingRequired&&r.listed>0?fmt(r.listed)+' aguardando costura':'',r.awaitingSeparation>0?fmt(r.awaitingSeparation)+' aguardando separação':'',r.separationCompleted>0?fmt(r.separationCompleted)+' separadas':'',r.sewing>0?fmt(r.sewing)+' na costura':'',r.returned>0?fmt(r.returned)+' em separação':''].filter(Boolean).join(' · ')||'Todas as peças encaminhadas'}</td></tr>)}</tbody></table></div></div>}
           <div className="order-view-switch" role="group" aria-label="Modo de visualização do pedido"><button type="button" className={orderViewMode==='totals'?'active':''} onClick={()=>setOrderViewMode('totals')}>🔢 TOTAL DE PEÇAS</button><button type="button" className={orderViewMode==='colors'?'active':''} onClick={()=>setOrderViewMode('colors')}>🎨 VER POR COR</button></div>
           <div className="detail-grid"><div><span>TOTAL ENVIADO À COSTURA</span><b>{fmt(order.sent)}</b></div><div><span>AINDA NA COSTURA</span><b>{fmt(order.sewing)}</b></div><div><span>RETORNOU</span><b>{fmt(order.returned)}</b></div><div><span>PENDENTE DE ENVIO</span><b>{fmt(order.pending)}</b></div>{orderViewMode==='colors'&&<div><span>CORES</span><b>{[...order.colors].join(', ')||'—'}</b></div>}</div>
           {orderViewMode==='totals'?<div className="detail-block"><h3>📦 Produtos consolidados — sem separar por cor</h3><div className="table-wrap compact"><table><thead><tr><th>PRODUTO</th><th>ENVIADO À COSTURA</th><th>RETORNOU</th><th>AINDA NA COSTURA</th><th>PENDENTE DE ENVIO</th><th>TOTAL DO PEDIDO</th></tr></thead><tbody>{productTotals.map((r,i)=><tr key={r.product+'-'+i}><td><b>{r.product}</b></td><td>{fmt(r.sent)}</td><td>{fmt(r.returned)}</td><td><b>{fmt(r.sewing)}</b></td><td>{fmt(r.pending)}</td><td><b>{fmt(r.sent+r.pending)}</b></td></tr>)}</tbody></table></div></div>:order.sentRows.length>0&&<div className="detail-block"><h3>✓ Enviado para Costura — detalhado por cor</h3><div className="table-wrap compact"><table><thead><tr><th>PRODUTO</th><th>ENVIADO</th><th>RETORNOU</th><th>NA COSTURA</th><th>COR</th><th>COSTUREIRA</th><th>DATA</th></tr></thead><tbody>{order.sentRows.map((r,i)=><tr key={i}><td>{r.product}</td><td>{fmt(r.qty)}</td><td>{fmt(r.returnedQty)}</td><td><b>{fmt(r.sewingQty)}</b></td><td>{r.color||'—'}</td><td>{r.costureira||'—'}</td><td>{fmtDate(r.date)}</td></tr>)}</tbody></table></div></div>}
           {orderViewMode==='colors'&&order.pendingItems.length>0&&<div className="detail-block"><h3>⏳ Ainda pendente</h3><div className="pending-mini">{orderViewMode==='totals'?pendingByProduct.map((p,i)=><div className="pending-line" key={p.product+'-'+i}><b>{p.product}</b><strong>{fmt(p.qty)} peças</strong></div>):order.pendingItems.map((p,i)=><div className="pending-line" key={p.key+'-'+i}><span className="color-dot">{p.color}</span><b>{p.product}</b><span>{fmt(p.pending)} peças</span>{p.listName&&<small>{p.listName}</small>}</div>)}</div></div>}
         </div>}
       </article>
     })}</div>:<div className="empty">Nenhum pedido encontrado com os filtros atuais.</div>}
   </section>

   <section className="panel tracking-separation-panel" id="separacao">
     <div className="section-head"><div><div className="eyebrow">📦 RETORNOS DA COSTURA</div><h2>SEPARAÇÃO</h2><p>Peças que retornaram da costura e aguardam conferência. Depois de conferidas, elas podem ser arquivadas no sistema.</p></div><div className="summary-card separation-live"><span>AGUARDANDO CONFERÊNCIA</span><b>{fmt(pendingSeparationReturns.reduce((s,x)=>s+x.qty,0))}</b><small>{pendingSeparationReturns.length} retorno(s)</small></div></div>
     <div className="status-filters"><button className={!showArchivedTrackingSeparation?'active':''} onClick={()=>setShowArchivedTrackingSeparation(false)}>PENDENTES ({pendingSeparationReturns.length})</button><button className={showArchivedTrackingSeparation?'active':''} onClick={()=>setShowArchivedTrackingSeparation(true)}>ARQUIVADOS ({archivedSeparationReturns.length})</button></div>
     {(showArchivedTrackingSeparation?archivedSeparationReturns:pendingSeparationReturns).length?<div className="table-wrap"><table><thead><tr><th>DATA</th><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>QTD. RETORNO</th><th>COSTUREIRA</th><th>LISTA</th><th>STATUS</th></tr></thead><tbody>{(showArchivedTrackingSeparation?archivedSeparationReturns:pendingSeparationReturns).map(x=><tr key={x.key}><td>{fmtDate(x.date)}</td><td><b>{x.product}</b></td><td>{x.color}</td><td>{x.pedido}</td><td><strong>{fmt(x.qty)}</strong></td><td>{x.costureira}</td><td>{x.listName}</td><td><span className={x.archived?'badge badge-returned':'badge badge-pending'}>{x.archived?'✓ CONFERIDO / ARQUIVADO':'⏳ AGUARDANDO CONFERÊNCIA'}</span></td></tr>)}</tbody></table></div>:<div className="empty">{showArchivedTrackingSeparation?'Nenhum retorno arquivado encontrado.':'Nenhuma peça aguardando conferência na SEPARAÇÃO.'}</div>}
   </section>

   <section className="panel" id="pendentes">
     <div className="section-head"><div><div className="eyebrow">⏳ ETAPA ANTERIOR À COSTURA</div><h2>Itens / Pedidos Pendentes de Envio</h2><p>Todos os itens abaixo estão agrupados estritamente por COR.</p></div></div>
     {filteredPending.length?<div className="color-groups">{[...new Set(filteredPending.map(x=>x.color))].sort((a,b)=>norm(a).localeCompare(norm(b))).map(color=>{
       const group=filteredPending.filter(x=>x.color===color),qty=group.reduce((s,x)=>s+x.pending,0);
       return <article className="color-group" key={color}><div className="color-group-head"><div><span className="color-label">{color}</span><strong>{fmt(qty)} peças pendentes</strong></div><span className="badge badge-pending">{group.length} itens</span></div><div className="color-items">{group.map(p=><button className="color-item" key={p.key} onClick={()=>setExpandedOrder(p.pedido)}><span><b>{p.product}</b><small>{p.pedido==='SEM PEDIDO'?'Sem nº de pedido':'Pedido '+p.pedido} · {p.listName}</small></span><strong>{fmt(p.pending)}</strong></button>)}</div></article>
     })}</div>:<div className="empty">Nenhum item pendente de envio nos filtros atuais.</div>}
   </section>


   {search.trim()&&<section className="panel search-results-panel" id="resultados-busca">
    <div className="section-head"><div><div className="eyebrow">🔎 RESULTADOS DA BUSCA</div><h2>Pedido pesquisado: “{search}”</h2><p>Resumo simples: veja quanto já foi enviado para a costura e quanto ainda falta.</p></div><div className="badge badge-pending">{filteredPending.length+rows.length} registro(s) no histórico</div></div>
    {registeredOrders.filter(order=>{
      const q=normalizeOrderProgress(search);
      return q&&(normalizeOrderProgress(order.order_number).includes(q)||String(order.customer_name||order.customer||'').toLowerCase().includes(search));
    }).map(order=>{
      const progress=registeredProgress.get(normalizeOrderProgress(order.order_number));
      if(!progress)return null;
      const sewingRows=progress.rows.filter(row=>row.sewingRequired);
      const totalToSend=sewingRows.reduce((sum,row)=>sum+row.quantity,0);
      const sentToSewing=sewingRows.reduce((sum,row)=>sum+Math.min(row.quantity,row.sent),0);
      const missingToSend=Math.max(0,totalToSend-sentToSewing);
      const percentSent=totalToSend?Math.min(100,sentToSewing/totalToSend*100):100;
      return <div className="detail-block" key={order.id||order.order_number} style={{margin:'12px 0 20px',padding:16,border:'1px solid rgba(100,160,210,.35)',borderRadius:14,background:'rgba(15,35,58,.35)'}}>
       <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 4px'}}>📦 PEDIDO {order.order_number}</h3><small>{order.customer_name||order.customer||'Cliente não informado'} · resumo do PDF comparado com os envios reais</small></div><strong style={{fontSize:26,color:percentSent>=100?'#16a36a':'#38bdf8'}}>{percentSent.toFixed(1).replace('.',',')}%</strong></div>
       <div style={{marginTop:14,fontWeight:800,fontSize:13}}>🧵 DO QUE PRECISA IR PARA A COSTURA, QUANTO JÁ FOI ENVIADO?</div>
       <div style={{height:18,display:'flex',overflow:'hidden',borderRadius:20,background:'#334155',margin:'8px 0'}}><div title={fmt(sentToSewing)+' enviados'} style={{width:percentSent+'%',background:'linear-gradient(90deg,#0d9488,#22c55e)',transition:'width .25s'}}/></div>
       <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10}}>
        <div className="summary-card"><span>✅ JÁ ENVIADOS</span><b>{fmt(sentToSewing)}</b><small>de {fmt(totalToSend)} peças</small></div>
        <div className="summary-card"><span>⏳ AINDA FALTAM</span><b>{fmt(missingToSend)}</b><small>peças para enviar</small></div>
        <div className="summary-card"><span>📦 TOTAL QUE VAI À COSTURA</span><b>{fmt(totalToSend)}</b><small>conforme o PDF</small></div>
       </div>
       <h3 style={{margin:'18px 0 8px'}}>🔍 CONFERÊNCIA DE CADA PRODUTO</h3>
       <p style={{margin:'0 0 10px',fontSize:12}}>Compare a quantidade do PDF com o que já foi enviado. Verde = completo. Laranja = ainda falta enviar.</p>
       <div className="table-wrap compact"><table><thead><tr><th>PRODUTO</th><th>NO PEDIDO (PDF)</th><th>JÁ ENVIADO</th><th>FALTA ENVIAR</th><th>SITUAÇÃO</th></tr></thead><tbody>{progress.rows.map((row,i)=>{
        const sent=Math.min(row.quantity,row.sent);
        const missing=row.sewingRequired?Math.max(0,row.quantity-sent):0;
        const done=!row.sewingRequired||missing===0;
        const situations=[];if(row.awaitingSublimation>0)situations.push(fmt(row.awaitingSublimation)+' AGUARDANDO SUBLIMAÇÃO');if(row.directToSeparation){if(row.awaitingSeparation>0)situations.push(fmt(row.awaitingSeparation)+' AGUARDANDO SEPARAÇÃO');if(row.separationCompleted>0)situations.push(fmt(row.separationCompleted)+' SEPARAÇÃO CONCLUÍDA')}else{if(row.listed>0)situations.push(fmt(row.listed)+' AGUARDANDO COSTURA');if(row.sewing>0)situations.push(fmt(row.sewing)+' NA COSTURA');if(row.returned>0)situations.push(fmt(row.returned)+' EM SEPARAÇÃO')}const situation=situations.join(' · ')||(done?'✓ COMPLETO':'AGUARDANDO COSTURA');
        return <tr key={row.product+'-'+i}><td><b>{row.product}</b><small>{row.code||''}</small></td><td>{fmt(row.quantity)}</td><td><b>{fmt(sent)}</b></td><td><b style={{color:missing>0?'#f59e0b':'#16a36a'}}>{fmt(missing)}</b></td><td><strong style={{color:row.awaitingSublimation>0||row.awaitingSeparation>0?'#f59e0b':'#16a36a'}}>{situation}</strong></td></tr>;
       })}</tbody></table></div>
      </div>;
    })}
    {filteredPending.length>0&&<><h3>⏳ ITENS NA LISTA — AGUARDANDO ENVIO</h3><div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>QUANTIDADE NA LISTA</th><th>COR</th><th>Nº PEDIDO</th><th>LISTA</th></tr></thead><tbody>{filteredPending.map(p=><tr key={p.key}><td><b>{p.product}</b></td><td><b>{fmt(p.pending)}</b></td><td>{p.color}</td><td>{p.pedido}</td><td>{p.listName}</td></tr>)}</tbody></table></div></>}
    {rows.length>0&&<><h3>🧵 HISTÓRICO — QUEM RECEBEU AS PEÇAS</h3><div className="table-wrap"><table><thead><tr><th>DATA DE ENVIO</th><th>PRODUTO</th><th>ENVIADO</th><th>RETORNOU</th><th>AINDA NA COSTURA</th><th>COR</th><th>PEDIDO</th><th>COSTUREIRA</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.id||i}><td>{fmtDate(r.date)}</td><td><b>{r.product}</b></td><td>{fmt(r.qty)}</td><td>{fmt(r.returnedQty)}</td><td>{fmt(r.sewingQty)}</td><td>{r.color||'—'}</td><td>{r.pedido||'—'}</td><td>{r.costureira||'—'}</td></tr>)}</tbody></table></div></>}
    {!filteredPending.length&&!rows.length&&!registeredOrders.some(order=>normalizeOrderProgress(order.order_number).includes(normalizeOrderProgress(search)))&&<div className="empty">Nenhum item encontrado para “{search}”. Confira o número do pedido ou limpe os filtros.</div>}
   </section>}

   <section className="summary-grid tracking-summary">
     <div className="summary-card"><span>PEÇAS NA COSTURA</span><b>{fmt(total)}</b><small>saldo atual nos filtros</small></div>
     <div className="summary-card"><span>PENDENTES</span><b>{fmt(pendingTotal)}</b><small>aguardando costura</small></div>
     <div className="summary-card"><span>PEDIDOS</span><b>{orders.length}</b><small>encontrados</small></div>
     <div className="summary-card"><span>MATÉRIAS-PRIMAS</span><b>{fmt(materialTotals.length)}</b><small>tipos calculados</small></div>
   </section>

   <section className="panel production-premium production-collapsed" id="producao-produto">
     <button type="button" className="production-heading production-toggle" onClick={()=>setProductionPanelOpen(v=>!v)} aria-expanded={productionPanelOpen}><div><div className="eyebrow">📊 PAINEL DE PRODUÇÃO</div><h2>Produção por produto</h2><p>{productionPanelOpen?'Visão consolidada de todos os envios no intervalo selecionado, somando as cores.':'Painel minimizado para priorizar os resultados da pesquisa de pedidos.'}</p></div><div className="production-toggle-side"><div className="production-total"><span>TOTAL DO PERÍODO</span><strong>{fmt(productProductionSummary.total)}</strong><small>{fmt(productProductionSummary.pendingTotal)} aguardando costura · {fmt(productProductionSummary.sentTotal)} já enviadas</small></div><span className="production-expand-label">{productionPanelOpen?'▲ OCULTAR PAINEL':'＋ EXPANDIR PAINEL'}</span></div></button>
     {productionPanelOpen&& (productProductionSummary.daily.length?<div className="production-table-wrap"><table className="production-matrix"><thead><tr><th className="product-sticky">PRODUTO</th>{productProductionSummary.daily.map((row,index)=><th className="date-head" key={row.date}><span>{fmtDate(row.date)}</span><small>DIA {index+1}</small></th>)}<th className="product-total-head">TOTAL POR PRODUTO</th></tr></thead><tbody>{productProductionSummary.products.map((product,index)=><tr key={product}><th className="product-sticky"><span className="product-marker" data-tone={index%5}></span>{product}</th>{productProductionSummary.daily.map(row=>{const cell=row.values.find(v=>v.product===product);return <td key={row.date} className={cell?.qty?'production-value':'production-empty'}>{cell?.qty?fmt(cell.qty):'—'}</td>})}<td className="product-total-cell">{fmt(productProductionSummary.period.find(row=>row.product===product)?.qty||0)}</td></tr>)}</tbody><tfoot><tr><th className="product-sticky">TOTAL DO DIA</th>{productProductionSummary.daily.map(row=><th className="day-total-cell" key={row.date}>{fmt(row.total)}</th>)}<th className="grand-total-cell">{fmt(productProductionSummary.total)}</th></tr></tfoot></table></div>:<div className="production-empty-state"><span>📅</span><strong>Nenhuma produção encontrada</strong><p>Os itens lançados na lista aparecem aqui antes mesmo do envio à costura.</p></div>)}
     <style>{`  .list-item-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:190px}.edit-color-input{max-width:150px;min-width:110px}.list-items-table td{vertical-align:middle}.separation-order-search{border:1px solid #cbdcff;background:linear-gradient(135deg,#fff,#f2f7ff);box-shadow:0 8px 24px rgba(31,75,153,.08);border-radius:18px}.separation-order-search-field{display:flex;width:100%;margin-top:12px}.separation-order-search-field input{width:100%;min-width:0}.separation-order-results{margin-top:16px}.separation-order-result-count{font-size:13px;color:#2458bd;font-weight:800;margin-bottom:10px}.order-returned-value{color:#079455}.order-sewing-value{color:#d97706}.separation-order-search .table-wrap{overflow-x:auto}.separation-order-search table{min-width:780px}@media(max-width:700px){.separation-order-search{padding:14px}.separation-order-search .section-head{align-items:flex-start}.separation-order-search-field input{font-size:15px}}.production-collapsed{padding:14px 18px}.production-toggle{width:100%;border:0;background:transparent;text-align:left;cursor:pointer;padding:0;margin:0}.production-toggle-side{display:flex;align-items:center;gap:14px}.production-expand-label{white-space:nowrap;color:#2458bd;font-size:11px;font-weight:900;letter-spacing:.04em}.production-collapsed .production-heading{margin-bottom:0}.production-collapsed .production-total{min-width:145px;padding:10px 15px}.production-collapsed .production-total strong{font-size:25px}.production-collapsed .production-total span{font-size:10px}.production-collapsed .production-total small{font-size:11px}.production-premium{border:1px solid #cbdcff;background:linear-gradient(135deg,#ffffff 0%,#f4f8ff 100%);box-shadow:0 12px 32px rgba(31,75,153,.10);border-radius:20px;padding:24px}.production-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:22px}.production-heading h2{font-size:25px;margin:5px 0 7px;color:#10234b}.production-heading p{color:#5b6f91;margin:0}.production-total{min-width:180px;padding:15px 20px;border-radius:16px;background:linear-gradient(135deg,#145ee8,#6039e8);color:white;display:flex;flex-direction:column;gap:3px;box-shadow:0 8px 18px #245de844}.production-total span{font-size:11px;font-weight:800;letter-spacing:.09em;opacity:.9}.production-total strong{font-size:32px;line-height:1.2}.production-total small{font-size:12px;opacity:.9}.production-table-wrap{overflow:auto;border:1px solid #d6e2f6;border-radius:14px;background:white}.production-matrix{width:100%;border-collapse:separate;border-spacing:0;min-width:max-content}.production-matrix th,.production-matrix td{padding:13px 16px;border-right:1px solid #e5ecf8;border-bottom:1px solid #e5ecf8;white-space:nowrap}.production-matrix thead th{background:linear-gradient(180deg,#163b82,#2059bd);color:white;text-align:center;font-size:12px;letter-spacing:.04em}.production-matrix thead th:first-child{border-top-left-radius:12px;text-align:left}.production-matrix thead th:last-child{border-top-right-radius:12px}.production-matrix .date-head span,.production-matrix .date-head small{display:block}.production-matrix .date-head span{font-size:13px}.production-matrix .date-head small{font-size:10px;opacity:.75;margin-top:4px}.production-matrix .product-sticky{position:sticky;left:0;z-index:2;text-align:left;background:#eef4ff;color:#17356f;font-weight:800;box-shadow:3px 0 8px #183b7610}.production-matrix thead .product-sticky{background:#142c5c;color:white;z-index:4}.production-matrix tbody tr:nth-child(even) td{background:#f8faff}.production-matrix tbody tr:hover td{background:#eaf2ff}.production-matrix .production-value{text-align:center;font-weight:800;color:#1455c0;background:#eef5ff;font-size:15px}.production-matrix .production-empty{text-align:center;color:#b6c2d5}.production-matrix .product-total-head{background:linear-gradient(180deg,#5a24b8,#7739d8)}.production-matrix .product-total-cell{background:#f0eaff!important;color:#5c2bb8;text-align:center;font-weight:900;font-size:15px}.production-matrix tfoot th{background:#d9f7e9;color:#075b43;font-weight:900}.production-matrix tfoot .product-sticky{background:#baf0d8;color:#075b43}.production-matrix tfoot .day-total-cell{background:#d9f7e9;color:#087f5b;text-align:center}.production-matrix tfoot .grand-total-cell{background:linear-gradient(135deg,#087f5b,#10a878);color:white;text-align:center;font-size:16px}.production-matrix tr:last-child th:first-child{border-bottom-left-radius:12px}.production-matrix tr:last-child th:last-child{border-bottom-right-radius:12px}.production-empty-state{display:flex;align-items:center;flex-direction:column;gap:8px;padding:38px 16px;color:#52698e}.production-empty-state span{font-size:30px}.production-empty-state strong{color:#17356f;font-size:17px}@media(max-width:700px){.production-premium{padding:15px;border-radius:15px}.production-heading{align-items:stretch;flex-direction:column}.production-total{min-width:0}.production-heading h2{font-size:21px}.production-matrix th,.production-matrix td{padding:11px 12px}.production-toggle{flex-direction:row;align-items:center;gap:10px}.production-toggle-side{flex-direction:column;align-items:flex-end;gap:8px}.production-collapsed .production-total{min-width:112px;padding:9px 11px}.production-collapsed .production-total strong{font-size:21px}.production-expand-label{font-size:9px;white-space:normal;text-align:right}}`}</style>
   </section>

   <section className="panel" id="materiais">
     <button className="collapsible-header" onClick={()=>setMaterialsOpen(v=>!v)} aria-expanded={materialsOpen}><span>🧵 Matérias-Primas <b>({materialTotals.length} itens)</b></span><span>{materialsOpen?'▲':'▼'}</span></button>
     {!materialsOpen?<div className="collapsed-summary">Lista minimizada para manter o acompanhamento limpo. Toque para visualizar zíperes, aviamentos, tecidos, linhas e demais insumos.</div>:<div className="collapsible-content">{materialTotals.length?<div className="table-wrap"><table><thead><tr><th>MATERIAL</th><th>ESPECIFICAÇÃO</th><th>COR</th><th>TOTAL</th></tr></thead><tbody>{materialTotals.map(m=><tr key={m.key}><td><b>{m.material}</b></td><td>{m.spec||'—'}</td><td>{m.color||'SEM COR'}</td><td>{fmt(m.qty)} {m.unit}</td></tr>)}</tbody></table></div>:<div className="empty">Nenhum material calculado para os filtros atuais.</div>}</div>}
   </section>

   <section className="panel" id="resumo">
     <button className="collapsible-header" onClick={()=>setSummaryOpen(v=>!v)} aria-expanded={summaryOpen}><span>📊 Resumo por produto e dia de envio</span><span>{summaryOpen?'▲':'▼'}</span></button>
     {!summaryOpen?<div className="collapsed-summary">Resumo minimizado. Toque para visualizar produto, quantidade, cor, pedido e costureira por dia de envio.</div>:<div className="collapsible-content">
       {rows.length?<div className="table-wrap"><table><thead><tr><th>DATA DE ENVIO</th><th>PRODUTO</th><th>ENVIADO</th><th>RETORNOU</th><th>NA COSTURA</th><th>COR</th><th>PEDIDO</th><th>COSTUREIRA</th></tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td>{fmtDate(r.date)}</td><td>{r.product}</td><td>{fmt(r.qty)}</td><td>{fmt(r.returnedQty)}</td><td><b>{fmt(r.sewingQty)}</b></td><td>{r.color||'—'}</td><td>{r.pedido||'—'}</td><td>{r.costureira||'—'}</td></tr>)}</tbody></table></div>:<div className="empty">Nenhuma produção encontrada.</div>}
     </div>}
   </section>

   <section className="panel" id="relatorios">
     <button className="collapsible-header history-header" onClick={()=>setHistoryOpen(v=>!v)} aria-expanded={historyOpen}><span>📄 HISTÓRICO · Relatórios feitos</span><span>{historyOpen?'▲':'▼'}</span></button>
     {!historyOpen?<div className="collapsed-summary">Histórico minimizado · {filteredReports.length} relatório(s) disponível(is). Toque para consultar.</div>:<div className="collapsible-content history-content">
       {filteredReports.length?<div className="saved-list">{filteredReports.map(r=>{const q=(r.items||[]).reduce((s,x)=>s+n(x.qty),0);return <article className="saved" key={r.id}><button className="report-toggle" onClick={()=>setExpandedOrder(expandedOrder===('report-'+r.id)?'':'report-'+r.id)}><span><b>{r.costureira}</b><small>{r.listName} · {fmtDate(r.date)} · {fmt(q)} peças</small></span><span>{expandedOrder===('report-'+r.id)?'▲':'▼'}</span></button>{expandedOrder===('report-'+r.id)&&<div className="report-expanded"><div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>QTD.</th><th>COR</th><th>PEDIDO</th><th>LANÇADO POR</th></tr></thead><tbody>{(r.items||[]).map((x,i)=><tr key={i}><td>{x.product}</td><td>{fmt(x.qty)}</td><td>{x.color||'—'}</td><td>{x.pedido||'—'}</td><td>{x.createdBy?.name||x.createdBy?.email||'—'}</td></tr>)}</tbody></table></div></div>}</article>})}</div>:<div className="empty">Nenhum relatório encontrado.</div>}
     </div>}
   </section>
 </main>;
}
function App(){
const[blackTheme,toggleBlackTheme]=useBlackTheme();
const[desktopView,setDesktopView]=useState(()=>{try{return localStorage.getItem('workneo-android-view')==='desktop'}catch{return false}});
useEffect(()=>{try{localStorage.setItem('workneo-android-view',desktopView?'desktop':'mobile')}catch{}},[desktopView]);
const quickLaunchRequested=useMemo(()=>new URLSearchParams(window.location.search).get('quickLaunch')==='1',[]);
const[quickLaunchOpen,setQuickLaunchOpen]=useState(()=>new URLSearchParams(window.location.search).get('quickLaunch')==='1');
const[tab,setTab]=useState('pedidos-corte'),[lists,setLists]=useState(()=>removeEmptyListsOnLoad(read(LISTS_KEY)).cleaned),[reports,setReports]=useState(()=>read(REPORTS_KEY)),[sendControlOpen,setSendControlOpen]=useState(false),[returnControlOpen,setReturnControlOpen]=useState(false),[separationOrderSearch,setSeparationOrderSearch]=useState(''),[returnSortOrder,setReturnSortOrder]=useState('newest'),[returnQty,setReturnQty]=useState({}),[expandedSeamstress,setExpandedSeamstress]=useState(''),[expandedSeamstressMetric,setExpandedSeamstressMetric]=useState('sent'),[showArchivedSeparation,setShowArchivedSeparation]=useState(false),[selectedSeparationBatch,setSelectedSeparationBatch]=useState('');
const[session,setSession]=useState(null),[workspace,setWorkspace]=useState(null),[registeredOrders,setRegisteredOrders]=useState([]),[teamMembers,setTeamMembers]=useState([]),[teamEmail,setTeamEmail]=useState(''),[teamName,setTeamName]=useState(''),[authLoading,setAuthLoading]=useState(isSupabaseConfigured),[authMode,setAuthMode]=useState('login'),[authEmail,setAuthEmail]=useState(''),[authPassword,setAuthPassword]=useState(''),[authBusy,setAuthBusy]=useState(false),[syncStatus,setSyncStatus]=useState(isSupabaseConfigured?'aguardando login':'local');
const shareToken=useMemo(()=>new URLSearchParams(window.location.search).get('acompanhamento')||'',[]);
const[publicShare,setPublicShare]=useState(null),[publicShareLoading,setPublicShareLoading]=useState(Boolean(shareToken)),[publicShareError,setPublicShareError]=useState('');
const[publicFilters,setPublicFilters]=useState({startDate:'',endDate:'',costureira:'',product:'',sublimador:'',listId:''});const[trackingFilters,setTrackingFilters]=useState({startDate:'',endDate:'',costureira:'',product:'',sublimador:'',listId:'',search:'',onlySewing:false,showPending:false});
const[shareType,setShareType]=useState('general'),[shareListId,setShareListId]=useState(''),[shareCostureira,setShareCostureira]=useState(''),[shareStartDate,setShareStartDate]=useState(''),[shareEndDate,setShareEndDate]=useState(''),[shareLinks,setShareLinks]=useState([]),[shareBusy,setShareBusy]=useState(false),[expandedShareLink,setExpandedShareLink]=useState('');
const cloudReadyRef=useRef(false),skipNextSyncRef=useRef(false),syncTimerRef=useRef(null),lastCloudUpdateRef=useRef(''),baseWorkspaceDataRef=useRef({updated_at:'',lists:[],reports:[]}),localMutationVersionRef=useRef(0),lastSyncedLocalVersionRef=useRef(0),syncQueueRef=useRef(Promise.resolve());
const[selectedListId,setSelectedListId]=useState(()=>readQuickLaunchPrefs().listId),[listName,setListName]=useState(''),[item,setItem]=useState(()=>({product:'',qty:'',color:readQuickLaunchPrefs().color,pedido:readQuickLaunchPrefs().pedido,sublimador:'',launchDate:today()})),[listViewMode,setListViewMode]=useState('detalhado');
const[reportListId,setReportListId]=useState(''),[costureira,setCostureira]=useState(''),[reportDate,setReportDate]=useState(today()),[sendQty,setSendQty]=useState({}),[message,setMessage]=useState('');
const[reportItemFilters,setReportItemFilters]=useState({product:'',color:'',pedido:''});
const currentList=lists.find(x=>x.id===selectedListId)||null,reportList=lists.find(x=>x.id===reportListId)||null;
const latestLocalDataRef=useRef({lists,reports}),pendingDraftRef=useRef({lists,reports});
latestLocalDataRef.current={lists,reports};
pendingDraftRef.current={lists,reports};
const persistPendingSnapshot=draft=>{
  if(!workspace?.workspace_id)return;
  try{write(PENDING_SYNC_KEY,{workspaceId:workspace.workspace_id,base:baseWorkspaceDataRef.current,lists:draft.lists,reports:draft.reports,savedAt:new Date().toISOString()})}catch(error){console.error('Não foi possível guardar a fila local de sincronização:',error)}
};
const saveLists=v=>{localMutationVersionRef.current++;pendingDraftRef.current={...pendingDraftRef.current,lists:v};setLists(v);write(LISTS_KEY,v);persistPendingSnapshot(pendingDraftRef.current)},saveReports=v=>{localMutationVersionRef.current++;pendingDraftRef.current={...pendingDraftRef.current,reports:v};setReports(v);write(REPORTS_KEY,v);persistPendingSnapshot(pendingDraftRef.current)};
const[projectSearch,setProjectSearch]=useState(''),[editingItemId,setEditingItemId]=useState(''),[editingItemDraft,setEditingItemDraft]=useState({color:'',qty:'',pedido:'',listId:''});
const projectQuery=norm(projectSearch);
const filteredLists=useMemo(()=>lists.filter(l=>(l.items||[]).some(x=>n(x.qty)>0)).filter(l=>{if(!projectQuery)return true;const hay=[l.name,...(l.items||[]).flatMap(x=>[x.product,x.color,x.pedido,x.cliente,x.customer,x.tracking,x.codigoAcompanhamento,x.createdBy?.name,x.createdBy?.email])].join(' ');return norm(hay).includes(projectQuery)}),[lists,projectQuery]);
const visibleCurrentItems=useMemo(()=>{const items=currentList?.items||[];const notYetSent=x=>n(x.qty)>0;if(!projectQuery)return items.filter(notYetSent);return items.filter(x=>notYetSent(x)&&norm([x.product,x.color,x.pedido,x.cliente,x.customer,x.tracking,x.codigoAcompanhamento,x.createdBy?.name,x.createdBy?.email,currentList?.name].join(' ')).includes(projectQuery))},[currentList,projectQuery]);
const groupedCurrentItems=useMemo(()=>{
 const byProduct=new Map(),byOrder=new Map();
 for(const x of visibleCurrentItems){
  const product=String(x.product||'—'),order=String(x.pedido||'SEM PEDIDO');
  const p=byProduct.get(norm(product))||{key:norm(product),product,qty:0,separacao:0,colors:new Set(),orders:new Set(),lines:0};
  p.qty+=n(x.qty);p.separacao+=n(x.separacaoQty??x.qty);p.colors.add(x.color||'SEM COR');p.orders.add(order);p.lines++;byProduct.set(norm(product),p);
  const o=byOrder.get(order)||{key:order,pedido:order,qty:0,products:new Map(),lines:0};
  o.qty+=n(x.qty);o.lines++;
  const prod=o.products.get(product)||{product,qty:0,colors:new Set()};
  prod.qty+=n(x.qty);prod.colors.add(x.color||'SEM COR');o.products.set(product,prod);byOrder.set(order,o);
 }
 return {products:[...byProduct.values()].map(x=>({...x,colors:[...x.colors].sort(),orders:[...x.orders].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))})).sort((a,b)=>a.product.localeCompare(b.product)),orders:[...byOrder.values()].map(x=>({...x,products:[...x.products.values()].map(p=>({...p,colors:[...p.colors].sort()})).sort((a,b)=>a.product.localeCompare(b.product))})).sort((a,b)=>a.pedido.localeCompare(b.pedido,undefined,{numeric:true}))};
},[visibleCurrentItems]);
const filteredReports=useMemo(()=>reports.filter(r=>{if(!projectQuery)return true;const hay=[r.costureira,r.listName,r.date,r.cliente,r.customer,r.tracking,r.codigoAcompanhamento,r.createdBy?.name,r.createdBy?.email,...(r.items||[]).flatMap(x=>[x.product,x.color,x.pedido,x.cliente,x.customer,x.tracking,x.codigoAcompanhamento,x.createdBy?.name,x.createdBy?.email])].join(' ');return norm(hay).includes(projectQuery)}),[reports,projectQuery]);
const [selectedSublimador,setSelectedSublimador]=useState('');
const [sublimadorView,setSublimadorView]=useState('pedidos');
const [sublimadorPeriod,setSublimadorPeriod]=useState('todos');
const [sublimadorReferenceDate,setSublimadorReferenceDate]=useState(today());
const [sublimadorStartDate,setSublimadorStartDate]=useState(today());
const [sublimadorEndDate,setSublimadorEndDate]=useState(today());
const filterSublimadorOrders=orders=>{
 const parse=value=>{if(!value)return null;const [y,m,d]=value.slice(0,10).split('-').map(Number);return new Date(y,m-1,d)};
 let start=null,end=null;const ref=parse(sublimadorReferenceDate)||new Date();
 if(sublimadorPeriod==='diario'){start=new Date(ref);end=new Date(ref)}
 if(sublimadorPeriod==='semanal'){const day=(ref.getDay()+6)%7;start=new Date(ref);start.setDate(ref.getDate()-day);end=new Date(start);end.setDate(start.getDate()+6)}
 if(sublimadorPeriod==='mensal'){start=new Date(ref.getFullYear(),ref.getMonth(),1);end=new Date(ref.getFullYear(),ref.getMonth()+1,0)}
 if(sublimadorPeriod==='personalizado'){start=parse(sublimadorStartDate);end=parse(sublimadorEndDate)}
 if(!start&&!end)return orders;
 return orders.filter(item=>{const date=parse(item.launchDate);if(!date)return false;return (!start||date>=start)&&(!end||date<=end)});
};
const sublimadorProduction=useMemo(()=>{
 const map=new Map();
 const ensure=name=>{const key=String(name||'').trim();if(!key)return null;if(!map.has(key))map.set(key,{name:key,pending:0,sent:0,orders:new Map()});return map.get(key)};
 const add=(row,item,qty,status,listName='',fallbackDate='')=>{const pedido=String(item.pedido||item.orderNumber||item.order_number||'').trim()||'Sem pedido';const product=String(item.product||'—');const launchDate=String(item.launchDate||item.createdAt||fallbackDate||'').slice(0,10);const key=pedido+'|'+product+'|'+launchDate;const entry=row.orders.get(key)||{pedido,product,launchDate,pending:0,sent:0,listName};entry[status]+=qty;if(!entry.listName)entry.listName=listName;row.orders.set(key,entry)};
 for(const list of lists)for(const item of (list.items||[])){const row=ensure(item.sublimador);if(!row)continue;const qty=Math.max(0,n(item.qty));if(!qty)continue;row.pending+=qty;add(row,item,qty,'pending',list.name||'',list.createdAt||'')}
 for(const report of reports)for(const item of (report.items||[])){const row=ensure(item.sublimador);if(!row)continue;const qty=Math.max(0,n(item.qty));if(!qty)continue;row.sent+=qty;add(row,item,qty,'sent',report.listName||'',report.date||'')}
 return [...map.values()].map(x=>({...x,total:x.pending+x.sent,orders:[...x.orders.values()].sort((a,b)=>a.pedido.localeCompare(b.pedido,'pt-BR',{numeric:true})||a.launchDate.localeCompare(b.launchDate)||a.product.localeCompare(b.product))})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{sensitivity:'base'}));
},[lists,reports]);
const availableSublimadores=useMemo(()=>[...new Set([...SUBLIMADORES,...lists.flatMap(list=>(list.items||[]).map(entry=>entry.sublimador)),...reports.flatMap(report=>(report.items||[]).map(entry=>entry.sublimador))].map(name=>String(name||'').trim().toLocaleUpperCase('pt-BR')).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR',{sensitivity:'base'})),[lists,reports]);

useEffect(()=>{
  try{localStorage.setItem(QUICK_LAUNCH_PREFS_KEY,JSON.stringify({listId:selectedListId,color:item.color||'',pedido:item.pedido||''}))}catch{}
},[selectedListId,item.color,item.pedido]);
useEffect(()=>{
  if(!quickLaunchRequested)return;
  setTab('listas');
  try{window.history.replaceState({},'',window.location.pathname+window.location.hash)}catch{}
},[]);
useEffect(()=>{
  if(!quickLaunchOpen||!lists.length)return;
  if(!selectedListId||!lists.some(l=>l.id===selectedListId)){
    const first=lists.find(l=>Array.isArray(l.items)&&l.items.length>0)||lists[0];
    if(first)setSelectedListId(first.id);
  }
},[quickLaunchOpen,lists,selectedListId]);
useEffect(()=>{
  if(!isSupabaseConfigured||!supabase){
    setAuthLoading(false);
    return;
  }
  let alive=true;
  supabase.auth.getSession().then(({data,error})=>{
    if(!alive)return;
    if(error) setMessage?.(''); 
    setSession(data?.session||null);
    setAuthLoading(false);
  });
  const{data:{subscription}}=supabase.auth.onAuthStateChange((_event,nextSession)=>{
    if(alive) setSession(nextSession);
  });
  return()=>{alive=false;subscription.unsubscribe()};
},[]);

useEffect(()=>{
  if(!shareToken||!isSupabaseConfigured||!supabase)return;
  let alive=true;let lastVersion='';
  const load=async()=>{try{const data=await loadPublicProductionShare(shareToken);if(alive){setPublicShare(data);setPublicShareError('');setPublicShareLoading(false);lastVersion=await loadPublicProductionShareVersion(shareToken)}}catch(error){console.error(error);if(alive){setPublicShareError(error?.message||'Link inválido ou desativado.');setPublicShareLoading(false)}}};
  const check=async()=>{try{const version=await loadPublicProductionShareVersion(shareToken);if(!alive)return;if(version!==lastVersion){await load()}}catch(error){console.error('Falha ao verificar atualização do acompanhamento:',error)}};
  load();const timer=setInterval(check,30000);return()=>{alive=false;clearInterval(timer)};
},[shareToken]);

useEffect(()=>{
  if(!session?.user?.id||!isSupabaseConfigured||shareToken)return;
  listProductionShares().then(setShareLinks).catch(error=>console.error(error));
},[session,shareToken]);
useEffect(()=>{
 if(!workspace?.workspace_id||!supabase||shareToken){if(!shareToken)setRegisteredOrders([]);return}
 let alive=true,busy=false;
 const loadRegisteredOrders=async()=>{
  if(busy)return;
  busy=true;
  try{
   const {data,error}=await supabase.from('workneo_orders')
    .select('id,workspace_id,order_number,customer_name,created_at,workneo_order_items(id,product_name,product_code,quantity,sewing_required,legacy_cut_quantity,cut_quantity,sublimated_quantity,sublimator,direct_separation_quantity,separation_completed_quantity)')
    .eq('workspace_id',workspace.workspace_id)
    .order('created_at',{ascending:false});
   if(!alive)return;
   if(error){console.error('Falha ao carregar pedidos cadastrados para acompanhamento:',error);return}
   setRegisteredOrders(Array.isArray(data)?data:[]);
  }catch(error){
   console.error('Falha ao atualizar pedidos cadastrados para acompanhamento:',error);
  }finally{busy=false}
 };
 loadRegisteredOrders();
 const timer=setInterval(loadRegisteredOrders,5000);
 return()=>{alive=false;clearInterval(timer)};
},[workspace?.workspace_id,shareToken]);

useEffect(()=>{
  if(!session?.user?.id||!isSupabaseConfigured||!supabase)return;
  let alive=true;
  setWorkspace(null);
  setTeamMembers([]);
  cloudReadyRef.current=false;
  setSyncStatus('sincronizando');
  ensureWorkspace().then(async ws=>{
    if(!alive)return;
    setWorkspace(ws);
    const members=await listWorkspaceMembers(ws.workspace_id);
    if(alive)setTeamMembers(members);
  }).catch(error=>{
    console.error(error);
    if(alive){
      setSyncStatus('offline');
      setMessage(error?.message||'Não foi possível preparar a equipe compartilhada.');
    }
  });
  return()=>{alive=false};
},[session]);

useEffect(()=>{
  if(!workspace?.workspace_id||!isSupabaseConfigured)return;
  let alive=true;
  cloudReadyRef.current=false;
  localMutationVersionRef.current=0;
  lastSyncedLocalVersionRef.current=0;
  setSyncStatus('sincronizando');
  loadWorkspaceData(workspace.workspace_id).then(data=>{
    if(!alive)return;
    const cloudLists=Array.isArray(data?.lists)?data.lists:[];
    const cloudReports=Array.isArray(data?.reports)?data.reports:[];
    let finalLists=cloudLists,finalReports=cloudReports,hadLocalChanges=false;
    let pending=null;
    try{pending=JSON.parse(localStorage.getItem(PENDING_SYNC_KEY)||'null')}catch{}
    if(pending?.workspaceId===workspace.workspace_id&&Array.isArray(pending.lists)&&Array.isArray(pending.reports)&&localMutationVersionRef.current===lastSyncedLocalVersionRef.current){
      const pendingBase=pending.base||{};
      const merged=mergeWorkspaceSnapshots(pendingBase.lists||[],pendingBase.reports||[],pending.lists,pending.reports,cloudLists,cloudReports);
      finalLists=merged.lists;finalReports=merged.reports;
      localMutationVersionRef.current++;
      hadLocalChanges=true;
    }else if(localMutationVersionRef.current>lastSyncedLocalVersionRef.current){
      const latest=latestLocalDataRef.current;
      const merged=mergeWorkspaceSnapshots([],[],latest.lists,latest.reports,cloudLists,cloudReports);
      finalLists=merged.lists;finalReports=merged.reports;
      hadLocalChanges=true;
    }
    baseWorkspaceDataRef.current={updated_at:data?.updated_at||'',lists:cloudLists,reports:cloudReports};
    lastCloudUpdateRef.current=data?.updated_at||'';
    setLists(finalLists);write(LISTS_KEY,finalLists);
    setReports(finalReports);write(REPORTS_KEY,finalReports);
    pendingDraftRef.current={lists:finalLists,reports:finalReports};
    skipNextSyncRef.current=!hadLocalChanges;
    setSyncStatus('sincronizado');
    cloudReadyRef.current=true;
  }).catch(error=>{
    console.error(error);
    if(alive){
      cloudReadyRef.current=true;
      setSyncStatus('offline');
      setMessage(error?.message||'Não foi possível carregar os dados compartilhados.');
    }
  });
  return()=>{alive=false;cloudReadyRef.current=false};
},[workspace?.workspace_id]);

useEffect(()=>{
  if(!workspace?.workspace_id||!cloudReadyRef.current||!isSupabaseConfigured)return;
  if(skipNextSyncRef.current){
    skipNextSyncRef.current=false;
    if(localMutationVersionRef.current===lastSyncedLocalVersionRef.current)return;
  }
  clearTimeout(syncTimerRef.current);
  setSyncStatus('salvando...');
  const snapshotLists=lists,snapshotReports=reports;
  if(localMutationVersionRef.current>lastSyncedLocalVersionRef.current)persistPendingSnapshot({lists:snapshotLists,reports:snapshotReports});
  const version=localMutationVersionRef.current;
  syncTimerRef.current=setTimeout(()=>{
    const run=async()=>{
      const base=baseWorkspaceDataRef.current;
      try{
        const saved=await saveWorkspaceData(workspace.workspace_id,snapshotLists,snapshotReports,base);
        baseWorkspaceDataRef.current={updated_at:saved?.updated_at||'',lists:saved?.lists||snapshotLists,reports:saved?.reports||snapshotReports};
        lastCloudUpdateRef.current=saved?.updated_at||'';
        lastSyncedLocalVersionRef.current=version;
        const canonicalLists=saved?.lists||snapshotLists,canonicalReports=saved?.reports||snapshotReports;
        if(version===localMutationVersionRef.current){
          try{localStorage.removeItem(PENDING_SYNC_KEY)}catch{}
          pendingDraftRef.current={lists:canonicalLists,reports:canonicalReports};
          const listsChanged=JSON.stringify(canonicalLists)!==JSON.stringify(snapshotLists);
          const reportsChanged=JSON.stringify(canonicalReports)!==JSON.stringify(snapshotReports);
          if(listsChanged||reportsChanged)skipNextSyncRef.current=true;
          if(listsChanged){setLists(canonicalLists);write(LISTS_KEY,canonicalLists)}
          if(reportsChanged){setReports(canonicalReports);write(REPORTS_KEY,canonicalReports)}
        }else{
          // Uma nova ação aconteceu enquanto o salvamento estava em andamento.
          // Reaplica essa ação sobre o snapshot já conciliado, sem perder dados remotos.
          const latest=latestLocalDataRef.current;
          const mergedAfterSave=mergeWorkspaceSnapshots(snapshotLists,snapshotReports,latest.lists,latest.reports,canonicalLists,canonicalReports);
          pendingDraftRef.current={lists:mergedAfterSave.lists,reports:mergedAfterSave.reports};
          setLists(mergedAfterSave.lists);write(LISTS_KEY,mergedAfterSave.lists);
          setReports(mergedAfterSave.reports);write(REPORTS_KEY,mergedAfterSave.reports);
          persistPendingSnapshot(mergedAfterSave);
        }
        setSyncStatus(version===localMutationVersionRef.current?'sincronizado':'salvando...');
        if(saved?.conflictsResolved)setMessage('Conflito conciliado: os lançamentos feitos nos outros dispositivos foram preservados.');
      }catch(error){
        console.error(error);
        setSyncStatus('erro de sincronização');
        setMessage((error?.message||'A alteração não pôde ser sincronizada.')+' Seus dados desta tela foram mantidos. Não feche o aplicativo até a sincronização ser resolvida.');
        throw error;
      }
    };
    syncQueueRef.current=syncQueueRef.current.then(run,run).catch(()=>{});
  },650);
  return()=>clearTimeout(syncTimerRef.current);
},[lists,reports,workspace?.workspace_id]);

useEffect(()=>{
  if(!workspace?.owner_user_id||!isSupabaseConfigured)return;
  return subscribeToWorkspaceData(workspace.workspace_id,payload=>{
    if(!payload)return;
    if(payload.updated_at&&payload.updated_at===lastCloudUpdateRef.current)return;
    // Nunca substitui uma tela que contém alterações locais ainda não confirmadas.
    if(localMutationVersionRef.current>lastSyncedLocalVersionRef.current){
      setSyncStatus('conciliando alterações...');
      return;
    }
    const cloudLists=Array.isArray(payload.lists)?payload.lists:[];
    const cloudReports=Array.isArray(payload.reports)?payload.reports:[];
    baseWorkspaceDataRef.current={updated_at:payload.updated_at||'',lists:cloudLists,reports:cloudReports};
    lastCloudUpdateRef.current=payload.updated_at||'';
    skipNextSyncRef.current=true;
    setLists(cloudLists);write(LISTS_KEY,cloudLists);
    setReports(cloudReports);write(REPORTS_KEY,cloudReports);
    setSyncStatus('sincronizado');
  },status=>{
    if(status==='SUBSCRIBED'&&syncStatus!=='salvando...'&&syncStatus!=='conciliando alterações...')setSyncStatus('sincronizado');
  });
},[workspace?.owner_user_id]);





const handleAuth=async e=>{
  e.preventDefault();
  if(!supabase||!authEmail.trim()||authPassword.length<6){
    setMessage('Informe um e-mail e uma senha com pelo menos 6 caracteres.');
    return;
  }
  setAuthBusy(true);
  try{
    if(authMode==='signup'){
      const{data,error}=await supabase.auth.signUp({email:authEmail.trim(),password:authPassword,options:{emailRedirectTo:AUTH_REDIRECT_URL}});
      if(error)throw error;
      if(data.session)setMessage('Conta criada e conectada.');
      else setMessage('Conta criada. Verifique o e-mail para confirmar o acesso.');
    }else{
      const{error}=await supabase.auth.signInWithPassword({email:authEmail.trim(),password:authPassword});
      if(error)throw error;
      setMessage('Login realizado. Sincronizando seus dados...');
    }
  }catch(error){
    console.error(error);
    setMessage(error?.message||'Não foi possível concluir o login.');
  }finally{setAuthBusy(false)}
};

const resetPassword=async()=>{
  if(!supabase||!authEmail.trim()){setMessage('Informe seu e-mail para recuperar a senha.');return}
  setAuthBusy(true);
  try{
    const{error}=await supabase.auth.resetPasswordForEmail(authEmail.trim(),{redirectTo:AUTH_REDIRECT_URL});
    if(error)throw error;
    setMessage('Se o e-mail estiver cadastrado, o link de recuperação será enviado.');
  }catch(error){setMessage(error?.message||'Não foi possível enviar a recuperação.')}finally{setAuthBusy(false)}
};

const createShareLink=async()=>{
  if(!supabase||!session){setMessage('Faça login para criar um link.');return}
  if(shareType==='list'&&!shareListId){setMessage('Escolha a lista do acompanhamento.');return}
  if(shareType==='seamstress'&&!shareCostureira){setMessage('Escolha a costureira do acompanhamento.');return}
  if(shareStartDate&&shareEndDate&&shareStartDate>shareEndDate){setMessage('A data inicial não pode ser maior que a final.');return}
  setShareBusy(true);
  try{const created=await createProductionShare({shareType,listId:shareListId,costureira:shareCostureira,startDate:shareStartDate,endDate:shareEndDate});setShareLinks(await listProductionShares());const url=AUTH_REDIRECT_URL+'?acompanhamento='+created.token;try{await navigator.clipboard.writeText(url);setMessage('Link criado e copiado.')}catch{setMessage('Link criado. Copie o endereço abaixo.')}}catch(error){console.error(error);setMessage(error?.message||'Não foi possível criar o link.')}finally{setShareBusy(false)}
};
const revokeShareLink=async id=>{try{await revokeProductionShare(id);setShareLinks(await listProductionShares());setMessage('Link desativado.')}catch(error){setMessage(error?.message||'Não foi possível desativar o link.')}};
const logout=async()=>{
  if(supabase)await supabase.auth.signOut();
  setSession(null);
  setSyncStatus(isSupabaseConfigured?'aguardando login':'local');
};
const actor=()=>({userId:session?.user?.id||'',email:session?.user?.email||'',name:workspace?.display_name||session?.user?.email||'Usuário'});
const createList=()=>{if(!workspace){setMessage('A equipe ainda está sincronizando.');return}const name=listName.trim()||'Lista '+new Date().toLocaleDateString('pt-BR'),a=actor(),l={id:uid(),name,createdAt:new Date().toISOString(),createdBy:a,items:[]},v=[...lists,l];saveLists(v);setSelectedListId(l.id);setReportListId(l.id);setListName('');setMessage('Lista criada por '+a.name+'.')};
const addItem=()=>{if(!selectedListId||!item.product||n(item.qty)<=0){setMessage('Escolha a lista, o produto e uma quantidade maior que zero.');return}const a=actor(),keepColor=isNoColorProduct(item)?'SEM COR':(item.color||''),keepPedido=String(item.pedido||'').trim(),sublimador=String(item.sublimador||'').trim().toLocaleUpperCase('pt-BR'),launchDate=item.launchDate||today();saveLists(lists.map(l=>l.id!==selectedListId?l:{...l,items:[...l.items,{id:uid(),product:item.product.trim(),qty:n(item.qty),separacaoQty:n(item.qty),color:keepColor||'SEM COR',pedido:keepPedido,sublimador,launchDate,createdAt:new Date().toISOString(),createdBy:a}]}));setItem({product:'',qty:'',color:isNoColorProduct(item)?'':keepColor,pedido:keepPedido,sublimador,launchDate:today()});setMessage('Item lançado por '+a.name+'.')};
const toggleDirectSeparationCompleted=id=>{const source=lists.find(l=>(l.items||[]).some(x=>x.id===id));if(!source)return;const current=source.items.find(x=>x.id===id);if(!isDirectToSeparation(current))return;const nextValue=!current.separationCompleted;saveLists(lists.map(l=>l.id!==source.id?l:{...l,items:l.items.map(x=>x.id===id?{...x,separationCompleted:nextValue,separationCompletedAt:nextValue?new Date().toISOString():null}:x)}));setMessage(nextValue?'Separação concluída para '+current.product+'.':'Separação reaberta para '+current.product+'.');};
const saveItemEdits=id=>{const color=String(editingItemDraft.color||'').trim()||'SEM COR';const qty=Number(editingItemDraft.qty);const pedido=String(editingItemDraft.pedido||'').trim();const targetListId=editingItemDraft.listId||selectedListId;if(!Number.isFinite(qty)||qty<0){setMessage('Informe uma quantidade válida (zero ou maior).');return}const sourceList=lists.find(l=>(l.items||[]).some(x=>x.id===id));const targetList=lists.find(l=>l.id===targetListId);if(!sourceList||!targetList){setMessage('Não foi possível localizar a lista de origem ou destino.');return}const original=sourceList.items.find(x=>x.id===id);const updated={...original,color,qty,separacaoQty:qty,pedido};const next=lists.map(l=>{if(l.id===sourceList.id&&l.id===targetList.id)return {...l,items:l.items.map(x=>x.id===id?updated:x)};if(l.id===sourceList.id)return {...l,items:l.items.filter(x=>x.id!==id)};if(l.id===targetList.id)return {...l,items:[...l.items,updated]};return l});saveLists(next);if(targetListId!==selectedListId)setSelectedListId(targetListId);setEditingItemId('');setEditingItemDraft({color:'',qty:'',pedido:'',listId:''});setMessage(targetListId===sourceList.id?'Quantidade, cor e número do pedido atualizados.':'Item atualizado e movido para a lista '+targetList.name+'.');};const removeItem=id=>{if(workspace?.role!=='admin'){setMessage('Somente o administrador pode excluir itens.');return}saveLists(lists.map(l=>l.id!==selectedListId?l:{...l,items:l.items.filter(x=>x.id!==id)}))};
const generateReport=()=>{if(!reportList){setMessage('Escolha uma lista no Relatório.');return}if(!costureira){setMessage('Escolha a costureira.');return}const attemptedDirect=reportList.items.some(x=>isDirectToSeparation(x)&&n(sendQty[x.id])>0);const selected=reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0).map(x=>{const q=Math.min(n(sendQty[x.id]),n(x.qty));return q>0?{...x,qty:q,returnedQty:0}:null}).filter(Boolean);if(!selected.length){setMessage(attemptedDirect?'PORTA COPOS e MOUSE PAD não passam pela costura. Conclua a separação diretamente na Lista.':'Informe pelo menos uma quantidade válida de produto que vai para a costura.');return}const a=actor(),grouped=groupProducts(selected),materials=calculateMaterials(selected),r={id:uid(),listId:reportList.id,listName:reportList.name,date:reportDate||today(),costureira,createdAt:new Date().toISOString(),createdBy:a,items:selected,groupedProducts:grouped,materials};saveReports([r,...reports]);const used=new Map(selected.map(x=>[x.id,x.qty]));saveLists(lists.map(l=>l.id!==reportList.id?l:{...l,items:l.items.map(x=>{const q=n(used.get(x.id));return q?{...x,qty:Math.max(0,n(x.qty)-q),separacaoQty:Math.max(0,n(x.separacaoQty??x.qty)-q)}:x})}));setSendQty({});setMessage('Relatório salvo por '+a.name+': '+fmt(selected.reduce((s,x)=>s+x.qty,0))+' peças e '+fmt(materials.length)+' materiais calculados.'+(attemptedDirect?' PORTA COPOS/MOUSE PAD foram ignorados porque vão direto para separação.':''));setTab('relatorios')};const returnFromSewing=(reportId,itemId)=>{
 const report=reports.find(r=>r.id===reportId);
 if(!report){setMessage('Relatório de costura não encontrado.');return}
 const reportItem=(report.items||[]).find(x=>x.id===itemId);
 if(!reportItem){setMessage('Item do relatório não encontrado.');return}
 const alreadyReturned=returnedQtyFor(report,reportItem);
 const inSewing=Math.max(0,n(reportItem.qty)-alreadyReturned);
 const requested=Math.min(n(returnQty[reportId+'|'+itemId]),inSewing);
 if(requested<=0){setMessage('Informe uma quantidade válida para o retorno.');return}
 const a=actor();
 const now=new Date().toISOString();
 const updatedReports=reports.map(r=>{
   if(r.id!==reportId)return r;
   const items=(r.items||[]).map(x=>x.id!==itemId?x:{...x,returnedQty:alreadyReturned+requested});
   const returns=[...(r.returns||[]),{id:uid(),date:now,createdBy:a,archived:false,items:[{itemId,product:reportItem.product,color:reportItem.color||'SEM COR',pedido:reportItem.pedido||'',qty:requested}]}];
   return {...r,items,returns,updatedAt:now};
 });
 const updatedLists=lists.map(l=>{
   if(l.id!==report.listId)return l;
   const exists=(l.items||[]).some(x=>x.id===itemId);
   return {...l,items:exists
     ? l.items.map(x=>x.id===itemId?{...x,separacaoQty:n(x.separacaoQty??x.qty)+requested}:x)
     : [...l.items,{id:itemId,product:reportItem.product,qty:0,separacaoQty:requested,color:reportItem.color||'SEM COR',pedido:String(reportItem.pedido||''),createdBy:a,returnedFromReportId:reportId,returnedAt:now}]
   };
 });
 saveReports(updatedReports);
 saveLists(updatedLists);
 setReturnQty(v=>{const next={...v};delete next[reportId+'|'+itemId];return next});
 setMessage('Retorno registrado: '+fmt(requested)+' peça(s) lançado(s) no campo SEPARAÇÃO, sem aumentar a quantidade da lista, e baixado(s) da costura.');
};

const separationOrderResults=useMemo(()=>{
 const query=String(separationOrderSearch||'').trim().toLowerCase();
 if(!query)return [];
 const out=[];
 for(const r of reports){
  for(const item of (r.items||[])){
   const pedido=String(item.pedido||'SEM PEDIDO');
   const product=String(item.product||'—');
   const color=String(item.color||'SEM COR');
   const hay=[pedido,product,color,r.costureira,r.listName,r.createdBy?.name,r.createdBy?.email,r.date].join(' ').toLowerCase();
   if(!hay.includes(query))continue;
   const sent=n(item.qty),returned=Math.min(sent,n(item.returnedQty)),remaining=Math.max(0,sent-returned);
   out.push({key:r.id+'|'+item.id,reportId:r.id,itemId:item.id,pedido,product,color,sent,returned,remaining,costureira:r.costureira||'—',date:r.date,listName:r.listName||'—'});
  }
 }
 return out.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
},[reports,separationOrderSearch]);
const separationEntries=useMemo(()=>{
 const listMap=new Map(lists.map(l=>[l.id,l]));
 const out=[];
 for(const r of reports){
   for(const ret of (r.returns||[])){
     if(Boolean(ret.archived))continue;
     for(const ri of (ret.items||[])){
       const list=listMap.get(r.listId);
       const listItem=(list?.items||[]).find(x=>x.id===ri.itemId);
       out.push({key:r.id+'|'+ret.id+'|'+(ri.itemId||ri.product),reportId:r.id,returnId:ret.id,itemId:ri.itemId||'',product:ri.product||'—',color:ri.color||'SEM COR',pedido:ri.pedido||'—',qty:n(ri.qty),date:ret.date||r.date,costureira:r.costureira||'—',listName:r.listName||list?.name||'—',separationBalance:n(listItem?.separacaoQty),createdBy:ret.createdBy||r.createdBy||{}});
     }
   }
 }
 for(const order of registeredOrders||[]){for(const item of order.workneo_order_items||[]){if(!isDirectToSeparation(item))continue;const cut=Math.min(n(item.quantity),n(item.legacy_cut_quantity)+n(item.cut_quantity));const completed=Math.min(cut,n(item.separation_completed_quantity));const pending=Math.max(0,cut-completed);if(pending>0)out.push({key:'direct-'+item.id,orderItemId:item.id,direct:true,product:item.product_name||'—',color:'SEM COR',pedido:order.order_number||'—',qty:pending,date:order.created_at||'',costureira:item.sublimator||'—',listName:'PEDIDOS E CORTE',separationBalance:pending,createdBy:{}})}}
 return out.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
},[reports,lists,registeredOrders]);
const archivedSeparationEntries=useMemo(()=>{
 const out=[];
 for(const r of reports){
   for(const ret of (r.returns||[])){
     if(!Boolean(ret.archived))continue;
     for(const ri of (ret.items||[])){
       out.push({key:r.id+'|'+ret.id+'|'+(ri.itemId||ri.product),reportId:r.id,returnId:ret.id,itemId:ri.itemId||'',product:ri.product||'—',color:ri.color||'SEM COR',pedido:ri.pedido||'—',qty:n(ri.qty),date:ret.date||r.date,costureira:r.costureira||'—',listName:r.listName||'—',archivedAt:ret.archivedAt,archivedBy:ret.archivedBy||{}});
     }
   }
 }
 for(const order of registeredOrders||[]){for(const item of order.workneo_order_items||[]){if(!isDirectToSeparation(item))continue;const completed=Math.min(n(item.quantity),n(item.separation_completed_quantity));if(completed>0)out.push({key:'direct-archived-'+item.id,orderItemId:item.id,direct:true,product:item.product_name||'—',color:'SEM COR',pedido:order.order_number||'—',qty:completed,date:order.created_at||'',costureira:item.sublimator||'—',listName:'PEDIDOS E CORTE',archivedAt:'',archivedBy:{}})}}
 return out.sort((a,b)=>String(b.archivedAt||b.date||'').localeCompare(String(a.archivedAt||a.date||'')));
},[reports,registeredOrders]);
const archiveSeparationReturn=async(reportId,returnId)=>{
 const a=actor(),now=new Date().toISOString();
 saveReports(reports.map(r=>r.id!==reportId?r:{...r,returns:(r.returns||[]).map(ret=>ret.id!==returnId?ret:{...ret,archived:true,archivedAt:now,archivedBy:a}),updatedAt:now}));
 setMessage('Retorno conferido e arquivado na aba SEPARAÇÃO.');
};
const completeDirectSeparation=async(orderItemId,qty)=>{if(!supabase||!orderItemId)return;const order=registeredOrders.flatMap(o=>o.workneo_order_items||[]).find(i=>i.id===orderItemId);if(!order)return;const next=Math.min(n(order.quantity),n(order.separation_completed_quantity)+n(qty));const {error}=await supabase.from('workneo_order_items').update({separation_completed_quantity:next}).eq('id',orderItemId);if(error){setMessage('Não foi possível concluir a separação: '+error.message);return}setRegisteredOrders(prev=>prev.map(o=>({...o,workneo_order_items:(o.workneo_order_items||[]).map(i=>i.id===orderItemId?{...i,separation_completed_quantity:next}:i)})));setMessage('Separação concluída. Item registrado no pedido e removido da fila pendente.');};
const restoreSeparationReturn=(reportId,returnId)=>{
 const now=new Date().toISOString();
 saveReports(reports.map(r=>r.id!==reportId?r:{...r,returns:(r.returns||[]).map(ret=>ret.id!==returnId?ret:{...ret,archived:false,archivedAt:null,archivedBy:null}),updatedAt:now}));
 setMessage('Retorno devolvido para a fila de SEPARAÇÃO.');
};
const separationBatchOptions=useMemo(()=>{
 const map=new Map();
 for(const r of reports){
  const date=String(r.date||'').slice(0,10),costureira=String(r.costureira||'').trim();
  if(!date||!costureira)continue;
  const key=date+'|'+costureira;
  const old=map.get(key)||{key,date,costureira,pending:0,returned:0};
  for(const item of r.items||[]){
   old.pending+=Math.max(0,n(item.qty)-returnedQtyFor(r,item));
  }
  for(const ret of r.returns||[])if(!ret.archived)old.returned+=(ret.items||[]).reduce((sum,x)=>sum+n(x.qty),0);
  map.set(key,old);
 }
 return [...map.values()].filter(x=>x.pending>0||x.returned>0).sort((a,b)=>b.date.localeCompare(a.date)||a.costureira.localeCompare(b.costureira));
},[reports]);
const returnWholeSeparationBatch=()=>{
 const [date,costureira]=String(selectedSeparationBatch||'').split('|');
 if(!date||!costureira){setMessage('Selecione a data e a costureira do lote.');return}
 const matches=reports.filter(r=>String(r.date||'').slice(0,10)===date&&String(r.costureira||'').trim()===costureira);
 const pending=matches.reduce((sum,r)=>sum+(r.items||[]).reduce((sub,item)=>sub+Math.max(0,n(item.qty)-returnedQtyFor(r,item)),0),0);
 if(!pending){setMessage('Este lote não tem peças pendentes de retorno.');return}
 if(!confirm('Registrar o retorno de TODAS as '+fmt(pending)+' peças ainda na costura deste lote ('+fmtDate(date)+' · '+costureira+')?'))return;
 const now=new Date().toISOString(),a=actor(),updatedReports=reports.map(r=>{
  if(!matches.some(x=>x.id===r.id))return r;
  const returnedItems=[];
  const items=(r.items||[]).map(item=>{
   const remaining=Math.max(0,n(item.qty)-returnedQtyFor(r,item));
   if(remaining>0)returnedItems.push({itemId:item.id,product:item.product,color:item.color||'SEM COR',pedido:item.pedido||'',qty:remaining});
   return remaining>0?{...item,returnedQty:n(item.returnedQty)+remaining}:item;
  });
  return returnedItems.length?{...r,items,returns:[...(r.returns||[]),{id:uid(),date:now,createdBy:a,archived:false,items:returnedItems}],updatedAt:now}:r;
 });
 const nextLists=lists.map(list=>{
  let changed=false;
  const items=(list.items||[]).map(item=>{
   let add=0;
   for(const r of matches)if(r.listId===list.id)for(const ri of (r.items||[]))if(ri.id===item.id)add+=Math.max(0,n(ri.qty)-returnedQtyFor(r,ri));
   if(!add)return item;
   changed=true;return {...item,separacaoQty:n(item.separacaoQty??item.qty)+add};
  });
  return changed?{...list,items}:list;
 });
 saveLists(nextLists);saveReports(updatedReports);
 setMessage('Lote colocado em separação: '+fmt(pending)+' peças de '+costureira+'.');
};
const archiveWholeSeparationBatch=()=>{
 const [date,costureira]=String(selectedSeparationBatch||'').split('|');
 if(!date||!costureira){setMessage('Selecione a data e a costureira do lote.');return}
 const targets=reports.filter(r=>String(r.date||'').slice(0,10)===date&&String(r.costureira||'').trim()===costureira&&(r.returns||[]).some(ret=>!ret.archived));
 const count=targets.reduce((sum,r)=>sum+(r.returns||[]).filter(ret=>!ret.archived).length,0);
 if(!count){setMessage('Não há retornos pendentes de arquivamento neste lote.');return}
 if(!confirm('Arquivar todos os '+count+' retornos deste lote ('+fmtDate(date)+' · '+costureira+')? O histórico será preservado.'))return;
 const a=actor(),now=new Date().toISOString(),ids=new Set(targets.map(r=>r.id));
 saveReports(reports.map(r=>!ids.has(r.id)?r:{...r,returns:(r.returns||[]).map(ret=>ret.archived?ret:{...ret,archived:true,archivedAt:now,archivedBy:a}),updatedAt:now}));
 setMessage('Lote arquivado. O histórico continua disponível em ARQUIVADOS.');
};

const totalReport=reportList?reportList.items.filter(x=>!isDirectToSeparation(x)).reduce((s,x)=>s+Math.min(n(sendQty[x.id]),n(x.qty)),0):0;
const totals=useMemo(()=>{const m={};for(const r of reports)m[r.costureira]=(m[r.costureira]||0)+r.items.reduce((s,x)=>s+n(x.qty),0);return m},[reports]);
const seamstressDetails=useMemo(()=>{const map={};for(const name of SEAMSTRESSES)map[name]={sent:0,returned:0,remaining:0,items:[]};for(const r of reports){const name=r.costureira||'SEM COSTUREIRA';if(!map[name])map[name]={sent:0,returned:0,remaining:0,items:[]};for(const x of r.items||[]){const sent=n(x.qty),returned=returnedQtyFor(r,x),remaining=Math.max(0,sent-returned);map[name].sent+=sent;map[name].returned+=returned;map[name].remaining+=remaining;map[name].items.push({id:r.id+'|'+x.id,reportId:r.id,product:x.product||'—',color:x.color||'SEM COR',pedido:x.pedido||'—',listName:r.listName||'—',date:r.date,costureira:name,sent,returned,remaining});}}return map},[reports]);const sewingBalance=useMemo(()=>reports.reduce((s,r)=>s+(r.items||[]).reduce((a,x)=>a+Math.max(0,n(x.qty)-returnedQtyFor(r,x)),0),0),[reports]);
const returnedTotal=useMemo(()=>reports.reduce((s,r)=>s+(r.items||[]).reduce((a,x)=>a+returnedQtyFor(r,x),0),0),[reports]);
const printReport=async(r,mode='completo')=>{const grouped=groupProducts(r.items||[]),materials=calculateMaterials(r.items||[]);const productsHtml='<h2>1. PRODUTOS AGRUPADOS NO ENVIO</h2><table><thead><tr><th>PRODUTO</th><th>QUANTIDADE</th><th>CORES</th><th>Nº PEDIDOS</th></tr></thead><tbody>'+grouped.map(x=>'<tr><td>'+x.product+'</td><td>'+fmt(x.qty)+'</td><td>'+x.colors.join(', ')+'</td><td>'+x.orders.join(', ')||'—'+'</td></tr>').join('')+'</tbody></table><div class="total">TOTAL DE PEÇAS: '+fmt((r.items||[]).reduce((s,x)=>s+n(x.qty),0))+'</div>';const materialsHtml='<h2>2. MATERIAIS PARA COSTURA</h2>'+matrixHtml(materials,'MATERIAIS POR COR')+simpleMaterialHtml(materials,'FERRAGENS E REGULADORES',x=>isHardwareMaterial(x.material))+simpleMaterialHtml(materials,'MATERIAIS SEM COR',x=>NO_COLOR.has(norm(x.material).toLowerCase()));const html='<!doctype html><html><head><meta charset="utf-8"><title>WORKNEO · Relatório</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Inter,Arial,sans-serif;color:#152746;font-size:11px;line-height:1.45;background:linear-gradient(145deg,#f3f7ff 0%,#fff 45%,#eef5ff 100%);padding:68px 22px 28px;max-width:1500px;margin:0 auto}.report-actions{position:fixed;top:0;left:0;right:0;z-index:9999;display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;background:linear-gradient(105deg,#101e3b,#193d7a 65%,#1769e0);box-shadow:0 5px 18px #0d244522}.report-actions button{border:0;border-radius:10px;padding:10px 16px;font-weight:800;font-size:12px;cursor:pointer;transition:transform .15s,box-shadow .15s}.report-actions button:hover{transform:translateY(-1px);box-shadow:0 5px 12px #0002}.close-report{background:#fff;color:#15356b}h1{font-size:clamp(22px,2.5vw,30px);line-height:1.2;margin:0 0 8px;color:#12264b;border:0;border-bottom:5px solid transparent;border-image:linear-gradient(90deg,#1769e0,#38bdf8,#6655ee) 1;padding:0 0 13px;letter-spacing:-.025em}h2{font-size:15px;margin:22px 0 9px;color:#fff;background:linear-gradient(100deg,#1769e0,#3157d5 65%,#6552e8);border:0;border-left:6px solid #38bdf8;padding:11px 14px;border-radius:9px;box-shadow:0 5px 12px #1769e01a}h3{font-size:12px;margin:16px 0 7px;color:#15356b}.meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0 20px}.meta div{border:1px solid #d9e6fb;background:linear-gradient(145deg,#fff,#f1f6ff);border-radius:11px;padding:12px 14px;box-shadow:0 5px 14px #173b7110;min-height:64px}.meta b{display:inline-block;color:#1769e0;font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px}table{width:100%;border-collapse:separate;border-spacing:0;margin:8px 0 14px;border:1px solid #d7e3f5;border-radius:11px;overflow:hidden;background:#fff;box-shadow:0 6px 18px #15356b0b}thead{display:table-header-group}th{background:linear-gradient(100deg,#142747,#1d4f9e);color:#fff;font-size:10px;text-transform:uppercase;letter-spacing:.045em;padding:11px 12px}td{padding:10px 12px;color:#203553}tbody tr:nth-child(even) td{background:#f1f6ff}tbody tr:hover td{background:#e8f1ff}th,td{border-right:1px solid #dbe3ed;border-bottom:1px solid #dbe3ed;padding:6px 7px;text-align:left}th{background:#14213d;color:#fff;font-size:9px;letter-spacing:.03em}tr:nth-child(even) td{background:#f7faff}tr:last-child td{border-bottom:0}th:last-child,td:last-child{border-right:0}td:nth-child(n+2){text-align:center}.total{font-weight:900;font-size:15px;margin:10px 0;padding:13px 16px;background:linear-gradient(100deg,#e4efff,#ece9ff);border:1px solid #cbdcff;border-radius:10px;color:#173b83;box-shadow:0 5px 14px #174ea610}.note{font-size:9px;color:#64748b;margin-top:18px;border-top:1px solid #dbe3ed;padding-top:10px}.print-only{display:block}@media(max-width:700px){body{padding:62px 10px 20px}.meta{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.meta div{padding:9px;font-size:10px}h1{font-size:22px}h2{font-size:13px;padding:9px}table{font-size:10px}th,td{padding:7px 6px}}@media print{body{padding:0;background:#fff;max-width:none}.report-actions{display:none}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid;break-after:auto}.meta div{box-shadow:none}.total{box-shadow:none}}</style></head><body><div class="report-actions"><button class="close-report" onclick="try{window.close()}catch(e){};setTimeout(function(){if(!window.closed){history.back()}},150)">✕ FECHAR RELATÓRIO</button></div><h1>WORKNEO · RELATÓRIO DE MATERIAIS PARA COSTURA</h1><div class="meta"><div><b>COSTUREIRA</b><br>'+r.costureira+'</div><div><b>LISTA</b><br>'+r.listName+'</div><div><b>DATA DA SEPARAÇÃO</b><br>'+fmtDate(r.date)+'</div><div><b>QUANTIDADE DE PEÇAS</b><br>'+fmt((r.items||[]).reduce((s,x)=>s+n(x.qty),0))+'</div></div>'+(mode==='pecas'?productsHtml:mode==='materiais'?materialsHtml:productsHtml+materialsHtml)+'<div class="note">Materiais calculados exclusivamente a partir das fichas técnicas da planilha FICHA SEPARAÇÃO 2026. A cor não encontrada na ficha usa a mesma regra técnica do produto, pois o processo de fabricação permanece o mesmo.</div></body></html>';if(Capacitor.isNativePlatform()){try{setMessage('Gerando PDF...');const holder=document.createElement('div');const parsed=new DOMParser().parseFromString(html,'text/html');const style=document.createElement('style');style.textContent=Array.from(parsed.querySelectorAll('style')).map(x=>x.textContent).join('\
');holder.appendChild(style);const content=document.createElement('div');content.innerHTML=parsed.body.innerHTML;holder.appendChild(content);holder.style.position='fixed';holder.style.left='-100000px';holder.style.top='0';holder.style.width='277mm';holder.style.background='#fff';document.body.appendChild(holder);const blob=await html2pdf().set({margin:[8,8,8,8],filename:'WORKNEO-relatorio.pdf',image:{type:'jpeg',quality:.96},html2canvas:{scale:2,useCORS:true,backgroundColor:'#fff'},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'}}).from(content).outputPdf('blob');holder.remove();const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob)});const fileName='WORKNEO-relatorio-'+Date.now()+'.pdf';const written=await Filesystem.writeFile({path:fileName,data:base64,directory:Directory.Cache});const uri=(await Filesystem.getUri({directory:Directory.Cache,path:fileName})).uri;await FileOpener.open({filePath:uri,contentType:'application/pdf',openWithDefault:false});setMessage('PDF pronto. Escolha o aplicativo para abrir.')}catch(e){console.error(e);setMessage('Não foi possível abrir o PDF.');}}else{const w=window.open('','_blank');if(!w){setMessage('Permita pop-ups para imprimir.');return}w.document.write(html);w.document.close();w.focus();setTimeout(()=>w.print(),250)}};
const deleteReport=id=>{
 if(workspace?.role!=='admin'){setMessage('Somente o administrador pode reverter relatórios.');return}
 const report=reports.find(r=>r.id===id);
 if(!report){setMessage('Relatório não encontrado.');return}
 const sourceList=lists.find(l=>l.id===report.listId);
 if(!sourceList){setMessage('Não foi possível localizar a lista original deste relatório. O relatório foi mantido para evitar perda de peças.');return}
 const total=(report.items||[]).reduce((sum,item)=>sum+n(item.qty),0);
 if(!confirm('REVERTER E EXCLUIR este relatório de '+report.costureira+'?\\n\\n'+fmt(total)+' peças voltarão para a lista original. O histórico deste envio e os retornos vinculados a ele serão removidos. Esta ação não pode ser desfeita.'))return;
 const restoreById=new Map();
 for(const item of report.items||[]){
  const key=String(item.id||'');
  if(!key){setMessage('Há um item sem identificação neste relatório. Nada foi alterado.');return}
  const previous=restoreById.get(key)||{item,qty:0,returned:0};
  previous.qty+=n(item.qty);
  previous.returned+=returnedQtyFor(report,item);
  restoreById.set(key,previous);
 }
 const restoredItems=[...(sourceList.items||[])];
 for(const [itemId,entry] of restoreById){
  const index=restoredItems.findIndex(x=>String(x.id)===itemId);
  const availableAgain=Math.max(0,entry.qty-Math.min(entry.qty,entry.returned));
  if(index>=0){
   const original=restoredItems[index];
   restoredItems[index]={...original,qty:n(original.qty)+entry.qty,separacaoQty:n(original.separacaoQty??original.qty)+availableAgain};
  }else{
   const original=entry.item;
   restoredItems.push({...original,qty:entry.qty,separacaoQty:availableAgain,returnedFromReportId:undefined,returnedAt:undefined});
  }
 }
 saveLists(lists.map(l=>l.id===sourceList.id?{...l,items:restoredItems}:l));
 saveReports(reports.filter(r=>r.id!==id));
 setExpandedOrder('');
 setMessage('Relatório revertido e excluído. '+fmt(total)+' peças foram devolvidas à lista '+sourceList.name+'.');
};
const refreshTeam=async()=>{if(!workspace?.workspace_id)return;try{setTeamMembers(await listWorkspaceMembers(workspace.workspace_id))}catch(error){setMessage(error?.message||'Não foi possível carregar a equipe.')}};
const addTeamMember=async()=>{if(workspace?.role!=='admin'){setMessage('Somente o administrador pode adicionar colaboradores.');return}if(!teamEmail.trim()){setMessage('Informe o e-mail do colaborador.');return}try{await addWorkspaceMember(workspace.workspace_id,teamEmail.trim(),teamName.trim());setTeamEmail('');setTeamName('');await refreshTeam();setMessage('Colaborador adicionado à equipe.')}catch(error){setMessage(error?.message||'Não foi possível adicionar o colaborador.')}};
const changeTeamRole=async(userId,role)=>{try{await setWorkspaceMemberRole(workspace.workspace_id,userId,role);await refreshTeam();setMessage('Função atualizada.')}catch(error){setMessage(error?.message||'Não foi possível alterar a função.')}};
const removeTeamMember=async(userId)=>{if(!confirm('Remover este colaborador da equipe?'))return;try{await removeWorkspaceMember(workspace.workspace_id,userId);await refreshTeam();setMessage('Colaborador removido da equipe.')}catch(error){setMessage(error?.message||'Não foi possível remover o colaborador.')}};
return <div className={"app "+(desktopView?"desktop-view":"mobile-view")}><header className="top"><div><div className="brand">NEOCOOLER</div><div className="subtitle">Lista → Relatório → Materiais → Costura</div></div><div className="top-actions"><div className="status">{isSupabaseConfigured?(session?'☁ '+(session.user.email||'conta conectada'):'☁ login necessário'):'☁ nuvem não configurada'}</div><div className="status">● {syncStatus}</div><button className="backup-btn view-mode-btn" onClick={()=>setDesktopView(v=>!v)} aria-pressed={desktopView}>{desktopView?'📱 VISÃO CELULAR':'🖥️ VISÃO COMPUTADOR'}</button><button className="backup-btn" onClick={()=>downloadBackup(lists,reports,setMessage)}>⬇ BACKUP</button><label className="backup-btn backup-import">⬆ RESTAURAR<input type="file" accept=".json,application/json" onChange={e=>{importBackup(e.target.files?.[0],saveLists,saveReports,setMessage);e.target.value=''}}/></label>{session&&<button className="backup-btn" onClick={logout}>SAIR</button>}</div></header>
{shareToken?<PublicShare data={publicShare} loading={publicShareLoading} error={publicShareError} filters={publicFilters} setFilters={setPublicFilters}/>:<>{isSupabaseConfigured&&!authLoading&&!session?<section className="auth-panel"><div className="auth-card"><div className="auth-logo">NEOCOOLER</div><h2>{authMode==='signup'?'Criar conta':'Entrar na NEOCOOLER'}</h2><p>Use a mesma conta no computador e no Android para manter listas e relatórios sincronizados na nuvem.</p><form onSubmit={handleAuth}><input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="Seu e-mail" autoComplete="email"/><input type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="Senha" autoComplete={authMode==='signup'?'new-password':'current-password'}/><button className="primary" disabled={authBusy}>{authBusy?'AGUARDE...':authMode==='signup'?'CRIAR CONTA':'ENTRAR'}</button></form><div className="auth-links">{authMode==='login'?<><button onClick={()=>setAuthMode('signup')}>Criar nova conta</button><button onClick={resetPassword}>Esqueci minha senha</button></>:<button onClick={()=>setAuthMode('login')}>Já tenho uma conta</button>}</div><div className="auth-note">O backup JSON continua disponível como cópia independente.</div></div></section>:null}
{!isSupabaseConfigured||session?<nav className="tabs"><button className={tab==='pedidos-corte'?'active':''} onClick={()=>setTab('pedidos-corte')}>✂️ PEDIDOS E CORTE</button><button className={tab==='listas'?'active':''} onClick={()=>setTab('listas')}>📋 LISTAS</button><button className={tab==='separacao'?'active':''} onClick={()=>setTab('separacao')}>📦 SEPARAÇÃO</button><button className={tab==='relatorios'?'active':''} onClick={()=>setTab('relatorios')}>📄 RELATÓRIOS</button><button className={tab==='acompanhamento'?'active':''} onClick={()=>setTab('acompanhamento')}>🔎 ACOMPANHAMENTO</button><button className={tab==='sublimadores'?'active':''} onClick={()=>setTab('sublimadores')}>🎨 SUBLIMADORES</button>{session&&<button className={tab==='equipe'?'active':''} onClick={()=>{setTab('equipe');refreshTeam()}}>👥 EQUIPE</button>}</nav>:null}
{isSupabaseConfigured&&authLoading?<div className="auth-loading">Carregando sessão...</div>:null}
{message&&<div className="message" onClick={()=>setMessage('')}>{message}</div>}
{(!isSupabaseConfigured||session)&&quickLaunchOpen&&<div className="quick-launch-overlay" role="dialog" aria-modal="true" aria-labelledby="quick-launch-title"><section className="quick-launch-card"><div className="quick-launch-heading"><div><span className="eyebrow">WORKNEO · LANÇAMENTO RÁPIDO</span><h2 id="quick-launch-title">Adicionar item à lista</h2><p>Após lançar, lista, cor e pedido ficam selecionados para o próximo item.</p></div><button type="button" className="quick-launch-close" onClick={()=>setQuickLaunchOpen(false)} aria-label="Fechar">×</button></div><label className="quick-launch-list-label">LISTA<select value={selectedListId} onChange={e=>setSelectedListId(e.target.value)}><option value="">Selecione a lista...</option>{lists.filter(l=>!isEmptyList(l)).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>{lists.filter(l=>!isEmptyList(l)).length===0?<div className="empty">Nenhuma lista disponível. Crie uma lista primeiro na tela LISTAS.</div>:<><div className="quick-launch-form"><label>PRODUTO<input list="workneo-quick-product-options" value={item.product} onChange={e=>setItem({...item,product:e.target.value})} placeholder="Digite para buscar produto..." autoComplete="off"/><datalist id="workneo-quick-product-options">{PRODUCTS.map(p=><option key={p} value={p}/>)}</datalist></label><label>QUANTIDADE<input type="number" min="1" inputMode="numeric" value={item.qty} onChange={e=>setItem({...item,qty:e.target.value})} placeholder="Ex.: 24"/></label>{!isNoColorProduct(item)&&<label>COR<select value={item.color} onChange={e=>setItem({...item,color:e.target.value})}><option value="">Selecione...</option>{COLORS.map(color=><option key={color} value={color}>{color}</option>)}</select></label>}<label>Nº PEDIDO<input value={item.pedido} onChange={e=>setItem({...item,pedido:e.target.value})} placeholder="Ex.: 11207"/></label><label>SUBLIMADOR<input list="workneo-sublimadores-options" value={item.sublimador||''} onChange={e=>setItem({...item,sublimador:e.target.value})} onBlur={e=>setItem({...item,sublimador:e.target.value.trim().toLocaleUpperCase('pt-BR')})} placeholder="Selecione ou digite um nome"/><datalist id="workneo-sublimadores-options">{availableSublimadores.map(x=><option key={x} value={x}/>)}</datalist></label></div><div className="quick-launch-actions"><button type="button" className="secondary-action" onClick={()=>setQuickLaunchOpen(false)}>Fechar</button><button type="button" className="primary" onClick={addItem}>＋ LANÇAR ITEM</button></div></>}</section></div>}
{tab==='listas'?filteredLists.length+' lista(s) encontrada(s)':tab==='relatorios'?filteredReports.length+' relatório(s) encontrado(s)':tab==='acompanhamento'?'Pesquisa de produção · listas, costura, retornos e pendências':''}
{(!isSupabaseConfigured||session)&&tab==='acompanhamento'&&<PublicShare data={{lists,reports,share:{share_type:'general'}}} loading={false} error="" filters={trackingFilters} setFilters={setTrackingFilters} registeredOrders={registeredOrders}/>}
 {(!isSupabaseConfigured||session)&&tab==='pedidos-corte'&&<OrdersCut workspace={workspace} session={session} setMessage={setMessage} reports={reports} lists={lists} sublimadores={availableSublimadores}/>}
  {(!isSupabaseConfigured||session)&&tab==='listas'&&<main className="page main-lists-premium"><section className="panel lists-overview-premium"><div className="section-head"><div><div className="eyebrow">📦 ORGANIZAÇÃO DE PEDIDOS</div><h2>LISTA DE SEPARAÇÃO</h2><p>A lista recebe os produtos do pedido. O campo <b>SEPARAÇÃO</b> mostra o saldo disponível para novo envio à costura. O cálculo de materiais acontece somente no Relatório.</p></div></div><div className="list-grid">{lists.length===0?<div className="empty">Nenhuma lista criada.</div>:filteredLists.length===0?<div className="empty">Nenhuma lista corresponde à pesquisa.</div>:filteredLists.map(l=><button key={l.id} className={'list-card '+(selectedListId===l.id?'selected':'')} onClick={()=>{setSelectedListId(l.id);setReportListId(l.id)}}><b>{l.name}</b><span>{l.items.length} linhas · {fmt(l.items.reduce((s,x)=>s+n(x.qty),0))} peças</span></button>)}</div></section>
{currentList&&<section className="panel current-list-premium"><div className="section-head"><div><div className="eyebrow">✦ LISTA SELECIONADA</div><h2>{currentList.name}</h2><p>PRODUTO · QUANT. · COR · Nº PEDIDO</p></div><div className="big-number">{fmt(currentList.items.reduce((s,x)=>s+n(x.qty),0))}<small>peças</small></div></div><div className="form-grid"><label>PRODUTO<input className="product-search-input" list="workneo-product-options" value={item.product} onChange={e=>setItem({...item,product:e.target.value})} placeholder="Digite uma letra ou o nome do produto..." autoComplete="off"/><datalist id="workneo-product-options">{PRODUCTS.map(p=><option key={p} value={p}/>)}</datalist><small className="product-search-hint">Digite para filtrar as opções e selecione o produto correto.</small></label><label>QUANTIDADE<input type="number" min="1" value={item.qty} onChange={e=>setItem({...item,qty:e.target.value})}/></label>{!isNoColorProduct(item)&&<label>COR<select value={item.color} onChange={e=>setItem({...item,color:e.target.value})}><option value="">Selecione...</option>{COLORS.map(c=><option key={c}>{c}</option>)}</select></label>}<label>Nº PEDIDO<input value={item.pedido} onChange={e=>setItem({...item,pedido:e.target.value})} placeholder="Ex.: 11207"/></label><label>SUBLIMADOR<input list="workneo-sublimadores-options" value={item.sublimador||''} onChange={e=>setItem({...item,sublimador:e.target.value})} onBlur={e=>setItem({...item,sublimador:e.target.value.trim().toLocaleUpperCase('pt-BR')})} placeholder="Selecione ou digite um nome"/><datalist id="workneo-sublimadores-options">{availableSublimadores.map(x=><option key={x} value={x}/>)}</datalist></label><label>DATA DO LANÇAMENTO<input type="date" value={item.launchDate||today()} onChange={e=>setItem({...item,launchDate:e.target.value})}/></label></div><button className="primary" onClick={addItem}>+ ADICIONAR À LISTA</button>
<div className="list-view-toolbar"><span>VISUALIZAR COMO</span><div className="list-view-switch" role="group" aria-label="Modo de visualização dos itens"><button className={listViewMode==='detalhado'?'active':''} onClick={()=>setListViewMode('detalhado')}>☷ Detalhado</button><button className={listViewMode==='produto'?'active':''} onClick={()=>setListViewMode('produto')}>▦ Por produto</button><button className={listViewMode==='pedido'?'active':''} onClick={()=>setListViewMode('pedido')}># Por nº pedido</button></div></div>
{listViewMode==='detalhado'?<div className="table-wrap list-items-table"><table><thead><tr><th>PRODUTO</th><th>QUANT. LISTA</th><th>SEPARAÇÃO</th><th>COR</th><th>Nº PEDIDO</th><th>AÇÕES</th></tr></thead><tbody>{visibleCurrentItems.length?visibleCurrentItems.map(x=>{const editing=editingItemId===x.id;return <tr key={x.id}><td>{x.product}</td><td>{editing?<input className="qty edit-color-input" type="number" min="0" aria-label={'Editar quantidade de '+x.product} value={editingItemDraft.qty} onChange={e=>setEditingItemDraft(v=>({...v,qty:e.target.value}))}/>:fmt(x.qty)}</td><td><b>{fmt(x.separacaoQty??x.qty)}</b></td><td>{editing?<input className="qty edit-color-input" aria-label={'Editar cor de '+x.product} value={editingItemDraft.color} onChange={e=>setEditingItemDraft(v=>({...v,color:e.target.value}))}/>:x.color}</td><td>{editing?<input className="qty edit-color-input" aria-label={'Editar pedido de '+x.product} value={editingItemDraft.pedido} onChange={e=>setEditingItemDraft(v=>({...v,pedido:e.target.value}))}/>:x.pedido||'—'}</td><td className="list-item-actions">{editing?<><select aria-label="Mover item para outra lista" value={editingItemDraft.listId||selectedListId} onChange={e=>setEditingItemDraft(v=>({...v,listId:e.target.value}))}><option value="">Lista atual</option>{lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select><button className="primary" onClick={()=>saveItemEdits(x.id)}>Salvar alterações</button><button className="secondary-action" onClick={()=>{setEditingItemId('');setEditingItemDraft({color:'',qty:'',pedido:'',listId:''})}}>Cancelar</button></>:<button className="secondary-action" onClick={()=>{setEditingItemId(x.id);setEditingItemDraft({color:x.color==='SEM COR'?'':x.color,qty:String(x.qty??0),pedido:String(x.pedido||''),listId:selectedListId})}}>✎ Editar item</button>} {isDirectToSeparation(x)&&<button className={x.separationCompleted?'secondary-action':'primary'} onClick={()=>toggleDirectSeparationCompleted(x.id)}>{x.separationCompleted?'↩ Reabrir separação':'✓ Concluir separação'}</button>} {workspace?.role==='admin'&&<button className="danger" onClick={()=>removeItem(x.id)}>Excluir</button>}</td></tr>}):<tr><td colSpan="6" className="empty">Esta lista ainda não possui itens.</td></tr>}</tbody></table></div>:null}
{listViewMode==='produto'?<div className="table-wrap list-items-table"><table><thead><tr><th>PRODUTO</th><th>QUANTIDADE TOTAL</th><th>SEPARAÇÃO TOTAL</th><th>CORES</th><th>Nº PEDIDOS</th><th>LINHAS</th></tr></thead><tbody>{groupedCurrentItems.products.length?groupedCurrentItems.products.map(x=><tr key={x.key}><td><strong>{x.product}</strong></td><td>{fmt(x.qty)}</td><td><b>{fmt(x.separacao)}</b></td><td>{x.colors.join(', ')}</td><td>{x.orders.join(', ')}</td><td>{x.lines}</td></tr>):<tr><td colSpan="6" className="empty">Nenhum produto pendente.</td></tr>}</tbody></table></div>:null}
{listViewMode==='pedido'?<div className="list-order-groups">{groupedCurrentItems.orders.length?groupedCurrentItems.orders.map(order=><article className="list-order-card" key={order.key}><div className="list-order-head"><div><small>NÚMERO DO PEDIDO</small><strong>{order.pedido}</strong></div><div className="list-order-total"><small>PEÇAS PENDENTES</small><strong>{fmt(order.qty)}</strong></div></div><div className="table-wrap list-items-table"><table><thead><tr><th>PRODUTO</th><th>QUANTIDADE</th><th>CORES</th></tr></thead><tbody>{order.products.map(p=><tr key={p.product}><td>{p.product}</td><td>{fmt(p.qty)}</td><td>{p.colors.join(', ')}</td></tr>)}</tbody></table></div></article>):<div className="empty">Nenhum pedido pendente.</div>}</div>:null}</section>}
<style>{`.main-lists-premium{gap:22px}.main-lists-premium .panel{border:1px solid #d9e5f8;border-radius:22px;background:linear-gradient(145deg,#fff 0%,#f6f9ff 100%);box-shadow:0 12px 34px rgba(30,64,130,.09);padding:26px;overflow:hidden}.main-lists-premium .eyebrow{color:#1769e8;font-weight:900;letter-spacing:.1em;font-size:12px}.main-lists-premium .section-head h2{color:#102650;font-size:25px;font-weight:850;letter-spacing:-.025em;margin:5px 0 7px}.main-lists-premium .section-head p{color:#627493;line-height:1.55}.main-lists-premium .create-row{display:flex;gap:12px;align-items:center;margin:20px 0 18px}.main-lists-premium .create-row input{flex:1;min-width:0;border:1px solid #cad9f1;border-radius:13px;padding:14px 16px;background:#fff;box-shadow:inset 0 1px 2px #17255408}.main-lists-premium .create-row button,.main-lists-premium button.primary{border:0;border-radius:13px;background:linear-gradient(135deg,#1769e8,#5145e5);color:white;font-weight:850;padding:14px 20px;box-shadow:0 7px 16px #255be533;transition:transform .18s,box-shadow .18s}.main-lists-premium .create-row button:hover,.main-lists-premium button.primary:hover{transform:translateY(-1px);box-shadow:0 10px 20px #255be544}.main-lists-premium .list-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:13px}.main-lists-premium .list-card{position:relative;text-align:left;border:1px solid #d6e2f6;border-radius:15px;background:linear-gradient(145deg,#fff,#f3f7ff);padding:17px 18px;box-shadow:0 4px 12px #193a7508;transition:all .18s}.main-lists-premium .list-card:before{content:'';position:absolute;left:0;top:12px;bottom:12px;width:4px;border-radius:0 4px 4px 0;background:linear-gradient(#1685ff,#6c4ce8)}.main-lists-premium .list-card b{display:block;color:#173568;font-size:15px;margin-bottom:7px}.main-lists-premium .list-card span{display:block;color:#667995;font-size:12px}.main-lists-premium .list-card:hover{transform:translateY(-2px);border-color:#8db5ff;box-shadow:0 9px 20px #2456a51a}.main-lists-premium .list-card.selected{border-color:#2774f5;background:linear-gradient(135deg,#eaf2ff,#f1edff);box-shadow:0 0 0 2px #2774f51c,0 8px 20px #2456a51a}.main-lists-premium .current-list-premium{border-top:4px solid #2875f5}.main-lists-premium .big-number{color:#154fc0;font-size:38px;font-weight:950;line-height:1}.main-lists-premium .big-number small{display:block;color:#687c9d;font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;margin-top:5px}.main-lists-premium .form-grid{gap:15px;margin:20px 0}.main-lists-premium label{color:#566b8c;font-size:12px;font-weight:850;letter-spacing:.045em}.main-lists-premium input,.main-lists-premium select{border:1px solid #cbd9ef!important;border-radius:13px!important;background:#fff!important;min-height:50px;padding:12px 15px!important;transition:border-color .18s,box-shadow .18s}.main-lists-premium input:focus,.main-lists-premium select:focus{outline:none;border-color:#4386ff!important;box-shadow:0 0 0 4px #4386ff20!important}.main-lists-premium .list-items-table{margin-top:20px;border:1px solid #d8e4f5;border-radius:15px;overflow:auto;background:#fff}.main-lists-premium .list-items-table table{width:100%;border-collapse:separate;border-spacing:0;min-width:760px}.main-lists-premium .list-items-table thead th{background:linear-gradient(100deg,#153a7c,#2466ce);color:#fff;font-size:11px;letter-spacing:.07em;padding:15px 14px;border:0}.main-lists-premium .list-items-table tbody td{padding:16px 14px;border-bottom:1px solid #e7edf7;color:#213553}.main-lists-premium .list-items-table tbody tr:nth-child(even){background:#f7faff}.main-lists-premium .list-items-table tbody tr:hover{background:#edf4ff}.main-lists-premium .list-items-table tbody tr:last-child td{border-bottom:0}.main-lists-premium .list-items-table .danger{border:1px solid #fecaca;border-radius:10px;padding:8px 13px;background:#fff1f2;color:#c62838;font-weight:800}.main-lists-premium .empty{padding:22px;color:#7183a0;text-align:center}@media(max-width:700px){.main-lists-premium .panel{padding:17px;border-radius:17px}.main-lists-premium .create-row{align-items:stretch;flex-direction:column}.main-lists-premium .create-row button{width:100%}.main-lists-premium .section-head h2{font-size:21px}.main-lists-premium .big-number{font-size:30px}}`}</style></main>}
{(!isSupabaseConfigured||session)&&tab==='sublimadores'&&<main className="page"><section className="panel"><div className="section-head"><div><div className="eyebrow">🎨 CONTROLE DE SUBLIMAÇÃO</div><h2>PRODUÇÃO POR SUBLIMADOR</h2><p>Acompanhe a produção desde o lançamento na lista, sem esperar o envio para a costura.</p></div></div><label className="filter-field">SUBLIMADOR<select value={selectedSublimador} onChange={e=>setSelectedSublimador(e.target.value)}><option value="">Todos os sublimadores</option>{sublimadorProduction.map(x=><option key={x.name} value={x.name}>{x.name}</option>)}</select></label><div className="form-grid" style={{gridTemplateColumns:'repeat(4,minmax(0,1fr))',margin:'12px 0'}}>{[['todos','Todo o período'],['diario','Diário'],['semanal','Semanal'],['mensal','Mensal'],['personalizado','Período específico']].map(([value,label])=><button key={value} type="button" className={sublimadorPeriod===value?'primary':'secondary-action'} onClick={()=>setSublimadorPeriod(value)}>{label}</button>)}</div>{sublimadorPeriod!=='todos'&&<div className="form-grid" style={{margin:'10px 0'}}>{sublimadorPeriod==='personalizado'?<><label>DATA INICIAL<input type="date" value={sublimadorStartDate} onChange={e=>setSublimadorStartDate(e.target.value)}/></label><label>DATA FINAL<input type="date" value={sublimadorEndDate} min={sublimadorStartDate} onChange={e=>setSublimadorEndDate(e.target.value)}/></label></>:<label>REFERÊNCIA DO PERÍODO<input type="date" value={sublimadorReferenceDate} onChange={e=>setSublimadorReferenceDate(e.target.value)}/></label>}</div>}{sublimadorProduction.filter(x=>!selectedSublimador||x.name===selectedSublimador).length===0?<div className="empty">Nenhuma produção com sublimador informado. Selecione o sublimador no lançamento da lista.</div>:sublimadorProduction.filter(x=>!selectedSublimador||x.name===selectedSublimador).map(row=><article className="panel" key={row.name}><div className="section-head"><div><h3>{row.name}</h3><p>{fmt(filterSublimadorOrders(row.orders).reduce((t,p)=>t+p.pending,0))} aguardando costura · {fmt(filterSublimadorOrders(row.orders).reduce((t,p)=>t+p.sent,0))} já enviadas</p></div><div className="big-number">{fmt(filterSublimadorOrders(row.orders).reduce((t,p)=>t+p.pending+p.sent,0))}<small>peças</small></div></div><div className="form-grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))',margin:'12px 0'}}><button type="button" className={sublimadorView==='pedidos'?'primary':'secondary-action'} onClick={()=>setSublimadorView('pedidos')}>📋 Ver por pedido</button><button type="button" className={sublimadorView==='produtos'?'primary':'secondary-action'} onClick={()=>setSublimadorView('produtos')}>📦 Total por produto</button></div>{sublimadorView==='pedidos'?<div className="table-wrap"><table><thead><tr><th>DATA DO LANÇAMENTO</th><th>PEDIDO</th><th>PRODUTO</th><th>AGUARDANDO COSTURA</th><th>ENVIADAS</th><th>TOTAL</th></tr></thead><tbody>{filterSublimadorOrders(row.orders).map((p,i)=><tr key={p.pedido+'-'+p.product+'-'+i}><td>{p.launchDate?new Date(p.launchDate+'T12:00:00').toLocaleDateString('pt-BR'):'—'}</td><td><b>{p.pedido}</b></td><td>{p.product}</td><td>{fmt(p.pending)}</td><td>{fmt(p.sent)}</td><td><b>{fmt(p.pending+p.sent)}</b></td></tr>)}</tbody></table></div>:<div className="table-wrap"><table><thead><tr><th>PRODUTO SUBLIMADO</th><th>AGUARDANDO COSTURA</th><th>ENVIADAS</th><th>TOTAL PRODUZIDO</th></tr></thead><tbody>{[...filterSublimadorOrders(row.orders).reduce((map,p)=>{const v=map.get(p.product)||{product:p.product,pending:0,sent:0};v.pending+=p.pending;v.sent+=p.sent;map.set(p.product,v);return map},new Map()).values()].sort((a,b)=>a.product.localeCompare(b.product,'pt-BR')).map(p=><tr key={p.product}><td><b>{p.product}</b></td><td>{fmt(p.pending)}</td><td>{fmt(p.sent)}</td><td><b>{fmt(p.pending+p.sent)}</b></td></tr>)}</tbody></table></div>}</article>)}</section></main>}
{(!isSupabaseConfigured||session)&&tab==='relatorios'&&<main className="page"><section className="panel"><div className="section-head"><div><h2>GERAR RELATÓRIO A PARTIR DA LISTA</h2><p>Escolha a lista, a costureira e o envio. A ficha técnica calcula automaticamente zíperes, etiquetas, fitas, linhas e demais materiais.</p></div></div><div className="form-grid"><label>LISTA<select value={reportListId} onChange={e=>{setReportListId(e.target.value);setSendQty({});setReportItemFilters({product:'',color:'',pedido:''})}}><option value="">Selecione a lista...</option>{lists.filter(l=>(l.items||[]).some(x=>n(x.qty)>0)).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>COSTUREIRA<select value={costureira} onChange={e=>setCostureira(e.target.value)}><option value="">Selecione...</option>{SEAMSTRESSES.map(s=><option key={s}>{s}</option>)}</select></label><label>DATA DO ENVIO<input type="date" value={reportDate} onChange={e=>setReportDate(e.target.value)}/></label></div>{reportList?<><div className="hint">Filtre por produto, cor ou número do pedido para localizar somente os itens que deseja enviar. Produtos iguais são agrupados no relatório.</div><div className="form-grid report-item-filters"><label>FILTRAR PRODUTO<input type="text" value={reportItemFilters.product} placeholder="Digite o produto..." onChange={e=>{setReportItemFilters({...reportItemFilters,product:e.target.value});setSendQty({})}} list="workneo-report-products"/><datalist id="workneo-report-products">{[...new Set(reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0).map(x=>x.product).filter(Boolean))].sort().map(p=><option key={p} value={p}/>)}</datalist></label><label>FILTRAR COR<select value={reportItemFilters.color} onChange={e=>{setReportItemFilters({...reportItemFilters,color:e.target.value});setSendQty({})}}><option value="">Todas as cores</option>{[...new Set(reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0).map(x=>x.color).filter(Boolean))].sort().map(color=><option key={color} value={color}>{color}</option>)}</select></label><label>FILTRAR Nº PEDIDO<input type="text" value={reportItemFilters.pedido} placeholder="Digite o pedido..." onChange={e=>{setReportItemFilters({...reportItemFilters,pedido:e.target.value});setSendQty({})}} list="workneo-report-orders"/><datalist id="workneo-report-orders">{[...new Set(reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0).map(x=>String(x.pedido||'')).filter(Boolean))].sort().map(p=><option key={p} value={p}/>)}</datalist></label><button type="button" className="secondary-action" onClick={()=>{setReportItemFilters({product:'',color:'',pedido:''});setSendQty({})}}>Limpar filtros</button></div><div className="table-wrap"><table><thead><tr><th>ENVIAR</th><th>PRODUTO</th><th>DISPONÍVEL</th><th>QTD. ENVIO</th><th>COR</th><th>Nº PEDIDO</th><th>LANÇADO POR</th></tr></thead><tbody>{reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0&&(!reportItemFilters.product||norm(x.product).includes(norm(reportItemFilters.product)))&&(!reportItemFilters.color||norm(x.color)===norm(reportItemFilters.color))&&(!reportItemFilters.pedido||String(x.pedido||'').toLowerCase().includes(reportItemFilters.pedido.trim().toLowerCase()))).length?reportList.items.filter(x=>!isDirectToSeparation(x)&&n(x.qty)>0&&(!reportItemFilters.product||norm(x.product).includes(norm(reportItemFilters.product)))&&(!reportItemFilters.color||norm(x.color)===norm(reportItemFilters.color))&&(!reportItemFilters.pedido||String(x.pedido||'').toLowerCase().includes(reportItemFilters.pedido.trim().toLowerCase()))).map(x=><tr key={x.id}><td><input className="check" type="checkbox" checked={n(sendQty[x.id])>0} onChange={e=>setSendQty({...sendQty,[x.id]:e.target.checked?n(x.qty):0})}/></td><td>{x.product}</td><td>{fmt(x.qty)}</td><td><input className="qty" type="number" min="0" max={n(x.qty)} value={sendQty[x.id]??0} onChange={e=>setSendQty({...sendQty,[x.id]:Math.min(n(e.target.value),n(x.qty))})}/></td><td>{x.color}</td><td>{x.pedido||'—'}</td><td>{x.createdBy?.name||x.createdBy?.email||'—'}</td></tr>):<tr><td colSpan="7" className="empty">Nenhum item com saldo corresponde aos filtros selecionados.</td></tr>}</tbody></table></div><div className="report-total">QUANTIDADE DE PEÇAS: <b>{fmt(totalReport)}</b></div><button className="primary large" onClick={generateReport}>📄 GERAR E SALVAR RELATÓRIO</button></>:<div className="empty">Escolha uma lista para carregar os itens.</div>}</section>
<section className="panel"><div className="section-head"><div><h2>SOMATÓRIA POR COSTUREIRA</h2><p>Clique no quadro da costureira para abrir os detalhes. Os números de enviados, retornados e faltantes também são clicáveis.</p></div></div><div className="summary-grid seamstress-summary-grid">{SEAMSTRESSES.map(s=>{const d=seamstressDetails[s]||{sent:0,returned:0,remaining:0,items:[]};const open=expandedSeamstress===s;const metric=expandedSeamstressMetric;const visible=metric?d.items.filter(x=>metric==='sent'?x.sent>0:metric==='returned'?x.returned>0:x.remaining>0):d.items;return <article className={'summary-card seamstress-card '+(open?'is-open':'')} key={s}><button className="summary-card-head" onClick={()=>setExpandedSeamstress(v=>v===s?'':s)} aria-expanded={open}><span>{s}</span><span className="summary-chevron">{open?'▲':'▼'}</span></button><div className="seamstress-metrics"><button className={'summary-metric sent '+(open&&metric==='sent'?'active':'')} onClick={e=>{e.stopPropagation();setExpandedSeamstress(s);setExpandedSeamstressMetric(v=>v==='sent'?'':'sent')}}><b>{fmt(d.sent)}</b><small>ENVIADAS</small></button><button className={'summary-metric returned '+(open&&metric==='returned'?'active':'')} onClick={e=>{e.stopPropagation();setExpandedSeamstress(s);setExpandedSeamstressMetric(v=>v==='returned'?'':'returned')}}><b>{fmt(d.returned)}</b><small>RETORNARAM</small></button><button className={'summary-metric remaining '+(open&&metric==='remaining'?'active':'')} onClick={e=>{e.stopPropagation();setExpandedSeamstress(s);setExpandedSeamstressMetric(v=>v==='remaining'?'':'remaining')}}><b>{fmt(d.remaining)}</b><small>FALTA RETORNAR</small></button></div>{open&&<div className="seamstress-details"><div className="seamstress-detail-title">{metric==='sent'?'PEÇAS ENVIADAS':metric==='returned'?'PEÇAS QUE JÁ VOLTARAM':'PEÇAS QUE FALTAM RETORNAR'} <span>{fmt(visible.reduce((a,x)=>a+(metric==='sent'?x.sent:metric==='returned'?x.returned:x.remaining),0))} peça(s)</span></div>{visible.length===0?<div className="empty">Nenhum item nesta situação.</div>:<div className="seamstress-items">{visible.map(x=><div className="seamstress-item" key={x.id}><div><b>{x.product}</b><span>{x.color} · Pedido {x.pedido}</span><span>{x.listName} · {fmtDate(x.date)}</span></div><div className="seamstress-item-qty">{metric==='sent'?fmt(x.sent):metric==='returned'?fmt(x.returned):fmt(x.remaining)}<small>{metric==='sent'?'ENVIADAS':metric==='returned'?'RETORNARAM':'A RETORNAR'}</small></div></div>)}</div>}</div>}</article>})}</div></section>
<section className="panel"><button className="collapsible-header" onClick={()=>setSendControlOpen(v=>!v)} aria-expanded={sendControlOpen}><span>📦 CONTROLE POR ENVIO · Relatórios salvos</span><span>{sendControlOpen?'▲':'▼'}</span></button>{!sendControlOpen?<div className="collapsed-summary">Controle por envio minimizado · {filteredReports.length} envio(s) disponível(is). Toque para consultar.</div>:<div className="collapsible-content"><div className="section-head"><div><p>Cada envio permanece individual e pode gerar os dois relatórios.</p></div></div>{filteredReports.length===0?<div className="empty">{reports.length===0?'Nenhum relatório salvo.':'Nenhum relatório corresponde à pesquisa.'}</div>:<div className="saved-list">{filteredReports.map(r=><article className="saved" key={r.id}><div><b>{r.costureira}</b><span>{r.listName} · {fmtDate(r.date)}</span><span>Lançado por: <b>{r.createdBy?.name||r.createdBy?.email||'Usuário anterior'}</b> · {fmt(r.items.reduce((s,x)=>s+n(x.qty),0))} peças · {r.groupedProducts?.length||groupProducts(r.items).length} produtos agrupados</span></div><div className="actions"><button onClick={()=>printReport(r,'pecas')}>📦 PEÇAS AGRUPADAS</button><button onClick={()=>printReport(r,'materiais')}>🧵 MATERIAIS</button><button className="primary" onClick={()=>printReport(r,'completo')}>📄 COMPLETO</button>{workspace?.role==='admin'&&<button className="danger" onClick={()=>deleteReport(r.id)}>↩ REVERTER E EXCLUIR</button>}</div><details><summary>Ver produtos enviados</summary><div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>ENVIADO</th><th>RETORNOU</th><th>NA COSTURA</th><th>COR</th><th>Nº PEDIDO</th></tr></thead><tbody>{r.items.map((x,i)=><tr key={i}><td>{x.product}</td><td>{fmt(x.qty)}</td><td>{fmt(x.returnedQty)}</td><td><b>{fmt(Math.max(0,n(x.qty)-n(x.returnedQty)))}</b></td><td>{x.color}</td><td>{x.pedido||'—'}</td></tr>)}</tbody></table></div></details></article>)}</div>}</div>}</section><section className="panel"><div className="section-head"><div><h2>🔗 LINK DE ACOMPANHAMENTO DA PRODUÇÃO</h2><p>Crie um link somente para leitura. O visitante poderá filtrar por período, costureira, produto e lista. Atualização automática.</p></div></div><div className="form-grid"><label>TIPO<select value={shareType} onChange={e=>setShareType(e.target.value)}><option value="general">Produção geral</option><option value="list">Uma lista</option><option value="seamstress">Uma costureira</option></select></label><label>LISTA<select disabled={shareType!=='list'} value={shareListId} onChange={e=>setShareListId(e.target.value)}><option value="">Selecione...</option>{lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>COSTUREIRA<select disabled={shareType!=='seamstress'} value={shareCostureira} onChange={e=>setShareCostureira(e.target.value)}><option value="">Selecione...</option>{SEAMSTRESSES.map(s=><option key={s}>{s}</option>)}</select></label><label>DATA INICIAL<input type="date" value={shareStartDate} onChange={e=>setShareStartDate(e.target.value)}/></label><label>DATA FINAL<input type="date" value={shareEndDate} onChange={e=>setShareEndDate(e.target.value)}/></label></div><button className="primary large" disabled={shareBusy} onClick={createShareLink}>🔗 {shareBusy?'CRIANDO...':'CRIAR LINK DE ACOMPANHAMENTO'}</button><div className="share-links-list" style={{marginTop:16}}>{shareLinks.filter(s=>s.active).length===0?<div className="empty">Nenhum link de acompanhamento ativo.</div>:shareLinks.filter(s=>s.active).map(s=>{const open=expandedShareLink===s.id;return <article className={'saved share-link-card '+(open?'expanded':'')} key={s.id}><button type="button" className="share-link-summary" onClick={()=>setExpandedShareLink(open?'':s.id)} aria-expanded={open}><span><b>{s.share_type==='general'?'Produção geral':s.share_type==='list'?'Lista específica':'Costureira específica'}</b><small>{s.start_date||'início'} → {s.end_date||'sem fim'}{s.costureira?' · '+s.costureira:''}</small></span><span className="share-chevron">{open?'▲':'▼'}</span></button>{open&&<div className="share-link-details"><code>{AUTH_REDIRECT_URL+'?acompanhamento='+s.token}</code><div className="actions"><button onClick={()=>navigator.clipboard?.writeText(AUTH_REDIRECT_URL+'?acompanhamento='+s.token)}>📋 COPIAR</button><button className="danger" onClick={()=>revokeShareLink(s.id)}>DESATIVAR</button></div></div>}</article>})}</div></section></main>}
{(!isSupabaseConfigured||session)&&tab==='separacao'&&<main className="page">
<section className="panel separation-order-search">
 <div className="section-head"><div><div className="eyebrow">🔎 CONSULTA DE PEDIDO</div><h2>Onde está meu pedido?</h2><p>Pesquise pelo número do pedido para conferir o que ainda está na costura e o que já retornou para a separação.</p></div></div>
 <label className="search-field separation-order-search-field"><span>🔎</span><input value={separationOrderSearch} onChange={e=>setSeparationOrderSearch(e.target.value)} placeholder="Digite o número do pedido (ex.: 11299)" aria-label="Pesquisar pedido na separação"/>{separationOrderSearch&&<button type="button" className="clear-search" onClick={()=>setSeparationOrderSearch('')} aria-label="Limpar busca">×</button>}</label>
 {separationOrderSearch.trim()&&<div className="separation-order-results">
  {separationOrderResults.length?<><div className="separation-order-result-count">{separationOrderResults.length} registro(s) encontrado(s)</div><div className="table-wrap"><table><thead><tr><th>PEDIDO</th><th>PRODUTO</th><th>COR</th><th>ENVIADO</th><th>JÁ RETORNOU</th><th>AINDA NA COSTURA</th><th>COSTUREIRA</th><th>DATA DO ENVIO</th><th>QTD. PARA BAIXA</th><th>AÇÃO</th></tr></thead><tbody>{separationOrderResults.map(x=><tr key={x.key}><td><b>{x.pedido}</b><div className="hint">{x.listName}</div></td><td>{x.product}</td><td>{x.color}</td><td>{fmt(x.sent)}</td><td><strong className={x.returned?'order-returned-value':''}>{fmt(x.returned)}</strong></td><td><strong className={x.remaining?'order-sewing-value':''}>{fmt(x.remaining)}</strong></td><td>{x.costureira}</td><td>{fmtDate(x.date)}</td><td><input className="qty return-qty" type="number" min="0" max={x.remaining} value={returnQty[x.key]??''} disabled={x.remaining<=0} aria-label={'Quantidade para baixa: '+x.product+' pedido '+x.pedido} onChange={e=>setReturnQty(v=>({...v,[x.key]:Math.min(n(e.target.value),x.remaining)}))}/></td><td><button className="primary return-btn" disabled={x.remaining<=0||n(returnQty[x.key])<=0} onClick={()=>returnFromSewing(x.reportId,x.itemId)}>↩ DAR BAIXA</button></td></tr>)}</tbody></table></div></>:<div className="empty">Nenhum envio encontrado para esse número de pedido.</div>}
 </div>}
</section>
<section className="panel sewing-return-panel separation-return-control"><button className="collapsible-header" onClick={()=>setReturnControlOpen(v=>!v)} aria-expanded={returnControlOpen}><span>↩️ RETORNO DA COSTURA · Dar baixa do que voltou</span><span>{returnControlOpen?'▲':'▼'}</span></button>{!returnControlOpen?<div className="collapsed-summary">Na costura: <b>{fmt(sewingBalance)}</b> peça(s) · Retornaram: <b>{fmt(returnedTotal)}</b> peça(s). Abra para registrar o retorno e mandar a peça para SEPARAÇÃO.</div>:<div className="collapsible-content"><div className="return-summary"><div><span>NA COSTURA</span><b>{fmt(sewingBalance)}</b></div><div><span>JÁ RETORNARAM</span><b>{fmt(returnedTotal)}</b></div></div><div className="return-sort-toolbar"><label htmlFor="return-sort-order">ORDENAR ENVIOS</label><select id="return-sort-order" value={returnSortOrder} onChange={e=>setReturnSortOrder(e.target.value)}><option value="oldest">Mais antigos primeiro</option><option value="newest">Mais novos primeiro</option></select><span>Use a data do envio para localizar rapidamente os registros.</span></div>{reports.filter(r=>(r.items||[]).some(x=>Math.max(0,n(x.qty)-returnedQtyFor(r,x))>0)).length===0?<div className="empty">Nenhum envio pendente de retorno ou conferência.</div>:<div className="saved-list return-list">{[...reports].filter(r=>(r.items||[]).some(x=>Math.max(0,n(x.qty)-returnedQtyFor(r,x))>0)).sort((a,b)=>{const da=String(a.date||a.createdAt||'');const db=String(b.date||b.createdAt||'');return returnSortOrder==='oldest'?da.localeCompare(db):db.localeCompare(da)}).map(r=>{const items=(r.items||[]).map(x=>({...x,returnedQty:returnedQtyFor(r,x),remaining:Math.max(0,n(x.qty)-returnedQtyFor(r,x))})).filter(x=>x.remaining>0);const inSewing=items.reduce((s,x)=>s+x.remaining,0);return <article className="saved return-report" key={r.id}><div className="return-report-head"><div><b>{r.costureira}</b><span>{r.listName} · {fmtDate(r.date)} · {fmt(inSewing)} na costura</span><span>{r.createdBy?.name||r.createdBy?.email||'Usuário anterior'} · {fmt((r.items||[]).reduce((s,x)=>s+n(x.qty),0))} enviadas</span></div><span className={'badge '+(inSewing>0?'badge-sewing':'badge-sent')}>{inSewing>0?'NA COSTURA':'RETORNADO'}</span></div>{items.length===0?<div className="empty">Este envio não possui itens.</div>:<div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>ENVIADO</th><th>RETORNOU</th><th>NA COSTURA</th><th>RETORNAR</th><th></th></tr></thead><tbody>{items.map(x=>{const key=r.id+'|'+x.id;return <tr key={x.id}><td>{x.product}</td><td>{x.color||'SEM COR'}</td><td>{x.pedido||'—'}</td><td>{fmt(x.qty)}</td><td>{fmt(x.returnedQty)}</td><td><b>{fmt(x.remaining)}</b></td><td><input className="qty return-qty" type="number" min="0" max={x.remaining} value={returnQty[key]??''} disabled={x.remaining<=0} onChange={e=>setReturnQty(v=>({...v,[key]:Math.min(n(e.target.value),x.remaining)}))}/></td><td><button className="primary return-btn" disabled={x.remaining<=0||n(returnQty[key])<=0} onClick={()=>returnFromSewing(r.id,x.id)}>↩ DAR BAIXA</button></td></tr>})}</tbody></table></div>}</article>})}</div>}<div className="hint return-note">Cada baixa reduz o saldo <b>NA COSTURA</b> e coloca a mesma quantidade no campo <b>SEPARAÇÃO</b> da lista de origem. O envio original permanece no histórico.</div></div>}</section>
<section className="panel separation-panel">
 <div className="section-head">
  <div><h2>📦 SEPARAÇÃO · RETORNOS DA COSTURA</h2><p>Aqui ficam visíveis as peças que <b>voltaram da costura</b>. Confira fisicamente, faça a conferência e depois arquive. Arquivar não apaga o histórico nem reduz o saldo disponível para um novo envio.</p></div>
  <div className="big-number">{fmt(separationEntries.reduce((s,x)=>s+x.qty,0))}<small>peças aguardando conferência</small></div>
 </div>
 <div className="separation-batch panel" style={{margin:'14px 0',padding:16}}>
  <h3>⚡ AÇÕES EM LOTE</h3>
  <p>Escolha o dia em que as peças foram enviadas e a costureira. Assim você atualiza ou arquiva o lote inteiro de uma vez.</p>
  <div className="form-grid" style={{gridTemplateColumns:'minmax(240px,1fr) auto auto',alignItems:'end'}}>
   <label>DATA DO ENVIO · COSTUREIRA<select value={selectedSeparationBatch} onChange={e=>setSelectedSeparationBatch(e.target.value)}><option value="">Selecione um lote...</option>{separationBatchOptions.map(x=><option key={x.key} value={x.key}>{fmtDate(x.date)} · {x.costureira} · {fmt(x.pending)} na costura · {fmt(x.returned)} retornadas</option>)}</select></label>
   <button type="button" className="primary" disabled={!selectedSeparationBatch||!separationBatchOptions.find(x=>x.key===selectedSeparationBatch)?.pending} onClick={returnWholeSeparationBatch}>↩ COLOCAR LOTE TODO EM SEPARAÇÃO</button>
   <button type="button" className="secondary-action" disabled={!selectedSeparationBatch||!separationBatchOptions.find(x=>x.key===selectedSeparationBatch)?.returned} onClick={archiveWholeSeparationBatch}>✓ ARQUIVAR LOTE TODO</button>
  </div>
  <small>O retorno em lote registra todas as peças ainda pendentes daquele envio. O arquivamento apenas conclui a conferência; não apaga o histórico.</small>
 </div>
 <div className="separation-toolbar">
  <div className="separation-stat"><span>RETORNOS PENDENTES</span><b>{separationEntries.length}</b></div>
  <div className="separation-stat"><span>PEÇAS</span><b>{fmt(separationEntries.reduce((s,x)=>s+x.qty,0))}</b></div>
  <button className="secondary-action" onClick={()=>setShowArchivedSeparation(v=>!v)}>{showArchivedSeparation?'OCULTAR ARQUIVADOS':'VER ARQUIVADOS ('+archivedSeparationEntries.length+')'}</button>
 </div>
 {separationEntries.length===0?<div className="empty"><h3>SEPARAÇÃO LIVRE</h3><p>Nenhum retorno aguardando conferência.</p>{archivedSeparationEntries.length>0&&!showArchivedSeparation&&<button className="secondary-action" onClick={()=>setShowArchivedSeparation(true)}>VER HISTÓRICO ARQUIVADO</button>}</div>:<div className="table-wrap separation-table"><table><thead><tr><th>DATA</th><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>QTD. RETORNO</th><th>COSTUREIRA</th><th>LISTA</th><th>SEPARAÇÃO ATUAL</th><th>CONFERÊNCIA</th></tr></thead><tbody>{separationEntries.map(x=><tr key={x.key}><td>{fmtDate(x.date)}</td><td><b>{x.product}</b></td><td>{x.color}</td><td>{x.pedido}</td><td><strong>{fmt(x.qty)}</strong></td><td>{x.costureira}</td><td>{x.listName}</td><td><b>{fmt(x.separationBalance)}</b></td><td><button className="primary small-action" onClick={()=>x.direct?completeDirectSeparation(x.orderItemId,x.qty):archiveSeparationReturn(x.reportId,x.returnId)}>✓ CONFERIDO · ARQUIVAR</button></td></tr>)}</tbody></table></div>}
 {showArchivedSeparation&&<div className="archived-separation"><div className="section-head"><div><h3>ARQUIVADOS · HISTÓRICO DE CONFERÊNCIA</h3><p>Os registros continuam preservados para consulta.</p></div></div>{archivedSeparationEntries.length===0?<div className="empty">Nenhum retorno arquivado.</div>:<div className="table-wrap separation-table"><table><thead><tr><th>ARQUIVADO EM</th><th>DATA DO RETORNO</th><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>QTD.</th><th>COSTUREIRA</th><th></th></tr></thead><tbody>{archivedSeparationEntries.map(x=><tr key={x.key}><td>{fmtDate(String(x.archivedAt||'').slice(0,10))}</td><td>{fmtDate(x.date)}</td><td>{x.product}</td><td>{x.color}</td><td>{x.pedido}</td><td><b>{fmt(x.qty)}</b></td><td>{x.costureira}</td><td><button className="secondary-action small-action" onClick={()=>restoreSeparationReturn(x.reportId,x.returnId)}>↩ REABRIR</button></td></tr>)}</tbody></table></div>}</div>}
</section>
<section className="panel separation-flow"><div className="section-head"><div><h3>FLUXO DA PRODUÇÃO</h3><p>O retorno entra na SEPARAÇÃO e não volta para a LISTA. Depois de conferido, o registro pode ser arquivado.</p></div></div><div className="flow-cards"><div><b>LISTA</b><span>saldo original</span></div><div>→</div><div><b>SEPARAÇÃO</b><span>retornos conferíveis</span></div><div>→</div><div><b>COSTURA</b><span>novo envio</span></div><div>→</div><div><b>RETORNO</b><span>volta para separação</span></div></div></section>
</main>}
{(!isSupabaseConfigured||session)&&tab==='equipe'&&<main className="page"><section className="panel"><div className="section-head"><div><h2>👥 EQUIPE DO WORKNEO</h2><p>Todos os colaboradores desta equipe trabalham na mesma lista e nos mesmos relatórios.</p></div><div className="status">● {workspace?.role==='admin'?'ADMINISTRADOR':'COLABORADOR'}</div></div><div className="hint"><b>{workspace?.workspace_name||'Equipe WORKNEO'}</b><br/>Seu acesso: {workspace?.role==='admin'?'Administrador — pode adicionar/remover colaboradores e excluir itens e relatórios.':'Colaborador — pode lançar e produzir, mas não pode excluir.'}</div>{workspace?.role==='admin'&&<><h3>Adicionar colaborador</h3><div className="create-row"><input type="email" value={teamEmail} onChange={e=>setTeamEmail(e.target.value)} placeholder="E-mail já cadastrado no WORKNEO"/><input value={teamName} onChange={e=>setTeamName(e.target.value)} placeholder="Nome do colaborador"/><button className="primary" onClick={addTeamMember}>+ ADICIONAR</button></div><div className="hint">O colaborador precisa primeiro criar a própria conta no WORKNEO. Depois o administrador adiciona o e-mail aqui.</div></>}<div className="saved-list" style={{marginTop:16}}>{teamMembers.length?teamMembers.map(m=><article className="saved" key={m.user_id}><div><b>{m.display_name||m.email}</b><span>{m.email}</span><span>{m.user_id===session?.user?.id?'Você · ':''}{m.role==='admin'?'ADMINISTRADOR':'COLABORADOR'}</span></div>{workspace?.role==='admin'&&m.user_id!==workspace?.owner_user_id&&<div className="actions"><button onClick={()=>changeTeamRole(m.user_id,m.role==='admin'?'member':'admin')}>{m.role==='admin'?'TORNAR COLABORADOR':'TORNAR ADMIN'}</button><button className="danger" onClick={()=>removeTeamMember(m.user_id)}>REMOVER</button></div>}</article>):<div className="empty">Nenhum colaborador cadastrado.</div>}</div></section></main>}
</>}<footer>WORKNEO · ficha técnica baseada na FICHA SEPARAÇÃO 2026 · cálculo no relatório</footer></div>}
class AppErrorBoundary extends React.Component{
 constructor(props){super(props);this.state={error:null}}
 static getDerivedStateFromError(error){return{error}}
 componentDidCatch(error,info){console.error('WORKNEO render:',error,info)}
 render(){
   if(this.state.error)return <main className="page"><section className="panel"><div className="empty"><h2>ERRO AO CARREGAR O WORKNEO</h2><p>{this.state.error?.message||'Erro inesperado.'}</p><button className="primary" onClick={()=>window.location.reload()}>🔄 RECARREGAR</button></div></section></main>;
   return this.props.children;
 }
}
class PublicShareErrorBoundary extends React.Component{
 constructor(props){super(props);this.state={error:null}}
 static getDerivedStateFromError(error){return{error}}
 componentDidCatch(error,info){console.error('WORKNEO acompanhamento render:',error,info)}
 render(){
   if(this.state.error)return <main className="page"><section className="panel"><div className="empty"><h2>ERRO NO ACOMPANHAMENTO</h2><p>{this.state.error?.message||'Erro inesperado ao carregar a página.'}</p><button className="primary" onClick={()=>window.location.reload()}>🔄 RECARREGAR</button></div></section></main>;
   return this.props.children;
 }
}
function PublicShareEntry(){
 const token=new URLSearchParams(window.location.search).get('acompanhamento')||'';
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [filters,setFilters]=useState({startDate:'',endDate:'',costureira:'',product:'',listId:''});
 useEffect(()=>{
   if(!token){setError('Link de acompanhamento não informado.');setLoading(false);return}
   if(!isSupabaseConfigured||!supabase){setError('O acompanhamento online não está configurado neste ambiente.');setLoading(false);return}
   let alive=true;
   const load=async()=>{
     try{
       const result=await loadPublicProductionShare(token);
       if(!alive)return;
       setData(result);setError('');
     }catch(e){
       console.error('WORKNEO acompanhamento:',e);
       if(alive)setError(e?.message||'Não foi possível carregar este acompanhamento.');
     }finally{
       if(alive)setLoading(false);
     }
   };
   load();
   const timer=setInterval(load,5000);
   return()=>{alive=false;clearInterval(timer)};
 },[token]);
 return <PublicShare data={data} loading={loading} error={error} filters={filters} setFilters={setFilters} registeredOrders={Array.isArray(data?.registeredOrders)?data.registeredOrders:[]}/>;
}
const hasPublicShare=new URLSearchParams(window.location.search).has('acompanhamento');
const workneoRoot=document.getElementById('root');
const workneoAppRoot=createRoot(workneoRoot);
workneoAppRoot.render(hasPublicShare?<PublicShareErrorBoundary><PublicShareEntry/></PublicShareErrorBoundary>:<AppErrorBoundary><App/></AppErrorBoundary>);
requestAnimationFrame(()=>workneoRoot?.setAttribute('data-rendered','true'));