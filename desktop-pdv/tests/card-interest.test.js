'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {ThorAgent}=require('../agent');
const {installThorAgentV3}=require('../agent/v3');
const {installSalesOptionsV071}=require('../agent/sales-options-v071');
const {installDailyCashV083}=require('../agent/daily-cash-v083');
const {buildReceipt}=require('../agent/receipt-print-v829');
require('../agent/sqlite-optimization-v124').installSqliteOptimizationV124(require('../agent/store').Store);
installThorAgentV3(ThorAgent);
require('../agent/commercial-v070').installCommercialV070(ThorAgent);
installSalesOptionsV071(ThorAgent);
require('../agent/sales-settlement-v073').installSalesSettlementV073(ThorAgent);
installDailyCashV083(ThorAgent);

const product='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const operator={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Operador',permissions:{sale:{create:true},cash:{open:true,close:true}}};
const options={
  sales_payment_methods:[{code:'cash',name:'Dinheiro',sort_order:1},{code:'credit_card',name:'Crédito',sort_order:2}],
  card_brands:[{code:'visa',name:'Visa'}],card_acquirers:[{cnpj:'11222333000181',name:'Adquirente',preferred:true}],
  credit_installments:[{installments:1,interest_percent:0},{installments:3,interest_percent:3.5}],
};
const card=(amount,interest)=>({method:'credit_card',amount,metadata:{card_brand_code:'visa',card_acquirer_cnpj:'11222333000181',card_installments:3,...(interest===undefined?{}:{interest_amount:interest,interest_percent:3.5})}});

async function withAgent(run,apiBase='http://127.0.0.1:9'){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'thor-interest-test-'));
  const agent=new ThorAgent({dataDir:dir,apiBase,codec:{encrypt:x=>x,decrypt:x=>x}});
  agent.currentOperator=()=>operator;
  agent.store.applyPull({...options,card_interest_to_customer:true});
  agent.store.db.prepare("insert into products(id,sku,name,unit,sale_price,active) values(?,'1','Produto','UN',100,1)").run(product);
  agent.store.adjustInventory(product,50);
  await agent.openCash({openingAmount:0});
  // Sem o envio automático: cada teste decide quando há internet.
  const run_=agent.sync.run.bind(agent.sync);agent.sync.run=async()=>({ok:true});
  try{await run(agent,run_);}finally{await new Promise(r=>setTimeout(r,700));await agent.stop();fs.rmSync(dir,{recursive:true,force:true});}
}
const sell=(agent,payments)=>agent.finalizeSale({items:[{productId:product,quantity:1}],payments});
const amountOf=(summary,method)=>summary.payments.find(p=>p.method===method)?.amount??0;

test('regra da empresa fica no caixa e só muda quando o servidor manda',()=>withAgent(async agent=>{
  assert.equal(agent.salesOptions().card_interest_to_customer,true);
  agent.store.applyPull({});
  assert.equal(agent.salesOptions().card_interest_to_customer,true);
  agent.store.applyPull({card_interest_to_customer:false});
  assert.equal(agent.salesOptions().card_interest_to_customer,false);
}));

test('sem internet: juros ficam fora do total, no recibo e no esperado do cartão',()=>withAgent(async agent=>{
  const sale=await sell(agent,[card(60,2.1),{method:'cash',amount:40}]);
  assert.equal(sale.total,100);
  assert.equal(sale.paid,100);
  const summary=await agent._dailyLocalCashSummary();
  assert.equal(amountOf(summary,'credit_card'),62.1);
  assert.equal(amountOf(summary,'cash'),40);
  assert.equal(summary.sales_total,100);
  assert.equal(summary.expected_cash,40);
  const text=buildReceipt(sale.receipt,44);
  assert.match(text,/TOTAL +R\$ 100,00/);
  assert.match(text,/JUROS DO CARTAO \(3x\) +R\$ 2,10/);
  assert.match(text,/TOTAL NO CARTAO +R\$ 62,10/);
}));

test('venda sem juros não muda',()=>withAgent(async agent=>{
  const sale=await sell(agent,[card(100)]);
  assert.equal(amountOf(agent._dailyLocalCashSummary(),'credit_card'),100);
  assert.doesNotMatch(buildReceipt(sale.receipt,44),/JUROS/);
}));

test('venda a prazo leva o plano ao servidor; quitada na hora, não leva',()=>withAgent(async agent=>{
  const term={method:'crediario',payment_term_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',installments:2,first_due_days:30,interval_days:30,interest_percent:0};
  const payload=id=>JSON.parse(agent.store.db.prepare('select payload from queue where id=?').get(id).payload);
  const sellTerm=payments=>{agent.setCommercialContext({term});return agent.finalizeSale({customerId:product,items:[{productId:product,quantity:1}],payments});};
  const open=await sellTerm([{method:'cash',amount:30}]);
  assert.deepEqual(payload(open.eventId).term,term);
  assert.equal(amountOf(agent._dailyLocalCashSummary(),'term_sale'),70);
  const settled=await sellTerm([{method:'cash',amount:100}]);
  assert.equal(payload(settled.eventId).term,undefined);
  const plain=await sell(agent,[card(100)]);
  assert.equal(payload(plain.eventId).term,undefined);
}));

test('juros inválidos são recusados e não gravam venda',()=>withAgent(async agent=>{
  await assert.rejects(sell(agent,[card(100,-1)]),/invalid_card_interest/);
  await assert.rejects(sell(agent,[card(100,101)]),/invalid_card_interest/);
  assert.equal(agent._dailyLocalCashSummary().sales_count,0);
}));

test('com internet: falha do servidor mantém a venda na fila e o reenvio leva os mesmos juros',async()=>{
  const received=[];let fail=true,refused=0;
  const server=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c).on('end',()=>{
    const data=JSON.parse(body||'{}');
    if(req.url==='/api/pdv/push'&&fail&&data.events.some(e=>e.type==='sale_completed')){refused+=1;res.writeHead(500,{'content-type':'application/json'});return res.end('{"ok":false,"error":"card_interest_not_saved"}');}
    if(req.url==='/api/pdv/push')received.push(...data.events);
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify(req.url==='/api/pdv/push'?{ok:true,results:data.events.map(e=>({id:e.id,type:e.type,status:'processed',result:{ok:true}}))}:{ok:true,server_time:new Date().toISOString(),card_interest_to_customer:true}));
  });});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
    await withAgent(async(agent,sync)=>{
      agent.store.set('device_token','teste');
      const sale=await sell(agent,[card(100,3.5)]);
      const state=()=>agent.store.db.prepare('select state from queue where id=?').get(sale.eventId).state;
      await sync(true).catch(()=>{});
      assert.equal(refused,1);
      assert.equal(state(),'pending');
      fail=false;
      await sync(true);
      assert.equal(state(),'synced');
      const sent=received.find(e=>e.id===sale.eventId).payload.payments[0];
      assert.equal(sent.amount,100);
      assert.equal(sent.metadata.interest_amount,3.5);
      assert.equal(sent.metadata.card_installments,3);
    },`http://127.0.0.1:${server.address().port}`);
  }finally{server.closeAllConnections();server.close();}
});
