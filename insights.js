const hourMs = 3600000;
const dayMs = 24 * hourMs;
const historyRetention = 30 * dayMs;
const freshnessMs = 12 * 60000;

function usageValues(provider, values) {
  return [0,1].map(i => {
    const value = values?.[i];
    return Number.isFinite(value) && value >= 0 && value <= 100
      ? (provider === 'chatgpt' ? +(100 - value).toFixed(2) : value)
      : null;
  });
}

function usageDelta(previous, current, index) {
  const a = previous?.used[index], b = current.used[index];
  const elapsed = current.at - previous?.at;
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a || elapsed <= 0 || previous.group !== current.group) return null;
  const oldReset = previous.resetAt[index], newReset = current.resetAt[index];
  if (oldReset && current.at >= oldReset) return null;
  if (oldReset && newReset && Math.abs(oldReset - newReset) > 2 * 60000) return null;
  // Sparse readings need a matching reset timestamp to establish cycle continuity.
  if (elapsed > 20 * 60000 && !(oldReset && newReset)) return null;
  return b - a;
}

function forecastSeries(points, index, now = Date.now()) {
  const windowMs = index === 1 ? dayMs : hourMs;
  const relevant = points.filter(point => point.at >= now - windowMs && Number.isFinite(point.used[index]));
  const sample = relevant.at(-1);
  if (!sample || !Number.isFinite(sample.used[index])) return {count:0,sample:null,first:null,positive:0};
  let first = sample, positive = 0, count = 1;
  for (let i = relevant.length - 1; i > 0; i--) {
    const delta = usageDelta(relevant[i - 1], relevant[i], index);
    if (delta === null) break;
    first = relevant[i - 1];
    count++;
    if (delta > 0) positive++;
  }
  return {count,sample,first,positive};
}

function forecastUsage(points, index, now = Date.now()) {
  const {sample,first,positive} = forecastSeries(points,index,now);
  if (!sample || now - sample.at > freshnessMs) return null;
  if (sample.resetAt[index] && sample.resetAt[index] <= now) return null;
  const span = sample.at - first.at;
  if (span < 5 * 60000 || positive < 1) return null;
  const rate = (sample.used[index] - first.used[index]) * hourMs / span;
  const at = sample.at + (100 - sample.used[index]) * hourMs / rate;
  return {rate, at, beforeReset: sample.resetAt[index] ? at < sample.resetAt[index] : null};
}

function usagePatterns(points, now = Date.now(), index = 0) {
  const days = Array.from({length:30}, (_,i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - 29 + i);
    return {date, peak:null};
  });
  const dayKey = date => [date.getFullYear(), date.getMonth(), date.getDate()].join('/');
  const byDay = new Map(days.map(day => [dayKey(day.date),day]));
  const hours = Array(24).fill(0);
  let increases = 0;
  const previousByGroup = new Map();
  const observed = Array(24).fill(false);
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const date = new Date(point.at);
    const day = byDay.get(dayKey(date));
    const peak = point.used[0] ?? point.used[1];
    if (day && Number.isFinite(peak)) day.peak = Math.max(day.peak ?? 0, peak);
    if (!Number.isFinite(point.used[index])) continue;
    // Never infer an increase across accounts, documents, or quota resets.
    const prior = previousByGroup.get(point.group);
    const delta = usageDelta(prior, point, index);
    previousByGroup.set(point.group, point);
    if (delta === null) continue;
    const lastDate = new Date(prior.at);
    if (point.at - prior.at > 20 * 60000 &&
        (dayKey(date) !== dayKey(lastDate) || date.getHours() !== lastDate.getHours())) continue;
    observed[date.getHours()] = true;
    if (delta > 0) {
      hours[date.getHours()] += delta;
      increases++;
    }
  }
  const total = hours.reduce((a,b) => a + b, 0);
  const peakHour = hours.indexOf(Math.max(...hours));
  const personality = increases < 4 ? 'insufficient'
    : hours[peakHour] / total >= 0.45 ? 'focus'
    : hours.slice(0,6).concat(hours.slice(22)).reduce((a,b) => a+b, 0) / total >= 0.5 ? 'night'
    : 'steady';
  return {days,hours,observed,personality};
}
