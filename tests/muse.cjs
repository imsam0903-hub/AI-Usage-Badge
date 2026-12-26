// Exercise the real dashboard handler, MV3 listener, generated badge and DOM
// reader together. Only the Chrome transport, storage, clock and DOM are fakes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const Node=require('./badge.cjs');
const dir=process.argv[2]||path.join(__dirname,'..');
const source=file=>fs.readFileSync(path.join(dir,file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const never=()=>new Promise(()=>{});
const event={addListener(){}};
const key='usage-insight-latest';
const url='https://muse.ai/';
const dashboard={id:1,windowId:2,active:true,url:'chrome-extension://test/dashboard.html'};
const destination={id:3,windowId:2,url,status:'complete',active:false};
const activated=[],updated=[],focused=[];let temporaryFocus=false,windowRead=false,earlyTouch;
const removed=[];
let now=Date.now(), focus=true, visible=false, scenario='', reads=0, clicks=[], actions=[];
let tabs=[], allowed=true, listener, controls=[], panels=[], content=[], interrupt;
const session={[key]:{muse:{used:[null,31],at:now-3000}}};
const area={
  async get(){return structuredClone(session);},
  async set(values){Object.assign(session,structuredClone(values));},
  async remove(){},async setAccessLevel(){}
};
const shared={URL,TextEncoder,crypto:require('node:crypto').webcrypto,console,
  Date:class extends Date {static now(){return now;}},
  setTimeout(fn,ms){
    if(ms<=300 || (ms>=20000 && ms<=30000 && scenario==='timeout')) {
      return setImmediate(()=>{now+=ms;fn();});
    }
    return setTimeout(fn,ms);
  },
  clearTimeout(id){clearTimeout(id);clearImmediate(id);},setInterval(){},clearInterval(){}
};
const sender={id:'test',url:dashboard.url,tab:dashboard};
const dispatch=(message,from=sender)=>new Promise(resolve=>{
  if(!listener(message,from,resolve))resolve(undefined);
});
const chrome={
  runtime:{id:'test',getURL:file=>'chrome-extension://test/'+file,onStartup:event,onInstalled:event,
    onMessage:{addListener(fn){listener=fn;}}},
  storage:{local:{...area,async get(){return {}; }},session:area,onChanged:event},
  permissions:{onAdded:event,onRemoved:event,async contains({origins}){return allowed && origins?.[0]===url+'*';}},
  alarms:{onAlarm:event},action:{async setBadgeText(){},async setTitle(){},async setBadgeBackgroundColor(){}},
  scripting:{async getRegisteredContentScripts(){return [];},async registerContentScripts(){}},
  windows:{onFocusChanged:{addListener:f=>focused.push(f)},onRemoved:event,
    async get(id){assert.equal(id,2);return {id:2,focused:focus,incognito:false,type:'normal'};},
    async create(){throw Error('Unexpected window create');},async remove(){throw Error('Unexpected window removal');}
  },
  tabs:{onActivated:{addListener:f=>activated.push(f)},onUpdated:{addListener:f=>updated.push(f)},onRemoved:event,
    async query(){return tabs;},
    async get(id){assert.ok(id===1 || id===3);return id===1?dashboard:destination;},
    async create(opts){assert.deepEqual({...opts},{windowId:2,url,active:true});actions.push('create');
      destination.url=url+(scenario==='redirect'?'login':'');destination.active=true;dashboard.active=false;activated.forEach(fn=>fn({windowId:2,tabId:3}));
      if(scenario==='focus-loss'){focus=false;focused.forEach(fn=>fn(8));}
      return destination;},
    async update(id,opts){assert.equal(id,1);assert.deepEqual({...opts},{active:true});assert.equal(focus,true);
      actions.push('return');dashboard.active=true;destination.active=false;activated.forEach(fn=>fn({windowId:2,tabId:1}));return dashboard;},
    async remove(id){assert.equal(id,3);assert.equal(destination.active,false);
      assert.ok(destination.url===url||destination.url===url+'login');removed.push(id);},
    async sendMessage(id,msg,options){
      assert.equal(id,3);assert.equal(options.frameId,0);
      assert.equal(msg.type,'background-muse-read');
      assert.equal(dashboard.active,false);assert.equal(focus,true);assert.equal(destination.active,true);
      reads++;
      if(scenario==='timeout')return never();
      if(scenario==='ack')return {ok:true};
      if(scenario==='stale')return {nonce:msg.nonce,data:{time:session[key].muse.at-1,values:[null,31]}};
      if(reads===1)throw Error('Receiving end does not exist');
      if(scenario==='takeover'){
        destination.active=false;activated.forEach(fn=>fn({tabId:6,windowId:2}));
      }
      if(scenario==='navigate' || scenario==='redirect'){
        destination.url=url+(scenario==='redirect'?'login':'other');updated.forEach(fn=>fn(id,{url:destination.url},destination));
      }
      if(scenario==='revoke')allowed=false;
      if(scenario==='user-touch')earlyTouch({isTrusted:true});
      const wrong=await dispatch({type:'authorize-muse-read',nonce:msg.nonce},
        {id:'test',tab:{id:5},frameId:0,url});
      assert.equal(wrong,false);
      return new Promise(resolve=>content.forEach(fn=>fn(msg,{id:'test'},resolve)));
    }}
};
const worker=vm.createContext({...shared,chrome,importScripts:(...files)=>files.forEach(f=>vm.runInContext(source(f),worker))});
const nodes=new Map();
function get(id){
  if(!nodes.has(id))nodes.set(id,{classList:{add(){},remove(){}},addEventListener(type,fn){this[type]=fn;}});
  return nodes.get(id);
}
const page=vm.createContext({...shared,navigator:{language:'en'},document:{getElementById:get},
  chrome:{...chrome,runtime:{sendMessage:m=>dispatch(m)},tabs:{getCurrent:async()=>dashboard},
    storage:{local:{get:never},session:{get:never},onChanged:event},permissions:{...chrome.permissions,getAll:never}}});
const element=props=>({nodeType:1,getBoundingClientRect:()=>windowRead&&visible?({left:12,top:700,width:95,height:35}):({left:0,top:0,width:0,height:0}),
  getClientRects:()=>windowRead&&visible?[{}]:[],closest:()=>null,matches:()=>false,getAttribute:()=>null,...props});
const panel=element({innerText:'General\nUsage\nWeekly limit\n31.25% used',
  getAttribute:k=>k==='aria-label'?(scenario==='unlabeled-dialog'?null:scenario==='wrong-dialog'?'Profile':'설정'):null,
  matches:s=>s.includes('[role="dialog"][data-state="open"]') && scenario!=='closed-dialog',
  querySelectorAll(){return [element({textContent:scenario==='no-general'?'Profile':'일반'}),
    element({textContent:'Usage',parentElement:card})];}});
const card={...element({parentElement:panel}),
  get innerText(){return panel.innerText;},
  getClientRects:()=>scenario==='hidden-card'?[]:windowRead&&visible?[{}]:[],
  // Actual measured case: structural traversal cannot obtain the text because
  // its bounded traversal fails, while rendered Usage card innerText is exact.
  get childNodes(){return Array.from({length:101},()=>({nodeType:3,data:''}));}
};
const profile=element({innerText:'프로필 메뉴',click(){clicks.push('unexpected');}});
const doc={documentElement:new Node('html'),createElement:t=>new Node(t),
  get visibilityState(){return visible?'visible':'hidden';},get hidden(){return !visible;},hasFocus:()=>visible&&(!windowRead||(focus&&destination.active)),
  querySelector:()=>null,querySelectorAll(selector){
    if(selector.includes('dialog[open]'))return panels;
    if(selector.includes('button[aria-haspopup="menu"]'))return controls;
    if(selector.includes('a[href="/login"]') && scenario==='login')return [element({})];
    return [];
  },
  addEventListener(type,callback){if(type==='pointerdown'){if(!earlyTouch)earlyTouch=callback;else interrupt=callback;}},removeEventListener(){}};
const badge=vm.createContext({...shared,document:doc,location:new URL(url),window:{addEventListener(){}},
  innerWidth:1500,innerHeight:950,getComputedStyle:()=>({visibility:windowRead&&visible?'visible':'hidden'}),AbortController,
  MutationObserver:class{observe(){} disconnect(){}},
  chrome:{runtime:{id:'test',onMessage:{addListener:fn=>content.push(fn)},
    sendMessage:msg=>dispatch(msg,{id:'test',tab:destination,frameId:0,url})}}});
const button=get('refresh-now'),status=get('refresh-feedback');
async function run(name){
  now+=1000;scenario=name;dashboard.active=true;destination.active=false;temporaryFocus=false;windowRead=true;visible=name!=='hidden-tab';
  const before=removed.length;
  const pending=button.click({isTrusted:true});
  if(name==='new')await button.click({isTrusted:true});
  await pending;
  const abandoned=['takeover','navigate','focus-loss','user-touch'].includes(name);
  assert.equal(dashboard.active,!abandoned,name);
  assert.equal(visible,name!=='hidden-tab');
  assert.ok(actions.every(a=>a==='create'||a==='return'));
  assert.equal(removed.length-before,abandoned||name==='background'?0:1,name);
  assert.equal(button.disabled,false);
  windowRead=false;temporaryFocus=false;if(name!=='background')focus=true;
  return status.textContent;
}
(async()=>{
  vm.runInContext(source('background.js'),worker);
  await tick();
  for(const f of ['services','language','insights','recovery','connection','dashboard'])vm.runInContext(source(f+'.js'),page);
  vm.runInContext("provider={id:'muse'};language='en';refresh=async()=>{};",page);
  vm.runInContext(source('badge-entry.js'),badge);
  await tick();
  controls=[profile];
  assert.equal((await badge.checkCurrentMuseUsage(()=>true)).reason,'museDeferred');
  const denied=await new Promise(resolve=>content.forEach(fn=>fn(
    {type:'background-muse-read',nonce:'fake',deadline:now+1000},{id:'test'},resolve)));
  assert.equal(denied.reason,'museDeferred');
  const request={type:'dashboard-refresh',providerId:'muse',manual:true,clickedAt:now};
  await button.click({isTrusted:false});
  await dispatch({...request,manual:false});
  await dispatch(request,{...sender,url:url});
  await dispatch(request,{...sender,tab:{...dashboard,incognito:true}});
  await dispatch({...request,clickedAt:now-4000});
  allowed=false;assert.equal((await dispatch(request)).reason,'permissionNeeded');allowed=true;
  focus=false;await run('background');focus=true;
  assert.deepEqual(actions,[]);assert.deepEqual(clicks,[]);
  tabs=[{...destination,id:4,incognito:true},{...destination,id:5},{...destination,id:6,windowId:9}];
  vm.runInContext('ownTabs.add(5)',worker);
  panels=[panel];
  doc.activeElement={matches:selector=>selector.includes('textarea')};
  const success=await run('new');
  doc.activeElement=null;
  assert.match(success,/Usage updated.*31.25%/);
  assert.deepEqual(actions,['create','return']);assert.equal(reads,2);
  assert.deepEqual(clicks,[]);
  assert.equal(session[key].muse.used[1],31.25);
  assert.equal(session[key].muse.stale,false);
  const old=session[key].muse.at;
  assert.match(await run('inactive'),/Usage updated/);
  assert.ok(session[key].muse.at>old);
  assert.deepEqual(actions,['create','return','create','return']);
  assert.equal(panels[0],panel);
  const last=session[key].muse.at;
  const beforeForeground=reads;
  assert.match(await run('focus-loss'),/Retry/);assert.equal(reads,beforeForeground);assert.equal(session[key].muse.at,last);
  assert.match(await run('hidden-tab'),/Retry/);assert.equal(session[key].muse.at,last);
  for(const name of ['ack','stale','timeout']){
    assert.match(await run(name),name==='timeout'?/timed out/:/Retry/);
    assert.equal(session[key].muse.at,last);
    assert.equal(session[key].muse.stale,true);
  }
  panels=[];
  for(const mode of ['takeover','navigate','revoke']){
    assert.match(await run(mode),mode==='revoke'?/access/i:/Retry/);
    allowed=true;assert.equal(session[key].muse.at,last);
  }
  assert.match(await run('redirect'),/Sign in/);
  assert.match(await run('login'),/Sign in/);
  panels=[panel];panel.innerText+=' 20% used';
  assert.match(await run('ambiguous'),/Retry/);
  assert.equal(session[key].muse.at,last);
  assert.deepEqual(clicks,[]);
  assert.equal(panels[0],panel);
  panels=[];controls=[];
  doc.activeElement={matches:selector=>selector.startsWith('input')};
  assert.equal((await badge.checkCurrentMuseUsage(()=>true)).reason,'museDeferred');
  doc.activeElement=null;
  visible=true;
  const pending=badge.checkCurrentMuseUsage(()=>true);
  interrupt({isTrusted:true});controls=[profile];
  assert.equal((await pending).reason,'museDeferred');
  assert.deepEqual(clicks,[]);
  // Model the portal separately from its button, including split shortcut spans.
  const calls=[];
  badge.PointerEvent=class {constructor(type,init){Object.assign(this,init,{type});}};
  const attrs={'aria-haspopup':'menu','aria-label':'설정','aria-expanded':'false','data-state':'closed'};
  const trigger=element({id:'radix-trigger',getAttribute:k=>attrs[k],

    dispatchEvent(e){
      assert.equal(e.type,'pointerdown');assert.equal(e.pointerType,'mouse');
      assert.equal(e.button,0);assert.equal(e.ctrlKey,false);assert.ok(e.bubbles);
      calls.push('down');
      if(scenario==='click-only')return;
      attrs['data-state']=scenario.startsWith('stale-trigger')?'closed':'open';attrs['aria-expanded']='true';attrs['aria-controls']='radix-menu';
      openedAt=now;
    },
    click(){calls.push('click');panels=[portal];attrs['aria-controls']='radix-menu';attrs['aria-expanded']='true';attrs['data-state']='open';}
  });
  const item=element({closest:s=>s==='[role="menu"]'?portal:null,innerText:'설정\nCtrl+,',children:[{innerText:'설정'},{innerText:'Ctrl+,'}],
    click(){calls.push('item');panels=scenario==='two-dialogs'?[panel,{...panel}]:[panel];}});
  const portal=element({id:'radix-menu',matches:s=>s==='[role="menu"]',
    getAttribute:k=>k==='aria-labelledby'?(scenario==='stale-trigger-label'?'unrelated-trigger':'radix-trigger'):k==='data-state'?(['closed-menu','stale-trigger-panel'].includes(scenario)?'closed':'open'):null,
    querySelectorAll:s=>s==='[role="menuitem"]'?
      [element({innerText:'채팅 설정',click(){calls.push('wrong');}}),item,...(scenario==='duplicate-item'?[item]:[])]:[]});
  let openedAt;
  const query=doc.querySelectorAll;
  doc.querySelectorAll=selector=>{
    if(selector==='button[aria-haspopup="menu"]')return controls;
    if(selector.includes('[role="menu"]') && now-openedAt>=800 && !panels.length)panels=[portal];
    return query(selector);
  };
  panel.innerText='일반\n사용량\n주간 한도\n31% 사용함';
  for(const mode of ['pointer','click-only','stale-trigger','stale-trigger-foreign','stale-trigger-label','stale-trigger-panel','foreign','preexisting','ambiguous','form','chat','inert','wrong','closed-menu','duplicate-item',
    'wrong-dialog','unlabeled-dialog','hidden-card','closed-dialog','two-dialogs','no-general','right','zero-foreground','interrupted']){
    calls.length=0;openedAt=undefined;panels=[];controls=[trigger];portal.id='radix-menu';
    attrs['data-state']='closed';attrs['aria-expanded']='false';delete attrs['aria-controls'];
    if(mode==='foreign'||mode==='stale-trigger-foreign')portal.id='unrelated';
    if(mode==='preexisting')panels=[portal];
    if(mode==='ambiguous')controls.push({...trigger});
    if(mode==='form')controls=[{...trigger,form:{}}];
    if(mode==='chat')controls=[{...trigger,closest:s=>s.includes('article')?{}:null}];
    if(mode==='wrong')controls=[{...trigger,getAttribute:k=>k==='aria-label'?'채팅 설정':attrs[k]}];
    if(mode==='inert')controls=[{...trigger,closest:s=>s.includes('[inert]')?{}:null}];
    if(mode==='right'||mode==='zero-foreground'){
      visible=true;
      if(mode==='right'){
        badge.getComputedStyle=()=>({visibility:'visible'});
        controls=[{...trigger,getClientRects:()=>[{}],getBoundingClientRect:()=>({left:1340,top:870,width:96,height:40})}];
      }
      doc.activeElement={matches:s=>s.includes('textarea')};
      assert.ok((await badge.checkCurrentMuseUsage(()=>true)).reason);
      assert.deepEqual(calls,[]);
      doc.activeElement=null;badge.getComputedStyle=()=>({visibility:windowRead&&visible?'visible':'hidden'});
      continue;
    }
    if(mode==='interrupted'){
      scenario='click-only';visible=true;
      badge.getComputedStyle=()=>({visibility:'visible'});
      controls=[{...trigger,getClientRects:()=>[{}],getBoundingClientRect:()=>({left:16,top:870,width:96,height:40})}];
      const reading=badge.checkCurrentMuseUsage(()=>true);
      interrupt({isTrusted:true});
      assert.equal((await reading).reason,'museDeferred');
      assert.deepEqual(calls,['down']);continue;
    }
    const before=session[key].muse.at;
    badge.getComputedStyle=()=>({visibility:windowRead&&visible?'visible':'hidden'});
    const result=await run(mode);
    if(['pointer','click-only','stale-trigger'].includes(mode)){
      assert.match(result,/Usage updated.*31%/);
      assert.equal(session[key].muse.used[1],31);
      assert.ok(session[key].muse.at>before);
      assert.deepEqual(calls,mode==='click-only'?['down','click','item']:['down','item']);
    }else{
      assert.match(result,/Retry/);
      assert.equal(session[key].muse.at,before);
      assert.deepEqual(calls,['foreign','closed-menu','duplicate-item','stale-trigger-foreign','stale-trigger-label','stale-trigger-panel'].includes(mode)?['down']:
        ['wrong-dialog','unlabeled-dialog','hidden-card','closed-dialog','two-dialogs','no-general'].includes(mode)?['down','item']:[],mode);
    }
  }
  panels=[panel];controls=[];const priorTouch=session[key].muse.at;
  assert.match(await run('user-touch'),/Retry/);assert.equal(session[key].muse.at,priorTouch);

  // Real in-page entrypoint: use the installed generated badge's Refresh button.
  // Model the app's actual visible Settings dialog and exact close control.
  windowRead=true;visible=true;focus=true;destination.active=true;dashboard.active=false;allowed=true;
  panels=[];controls=[];
  content.forEach(fn=>fn({type:'usage-config-changed',config:{enabled:true}},{id:'test'},()=>{}));
  await tick();
  const extensionHost=doc.documentElement.children.find(n=>n.shadowRoot);
  assert.ok(extensionHost?.shadowRoot);
  const badgePanel=extensionHost.shadowRoot.querySelector('section');
  const gauge=extensionHost.shadowRoot.querySelector('.gauge');
  const recheck=badgePanel.children.filter(n=>n.tag==='button')[1];
  assert.ok(recheck?.onclick);
  const closeButton=element({innerText:'닫기',textContent:'닫기',
    getAttribute:k=>k==='aria-label'?'닫기':k==='type'?'button':null,
    closest:s=>s==='[role="dialog"],dialog,[aria-modal="true"]'?panel:null,
    click(){calls.push('close');if(scenario!=='inline-stuck'){panels=[];openedAt=undefined;}}});
  const unrelatedClose={...closeButton,click(){calls.push('other-close');}};
  const oldQuery=panel.querySelectorAll;
  panel.querySelectorAll=s=>s==='button,[role="button"]'?
    (scenario==='inline-no-close'?[]:scenario==='inline-ambiguous'?[closeButton,unrelatedClose]:[closeButton]):oldQuery.call(panel,s);
  panel.matches=s=>s.includes('[role="dialog"]')&&scenario!=='closed-dialog';
  const originalItemClick=item.click;
  item.click=()=>{originalItemClick();if(scenario==='inline-interrupt')interrupt({isTrusted:true});};
  const oldRuntimeSend=badge.chrome.runtime.sendMessage;
  badge.chrome.runtime.sendMessage=async m=>{
    if(scenario==='inline-after-read-touch'&&m.type==='visible-usage')earlyTouch({isTrusted:true});
    return oldRuntimeSend(m);
  };
  async function inline(name,preexisting=false){
    scenario=name;now+=1000;calls.length=0;openedAt=undefined;
    windowRead=true;visible=true;focus=true;destination.active=true;dashboard.active=false;destination.url=url;allowed=true;
    doc.activeElement=null;badge.getComputedStyle=()=>({visibility:'visible'});
    controls=[trigger];portal.id='radix-menu';attrs['data-state']='closed';attrs['aria-expanded']='false';delete attrs['aria-controls'];
    panels=preexisting?[panel]:[];
    if(badgePanel.hidden)gauge.onclick();
    assert.equal(badgePanel.hidden,false);
    const result=await recheck.onclick();
    windowRead=false;
    return result;
  }
  let local=await inline('inline-owned');
  assert.equal(local?.ok,true);assert.deepEqual(calls,['down','item','close']);
  assert.equal(panels.length,0);assert.equal(badgePanel.hidden,true);assert.equal(gauge.attrs['aria-expanded'],'false');
  const inlineAt=session[key].muse.at;assert.equal(session[key].muse.used[1],31);
  local=await inline('inline-preexisting',true);
  assert.equal(local?.ok,true);assert.deepEqual(calls,[]);assert.equal(panels[0],panel);
  assert.equal(badgePanel.hidden,true);assert.ok(session[key].muse.at>inlineAt);
  for(const failureMode of ['inline-no-close','inline-ambiguous','inline-stuck']){
    local=await inline(failureMode);
    assert.equal(local?.reason,'museCloseFailed',failureMode);assert.equal(panels[0],panel);
    assert.equal(badgePanel.hidden,false);assert.deepEqual(calls,failureMode==='inline-stuck'?['down','item','close']:['down','item']);
  }
  local=await inline('inline-interrupt');
  assert.equal(local?.ok,false);assert.deepEqual(calls,['down','item']);assert.equal(panels[0],panel);assert.equal(badgePanel.hidden,false);
  local=await inline('inline-after-read-touch');
  assert.equal(local?.ok,true);assert.deepEqual(calls,['down','item','close']);assert.equal(panels.length,0);assert.equal(badgePanel.hidden,false);
  console.log('Existing Muse chat in-page badge Refresh: owned dialog closes and compact badge restores; pre-existing, ambiguous, stuck and interrupted cases protected');
  console.log('Foreground Radix reciprocal ARIA, scoped rendered Usage card text when structural traversal is empty, ordinary visible guards, automatic return and owned cleanup, user tab/focus/input interruption OK');
  console.log('Muse dashboard → worker → badge → weekly DOM: one click, permitted activation, automatic return, owned cleanup, takeover, navigation, grants, retries, stale, timeout, login, ambiguity, interruption OK');
})().catch(error=>{console.error(error);process.exitCode=1;});
