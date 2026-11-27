const $ = id => document.getElementById(id);
let language = usageLanguage();
let provider = null;
let options = {};
let settingsWrite = Promise.resolve();
let renderVersion = 0;
const flags = ['history','threshold','reset','estimate','reminder'];
const t = key => usageText(language,key);

function item(parent,tag,text,cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  parent.append(el);
  return el;
}

function setPreference(key,value) {
  settingsWrite = settingsWrite.catch(() => {}).then(async () => {
    const stored = await chrome.storage.local.get(preferenceKey);
    await chrome.storage.local.set({[preferenceKey]:{...stored[preferenceKey],[key]:value}});
  });
  settingsWrite.then(() => { $('feedback').textContent = t('saved'); },
    () => { $('feedback').textContent = t('saveError'); refresh(); });
}

for (const key of ['language','theme',...flags]) {
  $(key).addEventListener('change', async () => {
    if (flags.includes(key) && key !== 'history' && $(key).checked) {
      const granted = await chrome.permissions.request({permissions:['notifications']}).catch(() => false);
      if (!granted) {
        $(key).checked = false;
        $('feedback').textContent = t('notificationDenied');
        return;
      }
    }
    setPreference(key,flags.includes(key) ? $(key).checked : $(key).value);
  });
}

$('clear').addEventListener('click', async () => {
  if (!window.confirm(t('clearConfirm'))) return;
  try {
    const result = await chrome.runtime.sendMessage({type:'clear-usage-history'});
    if (!result?.ok) throw new Error('clear');
    $('feedback').textContent = t('saved');
  } catch {
    $('feedback').textContent = t('saveError');
  }
});

const formatPercent = value => new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value)+'%';
const formatTime = (at,date=true) => new Intl.DateTimeFormat(language,{
  ...(date ? {month:'short',day:'numeric'} : {}),hour:'numeric',minute:'2-digit'
}).format(at);

function drawSummary(latest, now) {
  const panel = $('overview');
  panel.replaceChildren();
  for (const index of provider.id === 'muse' ? [1] : [0,1]) {
    const card = item(panel,'article','','tile');
    item(card,'h2',t(index ? 'weekly' : provider.id==='gemini' ? 'current' : 'session'));
    const value = latest?.used[index];
    if (!Number.isFinite(value) || (latest.resetAt?.[index] && latest.resetAt[index]<=now) || now-latest.at>=86400000) {
      item(card,'p',t('noReading'));
      continue;
    }
    item(card,'strong',formatPercent(value)+' '+t('used'),'percent');
    const progress = item(card,'div','','progress');
    progress.role = 'meter';
    progress.setAttribute('aria-label',t(index?'weekly':'current'));
    progress.setAttribute('aria-valuemin','0');
    progress.setAttribute('aria-valuemax','100');
    progress.setAttribute('aria-valuenow',String(value));
    item(progress,'span').style.width = value+'%';
    const when = latest.stale || now-latest.at > freshnessMs ? 'stale' : 'checked';
    item(card,'p',t(when)+' · '+formatTime(latest.at));
    const reset = latest.resetAt[index];
    item(card,'p',reset ? t('reset')+' · '+formatTime(reset) : latest.resets[index] || t('resetUnknown'));
  }
}

function drawForecast(points, latest, now) {
  const area = $('forecast');
  area.replaceChildren();
  if (!options.history) {
    item(area,'p',t('historyOff'));
    return;
  }
  for (const index of provider.id === 'muse' ? [1] : [0,1]) {
    const row = item(area,'div','','prediction');
    item(row,'strong',t(index?'weeklyETA':'timeline'));
    const forecast = latest?.stale ? null : forecastUsage(points,index,now);
    if (!forecast) {
      item(row,'p',t('insufficient'));
      continue;
    }
    const rate = new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(forecast.rate);
    item(row,'p',t('rate')+' · '+rate+' pp/h');
    const hitAt = Math.max(forecast.at, now);
    const reset = latest?.resetAt[index];
    if (forecast.beforeReset === false) {
      item(row,'p',t('afterReset'));
    } else if (forecast.at - now < 30 * dayMs) {
      item(row,'p',t('estimate')+' · '+formatTime(hitAt));
    } else {
      item(row,'p',t('insufficient'));
    }
    if (index !== 0) continue;
    if (!reset) {
      item(row,'p',t('missingReset'));
    } else if (reset > now && forecast.beforeReset) {
      const fill = item(item(row,'div','','timeline-track'),'span');
      const start = 100 * (hitAt-now)/(reset-now);
      fill.style.left = start+'%';
      fill.style.width = (100-start)+'%';
      item(row,'p',t('window')+' · '+formatTime(hitAt,false)+' → '+formatTime(reset,false));
    }
  }
}

function drawPatterns(points, now) {
  const map = $('heatmap'), hours = $('hours');
  map.replaceChildren();
  hours.replaceChildren();
  if (!options.history || !points.length) {
    item(map,'p',t(options.history?'insufficient':'historyOff'));
    $('personality').textContent = t('personality')+' · '+t('insufficient');
    return;
  }
  const pattern = usagePatterns(points,now);
  const dayLabel = new Intl.DateTimeFormat(language,{month:'short',day:'numeric'});
  const detailMap = item(map.parentElement,'p');
  detailMap.dataset.detail = 'heatmap';
  for (const {date,peak} of pattern.days) {
    const level = peak === null ? 'missing' : 'level-'+Math.min(4,Math.floor(peak/20));
    const button = item(map,'button',String(date.getDate()),level);
    button.title = dayLabel.format(date)+' · '+(peak === null ? t('unknown') : formatPercent(peak));
    button.setAttribute('aria-label',button.title);
    button.onclick = () => { detailMap.textContent = button.title; };
  }
  const max = Math.max(...pattern.hours,1);
  const detailHour = item(hours.parentElement,'p');
  detailHour.dataset.detail = 'hours';
  pattern.hours.forEach((amount,hour) => {
    const button = item(hours,'button');
    const label = String(hour).padStart(2,'0');
    button.title = label+':00 · '+(amount ? amount.toFixed(1)+' pp' : '—');
    button.setAttribute('aria-label',button.title);
    item(button,'i').style.height = 90 * amount / max + 'px';
    item(button,'span',String(hour));
    button.onclick = () => { detailHour.textContent = button.title; };
  });
  $('personality').textContent = t('personality')+' · '+t(pattern.personality);
}

async function refresh() {
  const version = ++renderVersion;
  const [local,session,canNotify] = await Promise.all([
    chrome.storage.local.get([preferenceKey,historyKey,...builtInServices.map(p=>serviceKey(p.id))]),
    chrome.storage.session.get(latestKey),
    chrome.permissions.contains({permissions:['notifications']})
  ]);
  if (version !== renderVersion) return;
  options = local[preferenceKey] || {};
  const latest = session[latestKey] || {};
  language = usageLanguage(options.language);
  localizePage(language);
  document.documentElement.dataset.theme = options.theme || 'system';
  $('language').value = options.language || 'system';
  $('theme').value = options.theme || 'system';
  for (const flag of flags) $(flag).checked = options[flag] === true && (flag === 'history' || canNotify);
  $('estimate').disabled = !options.history;
  const available = builtInServices.filter(p=>isServiceEnabled(local[serviceKey(p.id)],p));
  provider = available.find(p=>p.id===provider?.id) ||
    [...available].sort((a,b)=>(latest[b.id]?.at || 0)-(latest[a.id]?.at || 0))[0];
  $('providers').replaceChildren();
  for (const entry of available) {
    const button = item($('providers'),'button',entry.name);
    button.setAttribute('aria-pressed',String(entry.id===provider?.id));
    button.onclick = () => { provider=entry; refresh(); };
  }
  document.querySelectorAll('[data-detail]').forEach(el => el.remove());
  if (!provider) {
    for (const id of ['overview','heatmap','hours','forecast','personality']) $(id).replaceChildren();
    item($('overview'),'p',t('noServices'));
    return;
  }
  const now = Date.now();
  const history = (local[historyKey]?.[provider.id] || []).filter(point=>point.at >= now-historyRetention);
  const recent = latest[provider.id];
  const archived = options.history ? history.at(-1) : undefined;
  const point = (archived?.at || 0) > (recent?.at || 0) ? archived : recent;
  const points = options.history && point ? history.filter(sample=>sample.group === point.group) : [];
  drawSummary(point,now);
  drawForecast(points,point,now);
  drawPatterns(points,now);
}

chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'session' && changes[latestKey] || area === 'local' &&
      Object.keys(changes).some(key=>key===historyKey || key===preferenceKey || key.startsWith(servicePrefix))) {
    refresh().catch(() => { $('feedback').textContent = t('saveError'); });
  }
});
refresh().catch(() => { $('feedback').textContent = t('saveError'); });
setInterval(() => refresh().catch(() => {}),60000);
