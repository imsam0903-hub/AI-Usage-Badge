importScripts('services.js','language.js','insights.js','tracking.js','recovery.js');

const running=new Map(), lookupLocks=new Set(), ownTabs=new Set(), tabRequest=new Map();
const activatedLookupTabs=new Set();
chrome.tabs.onActivated.addListener(({tabId})=>{if(ownTabs.has(tabId)){activatedLookupTabs.add(tabId);chrome.storage.session.remove(ownedStorage(tabId)).catch(()=>{});}});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const recoveryStorage=tabId=>recoveryKey+':'+tabId;
const ownedStorage=tabId=>'usage-owned-v194:'+tabId;
const diagnosticsLimit=80;
let diagnosticsQueue=Promise.resolve();
function logDiagnostic(provider,stage,reason,elapsed=0){
  const task=diagnosticsQueue.catch(()=>{}).then(async()=>{
    const stored=await chrome.storage.session.get(diagnosticKey);
    const events=Array.isArray(stored[diagnosticKey])?stored[diagnosticKey]:[];
    events.push({at:Date.now(),provider,stage,reason:recoveryCode(reason),elapsed:Math.max(0,Math.min(60000,Math.round(elapsed)||0))});
    await chrome.storage.session.set({[diagnosticKey]:events.slice(-diagnosticsLimit)});
  });
  diagnosticsQueue=task;return task.catch(()=>{});
}
function withDeadline(promise,ms){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),ms);})]).finally(()=>clearTimeout(timer));
}
function isLookupRedirect(url,target){
  try{const u=new URL(url),v=new URL(target);return u.origin===v.origin && /^\/(?:auth|login|signin|sign-in|settings)(?:\/|$)/i.test(u.pathname);}catch{return false;}
}
async function closeOwned(tabId,target){
  const current=await chrome.tabs.get(tabId).catch(()=>null);
  // Never close a tab the user activated or navigated elsewhere.
  if(current && !current.active && !activatedLookupTabs.has(tabId) && (current.url===target || current.pendingUrl===target || current.url==='about:blank' && !current.pendingUrl || isLookupRedirect(current.url,target))) await chrome.tabs.remove(tabId).catch(()=>{});
  ownTabs.delete(tabId);activatedLookupTabs.delete(tabId);
  await chrome.storage.session.remove(ownedStorage(tabId)).catch(()=>{});
}
async function recoverOwnedTabs(){
  const all=await chrome.storage.session.get(null);
  for(const [key,entry] of Object.entries(all)){
    if(!key.startsWith('usage-owned-v194:'))continue;
    const tabId=Number(key.split(':').at(-1));
    if(!Number.isInteger(tabId)||ownTabs.has(tabId))continue;
    if(typeof entry?.target==='string') await closeOwned(tabId,entry.target);
  }
}
const startupCleanup=recoverOwnedTabs().catch(()=>{});
chrome.tabs.onUpdated.addListener((tabId,change)=>{
  if(change.status!=='loading'||ownTabs.has(tabId))return;
  tabRequest.delete(tabId);
  chrome.storage.session.remove(recoveryStorage(tabId)).catch(()=>{});
  chrome.action.setBadgeText({tabId,text:''}).catch(()=>{});
  chrome.action.setTitle({tabId,title:'AI Usage Badge'}).catch(()=>{});
});
async function collect(target,tab,provider,stillCurrent){
  const lock=provider.id+':'+tab.windowId;
  if(lookupLocks.has(lock))return {reason:'deferred'};
  lookupLocks.add(lock);
  let id,partial,reason='missingQuota';
  try{
    await startupCleanup;
    if(!stillCurrent())return {reason:'deferred'};
    // Navigate directly to the normal settings page; do not access internal APIs.
    const created=await chrome.tabs.create({url:target,active:false,windowId:tab.windowId});
    id=created.id;ownTabs.add(id);
    if(!activatedLookupTabs.has(id))await chrome.storage.session.set({[ownedStorage(id)]:{target}});
    const end=Date.now()+22000;
    while(Date.now()<end && stillCurrent()){
      await delay(650);
      if(!stillCurrent())return {reason:'deferred'};
      const state=await chrome.tabs.get(id).catch(()=>null);
      if(!state)return {reason:'connection'};
      if(state.active||activatedLookupTabs.has(id))return {reason:'tabActive'};
      const remaining=end-Date.now();if(remaining<=0)break;
      try{
        const response=await withDeadline(chrome.tabs.sendMessage(id,{type:'read-usage'},{frameId:0}),Math.min(1600,remaining));
        const data=sanitizeReading(response);
        if(data){
          partial=data;
          if(data.values.every(Number.isFinite))return {...data,reason:'ok'};
          reason='partial';
        }else if(response?.reason==='wrongPage')reason='wrongPage';
      }catch{if(!partial && reason!=='wrongPage')reason='connection';}
    }
    return partial?{...partial,reason:'partial'}:{reason:reason==='connection'?'timeout':reason};
  }catch{return {reason:id===undefined?'tabCreate':'connection'};}
  finally{
    if(id!==undefined)await closeOwned(id,target);
    lookupLocks.delete(lock);
  }
}
async function lookup(target,tab,provider,stillCurrent){
  if(provider.id==='muse')return {reason:'museRead'};
  // If already on the usage page, read that exact document instead of opening another tab.
  try{
    const current=new URL(tab.url||'');const desired=new URL(target);
    if(current.origin===desired.origin && current.pathname.replace(/\/$/,'')===desired.pathname.replace(/\/$/,'')){
      const end=Date.now()+6500;
      do{
        if(!stillCurrent())return {reason:'deferred'};
        const response=await withDeadline(chrome.tabs.sendMessage(tab.id,{type:'read-usage'},{frameId:0}),1500).catch(()=>null);
        const data=sanitizeReading(response);
        if(data)return {...data,reason:data.values.every(Number.isFinite)?'ok':'partial'};
        await delay(500);
      }while(Date.now()<end);
      return {reason:'missingQuota'};
    }
  }catch{/* the normal page lookup below handles it */}
  return collect(target,tab,provider,stillCurrent);
}
async function readState(tabId,scope){
  const key=recoveryStorage(tabId);
  const state=(await chrome.storage.session.get(key))[key];
  return state?.scope===scope?state:{scope,samples:[null,null],attempted:0,reason:'failed'};
}
async function saveState(tabId,state){await chrome.storage.session.set({[recoveryStorage(tabId)]:state});}
function responseFor(state,fresh=[false,false],reason=state.reason){
  return {samples:mergeSamples(state.samples,null),fresh,reason};
}
async function badgeFromState(tabId,provider,state,fresh,guard){
  const samples=mergeSamples(state.samples,null);
  const values=usageValues(provider.id,samples.map(s=>s?.value));
  const index=Number.isFinite(values[0])?0:1;
  if(!guard())return;
  if(!Number.isFinite(values[index])){
    await chrome.action.setBadgeText({tabId,text:'?'});
    await chrome.action.setBadgeBackgroundColor({tabId,color:'#59636f'});
  }else if(fresh[index])await setUsageBadge(tabId,values[index]);
  else{
    await chrome.action.setBadgeText({tabId,text:Math.round(values[index])+'%'});
    await chrome.action.setBadgeBackgroundColor({tabId,color:'#59636f'});
  }
  if(guard())await chrome.action.setTitle({tabId,title:provider.name+' · '+(fresh[index]?'AI Usage Badge': 'Last reading / 확인 필요')});
}
async function markLatestStale(provider,tabId,scope){
  return enqueueUsage(async()=>{
    const latest=(await chrome.storage.session.get(latestKey))[latestKey]||{};
    const point=latest[provider];
    if(point?.tabId===tabId && point.scope===scope){point.stale=true;await chrome.storage.session.set({[latestKey]:latest});}
  });
}
async function requestUsage(page,sender,msg,provider,scope,profile,guard){
  const tabId=sender.tab.id;
  const key=documentKey(tabId,provider.id,scope,'');
  const visible=msg.type==='visible-usage';
  const start=Date.now();
  // Do not stamp cached values with a new observation time.
  if(!visible && running.has(key))return running.get(key);
  const task=(async()=>{
    let state=await readState(tabId,scope);
    const valid=mergeSamples(state.samples,null);
    if(!visible && !msg.manual){
      const recent=valid.map(s=>!!s && Date.now()-s.time<(msg.force?5000:300000));
      if(state.reason==='ok' && recent.every(Boolean))return responseFor(state,recent,'cache');
      if(Date.now()-state.attempted<(msg.force?5000:30000))return responseFor(state,[false,false],'deferred');
    }
    if(!visible && guard())await badgeFromState(tabId,provider,state,[false,false],guard).catch(()=>{});
    const target=officialUsageUrl(provider.id,page);
    const data=visible?sanitizeReading(msg.data):await lookup(target,sender.tab,provider,guard);
    const clean=sanitizeReading(data);
    const fresh=[0,1].map(i=>Number.isFinite(clean?.values[i]));
    const reason=fresh.some(Boolean)?(provider.id==='muse'||fresh.every(Boolean)?'ok':'partial'):recoveryCode(data?.reason);
    if(!guard())return {reason:'deferred'};
    // Re-read state after asynchronous work to preserve a newer visible result.
    state=await readState(tabId,scope);
    if(clean && state.samples.some(s=>s && s.time>clean.time))return responseFor(state,[false,false],'deferred');
    state={scope,attempted:start,reason,samples:mergeSamples(state.samples,clean)};
    await saveState(tabId,state);
    if(!guard())return {reason:'deferred'};
    await logDiagnostic(provider.id,visible?'visible':'lookup',reason,Date.now()-start);
    if(!guard())return {reason:'deferred'};
    if(clean){await updateUsageInsights(provider.id,clean,profile||scope,sender.tab,scope).catch(()=>logDiagnostic(provider.id,'history-write','failed'));}
    else await markLatestStale(provider.id,tabId,scope).catch(()=>{});
    if(guard())await badgeFromState(tabId,provider,state,fresh,guard).catch(()=>{});
    return responseFor(state,fresh,reason);
  })();
  if(visible)return task;
  running.set(key,task);
  try{return await task;}finally{if(running.get(key)===task)running.delete(key);}
}
// A separate capability for the temporary Muse tab explicitly requested by the dashboard.
const museJobs = new Map();
let museFocusEpoch=0, museActivationEpoch=0;
const museActivationLog=[];
chrome.windows?.onFocusChanged?.addListener(id=>{
  museFocusEpoch++;
  for(const job of museJobs.values()) if(id!==job.windowId){job.abandoned=true;}
});
function releaseMuseTab(id) { museJobs.delete(id); }
function museLoginRedirect(job,url) {
  return url?.startsWith(job.provider.url) &&
    /^(auth|login|sign-in|signin|signup)(?:[/?#]|$)/i.test(url.slice(job.provider.url.length));
}
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  museActivationLog.push({tabId,windowId,at:++museActivationEpoch});
  if(museActivationLog.length>32)museActivationLog.shift();
  for(const job of museJobs.values()){
    if(job.windowId===windowId && tabId!==job.id) {
      if(!(job.restoring&&tabId===job.dashboardId)){job.abandoned=true;}
    }
  }
});
chrome.tabs.onRemoved.addListener(releaseMuseTab);
chrome.tabs.onDetached?.addListener(releaseMuseTab);
chrome.tabs.onMoved?.addListener(releaseMuseTab);
chrome.tabs.onUpdated.addListener((id,change)=>{
  const job = museJobs.get(id);
  if (!job)return;
  if (!job.ready && museLoginRedirect(job,change.url)) {job.login=true;return;}
  if (change.pinned || (change.url && change.url!==job.provider.url && (job.ready||change.url!=='about:blank')) ||
      (job.ready && change.status==='loading')) {job.abandoned=true;releaseMuseTab(id);}
});
chrome.permissions.onRemoved.addListener(change=>{
  for (const job of museJobs.values()) {
    if (change.origins?.includes(originPattern(job.provider))) job.cancelled = true;
  }
});
async function ownedMuseTab(job) {
  if (museJobs.get(job.id) !== job || job.abandoned) return null;
  const tab = await chrome.tabs.get(job.id).catch(()=>null);
  if (museLoginRedirect(job,tab?.pendingUrl || tab?.url)) job.login = true;
  if (museJobs.get(job.id) !== job || job.abandoned || !tab || !tab.active || tab.incognito || tab.pinned ||
      tab.windowId!==job.windowId || (tab.pendingUrl&&tab.pendingUrl!==job.provider.url&&!museLoginRedirect(job,tab.pendingUrl)) ||
      (tab.url&&tab.url!==job.provider.url&&tab.url!=='about:blank'&&!museLoginRedirect(job,tab.url))) {
    releaseMuseTab(job.id);
    return null;
  }
  return tab;
}
async function museForegroundOwned(job){
  if(job.abandoned || museFocusEpoch!==job.focusEpoch)return false;
  const win=await chrome.windows.get(job.windowId).catch(()=>null);
  const prev=await chrome.tabs.get(job.dashboardId).catch(()=>null);
  return !!win?.focused&&!win.incognito&&!!prev&&!prev.incognito&&prev.windowId===job.windowId &&
    prev.url===chrome.runtime.getURL('dashboard.html')&&museJobs.get(job.id)===job&&!job.abandoned&&museFocusEpoch===job.focusEpoch;
}
async function returnMuseDashboard(job){
  if(!await museForegroundOwned(job))return false;
  const tab=await ownedMuseTab(job);
  if(!tab||!await museForegroundOwned(job))return false;
  job.restoring=true;
  await chrome.tabs.update(job.dashboardId,{active:true});
  const prev=await chrome.tabs.get(job.dashboardId).catch(()=>null);
  const current=await chrome.tabs.get(job.id).catch(()=>null);
  const win=await chrome.windows.get(job.windowId).catch(()=>null);
  if(!prev?.active||!win?.focused||job.abandoned||museFocusEpoch!==job.focusEpoch)return false;
  if(current&&!current.active&&!current.incognito&&!current.pinned&&current.windowId===job.windowId&&
      (current.url===job.provider.url||current.pendingUrl===job.provider.url||museLoginRedirect(job,current.url)||museLoginRedirect(job,current.pendingUrl)) &&
      museJobs.get(job.id)===job)await chrome.tabs.remove(job.id);
  return true;
}
async function authorizedMuseRead(job) {
  if (!job || job.cancelled || !job.ready || Date.now() >= job.end ||
      !(await safeConfig(job.provider)).enabled || !await museForegroundOwned(job)) return false;
  const tab = await ownedMuseTab(job);
  return !job.cancelled && tab?.url === job.provider.url && !tab.pendingUrl && Date.now() < job.end && await museForegroundOwned(job);
}
async function refreshMuse(provider, sender, msg) {
  const fail = reason => ({ok:false,reason});
  const dashboardId = sender.tab?.id ?? msg.dashboardId;
  const start = msg.clickedAt;
  if (msg.manual !== true || !Number.isFinite(start) || start > Date.now() ||
      Date.now()-start > 2000 || sender.tab?.incognito || !Number.isInteger(dashboardId) ||
      lookupLocks.has('muse')) return fail('museDeferred');
  lookupLocks.add('muse');
  let job;
  try {
    const dashboard = await chrome.tabs.get(dashboardId);
    const windowId = dashboard.windowId;
    const win = await chrome.windows.get(windowId);
    if (!win.focused || win.incognito || dashboard.incognito || !dashboard.active) return fail('museDeferred');
    const previousAt = await enqueueUsage(async () => {
      const latest = (await chrome.storage.session.get(latestKey))[latestKey];
      if (latest?.muse && latest.muse.at <= start) {
        latest.muse.stale = true;
        await chrome.storage.session.set({[latestKey]:latest});
      }
      return latest?.muse?.at || 0;
    });
    if (!(await safeConfig(provider)).enabled) return fail('permissionNeeded');
    if (Date.now()-start > 3000) return fail('timeout');
    const focusEpoch=museFocusEpoch,activationEpoch=museActivationEpoch;
    if(!(await chrome.tabs.get(dashboardId)).active||!(await chrome.windows.get(windowId)).focused)return fail('museDeferred');
    const created=await chrome.tabs.create({windowId,url:provider.url,active:true}).catch(()=>null);
    if(!Number.isInteger(created?.id)||!created.active||created.incognito||created.windowId!==windowId)return fail('tabCreate');
    job={id:created.id,windowId,dashboardId,provider,nonce:crypto.randomUUID(),end:start+30000,focusEpoch,
      abandoned:museFocusEpoch!==focusEpoch || museActivationLog.some(e=>e.at>activationEpoch&&e.windowId===windowId&&e.tabId!==created.id)};
    museJobs.set(job.id,job);
    while (Date.now() < job.end-3000) {
      const tab = await ownedMuseTab(job);
      if (!tab || !await museForegroundOwned(job)) return fail(job.login?'museLogin':'museDeferred');
      if(job.login)return fail('museLogin');
      if (job.cancelled || !(await safeConfig(provider)).enabled) return fail('permissionNeeded');
      if (tab.url === provider.url && !tab.pendingUrl && tab.status === 'complete') {
        job.ready = true;
        const sent = Date.now();
        let result;
        try {
          result = await withDeadline(chrome.tabs.sendMessage(job.id,
            {type:'background-muse-read',nonce:job.nonce,deadline:job.end,foregroundRead:true},{frameId:0}),job.end-sent);
        } catch (error) {
          if (error.message === 'timeout') return fail('timeout');
          if (!/receiving end does not exist/i.test(error.message)) return fail('connection');
        }
        if (job.login) return fail('museLogin');
        if (job.cancelled || !(await safeConfig(provider)).enabled) return fail('permissionNeeded');
        if (result) {
          if (result.nonce !== job.nonce) return fail('failed');
          if(result.userInterrupted){job.abandoned=true;return fail('museDeferred');}
          if (result.reason) return fail(recoveryCode(result.reason));
          const data = sanitizeReading(result.data);
          const reset = result.data?.resetAt?.[1];
          if (!Number.isFinite(data?.values[1]) || data.values[0] !== null ||
              !(result.data.time > previousAt && result.data.time >= sent && result.data.time <= Date.now()) ||
              data.time !== result.data.time || (Number.isFinite(reset) && reset <= Date.now())) return fail('museUsageMissing');
          if (!await authorizedMuseRead(job)) return fail(job.cancelled?'permissionNeeded':'museDeferred');
          await updateUsageInsights('muse',data,job.nonce,tab,job.nonce);
          const point = (await chrome.storage.session.get(latestKey))[latestKey]?.muse;
          if (!point || point.stale || point.scope !== job.nonce || point.at !== data.time ||
              point.used?.[1] !== data.values[1]) return fail('failed');
          return {ok:true,reason:'ok',at:point.at,weekly:point.used[1]};
        }
      }
      await delay(300);
    }
    return fail('timeout');
  } finally {
    let returned=true;
    if(job){
      // A trusted user interaction or a different active tab/window transfers ownership.
      returned=!job.abandoned&&await returnMuseDashboard(job).catch(()=>false);
      releaseMuseTab(job.id);
    }
    lookupLocks.delete('muse');
    if(!returned)return fail('museDeferred');
  }
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.type==='authorize-muse-read'){
    const job=museJobs.get(sender.tab?.id);
    if(!job || sender.id!==chrome.runtime.id || sender.tab.incognito || sender.frameId!==0 ||
        sender.url!==job.provider.url || msg.nonce!==job.nonce){reply(false);return;}
    authorizedMuseRead(job).then(reply,()=>reply(false));return true;
  }
  if(msg?.type==='usage-config'){
    const provider=trustedProvider(sender);if(!provider)return;
    safeConfig(provider).then(config=>{if(ownTabs.has(sender.tab.id)||museJobs.has(sender.tab.id))config.enabled=false;reply(config);},()=>reply({error:'connection'}));return true;
  }
  if(msg?.type==='restore-usage-history' && sender.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('dashboard.html')){
    restoreUsageHistory(msg.backup).then(reply,()=>reply({ok:false}));return true;
  }
  if(msg?.type==='clear-usage-history' && sender.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('dashboard.html')){
    enqueueUsage(async()=>{
      tabRequest.clear();
      for(const job of museJobs.values())job.cancelled=true;
      await chrome.storage.local.remove([historyKey,saltKey,alertKey]);
      const session=await chrome.storage.session.get(null);
      await chrome.storage.session.remove([latestKey,diagnosticKey,...Object.keys(session).filter(k=>k.startsWith(recoveryKey+':'))]);
      salt=crypto.randomUUID();
      for(const tabId of knownUsageTabs.keys())await chrome.tabs.sendMessage(tabId,{type:'usage-history-cleared'},{frameId:0}).catch(()=>{});
    }).then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
  }
  if(msg?.type==='dashboard-refresh' && sender.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('dashboard.html')){
    (async()=>{
      await secureReady;
      const provider=builtInServices.find(p=>p.id===msg.providerId);
      if(!provider)return {ok:false,reason:'failed'};
      if(provider.id==='muse'){
        if(!await chrome.permissions.contains({origins:[originPattern(provider)]}))return {ok:false,reason:'permissionNeeded'};
        if(!(await safeConfig(provider)).enabled)return {ok:false,reason:'disabled'};
        return refreshMuse(provider,sender,msg);
      }
      const config=await safeConfig(provider);
      if(!config.enabled)return {ok:false,reason:'disabled'};
      const tabs=await chrome.tabs.query({url:[originPattern(provider)]}).catch(()=>[]);
      const openTabs=tabs.filter(t=>!t.incognito && !ownTabs.has(t.id) && Number.isInteger(t.id));
      for(const tab of openTabs){
        const res=await withDeadline(chrome.tabs.sendMessage(tab.id,{type:'trigger-usage-refresh'},{frameId:0}),1200).catch(()=>null);
        if(res?.ok)return {ok:true,reason:'requested'};
      }
      const targetTab=sender.tab || (await chrome.tabs.query({active:true,currentWindow:true}))[0];
      if(!targetTab)return {ok:false,reason:'tabCreate'};
      const start=Date.now();
      const data=await collect(officialUsageUrl(provider.id,new URL(provider.url)),targetTab,provider,()=>true);
      const clean=sanitizeReading(data);
      const reason=clean?(clean.values.every(Number.isFinite)?'ok':'partial'):recoveryCode(data?.reason);
      await logDiagnostic(provider.id,'lookup',reason,Date.now()-start);
      if(clean){
        const scope=crypto.randomUUID();
        await updateUsageInsights(provider.id,clean,scope,targetTab,scope).catch(()=>logDiagnostic(provider.id,'history-write','failed'));
        return {ok:true,reason};
      }
      return {ok:false,reason};
    })().then(reply,()=>reply({ok:false,reason:'connection'}));return true;
  }
  if(!['auto-usage','visible-usage','clear-usage-badge','usage-client-error'].includes(msg?.type))return;
  const provider=trustedProvider(sender);if(!provider)return;
  const tabId=sender.tab.id;
  if(ownTabs.has(tabId)||museJobs.has(tabId)){reply({reason:'deferred'});return;}
  if(msg.type==='clear-usage-badge'){
    tabRequest.delete(tabId);
    Promise.all([chrome.storage.session.remove(recoveryStorage(tabId)),setUsageBadge(tabId,null)]).then(()=>reply({}),()=>reply({}));return true;
  }
  if(msg.type==='usage-client-error'){
    (async()=>{await logDiagnostic(provider.id,'client',msg.reason);const scope=recoveryScope(msg);if(scope&&tabRequest.get(tabId)?.scope===scope){await markLatestStale(provider.id,tabId,scope);const state=await readState(tabId,scope);await badgeFromState(tabId,provider,state,[false,false],()=>tabRequest.get(tabId)?.scope===scope);}})().then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
  }
  const scope=recoveryScope(msg),profile=recoveryProfile(msg);if(!scope){reply({reason:'failed'});return;}
  // Same document may join one job. A new document invalidates the previous job.
  let request=tabRequest.get(tabId);
  if(!request||request.scope!==scope){request={scope};tabRequest.set(tabId,request);}
  const guard=()=>tabRequest.get(tabId)===request;
  (async()=>{
    await secureReady;
    const config=await safeConfig(provider);
    if(!config.enabled||!guard())return {reason:'disabled'};
    const result=await requestUsage(new URL(sender.url),sender,msg,provider,scope,profile,guard);
    if(!guard()||!(await safeConfig(provider)).enabled)return {reason:'disabled'};
    return result;
  })().then(reply,()=>reply({reason:'connection'}));return true;
});
importScripts('security.js');
