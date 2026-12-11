// Read period totals only in the separate usage view.
(() => {
  const periods = [/5[\s-]*(?:시간|hours?|hr?s?\b)|five[- ]hours?/i, /주간|일주일|1\s*주|주\s*단위|weekly|week\b/i];
  const localTime=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const monthNames = {jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
  const weekdayNames = {sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6,'일':0,'월':1,'화':2,'수':3,'목':4,'금':5,'토':6};
  function parseClockTime(text) {
    const ko = text.match(/(오전|오후)\s*(\d{1,2})\s*(?::|시)\s*(\d{1,2})?/);
    if (ko) {
      let h = Number(ko[2]), m = Number(ko[3] || 0);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        if (ko[1] === '오후' && h < 12) h += 12;
        if (ko[1] === '오전' && h === 12) h = 0;
        return {h, m};
      }
    }
    const en12 = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (en12) {
      let h = Number(en12[1]), m = Number(en12[2] || 0);
      if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
        const pm = en12[3].toLowerCase() === 'pm';
        if (pm && h < 12) h += 12;
        if (!pm && h === 12) h = 0;
        return {h, m};
      }
    }
    const h24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (h24) return {h: Number(h24[1]), m: Number(h24[2])};
    return null;
  }
  function parseResetTimestamp(raw, now = Date.now()) {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    if (!text) return null;
    const maxHorizon = 8 * 86400000;
    const valid = ts => Number.isFinite(ts) && ts > now && ts < now + maxHorizon ? ts : null;

    // 1. Relative durations (Korean & English)
    const koRel = text.match(/((?:\d+\s*(?:일|시간|분|초)\s*)+)(?:후|뒤|남음)/);
    if (koRel) {
      const units = {'일':86400,'시간':3600,'분':60,'초':1};
      const sec = [...koRel[1].matchAll(/(\d+)\s*(일|시간|분|초)/g)].reduce((s,m)=>s+Number(m[1])*units[m[2]],0);
      if (sec > 0) return valid(now + sec * 1000);
    }
    const enRel = text.match(/(?:\bin\s+)((?:\d+\s*(?:days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|[dhms]\b)\s*[, ]*)+)/i);
    if (enRel) {
      const units = {d:86400,h:3600,m:60,s:1};
      const sec = [...enRel[1].matchAll(/(\d+)\s*([dhms])[a-z]*/gi)].reduce((s,m)=>s+Number(m[1])*units[m[2].toLowerCase()],0);
      if (sec > 0) return valid(now + sec * 1000);
    }

    const clock = parseClockTime(text);
    const base = new Date(now);

    // 2. Explicit month + day (Korean or English)
    const koDate = text.match(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/);
    const enDate = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i);
    if (koDate || enDate) {
      const year = Number((koDate ? koDate[1] : enDate[3]) || base.getFullYear());
      const month = koDate ? Number(koDate[2]) - 1 : monthNames[enDate[1].toLowerCase().slice(0,3)];
      const day = Number(koDate ? koDate[3] : enDate[2]);
      if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        const d = new Date(year, month, day, clock ? clock.h : 0, clock ? clock.m : 0, 0, 0);
        if (!(koDate ? koDate[1] : enDate[3]) && d.getTime() < now - 12 * 3600000) d.setFullYear(year + 1);
        return valid(d.getTime());
      }
    }

    // 3. Today / Tomorrow
    if (/내일|tomorrow/i.test(text)) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, clock ? clock.h : 0, clock ? clock.m : 0, 0, 0);
      return valid(d.getTime());
    }
    if (/오늘|today/i.test(text) && clock) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), clock.h, clock.m, 0, 0);
      return valid(d.getTime());
    }

    // 4. Weekday (e.g. Claude "Thu 10:00 AM", "목요일 오전 10:00")
    const enDay = text.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
    const koDay = text.match(/(일|월|화|수|목|금|토)(?:요일)?(?=\s|$|에|까지|,)/);
    if (enDay || koDay) {
      const target = enDay ? weekdayNames[enDay[1].toLowerCase().slice(0,3)] : weekdayNames[koDay[1]];
      if (Number.isInteger(target)) {
        let diff = (target - base.getDay() + 7) % 7;
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diff, clock ? clock.h : 0, clock ? clock.m : 0, 0, 0);
        if (d.getTime() <= now) d.setDate(d.getDate() + 7);
        return valid(d.getTime());
      }
    }

    // 5. Time only (e.g. Gemini "오후 11:20", "11:20 PM")
    if (clock) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), clock.h, clock.m, 0, 0);
      if (d.getTime() <= now - 60000) d.setDate(d.getDate() + 1);
      return valid(d.getTime());
    }
    return null;
  }
  function resetLabel(ms){
    const date=new Date(ms);
    return Number.isFinite(date.getTime()) && ms>0 ? localTime.format(date) : null;
  }
  function readQuota(scope) {
    const found = [new Set(), new Set()];
    const resets=[null,null], resetAt=[null,null];
    for (const el of scope.querySelectorAll('div,section,li,p,span,article,tr')) {
      if (!el.getClientRects().length || el.childElementCount > 12 || el.textContent.length > 400) continue;
      const s = el.innerText || '';
      const labelText=s.replace(/(?:\d+\s*(?:일|시간|분|초)\s*)+후\s*(?:초기화|재설정)/g,'').replace(/resets?\s+in\s+(?:(?:\d+\s*(?:days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|[dhms]\b)\s*[, ]*)+)/gi,'');
      const labels = periods.map(re => re.test(labelText));
      if (labels[0] === labels[1]) continue;
      const percentages = [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)];
      if (percentages.length !== 1) continue;
      const n = Number(percentages[0][1].replace(',','.'));
      if (n > 100) continue;
      let value;
      if (/남음|남았|남은|잔여|remaining|\bleft\b/i.test(s)) value = n;
      else if (/사용됨|사용함|소진|%\s*사용|\bused\b|consumed/i.test(s)) value = +(100-n).toFixed(2);
      else continue;
      const index=labels[0]?0:1;
      found[index].add(value);
      if(/reset|초기화|재설정/i.test(s)){
        const stamp=el.querySelector?.('time[datetime]')?.getAttribute('datetime');
        const relative=s.match(/((?:\d+\s*(?:일|시간|분|초)\s*)+)후\s*(?:초기화|재설정)/);
        if(relative){
          const units={'일':86400,'시간':3600,'분':60,'초':1};
          const seconds=[...relative[1].matchAll(/(\d+)\s*(일|시간|분|초)/g)]
            .reduce((total,m)=>total+Number(m[1])*units[m[2]],0);
          resetAt[index]=Date.now()+seconds*1000;
          resets[index]='약 '+resetLabel(resetAt[index]);
        }
        const english=s.match(/resets?\s+in\s+((?:\d+\s*(?:days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|[dhms]\b)\s*[, ]*)+)/i);
        if (!relative && english) {
          const units={d:86400,h:3600,m:60,s:1};
          const seconds=[...english[1].matchAll(/(\d+)\s*([dhms])[a-z]*/gi)].reduce((sum,m)=>sum+Number(m[1])*units[m[2].toLowerCase()],0);
          if(seconds>0){resetAt[index]=Date.now()+seconds*1000;resets[index]=resetLabel(resetAt[index]);}
        }
        if(stamp && /(?:Z|[+-]\d\d:\d\d)$/i.test(stamp)) {
          resetAt[index]=Date.parse(stamp);
          resets[index]=resetLabel(resetAt[index]);
        }
        if(!resetAt[index]) {
          const parsed=parseResetTimestamp(s);
          if(parsed){resetAt[index]=parsed;resets[index]=resetLabel(parsed);}
        }
      }
    }
    return {values:found.map(values => values.size === 1 ? [...values][0] : null),resets,resetAt};
  }
  function labeledUsagePercent(scope, explicit) {
    const amounts = new Set([...explicit].filter(n => Number.isFinite(n) && n >= 0 && n <= 100));
    if (amounts.size) return amounts.size === 1 ? [...amounts][0] : null;
    // Use a labeled usage indicator only when it explicitly describes its
    // percentage as used or remaining. A generic progress bar may mean loading.
    for (const indicator of scope.querySelectorAll?.('[role="progressbar"][aria-valuetext],progress[aria-valuetext]') || []) {
      const description = indicator.getAttribute('aria-valuetext') || '';
      const match = description.match(/^\s*(\d+(?:[.,]\d+)?)\s*%\s*(used|remaining|left|사용됨|사용|남음|잔여)\s*$/i);
      if (!match || !indicator.getClientRects().length) continue;
      const percent = Number(match[1].replace(',','.'));
      if (percent > 100) continue;
      amounts.add(/remaining|left|남음|잔여/i.test(match[2]) ? +(100-percent).toFixed(2) : percent);
    }
    return amounts.size === 1 ? [...amounts][0] : null;
  }
  function readGemini(scope) {
    const labels = [/현재\s*사용량|current\s+usage/i, /주간\s*한도|weekly\s+limit/i];
    const values = [null, null], resets = [null, null], resetAt = [null, null];
    for (const el of scope.querySelectorAll('*')) {
      if (!el.getClientRects().length || el.textContent.length > 400) continue;
      const text = el.innerText || '';
      const matches = labels.map(label => label.test(text));
      if (matches[0] === matches[1]) continue;
      const i = matches[0] ? 0 : 1;
      const percentages = [...text.matchAll(/(?:^|[^\d.,-])(\d+(?:[.,]\d+)?)\s*%\s*(사용됨|사용|used|remaining|left|남음|잔여)/gi)];
      const amount = labeledUsagePercent(el,percentages.map(([,number,label]) => {
        const percentage = Number(number.replace(',','.'));
        return /remaining|left|남음|잔여/i.test(label) ? +(100-percentage).toFixed(2) : percentage;
      }));
      if (amount === null) continue;
      values[i] = amount;
      const ko = text.match(/((?:(?:\d{1,2}월\s*\d{1,2}일|내일|오늘)\s*)?(?:(?:오전|오후)\s*)?\d{1,2}:\d{2})\s*에?\s*초기화/);
      const en = text.match(/\bresets?\s+(?:at\s+|on\s+|in\s+)?([^\n%]{1,65}?)(?=\s+\d+(?:\.\d+)?\s*%|\n|$)/i);
      if (ko || en) resets[i] = (ko || en)[1].trim().replace(/\s+/g,' ');
      const stamp = el.querySelector('time[datetime]')?.getAttribute('datetime');
      if (stamp && /(?:Z|[+-]\d\d:\d\d)$/i.test(stamp)) resetAt[i] = Date.parse(stamp);
      else if (resets[i]) resetAt[i] = parseResetTimestamp(resets[i]);
    }
    return {values,resets,resetAt,note:values.some(Number.isFinite) ? 'Gemini 사용량 화면에서 확인했습니다.' : '현재 사용량과 주간 한도 카드를 읽지 못했습니다.'};
  }
  function readClaude(scope) {
    const headings = [
      /^(?:current session|현재 세션|現在のセッション|当前会话|目前工作階段)$/i,
      /^(?:all models|모든 모델|すべてのモデル|所有模型)$/i
    ];
    const usedText = /(?:^|[^\d.,-])(\d+(?:[.,]\d+)?)\s*%\s*(?:used|사용(?:됨)?|使用済み|使用了?|已使用)|(?:used|사용량|使用済み|已使用)\s*[:：]?\s*(\d+(?:[.,]\d+)?)\s*%/gi;
    const values = [null,null], resets = [null,null], resetAt = [null,null];
    for (const heading of scope.querySelectorAll('h2,h3,h4,p,span,div,[role="heading"]')) {
      if (heading.childElementCount || !heading.getClientRects().length) continue;
      const index = headings.findIndex(pattern => pattern.test(heading.textContent.trim()));
      if (index === -1) continue;
      for (let row = heading.parentElement, depth = 0; row && row !== scope && depth < 5; row = row.parentElement, depth++) {
        const text = row.innerText || '';
        if (text.length > 420 || /sonnet only|extra usage|추가 사용량/i.test(text)) break;
        const matches = [...text.matchAll(usedText)];
        const amount = labeledUsagePercent(row,matches.map(match => Number((match[1] || match[2]).replace(',','.'))));
        if (amount === null) continue;
        values[index] = amount;
        const reset = text.split('\n').find(line => /reset|재설정|초기화|リセット|重置/i.test(line));
        if (reset) resets[index] = reset.trim().slice(0,100);
        const stamp = row.querySelector('time[datetime]')?.getAttribute('datetime');
        if (stamp && /(?:Z|[+-]\d\d:\d\d)$/i.test(stamp)) resetAt[index] = Date.parse(stamp);
        else if (reset && /resets?\s+in|후\s*(?:재설정|초기화)/i.test(reset)) {
          const units = {d:86400,h:3600,m:60,'일':86400,'시간':3600,'분':60};
          const seconds = [...reset.matchAll(/(\d+)\s*(days?|hours?|hrs?|minutes?|mins?|d\b|h\b|m\b|일|시간|분)/gi)]
            .reduce((sum,match)=> sum + Number(match[1]) * (units[match[2]] || units[match[2].toLowerCase()[0]] || 0),0);
          if (seconds > 0) resetAt[index] = Date.now()+seconds*1000;
        }
        if (!resetAt[index] && reset) resetAt[index] = parseResetTimestamp(reset);
        break;
      }
    }
    return {values,resets,resetAt,note:values.some(Number.isFinite)
      ? 'Claude 사용량 화면에서 확인했습니다.'
      : 'Claude 계정의 사용량 화면에서 수치를 확인할 수 없습니다.'};
  }
  function readMuse() {
    const root = [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"]')].find(el=>el.getClientRects().length && /(?:일반|general|usage|사용량)/i.test(el.innerText)) || (/^\/settings(?:\/|$)/.test(location.pathname) ? document.querySelector('main,[role="main"]') : null);
    if (!root) return null;
    const readings = new Map();
    function readCard(card) {
      const content = card.innerText || '';
      const reset = content.split('\n').find(line =>
        /주간.{0,14}(?:한도|사용량).{0,16}(?:재설정|초기화)|weekly.{0,20}(?:limit|allowance).{0,24}reset|resets?.{0,30}weekly/i.test(line));
      const matches = [...content.matchAll(/(?:^|[^\d.,-])(\d+(?:[.,]\d+)?)\s*%\s*(사용함|사용됨|사용|used\b|남음|잔여|remaining|left)/gi)];
      if (!/(?:주간|일주일|weekly|this week)/i.test(content) || matches.length !== 1) return false;
      const percent = Number(matches[0][1].replace(',','.'));
      const amount = /남음|잔여|remaining|left/i.test(matches[0][2]) ? +(100-percent).toFixed(2) : percent;
      if (amount < 0 || amount > 100) return false;
      const date = reset?.match(/\d{1,2}월\s*\d{1,2}일/);
      const stamp = card.querySelector?.('time[datetime]')?.getAttribute('datetime');
      const parsedAt = stamp && /(?:Z|[+-]\d\d:\d\d)$/i.test(stamp) ? Date.parse(stamp) : parseResetTimestamp(reset || '');
      readings.set(amount, {label: date?.[0] || reset?.trim().slice(0,100) || null, at: parsedAt || null});
      return true;
    }
    for (const heading of root.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,p,span,label')) {
      if (heading.childElementCount || !/^(사용량|usage)$/i.test(heading.textContent.trim()) ||
          !heading.getClientRects().length || getComputedStyle(heading).visibility === 'hidden') continue;
      const dialog = heading.closest('[role="dialog"],dialog');
      for (let card=heading.parentElement; card; card=card.parentElement) {
        if (!dialog && (card.innerText || '').length > 600) break;
        if (readCard(card) || card === dialog || card === root) break;
      }
    }
    if (readings.size !== 1) return null;
    const [amount,resetInfo] = readings.entries().next().value;
    return {values:[null,amount],resets:[null,resetInfo.label],resetAt:[null,resetInfo.at],time:Date.now()};
  }
  const museDialogSelector = 'dialog[open],[role="dialog"],[aria-modal="true"],[role="menu"],[popover]:popover-open';
  function openMusePanels() {
    return [...document.querySelectorAll(museDialogSelector)].filter(el => el.getClientRects().length);
  }
  globalThis.checkCurrentMuseUsage = async function(stillCurrent) {
    const existing = readMuse();
    if (existing) return existing;
    // An existing modal belongs to the user. Leave it open, including while its data loads.
    if (openMusePanels().length || document.hidden || !document.hasFocus()) return {reason:'museDeferred'};
    let interrupted = false;
    const interrupt = event => { if (event.isTrusted) interrupted = true; };
    const events = ['pointerdown','keydown','wheel','visibilitychange'];
    for (const type of events) document.addEventListener(type,interrupt,true);
    let owned = null;
    const keyEvent = (key,code,ctrlKey) => new KeyboardEvent('keydown',{
      key,code,ctrlKey,bubbles:true,cancelable:true,composed:true
    });
    try {
      (document.activeElement || document.body).dispatchEvent(keyEvent(',','Comma',true));
      const start = Date.now();
      while (Date.now()-start < 6000 && stillCurrent() && !document.hidden && document.hasFocus() && !interrupted) {
        const panels = openMusePanels();
        const settings = panels.find(el => /(?:보안 저장소|데이터 관리|secure storage|data controls)/i.test(el.innerText) &&
          /(?:일반|general)/i.test(el.innerText));
        if (settings) owned = settings;
        const data = readMuse();
        if (data) return data;
        await new Promise(resolve => setTimeout(resolve,200));
      }
      return {reason:interrupted ? 'museDeferred' : owned ? 'museUsageMissing' : 'museShortcutFailed'};
    } finally {
      for (const type of events) document.removeEventListener(type,interrupt,true);
      if (owned && stillCurrent() && !interrupted && !document.hidden && document.hasFocus() &&
          openMusePanels().at(-1) === owned) {
        const focus = document.activeElement;
        (owned.contains(focus) ? focus : owned).dispatchEvent(keyEvent('Escape','Escape',false));
      }
    }
  };
  globalThis.__parseResetTimestamp = parseResetTimestamp;
  globalThis.readVisiblePlanUsage = () => {
    if(location.origin==='https://muse.ai') return readMuse();
    const gemini = location.origin==='https://gemini.google.com';
    const pathname = gemini ? /^(?:\/u\/\d+)?\/usage\/?$/ : /^\/settings\/usage\/?$/;
    const dialog = location.origin==='https://chatgpt.com' ? [...document.querySelectorAll('dialog[open],[role="dialog"]')].find(el=>el.getClientRects().length && /(?:플랜 사용 한도|plan usage limits|5[ -]*(?:시간|hours?))/i.test(el.innerText) && /(?:주간|weekly)/i.test(el.innerText)) : null;
    if(!pathname.test(location.pathname) && !dialog) return null;
    const scope = dialog || document.querySelector('main,[role="main"]') || (pathname.test(location.pathname) ? document.body : null);
    if(!scope) return null;
    const quota = gemini ? readGemini(scope) : location.origin==='https://claude.ai' ? readClaude(scope) : readQuota(scope);
    return quota.values.some(Number.isFinite) ? {...quota,time:Date.now(),note:'현재 열린 사용량 화면에서 확인했습니다.'} : null;
  };
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if(sender.id!==chrome.runtime.id) return;
    if(message.type!=='read-usage') return;
    const google = location.hostname === 'gemini.google.com';
    if (!google && !/(?:^|[\/#])(?:settings[\/#]+(?:usage|billing)|usage)(?:[/?#]|$)/i.test(location.pathname+location.hash)) {
      reply({reason:'wrongPage'}); return;
    }
    if (location.origin==='https://claude.ai') {
      reply(readClaude(document.querySelector('main,[role="main"]') || document.body));
      return;
    }
    if (google) {
      if (!/\/usage\/?$/.test(location.pathname)) {
        reply({reason:'wrongPage'});
      } else {
        reply(readGemini(document.querySelector('main,[role="main"]') || document.body));
      }
      return;
    }
    if(location.pathname!=='/settings/usage' && location.pathname!=='/settings/usage/') {reply({reason:'wrongPage'});return;}
    const quota=globalThis.readVisiblePlanUsage();
    reply(quota || {reason:'missingQuota'});
  });
})();
