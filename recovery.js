// Local recovery cache; no tokens, cookies, raw page text or network access.
const recoveryKey='usage-recovery-v194';
const diagnosticKey='usage-diagnostics-v194';
const maxSampleAge=24*60*60000;
const recoveryCodes=new Set(['ok','partial','cache','deferred','timeout','connection','missingQuota','wrongPage','tabActive','tabCreate','disabled','museRead','museLogin','museSettingsMissing','museDeferred','museTimeout','museUsageMissing','museShortcutFailed','failed']);
function recoveryCode(code){return recoveryCodes.has(code)?code:'failed';}
function usableSample(sample,now=Date.now()){
  return !!sample && Number.isFinite(sample.value) && sample.value>=0 && sample.value<=100 && Number.isFinite(sample.time) && sample.time<=now+30000 && now-sample.time<maxSampleAge && (!Number.isFinite(sample.resetAt)||sample.resetAt>now);
}
function mergeSamples(previous,data,now=Date.now()){
  return [0,1].map(i=>Number.isFinite(data?.values?.[i]) ? {value:data.values[i],time:data.time,reset:data.resets?.[i]||null,resetAt:data.resetAt?.[i]??null} : usableSample(previous?.[i],now)?previous[i]:null).map(s=>usableSample(s,now)?s:null);
}
function recoveryScope(msg){return typeof msg.scope==='string' && /^[a-f0-9-]{36}$/i.test(msg.scope)?msg.scope:'';}
function recoveryProfile(msg){return typeof msg.profile==='string' && /^[a-f0-9]{64}$/.test(msg.profile)?msg.profile:'';}
function documentKey(tabId,provider,scope,profile){return [tabId,provider,scope,profile].join(':');}
