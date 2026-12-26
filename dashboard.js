const $ = id => document.getElementById(id);
let language = usageLanguage();
let provider = null;
let options = {};
let settingsWrite = Promise.resolve();
let renderVersion = 0;
let selectedDayKey = null;
let selectedHour = null;
let refreshingNow = false;
let musePendingSince = 0;
const flags = ['history','threshold','reset','estimate','reminder'];
const t = key => usageText(language,key);

const versionEl = $('version');
if (versionEl && chrome.runtime?.getManifest) {
  versionEl.textContent = 'v' + chrome.runtime.getManifest().version;
}

function item(parent,tag,text,cls) {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null && text !== '') el.textContent = text;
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

$('single-account').addEventListener('change', async () => {
  const selected = provider;
  const enabled = $('single-account').checked;
  if (!selected || selected.custom || (enabled && !window.confirm(t('singleAccountConfirm')))) {
    $('single-account').checked = Boolean(selected && options.singleAccountHistory?.[selected.id] === true);
    return;
  }
  settingsWrite = settingsWrite.catch(()=>{}).then(async()=>{
    const previous=(await chrome.storage.local.get(preferenceKey))[preferenceKey]||{};
    await chrome.storage.local.set({[preferenceKey]:{...previous,
      singleAccountHistory:{...previous.singleAccountHistory,[selected.id]:enabled}}});
  });
  try {await settingsWrite;$('feedback').textContent=t('saved');await refresh();}
  catch {$('feedback').textContent=t('saveError');await refresh();}
});

$('export-history').addEventListener('click', async()=>{
  try {
    const stored=await chrome.storage.local.get([historyKey,'usage-insight-salt']);
    const backup={schema:1,exportedAt:Date.now(),salt:stored['usage-insight-salt']||null,history:stored[historyKey]||{}};
    const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download='AI-Usage-Badge-history-'+new Date().toISOString().slice(0,10)+'.json';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('feedback').textContent=t('exportedHistory');
  } catch {$('feedback').textContent=t('saveError');}
});
$('import-history').addEventListener('click',()=>$('history-file').click());
$('history-file').addEventListener('change',async()=>{
  const file=$('history-file').files?.[0];
  $('history-file').value='';
  if(!file)return;
  try {
    if(file.size>8*1024*1024)throw Error('large backup');
    const backup=JSON.parse(await file.text());
    const result=await chrome.runtime.sendMessage({type:'restore-usage-history',backup});
    if(!result?.ok)throw Error('invalid backup');
    await refresh();$('feedback').textContent=t('restoredHistory')+' '+result.imported;
  } catch {$('feedback').textContent=t('invalidBackup');}
});

$('clear').addEventListener('click', async () => {
  if (!window.confirm(t('clearConfirm'))) return;
  try {
    const result = await chrome.runtime.sendMessage({type:'clear-usage-history'});
    if (!result?.ok) throw new Error('clear');
    selectedDayKey = null;
    selectedHour = null;
    $('feedback').textContent = t('saved');
    await refresh();
  } catch {
    $('feedback').textContent = t('saveError');
  }
});

$('refresh-now').addEventListener('click', async event => {
  if (!provider || provider.custom || refreshingNow) return;
  const providerId = provider.id;
  const muse = providerId === 'muse';
  if (muse && !event?.isTrusted) return;
  const clickedAt = Date.now();
  if (muse) musePendingSince = clickedAt;
  const btn = $('refresh-now');
  const feedback = $('refresh-feedback');
  const report = text => { if (provider?.id === providerId) feedback.textContent = text; };
  const failure = reason => {
    const label = diagnosticLabel(reason);
    report(muse && !['museLogin','permissionNeeded','disabled'].includes(reason)
      ? label+' '+t('museRetry') : label);
  };
  refreshingNow = true;
  btn.disabled = true;
  btn.classList.add('loading');
  report(t(muse ? 'museChecking' : 'checking'));
  try {
    const result = await usageDeadline(async () => {
      const message = {type:'dashboard-refresh',providerId};
      if (muse) {
        message.manual = true;
        message.clickedAt = clickedAt;
        message.dashboardId = (await chrome.tabs.getCurrent())?.id;
      }
      return chrome.runtime.sendMessage(message);
    }, 35000);
    if (result?.ok && (!muse || (result.reason === 'ok' && result.at >= clickedAt &&
        result.at <= Date.now() && Number.isFinite(result.weekly) && result.weekly >= 0 && result.weekly <= 100))) {
      if (muse) musePendingSince = 0;
      if (muse) report(t('refreshDone')+' · Muse '+result.weekly+'% · '+formatTime(result.at,false));
      else report(t(result.reason === 'requested' ? 'refreshRequested' : result.reason === 'partial' ? 'diag_partial' : 'refreshDone'));
    } else {
      failure(result?.ok ? 'failed' : result?.reason || 'failed');
    }
    await usageDeadline(() => refresh(), 5000);
  } catch (error) {
    if (muse) refresh().catch(() => {});
    failure(error.message === 'timeout' ? 'timeout' : isUsageConnectionError(error) ? 'reconnect' : 'failed');
  } finally {
    refreshingNow = false;
    btn.disabled = false;
    btn.classList.remove('loading');
  }
});

const formatPercent = value => new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value)+'%';
const formatTime = (at,date=true) => new Intl.DateTimeFormat(language,{
  ...(date ? {month:'short',day:'numeric'} : {}),hour:'numeric',minute:'2-digit'
}).format(at);

function formatRelative(targetMs, now) {
  const diffSec = Math.round((targetMs - now) / 1000);
  const absMin = Math.round(Math.abs(diffSec) / 60);
  try {
    const rtf = new Intl.RelativeTimeFormat(language, {numeric:'auto', style:'short'});
    if (absMin < 1) return rtf.format(0, 'minute');
    if (absMin < 60) return rtf.format(diffSec >= 0 ? absMin : -absMin, 'minute');
    const absHours = Math.floor(absMin / 60);
    const remMin = absMin % 60;
    if (absHours < 24) {
      if (language === 'ko' && remMin > 0) {
        return `${absHours}시간 ${remMin}분 ${diffSec >= 0 ? '후' : '전'}`;
      }
      return rtf.format(diffSec >= 0 ? Math.round(absMin / 60) : -Math.round(absMin / 60), 'hour');
    }
    const days = Math.round(absHours / 24);
    return rtf.format(diffSec >= 0 ? days : -days, 'day');
  } catch {
    return '';
  }
}

function severityFor(value) {
  if (!Number.isFinite(value)) return 'neutral';
  if (value >= 90) return 'danger';
  if (value >= 75) return 'warn';
  return 'ok';
}

function primaryReading(entry, point, now) {
  if (entry.custom) {
    return Number.isFinite(entry.remaining) ? +(100 - entry.remaining).toFixed(1) : null;
  }
  if (!point || now - point.at >= 86400000) return null;
  const indices = entry.id === 'muse' ? [1] : [0,1];
  for (const idx of indices) {
    const val = point.used?.[idx];
    const reset = point.resetAt?.[idx];
    if (Number.isFinite(val) && (!reset || reset > now)) return val;
  }
  return null;
}

function diagnosticLabel(reason) {
  if (Object.hasOwn(usageCopy,'diag_'+reason)) return t('diag_'+reason);
  if (Object.hasOwn(usageCopy,reason)) return t(reason);
  return t('diag_failed');
}

function drawStatusBanner(entry, granted, diagEvent, now) {
  const banner = $('status-banner');
  banner.replaceChildren();
  banner.className = 'status-banner';
  if (!entry || entry.custom) {
    banner.hidden = true;
    return;
  }
  if (!granted) {
    banner.hidden = false;
    banner.classList.add('is-warn');
    const text = item(banner,'div','','status-banner-text');
    item(text,'span',t('permissionNeeded'));
    const btn = item(banner,'button',t('grantAccess'),'banner-btn');
    btn.type = 'button';
    btn.onclick = async () => {
      const origin = new URL(entry.url).origin + '/*';
      const ok = await chrome.permissions.request({origins:[origin]}).catch(() => false);
      $('feedback').textContent = t(ok ? 'siteAccess' : 'permissionDenied');
      await refresh();
    };
    return;
  }
  if (diagEvent && diagEvent.reason !== 'ok' && diagEvent.reason !== 'cache' && now - diagEvent.at < 15 * 60000) {
    banner.hidden = false;
    banner.classList.add('is-warn');
    const text = item(banner,'div','','status-banner-text');
    item(text,'strong',t('recentStatus'));
    item(text,'span','· ' + diagnosticLabel(diagEvent.reason) + ' · ' + formatTime(diagEvent.at,false));
    return;
  }
  if (entry.id === 'chatgpt') {
    banner.hidden = false;
    banner.classList.add('is-info');
    item(banner,'span',t('chatgptScope'));
    return;
  }
  banner.hidden = true;
}

function drawCustomSummary(entry) {
  const panel = $('overview');
  panel.replaceChildren();
  panel.classList.add('single-col');
  const card = item(panel,'article','','tile');
  const head = item(card,'div','','tile-head');
  item(head,'h2',entry.name);
  item(head,'span',t('customService'),'pill neutral');
  if (Number.isFinite(entry.remaining)) {
    const used = Math.max(0, Math.min(100, +(100 - entry.remaining).toFixed(1)));
    const sev = severityFor(used);
    const row = item(card,'div','','metric-row');
    const pct = item(row,'strong','','percent');
    pct.append(formatPercent(used), item(document.createElement('span'),'span',''));
    pct.lastChild.remove();
    item(pct,'span',t('used'),'percent-unit');
    item(row,'span',formatPercent(entry.remaining)+' '+t('remainingShort'),'remaining-tag');
    const progress = item(card,'div','','progress'+(sev==='danger'?' is-danger':sev==='warn'?' is-warn':''));
    progress.role = 'meter';
    progress.setAttribute('aria-valuemin','0');
    progress.setAttribute('aria-valuemax','100');
    progress.setAttribute('aria-valuenow',String(used));
    item(progress,'span').style.width = used + '%';
  } else {
    item(card,'p',t('manualHelp'),'empty-card-msg');
  }
  const form = item(card,'form','','custom-editor');
  const input = item(form,'input');
  input.type = 'number';
  input.min = '0';
  input.max = '100';
  input.step = '0.1';
  input.placeholder = t('remainingField');
  input.value = entry.remaining ?? '';
  const saveBtn = item(form,'button',t('save'),'action-btn primary-subtle');
  saveBtn.type = 'submit';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const value = input.value === '' ? null : input.valueAsNumber;
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100)) return;
    await chrome.storage.local.set({[serviceKey(entry.id)]: {...entry, remaining: value}});
    $('feedback').textContent = t('saved');
    await refresh();
  });
}

function drawSummary(latest, now) {
  const panel = $('overview');
  panel.replaceChildren();
  const indices = provider.id === 'muse' ? [1] : [0,1];
  panel.classList.toggle('single-col', indices.length === 1);
  for (const index of indices) {
    const card = item(panel,'article','','tile');
    const head = item(card,'div','','tile-head');
    const titleText = t(index ? 'weekly' : provider.id === 'gemini' ? 'current' : 'session');
    item(head,'h2',titleText);

    const value = latest?.used?.[index];
    const reset = latest?.resetAt?.[index];
    const expired = Boolean(reset && reset <= now);
    const tooOld = !latest || now - latest.at >= 86400000;

    if (!Number.isFinite(value) || expired || tooOld) {
      item(head,'span',t(expired ? 'stale' : 'unknown'),'pill neutral');
      item(card,'p',t(expired ? 'resetPassed' : 'noReading'),'empty-card-msg');
      if (expired && latest?.at) {
        const meta = item(card,'div','','meta-list');
        const row = item(meta,'p','','meta-row');
        item(row,'span',t('reset')+' · '+formatTime(reset));
      }
      continue;
    }

    const stale = latest.stale || now - latest.at > freshnessMs;
    const sev = severityFor(value);
    const pillClass = stale ? 'neutral' : sev;
    item(head,'span',t(stale ? 'stale' : 'checked'),'pill ' + pillClass);

    const metricRow = item(card,'div','','metric-row');
    const pct = item(metricRow,'strong','','percent');
    pct.append(document.createTextNode(formatPercent(value)));
    item(pct,'span',t('used'),'percent-unit');
    const remaining = Math.max(0, +(100 - value).toFixed(1));
    item(metricRow,'span',formatPercent(remaining)+' '+t('remainingShort'),'remaining-tag');

    const progress = item(card,'div','','progress'+(sev==='danger'?' is-danger':sev==='warn'?' is-warn':''));
    progress.role = 'meter';
    progress.setAttribute('aria-label',titleText);
    progress.setAttribute('aria-valuemin','0');
    progress.setAttribute('aria-valuemax','100');
    progress.setAttribute('aria-valuenow',String(value));
    item(progress,'span').style.width = Math.min(100, Math.max(0, value)) + '%';

    const meta = item(card,'div','','meta-list');
    const checkedRow = item(meta,'p','','meta-row');
    item(checkedRow,'span',t(stale ? 'stale' : 'checked')+' · '+formatTime(latest.at));
    const relChecked = formatRelative(latest.at, now);
    if (relChecked) item(checkedRow,'span',relChecked);

    const resetRow = item(meta,'p','','meta-row');
    if (reset) {
      item(resetRow,'span',t('reset')+' · '+formatTime(reset));
      const relReset = formatRelative(reset, now);
      if (relReset) item(resetRow,'span',relReset,'meta-rel');
    } else {
      item(resetRow,'span',latest.resets?.[index] || t('resetUnknown'));
    }
  }
}

function drawForecast(points, latest, now, retained = points) {
  const area = $('forecast');
  area.replaceChildren();
  if (!options.history) {
    item(area,'p',t('historyOff'),'empty-card-msg');
    return;
  }
  for (const index of provider.id === 'muse' ? [1] : [0,1]) {
    const row = item(area,'div','','prediction');
    const head = item(row,'div','','prediction-head');
    item(head,'strong',t(index ? 'weeklyETA' : 'timeline'));
    const storedCount = retained.filter(point => Number.isFinite(point.used[index])).length;
    const currentCount = forecastSeries(points,index,now).count;
    item(head,'span',t('observations')+' · '+storedCount,'pill neutral');
    item(row,'p',t('forecastComparable')+' · '+currentCount,'detail-line is-muted');
    const forecast = latest?.stale ? null : forecastUsage(points,index,now);
    if (!forecast) {
      const readings = points.filter(point => Number.isFinite(point.used[index]));
      const last = readings.at(-1);
      const message = latest?.stale || (last && now - last.at > freshnessMs) ? 'stale' : 'pacePending';
      item(row,'p',t(message));
      continue;
    }
    const rate = new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(forecast.rate);
    item(head,'span',rate+' pp/h','pill '+(forecast.beforeReset ? 'warn' : 'ok'));
    const hitAt = Math.max(forecast.at, now);
    const reset = latest?.resetAt?.[index];
    if (forecast.beforeReset === false) {
      item(row,'p',t('afterReset'),'pred-highlight');
    } else if (forecast.at - now < 30 * dayMs) {
      const rel = formatRelative(hitAt, now);
      item(row,'p',t('estimate')+' · '+formatTime(hitAt)+(rel ? ' ('+rel+')' : ''),'pred-highlight');
    } else {
      item(row,'p',t('insufficient'));
    }
    if (index !== 0) continue;
    if (!reset) {
      item(row,'p',t('missingReset'));
    } else if (reset > now && forecast.beforeReset) {
      const fill = item(item(row,'div','','timeline-track'),'span');
      const start = Math.max(0, Math.min(100, 100 * (hitAt - now) / (reset - now)));
      fill.style.left = start + '%';
      fill.style.width = (100 - start) + '%';
      item(row,'p',t('window')+' · '+formatTime(hitAt,false)+' → '+formatTime(reset,false));
    }
  }
}

function drawPatterns(points, now) {
  const map = $('heatmap');
  const weekdaysEl = $('heatmap-weekdays');
  const hours = $('hours');
  const detailMap = $('heatmap-detail');
  const detailHour = $('hours-detail');
  const personalityEl = $('personality');

  map.replaceChildren();
  weekdaysEl.replaceChildren();
  hours.replaceChildren();
  hours.classList.remove('is-empty');

  if (!options.history || !points.length) {
    item(map,'p',t(options.history ? 'insufficient' : 'historyOff'),'heatmap-empty');
    detailMap.textContent = '';
    hours.classList.add('is-empty');
    item(hours,'p',t(options.history ? 'noHourlyData' : 'historyOff'),'hours-empty-msg');
    detailHour.textContent = options.history ? t('observations') + ' · 0' : '';
    detailHour.className = 'detail-line is-muted';
    personalityEl.textContent = t('insufficient');
    return;
  }

  const pattern = usagePatterns(points,now,provider.id === 'muse' ? 1 : 0);
  const dayLabel = new Intl.DateTimeFormat(language,{month:'short',day:'numeric',weekday:'short'});
  const weekdayFmt = new Intl.DateTimeFormat(language,{weekday:'narrow'});
  const baseSunday = new Date(2026, 0, 4); // Sunday
  for (let w = 0; w < 7; w++) {
    const d = new Date(baseSunday);
    d.setDate(baseSunday.getDate() + w);
    item(weekdaysEl,'span',weekdayFmt.format(d));
  }

  const today = new Date(now);
  const keyOf = d => [d.getFullYear(), d.getMonth(), d.getDate()].join('-');
  const todayKey = keyOf(today);

  const firstWeekday = pattern.days[0].date.getDay();
  for (let s = 0; s < firstWeekday; s++) {
    item(map,'span','','heatmap-spacer');
  }

  let defaultDetail = t('heatmapHint');
  const dayButtons = [];
  for (const {date,peak} of pattern.days) {
    const k = keyOf(date);
    const level = peak === null ? 'missing' : 'level-' + Math.min(4, Math.floor(peak / 20));
    const isToday = k === todayKey;
    const labelText = date.getDate() === 1 ? `${date.getMonth() + 1}/1` : String(date.getDate());
    const button = item(map,'button',labelText, level + (isToday ? ' is-today' : ''));
    const info = dayLabel.format(date) + (isToday ? ' (' + t('today') + ')' : '') + ' · ' + (peak === null ? t('unknown') : formatPercent(peak));
    button.title = info;
    button.setAttribute('aria-label', info);
    button.setAttribute('aria-pressed', String(selectedDayKey === k));
    if (selectedDayKey === k) defaultDetail = info;
    else if (selectedDayKey === null && peak !== null) defaultDetail = info;
    button.onclick = () => {
      selectedDayKey = k;
      dayButtons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      detailMap.textContent = info;
      detailMap.className = 'detail-line';
    };
    dayButtons.push(button);
  }
  detailMap.textContent = defaultDetail;
  detailMap.className = 'detail-line' + (defaultDetail === t('heatmapHint') ? ' is-muted' : '');

  const totalHours = pattern.hours.reduce((a,b) => a + b, 0);
  const obsSummary = t('observations') + ' · ' + points.length + ' · ' + t('retainedGroups') + ' ' + new Set(points.map(p=>p.group)).size + (points.some(p=>p.documentOnly || p.accountUnverified) ? ' · ' + t('unverifiedIncluded') : '');
  if (totalHours <= 0) {
    hours.classList.add('is-empty');
    item(hours,'p',t('noHourlyData'),'hours-empty-msg');
    detailHour.textContent = obsSummary;
    detailHour.className = 'detail-line is-muted';
  } else {
    const max = Math.max(...pattern.hours, 1);
    const hourButtons = [];
    let hourText = obsSummary;
    pattern.hours.forEach((amount,hour) => {
      const button = item(hours,'button');
      const label = String(hour).padStart(2,'0');
      const info = `${label}:00 · ` + (pattern.observed[hour] ? `+${amount.toFixed(1)} pp` : t('unknown'));
      button.title = info;
      button.setAttribute('aria-label',info);
      button.setAttribute('aria-pressed', String(selectedHour === hour));
      const bar = item(button,'i','',amount <= 0 ? 'is-zero' : '');
      bar.style.height = (amount > 0 ? Math.max(6, Math.round(98 * amount / max)) : 3) + 'px';
      const tick = item(button,'span',String(hour), hour % 3 === 0 || hour === 23 ? '' : 'tick-muted');
      if (selectedHour === hour) hourText = info + ' · ' + obsSummary;
      button.onclick = () => {
        selectedHour = selectedHour === hour ? null : hour;
        hourButtons.forEach((b, idx) => b.setAttribute('aria-pressed', String(selectedHour === idx)));
        detailHour.textContent = selectedHour === null ? obsSummary : info + ' · ' + obsSummary;
        detailHour.className = 'detail-line' + (selectedHour === null ? ' is-muted' : '');
      };
      hourButtons.push(button);
    });
    detailHour.textContent = hourText;
    detailHour.className = 'detail-line' + (selectedHour === null ? ' is-muted' : '');
  }

  personalityEl.textContent = t(pattern.personality);
  personalityEl.className = 'pill ' + (pattern.personality === 'insufficient' ? 'neutral' : 'ok');
}

async function refresh() {
  const version = ++renderVersion;
  const [local, session, permissions, canNotify] = await Promise.all([
    chrome.storage.local.get(null),
    chrome.storage.session.get([latestKey, diagnosticKey]),
    chrome.permissions.getAll().catch(() => ({origins:[]})),
    chrome.permissions.contains({permissions:['notifications']}).catch(() => false)
  ]);
  if (version !== renderVersion) return;

  options = local[preferenceKey] || {};
  const latest = session[latestKey] || {};
  if (latest.muse && latest.muse.at <= musePendingSince) latest.muse.stale = true;
  const diagnostics = Array.isArray(session[diagnosticKey]) ? session[diagnosticKey] : [];
  const grantedOrigins = new Set(permissions.origins || []);

  language = usageLanguage(options.language);
  localizePage(language);
  document.documentElement.dataset.theme = options.theme || 'system';
  $('language').value = options.language || 'system';
  $('theme').value = options.theme || 'system';
  for (const flag of flags) $(flag).checked = options[flag] === true && (flag === 'history' || canNotify);
  $('estimate').disabled = !options.history;

  const builtInAvailable = builtInServices
    .filter(p => isServiceEnabled(local[serviceKey(p.id)], p))
    .map(p => ({...p, granted: grantedOrigins.has(new URL(p.url).origin + '/*')}));
  const customAvailable = Object.entries(local)
    .filter(([k, v]) => k.startsWith(servicePrefix + 'custom-') && v?.custom && v.enabled !== false)
    .map(([, v]) => ({...v, granted: true}));
  const available = [...builtInAvailable, ...customAvailable];

  const now = Date.now();
  const prevId = provider?.id;
  provider = available.find(p => p.id === prevId) ||
    [...builtInAvailable].sort((a,b) => (latest[b.id]?.at || 0) - (latest[a.id]?.at || 0))[0] ||
    available[0] || null;

  $('single-account-provider').textContent = provider && !provider.custom ? provider.name : '';
  $('single-account').checked = Boolean(provider && options.singleAccountHistory?.[provider.id] === true);
  $('single-account').disabled = !options.history || !provider || Boolean(provider.custom);
  $('providers').replaceChildren();
  for (const entry of available) {
    const historyList = (local[historyKey]?.[entry.id] || []).filter(pt => pt.at >= now - historyRetention);
    const recentPt = latest[entry.id];
    const archivedPt = options.history ? historyList.at(-1) : undefined;
    const activePt = (archivedPt?.at || 0) > (recentPt?.at || 0) ? archivedPt : recentPt;
    const pct = entry.id === 'muse' && (!entry.granted || activePt?.stale || activePt === archivedPt || now-activePt?.at > freshnessMs)
      ? null : primaryReading(entry, activePt, now);
    const sev = !entry.granted ? 'locked' : severityFor(pct);

    const button = item($('providers'),'button','','provider-tab');
    button.type = 'button';
    button.role = 'tab';
    button.setAttribute('aria-selected', String(entry.id === provider?.id));
    item(button,'span','','tab-dot ' + sev);
    item(button,'span',entry.name);
    if (Number.isFinite(pct)) {
      item(button,'span',Math.round(pct) + '%','tab-metric');
    } else if (!entry.granted) {
      item(button,'span','!','tab-metric');
    }
    button.onclick = () => {
      if (provider?.id !== entry.id) {
        $('refresh-feedback').textContent = '';
        selectedDayKey = null;
        selectedHour = null;
      }
      provider = entry;
      refresh();
    };
  }

  const actionsEl = $('service-actions');
  const analyticsGrid = $('analytics-grid');
  const forecastTile = $('forecast-tile');
  const heatmapTile = $('heatmap-tile');
  const hoursTile = $('hours-tile');

  if (!provider) {
    actionsEl.hidden = true;
    $('status-banner').hidden = true;
    $('overview').replaceChildren();
    item($('overview'),'p',t('noServices'),'empty-card-msg');
    forecastTile.hidden = true;
    heatmapTile.hidden = true;
    hoursTile.hidden = true;
    return;
  }

  actionsEl.hidden = false;
  const openLink = $('open-usage');
  openLink.href = provider.custom ? httpsAddress(provider.url) : officialUsageUrl(provider.id, new URL(provider.url));
  $('refresh-now').hidden = Boolean(provider.custom || !provider.granted);

  if (provider.custom) {
    drawStatusBanner(provider, true, null, now);
    drawCustomSummary(provider);
    forecastTile.hidden = true;
    heatmapTile.hidden = true;
    hoursTile.hidden = true;
    return;
  }

  forecastTile.hidden = false;
  heatmapTile.hidden = false;
  hoursTile.hidden = false;
  analyticsGrid.hidden = false;

  const latestDiag = [...diagnostics].reverse().find(e => e.provider === provider.id) || null;
  drawStatusBanner(provider, provider.granted, latestDiag, now);

  const history = (local[historyKey]?.[provider.id] || []).filter(pt => pt.at >= now - historyRetention);
  const recent = latest[provider.id];
  const archived = options.history ? history.at(-1) : undefined;
  const point = (archived?.at || 0) > (recent?.at || 0)
    ? (provider.id === 'muse' ? {...archived,stale:true} : archived) : recent;
  const points = options.history && point ? history.filter(sample => sample.group === point.group) : [];

  const displayPoint = provider.id === 'muse' && !provider.granted && point ? {...point,stale:true} : point;
  drawSummary(displayPoint, now);
  drawForecast(points, displayPoint, now, history);
  // Patterns cover the entire retained service history; forecasts stay tied to the current account group.
  drawPatterns(history, now);
}

chrome.storage.onChanged.addListener((changes,area) => {
  if (area === 'session' && (changes[latestKey] || changes[diagnosticKey]) || area === 'local' &&
      Object.keys(changes).some(key => key === historyKey || key === preferenceKey || key.startsWith(servicePrefix))) {
    refresh().catch(() => { $('feedback').textContent = t('saveError'); });
  }
});
chrome.permissions.onAdded.addListener(() => refresh().catch(() => {}));
chrome.permissions.onRemoved.addListener(() => refresh().catch(() => {}));

refresh().catch(() => { $('feedback').textContent = t('saveError'); });
setInterval(() => refresh().catch(() => {}), 60000);
