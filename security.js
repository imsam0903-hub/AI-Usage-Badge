// Local-only privilege boundary for MV3. No remote executable code.
const secureReady = Promise.all([
  chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}),
  chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
]);
secureReady.catch(()=>{});
const registeredFiles = ['services.js','language.js','reader.js','connection.js','badge-placement.js','badge.js'];
const originPattern = p => new URL(p.url).origin+'/*';
let permissionQueue = Promise.resolve();
const knownUsageTabs = new Map();
function reconcilePermissions(){
  const task = permissionQueue.catch(()=>{}).then(async()=>{
    await secureReady;
    const stored=await chrome.storage.local.get(builtInServices.map(p=>serviceKey(p.id)));
    const registered=await chrome.scripting.getRegisteredContentScripts();
    for(const provider of builtInServices){
      const id='usage-'+provider.id, matches=[originPattern(provider)];
      const wanted=isServiceEnabled(stored[serviceKey(provider.id)],provider) && await chrome.permissions.contains({origins:matches});
      const exists=registered.some(s=>s.id===id);
      if(wanted && !exists) await chrome.scripting.registerContentScripts([{id,matches,js:registeredFiles,runAt:'document_idle',persistAcrossSessions:true,allFrames:false}]);
      if(!wanted && exists) await chrome.scripting.unregisterContentScripts({ids:[id]});
      // New grants apply to future navigations; existing tabs should reload.
    }
  });
  permissionQueue=task;
  return task;
}
function trustedProvider(sender){
  if(sender?.id!==chrome.runtime.id || !Number.isInteger(sender.tab?.id) || sender.frameId!==0 || sender.tab.incognito) return null;
  try {const u=new URL(sender.url);const p=u.protocol==='https:' ? providerFor(u.origin) : null; if(p && !ownTabs.has(sender.tab.id)) knownUsageTabs.set(sender.tab.id,p.id);return p;}catch{return null;}
}
async function safeConfig(provider){
  await secureReady;
  const k=serviceKey(provider.id), stored=await chrome.storage.local.get([k,preferenceKey]);
  const p=stored[preferenceKey]||{};
  return {enabled:isServiceEnabled(stored[k],provider)&&await chrome.permissions.contains({origins:[originPattern(provider)]}),appearance:{language:usageLanguage(p.language),theme:['system','light','dark'].includes(p.theme)?p.theme:'system'}};
}
function sanitizeReading(data){
  if(!data || typeof data!=='object' || !Array.isArray(data.values) || data.values.length!==2) return null;
  const now=Date.now();
  const values=data.values.map(v=>Number.isFinite(v)&&v>=0&&v<=100 ? v:null);
  if(!values.some(Number.isFinite)) return null;
  const time=Number.isFinite(data.time)&&data.time>=now-600000&&data.time<=now+30000 ? data.time:now;
  return {values,time,resets:[0,1].map(i=>typeof data.resets?.[i]==='string'?data.resets[i].replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,100):null),resetAt:[0,1].map(i=>Number.isFinite(data.resetAt?.[i])&&data.resetAt[i]>=time&&data.resetAt[i]<=time+8*86400000?data.resetAt[i]:null)};
}
async function broadcastConfig(){
  for(const p of builtInServices){
    const config=await safeConfig(p);
    const tabs=await chrome.tabs.query({url:[originPattern(p)]}).catch(()=>[]);
    const ids=new Set([...tabs.filter(t=>!t.incognito).map(t=>t.id),...[...knownUsageTabs].filter(([,id])=>id===p.id).map(([tabId])=>tabId)]);
    for(const tabId of ids) if(!ownTabs.has(tabId)) chrome.tabs.sendMessage(tabId,{type:'usage-config-changed',config},{frameId:0}).catch(()=>{});
  }
}
function updateSecurity(){reconcilePermissions().then(broadcastConfig).catch(()=>{});}
chrome.runtime.onInstalled.addListener(updateSecurity);
chrome.runtime.onStartup.addListener(updateSecurity);
chrome.permissions.onAdded.addListener(updateSecurity);
chrome.permissions.onRemoved.addListener(change=>{
  for(const [tabId,id] of knownUsageTabs){const provider=builtInServices.find(p=>p.id===id);if(provider && change.origins?.includes(originPattern(provider))){tabRequest.delete(tabId);chrome.storage.session.remove(recoveryStorage(tabId)).catch(()=>{});setUsageBadge(tabId,null).catch(()=>{});}}
  updateSecurity();
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  for(const [tabId,id] of knownUsageTabs){
    const provider=builtInServices.find(p=>p.id===id);
    if(provider && changes[serviceKey(id)] && !isServiceEnabled(changes[serviceKey(id)].newValue,provider)){
      tabRequest.delete(tabId);chrome.storage.session.remove(recoveryStorage(tabId)).catch(()=>{});setUsageBadge(tabId,null).catch(()=>{});
    }
  }
  if(Object.keys(changes).some(k=>k===preferenceKey||builtInServices.some(p=>serviceKey(p.id)===k)))updateSecurity();
});
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.status==='loading' && !ownTabs.has(tabId)) knownUsageTabs.delete(tabId);});
chrome.tabs.onRemoved.addListener(tabId=>{tabRequest.delete(tabId);ownTabs.delete(tabId);knownUsageTabs.delete(tabId);chrome.storage.session.remove([recoveryStorage(tabId),ownedStorage(tabId)]).catch(()=>{});});
updateSecurity();
