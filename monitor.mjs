import {createPrivateKey,sign} from 'node:crypto';
import {appendFileSync} from 'node:fs';
import {discover,readBatch} from './sources.mjs';
import {patch} from './classify.mjs';

const url=new URL(process.env.RADAR_ORIGIN);
if(url.protocol!=='https:'||!url.hostname.endsWith('.chatgpt.site')||url.port||url.username||url.password)throw Error('Expected the HTTPS origin of the destination Site');
const dry=process.argv.includes('--dry-run');
const key=dry?null:createPrivateKey({key:Buffer.from(process.env.RADAR_SIGNING_KEY,'base64'),type:'pkcs8',format:'der'});
delete process.env.RADAR_SIGNING_KEY;
if(key&&key.asymmetricKeyType!=='ed25519')throw Error('Invalid monitor key type');
function summary(line){
  console.log(line);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,line+'\n\n');
}
async function site(path,data){
  const method=data?'POST':'GET',body=data?JSON.stringify(data):'';
  const headers={'Content-Type':'application/json','Cache-Control':'no-cache'};
  if(path!=='/api/feed'){
    const stamp=String(Date.now());
    const payload=[stamp,method,path,body].join('\n');
    headers['X-Radar-Client']='monitor';
    headers['X-Radar-Time']=stamp;
    headers['X-Radar-Signature']=sign(null,Buffer.from(payload),key).toString('base64url');
  }
  const res=await fetch(url.origin+path,{method,headers,body:body||undefined,redirect:'error',signal:AbortSignal.timeout(14000)});
  if(!res.ok)throw Object.assign(Error('Site '+path+' failed with HTTP '+res.status),{status:res.status});
  return res.json();
}
async function readFeed(){
  const data=await site('/api/feed');
  if(!Number.isSafeInteger(data.revision)||!Array.isArray(data.records)||!Array.isArray(data.corrections))throw Error('Invalid Site feed');
  return data;
}
async function execute(){
  let current=await readFeed();
  if(!dry){
    const health=await site('/api/check');
    if(health.ok!==true)throw Error('Signing check failed');
    summary('Signed read check passed. Current revision '+health.revision+'.');
  }
  const {seen,online,health}=await discover(current);
  console.log('Discovery health',health);
  if(!online)throw Error('All public indexes failed. Existing data retained.');
  const {results,failed}=await readBatch(seen);
  summary('Readable indexes '+online+'/6. Posts verified '+results.length+'/'+seen.length+'.');
  if(failed.length)console.warn('Some public posts could not be read. They will be retried during the next scan.',failed);
  if(seen.length&&!results.length)throw Error('Post verification unavailable. Existing data retained.');
  for(let attempt=0;attempt<2;attempt++){
    const payload=patch(current,results);
    const size=payload.upsert.length+payload.retract.length;
    if(size===0){
      summary(attempt?'Readback confirms the proposed changes are already present.':'No verified changes. No write or notification sent.');
      return;
    }
    if(size>24)throw Error('Review unexpected bulk change before publishing');
    if(dry){
      console.log('Dry run: proposed changes only',JSON.stringify(payload,null,2));
      return;
    }
    let result;
    try{result=await site('/api/update',payload)}
    catch(err){
      if(attempt||err.status&&err.status!==409&&err.status<500)throw err;
      current=await readFeed();
      continue;
    }
    const after=await readFeed();
    const same=(x,y)=>x.link===y.link&&x.status===y.status;
    if(after.revision<result.revision||payload.upsert.some(p=>!after.records.some(r=>same(r,p)&&r.sourceHash===p.sourceHash))||
       payload.retract.some(p=>after.records.some(r=>same(r,p))))throw Error('Published data could not be verified');
    summary('Verified new revision '+after.revision+'. Added or corrected '+payload.upsert.length+', withdrawn '+payload.retract.length+'.');
    for(const p of [...payload.upsert,...payload.retract])summary('- '+p.status+' '+p.link);
    return;
  }
}
await execute();
