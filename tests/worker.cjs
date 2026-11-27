const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2]||path.join(__dirname,'..');
const event=()=>({addListener(){}}), area={async get(){return {};},async setAccessLevel(){},async set(){},async remove(){}};
let grant=true, receiver=false;
const registered=new Map([['usage-chatgpt',{id:'usage-chatgpt',js:['services.js','badge.js']}]]);
const injections=[];
const chrome={storage:{local:area,session:area,onChanged:event()},permissions:{onAdded:event(),onRemoved:event(),async contains({origins}){return grant && origins?.[0]==='https://chatgpt.com/*';}},alarms:{onAlarm:event()},
runtime:{id:'test',onStartup:event(),onInstalled:event(),onMessage:event()},tabs:{onActivated:event(),onRemoved:event(),onUpdated:event(),async query({url}){return url[0].includes('chatgpt.com')?[{id:1,status:'complete'},{id:2,status:'loading'},{id:3,status:'complete',incognito:true}]:[];},async sendMessage(){if(!receiver)throw Error('Receiving end does not exist');return {ok:true};}},
scripting:{async getRegisteredContentScripts(){return [...registered.values()];},async registerContentScripts(list){list.forEach(s=>registered.set(s.id,s));},async updateContentScripts(list){list.forEach(s=>registered.set(s.id,s));},async unregisterContentScripts({ids}){ids.forEach(id=>registered.delete(id));},async executeScript(s){injections.push(s);receiver=true;}}};
const ctx=vm.createContext({chrome,URL,crypto:require('node:crypto').webcrypto,console,setTimeout,clearTimeout,importScripts:(...files)=>files.forEach(run)});
function run(file){vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),ctx,{filename:file});}
(async()=>{
 run('background.js');await new Promise(r=>setImmediate(r));
 assert.equal(registered.get('usage-chatgpt').js.join(','),'badge-entry.js');
 assert.deepEqual(injections.map(i=>i.target.tabId),[1]);
 await ctx.broadcastConfig();assert.equal(injections.length,1);
 grant=false;receiver=false;await ctx.reconcilePermissions();await ctx.broadcastConfig();assert.equal(registered.size,0);assert.equal(injections.length,1);
 console.log('worker startup, migration, open tab, existing receiver, loading/private tab exclusion, revoke OK');
})().catch(e=>{console.error(e);process.exitCode=1;});
