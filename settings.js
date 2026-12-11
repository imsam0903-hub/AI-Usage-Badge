document.querySelector(".version").textContent = "v" + chrome.runtime.getManifest().version;
let language = usageLanguage();
const t = key => usageText(language,key);
const serviceList = document.querySelector('#services');
const restoreList = document.querySelector('#restore');
const addForm = document.querySelector('#add');
const notice = document.querySelector('#notice');
const languagePicker=document.querySelector('#language');
let renderEpoch=0, prefWrites=Promise.resolve();
const pattern=service=>new URL(service.url).origin+'/*';
const release=service=>service.custom?Promise.resolve():chrome.permissions.remove({origins:[pattern(service)]});
languagePicker.addEventListener('change',()=>{
  const selected=languagePicker.value;
  language=usageLanguage(selected);localizePage(language);
  prefWrites=prefWrites.catch(()=>{}).then(async()=>{
    const previous=(await chrome.storage.local.get(preferenceKey))[preferenceKey]||{};
    await chrome.storage.local.set({[preferenceKey]:{...previous,language:selected}});
  });
  prefWrites.then(()=>render().then(()=>showTabBadgeStatus()).catch(()=>{}),()=>{notice.textContent=t('saveError');});
});

function make(tag, parent, label) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  parent.append(element);
  return element;
}

function action(parent, label, task) {
  const button = make('button', parent, label);
  button.type = 'button';
  button.addEventListener('click', () => run(task));
  return button;
}

async function run(task) {
  notice.textContent = '';
  try {
    const message = await task();
    await render();
    notice.textContent = message;
    showTabBadgeStatus().catch(() => {});
  } catch (error) {
    notice.textContent = t(error.message === 'invalidURL' ? 'invalidURL' : 'saveError');
  }
}

function save(service, changes) {
  return chrome.storage.local.set({
    [serviceKey(service.id)]: service.custom
      ? {...service, ...changes}
      : {enabled:service.enabled, ...changes}
  });
}

function drawReading(panel, point) {
  panel.replaceChildren();
  const service = panel.dataset.reading;
  if (!Number.isFinite(point?.at) || !point.used?.some(Number.isFinite)) {
    make('p', panel, t('noReading'));
    return;
  }
  const now = Date.now();
  const percent = new Intl.NumberFormat(language, {style:'percent', maximumFractionDigits:1});
  for (const index of service === 'muse' ? [1] : [0,1]) {
    const label = index ? 'weekly' : service === 'gemini' ? 'current' : 'session';
    const value = point.used[index];
    const row = make('div', panel);
    make('span', row, t(label));
    make('strong', row, Number.isFinite(value) && (!point.resetAt?.[index] || point.resetAt[index]>now) && now-point.at<86400000 ? percent.format(value / 100) + ' ' + t('used') : '—');
  }
  const expired = point.resetAt?.some((at, index) => Number.isFinite(point.used[index]) && at && at <= now);
  const status = point.stale || expired || now - point.at > freshnessMs ? 'stale' : 'checked';
  const date = new Intl.DateTimeFormat(language, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
  make('p', panel, t(status) + ' · ' + date.format(point.at));
}

let readingRequest = 0;
async function refreshReadings() {
  const request = ++readingRequest;
  const stored = await chrome.storage.session.get(latestKey);
  if (request !== readingRequest) return;
  for (const panel of serviceList.querySelectorAll('[data-reading]')) {
    drawReading(panel, stored[latestKey]?.[panel.dataset.reading]);
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[latestKey]) refreshReadings().catch(() => {});
});
setInterval(() => refreshReadings().catch(() => {}), 60000);

function serviceCard(service) {
  const card = make('article', serviceList);
  const header = make('div', card);
  header.className = 'row';
  make('strong', header, service.name).title = service.name;
  const label = make('label', header);
  const toggle = make('input', label);
  toggle.type = 'checkbox';
  toggle.checked = service.enabled;
  toggle.setAttribute('aria-label', service.name + ' · ' + t('enable'));
  make('span', label, t(service.enabled ? 'on' : 'off'));
  toggle.addEventListener('change', () => {
    const enabled = toggle.checked;
    toggle.disabled = true;
    const grant=enabled && !service.custom ? chrome.permissions.request({origins:[pattern(service)]}) : Promise.resolve(true);
    run(async () => {
      try {
        if(!await grant){toggle.checked=false;return t('permissionDenied');}
        await save(service, {enabled});
        if(!enabled) await release(service);
        if(enabled && !service.custom) return t('siteAccess');
      } catch (error) {
        toggle.checked = service.enabled;
        toggle.disabled = false;
        throw error;
      }
      return t('saved');
    });
  });
  const remove = action(header, t('remove'), async () => {
    if (service.custom) await chrome.storage.local.remove(serviceKey(service.id));
    else {await save(service, {enabled:false, deleted:true});await release(service);}
    return t('saved');
  });
  remove.setAttribute('aria-label', service.name + ' · ' + t('remove'));
  make('p', card, t(service.custom ? 'manual' : service.id==='muse' ? 'museRead' : service.id === 'claude' ? 'claudeAuto' : 'auto'));
  if(!service.custom && !service.granted) make('p',card,t('grantAccess'));
  if (!service.enabled) return;
  if (!service.custom) {
    const panel = make('div', card);
    panel.dataset.reading = service.id;
  }
  const link = make('a', card, t('openSite'));
  link.href = httpsAddress(service.url);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  if (!service.custom) return;

  const form = make('form', card);
  form.className = 'manual';
  const remainingLabel = make('label', form, t('remainingField'));
  const remaining = make('input', remainingLabel);
  remaining.type = 'number';
  remaining.min = '0';
  remaining.max = '100';
  remaining.step = '0.01';
  remaining.placeholder = '—';
  remaining.value = service.remaining ?? '';
  if (Number.isFinite(service.remaining)) {
    const gauge = make('meter', card);
    gauge.max = 100;
    gauge.value = service.remaining;
    gauge.setAttribute('aria-label', service.name + ' · ' + t('remainingField'));
    make('span', card, ' ' + service.remaining + '% ' + t('remaining'));
  }
  make('button', form, t('save')).type = 'submit';
  form.addEventListener('submit', event => {
    event.preventDefault();
    const value = remaining.value === '' ? null : remaining.valueAsNumber;
    if(value!==null && (!Number.isFinite(value)||value<0||value>100)) return;
    run(async () => {
      await save(service, {remaining:value});
      return t('saved');
    });
  });
}

async function render() {
  const epoch=++renderEpoch;
  const [stored,permissions]=await Promise.all([chrome.storage.local.get(null),chrome.permissions.getAll()]);
  if(epoch!==renderEpoch) return;
  const appearance = stored[preferenceKey] || {};
  language = usageLanguage(appearance.language);
  languagePicker.value=appearance.language || 'system';
  document.documentElement.dataset.theme = appearance.theme || 'system';
  localizePage(language);
  serviceList.replaceChildren();
  restoreList.replaceChildren();
  for (const base of builtInServices) {
    const settings = stored[serviceKey(base.id)];
    if (settings?.deleted) {
      action(restoreList, base.name + ' · ' + t('restore'), async () => {
        await chrome.storage.local.remove(serviceKey(base.id));
        return t('saved');
      });
    } else {const granted=(permissions.origins||[]).includes(pattern(base));serviceCard({...base,granted,enabled:granted&&isServiceEnabled(settings,base)});}
  }
  for (const [key, service] of Object.entries(stored)) {
    if (key.startsWith(servicePrefix + 'custom-') && service?.custom) serviceCard(service);
  }
  await refreshReadings();
  await renderDiagnostics();
  restoreList.hidden = !restoreList.childElementCount;
  if (!serviceList.childElementCount) make('p', serviceList, t('noServices'));
}

addForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(addForm);
  run(async () => {
    const name = values.get('name').trim();
    if (!name) throw new Error('서비스 이름을 입력하세요.');
    let url;
    try { url = httpsAddress(values.get('url').trim()); }
    catch { throw new Error('invalidURL'); }
    const id = 'custom-' + crypto.randomUUID();
    await save({id, name, url, enabled:true, custom:true, remaining:null}, {});
    addForm.reset();
    return t('saved');
  });
});

run(async () => '');

async function showTabBadgeStatus() {
  const target = document.querySelector('#badge-status');
  const [tab] = await usageDeadline(() => chrome.tabs.query({active:true,currentWindow:true}), 2500).catch(() => []);
  if(tab?.url){try{if(!providerFor(new URL(tab.url).origin)){target.textContent=t('inactiveTab');return;}}catch{target.textContent=t('inactiveTab');return;}}
  if (tab?.id === undefined) {target.textContent=t('badgeTabMissing');return;}
  const result = await usageDeadline(() => chrome.tabs.sendMessage(tab.id,{type:'badge-status'},{frameId:0}), 2500).catch(() => null);
  if (!result?.provider) {
    target.textContent = t('badgeTabMissing');
    return;
  }
  const labels = {visible:'badgeShowing',disabled:'off','no-room':'badgeNoRoom'};
  target.textContent = result.provider + ' · ' + t(labels[result.placement] || 'unknown') +
    (result.placement === 'visible' ? ' · ' + t(result.usage) : '');
}

chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[preferenceKey]) render().then(showTabBadgeStatus).catch(()=>{});});
chrome.permissions.onRemoved.addListener(()=>render().catch(()=>{}));

async function getDiagnosticEvents(){
  const stored=await chrome.storage.session.get(diagnosticKey);
  return Array.isArray(stored[diagnosticKey])?stored[diagnosticKey]:[];
}
function diagnosticLabel(reason){
  if(Object.hasOwn(usageCopy,'diag_'+reason))return t('diag_'+reason);
  if(Object.hasOwn(usageCopy,reason))return t(reason);
  return t('diag_failed');
}
async function renderDiagnostics(){
  const panel=document.querySelector('#diagnostic-list');
  const events=await getDiagnosticEvents();panel.replaceChildren();
  if(!events.length){make('p',panel,t('diagnosticEmpty'));return;}
  const latest=new Map();for(const e of events)latest.set(e.provider,e);
  for(const [provider,event] of latest){
    const row=make('p',panel);
    row.textContent=(builtInServices.find(p=>p.id===provider)?.name||'AI')+' · '+diagnosticLabel(event.reason)+' · '+new Date(event.at).toLocaleTimeString(language);
  }
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&changes[diagnosticKey])renderDiagnostics().catch(()=>{});});
document.querySelector('#diagnostic-export').addEventListener('click',async()=>{
  try{
    const events=await getDiagnosticEvents();
    const lines=['AI Usage Badge v'+chrome.runtime.getManifest().version,'Local diagnostic codes only',...events.map(e=>[new Date(e.at).toISOString(),e.provider,e.stage,e.reason,e.elapsed+'ms'].join(' | '))];
    const url=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='AI-Usage-Badge-diagnostics.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }catch{notice.textContent=t('saveError');}
});
