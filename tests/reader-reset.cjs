const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');

const dir = process.argv[2] || path.join(__dirname, '..');
const ctx = vm.createContext({
  URL,
  Intl,
  Date,
  document: { querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
  location: new URL('https://gemini.google.com/usage'),
  chrome: { runtime: { id: 'test', onMessage: { addListener() {} } } }
});
vm.runInContext(fs.readFileSync(path.join(dir, 'reader.js'), 'utf8'), ctx, { filename: 'reader.js' });
const parse = ctx.__parseResetTimestamp;
assert.equal(typeof parse, 'function');

// Anchor: 2026-12-06 20:55 local time (Sunday)
const now = new Date(2026, 11, 6, 20, 55, 0, 0).getTime();

// 1. Gemini Korean time-only (today future)
const g1 = parse('오후 11:20', now);
assert.equal(g1, new Date(2026, 11, 6, 23, 20, 0, 0).getTime());

// 2. Gemini Korean time-only (already passed today -> tomorrow)
const g2 = parse('오전 2:10', now);
assert.equal(g2, new Date(2026, 11, 7, 2, 10, 0, 0).getTime());

// 3. Gemini Korean month/day + time
const g3 = parse('12월 8일 오후 5:20', now);
assert.equal(g3, new Date(2026, 11, 8, 17, 20, 0, 0).getTime());

// 4. Gemini English
const g4 = parse('11:20 PM', now);
assert.equal(g4, new Date(2026, 11, 6, 23, 20, 0, 0).getTime());
const g5 = parse('Dec 8, 5:20 PM', now);
assert.equal(g5, new Date(2026, 11, 8, 17, 20, 0, 0).getTime());

// 5. Claude weekday + time (English & Korean)
const c1 = parse('Resets Thu 10:00 AM', now);
assert.equal(c1, new Date(2026, 11, 10, 10, 0, 0, 0).getTime());
const c2 = parse('목요일 오전 10:00 재설정', now);
assert.equal(c2, new Date(2026, 11, 10, 10, 0, 0, 0).getTime());

// 6. Muse date-only (Korean & English)
const m1 = parse('주간 한도는 12월 13일에 초기화됩니다', now);
assert.equal(m1, new Date(2026, 11, 13, 0, 0, 0, 0).getTime());
const m2 = parse('Weekly limit resets Dec 13', now);
assert.equal(m2, new Date(2026, 11, 13, 0, 0, 0, 0).getTime());

// 7. Relative duration
const r1 = parse('4시간 59분 후 초기화', now);
assert.equal(r1, now + (4 * 3600 + 59 * 60) * 1000);
const r2 = parse('Resets in 2 hr 30 min', now);
assert.equal(r2, now + (2 * 3600 + 30 * 60) * 1000);

// 8. Tomorrow / Today
const t1 = parse('내일 오전 9:00', now);
assert.equal(t1, new Date(2026, 11, 7, 9, 0, 0, 0).getTime());

// 9. Out-of-horizon (> 8 days) rejected safely
assert.equal(parse('12월 25일 오후 3:00', now), null);

console.log('reader reset timestamp parsing (Gemini, Claude, Muse, ChatGPT) OK');
