const servicePrefix = 'usage-service:';
const builtInServices = [
  {id:'chatgpt', name:'ChatGPT', url:'https://chatgpt.com/'},
  {id:'gemini', name:'Gemini', url:'https://gemini.google.com/'},
  {id:'claude', name:'Claude', url:'https://claude.ai/', defaultEnabled:false},
  {id:'muse', name:'Muse', url:'https://muse.ai/'}
];

function serviceKey(id) {
  return servicePrefix + id;
}

function isServiceEnabled(entry, provider) {
  return entry?.deleted !== true && (entry?.enabled ?? provider?.defaultEnabled ?? true);
}

function httpsAddress(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('로그인 정보가 포함되지 않은 HTTPS 주소를 입력하세요.');
  }
  return url.href;
}

function geminiUsageUrl(page) {
  const accountPath = page.pathname.match(/^\/u\/\d+(?=\/|$)/)?.[0] || '';
  return page.origin + accountPath + '/usage';
}

const preferenceKey = 'usage-insight-preferences';
const historyKey = 'usage-insight-history';
const latestKey = 'usage-insight-latest';

function providerFor(origin) {
  return builtInServices.find(item => new URL(item.url).origin === origin);
}

function officialUsageUrl(provider, page) {
  if (provider === 'gemini') return geminiUsageUrl(page);
  if (provider === 'muse') return 'https://muse.ai/';
  if (provider === 'claude') return 'https://claude.ai/settings/usage';
  return 'https://chatgpt.com/settings/usage?tab=overview';
}
