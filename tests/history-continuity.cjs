const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const crypto=require('node:crypto').webcrypto;
function area(seed={}){const data=structuredClone(seed);return {async get(){return structuredClone(data)},async set(part){Object.assign(data,structuredClone(part))}}}
const event={addListener(){}};
const local=area({'usage-insight-preferences':{history:true,singleAccountHistory:{muse:true,claude:true}}});
function boot(storage=local){
 const session=area();
 const chrome={storage:{local:storage,session,onChanged:event},alarms:{onAlarm:event},runtime:{onStartup:event,onInstalled:event},permissions:{onAdded:event,onRemoved:event}};
 const ctx=vm.createContext({chrome,crypto,TextEncoder,console});
 for(const f of ['services','insights','tracking'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),ctx);
 return ctx;
}
(async()=>{
 const key='usage-insight-history',saltKey='usage-insight-salt',now=Date.now(),reset=now+3600000;
 const providers=['chatgpt','gemini','muse','claude'];
 let ctx=boot();
 function record(ctx,service,at,used,scope,known=false){
  const values=service==='chatgpt'?[100-used,100-used]:service==='muse'?[null,used]:[used,used];
  return ctx.updateUsageInsights(service,{time:at,values,resets:[null,null],resetAt:[reset,reset]},known?'stable-account':scope,{id:11},scope);
 }
 for(const service of providers)await record(ctx,service,now-600000,10,'before-reload',service==='chatgpt'||service==='gemini');
 const first=await local.get();
 assert.equal(Object.keys(first[key]).length,4);
 ctx=boot(); // new worker, empty session, same local storage and new document scopes.
 for(const service of providers)await record(ctx,service,now,15,'after-reload',service==='chatgpt'||service==='gemini');
 const second=await local.get();
 assert.equal(first[saltKey],second[saltKey]);
 for(const service of providers){
  const list=second[key][service]; assert.equal(list.length,2);
  assert.equal(list[0].group,list[1].group);
  const pattern=ctx.usagePatterns(list,now,service==='muse'?1:0);
  assert.equal(pattern.hours.reduce((a,b)=>a+b,0),5);
 }
 // Unknown accounts are separate unless explicit single-account continuity is enabled.
 await local.set({'usage-insight-preferences':{history:true}});
 await record(ctx,'muse',now+1,90,'new-unknown-A');
 await record(ctx,'muse',now+2,30,'new-unknown-B');
 const separate=(await local.get())[key].muse;
 assert.equal(separate.length,4);
 assert.equal(new Set(separate.map(p=>p.group)).size,3);
 assert.equal(ctx.usagePatterns(separate,now+2,1).hours.reduce((a,b)=>a+b,0),5);
 // Multiple groups interleaved: count only within group, never between groups.
 const interleaved=[{at:now-600000,group:'A',used:[10,null],resetAt:[reset,null]},
  {at:now-300000,group:'B',used:[80,null],resetAt:[reset,null]},
  {at:now,group:'A',used:[15,null],resetAt:[reset,null]}];
 assert.equal(ctx.usagePatterns(interleaved,now).hours.reduce((a,b)=>a+b,0),5);
 // Restore onto a new installation ID: all groups and salt preserved, duplicate restore idempotent.
 const source=await local.get();
 const backup={schema:1,salt:source[saltKey],history:source[key]};
 const fresh=area({'usage-insight-preferences':{history:true,singleAccountHistory:{muse:true,claude:true}}});
 const restoredCtx=boot(fresh);
 let result=await restoredCtx.restoreUsageHistory(backup,now+3);
 assert.equal(result.imported,10);
 assert.equal((await fresh.get())[saltKey],source[saltKey]);
 assert.deepEqual((await fresh.get())[key],source[key]);
 assert.equal((await restoredCtx.restoreUsageHistory(backup,now+3)).imported,0);
 const before=await fresh.get();
 await assert.rejects(()=>restoredCtx.restoreUsageHistory({schema:1,history:{muse:[{...separate[0],used:[101,null]}]}},now+3));
 assert.deepEqual(await fresh.get(),before);
 await assert.rejects(()=>restoredCtx.restoreUsageHistory({schema:1,history:{custom:[separate[0]]}},now+3));
 assert.deepEqual(await fresh.get(),before);
 // A failed reading produces no synthetic history.
 await restoredCtx.updateUsageInsights('muse',{time:now+4,values:[null,null]},'s',{id:11},'s');
 assert.deepEqual(await fresh.get(),before);
 // Verify actual dashboard entry uses all retained observations, but forecast uses current group only.
 const ui=fs.readFileSync(path.join(__dirname,'../dashboard.js'),'utf8');
 assert.match(ui,/drawPatterns\(history, now\)/);
 assert.match(ui,/history\.filter\(sample => sample\.group === point\.group\)/);
 console.log('4-provider reload continuity, opt-in account isolation, interleaved groups, verified restore/dedupe, failure retention and dashboard scope PASS');
})().catch(e=>{console.error(e);process.exitCode=1});

