import {createHash} from 'node:crypto';

export const accounts = {
  Codex:['thsottiaux','OpenAI','OpenAIDevs'],
  Gemini:['_mohansolo','kevinhou22','antigravity','GoogleAI','GoogleDeepMind'],
  MiniMax:['Ronny_MiniMax','MiniMax_Code','xing_zhu7','MiniMax__AI']
};
const users = Object.entries(accounts).flatMap(([vendor,list])=>list.map(author=>({author,vendor})));
export const indexes = {
  Codex:'https://nextreset.org/api/v1/events.json',
  Antigravity:'https://nextreset.org/api/v1/antigravity/events.json',
  MiniMax:'https://ai-reset.sinyu1012.cn/zh/minimax/',
  Gemini:'https://ai-reset.sinyu1012.cn/zh/antigravity/',
  Retro:'https://retroaitracker.com/resets/rss.xml',
  ResetNow:'https://resetnow.ai/agent/index.json'
};
export const profiles=Object.values(accounts).map(([lead])=>lead);
export function parse(url){
  const match=String(url).match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,20})\/status\/([1-9]\d{16,19})(?:[?#/].*)?$/i);
  if(!match)return;
  const known=users.find(u=>u.author.toLowerCase()===match[1].toLowerCase());
  if(!known)return;
  const id=match[2],ms=Number((BigInt(id)>>22n)+1288834974657n);
  if(ms<Date.UTC(2022,0)||ms>Date.now()+60000)return;
  return {...known,id,ms,link:'https://x.com/'+known.author+'/status/'+id};
}
export function extract(text,withRelative=false){
  const flat=text.replaceAll('\\/','/').replaceAll('\\u002F','/');
  const refs=flat.match(/https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w{1,20}\/status\/\d{17,20}/gi)||[];
  if(withRelative){
    for(const m of flat.matchAll(/href=["'](\/\w{1,20}\/status\/\d{17,20})/gi))refs.push('https://x.com'+m[1]);
  }
  return refs.map(parse).filter(Boolean);
}
async function get(url){
  const r=await fetch(url,{headers:{accept:'*/*','user-agent':'ResetRadarMonitor/1.0 (+https://github.com/animagus32/reset-radar-monitor)'},signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);
  const text=await r.text();
  if(!text.length||text.length>8000000)throw Error('Unexpected response size');
  return text;
}
export async function discover(feed,days=10){
  const start=Date.now()-days*86400000, refs=new Map(), health={};
  function add(post){if(post && post.ms>=start)refs.set(post.id,post)}
  for(const item of feed.records){add(parse(item.link));if(item.via)add(parse(item.via))}
  const queries=Object.entries(indexes).map(([label,url])=>({label,url}));
  for(const handle of profiles){
    queries.push({label:'profile-'+handle,url:'https://syndication.twitter.com/srv/timeline-profile/screen-name/'+handle,profile:true});
    queries.push({label:'posts-'+handle,url:'https://x.com/'+handle+'/with_replies',profile:true});
  }
  await Promise.all(queries.map(async ({label,url,profile})=>{
    try{
      const html=await get(url);
      const links=extract(html,profile);
      const recent=links.filter(p=>p.ms>=start);
      health[label]=!links.length?'no readable links':(recent.length+' recent');
      if(profile&&links.length&&!recent.length)health[label]='stale';
      recent.forEach(add);
    }catch{health[label]='unavailable'}
  }));
  const online=Object.keys(indexes).filter(k=>/^\d+ recent/.test(health[k])).length;
  const seen=[...refs.values()].sort((a,b)=>b.ms-a.ms);
  return {seen,health,online};
}
function normalize(post,raw,alternate=false){
  const user=alternate?raw.user_screen_name:raw.author?.screen_name;
  const id=String(alternate?raw.tweetID:raw.id);
  if(user?.toLowerCase()!==post.author.toLowerCase()||id!==post.id||!raw.text?.trim())throw Error('Post identity mismatch');
  const quote=alternate?raw.qrt:raw.quote;
  const qref=parse(quote?.url||quote?.tweetURL);
  const text=raw.text.trim().replace(/\s+/g,' ').slice(0,5000);
  const quoted=qref&&qref.vendor===post.vendor?String(quote?.text??'').trim().replace(/\s+/g,' ').slice(0,3000):'';
  const sourceHash=createHash('sha256').update(text+'\n'+quoted).digest('hex');
  return {...post,text,quoted,via:quoted?qref.link:undefined,sourceHash};
}
export async function readPost(post){
  for(const host of ['api.fxtwitter.com','api.vxtwitter.com']){
    try{
      const raw=JSON.parse(await get('https://'+host+'/'+post.author+'/status/'+post.id));
      return normalize(post,raw.tweet??raw,!raw.tweet);
    }catch{/* The second mirror is independent of the first. */}
  }
}
export async function readBatch(seen){
  const results=[],failed=[],q=seen.slice(0,50);
  await Promise.all(Array.from({length:4},async()=>{
    while(q.length){
      const ref=q.shift(),post=await readPost(ref);
      if(post)results.push(post);else failed.push(ref.id);
    }
  }));
  return {results:results.sort((a,b)=>a.ms-b.ms),failed};
}
