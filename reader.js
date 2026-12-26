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
  // Only the nonce-authorized temporary document can use structural checks.
  // Radix may have a complete DOM before Chrome lays out an inactive tab.
  function museActive(el) {
    // Explicit inline hiding is different from a tab with no computed layout.
    for (let parent=el; parent; parent=parent.parentElement) {
      if (parent.style?.display === 'none' || parent.style?.visibility === 'hidden') return false;
    }
    return !el.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[data-disabled],'+
      '[data-state="inactive"],dialog:not([open]),[role="log"],article,[data-message-id],'+
      '[data-message-author-role],[contenteditable="true"],[role="textbox"],[disabled]');
  }
  function backgroundPanels() {
    return [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"],[role="menu"],[popover]')]
      .filter(el => museActive(el) && !el.closest('[data-state="closed"]'));
  }
  function backgroundSettings() {
    const panels = backgroundPanels();
    if (panels.length !== 1) return null;
    const root = panels[0];
    if (!root.matches('dialog[open],[role="dialog"][data-state="open"],[aria-modal="true"][data-state="open"],[role="dialog"][aria-modal="true"]')) return null;
    const title = root.getAttribute('aria-label') || (root.getAttribute('aria-labelledby') &&
      document.getElementById(root.getAttribute('aria-labelledby'))?.textContent);
    if (title && !/^(?:settings|설정|設定|设置)$/i.test(title.trim())) return null;
    const labels = [...root.querySelectorAll('h1,h2,h3,h4,[role="heading"],[role="tab"],button,div,p,span,label')]
      .filter(el => !el.childElementCount && museActive(el) && !el.closest('[data-state="closed"]'));
    if (!labels.some(el => /^(일반|general)$/i.test(el.textContent.trim())) ||
        labels.filter(el => /^(사용량|usage)$/i.test(el.textContent.trim())).length !== 1) return null;
    return root;
  }
  function museCardText(card) {
    // Bound both traversal and text. Skip inactive copies and form values.
    let budget = 100, text = '';
    function visit(node) {
      if (--budget < 0 || text.length > 600) return;
      if (node.nodeType === 3) {
        text += node.data.slice(0,601);
      } else if (node.nodeType === 1 && museActive(node) &&
          !node.matches('form,input,textarea,select,script,style,template,[data-state="closed"]')) {
        for (const child of node.childNodes) {
          visit(child);
          if (budget < 0 || text.length > 600) break;
        }
        if (node.matches('div,p,li,br,section')) text += '\n';
      }
    }
    visit(card);
    return budget < 0 || text.length > 600 ? null : text;
  }
  function readMuse(background=false, requireLayout=false) {
    const root = background ? backgroundSettings() : [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"]')].find(el=>el.getClientRects().length && /(?:일반|general|usage|사용량)/i.test(el.innerText)) || (/^\/settings(?:\/|$)/.test(location.pathname) ? document.querySelector('main,[role="main"]') : null);
    if (!root || (requireLayout && !museVisible(root))) return null;
    if (background && requireLayout) {
      // The approved foreground flow reads only the uniquely-identified, open,
      // actually rendered Settings dialog with the General and Usage labels.
      const title=root.getAttribute('aria-label') || (root.getAttribute('aria-labelledby') &&
        document.getElementById(root.getAttribute('aria-labelledby'))?.textContent) || '';
      if (!/^(?:settings|설정|設定|设置)$/i.test(title.trim()) || !museActive(root)) return null;
    }
    const readings = new Map();
    function readCard(card, content = card.innerText || '') {
      const reset = content.split('\n').find(line =>
        /주간.{0,14}(?:한도|사용량).{0,16}(?:재설정|초기화)|weekly.{0,20}(?:limit|allowance).{0,24}reset|resets?.{0,30}weekly/i.test(line));
      const matches = [...content.matchAll(/(?:^|[^\d.,-])(\d+(?:[.,]\d+)?)\s*%\s*(사용함|사용됨|사용|used\b|남음|잔여|remaining|left)/gi)];
      if (!/(?:주간|일주일|weekly|this week)/i.test(content) || matches.length !== 1) return false;
      const percent = Number(matches[0][1].replace(',','.'));
      const amount = /남음|잔여|remaining|left/i.test(matches[0][2]) ? +(100-percent).toFixed(2) : percent;
      if (amount < 0 || amount > 100) return false;
      const date = reset?.match(/\d{1,2}월\s*\d{1,2}일/);
      const time = card.querySelector?.('time[datetime]');
      const stamp = time && (!background || museActive(time)) && (!requireLayout || museVisible(time)) ? time.getAttribute('datetime') : null;
      const parsedAt = stamp && /(?:Z|[+-]\d\d:\d\d)$/i.test(stamp) ? Date.parse(stamp) : parseResetTimestamp(reset || '');
      readings.set(amount, {label: date?.[0] || (background ? null : reset?.trim().slice(0,100)) || null, at: parsedAt || null});
      return true;
    }
    for (const heading of root.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,p,span,label')) {
      if (heading.childElementCount || !/^(사용량|usage)$/i.test(heading.textContent.trim()) ||
          (background ? !museActive(heading) || heading.closest('[data-state="closed"]') || (requireLayout && !museVisible(heading)) :
            !heading.getClientRects().length || getComputedStyle(heading).visibility === 'hidden')) continue;
      if (background) {
        let card = heading.parentElement;
        for (let depth=0; depth<5 && card && card!==root; depth++,card=card.parentElement) {
          if (card.matches('form,[role="tabpanel"]')) break;
          // Live foreground proof: the Settings Usage heading's immediate visible
          // card contains the weekly percentage in rendered innerText. Structural
          // text traversal can be empty despite this rendered, exact scoped card.
          // Never climb outside the verified Settings dialog or read an inactive card.
          if (requireLayout && (!museActive(card) || !museVisible(card) || card.closest('[data-state="closed"]'))) break;
          const text = requireLayout ? card.innerText : museCardText(card);
          if (typeof text !== 'string' || text.length > 600) break;
          if (/(?:주간|일주일|weekly|this week)/i.test(text) && text.includes('%')) {
            readCard(card,text);
            break;
          }
        }
        continue;
      }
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
  function museVisible(el) {
    return el.getClientRects().length && getComputedStyle(el).visibility === 'visible' &&
      !el.closest('[hidden],[inert],[aria-hidden="true"]');
  }
  function openMusePanels() {
    // :popover-open is unsupported on older Chrome versions.
    return [...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"],[role="menu"],[popover]')].filter(museVisible);
  }
  function museLabel(el) {
    const ids = el.getAttribute('aria-labelledby');
    const labelled = ids?.split(/\s+/).map(id => document.getElementById(id)?.textContent).join(' ').trim();
    return (el.getAttribute('aria-label') || labelled || el.innerText || el.getAttribute('title') || '').trim();
  }
  function safeMuseControl(el, background=false) {
    return (background ? museActive(el) : museVisible(el)) && !el.disabled && !el.form &&
      !el.closest('form,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="log"],article,' +
        '[data-message-id],[data-message-author-role],[aria-disabled="true"],[data-disabled],a[href]');
  }
  function museSettingsTriggers(background) {
    if (background) return [...document.querySelectorAll('button[aria-haspopup="menu"]')].filter(el =>
      /^(?:settings|설정|設定|设置)$/i.test((el.getAttribute('aria-label') || '').trim()));
    return [...document.querySelectorAll('button[aria-haspopup="menu"]')].filter(el =>
      museVisible(el) && /^(?:settings|설정|設定|设置)$/i.test(museLabel(el)));
  }
  function readyMuseTrigger(el, background) {
    if (background) return safeMuseControl(el,true) && !el.matches('[role]:not([role="button"])') &&
      el.getAttribute('data-state') === 'closed' &&
      el.getAttribute('aria-expanded') === 'false' &&
      !el.parentElement?.closest('[data-state="closed"],[role="menu"],[role="dialog"]');
    if (!safeMuseControl(el) || el.getAttribute('aria-expanded') === 'true' ||
        el.getAttribute('data-state') === 'open' ||
        !(el.getAttribute('data-state') === 'closed' || el.getAttribute('aria-expanded') === 'false')) return false;
    const box = el.getBoundingClientRect();
    const x = box.left + box.width/2, y = box.top + box.height/2;
    return box.width > 0 && box.height > 0 && x >= 0 && x < innerWidth/2 && y > innerHeight/2 && y < innerHeight;
  }
  function ownsMuseMenu(trigger, menu, background, foregroundRead=false) {
    if (!menu.matches('[role="menu"]')) return false;
    const controls = trigger.getAttribute('aria-controls');
    const labels = menu.getAttribute('aria-labelledby')?.split(/\s+/);
    // Production UI: a visibly expanded Radix trigger may retain data-state="closed"
    // while the reciprocal ARIA-linked menu is already open. Only the explicit
    // foreground one-click flow may use this stricter reciprocal proof.
    if (foregroundRead) return trigger.getAttribute('aria-expanded') === 'true' &&
      ['open','closed'].includes(trigger.getAttribute('data-state')) &&
      typeof controls === 'string' && controls.length > 0 && controls === menu.id &&
      !!trigger.id && !!labels?.includes(trigger.id) && menu.getAttribute('data-state') === 'open' &&
      museActive(trigger) && museVisible(trigger) && safeMuseControl(trigger,true) &&
      !trigger.parentElement?.closest('[data-state="closed"],[role="menu"],[role="dialog"]') &&
      museActive(menu) && museVisible(menu) && !menu.closest('[data-state="closed"]');
    if (background && (!(controls || labels) || trigger.getAttribute('aria-expanded') !== 'true' ||
        trigger.getAttribute('data-state') !== 'open' ||
        ![null,'open'].includes(menu.getAttribute('data-state')))) return false;
    if (controls || labels) return (!controls || controls === menu.id) && (!labels || labels.includes(trigger.id));
    return (trigger.getAttribute('aria-expanded') === 'true' || trigger.getAttribute('data-state') === 'open') &&
      museLabel(menu) === museLabel(trigger);
  }
  function museControl(root, selector, label, trustedId) {
    const matches = [...root.querySelectorAll(selector)].filter(el =>
      safeMuseControl(el) &&
      ((trustedId && trustedId.test(el.getAttribute('data-testid') || '')) ||
        label.test(museLabel(el))));
    return matches.length === 1 ? matches[0] : null;
  }
  // In-page refresh may close only a Settings dialog opened by that explicit
  // click. The dashboard's temporary-tab path keeps its existing ownership rules.
  const museSettingsTitle=/^(?:settings|설정|設定|设置)$/i;
  function visibleMuseSettingsDialog() {
    const dialogs=openMusePanels().filter(el=>el.matches('dialog[open],[role="dialog"],[aria-modal="true"]') &&
      museVisible(el) && museActive(el) && !el.closest('[data-state="closed"]'));
    if (dialogs.length!==1) return null;
    const dialog=dialogs[0];
    if (!dialog.matches('dialog[open],[role="dialog"][data-state="open"],[aria-modal="true"][data-state="open"],[role="dialog"][aria-modal="true"]')) return null;
    const label=dialog.getAttribute('aria-label') || (dialog.getAttribute('aria-labelledby')||'').split(/\s+/)
      .map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
    return museSettingsTitle.test((label||'').trim()) ? dialog : null;
  }
  function ownedDialogCloseButton(dialog) {
    const label=/^(?:close(?: settings)?|settings close|닫기|설정 닫기|閉じる|設定を閉じる|关闭|關閉|关闭设置|關閉設定|schließen|fermer|cerrar|fechar|închide|chiudi)$/i;
    const knownSlot=/^(?:dialog-close|settings-close-button|settings-dialog-close)$/i;
    const matches=[...dialog.querySelectorAll('button,[role="button"]')].filter(el=>
      safeMuseControl(el,true) && museVisible(el) && !el.closest('[data-state="closed"]') &&
      el.closest('[role="dialog"],dialog,[aria-modal="true"]')===dialog &&
      el.getAttribute('type')!=='submit' &&
      ([el.getAttribute('aria-label'),el.getAttribute('title'),el.innerText,el.textContent].some(value=>label.test((value||'').trim())) ||
        knownSlot.test(el.getAttribute('data-slot')||el.getAttribute('data-testid')||'')));
    return matches.length===1 ? matches[0] : null;
  }
  globalThis.checkCurrentMuseUsage = async function(stillCurrent, background=false, foregroundRead=false, inlineRestore=false) {
    let interrupted = false;
    const interrupt = event => { if (event.isTrusted) interrupted = true; };
    const events = ['pointerdown','keydown','wheel','visibilitychange','input'];
    for (const type of events) document.addEventListener(type,interrupt,true);
    const start = Date.now();
    const settings = /^(?:settings|설정|設定|设置)(?:\s*(?:Ctrl|⌘)\s*\+?\s*,)?$/i;
    const navigation = ':is(nav,aside,header,[role="navigation"],[role="banner"]) button';
    let phase = 'idle', trigger, fallbackAt = 0;
    const strictMode=background||inlineRestore, strictVisible=foregroundRead||inlineRestore;
    const initialPanels=inlineRestore?openMusePanels():[];
    let ownedDialog=null, ownedMenu=null, cleanupAttempted=false;
    const mayRestore=async()=>inlineRestore && !interrupted && !document.hidden && document.hasFocus() &&
      await stillCurrent() && !interrupted && !document.hidden && document.hasFocus();
    function captureOwnedDialog() {
      if(!inlineRestore || initialPanels.length || phase!=='settings' || interrupted || ownedDialog)return;
      const candidate=visibleMuseSettingsDialog();
      if(candidate && openMusePanels().every(panel=>panel===candidate||panel===ownedMenu)) ownedDialog=candidate;
    }
    async function closeOwnedDialog() {
      cleanupAttempted=true;
      if(!await mayRestore())return 'interrupted';
      if(!ownedDialog || visibleMuseSettingsDialog()!==ownedDialog ||
          openMusePanels().some(panel=>panel!==ownedDialog&&panel!==ownedMenu))return 'failed';
      const button=ownedDialogCloseButton(ownedDialog);
      if(!button || !await mayRestore() || visibleMuseSettingsDialog()!==ownedDialog || ownedDialogCloseButton(ownedDialog)!==button) return 'failed';
      button.click();
      const deadline=Date.now()+1800;
      while(Date.now()<deadline){
        if(!await mayRestore())return 'interrupted';
        if(!openMusePanels().includes(ownedDialog) && !visibleMuseSettingsDialog() &&
            (!ownedMenu||!openMusePanels().includes(ownedMenu)))return 'closed';
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      return 'failed';
    }
    async function closeOwnedMenu() {
      cleanupAttempted=true;
      if(!await mayRestore() || !ownedMenu || !trigger || !museVisible(trigger) ||
          openMusePanels().length!==1||openMusePanels()[0]!==ownedMenu ||
          !ownsMuseMenu(trigger,ownedMenu,true,true))return 'failed';
      const box=trigger.getBoundingClientRect();
      trigger.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,
        pointerType:'mouse',isPrimary:true,button:0,buttons:1,ctrlKey:false,
        clientX:box.left+box.width/2,clientY:box.top+box.height/2}));
      const deadline=Date.now()+1200;
      while(Date.now()<deadline){
        if(!await mayRestore())return 'interrupted';
        if(!openMusePanels().includes(ownedMenu))return 'closed';
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      return 'failed';
    }
    async function finishRead(data) {
      if(!inlineRestore)return data;
      if(!await mayRestore())return {reason:'museDeferred',restoreState:'interrupted'};
      if(initialPanels.length || phase==='idle'||phase==='observe')return {...data,restoreState:'preexisting'};
      captureOwnedDialog();
      const restoreState=ownedDialog?await closeOwnedDialog():'failed';
      if(restoreState==='interrupted')return {reason:'museDeferred',restoreState};
      return {...data,restoreState};
    }
    try {
      while (Date.now()-start < (background ? 18000 : 7000)) {
        const current = background ? await stillCurrent() : stillCurrent();
        if (interrupted || !current || (foregroundRead ? (document.hidden || !document.hasFocus()) :
            background ? !document.hidden : document.hidden || !document.hasFocus())) return {reason:'museDeferred'};
        if (/^\/(?:auth|login|logout|sign-in|signin|signup)(?:\/|$)/i.test(location.pathname) ||
            [...document.querySelectorAll('[data-testid="login-button"],a[href="/login"],a[href="/signin"]')].some(background ? museActive : museVisible) ||
            museControl(document,'header button,nav button,main button',/^(?:log in|sign in|로그인|ログイン|登录)$/i)) {
          return {reason:'museLogin'};
        }
        if (background && location.href !== 'https://muse.ai/') return {reason:'museDeferred'};
        captureOwnedDialog();
        const data = readMuse(strictMode,strictVisible);
        if (data) return await finishRead(data);
        const panels = strictMode ? backgroundPanels().filter(el=>!strictVisible||museVisible(el)) : openMusePanels();
        // Existing settings may still be rendering. Only observe them, even if
        // they disappear. Never synthesize Escape or dismiss any panel.
        if (phase === 'idle' && (panels.length || /^\/settings(?:\/|$)/.test(location.pathname) ||
            document.querySelector('button[aria-expanded="true"][aria-haspopup="menu"]'))) phase = 'observe';
        if (phase === 'idle') {
          const editor = document.activeElement;
          // Empty auto-focused composers are common on a newly opened tab.
          // Never inspect a draft or dispatch a shortcut to an editor.
          const editing = editor?.matches('input,textarea,[contenteditable="true"]');
          if (editing && !editor.matches('textarea:placeholder-shown,[contenteditable="true"]:empty')) {
            return {reason:'museDeferred'};
          }
          const triggers = museSettingsTriggers(strictMode);
          if (triggers.length === 1 && readyMuseTrigger(triggers[0],strictMode) && (!strictVisible||museVisible(triggers[0]))) {
            trigger = triggers[0];
            phase = 'radix';
            fallbackAt = Date.now()+600;
            const box = background&&!inlineRestore ? {left:0,top:0,width:0,height:0} : trigger.getBoundingClientRect();
            trigger.dispatchEvent(new PointerEvent('pointerdown',{
              bubbles:true,cancelable:true,composed:true,pointerType:'mouse',isPrimary:true,
              button:0,buttons:1,ctrlKey:false,clientX:box.left+box.width/2,clientY:box.top+box.height/2
            }));
          } else if (!strictMode && !triggers.length) {
            const direct = museControl(document,navigation+':not([aria-haspopup])',settings);
            const menu = museControl(document,navigation+',button[aria-haspopup="menu"],button[data-testid="user-menu-button"],button[data-testid="accounts-profile-button"]',
              /^(?:user menu|account menu|profile menu|account|profile|사용자 메뉴|계정 메뉴|프로필 메뉴|프로필|계정|プロフィール|アカウント|个人资料|账户)$/i, /^(user-menu-button|accounts-profile-button)$/);
            if (direct) { phase = 'settings'; direct.click(); }
            else if (menu) { phase = 'menu'; menu.click(); }
            else if (!background && !editing && Date.now()-start >= 3000) {
              phase = 'shortcut';
              document.body.dispatchEvent(new KeyboardEvent('keydown',{
                key:',',code:'Comma',ctrlKey:true,bubbles:true,cancelable:true,composed:true
              }));
            }
          }
        } else if (phase === 'radix') {
          // Radix portals the menu outside the trigger. Match the live ARIA
          // relationship and never toggle again once opening has started.
          if (panels.length || trigger.getAttribute('aria-expanded') === 'true' ||
              trigger.getAttribute('data-state') === 'open') fallbackAt = 0;
          if (panels.length === 1 && ownsMuseMenu(trigger,panels[0],strictMode,strictVisible)) {
            if(inlineRestore&&!initialPanels.length&&!ownedMenu)ownedMenu=panels[0];
            const items = strictMode ? [...panels[0].querySelectorAll('[role="menuitem"]')].filter(el =>
              safeMuseControl(el,true) && (!strictVisible||museVisible(el)) && !el.closest('[data-state="closed"]') &&
              el.closest('[role="menu"]') === panels[0] &&
              settings.test((el.getAttribute('aria-label') || el.innerText || el.textContent || '').trim())) : [];
            const item = strictMode ? (items.length === 1 ? items[0] : null)
              : museControl(panels[0],'[role="menuitem"]',settings);
            if (item) { phase = 'settings'; item.click(); }
          } else if (fallbackAt && Date.now() >= fallbackAt) {
            fallbackAt = 0;
            const current = museSettingsTriggers(strictMode);
            if (current.length === 1 && current[0] === trigger && readyMuseTrigger(trigger,strictMode) && (!strictVisible||museVisible(trigger))) trigger.click();
          }
        } else if (phase === 'menu' && panels.length === 1 && panels[0].matches('[role="menu"],[popover]')) {
          const item = museControl(panels[0],'button,[role="menuitem"]',settings);
          if (item) { phase = 'settings'; item.click(); }
        }
        await new Promise(resolve => setTimeout(resolve,200));
      }
      return {reason:phase === 'observe' ? 'museDeferred' : (phase === 'menu' || phase === 'radix') ? 'museSettingsMissing'
        : phase === 'settings' || (background ? backgroundPanels() : openMusePanels()).length ? 'museUsageMissing' : 'museShortcutFailed'};
    } finally {
      if(inlineRestore&&!cleanupAttempted&&!interrupted&&!initialPanels.length){
        captureOwnedDialog();
        if(ownedDialog) await closeOwnedDialog().catch(()=>{});
        else if(ownedMenu) await closeOwnedMenu().catch(()=>{});
      }
      for (const type of events) document.removeEventListener(type,interrupt,true);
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
