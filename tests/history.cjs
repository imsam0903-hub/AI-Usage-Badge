const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
function area(){
  const data={};
  return {async get(){return structuredClone(data);},async set(update){Object.assign(data,structuredClone(update));}};
}
const local=area(),session=area(),event={addListener(){}};
const chrome={storage:{local,session,onChanged:event},alarms:{onAlarm:event},runtime:{onStartup:event,onInstalled:event},permissions:{onAdded:event,onRemoved:event}};
const ctx=vm.createContext({chrome,crypto:require('node:crypto').webcrypto,TextEncoder,console});
for(const f of ['services','insights','tracking'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f+'.js'),'utf8'),ctx);
(async()=>{
  const now=Date.now(), key='usage-insight-history';
  const record=(age,remaining,profile='profile',scope='document')=>ctx.updateUsageInsights('chatgpt',{time:now-age,values:[remaining,94]},profile,{id:1},scope);
  await record(600000,70);
  assert.equal((await local.get())[key],undefined);
  await local.set({'usage-insight-preferences':{history:true}});
  await Promise.all([record(0,63),record(600000,69),record(0,63)]);
  let list=(await local.get())[key].chatgpt;
  assert.deepEqual(list.map(p=>p.used[0]),[31,37]);
  assert.equal((await session.get())['usage-insight-latest'].chatgpt.used[0],37);
  await record(0,77,'other-document','other-document');
  list=(await local.get())[key].chatgpt;
  assert.equal(new Set(list.map(p=>p.group)).size,2);
  assert.equal(list.at(-1).documentOnly,true);
  console.log('history opt-in, delayed observations, deduplication, isolated document groups OK');
})().catch(e=>{console.error(e);process.exitCode=1;});
