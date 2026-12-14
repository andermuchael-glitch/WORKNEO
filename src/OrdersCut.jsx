import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {supabase} from './supabaseClient.js';
import * as pdfjsLib from 'pdfjs-dist/build/pdf.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).toString();

const CATALOG=[
['1,5L','PORTA GARRAFA'],['1000ML','PORTA GARRAFA LITRÃO'],['600ML','PORTA GARRAFA 600'],['600MLSZ','PORTA GARRAFA 600 SEM ZÍPER'],['AG','PRAIA ÁGUA E SOL INFANTIL'],['APT','APIDOGÔMICO TECIDO'],['BM','BOLSA DE MÃO'],['BML','BOLSA MEIA LUA'],['BMT','BARMAT'],['BMTG','BARMAT GRANDE'],['BP','BOLSA FEMININA'],['BT','BOLSA TOALHA'],['CADP','CARTEIRA DE PALHA'],['CC','CAPA CARRETILHA'],['CCEL','CASE CELULAR'],['CHA','CHAVEIRO'],['CM','CAPA MALINETE'],['CNG','CANGA DE PRAIA'],['CNGG','CANGA DE PRAIA G'],['CNOT','CASE NOTEBOOK'],['CPMG','CAPA P/ MALA GRANDE'],['CPMM','CAPA P/ MALA MÉDIA'],['CPMP','CAPA P/ MALA PEQUENA'],['CPO','CORRENTE PARA ÓCULOS'],['CTAB','CASE TABLET'],['CTF','CARTEIRA FEMININA'],['CTL','COOLER TÉRMICO LATERAL'],['ESP','PORTA DOCUMENTO GRANDE'],['EST','ESTOJO'],['ETR','ESTEIRA DE PRAIA'],['LAN','LANCHEIRA'],['LEN','LENÇO'],['LG','PORTA GARRAFA LONG NECK 355ML'],['LGC','PORTA GARRAFA LONG NECK CAIXA 355ML'],['LIX','LIXEIRA AUTOMOTIVA'],['LTA','PORTA LATA 350ML'],['LTAC','PORTA LATA CAMISA 350ML'],['LTAO','PORTA LATA 473ML'],['LTAP','PORTA LATA PALITO 269ML'],['LTAPO','PORTA LATA PALITO 350ML'],['LUV','KIT LUVA DE FORNO'],['MAR','MATEIRA'],['MARIPM','MATEIRA IMPERMEÁVEL'],['MASC','MÁSCARA PROTETORA'],['MAT','MATEIRA'],['MATP','MATEIRA PEQUENA'],['MBAG','MINI BAG GRANDE LATERAL'],['MBAGP','MINI BAG PEQUENA TRANSVERSAL'],['MDR','PORTA MOEDAS'],['MOC','MOCHILA INFANTIL'],['MOCIPM','MOCHILA IMPERMEÁVEL'],['MOT','MOCHILA TÉRMICA'],['MPAD','MOUSE PAD'],['MPADG-E','MOUSE PAD ERGONÔMICO'],['MPADG-G','MOUSE PAD GAMER'],['MPC','MARCADOR DE PÁGINA E PORTA CANETAS'],['MT','MOCHILA TRANSVERSAL'],['MUN','MUNHEQUEIRA'],['NEC','NECESSAIRE'],['NECG','NECESSAIRE GRANDE'],['PCEL','PORTA CELULAR'],['PCH','POCHETE'],['PCOPO','PORTA COPOS'],['PF','PROTETOR FACIAL'],['PGL','PORTA GALÃO 5L'],['POC','PORTA ÓCULOS'],['PSQ','PORTA SQUEEZE'],['PU','PORTA UTILIDADES P/ CADEIRA'],['PVD','PORTA VINHO DUPLO'],['PVDT','PORTA VINHO DUPLO C/ PORTA TAÇAS'],['PVS','PORTA VINHO SIMPLES'],['SPC','SAÍDA DE PRAIA CURTA'],['SPL','SAÍDA DE PRAIA LONGA'],['STF','STRAP'],['SUP','SUPORTE COPO'],['TAG','TAG PARA MALA'],['TERG','COOLER TÉRMICO GRANDE'],['TERP','COOLER TÉRMICO PEQUENO'],['TOA','TOALHA DE BANHO'],['TOACG','TOALHA DE CAPUZ G'],['TOACM','TOALHA DE CAPUZ M'],['TOAE','TOALHA ESPORTIVA 80X30'],['TOAMF','TOALHA MICROFIBRA'],['TOAR','TOALHA DE ROSTO 40X30'],['TOLHO','TAPA OLHO'],['VIS','VISEIRA'],['VIST','VISEIRA TURBANTE'],['WB','WINE BAG'],['WCD','WINE CASE DELUXE']
];
const COLORS=['PRETO','ROYAL','MARINHO','VERMELHO','PINK','ROSA BEBÊ','VERDE','AMARELO','LILÁS','VERDE PALMEIRAS','BRANCO','CELESTE','LARANJA','VERDE ÁGUA','MARROM','CREME','BEGE','AZUL BEBÊ','CINZA'];
const fmt=v=>Number(v||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
export default function OrdersCut({workspace,session,setMessage}){
 const [orders,setOrders]=useState([]),[loading,setLoading]=useState(true),[orderNo,setOrderNo]=useState(''),[customer,setCustomer]=useState('');
 const [productCode,setProductCode]=useState(''),[productName,setProductName]=useState(''),[color,setColor]=useState(''),[qty,setQty]=useState(''),[sewing,setSewing]=useState('');
 const [selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[cutQty,setCutQty]=useState({});
 const [pdfFile,setPdfFile]=useState(null),[pdfText,setPdfText]=useState(''),[pdfOrderNo,setPdfOrderNo]=useState(''),[pdfCustomer,setPdfCustomer]=useState(''),[pdfBusy,setPdfBusy]=useState(false);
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
  setPdfBusy(true);setPdfFile(file);setPdfText('');setPdfOrderNo('');setPdfCustomer('');
  try{
   const bytes=await file.arrayBuffer();
   const doc=await pdfjsLib.getDocument({data:bytes}).promise;
   let textContent='';
   for(let page=1;page<=doc.numPages;page++){
    const p=await doc.getPage(page);const content=await p.getTextContent();
    textContent+=content.items.map(x=>x.str).join(' ')+'\\n';
   }
   setPdfText(textContent);
   const orderMatch=textContent.match(/(?:pedido|ordem|n[º°.]?\\s*pedido)\\s*[:#-]?\\s*(\\d{3,})/i);
   if(orderMatch)setPdfOrderNo(orderMatch[1]);
   setMessage('PDF carregado. Confira o número do pedido e os dados antes de importar.');
  }catch(e){setMessage('Não foi possível ler este PDF. Verifique se ele contém texto selecionável; PDFs digitalizados precisam de OCR.');setPdfFile(null)}
  setPdfBusy(false);
 };
 const importPdf=async()=>{
  if(!pdfFile||!pdfOrderNo.trim()){setMessage('Selecione o PDF e informe o número do pedido.');return}
  setBusy(true);
  const path=workspace.workspace_id+'/'+Date.now()+'-'+pdfFile.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const upload=await supabase.storage.from('workneo-order-pdfs').upload(path,pdfFile,{contentType:'application/pdf',upsert:false});
  if(upload.error){setMessage('Falha ao enviar PDF: '+upload.error.message);setBusy(false);return}
  const {data,error}=await supabase.from('workneo_orders').insert({workspace_id:workspace.workspace_id,order_number:pdfOrderNo.trim(),customer_name:pdfCustomer.trim()||null,source:'pdf',source_pdf_path:path,source_pdf_name:pdfFile.name,created_by:session.user.id}).select().single();
  if(error){setMessage('PDF enviado, mas não foi possível criar o pedido: '+error.message);setBusy(false);return}
  setSelected(data.id);setPdfFile(null);setPdfText('');setPdfOrderNo('');setPdfCustomer('');await load();
  setMessage('PDF original armazenado e pedido criado. Confira o conteúdo e cadastre/valide os produtos antes de registrar qualquer corte.');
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
  const already=Number(item.legacy_cut_quantity||0)+Number(item.cut_quantity||0);
  const remaining=Math.max(0,Number(item.quantity)-already);
  if(value<=0||value>remaining){setMessage('Informe uma quantidade maior que zero e até '+fmt(remaining)+'.');return}
  setBusy(true);
  const {error}=await supabase.from('workneo_order_items').update({cut_quantity:Number(item.cut_quantity||0)+value}).eq('id',item.id);
  if(error)setMessage(error.message);else{setCutQty(v=>({...v,[item.id]:''}));await load();setMessage('Corte concluído registrado: '+fmt(value)+' peça(s).')}
  setBusy(false);
 };
 const totals=useMemo(()=>orders.reduce((a,o)=>{for(const i of o.workneo_order_items||[]){a.items++;a.total+=Number(i.quantity);a.cut+=Number(i.legacy_cut_quantity||0)+Number(i.cut_quantity||0)}return a},{items:0,total:0,cut:0}),[orders]);
 return <main className="page">
  <section className="panel">
   <div className="section-head"><div><div className="eyebrow">📦 NOVO MÓDULO</div><h2>PEDIDOS E CORTE</h2><p>Cadastro estruturado separado das listas antigas. O registro de corte é feito somente quando a quantidade foi realmente cortada.</p></div></div>
   <div className="summary-grid"><article className="summary-card"><b>{orders.length}</b><small>PEDIDOS</small></article><article className="summary-card"><b>{fmt(totals.total)}</b><small>PEÇAS NOS PEDIDOS</small></article><article className="summary-card"><b>{fmt(totals.cut)}</b><small>CORTE REGISTRADO</small></article><article className="summary-card"><b>{fmt(Math.max(0,totals.total-totals.cut))}</b><small>FALTA CORTAR</small></article></div>
  </section>
  {admin&&<section className="panel"><h3>📄 IMPORTAR PEDIDO POR PDF</h3><p>Envie o PDF original. O arquivo será guardado no pedido; confira os dados extraídos antes de cadastrar os produtos.</p><label>ARQUIVO PDF<input type="file" accept="application/pdf,.pdf" onChange={e=>readPdf(e.target.files?.[0])}/></label>{pdfBusy&&<div className="hint">Lendo PDF...</div>}{pdfFile&&<><div className="hint" style={{marginTop:10}}>Arquivo: {pdfFile.name}</div><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={pdfOrderNo} onChange={e=>setPdfOrderNo(e.target.value)} placeholder="Confirme o número"/></label><label>CLIENTE (OPCIONAL)<input value={pdfCustomer} onChange={e=>setPdfCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><details><summary>Conferir texto extraído do PDF</summary><pre style={{whiteSpace:'pre-wrap',maxHeight:240,overflow:'auto'}}>{pdfText||'Nenhum texto encontrado.'}</pre></details><button className="primary" disabled={busy||pdfBusy} onClick={importPdf}>ENVIAR PDF E CRIAR PEDIDO</button></>}</section>}
  {admin&&<section className="panel"><h3>＋ CADASTRAR PEDIDO</h3><div className="form-grid"><label>NÚMERO DO PEDIDO<input value={orderNo} onChange={e=>setOrderNo(e.target.value)} placeholder="Ex.: 12345"/></label><label>CLIENTE (OPCIONAL)<input value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Nome do cliente"/></label></div><button className="primary" disabled={busy} onClick={addOrder}>CRIAR PEDIDO</button></section>}
  <section className="panel"><div className="section-head"><div><h2>📋 PEDIDOS CADASTRADOS</h2><p>Selecione um pedido para conferir produtos e andamento do corte.</p></div><button className="secondary-action" onClick={load}>↻ ATUALIZAR</button></div>
   {loading?<div className="empty">Carregando pedidos...</div>:orders.length===0?<div className="empty">Nenhum pedido cadastrado neste módulo.</div>:<div className="saved-list">{orders.map(o=><button key={o.id} className={'list-card '+(current?.id===o.id?'selected':'')} onClick={()=>setSelected(o.id)}><b>Pedido {o.order_number}</b><span>{o.customer_name||'Sem cliente'} · {(o.workneo_order_items||[]).length} produto(s)</span></button>)}</div>}
  </section>
  {current&&<section className="panel"><div className="section-head"><div><div className="eyebrow">PEDIDO SELECIONADO</div><h2>Pedido {current.order_number}</h2><p>{current.customer_name||'Cliente não informado'}</p></div></div>
   {admin&&<><h3>Adicionar produto</h3><div className="form-grid"><label>PRODUTO / CÓDIGO<select value={productCode} onChange={e=>{setProductCode(e.target.value);setProductName(CATALOG.find(x=>x[0]===e.target.value)?.[1]||'')}}><option value="">Selecione...</option>{CATALOG.map(([code,name])=><option key={code} value={code}>{code} · {name}</option>)}</select></label><label>NOME DO PRODUTO<input value={productName} onChange={e=>setProductName(e.target.value)} placeholder="Confirme o nome do produto"/></label>{sewing!=='no'&&<label>COR<select value={color} onChange={e=>setColor(e.target.value)}><option value="">Selecione...</option>{COLORS.map(c=><option key={c}>{c}</option>)}</select></label>}<label>QUANTIDADE<input type="number" min="0.01" step="0.01" value={qty} onChange={e=>setQty(e.target.value)}/></label><label>PRECISA DE COSTURA?<select value={sewing} onChange={e=>setSewing(e.target.value)}><option value="">Definir depois</option><option value="yes">Sim</option><option value="no">Não</option></select></label></div><button className="primary" disabled={busy} onClick={addItem}>＋ ADICIONAR PRODUTO</button></>}
   <div className="table-wrap" style={{marginTop:18}}><table><thead><tr><th>PRODUTO</th><th>COR</th><th>PEDIDO</th><th>CORTADO</th><th>FALTA</th><th>REGISTRAR CORTE REAL</th></tr></thead><tbody>{(current.workneo_order_items||[]).map(i=>{const done=Number(i.legacy_cut_quantity||0)+Number(i.cut_quantity||0),remaining=Math.max(0,Number(i.quantity)-done);return <tr key={i.id}><td><b>{i.product_name}</b><div className="hint">{i.product_code||'Sem código'} · {i.sewing_required===null?'Costura não definida':i.sewing_required?'Com costura':'Sem costura'}</div></td><td>{i.color||'—'}</td><td>{fmt(i.quantity)}</td><td>{fmt(done)}</td><td>{fmt(remaining)}</td><td><div style={{display:'flex',gap:6,minWidth:180}}><input aria-label="Quantidade cortada agora" type="number" min="0" max={remaining} value={cutQty[i.id]||''} disabled={!admin||remaining<=0} onChange={e=>setCutQty(v=>({...v,[i.id]:e.target.value}))}/><button className="primary" disabled={!admin||busy||remaining<=0} onClick={()=>recordCut(i)}>OK</button></div></td></tr>})}</tbody></table></div>
  </section>}
  <section className="panel"><p className="hint"><b>Importante nesta primeira etapa:</b> o cadastro manual e o registro de corte real já estão ligados às tabelas novas do Supabase. A importação e leitura automática de PDF, armazenamento do arquivo original, migração dos pedidos antigos e planejamento em lotes ainda serão integrados na próxima etapa. Nenhum dado das listas antigas foi alterado.</p></section>
 </main>;
}
