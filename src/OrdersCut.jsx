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
  const nearby=normalizeText([line,...upper.slice(i+1,i+3)].join(' '));
  const found=codes.find(([code])=>new RegExp('(^|[^A-Z0-9])'+code+'([^A-Z0-9]|$)').test(nearby));
  if(found)products.push({code:found[0],name:found[1],quantity:qty});
 }
 return {orderNumber:orderMatch?.[1]||'',customer,products};
}

const COLORS=['PRETO','ROYAL','MARINHO','VERMELHO','PINK','ROSA BEBÊ','VERDE','AMARELO','LILÁS','VERDE PALMEIRAS','BRANCO','CELESTE','LARANJA','VERDE ÁGUA','MARROM','CREME','BEGE','AZUL BEBÊ','CINZA'];
const fmt=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
export default function OrdersCut({workspace,session,setMessage,reports=[]}){
 const [orders,setOrders]=useState([]),[loading,setLoading]=useState(true),[orderNo,setOrderNo]=useState(''),[customer,setCustomer]=useState('');
 const [productCode,setProductCode]=useState(''),[productName,setProductName]=useState(''),[color,setColor]=useState(''),[qty,setQty]=useState(''),[sewing,setSewing]=useState('');
 const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[cutQty,setCutQty]=useState({});
 const [pdfFile,setPdfFile]=useState(null),[pdfText,setPdfText]=useState(''),[pdfOrderNo,setPdfOrderNo]=useState(''),[pdfCustomer,setPdfCustomer]=useState(''),[pdfBusy,setPdfBusy]=useState(false),[pdfItems,setPdfItems]=useState([]);
 const admin=workspace?.role==='admin';
 const load=useCallback(async()=>{
  if(!workspace?.workspace_id||!supabase){setLoading(false);return}
  setLoading(true);
  const {data,error}=await supabase.from('workneo_orders').select('*,workneo_order_items(*)').eq('workspace_id',workspace.workspace_id).order('created_at',{ascending:false});
  if(error){setMessage(error.message);setLoading(false);return}
  setOrders(data||[]);setLoading(false);
 },[workspace?.workspace_id,setMessage]);
 useEffect(()=>{load()},[load]);
 const current=orders.find(o=>o.id===selected)||orders[0]||null;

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
 const legacySewingFor=(productName,orderNumber)=>{
  const key=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^A-Z0-9]/gi,'').toUpperCase();
  const matches=[];
  for(const report of reports||[]){
   for(const item of report.items||[]){
    if(key(item.pedido)!==key(orderNumber)||key(item.product)!==key(productName))continue;
    const returned=Math.min(Number(item.qty)||0,Math.max(Number(item.returnedQty)||0,(report.returns||[]).reduce((sum,ret)=>sum+(ret.items||[]).filter(entry=>entry.itemId===item.id).reduce((v,entry)=>v+(Number(entry.qty)||0),0),0)));
    matches.push({id:item.id,reportId:report.id,sent:Number(item.qty)||0,returned});
   }
  }
  return {sent:matches.reduce((sum,x)=>sum+x.sent,0),returned:matches.reduce((sum,x)=>sum+x.returned,0),atSewing:matches.reduce((sum,x)=>sum+Math.max(0,x.sent-x.returned),0),ids:[...new Set(matches.map(x=>x.id).filter(Boolean))]};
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
  const reconciled=pdfItems.map(i=>({...i,legacy:legacySewingFor(i.name,pdfOrderNo)}));
  const {data,error}=await supabase.from('workneo_orders').insert({workspace_id:workspace.workspace_id,order_number:pdfOrderNo.trim(),customer_name:pdfCustomer.trim()||null,source:'pdf',created_by:session.user.id}).select().single();
  if(error){setMessage('Não foi possível criar o pedido: '+error.message);setBusy(false);return}
  const rows=reconciled.map(i=>({order_id:data.id,product_code:i.code||null,product_name:i.name.trim(),color:'SEM COR',quantity:Number(i.quantity),sewing_required:null,legacy_cut_quantity:Math.min(Number(i.quantity),i.legacy.sent),source_sewing_report_item_ids:i.legacy.ids}));
  const saved=await supabase.from('workneo_order_items').insert(rows);
  if(saved.error){setMessage('Pedido criado, mas houve falha ao salvar os produtos: '+saved.error.message);setBusy(false);return}
  setSelected(data.id);setPdfFile(null);setPdfText('');setPdfOrderNo('');setPdfCustomer('');setPdfItems([]);await load();
  const matched=reconciled.filter(i=>i.legacy.sent>0).length;
  setMessage('Pedido importado e conciliado com a costura antiga: '+matched+' produto(s) já tinham envio registrado. Esses envios foram preservados e considerados no histórico de corte. PDF não armazenado.');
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
  const {error}=await supabase.from('workneo_order_items').insert({order_id:current.id,product_code:productCode||null,product_name:productName,color:sewing==='no'?null:color,quantity:Number(qty),sewing_required:sewing===''?null:sewing==='yes'});
  if(error)setMessage(error.message);else{setProductCode('');setProductName('');setColor('');setQty('');setSewing('');await load();setMessage('Produto adicionado ao pedido.')}
  setBusy(false);
 };
 const recordCut=async(item)=>{
  const value=Number(cutQty[item.id]||0);
  const legacy=legacySewingFor(item.product_name,current?.order_number);\n  const already=Math.max(Number(item.legacy_cut_quantity||0),Math.min(Number(item.quantity),legacy.sent))+Number(item.cut_quantity||0);
  const remaining=Math.max(0,Number(item.quantity)-already);
  if(value<=0||value>remaining){setMessage('Informe uma quantidade maior que zero e até '+fmt(remaining)+'.');return}
  setBusy(true);
  const {error}=await supabase.from('workneo_order_items').update({cut_quantity:Number(item.cut_quantity||0)+value}).eq('id',item.id);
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
 const totals=useMemo(()=>orders.reduce((a,o)=>{for(const i of o.workneo_order_items||[]){a.items++;a.total+=Number(i.quantity);a.cut+=Math.max(Number(i.legacy_cut_quantity||0),Math.min(Number(i.quantity),legacySewingFor(i.product_name,o.order_number).sent))+Number(i.cut_quantity||0)}return a},{items:0,total:0,cut:0}),[orders,reports]);
 return <main className="page">
  <section className="panel">
   <div className="section-head"><div><div className="eyebrow">📦 NOVO MÓDULO</div><h2>PEDIDOS E CORTE</h2><p>Cadastro estruturado separado das listas antigas. O registro de corte é feito somente quando a quantidade foi realmente cortada.</p></div></div>
   <div className="summary-grid"><article className="summary-card"><b>{orders.length}</b><small>PEDIDOS</small></article><article className="summary-card"><b>{fmt(totals.total)}</b><small>PEÇAS NOS PEDIDOS</small></article><article className="summary-card"><b>{fmt(totals.cut)}</b><small>CORTE REGISTRADO</small></article><article className="summary-card"><b>{fmt(Math.max(0,totals.total-totals.cut))}</b><small>FALTA CORTAR</small></article></div>
  </section>
  {admin&&<section className="panel"><h3>📄 IMPORTAR PEDIDO POR PDF</h3><p>Selecione o PDF para leitura local. O arquivo não será enviado nem armazenado; somente os dados confirmados serão salvos.</p><label>ARQUIVO PDF<input type="file" accept="application/pdf,.pdf" onChange={e=>readPdf(e.target.files?.[0])}/></label>{pdfBusy&&<div className="hint">Lendo PDF...</div>}{pdfFile&&<><div className="hint" style={{marginTop:10}}>Arquivo lido localmente: {pdfFile.name}</div><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={pdfOrderNo} onChange={e=>setPdfOrderNo(e.target.value)} placeholder="Confirme o número"/></label><label>CLIENTE (OPCIONAL)<input value={pdfCustomer} onChange={e=>setPdfCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><h4>Produtos encontrados — conferência e conciliação com a costura</h4><div className="table-wrap"><table><thead><tr><th>CÓDIGO</th><th>PRODUTO</th><th>QTD. PEDIDO</th><th>JÁ ENVIADO</th><th>RETORNOU</th><th>NA COSTURA</th><th>CONFERÊNCIA</th><th></th></tr></thead><tbody>{pdfItems.map((item,index)=>{const legacy=legacySewingFor(item.name,pdfOrderNo),over=legacy.sent>Number(item.quantity);return <tr key={index}><td><input value={item.code} onChange={e=>updatePdfItem(index,'code',e.target.value)}/></td><td><input value={item.name} onChange={e=>updatePdfItem(index,'name',e.target.value)}/></td><td><input type="number" min="1" value={item.quantity} onChange={e=>updatePdfItem(index,'quantity',e.target.value)}/></td><td>{fmt(legacy.sent)}</td><td>{fmt(legacy.returned)}</td><td>{fmt(legacy.atSewing)}</td><td>{over?"ENVIO MAIOR QUE O PEDIDO":legacy.sent?"CONCILIADO":"SEM ENVIO ANTERIOR"}</td><td><button className="secondary-action" onClick={()=>removePdfItem(index)}>Remover</button></td></tr>})}</tbody></table></div><p className="hint">A conciliação usa o número do pedido e o nome do produto nos relatórios antigos. Os envios e retornos antigos não serão alterados. Quantidades já enviadas serão marcadas como corte legado, limitadas à quantidade do novo pedido.</p><details><summary>Conferir texto extraído do PDF</summary><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{pdfText||'Nenhum texto encontrado.'}</pre></details><button className="primary" disabled={busy||pdfBusy||!pdfItems.length} onClick={importPdf}>CONFIRMAR E CRIAR PEDIDO</button></>}</section>}
  {admin&&<section className="panel"><h3>＋ CADASTRAR PEDIDO</h3><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={orderNo} onChange={e=>setOrderNo(e.target.value)} placeholder="Ex.: 12345"/></label><label>CLIENTE (OPCIONAL)<input value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><button className="primary" disabled={busy} onClick={addOrder}>CRIAR PEDIDO</button></section>}
  <section className="panel"><div className="section-head"><div><h2>📋 PEDIDOS CADASTRADOS</h2><p>Selecione um pedido para conferir produtos e andamento do corte.</p></div><button className="secondary-action" onClick={load}>↻ ATUALIZAR</button></div>
   {loading?<div className="empty">Carregando pedidos...</div>:orders.length===0?<div className="empty">Nenhum pedido cadastrado neste módulo.</div>:<div className="saved-list">{orders.map(o=><button key={o.id} className={'list-card '+(current?.id===o.id?'selected':'')} onClick={()=>setSelected(o.id)}><b>Pedido {o.order_number}</b><span>{o.customer_name||'Sem cliente'} · {(o.workneo_order_items||[]).length} produto(s)</span></button>)}</div>}
  </section>
  {current&&<section className="panel"><div className="section-head"><div><div className="eyebrow">PEDIDO SELECIONADO</div><h2>Pedido {current.order_number}</h2><p>{current.customer_name||'Cliente não informado'}</p></div>{admin&&<button className="secondary-action" disabled={busy} onClick={deleteOrder}>🗑 EXCLUIR PEDIDO</button>}</div>
   {admin&&<><h3>Adicionar produto</h3><div className="form-grid"><label>PRODUTO / CÓDIGO<select value={productCode} onChange={e=>{setProductCode(e.target.value);setProductName(CATALOG.find(x=>x[0]===e.target.value)?.[1]||'')}}><option value="">Selecione...</option>{CATALOG.map(([code,name])=><option key={code} value={code}>{code} · {name}</option>)}</select></label><label>NOME DO PRODUTO<input value={productName} onChange={e=>setProductName(e.target.value)} placeholder="Confirme o nome do produto"/></label>{sewing!=='no'&&<label>COR<select value={color} onChange={e=>setColor(e.target.value)}><option value="">Selecione...</option>{COLORS.map(c=><option key={c}>{c}</option>)}</select></label>}<label>QUANTIDADE<input type="number" min="0.01" step="0.01" value={qty} onChange={e=>setQty(e.target.value)}/></label><label>PRECISA DE COSTURA?<select value={sewing} onChange={e=>setSewing(e.target.value)}><option value="">Definir depois</option><option value="yes">Sim</option><option value="no">Não</option></select></label></div><button className="primary" disabled={busy} onClick={addItem}>＋ ADICIONAR PRODUTO</button></>}
   <div className="table-wrap" style={{marginTop:18}}><table><thead><tr><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>JÁ ENVIADO À COSTURA</th><th>RETORNOU</th><th>NA COSTURA</th><th>CORTADO</th><th>FALTA CORTAR</th><th>REGISTRAR CORTE REAL</th></tr></thead><tbody>{(current.workneo_order_items||[]).map(i=>{const legacy=legacySewingFor(i.product_name,current.order_number),legacyCut=Math.min(Number(i.quantity),legacy.sent),done=Math.max(Number(i.legacy_cut_quantity||0),legacyCut)+Number(i.cut_quantity||0),remaining=Math.max(0,Number(i.quantity)-done);return <tr key={i.id}><td><b>{i.product_name}</b><div className="hint">{i.product_code||"Sem código"} · {i.sewing_required===null?"Costura não definida":i.sewing_required?"Com costura":"Sem costura"}</div></td><td>{i.color||"—"}</td><td>{fmt(i.quantity)}</td><td>{fmt(legacy.sent)}</td><td>{fmt(legacy.returned)}</td><td>{fmt(legacy.atSewing)}</td><td>{fmt(done)}</td><td>{fmt(remaining)}</td><td><div style={{display:"flex",gap:6,minWidth:180}}><input aria-label="Quantidade cortada agora" type="number" min="0" max={remaining} value={cutQty[i.id]||""} disabled={!admin||remaining<=0} onChange={e=>setCutQty(v=>({...v,[i.id]:e.target.value}))}/><button className="primary" disabled={!admin||busy||remaining<=0} onClick={()=>recordCut(i)}>OK</button></div></td></tr>})}</tbody></table></div><p className="hint">Envios e retornos exibidos vêm dos relatórios antigos. Eles são apenas conciliados para consulta; o histórico original não é alterado.</p>
  </section>}
  <section className="panel"><p className="hint"><b>Importante nesta primeira etapa:</b> o cadastro manual, a leitura local de PDF e o registro de corte real estão ligados às tabelas novas do Supabase. O PDF não é enviado nem armazenado; somente pedido, cliente, produtos, códigos e quantidades confirmados são gravados. Nenhum dado das listas antigas foi alterado.</p></section>
 </main>;
}
