const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../insights.js'),'utf8'),ctx);
const now = new Date(2026,10,28,14,45).getTime(), minute = 60000;
const reset = now + 180*minute;
function point(ago, used, options = {}) {
  return {at:now-ago*minute,group:'A',used,resetAt:[reset,reset+86400000],...options};
}
const pair = [point(30,[12,5]),point(0,[17,6])];
const hours = points => ctx.usagePatterns(points,now);
assert.equal(ctx.forecastUsage(pair,0,now).rate,10);
assert.equal(hours(pair).hours[14],5);
assert.equal(hours([pair[0],point(0,[12,5])]).observed[14],true);
assert.equal(hours([pair[0]]).observed[14],false);
assert.equal(ctx.forecastUsage([pair[0]],0,now),null);
assert.equal(ctx.forecastUsage(pair,0,now+13*minute),null);
assert.equal(ctx.forecastUsage([point(240,[null,4]),...pair],1,now).rate,.5);
assert.equal(ctx.forecastUsage([point(7,[15,5]),point(5,[null,6]),pair[1]],0,now).rate,2*60/7);
assert.equal(ctx.forecastUsage([pair[0],point(0,[17,6],{group:'B'})],0,now),null);
assert.equal(ctx.forecastUsage([pair[0],point(0,[0,0])],0,now),null);
assert.equal(ctx.forecastUsage([point(30,[12,5],{resetAt:[now-minute,null]}),pair[1]],0,now),null);
assert.equal(ctx.forecastUsage([point(30,[12,5],{resetAt:[null,null]}),pair[1]],0,now),null);
assert.equal(hours([point(80,[5,5]),pair[1]]).observed[14],false);
assert.equal(ctx.usagePatterns([point(10,[null,3]),point(0,[null,5])],now,1).hours[14],2);
console.log('forecast, gaps, cycles, partial readings, account separation, hours OK');
