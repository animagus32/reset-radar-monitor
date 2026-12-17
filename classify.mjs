import {accounts} from './sources.mjs';

const card=/重置卡|重置券|可(?:储存|留存)的?重置|\b(?:banked|saved|reserve)\s+(?:(?:usage|quota)\s+)?resets?\b|\breset\s+(?:cards?|tickets?|vouchers?|tokens?)\b/i;
const reset=/重置|刷新.{0,4}额度|恢复.{0,4}额度|\bresets?\b|\bresetting\b|\brefill(?:ed|ing)?\b/i;
const reject=/密码|例行刷新|自动续期|每日例行|定期刷新|开玩笑|传闻|\b(?:password|rumou?r|hypothetical|periodic|regularly|joking|maybe|might|perhaps|wish|would love|every (?:day|week|month)|weekly cycle|not planning)\b/i;
const cancel=/取消(?:这次|本轮|本次)?重置|不会(?:再)?重置|撤回.{0,6}重置|更正.{0,16}未重置|\b(?:cancel(?:l?ed|l?ing)?|won't reset|will not reset|not resetting|no reset (?:today|this time)|did not reset)\b/i;
const correction=/更正|修正|纠正|勘误|误报|取消|说错|澄清|\b(?:correction|correcting|clarification|cancelled|canceled|instead|mistaken|typo)\b/i;
const direct=/已经?重置|重置(?:了|完成|完毕|成功|好)|已(?:经)?(?:完成|执行).{0,6}重置|(?:我|刚刚|按下).{0,20}重置了|\b(?:reset(?:s)? (?:has |have |is |are )?(?:landed|done|complete[dm]?|now live|finished|rolled out)|(?:just|already|successfully|have|has|been|manually) reset\b|reset (?:the )?(?:usage|quota|limits?) for everyone|(?:all|it's) done|we reset (?:all|your|everyone)|reset went through|quota (?:has been |is )?refilled)/i;
const active=/正在.{0,8}重置|开始.{0,6}重置|重置中|进行重置|\bresetting\b|reset (?:is )?(?:underway|rolling out|in progress)|rolling out .{0,20}reset/i;
const plan=/将(?:在|于|会|要)?|即将|计划|预计|预告|(?:今天|明天|今晚|下周).{0,20}重置|\b(?:will|tomorrow|soon|planning|upcoming|later today|tonight|scheduled|going to)\b|\breset (?:lands|by|at|on|coming)\b|\breset.{0,40}(?:am|pm) (?:pst|pdt|utc|pt)\b/i;
const chance=/随机|有机会|抽取|抽奖|\b(?:random|chance|raffle|lottery)\b/i;
const sent=/已(?:经)?发|发(?:了|放|好)|补发|送(?:了|出|给)|\b(?:sent|issued|distributed|added|received|granted|online|available|live|dropped)\b/i;
const giving=/赠送|发放|发[了给过]?重置卡|补发|领取|抽取|签到|有机会|\b(?:send|sending|adding|give|giving|grant|receive|awarding|claim|drop|check.in|gift|awarded|we have|rolling out|bonus)\b/i;
const labels={Codex:'Codex',Gemini:'Antigravity 中的 Gemini',MiniMax:'MiniMax Code'};

export function classify(p){
  const t=p.text, q=p.quoted||'';
  if(!t||reject.test(t))return null;
  const full=t+' '+q;
  if(p.author!==accounts[p.vendor][0]&&!/codex|antigravity|gemini|minimax|m plan|额度|quota|重置卡/i.test(full))return null;
  if(p.vendor==='Gemini'&&!/gemini|antigravity|额度|quota|usage limit/i.test(full))return null;
  if(p.vendor==='Codex'&&/\b(?:chatgpt|sora|api)\b/i.test(t)&&!/codex|banked reset|usage limits/i.test(t))return null;
  if(cancel.test(t)&&reset.test(full))return 'withdraw';
  const saysCard=card.test(t)||(card.test(q)&&/发|卡|重置|correct|reset|sent|ship|card/i.test(t));
  if(saysCard){
    if(/如何|怎么使用|\b(?:faq|how to|how do|documentation|expire[sd]?|reminder to use)\b/i.test(t)&&!sent.test(t))return null;
    if((giving.test(full)||sent.test(full)||chance.test(full))&&!/^(?:can|could|when|why|what|where|how|should)\b/i.test(t))return 'ticket';
    return null;
  }
  if(!reset.test(t)&&!(reset.test(q)&&/all done|completed|已经完成|已完成/i.test(t)))return null;
  if(/\?|？/.test(t)&&!direct.test(t))return null;
  if(/\b(?:no|never|not a|didn't|without a)\s+reset\b|不重置|未重置|没有重置|尚未完成/i.test(t))return null;
  if(/\b(?:will|shall|going to)\b.{0,45}\breset\b|将.{0,20}重置/i.test(t)&&!/已(?:经)?重置|all done|reset landed/i.test(t))return 'plan';
  if(direct.test(t))return 'done';
  if(active.test(t))return 'notice';
  if(plan.test(t))return 'plan';
  return null;
}

function description(p,status){
  const text=p.text;
  const product=labels[p.vendor];
  let scope=product;
  const tiers=['Go','Plus','Pro','Business','Enterprise','Edu','M Plan'].filter(x=>new RegExp('\\b'+x+'\\b','i').test(text));
  if(tiers.length)scope+=' · '+tiers.join('、');
  else if(/everyone|all users|all developers|全(?:球|部)|所有(?:人|用户)/i.test(text))scope+=' 全体用户';
  else scope+='，具体适用范围见原帖';
  let summary;
  if(status==='ticket'){
    const n=(text.match(/(\d{1,2})\s*(?:张|次|reset cards?)/i)||[])[1];
    const amount=n?n+' 张':/\btwo (?:quota )?reset cards?\b|两张/i.test(text)?'两张':/\bone banked reset\b|一次|一张/i.test(text)?'一次':'';
    const label=/banked reset|saved reset/i.test(text)?'可留存的重置机会':'重置卡';
    if(chance.test(text))summary=product+' 宣布重置卡领取活动，符合条件的用户有机会获得额外重置卡。';
    else if(plan.test(text)&&!sent.test(text))summary=product+' 将提供'+amount+label+'。';
    else if(sent.test(text))summary=product+' 宣布发放'+amount+label+'。';
    else summary=product+' 公布了'+label+'的领取消息。';
  }else summary=product+({plan:' 已预告额外的用量重置。',notice:' 宣布开始重置用量，完成情况待确认。',done:' 已确认本轮额外用量重置完成。'})[status];
  const detail=status==='ticket'?'请查看原帖中的领取与使用条件。重置卡与账户直接恢复额度分开统计。':'以发布者列出的产品、时间和套餐范围为准。';
  return {summary,scope,detail};
}
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
export function patch(feed,posts){
  const records=feed.records,history=feed.corrections||[];
  const upsert=[],retract=[];
  const withdrawn=(p,s)=>history.some(c=>same(c.link,p.link)&&(!c.status||s===c.status)&&c.action!=='amend');
  function remove(r,p,reason){
    if(!retract.some(x=>x.link===r.link&&x.status===r.status))retract.push({link:r.link,status:r.status,reason,evidence:p.link});
  }
  const handled=new Set();
  for(const p of posts){
    if(handled.has(p.id))continue;
    handled.add(p.id);
    const status=classify(p);
    if(!status)continue;
    const current=records.filter(r=>same(r.link,p.link));
    const quoted=records.filter(r=>p.via&&same(r.link,p.via)&&r.vendor===p.vendor);
    const old=current.find(r=>r.status===status);
    if(status==='withdraw'){
      for(const row of [...current,...quoted])if(row.status!=='done'||correction.test(p.text))remove(row,p,'发布者已撤回或更正该重置消息。');
      continue;
    }
    if(withdrawn(p,status))continue;
    if(old&&(!old.sourceHash||old.sourceHash===p.sourceHash))continue;
    if(!old&&!current.length&&records.some(r=>r.via&&same(r.via,p.link)&&r.status===status))continue;
    if(!old&&p.author!==accounts[p.vendor][0]&&posts.some(row=>row.via&&same(row.via,p.link)&&classify(row)===status))continue;
    const edit=current.length===1&&current[0].sourceHash&&current[0].sourceHash!==p.sourceHash;
    const reclassified=status==='ticket'&&card.test(p.text+' '+(p.quoted||''));
    if(!old&&current.length){
      if(!edit&&!reclassified&&!correction.test(p.text))continue;
      for(const r of current)remove(r,p,reclassified?'经核对，原帖发布的是重置卡消息。':'原帖已修改，原分类不再适用。');
    }
    if(correction.test(p.text)&&reclassified)for(const r of quoted)if(r.status!=='ticket')remove(r,p,'后续说明澄清本轮为重置卡发放。');
    const group=old?.group||current[0]?.group||quoted[0]?.group||'x'+p.id;
    const item={vendor:p.vendor,status,link:p.link,group,...description(p,status),sourceHash:p.sourceHash};
    if(p.via)item.via=p.via;
    if(old){
      item.reason='原帖内容更新，已重新核对范围和消息分类。';
      item.evidence=p.link;
    }
    upsert.push(item);
  }
  const safe=upsert.filter(r=>!retract.some(c=>c.link===r.link&&c.status===r.status));
  return {base:feed.revision,upsert:safe,retract};
}
