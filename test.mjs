import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,patch} from './classify.mjs';
import {parse,extract} from './sources.mjs';
const make=(text,overrides={})=>({id:'1900000000000000001',author:'Ronny_MiniMax',vendor:'MiniMax',link:'https://x.com/Ronny_MiniMax/status/1900000000000000001',text,quoted:'',sourceHash:'a'.repeat(64),...overrides});
const feed={revision:2,records:[],corrections:[]};
test('cards, random drops and banked resets remain distinct from direct refills',()=>{
  for(const prompt of ['已发放一张重置卡','Chance to get a quota reset card this weekend','Banked reset is online','We will be adding one banked reset for everyone','I sent two reset cards'])assert.equal(classify(make(prompt)),'ticket',prompt);
  assert.equal(classify(make('来给大家发重置，应该发好了',{quoted:'已给所有人发放重置卡'})),'ticket');
  assert.equal(classify(make('刚刚重置了所有账户的额度')),'done');
});
test('plans, ongoing notices and confirmations',()=>{
  assert.equal(classify(make('Global reset tomorrow around 4pm')),'plan');
  assert.equal(classify(make('We will reset all limits')),'plan');
  assert.equal(classify(make('Resetting Gemini quota for everyone')),'notice');
  assert.equal(classify(make('Reset landed.')),'done');
  assert.equal(classify(make('额度重置完成')),'done');
  assert.equal(classify(make('Global reset tomorrow?')),null);
  for(const t of ['password reset','maybe a reset','How to use a reset card','确认没有重置','今天要按按钮吗？','Regularly reset every week'])assert.equal(classify(make(t)),null,t);
});
test('links are canonical and only approved authors can be indexed',()=>{
  assert.equal(extract('https://x.com/Ronny_MiniMax/status/1900000000000000001?s=1').length,1);
  assert.equal(parse('https://x.com/impostor/status/1900000000000000001'),undefined);
  assert.equal(parse('https://fake.example/thsottiaux/status/1900000000000000001'),undefined);
});
test('dedup, corrections and withdrawals are idempotent',()=>{
  const p=make('已发放一张重置卡');
  const result=patch(feed,[p,p]);assert.equal(result.upsert.length,1);
  const saved={...feed,records:result.upsert};assert.equal(patch(saved,[p]).upsert.length,0);
  const amended=patch(saved,[{...p,text:'发放两张重置卡',sourceHash:'b'.repeat(64)}]);assert.equal(amended.upsert.length,1);assert.ok(amended.upsert[0].evidence);
  const wrong={...feed,records:[{...result.upsert[0],sourceHash:undefined,status:'done'}]};
  const fixed=patch(wrong,[p]);assert.equal(fixed.upsert[0].status,'ticket');assert.equal(fixed.retract[0].status,'done');
  assert.equal(patch({...feed,corrections:[{status:'ticket',link:p.link,action:'withdraw'}]},[p]).upsert.length,0);
  assert.equal(patch({...feed,records:[{link:p.link,status:'plan'}]},[make('本次取消重置')]).retract.length,1);
});
test('a cited team post does not double count the lead announcement',()=>{
  const p=make('发放重置卡',{author:'xing_zhu7',id:'1900000000000000002',link:'https://x.com/xing_zhu7/status/1900000000000000002'});
  const lead=make('发放了重置卡',{via:p.link});
  assert.equal(patch(feed,[p,lead]).upsert.length,1);
  assert.equal(patch({...feed,records:[lead].map(x=>({...x,status:'ticket'}))},[p]).upsert.length,0);
});
