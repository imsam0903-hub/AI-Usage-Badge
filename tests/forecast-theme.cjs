const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const dir=path.join(__dirname,'..');
const nodes=new Map(), event={addListener(){}};
function node(tag='div'){return {tag,children:[],textContent:'',style:{},append(el){this.children.push(el)},replaceChildren(){this.children=[]},addEventListener(){},classList:{add(){},remove(){}}}}
function get(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
const ctx=vm.createContext({console,URL,document:{getElementById:get,createElement:node},navigator:{language:'en'},setInterval(){},setTimeout(){},clearTimeout(){},
 chrome:{runtime:{},storage:{onChanged:event,local:{get:()=>new Promise(()=>{})},session:{get:()=>new Promise(()=>{})}},permissions:{onAdded:event,onRemoved:event,getAll:()=>new Promise(()=>{}),contains:()=>new Promise(()=>{})}}});
for(const f of ['services','language','insights','recovery','connection','dashboard'])vm.runInContext(fs.readFileSync(path.join(dir,f+'.js'),'utf8'),ctx);
const now=Date.now(),reset=now+3600000;
function pt(group,ago,used){return {group,at:now-ago*60000,used,resetAt:[reset,reset]}}
const flatten=n=>[n.textContent,...n.children.flatMap(flatten)].filter(Boolean);
const retained=[pt('A',22,[5,10]),pt('B',15,[80,90]),pt('A',10,[8,12]),pt('A',0,[12,15])];
ctx.retained=retained;ctx.current=retained.filter(x=>x.group==='A');ctx.last=ctx.current.at(-1);ctx.now=now;
vm.runInContext("provider={id:'chatgpt'};language='en';options={history:true};drawForecast(current,last,now,retained)",ctx);
for(const row of get('forecast').children){const texts=flatten(row).join(' ');assert.match(texts,/Recorded readings · 4/);assert.match(texts,/Comparable recent readings in current group · 3/);assert.match(texts,/pp\/h/)}
// Stale or reset-cycle gaps must not erase retained counts or fabricate forecasts.
ctx.last={...ctx.last,stale:true};
vm.runInContext("drawForecast(current,last,now,retained)",ctx);
for(const row of get('forecast').children){const texts=flatten(row).join(' ');assert.match(texts,/Recorded readings · 4/);assert.match(texts,/Comparable recent readings in current group · 3/);assert.doesNotMatch(texts,/pp\/h/)}
// Muse only has weekly observations; missing session values must not be counted as zero.
ctx.retained=[pt('X',12,[null,9]),pt('Y',5,[null,22]),pt('X',0,[null,14])];ctx.current=ctx.retained.filter(x=>x.group==='X');ctx.last=ctx.current.at(-1);
vm.runInContext("provider={id:'muse'};drawForecast(current,last,now,retained)",ctx);
assert.equal(get('forecast').children.length,1);assert.match(flatten(get('forecast')).join(' '),/Recorded readings · 3/);
assert.equal(ctx.forecastSeries([pt('A',11,[12,13]),pt('A',0,[2,3])],0,now).count,1);
const css=fs.readFileSync(path.join(dir,'dashboard.css'),'utf8'), badge=fs.readFileSync(path.join(dir,'badge.js'),'utf8'), settings=fs.readFileSync(path.join(dir,'settings.css'),'utf8');
assert.match(css,/--dash-accent: #242424/); assert.match(css,/--dash-accent: #e5e5e5/); assert.match(css,/--dash-on-accent: #171717/);
assert.doesNotMatch(css,/#(?:1d6f55|3ea882|6ed4ae|9ef0cf)/i);
assert.doesNotMatch(badge,/#(?:10b981|34d399|2563eb|60a5fa)/i);
assert.match(settings,/--primary-bg:#242424/);assert.match(settings,/--primary-bg:#e5e5e5/);
function luminance(hex){const rgb=hex.match(/.{2}/g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
for(const [a,b] of [['242424','ffffff'],['e5e5e5','171717'],['191919','ffffff'],['f5f5f5','202020'],['171717','a3a3a3'],['ffffff','525252'],['ffffff','646464'],['171717','adadad']])assert.ok(contrast(a,b)>=4.5, a+' '+b);
console.log('Actual forecast DOM count badges: active/stale, weekly-only, correct group and reset boundaries; monochrome palette / contrast PASS');

