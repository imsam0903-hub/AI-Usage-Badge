const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const dir=process.argv[2]||path.join(__dirname,'..');
const never=()=>new Promise(()=>{});
const loop=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(){
  const nodes=new Map(), timers=new Map();
  const get=id=>{
    if(!nodes.has(id)){
      const node={textContent:'',disabled:false,events:{},classes:new Set(),
        addEventListener(event,callback){this.events[event]=callback;}};
      node.classList={add:label=>node.classes.add(label),remove:label=>node.classes.delete(label)};
      nodes.set(id,node);
    }
    return nodes.get(id);
  };
  let send=never, count=0, timerCount=0;
  const listener={addListener(){}};
  const chrome={
    runtime:{sendMessage(message){count++;assert.equal(message.type,'dashboard-refresh');return send();}},
    storage:{onChanged:listener,local:{get:never},session:{get:never}},
    permissions:{onAdded:listener,onRemoved:listener,getAll:never,contains:never}
  };
  const context=vm.createContext({chrome,URL,document:{getElementById:get},setInterval(){},navigator:{language:'en'},
    setTimeout(fn,ms){const id=++timerCount;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}});
  const evaluate=code=>vm.runInContext(code,context);
  for(const file of ['services.js','language.js','insights.js','recovery.js','connection.js','dashboard.js']){
    evaluate(fs.readFileSync(path.join(dir,file),'utf8'));
  }
  evaluate("provider = {id:'chatgpt'}; language='en';");
  const button=get('refresh-now'), feedback=get('refresh-feedback');
  const click=()=>button.events.click();
  const expire=(ms)=>{
    const found=[...timers].find(([,timer])=>timer.ms===ms);
    assert.ok(found,'deadline '+ms+' armed');
    timers.delete(found[0]);
    found[1].fn();
  };

  const html=fs.readFileSync(path.join(dir,'dashboard.html'),'utf8');
  assert.ok(html.indexOf('id="refresh-feedback"') > html.indexOf('id="refresh-now"'));
  assert.ok(html.indexOf('id="refresh-feedback"') < html.indexOf('id="overview"'));
  const stuck=click();
  assert.equal(button.disabled,true);
  assert.ok(button.classes.has('loading'));
  await click(); // Parallel clicks don't launch a second request.
  assert.equal(count,1);
  expire(35000);
  await stuck;
  assert.equal(feedback.textContent,'Lookup timed out');
  assert.equal(button.disabled,false);
  assert.ok(!button.classes.has('loading'));

  evaluate('refresh = async () => {};');
  send=async()=>({ok:true,reason:'requested'});
  await click();
  assert.match(feedback.textContent,/Refresh requested/);
  assert.doesNotMatch(feedback.textContent,/Usage updated/);
  assert.equal(button.disabled,false);

  send=async()=>({ok:true,reason:'ok'});
  await click();
  assert.equal(feedback.textContent,'Usage updated.');

  evaluate('refresh = () => new Promise(() => {});');
  const stalledRepaint=click();
  await loop();
  expire(5000);
  await stalledRepaint;
  assert.equal(button.disabled,false);
  assert.ok(!button.classes.has('loading'));
  assert.equal(timers.size,0);
  evaluate("provider={id:'muse'}; refresh=async()=>{};");
  chrome.tabs={getCurrent:async()=>({id:4})};
  const before=count;
  await button.events.click({isTrusted:false});
  assert.equal(count,before);
  const manual=()=>button.events.click({isTrusted:true});
  send=async()=>({ok:false,reason:'museLogin'});
  await manual();
  assert.match(feedback.textContent,/Sign in to Muse/);
  send=async()=>({ok:true,reason:'requested'});
  await manual();
  assert.match(feedback.textContent,/Retry Refresh/);
  send=never;
  const pending=manual();
  await loop();
  assert.match(feedback.textContent,/returning automatically/);
  expire(35000);await pending;
  assert.match(feedback.textContent,/timed out.*Retry/);
  assert.equal(button.disabled,false);
  send=async()=>({ok:true,reason:'ok',weekly:31,at:Date.now()});
  await manual();
  assert.match(feedback.textContent,/Usage updated.*31%/);
  console.log('dashboard refresh: stalled reply, explicit timeout, retry, correct acknowledgement, stalled redraw OK');
}
fixture().catch(error=>{console.error(error);process.exitCode=1;});
