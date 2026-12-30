import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient.js';
import * as pdfjsLib from 'pdfjs-dist/build/pdf.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).toString();

const CATALOG=[
['1,5L','PORTA GARRAFA'],['1000ML','PORTA GARRAFA LITRÃO'],['600ML','PORTA GARRAFA 600'],['600MLSZ','PORTA GARRAFA 600 SEM ZÍPER'],['AG','PRAIA ÁGUA E SOL INFANTIL'],['APT','APIDOGÔMICO TECIDO'],['BM','BOLSA DE MÃO'],['BML','BOLSA MEIA LUA'],['BMT','BARMAT'],['BMTG','BARMAT GRANDE'],['BP','BOLSA FEMININA'],['BT','BOLSA TOALHA'],['CADP','CARTEIRA DE PALHA'],['CC','CAPA CARRETILHA'],['CCEL','CASE CELULAR'],['CHA','CHAVEIRO'],['CM','CAPA MALINETE'],['CNG','CANGA DE PRAIA'],['CNGG','CANGA DE PRAIA G'],['CNOT','CASE NOTEBOOK'],['CPMG','CAPA P/ MALA GRANDE'],['CPMM','CAPA P/ MALA MÉDIA'],['CPMP','CAPA P/ MALA PEQUENA'],['CPO','CORRENTE PARA ÓCULOS'],['CTAB','CASE TABLET'],['CTF','CARTEIRA FEMININA'],['CTL','COOLER TÉRMICO LATERAL'],['ESP','PORTA DOCUMENTO GRANDE'],['EST','ESTOJO'],['ETR','ESTEIRA DE PRAIA'],['LAN','LANCHEIRA'],['LEN','LENÇO'],['LG','PORTA GARRAFA LONG NECK 355ML'],['LGC','PORTA GARRAFA LONG NECK CAIXA 355ML'],['LIX','LIXEIRA AUTOMOTIVA'],['LTA','PORTA LATA 350ML'],['LTAC','PORTA LATA CAMISA 350ML'],['LTAO','PORTA LATA 473ML'],['LTAP','PORTA LATA PALITO 269ML'],['LTAPO','PORTA LATA PALITO 350ML'],['LUV','KIT LUVA DE FORNO'],['MAR','MATEIRA'],['MARIPM','MATEIRA IMPERMEÁVEL'],['MASC','MÁSCARA PROTETORA'],['MAT','MATEIRA'],['MATP','MATEIRA PEQUENA'],['MBAG','MINI BAG GRANDE LATERAL'],['MBAGP','MINI BAG PEQUENA TRANSVERSAL'],['MDR','PORTA MOEDAS'],['MOC','MOCHILA INFANTIL'],['MOCIPM','MOCHILA IMPERMEÁVEL'],['MOT','MOCHILA TÉRMICA'],['MPAD','MOUSE PAD'],['MPADG-E','MOUSE PAD ERGONÔMICO'],['MPADG-G','MOUSE PAD GAMER'],['MPC','MARCADOR DE PÁGINA E PORTA CANETAS'],['MT','MOCHILA TRANSVERSAL'],['MUN','MUNHEQUEIRA'],['NEC','NECESSAIRE'],['NECG','NECESSAIRE GRANDE'],['PCEL','PORTA CELULAR'],['PCH','POCHETE'],['PCOPO','PORTA COPOS'],['PF','PROTETOR FACIAL'],['PGL','PORTA GALÃO 5L'],['POC','PORTA ÓCULOS'],['PSQ','PORTA SQUEEZE'],['PU','PORTA UTILIDADES P/ CADEIRA'],['PVD','PORTA VINHO DUPLO'],['PVDT','PORTA VINHO DUPLO C/ PORTA TAÇAS'],['PVS','PORTA VINHO SIMPLES'],['SPC','SAÍDA DE PRAIA CURTA'],['SPL','SAÍDA DE PRAIA LONGA'],['STF','STRAP'],['SUP','SUPORTE COPO'],['TAG','TAG PARA MALA'],['TERG','COOLER TÉRMICO GRANDE'],['TERP','COOLER TÉRMICO PEQUENO'],['TOA','TOALHA DE BANHO'],['TOACG','TOALHA DE CAPUZ G'],['TOACM','TOALHA DE CAPUZ M'],['TOAE','TOALHA ESPORTIVA 80X30'],['TOAMF','TOALHA MICROFIBRA'],['TOAR','TOALHA DE ROSTO 40X30'],['TOLHO','TAPA OLHO'],['VIS','VISEIRA'],['VIST','VISEIRA TURBANTE'],['WB','WINE BAG'],['WCD','WINE CASE DELUXE']
];

const normalizeText=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
function parseOrderPdf(lines){
 const all=lines.join('\n');
 const orderMatch=all.match(/(?:VENDA|PEDIDO|ORDEM)\s*[:#-]?\s*(\d{3,})/i);
 const upper=lines.map(x=>x.trim()).filter(Boolean);
 let customer='';
 const cnpjIndexes=upper.map((x,i)=>/CNPJ\s*:/i.test(x)?i:-1).filter(i=>i>=0);
 if(cnpjIndexes.length>1){
  for(let i=cnpjIndexes[0]+1;i<cnpjIndexes[1];i++){
   const candidate=upper[i];
   if(candidate && /[A-ZÀ-Ú]{3}/.test(candidate) && !/NECOOLER|VENDA|CNPJ|IE:|RUA |AVENIDA|CEP|@/.test(candidate.toUpperCase())){customer=candidate;break}
  }
 }
 if(!customer) customer=upper.find(x=>/^[A-ZÀ-Ú0-9 &.'-]{8,}$/.test(x)&&!(/NECOOLER|VENDA|CNPJ|RUA |CEP|PRODUTO|SERVICO|VALOR|SUBTOTAL|QUANTIDADE/.test(x.toUpperCase())))||'';
 const codes=[...CATALOG].sort((a,b)=>b[0].length-a[0].length),products=[];
 for(let i=0;i<upper.length;i++){
  const line=upper[i];
  if(!/^\d{1,6}(?:[.,]\d+)?\s+/.test(line))continue;
  const qm=line.match(/^(\d{1,6}(?:[.,]\d+)?)/),qty=Number(qm[1].replace(/\./g,'').replace(',','.'));
  if(!Number.isFinite(qty)||qty<=0)continue;
  // Nunca buscar o código nas linhas seguintes: isso desloca os produtos.
  const productLine=normalizeText(line.replace(/^\d{1,6}(?:[.,]\d+)?\s+/,''));
  const leadingCode=productLine.match(/^([A-Z0-9]+)\s+(?:-\s*)?NEO\b/);
  const exactCode=leadingCode?.[1];
  const found=exactCode?CATALOG.find(([code])=>code===exactCode):codes.find(([code])=>new RegExp('(^|[^A-Z0-9])'+code+'([^A-Z0-9]|$)').test(productLine));
  if(found)products.push({code:found[0],name:found[1],quantity:qty});
 }
 return {orderNumber:orderMatch?.[1]||'',customer,products};
}

const COLORS=['PRETO','ROYAL','MARINHO','VERMELHO','PINK','ROSA BEBÊ','VERDE','AMARELO','LILÁS','VERDE PALMEIRAS','BRANCO','CELESTE','LARANJA','VERDE ÁGUA','MARROM','CREME','BEGE','AZUL BEBÊ','CINZA'];
const fmt=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
export default function OrdersCut({workspace,session,setMessage,reports=[],lists=[],sublimadores=[]}){
 const [orders,setOrders]=useState([]),[loading,setLoading]=useState(true),[orderNo,setOrderNo]=useState(''),[customer,setCustomer]=useState(''),[orderSearch,setOrderSearch]=useState(''),[showArchived,setShowArchived]=useState(false);
 const [productCode,setProductCode]=useState(''),[productName,setProductName]=useState(''),[color,setColor]=useState(''),[qty,setQty]=useState(''),[sewing,setSewing]=useState('');
 const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[cutQty,setCutQty]=useState({});
 const [directSublimator,setDirectSublimator]=useState({});
 const [directSublimatedAt,setDirectSublimatedAt]=useState({});
 const [directProductionType,setDirectProductionType]=useState({});
 const [pdfFile,setPdfFile]=useState(null),[pdfText,setPdfText]=useState(''),[pdfOrderNo,setPdfOrderNo]=useState(''),[pdfCustomer,setPdfCustomer]=useState(''),[pdfBusy,setPdfBusy]=useState(false),[pdfItems,setPdfItems]=useState([]);
 const admin=['admin','administrator','administrador','owner'].includes(String(workspace?.role||'').trim().toLowerCase());
 const load=useCallback(async()=>{
  if(!workspace?.workspace_id||!supabase){setLoading(false);return}
  setLoading(true);
  const {data,error}=await supabase.from('workneo_orders').select('*,workneo_order_items(*)').eq('workspace_id',workspace.workspace_id).order('created_at',{ascending:false});
  if(error){setMessage(error.message);setLoading(false);return}
  setOrders(data||[]);setLoading(false);
 },[workspace?.workspace_id,setMessage]);
 useEffect(()=>{load()},[load]);
 const filteredOrders=useMemo(()=>{
  const q=normalizeText(orderSearch);
  return orders.filter(o=>Boolean(o.archived_at)===showArchived&&(!q||normalizeText(o.order_number).includes(q)||normalizeText(o.customer_name).includes(q)||(o.workneo_order_items||[]).some(i=>normalizeText(i.product_name).includes(q)||normalizeText(i.product_code).includes(q))));
 },[orders,orderSearch,showArchived]);
 const current=filteredOrders.find(o=>o.id===selected)||filteredOrders[0]||null;

 const orderIsComplete=order=>{
  const items=order?.workneo_order_items||[];
  if(!items.length)return false;
  return items.every(item=>{
   const quantity=Math.max(0,Number(item.quantity)||0);
   if(!quantity)return true;
   const key=normalizeMatch(order.order_number)+'|'+normalizeMatch(item.product_name);
   const history=productionByOrderProduct.get(key)||{returned:0};
   if(isDirectItem(item))return Math.max(0,Number(item.direct_separation_quantity)||0)>=quantity;
   if(item.sewing_required!==false)return Math.max(0,Number(history.returned)||0)>=quantity;
   const manual=Math.max(0,Number(item.cut_quantity)||0,Number(item.legacy_cut_quantity)||0);
   return Math.max(manual,Number(listCutByOrderProduct.get(key)||0))>=quantity;
  });
 };
 const archiveOrder=async(order)=>{
  if(!order||!orderIsComplete(order)){setMessage('Somente pedidos totalmente concluídos podem ser arquivados.');return}
  if(!window.confirm('Arquivar o pedido '+order.order_number+'? Ele sairá da lista principal, mas poderá ser restaurado em Arquivados.'))return;
  setBusy(true);
  const {error}=await supabase.from('workneo_orders').update({archived_at:new Date().toISOString()}).eq('id',order.id).eq('workspace_id',workspace.workspace_id);
  if(error)setMessage('Não foi possível arquivar. Confira se executou o SQL de atualização: '+error.message);
  else{setSelected('');await load();setMessage('Pedido '+order.order_number+' arquivado.')}
  setBusy(false);
 };
 const restoreOrder=async(order)=>{
  if(!order)return;
  setBusy(true);
  const {error}=await supabase.from('workneo_orders').update({archived_at:null}).eq('id',order.id).eq('workspace_id',workspace.workspace_id);
  if(error)setMessage('Não foi possível restaurar o pedido: '+error.message);
  else{setSelected('');await load();setMessage('Pedido '+order.order_number+' restaurado.')}
  setBusy(false);
 };
 const readPdf=async(file)=>{
  if(!file)return;
  if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf')){setMessage('Selecione um arquivo PDF.');return}
  setPdfBusy(true);setPdfFile(file);setPdfText('');setPdfOrderNo('');setPdfCustomer('');setPdfItems([]);
  try{
   const bytes=await file.arrayBuffer(),doc=await pdfjsLib.getDocument({data:bytes}).promise,lines=[];
   for(let page=1;page<=doc.numPages;page++){
    const p=await doc.getPage(page),content=await p.getTextContent(),rows=[];
    for(const item of content.items){
     if(!item.str?.trim())continue;
     const y=Math.round(item.transform?.[5]||0);let row=rows.find(r=>Math.abs(r.y-y)<=3);
     if(!row){row={y,items:[]};rows.push(row)}
     row.items.push({x:item.transform?.[4]||0,text:item.str.trim()});
    }
    rows.sort((x,y)=>y.y-x.y);
    for(const row of rows)lines.push(row.items.sort((x,y)=>x.x-y.x).map(x=>x.text).join(' ').replace(/\s+/g,' ').trim());
   }
   const parsed=parseOrderPdf(lines);
   setPdfText(lines.join('\n'));setPdfOrderNo(parsed.orderNumber);setPdfCustomer(parsed.customer);
   setPdfItems(parsed.products.map(({code,name,quantity})=>({code,name,quantity})));
   setMessage(parsed.products.length?'PDF lido. Confira os produtos e quantidades antes de criar o pedido.':'Texto lido, mas não encontrei produtos com códigos reconhecidos. Confira o PDF.');
  }catch(e){setMessage('Não foi possível ler este PDF. PDFs digitalizados como imagem precisam de OCR.');setPdfFile(null)}
  setPdfBusy(false);
 };
 const normalizeMatch=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/gi,'').toUpperCase();
 const productionByOrderProduct=useMemo(()=>{
  const map=new Map();
  for(const report of reports||[]){
   for(const item of report.items||[]){
    const order=normalizeMatch(item.pedido),product=normalizeMatch(item.product);
    if(!order||!product)continue;
    const key=order+'|'+product,old=map.get(key)||{sent:0,returned:0};
    const sent=Math.max(0,Number(item.qty)||0);
    const eventReturns=(report.returns||[]).reduce((sum,ret)=>sum+(ret.items||[]).filter(entry=>entry.itemId===item.id).reduce((n,entry)=>n+Math.max(0,Number(entry.qty)||0),0),0);
    old.sent+=sent;
    old.returned+=Math.min(sent,Math.max(Number(item.returnedQty)||0,eventReturns));
    map.set(key,old);
   }
  }
  return map;
 },[reports]);
 const listCutByOrderProduct=useMemo(()=>{
  const map=new Map();
  for(const list of lists||[]){
   for(const item of list.items||[]){
    const order=normalizeMatch(item.pedido),product=normalizeMatch(item.product);
    if(!order||!product)continue;
    const key=order+'|'+product;
    map.set(key,(map.get(key)||0)+Math.max(0,Number(item.qty)||0));
   }
  }
  return map;
 },[lists]);
 const listCutByItem=useMemo(()=>{
  const allocated=new Map(),remaining=new Map();
  if(!current)return allocated;
  for(const item of current.workneo_order_items||[]){
   const key=normalizeMatch(current.order_number)+'|'+normalizeMatch(item.product_name);
   if(!remaining.has(key))remaining.set(key,Math.max(0,Number(listCutByOrderProduct.get(key)||0)));
   const amount=Math.min(Math.max(0,Number(item.quantity)||0),remaining.get(key));
   allocated.set(item.id,amount);
   remaining.set(key,Math.max(0,remaining.get(key)-amount));
  }
  return allocated;
 },[current,listCutByOrderProduct]);
 const currentProgress=useMemo(()=>{
  if(!current)return {rows:[],total:0,cut:0,sent:0,returned:0,inSewing:0,pending:0,completed:0,percent:0};
  const grouped=new Map();
  for(const item of current.workneo_order_items||[]){
   const key=normalizeMatch(item.product_name);
   const row=grouped.get(key)||{product:item.product_name,code:item.product_code||'',quantity:0,cut:0,sewingRequired:false};
   row.quantity+=Math.max(0,Number(item.quantity)||0);
   row.cut+=Math.min(Number(item.quantity)||0,Math.max(0,Number(item.legacy_cut_quantity)||0)+Math.max(0,Number(item.cut_quantity)||0));
   row.sewingRequired=row.sewingRequired||item.sewing_required!==false;
   if(!row.code)row.code=item.product_code||'';
   grouped.set(key,row);
  }
  const rows=[...grouped.values()].map(row=>{
   const history=productionByOrderProduct.get(normalizeMatch(current.order_number)+'|'+normalizeMatch(row.product))||{sent:0,returned:0};
   const sent=Math.min(row.quantity,history.sent),returned=Math.min(sent,history.returned),inSewing=Math.max(0,sent-returned),pending=Math.max(0,row.quantity-sent);
   // Uma peça enviada à costura necessariamente já passou pelo corte.
   // O envio funciona como evidência de corte, sem somar duas vezes ao corte manual.
   const listedCut=Math.min(row.quantity,Number(listCutByOrderProduct.get(normalizeMatch(current.order_number)+'|'+normalizeMatch(row.product))||0));
   row.cut=Math.max(row.cut,sent,listedCut);
   // Progresso do pedido considera as peças já encaminhadas à costura.
   // Para produtos sem costura, considera as peças já cortadas.
   const completed=row.sewingRequired?returned:Math.min(row.quantity,row.cut);
   const advanced=row.sewingRequired?sent:Math.min(row.quantity,row.cut);
   return {...row,sent,returned,inSewing,pending,completed,advanced,percent:row.quantity?advanced/row.quantity*100:0,status:row.sewingRequired?(returned>=row.quantity?'CONCLUÍDO':sent>0?'EM PRODUÇÃO':'AGUARDANDO COSTURA'):'CONCLUÍDO · SEM COSTURA'};
  });
  const total=rows.reduce((n,row)=>n+row.quantity,0),cut=rows.reduce((n,row)=>n+Math.min(row.quantity,row.cut),0),sent=rows.reduce((n,row)=>n+row.sent,0),returned=rows.reduce((n,row)=>n+row.returned,0),inSewing=rows.reduce((n,row)=>n+row.inSewing,0),pending=rows.reduce((n,row)=>n+(row.sewingRequired?row.pending:0),0),completed=rows.reduce((n,row)=>n+row.completed,0),advanced=rows.reduce((n,row)=>n+row.advanced,0),sewingTotal=rows.reduce((n,row)=>n+(row.sewingRequired?row.quantity:0),0),sewingPercent=sewingTotal?sent/sewingTotal*100:0,cutPercent=total?cut/total*100:0;
  return {rows,total,cut,sent,returned,inSewing,pending,completed,advanced,percent:total?advanced/total*100:0,cutPercent,sewingTotal,sewingPercent,currentlyInSewingPercent:sewingTotal?inSewing/sewingTotal*100:0};
 },[current,productionByOrderProduct,listCutByOrderProduct]);
 const isBathTowel=item=>normalizeMatch(item.product_code||'')==='TOA'||normalizeMatch(item.product_name||'').includes('TOALHADEBANHO');
 const isDirectItem=item=>{const code=normalizeMatch(item.product_code||'');const name=normalizeMatch(item.product_name||'');return code==='PCOPO'||name.includes('PORTACOPOS')||code.startsWith('MPAD')||name.includes('MOUSEPAD')||isBathTowel(item)};
 const forwardDirectToSeparation=async item=>{
  const amount=Math.min(Number(item.quantity)||0,Math.max(0,Number(item.cut_quantity||0)+Number(item.legacy_cut_quantity||0),Number(listCutByItem.get(item.id)||0)));
  const external=isBathTowel(item)&&directProductionType[item.id]==='external';
  const sublimator=external?'PRODUÇÃO EXTERNA':String(directSublimator[item.id]||'').trim();
  const sublimatedAt=String(directSublimatedAt[item.id]||'').trim();
  if(amount<=0){setMessage('Registre primeiro o corte real deste produto.');return}
  if(!external&&!sublimator){setMessage('Informe quem sublimou antes de encaminhar para separação.');return}
  if(!sublimatedAt){setMessage(external?'Informe a data de recebimento da produção externa.':'Informe o dia em que a sublimação foi realizada.');return}
  setBusy(true);
  const {error}=await supabase.from('workneo_order_items').update({sewing_required:false,sublimated_quantity:amount,sublimator,sublimated_at:sublimatedAt,direct_separation_quantity:amount}).eq('id',item.id);
  if(error)setMessage('Não foi possível encaminhar para separação. Execute a atualização SQL necessária e tente novamente: '+error.message);
  else{await load();setMessage(external?fmt(amount)+' peça(s) de produção externa encaminhadas diretamente à separação.':fmt(amount)+' peça(s) sublimadas por '+sublimator+' e encaminhadas diretamente à separação.')}
  setBusy(false);
 };
 const updatePdfItem=(index,key,value)=>setPdfItems(items=>items.map((item,i)=>i===index?{...item,[key]:value}:item));
 const removePdfItem=index=>setPdfItems(items=>items.filter((_,i)=>i!==index));
 const importPdf=async()=>{
  if(!pdfFile||!pdfOrderNo.trim()){setMessage('Selecione o PDF e informe o número do pedido.');return}
  if(!pdfItems.length||pdfItems.some(i=>!i.name.trim()||Number(i.quantity)<=0)){setMessage('Confira os produtos e quantidades antes de salvar.');return}
  setBusy(true);
  const {data:existing,error:checkError}=await supabase.from('workneo_orders').select('id').eq('workspace_id',workspace.workspace_id).eq('order_number',pdfOrderNo.trim()).limit(1);
  if(checkError){setMessage('Não foi possível verificar se o pedido já existe: '+checkError.message);setBusy(false);return}
  if(existing?.length){setMessage('O pedido '+pdfOrderNo+' já existe em Pedidos e Corte. Selecione o pedido existente para evitar duplicação.');setBusy(false);return}
  const {data,error}=await supabase.from('workneo_orders').insert({workspace_id:workspace.workspace_id,order_number:pdfOrderNo.trim(),customer_name:pdfCustomer.trim()||null,source:'pdf',created_by:session.user.id}).select().single();
  if(error){setMessage('Não foi possível criar o pedido: '+error.message);setBusy(false);return}
  const rows=pdfItems.map(i=>({order_id:data.id,product_code:i.code||null,product_name:i.name.trim(),color:'SEM COR',quantity:Number(i.quantity),sewing_required:!isDirectItem({product_code:i.code,product_name:i.name}),legacy_cut_quantity:0}));
  const saved=await supabase.from('workneo_order_items').insert(rows);
  if(saved.error){setMessage('Pedido criado, mas houve falha ao salvar os produtos: '+saved.error.message);setBusy(false);return}
  setSelected(data.id);setPdfFile(null);setPdfText('');setPdfOrderNo('');setPdfCustomer('');setPdfItems([]);await load();
  setMessage('Pedido importado. Os produtos aguardam o registro real do corte. O PDF não foi armazenado.');
  setBusy(false);
 };
 const addOrder=async()=>{
  if(!orderNo.trim()){setMessage('Informe o número do pedido.');return}
  setBusy(true);
  const {data,error}=await supabase.from('workneo_orders').insert({workspace_id:workspace.workspace_id,order_number:orderNo.trim(),customer_name:customer.trim()||null,source:'manual',created_by:session.user.id}).select().single();
  if(error){setMessage(error.message);setBusy(false);return}
  setOrderNo('');setCustomer('');setSelected(data.id);await load();setMessage('Pedido criado. Agora adicione os produtos e quantidades.');setBusy(false);
 };
 const addItem=async()=>{
  if(!current||!productName.trim()||Number(qty)<=0||(sewing!=='no'&&!color)){setMessage(sewing==='no'?'Selecione produto e quantidade válida.':'Selecione produto, cor e quantidade válida.');return}
  setBusy(true);
  const {error}=await supabase.from('workneo_order_items').insert({order_id:current.id,product_code:productCode||null,product_name:productName,color:sewing==='no'?null:color,quantity:Number(qty),sewing_required:sewing===''?null:sewing==='yes',legacy_cut_quantity:0});
  if(error)setMessage(error.message);else{setProductCode('');setProductName('');setColor('');setQty('');setSewing('');await load();setMessage('Produto adicionado ao pedido.')}
  setBusy(false);
 };
 const recordCut=async(item)=>{
  const value=Number(cutQty[item.id]||0);
  const manualCut=Number(item.legacy_cut_quantity||0)+Number(item.cut_quantity||0);const sentHistory=productionByOrderProduct.get(normalizeMatch(current?.order_number)+'|'+normalizeMatch(item.product_name))||{sent:0};const listedCut=Number(listCutByItem.get(item.id)||0);const already=Math.min(Number(item.quantity),Math.max(manualCut,Number(sentHistory.sent)||0,listedCut));
  const remaining=Math.max(0,Number(item.quantity)-already);
  if(value<=0||value>remaining){setMessage('Informe uma quantidade maior que zero e até '+fmt(remaining)+'.');return}
  setBusy(true);
  const nextCut=Number(item.cut_quantity||0)+value;const direct=isDirectItem(item);const patch={cut_quantity:nextCut};if(direct){patch.sewing_required=false}const {error}=await supabase.from('workneo_order_items').update(patch).eq('id',item.id);
  if(error)setMessage(error.message);else{setCutQty(v=>({...v,[item.id]:''}));await load();setMessage('Corte concluído registrado: '+fmt(value)+' peça(s).')}
  setBusy(false);
 };
 const deleteOrder=async()=>{
  if(!current||!admin||busy)return;
  const confirmed=window.confirm('Excluir definitivamente o pedido '+current.order_number+' e todos os produtos vinculados? Esta ação não pode ser desfeita.');
  if(!confirmed)return;
  setBusy(true);
  const itemsResult=await supabase.from('workneo_order_items').delete().eq('order_id',current.id);
  if(itemsResult.error){setMessage('Não foi possível excluir os produtos do pedido: '+itemsResult.error.message);setBusy(false);return}
  const orderResult=await supabase.from('workneo_orders').delete().eq('id',current.id).eq('workspace_id',workspace.workspace_id);
  if(orderResult.error){setMessage('Os produtos foram excluídos, mas o pedido não pôde ser removido: '+orderResult.error.message);setBusy(false);await load();return}
  setSelected('');setCutQty(v=>{const next={...v};for(const item of current.workneo_order_items||[])delete next[item.id];return next});
  await load();setMessage('Pedido '+current.order_number+' e seus produtos foram excluídos.');setBusy(false);
 };
 const totals=useMemo(()=>{
  const activeOrders=orders.filter(order=>!order.archived_at);
  const result={items:0,total:0,cut:0};
  for(const order of activeOrders){
   const grouped=new Map();
   for(const item of order.workneo_order_items||[]){
    const quantity=Math.max(0,Number(item.quantity)||0);
    const key=normalizeMatch(item.product_name);
    const row=grouped.get(key)||{quantity:0,manual:0};
    row.quantity+=quantity;
    row.manual+=Math.max(0,Number(item.legacy_cut_quantity)||0)+Math.max(0,Number(item.cut_quantity)||0);
    grouped.set(key,row);
    result.items++;
    result.total+=quantity;
   }
   for(const [product,row] of grouped){
    const key=normalizeMatch(order.order_number)+'|'+product;
    const sent=Math.max(0,Number(productionByOrderProduct.get(key)?.sent)||0);
    const listed=Math.max(0,Number(listCutByOrderProduct.get(key)||0));
    // Envio à costura e presença nas listas comprovam que as peças já passaram pelo corte.
    // Usa o maior registro, não soma as fontes, para não duplicar a mesma produção.
    result.cut+=Math.min(row.quantity,Math.max(row.manual,sent,listed));
   }
  }
  return {...result,orders:activeOrders.length};
 },[orders,productionByOrderProduct,listCutByOrderProduct]);
 return <main className="page">
  <section className="panel">
   <div className="section-head"><div><div className="eyebrow">📦 NOVO MÓDULO</div><h2>PEDIDOS E CORTE</h2><p>Cadastro estruturado separado das listas antigas. O registro de corte é feito somente quando a quantidade foi realmente cortada.</p></div></div>
   <div className="summary-grid"><article className="summary-card"><b>{totals.orders}</b><small>PEDIDOS ATIVOS</small></article><article className="summary-card"><b>{fmt(totals.total)}</b><small>PEÇAS NOS PEDIDOS</small></article><article className="summary-card"><b>{fmt(totals.cut)}</b><small>CORTE REGISTRADO</small></article><article className="summary-card"><b>{fmt(Math.max(0,totals.total-totals.cut))}</b><small>FALTA CORTAR</small></article></div>
  </section>
  {admin&&<section className="panel"><h3>📄 IMPORTAR PEDIDO POR PDF</h3><p>Selecione o PDF para leitura local. O arquivo não será enviado nem armazenado; somente os dados confirmados serão salvos.</p><label>ARQUIVO PDF<input type="file" accept="application/pdf,.pdf" onChange={e=>readPdf(e.target.files?.[0])}/></label>{pdfBusy&&<div className="hint">Lendo PDF...</div>}{pdfFile&&<><div className="hint" style={{marginTop:10}}>Arquivo lido localmente: {pdfFile.name}</div><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={pdfOrderNo} onChange={e=>setPdfOrderNo(e.target.value)} placeholder="Confirme o número"/></label><label>CLIENTE (OPCIONAL)<input value={pdfCustomer} onChange={e=>setPdfCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><h4>Produtos encontrados — conferência do pedido</h4><div className="table-wrap"><table><thead><tr><th>CÓDIGO</th><th>PRODUTO</th><th>QUANTIDADE</th><th>STATUS AO IMPORTAR</th><th></th></tr></thead><tbody>{pdfItems.map((item,index)=><tr key={index}><td><input value={item.code} onChange={e=>updatePdfItem(index,'code',e.target.value)}/></td><td><input value={item.name} onChange={e=>updatePdfItem(index,'name',e.target.value)}/></td><td><input type="number" min="1" value={item.quantity} onChange={e=>updatePdfItem(index,'quantity',e.target.value)}/></td><td><b style={{color:isDirectItem({product_code:item.code,product_name:item.name})?'#94a3b8':'#16a36a'}}>{isDirectItem({product_code:item.code,product_name:item.name})?'AGUARDANDO CORTE · APÓS CORTAR, VAI DIRETO À SEPARAÇÃO':'AGUARDANDO CORTE · VAI À COSTURA'}</b></td><td><button className="secondary-action" onClick={()=>removePdfItem(index)}>Remover</button></td></tr>)}</tbody></table></div><p className="hint">A importação registra somente o pedido e as quantidades. O corte só será contabilizado quando for lançado em Registrar corte real. O PDF é lido localmente e não é armazenado.</p><details><summary>Conferir texto extraído do PDF</summary><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{pdfText||'Nenhum texto encontrado.'}</pre></details><button className="primary" disabled={busy||pdfBusy||!pdfItems.length} onClick={importPdf}>CONFIRMAR E CRIAR PEDIDO</button></>}</section>}
  {admin&&<section className="panel"><h3>＋ CADASTRAR PEDIDO</h3><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={orderNo} onChange={e=>setOrderNo(e.target.value)} placeholder="Ex.: 12345"/></label><label>CLIENTE (OPCIONAL)<input value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><button className="primary" disabled={busy} onClick={addOrder}>CRIAR PEDIDO</button></section>}
  <section className="panel orders-browser"><div className="section-head"><div><div className="eyebrow">🔎 LOCALIZAR E ABRIR</div><h2>📋 {showArchived?'PEDIDOS ARQUIVADOS':'PEDIDOS CADASTRADOS'}</h2><p>Pesquise pelo número, cliente, produto ou código. Selecione um quadro para abrir o pedido.</p></div><button className="secondary-action" onClick={load}>↻ ATUALIZAR</button></div>
   <div className="orders-view-toggle"><button className={!showArchived?"active":""} onClick={()=>{setShowArchived(false);setSelected("");}}>PEDIDOS ATIVOS</button><button className={showArchived?"active":""} onClick={()=>{setShowArchived(true);setSelected("");}}>ARQUIVADOS</button></div>
   <div className="orders-search"><span>🔍</span><input aria-label="Pesquisar pedidos" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)} placeholder="Pesquisar pedido, cliente, produto ou código..."/>{orderSearch&&<button className="secondary-action" onClick={()=>setOrderSearch('')}>LIMPAR</button>}</div>
   {loading?<div className="empty">Carregando pedidos...</div>:orders.length===0?<div className="empty">Nenhum pedido cadastrado neste módulo.</div>:filteredOrders.length===0?<div className="empty">Nenhum pedido encontrado para “{orderSearch}”.</div>:<div className="orders-board">{filteredOrders.map(o=>{const items=o.workneo_order_items||[];const total=items.reduce((n,i)=>n+Math.max(0,Number(i.quantity)||0),0);const cut=items.reduce((n,i)=>{const key=normalizeMatch(o.order_number)+'|'+normalizeMatch(i.product_name);const history=productionByOrderProduct.get(key)||{sent:0};const listed=Number(listCutByOrderProduct.get(key)||0);const manual=Math.max(0,Number(i.cut_quantity)||0,Number(i.legacy_cut_quantity)||0);return n+Math.min(Math.max(0,Number(i.quantity)||0),Math.max(manual,Number(history.sent)||0,listed))},0);const pct=total?Math.round(cut/total*100):0;const pending=Math.max(0,total-cut);return <button key={o.id} className={'order-board-card '+(current?.id===o.id?'selected':'')} onClick={()=>setSelected(o.id)}><span className="order-board-top"><b>PEDIDO #{o.order_number}</b><i>{o.archived_at?'ARQUIVADO':orderIsComplete(o)?'CONCLUÍDO · PODE ARQUIVAR':pct===100?'ETAPAS EM ANDAMENTO':pending>0?'FALTA CORTAR':'EM PRODUÇÃO'}</i></span><strong className="order-board-customer">{o.customer_name||'Cliente não informado'}</strong><span className="order-board-metrics"><span><b>{fmt(total)}</b> peças</span><span><b>{items.length}</b> produtos</span><span className={pending?'order-board-alert':''}><b>{fmt(pending)}</b> faltam cortar</span></span><span className="order-board-track"><i style={{width:pct+'%'}}/></span><span className="order-board-bottom"><span>CORTE {pct}%</span><span>ABRIR PEDIDO →</span></span></button>})}</div>}
   {!loading&&orders.length>0&&<p className="orders-count">Exibindo {filteredOrders.length} de {orders.length} pedidos.</p>}
  </section>
  {current&&<section className="panel"><div className="section-head"><div><div className="eyebrow">PEDIDO SELECIONADO</div><h2>Pedido {current.order_number}</h2><p>{current.customer_name||'Cliente não informado'}</p></div>{orderIsComplete(current)&&!current.archived_at&&<button className="primary" disabled={busy} onClick={()=>archiveOrder(current)}>📦 ARQUIVAR PEDIDO CONCLUÍDO</button>}{current.archived_at&&<button className="primary" disabled={busy} onClick={()=>restoreOrder(current)}>↩ RESTAURAR PEDIDO</button>}{admin&&<button className="secondary-action" disabled={busy} onClick={deleteOrder}>🗑 EXCLUIR PEDIDO</button>}</div>
   {admin&&<><h3>Adicionar produto</h3><div className="form-grid"><label>PRODUTO / CÓDIGO<select value={productCode} onChange={e=>{setProductCode(e.target.value);setProductName(CATALOG.find(x=>x[0]===e.target.value)?.[1]||'')}}><option value="">Selecione...</option>{CATALOG.map(([code,name])=><option key={code} value={code}>{code} · {name}</option>)}</select></label><label>NOME DO PRODUTO<input value={productName} onChange={e=>setProductName(e.target.value)} placeholder="Confirme o nome do produto"/></label>{sewing!=='no'&&<label>COR<select value={color} onChange={e=>setColor(e.target.value)}><option value="">Selecione...</option>{COLORS.map(c=><option key={c}>{c}</option>)}</select></label>}<label>QUANTIDADE<input type="number" min="0.01" step="0.01" value={qty} onChange={e=>setQty(e.target.value)}/></label><label>PRECISA DE COSTURA?<select value={sewing} onChange={e=>setSewing(e.target.value)}><option value="">Definir depois</option><option value="yes">Sim</option><option value="no">Não</option></select></label></div><button className="primary" disabled={busy} onClick={addItem}>＋ ADICIONAR PRODUTO</button></>}
   {admin&&<><h3 style={{marginTop:22}}>Sublimação e envio direto à separação — sem costura</h3><p className="hint">PORTA COPOS, MOUSE PAD (incluindo ergonômico e gamer) e TOALHA DE BANHO não entram na aba LISTAS. Registre o corte, informe quem sublimou e encaminhe diretamente à separação.</p><div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>CORTADO</th><th>ORIGEM / QUEM SUBLIMOU</th><th>DATA DA SUBLIMAÇÃO / RECEBIMENTO</th><th>STATUS / AÇÃO</th></tr></thead><tbody>{(current.workneo_order_items||[]).filter(isDirectItem).map(item=>{const cut=Math.min(Number(item.quantity)||0,Math.max(0,Number(item.cut_quantity||0)+Number(item.legacy_cut_quantity||0),Number(listCutByItem.get(item.id)||0)));const hasSublimationRecord=Boolean(item.sublimator&&item.sublimated_at);const sent=hasSublimationRecord?Math.min(cut,Number(item.direct_separation_quantity||0)):0;return <tr key={'direct-'+item.id}><td><b>{item.product_name}</b><small>Pedido {current.order_number} · {fmt(item.quantity)} peças</small></td><td>{fmt(cut)}</td><td>{isBathTowel(item)?<><select value={directProductionType[item.id]??(item.sublimator==='PRODUÇÃO EXTERNA'?'external':'internal')} onChange={e=>setDirectProductionType(v=>({...v,[item.id]:e.target.value}))} disabled={busy||hasSublimationRecord}><option value="internal">PRODUÇÃO INTERNA</option><option value="external">PRODUÇÃO EXTERNA</option></select>{(directProductionType[item.id]??(item.sublimator==='PRODUÇÃO EXTERNA'?'external':'internal'))==='external'?<small>Pronta para separação</small>:<select value={directSublimator[item.id]??(item.sublimator==='PRODUÇÃO EXTERNA'?'':item.sublimator)??''} onChange={e=>setDirectSublimator(v=>({...v,[item.id]:e.target.value}))} disabled={busy||hasSublimationRecord}><option value="">Selecione quem sublimou</option>{sublimadores.map(name=><option key={name} value={name}>{name}</option>)}</select>}</>:<select value={directSublimator[item.id]??item.sublimator??''} onChange={e=>setDirectSublimator(v=>({...v,[item.id]:e.target.value}))} disabled={busy||hasSublimationRecord}><option value="">Selecione quem sublimou</option>{sublimadores.map(name=><option key={name} value={name}>{name}</option>)}</select>}</td><td><input type="date" aria-label={isBathTowel(item)&&directProductionType[item.id]==='external'?'Data de recebimento externo':'Data da sublimação'} value={directSublimatedAt[item.id]??item.sublimated_at??''} onChange={e=>setDirectSublimatedAt(v=>({...v,[item.id]:e.target.value}))} disabled={busy||hasSublimationRecord} /></td><td>{hasSublimationRecord?<b style={{color:'#16a36a'}}>ENVIADO À SEPARAÇÃO: {fmt(sent)}</b>:<button className="primary" disabled={busy||cut<=0||(isBathTowel(item)?((directProductionType[item.id]??'internal')==='internal'&&!sublimadores.length):!sublimadores.length)} onClick={()=>forwardDirectToSeparation(item)}>{isBathTowel(item)&&directProductionType[item.id]==='external'?'CONFIRMAR PRODUÇÃO EXTERNA':'MARCAR SUBLIMADO E ENCAMINHAR'}</button>}</td></tr>})}</tbody></table></div></>}
   {admin&&<><h3 style={{marginTop:22}}>Registrar corte realizado</h3><p className="hint">Informe quantas peças deste produto foram realmente cortadas. O sistema soma ao corte já registrado e não permite ultrapassar a quantidade do pedido.</p><div className="table-wrap"><table><thead><tr><th>PRODUTO</th><th>CÓDIGO</th><th>QUANTIDADE PEDIDA</th><th>JÁ CORTADO</th><th>FALTA CORTAR</th><th>QUANTIDADE CORTADA AGORA</th><th>AÇÃO</th></tr></thead><tbody>{(current.workneo_order_items||[]).map(item=>{const manualCut=Math.max(0,Number(item.legacy_cut_quantity)||0)+Math.max(0,Number(item.cut_quantity)||0);const sentHistory=productionByOrderProduct.get(normalizeMatch(current.order_number)+'|'+normalizeMatch(item.product_name))||{sent:0};const listedCut=Number(listCutByItem.get(item.id)||0);const already=Math.min(Number(item.quantity)||0,Math.max(manualCut,Number(sentHistory.sent)||0,listedCut));const remaining=Math.max(0,(Number(item.quantity)||0)-already);return <tr key={item.id}><td><b>{item.product_name}</b></td><td>{item.product_code||'—'}</td><td>{fmt(item.quantity)}</td><td>{fmt(already)}</td><td>{fmt(remaining)}</td><td><input aria-label={'Quantidade cortada agora - '+item.product_name} type="number" min="0" max={remaining} step="1" value={cutQty[item.id]||''} disabled={busy||remaining<=0} onChange={e=>setCutQty(v=>({...v,[item.id]:e.target.value}))} placeholder="Digite a quantidade" style={{width:150}}/></td><td><button className="primary" disabled={busy||remaining<=0||!(Number(cutQty[item.id])>0)} onClick={()=>recordCut(item)}>REGISTRAR CORTE</button></td></tr>})}</tbody></table></div></>}
   <div className="summary-grid" style={{marginTop:18}}>
    <article className="summary-card"><b>{currentProgress.cutPercent.toFixed(1).replace('.',',')}%</b><small>CORTE DO PEDIDO</small></article>
    <article className="summary-card"><b>{fmt(currentProgress.cut)} / {fmt(currentProgress.total)}</b><small>PEÇAS CORTADAS</small></article>
    <article className="summary-card"><b>{currentProgress.sewingPercent.toFixed(1).replace('.',',')}%</b><small>ENCAMINHADO À COSTURA</small></article>
    <article className="summary-card"><b>{fmt(currentProgress.sent)} / {fmt(currentProgress.sewingTotal)}</b><small>PEÇAS ENCAMINHADAS À COSTURA</small></article>
    <article className="summary-card"><b>{currentProgress.currentlyInSewingPercent.toFixed(1).replace('.',',')}%</b><small>ATUALMENTE NA COSTURA</small></article>
    <article className="summary-card"><b>{fmt(currentProgress.inSewing)}</b><small>PEÇAS EM COSTURA AGORA</small></article>
   </div>
   <div style={{margin:'12px 0 18px'}}>
    <div className="hint">Progresso do corte</div><div className="progress-track" style={{height:10,background:'#334155',borderRadius:20,overflow:'hidden',margin:'6px 0 12px'}}><div style={{height:'100%',width:currentProgress.cutPercent+'%',background:'#0d9488',borderRadius:20}}/></div>
    <div className="hint">Progresso da costura — peças já encaminhadas</div><div className="progress-track" style={{height:10,background:'#334155',borderRadius:20,overflow:'hidden',margin:'6px 0'}}><div style={{height:'100%',width:currentProgress.sewingPercent+'%',background:'#16a36a',borderRadius:20}}/></div>
   </div><div className="hint">Corte: {fmt(currentProgress.cut)} · Encaminhado à costura: {fmt(currentProgress.sent)} · Retornado: {fmt(currentProgress.returned)} · Em costura: {fmt(currentProgress.inSewing)} · Concluído: {fmt(currentProgress.completed)}</div><div className="table-wrap" style={{marginTop:18}}><table><thead><tr><th>PRODUTO</th><th>CÓDIGO</th><th>PEDIDO</th><th>QUANTIDADE</th><th>CORTADO</th><th>ENVIADO</th><th>RETORNOU</th><th>EM COSTURA</th><th>FALTA ENVIAR</th><th>STATUS</th></tr></thead><tbody>{currentProgress.rows.map((row,index)=><tr key={normalizeMatch(row.product)+'-'+index}><td><b>{row.product}</b></td><td>{row.code||'—'}</td><td>{current.order_number}</td><td>{fmt(row.quantity)}</td><td>{fmt(Math.min(row.quantity,row.cut))}</td><td>{fmt(row.sent)}</td><td>{fmt(row.returned)}</td><td>{fmt(row.inSewing)}</td><td>{fmt(row.sewingRequired?row.pending:0)}</td><td><b style={{color:row.status.startsWith('CONCLUÍDO')?'#16a36a':row.sent>0?'#d97706':'#94a3b8'}}>{row.status}</b></td></tr>)}</tbody></table></div><p className="hint">Conciliação automática por número do pedido e nome do produto. Os envios e retornos vêm dos relatórios antigos de costura; quantidades são limitadas ao total solicitado para evitar ultrapassar 100%. Itens marcados sem costura são considerados concluídos após o corte.</p>
  </section>}
 </main>
}
