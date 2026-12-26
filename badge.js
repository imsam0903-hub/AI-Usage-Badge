(async () => {
  const provider = providerFor(location.origin);
  if (!provider) return;
  const keyForService = serviceKey(provider.id);
  let language = usageLanguage();
  const t = key => usageText(language,key);
  let enabled = false;
  const lifetime = new AbortController();
  const pageListener = {signal:lifetime.signal};
  let scanInterval, configInterval, scheduledScan;
  function retire() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    enabled = false;
    generation++;
    configEpoch++;
    observer.disconnect();
    clearInterval(scanInterval);
    clearInterval(configInterval);
    clearTimeout(scheduledScan);
    clearTimeout(settleTimer);
    clearTimeout(chatTurnTimer);
    host.remove();
    slot.remove();
  }
  function connected() {
    if (lifetime.signal.aborted) return false;
    try {
      if (chrome.runtime?.id) return true;
    } catch (error) {
      if (!isOutdatedUsageTab(error)) throw error;
    }
    retire();
    return false;
  }
  async function notifyWorker(message) {
    if (!connected()) return;
    try {
      await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (isOutdatedUsageTab(error)) retire();
    }
  }
  let placement = 'disabled';
  const gemini = provider.id === 'gemini';
  const claude = provider.id === 'claude';
  const muse = provider.id === 'muse';
  let museUserTouched=false,museInteractionEpoch=0;
  if(muse)for(const eventType of ['pointerdown','keydown','wheel','input']){
    document.addEventListener(eventType,event=>{if(event.isTrusted){museUserTouched=true;museInteractionEpoch++;}},true);
  }
  const cornerPlacement = claude || muse;
  const nameKeys = [gemini ? 'current' : 'session','weekly'];
  const selectors = gemini
    ? ['a[href*="accounts.google.com/SignOutOptions"]', '[aria-label*="Google 계정"]', '[aria-label*="Google Account"]']
    : claude ? ['[data-testid="user-menu-button"]','button[aria-label*="account" i]','button[aria-label*="profile" i]']
    : ['[data-testid="accounts-profile-button"]', '[data-testid="profile-button"]', 'button[aria-label*="프로필"]', 'button[aria-label*="profile" i]'];
  const host = document.createElement('div');
  host.dataset.provider = provider.id;
  host.style.cssText = 'all:initial;display:block!important;position:fixed!important;z-index:2147483646!important;';
  const root = host.attachShadow({mode:'open'});
  function element(tag, parent, className, label) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (label) el.textContent = label;
    parent.append(el);
    return el;
  }
  element('style',root).textContent = `
    :host{
      color-scheme:light;
      --panel:#ffffff;--text:#191919;--border:rgba(15,23,42,.14);--button:#f4f4f4;--button-hover:#e6e6e6;
      --gauge:#ffffff;--gauge-border:rgba(15,23,42,.2);--gauge-border-hover:rgba(15,23,42,.38);
      --gauge-shadow:0 1px 3px rgba(15,23,42,.14);
      --weekly-color:#262626;--session-color:#888888;--track:rgba(15,23,42,.15);--unknown-track:rgba(15,23,42,.32);
      --tip-bg:#181818;--tip-border:rgba(255,255,255,.14);--panel-shadow:0 8px 28px rgba(0,0,0,.16);
    }
    :host([data-theme="dark"]){
      color-scheme:dark;
      --panel:#202020;--text:#f5f5f5;--border:rgba(255,255,255,.18);--button:#303030;--button-hover:#404040;
      --gauge:#171717;--gauge-border:rgba(255,255,255,.28);--gauge-border-hover:rgba(255,255,255,.52);
      --gauge-shadow:0 1px 5px rgba(0,0,0,.6);
      --weekly-color:#eeeeee;--session-color:#9e9e9e;--track:rgba(255,255,255,.14);--unknown-track:rgba(255,255,255,.38);
      --tip-bg:#171717;--tip-border:rgba(255,255,255,.24);--panel-shadow:0 10px 32px rgba(0,0,0,.58);
    }
    @media(prefers-color-scheme:dark){:host(:not([data-theme="light"])){
      color-scheme:dark;
      --panel:#202020;--text:#f5f5f5;--border:rgba(255,255,255,.18);--button:#303030;--button-hover:#404040;
      --gauge:#171717;--gauge-border:rgba(255,255,255,.28);--gauge-border-hover:rgba(255,255,255,.52);
      --gauge-shadow:0 1px 5px rgba(0,0,0,.6);
      --weekly-color:#eeeeee;--session-color:#9e9e9e;--track:rgba(255,255,255,.14);--unknown-track:rgba(255,255,255,.38);
      --tip-bg:#171717;--tip-border:rgba(255,255,255,.24);--panel-shadow:0 10px 32px rgba(0,0,0,.58);
    }}
    section button{color:var(--text)}
    *{box-sizing:border-box} button,section{font:13px/1.45 system-ui,sans-serif}
    button{cursor:pointer} .badges{display:grid;justify-items:start}
    .gauge {
      position:relative;width:31px;height:31px;padding:0;border:1px solid var(--gauge-border);border-radius:50%;
      background:var(--gauge);color:var(--text);box-shadow:var(--gauge-shadow);
      transition:border-color .15s ease,transform .12s ease;
    }
    .gauge:hover{border-color:var(--gauge-border-hover)}
    :host([data-provider="gemini"]) .badges.docked .gauge{width:24px;height:24px}
    @media(max-width:760px){
      .gauge{width:24px;height:24px}
    }
    .half {
      position:absolute;inset:2.5px;border-radius:50%;pointer-events:none;
      mask:radial-gradient(closest-side,transparent calc(100% - 3.6px),#000 calc(100% - 3px));
    }
    :host([data-provider="gemini"]) .badges.docked .half{
      inset:2px;mask:radial-gradient(closest-side,transparent calc(100% - 3px),#000 calc(100% - 2.4px));
    }
    .half.weekly {
      clip-path:inset(0 50% 0 0);
      background:conic-gradient(transparent 0deg 185deg,var(--weekly-color) 185deg calc(185deg + var(--sweep)),
        var(--track) calc(185deg + var(--sweep)) 355deg,transparent 355deg);
    }
    .half.session {
      clip-path:inset(0 0 0 50%);
      background:conic-gradient(transparent 0deg 5deg,var(--track) 5deg calc(175deg - var(--sweep)),
        var(--session-color) calc(175deg - var(--sweep)) 175deg,transparent 175deg);
    }
    .half.unknown{background:repeating-conic-gradient(var(--unknown-track) 0deg 17deg,transparent 17deg 30deg)}
    .tip-line{display:block}
    .tip-line+.tip-line{margin-top:3px}
    .gauge:focus-visible,button:focus-visible{outline:2px solid #9e9e9e;outline-offset:2px}
    .tip,.usage-panel{
      position:fixed;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);
      overflow-wrap:anywhere;
    }
    .tip{
      visibility:hidden;pointer-events:none;width:max-content;max-width:min(340px,calc(100vw - 16px));
      overflow:hidden;padding:6px 10px;border-radius:9px;background:var(--tip-bg);color:#f5f5f5;
      border:1px solid var(--tip-border);
      font:600 12px/1.45 system-ui,sans-serif;text-align:left;box-shadow:0 4px 16px rgba(0,0,0,.45);
    }
    .badges:not(.panel-open):has(.gauge:is(:hover,:focus-visible)) ~ .tip{visibility:visible}
    [hidden]{display:none!important}
    .usage-panel{
      background:var(--panel);color:var(--text);border:1px solid var(--border);
      border-radius:14px;padding:15px;width:290px;overflow:auto;box-shadow:var(--panel-shadow)
    }
    p{margin:8px 0}
    section button{border:1px solid var(--border);background:var(--button);border-radius:7px;padding:5px 10px;margin-right:6px;transition:background .15s}
    section button:hover{background:var(--button-hover)}
  `;
  element('div',root,'badges');
  const details = element('section',root,'usage-panel');
  details.hidden = true;
  const title = element('strong',details,'',t('usageCheck'));
  element('p',details,'guide');
  element('p',details,'times');
  const close = element('button',details,'',t('close'));
  const chips = root.querySelector('.badges');
  const panel = root.querySelector('section');
  const source=provider.name;
  if(provider.id==='chatgpt') element('p',details,'scope-note',t('chatgptScope'));
  const retry=element('button',details,'',t('refresh'));
  const openUsage = element('button',details,'',t('openUsage'));
  openUsage.hidden = true;
  openUsage.onclick = () => window.open(officialUsageUrl(provider.id,location), '_blank', 'noopener,noreferrer');
  let samples=[null,null], status='checking', identity='', busy=false;
  let lastCheck=0, generation=0, retryAfter=300000, stale=false;
  let lastFailure='';
  let scope=crypto.randomUUID(), manualPending=false, failures=0, accountPathSeen='', emailSeen='', signedOutSeen=false;
  const sampleExpired=s=>s && (Date.now()-Number(s.time)>=24*60*60000 || (Number.isFinite(s.resetAt)&&s.resetAt<=Date.now()));
  function expireSamples(){samples=samples.map(s=>sampleExpired(s)?null:s);}
  root.querySelector('.guide').textContent=source+' · '+t('checking');
  const gauge = element('button',chips,'gauge');
  gauge.type = 'button';
  gauge.addEventListener('pointerenter',position);
  gauge.addEventListener('focus',position);
  gauge.setAttribute('aria-expanded','false');
  const halves = [
    element('span',gauge,'half session'),
    element('span',gauge,'half weekly')
  ];
  for (const half of halves) half.setAttribute('aria-hidden','true');
  const tip = element('div',root,'tip');
  tip.hidden = true;
  tip.setAttribute('aria-hidden','true');
  const periodOrder = muse ? [1] : [1,0];
  if (muse) halves[0].hidden = true;
  const tipLines = periodOrder.map(() => element('span',tip,'tip-line'));
  const detailLines = periodOrder.map(() => element('span',root.querySelector('.times'),'tip-line'));

  gauge.onclick = () => {
    panel.hidden = !panel.hidden;
    position();
  };
  function display() {
    expireSamples();
    const labels = periodOrder.map((i,row) => {
      const sample = samples[i];
      const remaining = sample ? +(provider.id === 'chatgpt' ? sample.value : 100 - sample.value).toFixed(2) : null;
      halves[i].classList.toggle('unknown',remaining === null);
      halves[i].style.setProperty('--sweep',(remaining === null ? 0 : 170 * Math.max(0,Math.min(100,remaining)) / 100)+'deg');
      const parts = [t(nameKeys[i]),remaining === null ? t(samples.some(Boolean) ? 'unknown' : status) : remaining+'% '+t('remaining')];
      if (sample && (stale || sample.stale)) parts.push(t('stale'));
      if (sample) parts.push(Number.isFinite(sample.resetAt) ? t('reset')+' '+new Date(sample.resetAt).toLocaleString(language) : sample.reset ? t('reset')+' '+sample.reset : t('resetUnknown'));
      const summary = parts.join(' · ');
      tipLines[row].textContent = summary;
      detailLines[row].textContent = sample
        ? summary+' · '+t('checked')+' '+sample.time.toLocaleTimeString(language)
        : summary;
      return summary;
    });
    gauge.setAttribute('aria-label',labels.join(' / '));
  }
  close.onclick = () => { panel.hidden = true; position(); gauge.focus(); };
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) close.onclick();
  });
  function visible(el){ const r=el.getBoundingClientRect(); return r.width && r.height && r.bottom>0 && r.top<innerHeight && r.right>0 && r.left<innerWidth && getComputedStyle(el).visibility!=='hidden'; }
  function profile(){
    for(const selector of selectors){
      const el = [...document.querySelectorAll(selector)].find(visible);
      if(el) return el;
    }
  }
  // Reserve normal-flow space in the toolbar. Keep the actual overlay outside
  // the site's clipping and stacking contexts so its tooltip remains visible.
  const slot=document.createElement('span');
  slot.setAttribute('aria-hidden','true');
  slot.style.cssText='display:block!important;flex:0 0 var(--slot-width,22px)!important;width:var(--slot-width,22px)!important;height:var(--slot-height,26px)!important;align-self:center!important;margin:0 3px!important;pointer-events:none!important';
  function toolbarItem(anchor){
    const controls='button,a,[role="button"],[role="link"]';
    const candidates=[anchor,...document.querySelectorAll('header button,header a,[role="banner"] button,[role="toolbar"] button,button[aria-label],button[data-testid]')];
    for(const control of candidates){
      if(!control || !visible(control)) continue;
      const box=control.getBoundingClientRect();
      if(box.top<0 || box.bottom>88 || control.closest('aside,nav[aria-modal="true"],[role="dialog"]')) continue;
      let item=control;
      for(let depth=0;item.parentElement && depth<7;depth++,item=item.parentElement){
        const row=item.parentElement, style=getComputedStyle(row);
        if(row===document.body || row===document.documentElement) break;
        if(!/flex/.test(style.display) || !style.flexDirection.startsWith('row') ||
           row.closest(controls) || /absolute|fixed/.test(getComputedStyle(item).position)) continue;
        // A fixed-width avatar wrapper cannot reserve room for another child.
        if(row.getBoundingClientRect().width<100 || row.children.length<2) continue;
        return item;
      }
    }
  }
  function compactLocation(anchor,w,h){
    const item=toolbarItem(anchor);
    if(item){
      slot.style.setProperty('--slot-width',(w+2)+'px');
      slot.style.setProperty('--slot-height',(h+4)+'px');
      if(slot.nextElementSibling!==item || slot.parentElement!==item.parentElement) item.before(slot);
      const r=slot.getBoundingClientRect();
      if(r.width>=w && r.height>=h && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=90)
        return {x:r.left+(r.width-w)/2,y:r.top+(r.height-h)/2};
    }
    if(slot.isConnected) slot.remove();

    // Header variants without a flex toolbar: use only an empty header gap.
    const boxes=[...document.querySelectorAll('button,a,input,[role="button"],[role="link"],h1,header span,[role="banner"] span')]
      .map(el=>el.getBoundingClientRect()).filter(r=>r.width && r.height && r.top<60 && r.bottom>0);
    for(let x=innerWidth-w-8;x>=8;x-=4){
      if(boxes.every(r=>r.right+4<=x || r.left-4>=x+w || r.top>=h+8)) return {x,y:6};
    }
    return null;
  }
  function claudeHeaderLocation(w,h) {
    const modal = [...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"]')]
      .some(el => visible(el) && !el.closest('[aria-hidden="true"],[inert]'));
    if (modal) return null;

    const headers = [...document.querySelectorAll('header,[role="banner"],[role="toolbar"],[data-testid*="chat-header"]')]
      .filter(visible)
      .map(el=>el.getBoundingClientRect())
      .filter(box=>box.top>=0 && box.top<=18 && box.bottom<=88 && box.width>=innerWidth/3 &&
        box.right>=innerWidth-28 && box.height>=h+8);
    const header = headers.sort((a,b)=>b.right-b.left-(a.right-a.left))[0];
    const controls = 'button,a,input,select,textarea,summary,[role="button"],[role="link"],[role="menuitem"],' +
      '[aria-haspopup],[contenteditable="true"]';
    const candidates = controls+',h1,h2,[tabindex]:not([tabindex="-1"]),header span,[role="banner"] span,[role="toolbar"] span';
    const occupied = [];
    for (const el of document.querySelectorAll(candidates)) {
      if (!visible(el)) continue;
      const box = el.getBoundingClientRect();
      if (box.top>=136 || box.bottom<=0 || box.right<innerWidth/2) continue;
      if (el.matches(controls)) {
        occupied.push(box);
        continue;
      }
      // Focusable layout wrappers and wide text boxes are not themselves
      // controls. Reserve only their directly rendered text, not their box.
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        occupied.push(...range.getClientRects());
      }
    }
    const point = findClaudeHeaderGap(innerWidth,innerHeight,w,h,header,occupied);
    if (point) return point;
    const edge = Math.max(44,header?.bottom ?? 0);
    // Some layouts have no conventional header, or a fully occupied one.
    for (const top of [edge,edge+34]) {
      const lane = {left:innerWidth/2,right:innerWidth,top,bottom:Math.min(top+34,136)};
      const fallback = findClaudeHeaderGap(innerWidth,innerHeight,w,h,lane,occupied);
      if (fallback) return fallback;
    }
    return null;
  }

  function position(){
    if (!enabled || !connected()) return;
    if (!host.isConnected) document.documentElement.append(host);
    const anchor = profile();
    const r = anchor?.getBoundingClientRect();
    // The narrow left navigation rail has no free space beside its avatar.
    // Reserve a toolbar slot for this layout even in a wide desktop window.
    const railProfile=!gemini && r && r.left<60 && r.width<=60;
    const compact=!cornerPlacement && (innerWidth<=760 || railProfile || !r);
    chips.classList.toggle('docked',compact);
    const w=chips.offsetWidth, h=chips.offsetHeight;
    let x=8, y=innerHeight-h-10;
    if(!compact && slot.isConnected) slot.remove();
    if(cornerPlacement || compact){
      const point=cornerPlacement ? claudeHeaderLocation(w,h) : compactLocation(anchor,w,h) ?? claudeHeaderLocation(w,h);
      host.style.visibility=point?'visible':'hidden';
      if(!point) {
        placement = 'no-room';
        panel.hidden = true;
        tip.hidden = true;
        gauge.setAttribute('aria-expanded','false');
        return anchor;
      }
      x=point.x; y=point.y;
    } else host.style.visibility='visible';
    if(!cornerPlacement && !compact && r){
      y=r.top+(r.height-h)/2;
      if(r.right+w+8 <= innerWidth) x=r.right+6;
      else if(r.left>w+8) x=r.left-w-6;
      else {x=r.left; y=r.top>h+8 ? r.top-h-6 : r.bottom+6;}
    }
    const clamp=(v,max)=>Math.max(4,Math.min(v,max-4));
    x=clamp(x,innerWidth-w); y=clamp(y,innerHeight-h);
    host.style.left=x+'px';host.style.top=y+'px';
    placement = 'visible';
    chips.classList.toggle('panel-open',!panel.hidden);
    gauge.setAttribute('aria-expanded',String(!panel.hidden));
    const positionBox = box => {
      const alignLeft = box === tip && shouldOpenTooltipRight(provider.id,location.pathname);
      if (box === tip) tip.style.maxWidth = alignLeft ? badgeTooltipWidth(innerWidth,x)+'px' : '';
      const point = findBadgePopover(innerWidth,innerHeight,{x,y,width:w,height:h},box.offsetWidth,box.offsetHeight,alignLeft);
      box.style.left = point.x+'px';
      box.style.top = point.y+'px';
    };
    tip.hidden = false;
    if (panel.hidden) positionBox(tip);
    else positionBox(panel);
    return anchor;
  }
  const stopControls = [
    '[data-testid="stop-button"]', 'button.stop', 'button.stop-button',
    'button[aria-label^="Stop generating" i]', 'button[aria-label^="Stop response" i]',
    'button[aria-label^="Stop streaming" i]', 'button[aria-label="Stop" i]',
    'button[aria-label*="생성 중지"]', 'button[aria-label*="생성 중단"]',
    'button[aria-label*="응답 중지"]', 'button[aria-label*="응답 중단"]',
    'button[aria-label="중지"]', 'button[aria-label="중단"]', 'button[aria-label="멈추기"]'
  ].join(',');
  let generating=false, settleTimer=0, completionPending=false, chatTurnTimer=0;
  function queueChatUsageCheck(delay=1800){
    clearTimeout(chatTurnTimer);
    chatTurnTimer=setTimeout(()=>{
      chatTurnTimer=0;
      completionPending=true;
      lastCheck=0;
      scan();
    },delay);
  }
  const sendControls = [
    '[data-testid="send-button"]', 'button[data-testid*="send"]',
    'button[aria-label*="Send" i]', 'button[aria-label*="Submit" i]',
    'button[aria-label*="전송"]', 'button[aria-label*="보내기"]'
  ].join(',');
  document.addEventListener('click', event => {
    if (!enabled || !connected()) return;
    const path = event.composedPath?.() || [];
    const hitSend = path.some(el => el instanceof Element && el.matches?.(sendControls));
    if (hitSend) queueChatUsageCheck(1800);
  }, {...pageListener, capture:true});
  document.addEventListener('keydown', event => {
    if (!enabled || !connected()) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing) {
      const path = event.composedPath?.() || [];
      const inComposer = path.some(el => el instanceof Element && el.matches?.('textarea,input,[contenteditable="true"],[role="textbox"]'));
      if (inComposer) queueChatUsageCheck(1800);
    }
  }, {...pageListener, capture:true});
  function trackResponse(){
    const active=[...document.querySelectorAll(stopControls)].some(el=>
      el.getClientRects().length && getComputedStyle(el).visibility!=='hidden');
    if(active){
      clearTimeout(settleTimer);
      settleTimer=0;
      clearTimeout(chatTurnTimer);
      chatTurnTimer=0;
    } else if(generating){
      // Allow the service to finish accounting and transient control swaps to settle.
      settleTimer=setTimeout(()=>{
        settleTimer=0;
        completionPending=true;
        lastCheck=0;
        scan();
      },1500);
    }
    generating=active;
  }
  async function check(force=false, manual=false, inlineRestore=false){
    if(!enabled || !connected() || document.visibilityState!=='visible') return;
    if(busy){if(manual&&!inlineRestore) manualPending=true;return;}
    if(!force && (generating || settleTimer)) return;
    force=force || completionPending;
    if(!force && Date.now()-lastCheck<retryAfter) return;
    if (muse && !force && (document.activeElement?.matches('input,textarea,[contenteditable="true"]') ||
        !document.hasFocus()) && !globalThis.readVisiblePlanUsage?.()) return;
    completionPending=false;
    busy=true; retry.disabled=inlineRestore;
    const id=generation, inlineEpoch=museInteractionEpoch;
    let inlineState='preexisting';
    status='checking';
    root.querySelector('.guide').textContent=source+' · '+t('checking');
    openUsage.hidden = true;
    try{
      display(); position();
      // Use the visible dashboard on first load. A later refresh needs a new reading.
      let visible = globalThis.readVisiblePlanUsage?.();
      readDashboardOnce=false;
      if (muse && !visible) {
        if (!manual) throw Error('museRead');
        const result = await globalThis.checkCurrentMuseUsage(() => enabled && id === generation &&
          (!inlineRestore||museInteractionEpoch===inlineEpoch),false,false,inlineRestore);
        if (id !== generation) return;
        if (!Number.isFinite(result?.values?.[1])) throw Error(result?.reason || 'museUsageMissing');
        visible = result;
        if(inlineRestore)inlineState=result.restoreState||'failed';
      }
      const profileHash=identity ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity))),n=>n.toString(16).padStart(2,'0')).join('') : '';
      if(id!==generation) return;
      const data = await usageDeadline(() =>
        requestBadgeUsage({type:visible?'visible-usage':'auto-usage',profile:profileHash,scope,force,manual,data:visible}, () => enabled && id===generation),
        muse ? 14000 : 32000);
      if(id!==generation) return;
      if(!data) throw Error('connection');
      if(Array.isArray(data.samples)) {
        samples=data.samples.map((sample,i)=>sample && Number.isFinite(sample.value) && Number.isFinite(sample.time)
          ? {...sample,time:new Date(sample.time),stale:!data.fresh?.[i]} : (samples[i] && !sampleExpired(samples[i]) ? {...samples[i],stale:true}:null));
      }
      if(muse && (!data.fresh?.[1] || !Number.isFinite(data.samples?.[1]?.value) ||
          data.samples[1].time !== visible?.time)) throw Error(data.reason === 'ok' ? 'failed' : data.reason || 'failed');
      if(!data.fresh?.some(Boolean)) throw Error(data.reason || 'failed');
      stale=false; failures=0;lastFailure='';
      retryAfter=300000;
      status='unknown';
      root.querySelector('.guide').textContent=source+' · '+t('checked');
      openUsage.hidden = muse || /\/usage\/?$/.test(location.pathname);
      if(inlineRestore){
        if(inlineState==='failed'){
          root.querySelector('.guide').textContent=source+' · '+t('museCloseFailed');
          return {ok:false,reason:'museCloseFailed',at:visible.time};
        }
        if(museInteractionEpoch===inlineEpoch&&id===generation&&!document.hidden&&document.hasFocus()&&
            (inlineState==='closed'||inlineState==='preexisting'))panel.hidden=true;
      }
      if (muse) return {ok:true,reason:'ok',at:visible.time};
    } catch(error){
      if (isOutdatedUsageTab(error)) retire();
      if(id!==generation) return;
      lastFailure=isUsageConnectionError(error)?'connection':error.message;
      stale=true; failures++; retryAfter=muse ? 300000 : [60000,120000,300000][Math.min(failures-1,2)]; status='unknown';
      void notifyWorker({type:'usage-client-error',scope,reason:isUsageConnectionError(error)?'connection':error.message});
      root.querySelector('.guide').textContent = t(
        isOutdatedUsageTab(error) || isUsageConnectionError(error) ? 'reconnect'
          : muse ? (Object.hasOwn(usageCopy,error.message) && error.message.startsWith('muse') ? error.message : 'museTimeout') : 'failed'
      );
      if(Object.hasOwn(usageCopy,'diag_'+lastFailure))root.querySelector('.guide').textContent=source+' · '+t('diag_'+lastFailure);
      openUsage.hidden = muse || /\/usage\/?$/.test(location.pathname);
      if (muse) return {ok:false,reason:lastFailure};
    } finally{
      busy=false; retry.disabled=false; lastCheck=id===generation?Date.now():0;
      display(); position();
      if(manualPending){manualPending=false;check(true,true);}
      else if(id!==generation || completionPending) check();
    }
  }
  let overviewReady=false, readDashboardOnce=false;
  function scan(){
    if (!enabled || !connected() || document.hidden) return;
    const onUsagePage = muse || (provider.id==='chatgpt' && /^\/settings\/usage\/?$/.test(location.pathname)) || (gemini ? /^(?:\/u\/\d+)?\/usage\/?$/.test(location.pathname) : location.pathname==='/settings/usage');
    const anchor=position();
    let ready=false;
    if(onUsagePage){
      try { ready=!!globalThis.readVisiblePlanUsage?.(); } catch { /* The page may be replacing its usage view. */ }
    }
    if(ready && !overviewReady && !busy){completionPending=true; readDashboardOnce=true;}
    overviewReady=ready;
    trackResponse();
    // Profile buttons can disappear or change labels on layout changes. Only an
    // explicit account marker is evidence of an account change. Never cache across documents.
    const accountPath=location.pathname.match(/^\/u\/\d+(?=\/|$)/)?.[0] || '';
    const accountLabel=[anchor?.getAttribute('aria-label'),anchor?.getAttribute('title'),anchor?.innerText].filter(Boolean).join(' ');
    const email=accountLabel.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase() || '';
    const signedOut=/^\/(?:auth|login|logout|sign-in|signin|signup)(?:\/|$)/i.test(location.pathname) || [...document.querySelectorAll('[data-testid="login-button"],[data-testid="signup-button"]')].some(visible);
    if(signedOut){
      if(!signedOutSeen){generation++;scope=crypto.randomUUID();identity='';accountPathSeen=emailSeen='';samples=[null,null];lastCheck=0;void notifyWorker({type:'clear-usage-badge'});display();}
      signedOutSeen=true;return;
    }
    signedOutSeen=false;
    if((accountPath && accountPathSeen && accountPath!==accountPathSeen) || (email && emailSeen && email!==emailSeen)){
      generation++;scope=crypto.randomUUID();samples=[null,null];lastCheck=0;stale=false;failures=0;accountPathSeen=emailSeen='';void notifyWorker({type:'clear-usage-badge'});display();
    }
    if(accountPath)accountPathSeen=accountPath;
    if(email)emailSeen=email;
    identity=[accountPathSeen,emailSeen].filter(Boolean).join('|');
    if(samples.some(sampleExpired)){expireSamples();display();lastCheck=0;}
    check();
  }
  retry.onclick=()=>check(true,true,muse);
  document.addEventListener('visibilitychange',scan,pageListener);
  window.addEventListener('pageshow',scan,pageListener);
  window.addEventListener('focus',scan,pageListener);
  window.addEventListener('online',()=>{lastCheck=0;check(true);},pageListener);
  scanInterval = setInterval(scan,30000);
  let pending=false;
  function schedule(){if(enabled && !pending){pending=true;scheduledScan=setTimeout(()=>{pending=false;scan();},220);}}
  const observer = new MutationObserver(records => {
    if (!document.hidden && records.some(record => record.target !== host)) schedule();
  });
  function setEnabled(next) {
    if (enabled === next) return;
    enabled = next;
    placement = next ? 'no-room' : 'disabled';
    generation++;
    lastCheck = 0;
    samples = [null,null];
    stale = false;lastFailure='';
    identity = ''; accountPathSeen=emailSeen='';signedOutSeen=false;scope=crypto.randomUUID();failures=0;manualPending=false;
    generating = overviewReady = readDashboardOnce = completionPending = false;
    clearTimeout(settleTimer);
    settleTimer = 0;
    clearTimeout(chatTurnTimer);
    chatTurnTimer = 0;
    panel.hidden = true;
    if (enabled) {
      status = 'checking';
      root.querySelector('.guide').textContent = source + ' · ' + t('checking');
      display();
      scan();
      if (!enabled) return;
      observer.observe(document.documentElement, {
        subtree:true, childList:true, characterData:true, attributes:true,
        attributeFilter:['aria-label','aria-modal','data-testid','open','hidden','class']
      });
    } else {
      observer.disconnect();
      void notifyWorker({type:'clear-usage-badge'});
      host.remove();
      slot.remove();
    }
  }
  function setAppearance(options = {}) {
    language = usageLanguage(options.language);
    host.dataset.theme = options.theme || 'system';
    title.textContent = t('usageCheck');
    if(provider.id==='chatgpt') root.querySelector('.scope-note').textContent=t('chatgptScope');
    close.textContent = t('close');
    retry.textContent = t('refresh');
    openUsage.textContent = t('openUsage');
    root.querySelector('.guide').textContent = source + ' · ' + t(busy?'checking':stale && Object.hasOwn(usageCopy,'diag_'+lastFailure)?'diag_'+lastFailure:stale ? (samples.some(Boolean)?'stale':'failed') : samples.some(Boolean) ? 'checked' : 'checking');
    display();
    position();
  }
  chrome.runtime.onMessage.addListener((message,sender,reply) => {
    if (message?.type !== 'badge-status' || sender.id !== chrome.runtime.id) return;
    const usage = busy ? 'checking' : stale ? (samples.some(Boolean) ? 'stale' : 'unknown')
      : samples.some(Boolean) ? 'checked' : 'unknown';
    reply({provider:provider.name,placement,usage});
  });
  let configEpoch=0;
  function applyConfig(config){if(typeof config?.enabled!=='boolean')return;setAppearance(config.appearance || {});setEnabled(config.enabled);}
  async function reloadConfig() {
    if (!connected()) return;
    const epoch = ++configEpoch;
    try {
      const config = await usageDeadline(() => requestBadgeUsage({type:'usage-config'},()=>epoch===configEpoch && connected()), 5000);
      if (epoch === configEpoch && connected()) applyConfig(config);
    } catch (error) {
      if (isOutdatedUsageTab(error)) retire();
      else if (epoch === configEpoch && connected()) { /* transient worker failure: keep last enabled state */ }
    }
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(sender.id!==chrome.runtime.id)return;
    if(message?.type==='usage-config-changed'){
      configEpoch++;applyConfig(message.config);reply({ok:true});
    }else if(message?.type==='usage-history-cleared'){
      generation++;scope=crypto.randomUUID();samples=[null,null];lastCheck=Date.now();display();
    }else if(message?.type==='background-muse-read' && muse && !sender.tab){
      const {nonce,deadline,foregroundRead}=message;
      if(museUserTouched){reply({nonce,reason:'museDeferred',userInterrupted:true});return;}
      const authorize=async()=>connected() && foregroundRead===true && !document.hidden && document.hasFocus() && !museUserTouched && Date.now()<deadline &&
        await chrome.runtime.sendMessage({type:'authorize-muse-read',nonce})===true;
      globalThis.checkCurrentMuseUsage(authorize,true,true).then(data=>
        reply({nonce,data,reason:data.reason,userInterrupted:museUserTouched}),()=>reply({nonce,reason:'failed',userInterrupted:museUserTouched}));
      return true;
    }else if(message?.type==='trigger-usage-refresh' && !muse){
      if(enabled && connected() && document.visibilityState==='visible'){check(true,true);reply({ok:true});}
      else reply({ok:false,reason:enabled?'deferred':'disabled'});
    }
  });
  await reloadConfig();
  if (!connected()) return;
  configInterval = setInterval(()=>{if(!document.hidden)reloadConfig();},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reloadConfig();},pageListener);
  window.addEventListener('resize',schedule,pageListener);
  window.addEventListener('scroll',schedule,{...pageListener,capture:true});
})();
