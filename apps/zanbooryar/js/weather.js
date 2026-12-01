'use strict';
// شرایط جوی زنبورستان از داده‌های آنلاین (Open-Meteo)، ثبت پیوسته هر ۱۵ دقیقه در IndexedDB.
// برنامه در پس‌زمینه اجرا نمی‌شود؛ هر بار که آنلاین باز شود، فاصلهٔ خالی از آخرین ثبت تا اکنون از دادهٔ تاریخی پر می‌شود.
// دما، رطوبت، باد و بارش ۱۵ دقیقه‌ای‌اند؛ فشار، ابر، UV، کد وضعیت هوا و آلاینده‌ها در منبع فقط ساعتی‌اند.
const Weather = (() => {
  const META_KEY = 'zanbooryar.weatherMeta';
  const meta = () => { try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch { return {}; } };
  const setMeta = m => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch {} };
  const POLLUTANTS = ['pm10', 'pm2_5', 'dust', 'ozone', 'nitrogen_dioxide', 'sulphur_dioxide', 'carbon_monoxide'];
  const AQI_OF = { pm10: 'us_aqi_pm10', pm2_5: 'us_aqi_pm2_5', ozone: 'us_aqi_ozone', nitrogen_dioxide: 'us_aqi_nitrogen_dioxide', sulphur_dioxide: 'us_aqi_sulphur_dioxide', carbon_monoxide: 'us_aqi_carbon_monoxide' };
  // دستهٔ «ناسالم برای گروه‌های حساس» در شاخص استاندارد US AQI از ۱۰۱ شروع می‌شود
  const AQI_UNHEALTHY_SENSITIVE = 101;
  const busy = new Set();
  // خلاصهٔ روزانه برای قاعدهٔ رنگ وضعیت: { زنبورستان: { YYYY-MM-DD: [بیشینهٔ دما، تعداد ثبت ۱۵ دقیقه‌ای بالای ۲۰ درجه] } }
  const DAILY_KEY = 'zanbooryar.dailyWx';
  let dailyCache = null;
  const loadDaily = () => { if (!dailyCache) { try { dailyCache = JSON.parse(localStorage.getItem(DAILY_KEY) || '{}'); } catch { dailyCache = {}; } } return dailyCache; };
  const saveDaily = () => { try { localStorage.setItem(DAILY_KEY, JSON.stringify(dailyCache)); } catch {} };
  const dayKey = (iso, tz) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(0, 10); } };
  async function rebuildDaily(ap, fromIso) {
    const list = await Media.weatherRange(ap.id, new Date(new Date(fromIso).getTime() - 86400000).toISOString(), new Date(Date.now() + 86400000).toISOString());
    const days = {};
    list.forEach(r => {
      if (r.temp == null) return;
      const k = dayKey(r.t, ap.timezone), dd = days[k] || (days[k] = [-Infinity, 0]);
      dd[0] = Math.max(dd[0], r.temp);
      if (r.temp > (typeof TEMP_RULE !== 'undefined' ? TEMP_RULE.warmC : 20)) dd[1]++;
    });
    const c = loadDaily(); c[ap.id] = Object.assign(c[ap.id] || {}, days); saveDaily();
  }

  async function backfill(ap) {
    if (!navigator.onLine || ap.lat == null || busy.has(ap.id)) return 0;
    busy.add(ap.id);
    try {
      const m = meta(), last = m[ap.id]?.last ? new Date(m[ap.id].last) : null, now = new Date();
      if (last && now - last < 15 * 60000) return 0;
      // نخستین بار: از قدیمی‌ترین تاریخ مرجع کندوهای این زنبورستان (حداکثر ۹۲ روز، محدودیت منبع)
      const firstRef = Store.hivesOf(ap.id).map(h => (h.createdAt || '').slice(0, 10)).concat((ap.createdAt || '').slice(0, 10)).filter(Boolean).sort()[0];
      const days = Math.min(92, last ? Math.ceil((now - last) / 86400000) + 1 : Math.max(2, firstRef ? Math.ceil((now - new Date(firstRef)) / 86400000) + 1 : 2));
      const base = `latitude=${ap.lat}&longitude=${ap.lng}&past_days=${days}&forecast_days=1&timezone=UTC`;
      const [wx, aq] = await Promise.all([
        fetch(`https://api.open-meteo.com/v1/forecast?${base}&minutely_15=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&hourly=surface_pressure,cloud_cover,uv_index,precipitation,weather_code`).then(r => r.ok ? r.json() : Promise.reject(r.status)),
        fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${base}&hourly=${[...POLLUTANTS, 'us_aqi', ...Object.values(AQI_OF)].join(',')}`).then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      const hourIdx = new Map((wx.hourly?.time || []).map((tm, i) => [tm.slice(0, 13), i]));
      const aqIdx = new Map((aq?.hourly?.time || []).map((tm, i) => [tm.slice(0, 13), i]));
      const recs = [];
      const q = wx.minutely_15 || {};
      (q.time || []).forEach((tm, i) => {
        const at = new Date(tm + 'Z');
        if (at > now || (last && at <= last)) return;
        const hi = hourIdx.get(tm.slice(0, 13)), ai = aqIdx.get(tm.slice(0, 13));
        const H = k => hi == null ? null : wx.hourly[k]?.[hi] ?? null;
        const A = k => ai == null ? null : aq.hourly[k]?.[ai] ?? null;
        if (q.temperature_2m[i] == null) return;
        recs.push({
          key: `${ap.id}|${at.toISOString()}`, apiaryId: ap.id, t: at.toISOString(),
          temp: q.temperature_2m[i], rh: q.relative_humidity_2m[i], wind: q.wind_speed_10m[i], precip15: q.precipitation[i],
          pressure: H('surface_pressure'), cloud: H('cloud_cover'), uv: H('uv_index'), code: H('weather_code'), precipHour: H('precipitation'),
          air: aq ? Object.fromEntries([...POLLUTANTS, 'us_aqi', ...Object.values(AQI_OF)].map(k => [k, A(k)])) : null,
        });
      });
      if (recs.length) {
        await Media.putWeather(recs);
        m[ap.id] = { last: recs[recs.length - 1].t };
        setMeta(m);
        await rebuildDaily(ap, recs[0].t);
      }
      return recs.length;
    } finally { busy.delete(ap.id); }
  }

  // نزدیک‌ترین ثبت به یک زمان (حداکثر ۳۰ دقیقه فاصله)
  async function at(apiaryId, iso) {
    const tt = new Date(iso).getTime();
    const list = await Media.weatherRange(apiaryId, new Date(tt - 30 * 60000).toISOString(), new Date(tt + 30 * 60000).toISOString());
    if (!list.length) return null;
    return list.reduce((b, r) => Math.abs(new Date(r.t) - tt) < Math.abs(new Date(b.t) - tt) ? r : b);
  }

  // خلاصهٔ روز: ساعت‌های ابری و بارانی بر اساس کد استاندارد WMO
  async function daySummary(apiaryId, iso) {
    const d0 = new Date(iso); d0.setHours(0, 0, 0, 0); // روز محلی
    const list = await Media.weatherRange(apiaryId, d0.toISOString(), new Date(d0.getTime() + 86400000).toISOString());
    const isCloudy = c => c === 2 || c === 3 || c === 45 || c === 48; // نیمه‌ابری، ابری، مه
    const isRain = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95; // نم‌نم، باران، رگبار، توفان
    const spans = pred => {
      const out = []; let cur = null;
      list.forEach(r => {
        if (r.code != null && pred(r.code)) { if (!cur) cur = { from: r.t, to: r.t }; else cur.to = r.t; }
        else if (cur) { out.push(cur); cur = null; }
      });
      if (cur) out.push(cur);
      return out;
    };
    return { cloudy: spans(isCloudy), rainy: spans(isRain), count: list.length };
  }

  // آلاینده‌هایی که از مرز «ناسالم برای گروه‌های حساس» گذشته‌اند
  function highPollutants(air) {
    if (!air) return [];
    return Object.entries(AQI_OF).filter(([, k]) => air[k] != null && air[k] >= AQI_UNHEALTHY_SENSITIVE)
      .map(([p, k]) => ({ pollutant: p, value: air[p], aqi: air[k] }));
  }

  // پیش‌بینی ۷۲ ساعت آینده (۴۸ ساعت برای همهٔ هشدارها، ۷۲ ساعت برای رویدادهای بسیار شدید؛ ۲۹۳) — آستانه‌ها: WEATHER_ALERTS
  const fcCache = {};
  async function forecast(ap) {
    if (ap.lat == null) return null;
    const c = fcCache[ap.id];
    if (c && Date.now() - c.at < 15 * 60000) return c.data;
    if (!navigator.onLine) return c?.data || null;
    const base = `latitude=${ap.lat}&longitude=${ap.lng}&forecast_days=3&timezone=UTC`;
    const [wx, aq] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?${base}&hourly=temperature_2m,wind_speed_10m,precipitation,weather_code`).then(r => r.ok ? r.json() : Promise.reject(r.status)),
      fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${base}&hourly=${Object.values(AQI_OF).join(',')}`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]);
    const now = Date.now(), until = now + 72 * 3600000, hours = [];
    const aqIdx = new Map((aq?.hourly?.time || []).map((tm, i) => [tm, i]));
    wx.hourly.time.forEach((tm, i) => {
      const at = new Date(tm + 'Z').getTime();
      if (at < now - 3600000 || at > until) return;
      const ai = aqIdx.get(tm);
      hours.push({ t: new Date(at).toISOString(), temp: wx.hourly.temperature_2m[i], wind: wx.hourly.wind_speed_10m[i], precip: wx.hourly.precipitation[i], code: wx.hourly.weather_code[i],
        aqi: ai == null ? null : Object.fromEntries(Object.entries(AQI_OF).map(([p, k]) => [p, aq.hourly[k]?.[ai] ?? null])) });
    });
    fcCache[ap.id] = { at: Date.now(), data: hours };
    return hours;
  }
  // تبدیل ساعت‌های پیش‌بینی به هشدارهای پیوسته: [{type, from, to, peak, severe}]
  // همهٔ هشدارها تا ۴۸ ساعت؛ رویداد بسیار شدید (کدهای WMO و باد طبق WEATHER_ALERTS.severe) تا ۷۲ ساعت (۲۹۸)
  const SEVERE_OF = { rain: h => WEATHER_ALERTS.severe.rainCodes.includes(h.code), snow: h => WEATHER_ALERTS.severe.snowCodes.includes(h.code),
    storm: h => WEATHER_ALERTS.severe.stormCodes.includes(h.code), hail: h => WEATHER_ALERTS.severe.stormCodes.includes(h.code), wind: h => h.wind != null && h.wind >= WEATHER_ALERTS.severe.windKmh };
  function alerts(hours) {
    const list = alertSpans(hours), cut = new Date(Date.now() + 48 * 3600000).toISOString();
    return list.map(a => ({ ...a, severe: !!SEVERE_OF[a.type] && hours.some(h => h.t >= a.from && h.t <= a.to && SEVERE_OF[a.type](h)) }))
      .filter(a => a.from <= cut || a.severe);
  }
  function alertSpans(hours) {
    const A = WEATHER_ALERTS, out = [];
    const tests = {
      heat: h => h.temp != null && h.temp > A.heatC ? h.temp : null,
      cold: h => h.temp != null && h.temp <= A.coldC ? h.temp : null,
      wind: h => A.windKmh != null && h.wind != null && h.wind > A.windKmh ? h.wind : null,
      storm: h => A.stormCodes.includes(h.code) ? h.code : null,
      hail: h => A.hailCodes.includes(h.code) ? h.code : null,
      snow: h => A.snowCodes.includes(h.code) ? h.code : null,
      rain: h => (h.precip > 0 && !A.snowCodes.includes(h.code)) || A.rainCodes.includes(h.code) ? h.precip : null,
      pollution: h => { const hi = Object.entries(h.aqi || {}).filter(([, v]) => v != null && v >= AQI_UNHEALTHY_SENSITIVE); return hi.length ? hi.map(([p]) => p).join(',') : null; },
    };
    for (const [type, fn] of Object.entries(tests)) {
      let cur = null;
      hours.forEach(h => {
        const v = fn(h);
        if (v != null) {
          if (!cur) cur = { type, from: h.t, to: h.t, peak: v };
          else { cur.to = h.t; if (typeof v === 'number' && (type === 'cold' ? v < cur.peak : v > cur.peak)) cur.peak = v; if (typeof v === 'string' && !String(cur.peak).includes(v)) cur.peak += ',' + v; }
        } else if (cur) { out.push(cur); cur = null; }
      });
      if (cur) out.push(cur);
    }
    return out.sort((a, b) => a.from.localeCompare(b.from));
  }
  // جدول روزانهٔ هشدارها (۲۹۳ الف): هر روز یک سطر، هر نوع هشدار با همهٔ بازه‌هایش
  function alertDays(list) {
    const days = new Map();
    list.forEach(a => {
      const d = new Date(a.from), key = d.toLocaleDateString('en-CA'), day = days.get(key) || days.set(key, { key, at: a.from, types: new Map() }).get(key);
      const x = day.types.get(a.type) || day.types.set(a.type, { type: a.type, spans: [], severe: false }).get(a.type);
      x.spans.push(a); x.severe = x.severe || a.severe;
    });
    return [...days.values()].map(d => ({ ...d, types: [...d.types.values()] }));
  }
  const dailyOf = apiaryId => loadDaily()[apiaryId] || {};
  async function latest(apiaryId) {
    const now = new Date();
    const list = await Media.weatherRange(apiaryId, new Date(now.getTime() - 3 * 3600000).toISOString(), now.toISOString());
    return list[list.length - 1] || null;
  }
  return { backfill, at, daySummary, highPollutants, forecast, alerts, alertDays, dailyOf, latest, rebuildDaily };
})();

// آستانه‌های هشدار ۴۸ ساعته — تعیین‌شده توسط زنبوردار (مورد ۴۵)؛ هر عدد قابل تغییر است
const WEATHER_ALERTS = {
  heatC: 37,          // گرمای شدید: بیش از ۳۷ درجه
  windKmh: 25,        // باد شدید: بیش از ۲۵ کیلومتر بر ساعت (موقت؛ زنبوردار مطمئن نیست)
  coldC: -10,         // سرمای شدید: منفی ۱۰ درجه و پایین‌تر
  // کدهای استاندارد سازمان جهانی هواشناسی (WMO)
  rainCodes: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82],   // هر بارانی
  stormCodes: [95, 96, 99],                                           // توفان تندری
  hailCodes: [96, 99],                                                // تگرگ
  snowCodes: [71, 73, 75, 77, 85, 86],                                // برف
  // رویداد بسیار شدید ← هشدار ۷۲ ساعته (۲۹۸ الف؛ استانداردهای هواشناسی، نه زنبور): باران شدید، رگبار بسیار شدید و باران یخ‌زنندهٔ شدید،
  // برف سنگین، توفان تندری با تگرگ، و باد ۵۰ km/h و بیشتر (بوفورت ۷)
  severe: { rainCodes: [65, 67, 82], snowCodes: [75, 86], stormCodes: [96, 99], windKmh: 50 },
};

// رنگ شرایط فعلی آب‌وهوا (۲۹۴–۲۹۶): [مرز بالا، کلاس]؛ آخرین بدون مرز. مرزهای دما و باد از منابع رفتار پرواز زنبور
// (پرواز از ~۱۰°، بهترین ۲۰–۳۰°، توقف ~۴۰°؛ کاهش جمع‌آوری از ~۱۲ km/h، توقف ~۲۴ km/h) و تأیید زنبوردار؛
// AQI و ذرات: استاندارد EPA آمریکا؛ UV: استاندارد سازمان جهانی بهداشت (هر دو برای سلامت انسان)
const WX_COLORS = {
  temp: [[10, 'wc-cold2'], [20, 'wc-cold'], [36, 'wc-ok'], [40, 'wc-warm'], [null, 'wc-hot']],
  wind: [[12, 'wc-ok'], [24, 'wc-warm'], [null, 'wc-hot']],
  aqi: [[50, 'wc-ok'], [100, 'wc-mod'], [150, 'wc-warm'], [200, 'wc-hot'], [300, 'wc-vhot'], [null, 'wc-haz']],
  pm10: [[54, 'wc-ok'], [154, 'wc-mod'], [254, 'wc-warm'], [354, 'wc-hot'], [424, 'wc-vhot'], [null, 'wc-haz']],
  uv: [[2, 'wc-ok'], [5, 'wc-mod'], [7, 'wc-warm'], [10, 'wc-hot'], [null, 'wc-vhot']],
};
const wxClass = (kind, v) => v == null ? '' : (WX_COLORS[kind].find(([max]) => max == null || v <= max) || [])[1] || '';

// هشدار شرایط جوی هنگام شروع بازرسی — مقادیر زنبوردار (۱۱۷، ۱۱۹): کمینهٔ دما برای باز کردن کندو ۲۰ درجه؛
// بقیهٔ شرایط همان هشدار ۴۸ ساعته؛ بازهٔ بررسی: کندوی یک‌طبقه تا نیم ساعت، دو طبقه و بیشتر تا یک ساعت و نیم بعد
const INSPECT_WEATHER = { minTempC: 20, windowMin: { oneBox: 30, multiBox: 90 } };
async function inspectionWeatherWarnings(ap, hives) {
  if (!ap || ap.lat == null) return [];
  const win = Math.max(...hives.map(h => boxesOf(h).length > 1 ? INSPECT_WEATHER.windowMin.multiBox : INSPECT_WEATHER.windowMin.oneBox));
  const now = Date.now(), until = now + win * 60000, pts = [];
  try { const w = await Weather.latest(ap.id); if (w) pts.push({ t: w.t, temp: w.temp, wind: w.wind, precip: w.precip15 || 0, code: w.code, aqi: null }); } catch {}
  try { (await Weather.forecast(ap) || []).forEach(h => { const at = Date.parse(h.t); if (at + 3600000 > now && at <= until) pts.push(h); }); } catch {}
  if (!pts.length) return [];
  const out = Weather.alerts(pts).map(a => ({ type: a.type, peak: a.peak }));
  const low = pts.filter(p => p.temp != null && p.temp < INSPECT_WEATHER.minTempC);
  if (low.length && !out.some(a => a.type === 'cold')) out.unshift({ type: 'cool_open', peak: Math.min(...low.map(p => p.temp)) });
  return out.map(a => ({ ...a, win }));
}

// پر کردن آب‌وهوای زنبورستان‌ها و بازرسی‌هایی که هنگام ثبت اینترنت نداشتند
async function syncWeather() {
  if (!navigator.onLine) return;
  let added = 0;
  for (const ap of Store.apiaries()) { try { added += await Weather.backfill(ap); } catch {} }
  if (added) refreshIfView();
  for (const v of Store.live('visits').filter(v => !v.weather && v.startedAt)) {
    try {
      const w = await Weather.at(v.apiaryId, v.startedAt);
      if (w) Store.upsert('visits', { id: v.id, weather: snapshotWeather(w) });
    } catch {}
  }
}
const snapshotWeather = w => ({
  t: w.t, temp: w.temp, rh: w.rh, wind: w.wind, pressure: w.pressure, cloud: w.cloud, uv: w.uv, code: w.code,
  precip: w.precip15, air: w.air, high: Weather.highPollutants(w.air), source: 'open-meteo',
});
