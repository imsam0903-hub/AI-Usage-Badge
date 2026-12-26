const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const dir=process.argv[2]||path.join(__dirname,'..'),legacy=!fs.existsSync(path.join(dir,'badge-entry.js'));
class Node {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};this.offsetWidth=this.offsetHeight=31;this.attrs={};}
  append(n){n.remove();this.children.push(n);n.parentElement=this;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;}
  get isConnected(){return this.tag==='html'||!!this.parentElement?.isConnected;}
  attachShadow(){return this.shadowRoot=new Node('root');}
  querySelector(selector){for(const n of this.children){if(selector===n.tag||selector==='.'+n.className)return n;const found=n.querySelector(selector);if(found)return found;}return null;}
  addEventListener(){} setAttribute(k,v){this.attrs[k]=v;}
}
async function test(domain){
  const html=new Node('html'), callbacks=[],ticks=[];
  const doc={documentElement:html,createElement:t=>new Node(t),querySelectorAll:()=>[],querySelector:()=>null,visibilityState:'visible',hasFocus:()=>true,addEventListener(){}};
  const ctx=vm.createContext({URL,document:doc,window:{addEventListener(){}},location:new URL('https://'+domain+'/'),innerWidth:1920,innerHeight:1032,crypto:require('node:crypto').webcrypto,AbortController,TextEncoder,
    MutationObserver:class {observe(){} disconnect(){}},setInterval:f=>ticks.push(f),clearInterval(){},setTimeout,clearTimeout,
    chrome:{runtime:{id:'test',onMessage:{addListener:f=>callbacks.push(f)},async sendMessage(m){return m.type==='usage-config'?{enabled:true}:{reason:'timeout'};}}}});
  const evaluate=f=>vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx,{filename:f});
  const files=legacy?['services.js','language.js','reader.js','connection.js','badge-placement.js','badge.js']:['badge-entry.js'];
  files.forEach(evaluate);
  await new Promise(r=>setImmediate(r));
  const host=html.children[0];assert.ok(host);
  if(legacy){console.log(domain,host.style.visibility);return;}
  assert.equal(host.style.visibility,'visible');
  const gauge=host.shadowRoot.querySelector('.gauge');
  gauge.onclick();assert.equal(host.shadowRoot.querySelector('section').hidden,false);
  const count=callbacks.length;evaluate(files[0]);assert.equal(callbacks.length,count);assert.equal(html.children.length,1);
  host.remove();ticks[0]();assert.equal(html.children.length,1);
  const send=enabled=>callbacks.forEach(f=>f({type:'usage-config-changed',config:{enabled}},{id:'test'},()=>{}));
  send(false);assert.equal(html.children.length,0);send(true);assert.equal(html.children.length,1);
  console.log(domain,'mount, panel, duplicate, reattach, disable, enable OK');
}
module.exports=Node;
if(require.main===module)(async()=>{for(const d of ['chatgpt.com','gemini.google.com','muse.ai','claude.ai'])await test(d);})().catch(e=>{console.error(e);process.exitCode=1;});
