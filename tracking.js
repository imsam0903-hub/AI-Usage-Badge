const alertKey = 'usage-insight-alerts';
const saltKey = 'usage-insight-salt';
let salt = crypto.randomUUID();
let writes = Promise.resolve();

function enqueueUsage(task) {
  const next = writes.then(task);
  writes = next.catch(console.error);
  return next;
}

async function accountGroup(service, profile, tab, track, confirmedSingle = false) {
  if (track) {
    const saved = (await chrome.storage.local.get(saltKey))[saltKey];
    if (saved) salt = saved;
    else await chrome.storage.local.set({[saltKey]:salt});
  }
  const identity = confirmedSingle ? 'single-account-confirmed:v1' : (typeof profile === 'string' && profile.trim() ? profile.slice(0,512) : 'tab:' + tab.id);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt + '|' + service + '|' + identity));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}

async function setUsageBadge(tabId, value) {
  const text = Number.isFinite(value) ? Math.round(value)+'%' : '';
  await chrome.action.setBadgeText({tabId,text});
  if (text) await chrome.action.setBadgeBackgroundColor({tabId,color:value >= 90 ? '#a43330' : value >= 75 ? '#825505' : '#353535'});
}

async function updateUsageInsights(service, data, profile, tab, scope) {
  const used = usageValues(service, data?.values);
  if (!used.some(Number.isFinite)) return;
  if (tab.incognito) return;
  return enqueueUsage(async () => {
    const options = (await chrome.storage.local.get(preferenceKey))[preferenceKey] || {};
    const track = options.history === true;
    if (!Number.isInteger(tab.id)) return;
    const confirmedSingle = track && profile === scope && options.singleAccountHistory?.[service] === true;
    const group = await accountGroup(service, profile, tab, track, confirmedSingle);
    const at = Number.isFinite(data.time) ? data.time : Date.now();
    const point = {
      at, group, used, documentOnly:profile === scope && !confirmedSingle,
      accountUnverified:profile === scope, confirmedSingle,
      resets:[0,1].map(i => typeof data.resets?.[i] === 'string' ? data.resets[i].slice(0,100) : null),
      resetAt:[0,1].map(i => Number.isFinite(data.resetAt?.[i]) && data.resetAt[i] >= at && data.resetAt[i] < at + 8*dayMs ? data.resetAt[i] : null)
    };
    const latest = (await chrome.storage.session.get(latestKey))[latestKey] || {};
    if (!(latest[service]?.at > at)) {
      latest[service] = {...point,tabId:tab.id,scope,stale:false};
      await chrome.storage.session.set({[latestKey]:latest});
    }
    if (track) {
      const history = (await chrome.storage.local.get(historyKey))[historyKey] || {};
      const list = (history[service] || []).filter(p => p.at >= at - historyRetention);
      if (!list.some(p => p.at === at && p.group === group)) list.push(point);
      history[service] = list.sort((a,b)=>a.at-b.at).slice(-6000);
      await chrome.storage.local.set({[historyKey]:history});
    }
    await sendUsageAlerts();
  });
}

// Backups remain on this device unless the user explicitly moves the downloaded file.
// The salt is a random local identifier; no raw account identifiers are exported.
async function restoreUsageHistory(payload, now = Date.now()) {
  if (!payload || payload.schema !== 1 || !payload.history || typeof payload.history !== 'object' || Array.isArray(payload.history)) throw Error('invalid backup');
  if (payload.salt != null && (typeof payload.salt !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.salt))) throw Error('invalid salt');
  const allowed = new Set(builtInServices.map(p=>p.id));
  const incoming = {};
  for (const [service, list] of Object.entries(payload.history)) {
    if (!allowed.has(service) || !Array.isArray(list) || list.length > 6000) throw Error('invalid provider');
    incoming[service] = list.map(p => {
      if (!p || !Number.isFinite(p.at) || p.at <= 0 || p.at > now + 5*60000 ||
          typeof p.group !== 'string' || !/^[0-9a-f]{64}$/i.test(p.group) ||
          !Array.isArray(p.used) || p.used.length !== 2 ||
          !p.used.some(Number.isFinite) ||
          p.used.some(v=>v!==null && (!Number.isFinite(v) || v<0 || v>100)) ||
          !Array.isArray(p.resetAt) || p.resetAt.length !== 2 ||
          p.resetAt.some(v=>v!==null && (!Number.isFinite(v) || v<p.at || v>p.at+8*dayMs)) ||
          !Array.isArray(p.resets) || p.resets.length !== 2 ||
          p.resets.some(v=>v!==null && (typeof v!=='string' || v.length>100))) throw Error('invalid observation');
      return {at:p.at,group:p.group,used:p.used.slice(),documentOnly:p.documentOnly===true,
        accountUnverified:p.accountUnverified===true || p.documentOnly===true,
        confirmedSingle:p.confirmedSingle===true,resets:p.resets.slice(),resetAt:p.resetAt.slice()};
    }).filter(p=>p.at>=now-historyRetention);
  }
  return enqueueUsage(async()=>{
    const stored = await chrome.storage.local.get([historyKey,saltKey]);
    const existing = stored[historyKey] || {};
    const merged = {...existing};
    let imported=0;
    for(const [service,list] of Object.entries(incoming)){
      const old=Array.isArray(existing[service]) ? existing[service] : [];
      const byKey=new Map(old.map(p=>[p.group+':'+p.at,p]));
      for(const p of list){
        const key=p.group+':'+p.at;
        if(!byKey.has(key)){byKey.set(key,p);imported++;}
      }
      merged[service]=[...byKey.values()].filter(p=>p.at>=now-historyRetention).sort((a,b)=>a.at-b.at).slice(-6000);
    }
    const hasExisting=Object.values(existing).some(list=>Array.isArray(list)&&list.length);
    const update={[historyKey]:merged};
    if(!hasExisting && payload.salt){update[saltKey]=payload.salt;}
    await chrome.storage.local.set(update);
    if(update[saltKey]) salt=update[saltKey];
    return {ok:true,imported};
  });
}

async function sendUsageAlerts(now = Date.now()) {
  const local = await chrome.storage.local.get([preferenceKey,alertKey,...builtInServices.map(s => serviceKey(s.id))]);
  const options = local[preferenceKey] || {};
  if (!options.threshold && !options.reset && !options.estimate && !options.reminder) return;
  if (!await chrome.permissions.contains({permissions:['notifications']})) return;
  const lang = usageLanguage(options.language);
  const points = (await chrome.storage.session.get(latestKey))[latestKey] || {};
  const history = options.estimate ? (await chrome.storage.local.get(historyKey))[historyKey] || {} : {};
  const sent = Object.fromEntries(Object.entries(local[alertKey] || {}).filter(([,time]) => now-time < 8*dayMs));
  async function notify(id, message) {
    if (sent[id]) return;
    await chrome.notifications.create(id,{
      type:'basic',iconUrl:chrome.runtime.getURL('icon128.png'),
      title:'AI Usage Badge',message
    });
    sent[id] = now;
  }
  for (const provider of builtInServices) {
    if (!isServiceEnabled(local[serviceKey(provider.id)],provider)) continue;
    const point = points[provider.id];
    if (!point) continue;
    for (const index of [0,1]) {
      const value = point.used[index], reset = point.resetAt[index];
      if (!Number.isFinite(value)) continue;
      const label = provider.name + ' · ' + usageText(lang,index?'weekly':'current');
      const id = [provider.id,point.group,index,reset ? Math.round(reset/60000) : 'day'+Math.floor(now/dayMs)].join(':');
      if (options.reset && reset && now >= reset && now-reset < 60*60000) {
        await notify('reset:'+id,label+' · '+usageText(lang,'resetPassed'));
      }
      if (point.stale || now-point.at > freshnessMs || (reset && reset <= now)) continue;
      if (options.threshold && value >= 90) await notify('high:'+id,label+' · '+value+'% '+usageText(lang,'used'));
      if (index === 0 && options.estimate && options.history) {
        const prediction = forecastUsage((history[provider.id] || []).filter(p => p.group === point.group),0,now);
        if (prediction && prediction.at > now && prediction.at-now <= 30*60000 && prediction.beforeReset !== false) {
          await notify('soon:'+id,label+' · '+usageText(lang,'soon'));
        }
      }
    }
  }
  if (options.reminder && now-(sent.reminder || 0) >= hourMs) {
    delete sent.reminder;
    await notify('reminder',usageText(lang,'reminderMessage'));
  }
  await chrome.storage.local.set({[alertKey]:sent});
}

const usageAlarm = 'usage-insight-clock';
const retentionAlarm = 'usage-insight-retention';
async function syncUsageAlarm() {
  const options = (await chrome.storage.local.get(preferenceKey))[preferenceKey] || {};
  const required = (options.threshold || options.reset || options.estimate || options.reminder) &&
    await chrome.permissions.contains({permissions:['notifications']});
  const [alarm, retention] = await Promise.all([
    chrome.alarms.get(usageAlarm),chrome.alarms.get(retentionAlarm)
  ]);
  if (!retention) await chrome.alarms.create(retentionAlarm,{periodInMinutes:24*60});
  if (required && !alarm) {
    await chrome.alarms.create(usageAlarm,{periodInMinutes:1});
  } else if (!required && alarm) {
    await chrome.alarms.clear(usageAlarm);
  }
}
async function pruneUsageHistory(now = Date.now()) {
  const history = (await chrome.storage.local.get(historyKey))[historyKey];
  if (!history) return;
  let changed = false;
  for (const provider of Object.keys(history)) {
    const entries = history[provider];
    const kept = entries.filter(point => point.at >= now-historyRetention);
    changed ||= kept.length !== entries.length;
    if (kept.length) history[provider] = kept;
    else delete history[provider];
  }
  if (changed) await chrome.storage.local.set({[historyKey]:history});
}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === retentionAlarm) enqueueUsage(pruneUsageHistory);
  if (alarm.name === usageAlarm) enqueueUsage(sendUsageAlerts);
});
chrome.runtime.onStartup.addListener(() => {
  syncUsageAlarm().catch(console.error);
  enqueueUsage(pruneUsageHistory);
});
chrome.runtime.onInstalled.addListener(() => syncUsageAlarm().catch(console.error));
chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'local' && changes[preferenceKey]) syncUsageAlarm().catch(console.error);
});

for (const event of [chrome.permissions.onAdded,chrome.permissions.onRemoved]) {
  event.addListener(change => {
    if (change.permissions?.includes('notifications')) syncUsageAlarm().catch(console.error);
  });
}
