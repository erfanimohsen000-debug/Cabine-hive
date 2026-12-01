'use strict';

/* ============================================================
   زنبوریار — قانون اصلی:
   اولویت ۱ = سلامت کندو و زنبورها
   اولویت ۲ = محصول و بهره‌وری زنبوردار
   ============================================================ */

// ---------- تنظیمات و زبان ----------
const SETTINGS_KEY = 'zanbooryar.settings';
const Settings = {
  v: { lang: 'auto', calendar: 'auto', mapProvider: 'osm', neshanKey: '', weightUnit: 'kg' },
  load() { try { Object.assign(this.v, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch {} },
  save() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.v)); } catch {} },
};

// زبان‌های زنبوریار (۳۰۸ الف): فارسی و انگلیسی + زبان‌های پرکاربرد زنبورداری با ترجمهٔ ماشینی (نیازمند بازبینی)؛
// cal: تقویم پیش‌فرض (۳۱۳ الف)
const LANGS = {
  fa: { cal: 'persian' }, en: { cal: 'gregory' }, ar: { cal: 'islamic-umalqura' }, tr: { cal: 'gregory' }, ckb: { cal: 'gregory' }, ur: { cal: 'gregory' },
  ru: { cal: 'gregory' }, es: { cal: 'gregory' }, pt: { cal: 'gregory' }, fr: { cal: 'gregory' }, de: { cal: 'gregory' }, it: { cal: 'gregory' },
};
// زبان گوشی: نخستین زبان دستگاه که در زنبوریار هست؛ وگرنه انگلیسی
function deviceLang() {
  for (const l of navigator.languages?.length ? navigator.languages : [navigator.language || 'en']) {
    const c = String(l).toLowerCase(), base = c.split('-')[0];
    if (c.startsWith('ckb') || c === 'ku-iq' || c.startsWith('ku-arab')) { if (I18N.ckb) return 'ckb'; continue; }
    if (I18N[base] && LANGS[base]) return base;
  }
  return 'en';
}
let LANG = 'fa';
function applyLang() {
  LANG = Settings.v.lang === 'auto' ? deviceLang() : Settings.v.lang;
  if (!I18N[LANG]) LANG = 'en';
  document.documentElement.lang = LANG;
  document.documentElement.dir = I18N[LANG]._dir;
  document.title = t('app_name');
}
function t(key, params) {
  let s = I18N[LANG][key] ?? I18N.en[key] ?? key;
  if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '');
  return s;
}
// پیام‌های ارزیابی: [عنوان، اقدام]
function tPair(key, params) {
  const p = I18N[LANG][key] ?? I18N.en[key] ?? [key, ''];
  const f = s => params ? s.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '') : s;
  return [f(p[0]), f(p[1])];
}
const fmtNum = n => (n ?? '') === '' || isNaN(Number(n)) ? t('none') : Number(n).toLocaleString(I18N[LANG]._locale, { useGrouping: false, maximumFractionDigits: 6 });
const localDigits = s => LANG === 'fa' ? String(s ?? '').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) : String(s ?? '');
// شمارهٔ کندو: اگر فقط عدد است با ارقام زبان کاربر، اگر حروف لاتین دارد (مثل A01) همان‌طور که وارد شده
const codeText = c => /^[0-9۰-۹]+$/.test(String(c ?? '')) ? localDigits(c) : String(c ?? '');
const code = c => esc(codeText(c));
function fmtDate(iso) {
  if (!iso) return t('none');
  try { return new Date(iso + 'T12:00:00').toLocaleDateString(I18N[LANG]._dateLocale + '-u-ca-' + calKind(), { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return iso; }
}

// ---------- ذخیره‌سازی محلی (آفلاین‌محور، آماده برای همگام‌سازی) ----------
const DB_KEY = 'zanbooryar.v1';
const SCHEMA_VERSION = 4;
const TABLES = ['apiaries', 'hives', 'frames', 'inspections', 'events', 'breeds', 'visits', 'frameChecks', 'frameEvals', 'healthCases', 'hiveChecks', 'profile', 'tasks', 'varroaTests', 'equipment'];

// تبدیل داده‌های نسخهٔ ۱ (زنبورستان به‌صورت متن روی کندو) به ساختار نسخهٔ ۲
function migrate(d) {
  const out = { schemaVersion: SCHEMA_VERSION };
  TABLES.forEach(tb => out[tb] = Array.isArray(d[tb]) ? d[tb] : []);
  const from = d.schemaVersion || 1;
  const now = new Date().toISOString();
  if (from < 2) migrateV1(out, now);
  if (from < 3) {
    // نسخهٔ ۳: پیکربندی جداگانهٔ هر طبقه و منطقهٔ زمانی زنبورستان
    out.hives.forEach(h => {
      if (!Array.isArray(h.boxConfig)) h.boxConfig = Array.from({ length: Number(h.boxes) || 1 }, () => ({ kind: 'normal', slots: h.framesPerBox || 10, frameH: h.frameH, excluder: false }));
    });
    out.apiaries.forEach(a => { if (!a.timezone) a.timezone = deviceTZ(); });
  }
  if (from < 4) {
    // نسخهٔ ۴: چیدمان جداگانهٔ هر طبقه؛ تعداد جایگاه همهٔ طبقه‌ها برابر مبنای کندو
    out.hives.forEach(h => {
      (h.boxConfig || []).forEach(b => { b.layout = b.layout || h.layout || 'cold'; b.slots = h.framesPerBox || b.slots; });
    });
  }
  return { data: out, migrated: from < 2 && out.hives.length > 0, upgraded: from < SCHEMA_VERSION };
}
const deviceTZ = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
function migrateV1(out, now) {
  const byName = new Map();
  const live = out.hives.filter(h => !h.deleted);
  out.hives.forEach(h => {
    const name = (h.apiary || '').trim() || t('default_apiary');
    if (!byName.has(name)) byName.set(name, { id: newId(), name, rows: 1, region: {}, createdAt: now, updatedAt: now, deleted: false, syncStatus: 'pending' });
    const ap = byName.get(name);
    h.apiaryId = ap.id;
    h.row = h.row || 1;
    h.pos = h.pos || (live.filter(x => x.apiaryId === ap.id).indexOf(h) + 1 || 1);
    h.hiveType = HIVE_TYPE_MIGRATE[h.hiveType] || h.hiveType || 'langstroth';
    h.layout = h.layout || 'cold';
    const def = HIVE_TYPES[h.hiveType] || HIVE_TYPES.langstroth;
    h.framesPerBox = h.framesPerBox || def.frames;
    h.frameW = h.frameW || def.w; h.frameH = h.frameH || def.h;
    h.boxes = Number(h.boxes) || 1;
    delete h.apiary;
    h.updatedAt = now; h.syncStatus = 'pending';
  });
  out.apiaries = [...byName.values()];
}

const emptyData = () => ({ schemaVersion: SCHEMA_VERSION, ...Object.fromEntries(TABLES.map(k => [k, []])) });
const Store = {
  data: emptyData(),
  key: null, // دادهٔ هر حساب جدا (۱۸۷ ب): zanbooryar.v1.u.<شناسهٔ حساب>
  // پیش از ورود هیچ داده‌ای باز نمی‌شود؛ دادهٔ قدیمیِ بدون حساب به نخستین حسابی می‌رسد که روی این دستگاه وارد شود (۱۸۸)
  useAccount(id) {
    const k = id ? DB_KEY + '.u.' + id : window.ZB_ARTIFACT ? DB_KEY + '.artifact' : null; // آرتیفکت بدون حساب (۳۸۲، ۳۸۳)
    try {
      if (k && !localStorage.getItem(k) && localStorage.getItem(DB_KEY) && !localStorage.getItem(DB_KEY + '.claimed')) {
        localStorage.setItem(k, localStorage.getItem(DB_KEY)); localStorage.setItem(DB_KEY + '.claimed', id);
      }
    } catch (e) { console.warn(e); }
    this.key = k; this.data = emptyData();
    if (k) this.load();
  },
  load() {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return;
      const r = migrate(JSON.parse(raw));
      this.data = r.data;
      if (r.upgraded) this.save();
      if (r.migrated) setTimeout(() => toast(t('migrated')), 400);
    } catch (e) { console.warn('load failed', e); }
  },
  save() {
    if (!this.key) return false;
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); return true; }
    catch (e) { toast(t('save_failed')); return false; }
  },
  upsert(table, rec) {
    const now = new Date().toISOString();
    const list = this.data[table];
    const i = list.findIndex(r => r.id === rec.id);
    const base = { id: newId(), createdAt: now, deleted: false };
    const merged = Object.assign(base, i >= 0 ? list[i] : {}, rec, { updatedAt: now, syncStatus: 'pending' });
    if (i >= 0) list[i] = merged; else list.push(merged);
    this.save();
    return merged;
  },
  remove(table, id) { // حذف نرم برای همگام‌سازی آینده
    if (this.data[table].some(r => r.id === id)) this.upsert(table, { id, deleted: true });
  },
  live(table) { return this.data[table].filter(r => !r.deleted); },
  get(table, id) { return this.data[table].find(r => r.id === id && !r.deleted); },
  apiaries() { return this.live('apiaries').sort((a, b) => a.name.localeCompare(b.name, LANG)); },
  hivesOf(apiaryId) {
    return this.live('hives').filter(h => h.apiaryId === apiaryId)
      .sort((a, b) => (a.row - b.row) || (a.pos - b.pos));
  },
  framesOf(hiveId) { return this.live('frames').filter(f => f.hiveId === hiveId && f.status !== 'retired' && f.status !== 'stored'); },
  inspectionsOf(hiveId) {
    return this.live('inspections').filter(x => x.hiveId === hiveId)
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  },
  eventsOf(hiveId) {
    return this.live('events').filter(e => e.hiveId === hiveId)
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  },
  logEvent(type, hiveId, data, date) {
    const e = this.upsert('events', { type, hiveId, date: date || todayISO(), data });
    if (typeof fillFrameWeight === 'function') fillFrameWeight(e);
    return e;
  },
  logApiaryEvent(type, apiaryId, data) { return this.upsert('events', { type, hiveId: null, apiaryId, date: todayISO(), data }); },
  apiaryEvents(apiaryId) {
    return this.live('events').filter(e => e.apiaryId === apiaryId && !e.hiveId)
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  },
};

function newId() {
  if (window.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ---------- ابزارها ----------
const $ = sel => document.querySelector(sel);
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2800);
}
// پنجرهٔ تأیید درون صفحه (confirm مرورگر در همه‌جا کار نمی‌کند)
function ask(msg) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgMsg').innerHTML = esc(msg).replace(/\n/g, '<br>'); d.hidden = false;
    $('#dlgOk').textContent = t('confirm'); $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; res(v); };
    $('#dlgOk').onclick = () => done(true); $('#dlgNo').onclick = () => done(false); $('#dlgNo').hidden = false;
  });
}
// پیام با یک دکمهٔ «تأیید»
function alertBox(msg) {
  return new Promise(res => {
    const d = $('#dlg'); $('#dlgMsg').innerHTML = esc(msg).replace(/\n/g, '<br>'); d.hidden = false;
    $('#dlgOk').textContent = t('confirm'); $('#dlgNo').hidden = true;
    $('#dlgOk').onclick = () => { d.hidden = true; $('#dlgNo').hidden = false; res(); };
  });
}
function todayISO() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
const daysSince = iso => Math.floor((new Date(todayISO()) - new Date(iso)) / 86400000);
const num = v => v === '' || v == null ? null : Number(v);
const opts = (map, cur, label = k => t(map[k] || k)) =>
  Object.keys(map).map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(label(k))}</option>`).join('');

// ---------- واژه‌نامه گزینه‌ها ----------
// ابعاد بیرونی قاب (میلی‌متر) — پیش‌فرض تقریبی و قابل ویرایش
const HIVE_TYPES = {
  langstroth: { w: 482, h: 232, frames: 10 },
  dadant: { w: 435, h: 300, frames: 10 },
  national: { w: 432, h: 216, frames: 11 },
  zander: { w: 420, h: 220, frames: 10 },
  layens: { w: 310, h: 370, frames: 20 },
  topbar: { w: 480, h: 300, frames: 24 },
  warre: { w: 300, h: 210, frames: 8 },
  local: { w: 400, h: 250, frames: 10 },
  other: { w: 450, h: 250, frames: 10 },
};
const HIVE_TYPE_LABEL = Object.fromEntries(Object.keys(HIVE_TYPES).map(k => [k, 'ht_' + k]));
const HIVE_TYPE_MIGRATE = { 'لانگستروث': 'langstroth', 'لانگستروث ۱۰ قاب': 'langstroth', 'دادانت': 'dadant', 'کندوی بومی': 'local', 'سایر': 'other' };
const HIVE_STATUS = { active: 'st_active', dead: 'st_dead', merged: 'st_merged', sold: 'st_sold' };
const LAYOUTS = { cold: 'layout_cold', warm: 'layout_warm' };
const FRAME_KINDS = { drawn: 'fk_drawn', foundation: 'fk_foundation', brood: 'fk_brood', honey: 'fk_honey', pollen: 'fk_pollen', feeder: 'fk_feeder', divider: 'fk_divider' };
const RETIRE_REASONS = { removed: 'rr_removed', damaged: 'rr_damaged', old: 'rr_old', mold: 'rr_mold', disease: 'rr_disease', other: 'rr_other' };
const CLIMATES = { arid: 'climate_arid', semiarid: 'climate_semiarid', temperate: 'climate_temperate', cold: 'climate_cold', mountain: 'climate_mountain', tropical: 'climate_tropical' };
const QUEEN_CELLS = { none: 'qc_none', swarm: 'qc_swarm', supersedure: 'qc_supersedure', emergency: 'qc_emergency' };
const LEVELS = { low: 'lv_low', medium: 'lv_medium', high: 'lv_high' };
const TEMPER = { calm: 'tm_calm', normal: 'tm_normal', aggressive: 'tm_aggressive' };
const SIGNS = ['varroa', 'deformedWing', 'foulbrood', 'chalkbrood', 'nosema', 'waxMoth', 'hiveBeetle', 'hornet', 'robbing', 'pesticide', 'layingWorker'];

// ---------- فصل بر اساس موقعیت زنبورستان (نه ماه تقویم) ----------
function season(dateISO, lat) {
  let m = new Date(dateISO + 'T12:00:00').getMonth() + 1;
  if (lat != null && lat < 0) m = ((m + 5) % 12) + 1; // نیم‌کرهٔ جنوبی: شش ماه جابه‌جایی
  return { cold: [11, 12, 1, 2, 3].includes(m), autumn: [9, 10, 11].includes(m) };
}
const apiaryOfHive = h => h && Store.get('apiaries', h.apiaryId);
// [ماه، روز] میلادی ← تاریخ ISO سال جاری و متن در تقویم کاربر
const mdISO = ([m, d]) => isoOf(new Date().getFullYear(), m, d);
const mdText = md => { const c = toCal(mdISO(md)); return `${fmtNum(c.d)} ${calMonthName(c.m)}`; };
function hemisphereLat(ap) {
  if (!ap) return null;
  const hm = ap.region?.hemisphere?.v;
  if (hm === 's') return -1;
  if (hm === 'n') return 1;
  return ap.lat ?? null;
}

// ---------- موتور ارزیابی ----------
// خروجی: هشدارهای سلامت (اولویت ۱) جدا و پیش از توصیه‌های تولید (اولویت ۲)
function assess(x, hive) {
  const health = [], production = [];
  const add = (level, key, params) => { const [title, action] = tPair(key, params); health.push({ level, title, action }); };
  const prod = (level, key) => { const [title, action] = tPair(key); production.push({ level, title, action }); };
  const { cold: coldSeason, autumn } = season(x.date, hemisphereLat(apiaryOfHive(hive)));

  // بیماری‌ها و آفات
  const s = x.signs || {};
  if (s.foulbrood) add('crit', 'a_foulbrood');
  if (s.pesticide) add('crit', 'a_pesticide');
  if (s.layingWorker) add('crit', 'a_layingWorker');
  const mitePct = x.miteCount !== '' && x.miteCount != null ? Number(x.miteCount) / 3 : null; // نمونهٔ ۳۰۰ زنبوری
  if (mitePct != null && mitePct >= 3) add('crit', 'a_mite_crit', { p: fmtNum(mitePct.toFixed(1)) });
  else if (s.varroa || s.deformedWing || (mitePct != null && mitePct >= 1)) add('warn', 'a_mite_warn');
  if (s.nosema) add('warn', 'a_nosema');
  if (s.chalkbrood) add('warn', 'a_chalkbrood');
  if (s.hornet) add('warn', 'a_hornet');
  if (s.robbing) add('warn', 'a_robbing');
  if (s.waxMoth) add('warn', 'a_waxMoth');
  if (s.hiveBeetle) add('warn', 'a_hiveBeetle');

  // ملکه
  const noQueenSigns = !x.queenSeen && !x.eggs && !x.larvae;
  if (noQueenSigns && x.queenCells === 'none') add('crit', 'a_queenless');
  else if (noQueenSigns && x.queenCells !== 'none') add('warn', 'a_rearing');
  else if (x.queenSeen && !x.eggs && !x.larvae && !coldSeason) add('warn', 'a_notLaying');
  if (x.queenCells === 'swarm') add('warn', 'a_swarm');
  if (x.queenCells === 'supersedure') add('info', 'a_supersedure');
  if (x.queenCells === 'emergency' && !noQueenSigns) add('warn', 'a_emergency');
  const qa = ageFrom(hive?.queenBorn);
  const queenMonths = qa ? qa.total : hive?.queenYear ? (new Date().getFullYear() - Number(hive.queenYear)) * 12 : null;
  if (queenMonths != null && queenMonths >= 24) add('info', 'a_oldQueen');

  // جمعیت و ذخیره
  const bees = num(x.beeFrames);
  if (bees != null && bees < 4) add(coldSeason ? 'crit' : 'warn', coldSeason ? 'a_weak_cold' : 'a_weak');
  if (x.stores === 'low') add(coldSeason || autumn ? 'crit' : 'warn', coldSeason ? 'a_stores_cold' : 'a_stores');
  if (x.pollen === 'low' && !coldSeason) add('info', 'a_pollen');
  if (x.temperament === 'aggressive') add('info', 'a_aggressive');

  // اولویت ۲: تولید — فقط وقتی سلامت کلنی تضمین است
  const blocking = health.some(h => h.level === 'crit' || h.level === 'warn');
  if (x.stores === 'high') {
    if (blocking) prod('warn', 'p_blocked');
    else if (coldSeason || autumn) prod('info', 'p_winter');
    else prod('ok', 'p_harvest');
  }
  if (bees != null && bees >= 8 && !blocking && !coldSeason && !autumn) prod('info', 'p_strong');

  const order = { crit: 0, warn: 1, info: 2 };
  health.sort((a, b) => order[a.level] - order[b.level]);
  const status = health.some(h => h.level === 'crit') ? 'crit' : health.some(h => h.level === 'warn') ? 'warn' : 'ok';
  return { status, health, production };
}

// هشدارها و توصیه‌های آخرین بازرسی قاب‌به‌قاب (۲۴۹ الف): هشدار سلامت پیش از توصیهٔ تولید.
// مقادیر مرزی در ADVICE_RULE (risk-config.js) با زنبوردار یا متخصص؛ تا null است همان قاعده غیرفعال است.
function assessVisit(h) {
  const health = [], production = [], R = ADVICE_RULE, s = hiveEvalSummary(h.id);
  const add = (level, key, p) => health.push({ level, text: t(key, p) });
  const qc = queenCellState(h);
  if (qc) add(qc.deep ? 'crit' : 'warn', qc.deep ? 'adv_qc_deep' : 'adv_qc', { n: fmtNum(qc.n) });
  Store.live('healthCases').filter(c => c.hiveId === h.id && c.status !== 'recovered')
    .forEach(c => add(c.status === 'suspected' ? 'warn' : 'crit', 'adv_case', { s: t('sign2_' + c.sign), st: t('case_' + c.status) }));
  const wd = withdrawalUntil(h.id);
  const date = s?.visit?.date || todayISO(), { cold, autumn } = season(date, hemisphereLat(apiaryOfHive(h)));
  const dm2 = mm => (mm || 0) / 1e4;
  if (s) {
    const honey = dm2((s.area.cappedHoney || 0) + (s.area.openHoney || 0)), brood = dm2((s.area.eggs || 0) + (s.area.openBrood || 0) + (s.area.cappedBrood || 0));
    if (R.lowHoneyDm2 != null && honey < R.lowHoneyDm2) add(cold || autumn ? 'crit' : 'warn', 'adv_low_honey', { v: fmtNum(honey.toFixed(1)) });
    if (R.lowPollenDm2 != null && !cold && dm2(s.area.pollen) < R.lowPollenDm2) add('info', 'adv_low_pollen', { v: fmtNum(dm2(s.area.pollen).toFixed(1)) });
    if ((R.weakBeePct != null && s.workerPct < R.weakBeePct) || (R.weakBroodDm2 != null && !cold && brood < R.weakBroodDm2)) add(cold ? 'crit' : 'warn', 'adv_weak');
    if (R.notLaying === true && s.queen && !s.area.eggs && inLayingSeason(apiaryOfHive(h), date)) add('warn', 'adv_not_laying');
  }
  const blocking = health.some(x => x.level === 'crit' || x.level === 'warn') || !!wd;
  if (s && R.harvestHoneyDm2 != null && dm2(s.area.cappedHoney) > R.harvestHoneyDm2) {
    if (blocking) production.push({ level: 'warn', text: t(wd ? 'adv_harvest_wd' : 'adv_harvest_blocked', { d: wd ? fmtDate(wd) : '' }) });
    else if (cold || autumn) production.push({ level: 'info', text: t('adv_harvest_season') });
    else production.push({ level: 'ok', text: t('adv_harvest_ok') });
  }
  const order = { crit: 0, warn: 1, info: 2 };
  health.sort((a, b) => order[a.level] - order[b.level]);
  const unset = ['lowHoneyDm2', 'lowPollenDm2', 'weakBeePct', 'weakBroodDm2', 'harvestHoneyDm2'].filter(k => R[k] == null).length;
  return { health, production, evaluated: !!s, unset };
}
function adviceCard(h) {
  const a = assessVisit(h);
  if (!a.evaluated && !a.health.length) return '';
  const cls = { crit: 'crit', warn: 'warn', info: 'info', ok: 'info' };
  return `<div class="card"><h3>${t('adv_title')}</h3>
    ${a.health.length ? `<div class="section-title">${t('adv_health')}</div>${a.health.map(x => `<div class="alert ${cls[x.level]}">${esc(x.text)}</div>`).join('')}` : `<div class="muted">${t('adv_no_health')}</div>`}
    ${a.production.length ? `<div class="section-title">${t('adv_production')}</div>${a.production.map(x => `<div class="alert ${cls[x.level]}">${esc(x.text)}</div>`).join('')}` : ''}
    ${a.unset ? `<div class="hint">${t('adv_unset')}</div>` : ''}</div>`;
}

function hiveSummary(h) {
  const last = Store.inspectionsOf(h.id)[0];
  const lastVisit = lastVisitDate(h.id);
  const lastDate = [last?.date, lastVisit].filter(Boolean).sort().pop() || null;
  if (!last) return { status: 'none', last: null, lastDate };
  return { status: assess(last, h).status, last, lastDate };
}
// تاریخ آخرین بازرسی قاب‌به‌قاب این کندو
function lastVisitDate(hiveId) {
  const ids = new Set(Store.live('frameChecks').filter(c => c.hiveId === hiveId).map(c => c.visitId));
  return Store.live('visits').filter(v => ids.has(v.id)).map(v => v.date).sort().pop() || null;
}

// ---------- سطح وضعیت کلنی (۵ سطح: بنفش تا سبز) ----------
// قاعدهٔ موقت تعیین‌شده توسط زنبوردار (تا آمدن شاخص عددی متخصص در risk-config.js):
// - پس از هر بازرسی رنگ سبز است، مگر زنبوردار رنگ دیگری انتخاب کند.
// - شمارش از روز بعد: روز گرم = بیشینهٔ دمای روز بالای ۲۰ درجه و دما حداقل ۲ ساعت بالای ۲۰.
// - یک روز خنک شمرده نمی‌شود؛ هر ۳ روز خنک متوالی یک روز به شمارش اضافه می‌کند.
// - هر ۵ روز شمرده‌شده ← یک درجه بالاتر (تا بنفش). روزهای بدون دادهٔ آب‌وهوا شمرده نمی‌شوند.
const LEVEL_ORDER = ['purple', 'red', 'orange', 'yellow', 'green'];
const SUPPORT_EMAIL = 'zanbooryar.support@gmail.com'; // پشتیبانی (۱۵۲)
const TEMP_RULE = { warmC: 20, minHours: 2, daysPerLevel: 5, coolRun: 3 };
function levelInfo(h) {
  // زمان دقیق آخرین بازرسی؛ رنگ انتخابی زنبوردار فقط اگر بعد از آن انتخاب شده باشد معتبر است
  const lastCheck = Store.live('frameChecks').filter(c => c.hiveId === h.id).sort((a, b) => (a.checkedAt || '').localeCompare(b.checkedAt || '')).pop();
  const visitTs = lastCheck?.checkedAt || null;
  const oldInsp = Store.inspectionsOf(h.id)[0];
  const lastInspTs = [visitTs, oldInsp && (oldInsp.createdAt || oldInsp.date)].filter(Boolean).sort().pop() || null;
  // انتخابی که در همان بازدیدِ آخرین بازرسی ثبت شده تا بازرسی بعدی معتبر می‌ماند (۱۷۲)
  const manual = h.manualLevel && (!lastInspTs || h.manualLevel.at > lastInspTs || (h.manualLevel.visitId && h.manualLevel.visitId === lastCheck?.visitId)) ? h.manualLevel : null;
  const since = [lastInspTs?.slice(0, 10), manual?.at.slice(0, 10), (h.createdAt || '').slice(0, 10)].filter(Boolean).sort().pop() || todayISO();
  const base = manual ? manual.level : 'green';
  const daily = hiveDaily(h);
  let warm = 0, coolBonus = 0, coolRun = 0, known = 0;
  const d = new Date(since + 'T12:00:00'), end = todayISO();
  for (d.setDate(d.getDate() + 1); d.toISOString().slice(0, 10) <= end; d.setDate(d.getDate() + 1)) {
    const k = d.toISOString().slice(0, 10), day = daily[k];
    if (!day) { coolRun = 0; continue; }
    known++;
    if (day[0] > TEMP_RULE.warmC && day[1] / 4 >= TEMP_RULE.minHours) { warm++; coolRun = 0; }
    else if (++coolRun === TEMP_RULE.coolRun) { coolBonus++; coolRun = 0; }
  }
  const counted = warm + coolBonus, raise = Math.floor(counted / TEMP_RULE.daysPerLevel);
  const tempLevel = LEVEL_ORDER[Math.max(0, LEVEL_ORDER.indexOf(base) - raise)];
  // خطرناک‌ترین میان: قاعدهٔ دما/انتخاب زنبوردار، وضعیت ملکه (بنفش/قرمز)، و نارنجیِ ارزیابی‌نشده (۷۸)
  // انتخاب زنبوردار پس از آخرین بازرسی بر «ارزیابی‌نشده» مقدم است؛ هشدار ملکه نه (۱۵۴)
  const queen = queenStatus(h), qLevel = queenLevel(queen), unev = unevaluated(h);
  // شاخون (۲۵۱، ۲۶۰) و پروندهٔ سلامت باز (۲۵۰؛ رنگ هر وضعیت در CASE_LEVEL)؛ انتخاب دستی زنبوردار هیچ‌کدام را برطرف نمی‌کند
  const qc = queenCellState(h), caseLevel = openCaseLevel(h);
  const cands = [[tempLevel, 'temp'], [qLevel, 'queen'], [qc?.level, 'qcell'], [caseLevel, 'case'], [unev && !manual ? 'orange' : null, 'uneval']].filter(c => c[0]);
  const [level, source] = cands.reduce((a, c) => LEVEL_ORDER.indexOf(c[0]) < LEVEL_ORDER.indexOf(a[0]) ? c : a);
  const blink = ['purple', 'red'].includes(level) || source === 'uneval';
  return { level, base, manual: !!manual, since, warm, coolBonus, counted, known, source, queen, qc, unev, blink };
}
// خطرناک‌ترین رنگ پرونده‌های سلامت باز؛ تا متخصص/زنبوردار رنگ‌ها را در CASE_LEVEL تعیین نکند اثری ندارد
function openCaseLevel(h) {
  const lv = Store.live('healthCases').filter(c => c.hiveId === h.id && c.status !== 'recovered').map(c => CASE_LEVEL[c.status]).filter(l => LEVEL_ORDER.includes(l));
  return lv.length ? lv.sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))[0] : null;
}
const levelWhy = li => li.source === 'queen' ? t(queenReason(li.queen)) : li.source === 'qcell' ? t('st_qcell') : li.source === 'case' ? t('st_case') : li.source === 'uneval' ? t('st_uneval') : '';
const levelOf = h => levelInfo(h).level;
const levelBadge = lv => `<span class="lvl lv-${lv}">${t('lv_' + lv)}</span>`;
// کادر پهن وضعیت (۵۴): رنگ وضعیت، نوشتهٔ «وضعیت این کندو» داخل همان رنگ، و چشمک برای قرمز، بنفش و ارزیابی‌نشده
const stClass = li => `st-box st-${li.level}${li.blink ? ' st-blink' : ''}`;
const stBand = (li, extra = '') => `<div class="st-band"><b>${t('st_this', { l: t('lv_' + li.level) })}</b>${levelWhy(li) ? ' · ' + levelWhy(li) : ''}${extra}</div>`;
function levelCounts(hives) {
  const c = Object.fromEntries(LEVEL_ORDER.map(k => [k, 0]));
  hives.filter(h => h.status === 'active').forEach(h => c[levelOf(h)]++);
  return LEVEL_ORDER.filter(k => c[k]).map(k => `<span class="lvl lv-${k}">${t('lv_' + k)}: ${fmtNum(c[k])}</span>`).join('');
}
// مشکوک به لوک (۱۷۵): فرم قدیمی بازدید یا پروندهٔ سلامت باز لوک آمریکایی/اروپایی از ارزیابی لایهٔ ۳
const hasFoulbrood = h => !!Store.inspectionsOf(h.id)[0]?.signs?.foulbrood ||
  casesOf(h.id).some(c => ['americanFoulbrood', 'europeanFoulbrood'].includes(c.sign) && c.status !== 'recovered');
const hiveLabel = h => `${t('hive_n', { c: codeText(h.code) })}${h.name ? ' · ' + h.name : ''}`;

// ---------- سرویس‌های مکانی ----------
const Geo = {
  // منطقهٔ زمانی بر اساس IP (دو سرویس رایگان، دومی پشتیبان)
  async ipTimezone() {
    try { const r = await fetch('https://get.geojs.io/v1/ip/geo.json'); if (r.ok) { const d = await r.json(); if (d.timezone) return d.timezone; } } catch {}
    const r = await fetch('https://ipwho.is/'); if (!r.ok) return null;
    return (await r.json()).timezone?.id || null;
  },
  iranContext() {
    if (Store.apiaries().some(a => a.region?.countryCode?.v === 'ir')) return true;
    try { if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Tehran') return true; } catch {}
    return deviceLang() === 'fa';
  },
  provider() {
    if (Settings.v.mapProvider === 'neshan' && this.iranContext()) {
      if (Settings.v.neshanKey) return 'neshan';
    }
    return 'osm';
  },
  async search(q) {
    if (this.provider() === 'neshan') {
      const r = await fetch(`https://api.neshan.org/v1/search?term=${encodeURIComponent(q)}&lat=35.7&lng=51.4`, { headers: { 'Api-Key': Settings.v.neshanKey } });
      if (!r.ok) throw new Error('neshan');
      const d = await r.json();
      return (d.items || []).map(i => ({ name: [i.title, i.region].filter(Boolean).join('، '), lat: i.location.y, lng: i.location.x }));
    }
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=${LANG}&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error('osm');
    return (await r.json()).map(i => ({ name: i.display_name, lat: +i.lat, lng: +i.lon }));
  },
  async reverse(lat, lng) {
    if (this.provider() === 'neshan') {
      const r = await fetch(`https://api.neshan.org/v5/reverse?lat=${lat}&lng=${lng}`, { headers: { 'Api-Key': Settings.v.neshanKey } });
      if (r.ok) {
        const d = await r.json();
        return { country: LANG === 'fa' ? 'ایران' : 'Iran', countryCode: 'ir', province: (d.state || '').replace(/^استان\s*/, ''), city: d.city || d.village || d.neighbourhood || '' };
      }
    }
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=14&accept-language=${LANG}&lat=${lat}&lon=${lng}`);
    if (!r.ok) throw new Error('reverse');
    const a = (await r.json()).address || {};
    return {
      country: a.country || '', countryCode: (a.country_code || '').toLowerCase(),
      province: a.state || a.province || a.region || '',
      city: a.village || a.town || a.city || a.hamlet || a.municipality || a.county || '',
    };
  },
  async elevation(lat, lng) {
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`);
    if (!r.ok) throw new Error('elev');
    return Math.round((await r.json()).elevation[0]);
  },
  async climate(lat, lng, elev) {
    const r = await fetch(`https://climate-api.open-meteo.com/v1/climate?latitude=${lat}&longitude=${lng}&start_date=2010-01-01&end_date=2019-12-31&models=EC_Earth3P_HR&daily=temperature_2m_mean,precipitation_sum`);
    if (!r.ok) throw new Error('climate');
    const j = await r.json(), d = j.daily;
    if (elev == null && j.elevation != null) elev = Math.round(j.elevation);
    const years = 10;
    const P = d.precipitation_sum.reduce((s, v) => s + (v || 0), 0) / years;
    const T = d.temperature_2m_mean.reduce((s, v) => s + (v || 0), 0) / d.temperature_2m_mean.length;
    const cls = elev != null && elev >= 2000 ? 'mountain' : P < 250 ? 'arid' : P < 500 ? 'semiarid' : T >= 22 ? 'tropical' : T < 8 ? 'cold' : 'temperate';
    return { cls, elev };
  },
  // پر کردن خودکار اطلاعات منطقه بدون بازنویسی مقادیر دستی زنبوردار
  async fillRegion(region, lat, lng) {
    const r = Object.assign({}, region);
    const setAuto = (k, v) => { if (v !== '' && v != null && r[k]?.src !== 'manual') r[k] = { v, src: 'auto' }; };
    setAuto('hemisphere', lat < 0 ? 's' : 'n');
    const [rev, elev] = await Promise.allSettled([this.reverse(lat, lng), this.elevation(lat, lng)]);
    if (rev.status === 'fulfilled') {
      setAuto('country', rev.value.country); setAuto('countryCode', rev.value.countryCode);
      setAuto('province', rev.value.province); setAuto('city', rev.value.city);
    }
    if (elev.status === 'fulfilled') setAuto('elevation', elev.value);
    let clim = null;
    try { clim = await this.climate(lat, lng, r.elevation?.v ?? null); } catch {}
    if (clim) { setAuto('climate', clim.cls); if (elev.status === 'rejected') setAuto('elevation', clim.elev); } // ارتفاع جایگزین از سرویس اقلیم
    return { region: r, ok: rev.status === 'fulfilled' || elev.status === 'fulfilled' || !!clim };
  },
};

// ---------- سابقهٔ کامل تغییرات (متنی، پس از تأیید نهایی) ----------
const FIELD_LABELS = {
  equipTare: 'eq_tare',
  code: 'hive_code', row: 'hive_row', pos: 'hive_pos', name: 'hive_name', status: 'status', queenBorn: 'queen_born',
  queenBreed: 'queen_breed', queenMark: 'queen_mark', origin: 'origin', startDate: 'start_date', notes: 'notes',
  photoId: 'hive_photo', queenPhotoId: 'queen_photo', hiveType: 'hive_type', framesPerBox: 'frames_base',
  frameW: 'frame_w_l', frameH: 'frame_h_l', rows: 'apiary_rows', timezone: 'timezone', location: 'location',
  country: 'country', province: 'province', city: 'city', elevation: 'elevation', hemisphere: 'hemisphere', climate: 'climate',
  label: 'frame_label', kind: 'frame_kind', code: 'fcode', manualLevel: 'level', caseStatus: 'case_status',
};
function fmtVal(f, v) {
  if (v === undefined || v === null || v === '') return t('none');
  switch (f) {
    case 'status': return t(HIVE_STATUS[v] || 'none');
    case 'hiveType': return t('ht_' + v);
    case 'queenBorn': return fmtMonth(v);
    case 'startDate': return fmtDate(v);
    case 'photoId': case 'queenPhotoId': return t('yes_has');
    case 'hemisphere': return t('hemi_' + v);
    case 'climate': return t(CLIMATES[v] || v);
    case 'kind': return t(FRAME_KINDS[v] || v);
    case 'layout': return t(LAYOUTS[v] || v);
    case 'boxKind': return t(v === 'half' ? 'box_half' : 'box_normal');
    case 'excluder': return t(v ? 'yes_has' : 'no_has');
    case 'code': return codeText(v);
    case 'manualLevel': return t('lv_' + v);
    case 'caseStatus': return t('case_' + v);
    default: return typeof v === 'number' ? fmtNum(v) : localDigits(v);
  }
}
const changeLine = (label, f, a, b) => ({ field: f, from: a ?? null, to: b ?? null, text: t('ch_fmt', { f: label, a: fmtVal(f, a), b: fmtVal(f, b) }) });
const same = (a, b) => (a ?? '') === (b ?? '') || String(a ?? '') === String(b ?? '');
function logChanges(hiveId, entity, old, nw, fields, extra = {}) {
  const out = [];
  for (const f of fields) {
    if (f === 'boxConfig') {
      const A = old.boxConfig || [], B = nw.boxConfig || [];
      for (let i = 0; i < Math.max(A.length, B.length); i++) {
        const n = fmtNum(i + 1), a = A[i], b = B[i];
        if (!a) { out.push({ field: 'box', from: null, to: b, text: t('ch_box_added', { n }) }); continue; }
        if (!b) { out.push({ field: 'box', from: a, to: null, text: t('ch_box_removed', { n }) }); continue; }
        if (!same(a.kind, b.kind)) out.push(changeLine(t('ch_box_kind', { n }), 'boxKind', a.kind, b.kind));
        if (!same(a.layout, b.layout)) out.push(changeLine(t('ch_box_layout', { n }), 'layout', a.layout, b.layout));
        if (!same(a.frameH, b.frameH)) out.push(changeLine(t('ch_box_h', { n }), 'frameH', a.frameH, b.frameH));
        if (!!a.excluder !== !!b.excluder) out.push(changeLine(t('ch_box_excl', { n }), 'excluder', !!a.excluder, !!b.excluder));
      }
    } else if (f === '_frames') {
      const A = old._frames || [], B = nw._frames || [];
      for (let i = 0; i < Math.max(A.length, B.length); i++)
        if ((A[i] ?? 0) !== (B[i] ?? 0)) out.push(changeLine(t('ch_frames', { n: fmtNum(i + 1) }), 'frames', A[i] ?? 0, B[i] ?? 0));
    } else if (!same(old[f], nw[f])) {
      if ((f === 'photoId' || f === 'queenPhotoId') && (old[f] || nw[f])) {
        out.push({ field: f, from: old[f] || null, to: nw[f] || null, text: `${t(FIELD_LABELS[f])}: ${t(nw[f] ? (old[f] ? 'ch_photo_changed' : 'ch_photo_added') : 'ch_photo_removed')}` });
      } else out.push(changeLine(t(entity === 'apiary' && f === 'name' ? 'apiary_name' : entity === 'apiary' && f === 'notes' ? 'apiary_notes' : FIELD_LABELS[f] || f).replace(' *', ''), f, old[f], nw[f]));
    }
  }
  if (out.length) Store.upsert('events', { type: 'change', hiveId, apiaryId: extra.apiaryId || null, date: todayISO(), data: { entity, changes: out, frameId: extra.frameId || null, ...(extra.box != null ? { box: extra.box, slot: extra.slot } : {}) } });
  return out;
}

// ---------- نماها ----------
const STATUS_RANK = { crit: 0, warn: 1, none: 2, ok: 3 };
function renderAlerts(list) {
  return list.map(a => `<div class="alert ${a.level}"><b>${esc(a.title)}</b>${esc(a.action)}</div>`).join('');
}
function assessmentBlock(a) {
  return `<div class="section-title">${t('health_p1')}</div>
    ${a.health.length ? renderAlerts(a.health) : `<div class="alert ok"><b>${t('ok_title')}</b>${t('ok_text')}</div>`}
    ${a.production.length ? `<div class="section-title">${t('prod_p2')}</div>${renderAlerts(a.production)}` : ''}`;
}
const badge = st => `<span class="badge b-${st}">${t('status_' + st)}</span>`;
function statusCounts(hives) {
  const c = { crit: 0, warn: 0, ok: 0, none: 0 };
  hives.forEach(h => c[hiveSummary(h).status]++);
  return c;
}
const countBadges = c => ['crit', 'warn', 'ok', 'none'].filter(k => c[k]).map(k =>
  `<span class="badge b-${k}">${t('status_' + k)}: ${fmtNum(c[k])}</span>`).join('');

// --- فهرست زنبورستان‌ها
function viewApiaries() {
  const list = Store.apiaries();
  if (!list.length) return `<div class="card empty">${t('no_apiaries')}<br><br><a class="btn primary" href="#/apiary/new">${t('first_apiary')}</a></div>`;
  return `
  <div class="row head-row">
    <h2>${t('apiaries')} <span class="muted">(${fmtNum(list.length)})</span></h2>
    <span class="spacer"></span>
    <a class="btn" href="#/store">📦 ${t('fstore_title')}${storedFrames().length ? ` (${fmtNum(storedFrames().length)})` : ''}</a>
    <a class="btn primary" href="#/apiary/new">${t('new_apiary')}</a>
  </div>
  ${list.map(ap => {
    const hives = Store.hivesOf(ap.id);
    const place = [ap.region?.city?.v, ap.region?.province?.v, ap.region?.country?.v].filter(Boolean).join('، ');
    return `<a class="card link-card" href="#/apiary/${ap.id}">
      <div class="row"><b class="card-title">${esc(ap.name)}</b><span class="spacer"></span>${levelCounts(hives)}</div>
      <div class="muted">${esc(place || (ap.lat != null ? `${fmtNum(ap.lat.toFixed(4))}, ${fmtNum(ap.lng.toFixed(4))}` : t('location_none')))}</div>
      <div class="muted">${t('hives_count', { n: fmtNum(hives.length) })} · ${t('rows_count', { n: fmtNum(ap.rows) })}${ap.region?.elevation?.v != null ? ` · ${fmtNum(ap.region.elevation.v)} m` : ''}</div>
    </a>`;
  }).join('')}`;
}

// --- فرم زنبورستان
const REGION_FIELDS = ['country', 'province', 'city', 'elevation', 'hemisphere', 'climate'];
let apForm = null; // وضعیت فرم در حال ویرایش
function viewApiaryForm(id) {
  const ap = id ? Store.get('apiaries', id) : null;
  if (id && !ap) return notFound();
  const v = ap || { rows: 1, region: {} };
  apForm = { lat: v.lat ?? null, lng: v.lng ?? null, locSource: v.locSource || null, region: JSON.parse(JSON.stringify(v.region || {})) };
  return `
  <h2>${ap ? t('edit_apiary') : t('new_apiary').replace('+ ', '')}</h2>
  <form id="apForm" class="card" novalidate>
    <div class="grid">
      <div><label for="ap_name">${t('apiary_name')}</label><input id="ap_name" name="name" required value="${esc(v.name)}"></div>
      <div><label for="ap_rows">${t('apiary_rows')}</label><input id="ap_rows" name="rows" type="number" min="1" max="200" required value="${esc(v.rows)}">
        <div class="hint">${t('rows_hint')}</div></div>
      <div><label for="ap_tz">${t('timezone')}</label><select id="ap_tz">${tzOptions(v.timezone || deviceTZ())}</select>
        <div class="hint" id="ap_tz_msg"></div></div>
    </div>
    ${ap ? '' : `<fieldset><legend>${t('hives_auto')}</legend>
      <div class="hint" style="margin-bottom:8px">${t('hives_auto_hint')}</div>
      <div class="grid" id="rowCounts"></div>
      <div class="hint" id="ap_auto_msg"></div>
    </fieldset>`}
    <fieldset><legend>${t('location')}</legend>
      <div class="row search-row">
        <input id="ap_q" placeholder="${t('search_place')}" autocomplete="off">
        <button type="button" id="ap_search">${t('search')}</button>
      </div>
      <div id="ap_results" class="results"></div>
      <div id="map" class="map"></div>
      <div id="map_msg" class="hint"></div>
      <div class="row" style="margin-top:8px">
        <button type="button" id="ap_gps">📍 ${t('use_gps')}</button>
        <span class="muted" id="ap_src"></span>
      </div>
      <div class="grid" style="margin-top:8px">
        <div><label for="ap_lat">${t('lat')}</label><input id="ap_lat" type="number" step="any" min="-90" max="90" dir="ltr"></div>
        <div><label for="ap_lng">${t('lng')}</label><input id="ap_lng" type="number" step="any" min="-180" max="180" dir="ltr"></div>
      </div>
    </fieldset>
    <fieldset><legend>${t('region')}</legend>
      <div class="hint" style="margin-bottom:8px">${t('region_hint')}</div>
      <div class="grid" id="regionFields"></div>
      <div class="row" style="margin-top:10px"><button type="button" id="ap_fill">${t('region_fill')}</button><span class="muted" id="ap_fill_msg"></span></div>
    </fieldset>
    <fieldset><legend>${t('laying_season')}</legend>
      <div class="hint" id="ls_default"></div>
      <label class="check"><input type="checkbox" id="ls_custom" ${v.layingSeason ? 'checked' : ''}> ${t('ls_custom')}</label>
      <div id="ls_fields" ${v.layingSeason ? '' : 'hidden'}>
        <label class="check"><input type="checkbox" id="ls_all" ${v.layingSeason?.allYear ? 'checked' : ''}> ${t('ls_all_year')}</label>
        <div class="grid" id="ls_range">${['start', 'end'].map(k => `<div><label>${t('ls_' + k)}</label><div class="row">
          <select id="ls_${k}_m" style="width:auto">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${calMonthName(i + 1)}</option>`).join('')}</select>
          <select id="ls_${k}_d" style="width:auto">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${fmtNum(i + 1)}</option>`).join('')}</select></div></div>`).join('')}</div>
      </div>
    </fieldset>
    <label for="ap_notes">${t('apiary_notes')}</label><textarea id="ap_notes" name="notes">${esc(v.notes)}</textarea>
    <div class="row form-actions">
      <button class="primary" type="submit">${t('save')}</button>
      <a class="btn" href="${ap ? '#/apiary/' + ap.id : '#/apiaries'}">${t('cancel')}</a>
      <span class="spacer"></span>
      ${ap ? `<button type="button" class="danger" id="delAp">${t('delete')}</button>` : ''}
    </div>
  </form>`;
}

function tzOptions(cur) {
  let zones = [];
  try { zones = Intl.supportedValuesOf('timeZone'); } catch {}
  if (!zones.includes(cur)) zones.unshift(cur);
  return zones.map(z => `<option value="${esc(z)}" ${z === cur ? 'selected' : ''}>${esc(z)}</option>`).join('');
}
function renderRegionFields() {
  const r = apForm.region;
  const srcTag = k => r[k]?.v != null && r[k]?.v !== '' ? `<span class="src src-${r[k].src}">${t('src_' + r[k].src)}</span>` : '';
  const val = k => esc(r[k]?.v ?? '');
  $('#regionFields').innerHTML = `
    <div><label for="rg_country">${t('country')} ${srcTag('country')}</label><input id="rg_country" data-rg="country" value="${val('country')}"></div>
    <div><label for="rg_province">${t('province')} ${srcTag('province')}</label><input id="rg_province" data-rg="province" value="${val('province')}"></div>
    <div><label for="rg_city">${t('city')} ${srcTag('city')}</label><input id="rg_city" data-rg="city" value="${val('city')}"></div>
    <div><label for="rg_elevation">${t('elevation')} ${srcTag('elevation')}</label><input id="rg_elevation" data-rg="elevation" type="number" dir="ltr" value="${val('elevation')}"></div>
    <div><label for="rg_hemisphere">${t('hemisphere')} ${srcTag('hemisphere')}</label><select id="rg_hemisphere" data-rg="hemisphere"><option value=""></option>${opts({ n: 'hemi_n', s: 'hemi_s' }, r.hemisphere?.v)}</select></div>
    <div><label for="rg_climate">${t('climate')} ${srcTag('climate')}</label><select id="rg_climate" data-rg="climate"><option value=""></option>${opts(CLIMATES, r.climate?.v)}</select></div>`;
  document.querySelectorAll('[data-rg]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.rg;
    const v = el.type === 'number' ? num(el.value) : el.value.trim();
    apForm.region[k] = { v, src: 'manual' };
    if (k === 'country') delete apForm.region.countryCode; // کد کشور خودکار دیگر معتبر نیست
    renderRegionFields();
  }));
  apForm.onRegion?.();
}

let map = null, marker = null;

// نقشهٔ زمینه: خیابانی و ماهواره‌ای. سرورهای OpenStreetMap درخواست فایل باز‌شده از روی گوشی را مسدود می‌کنند،
// پس از سرویس‌هایی استفاده می‌شود که بدون آدرس اینترنتی هم کار می‌کنند. اگر یکی جواب نداد، سراغ دیگری می‌رود
// و اگر هیچ‌کدام بارگذاری نشد، به‌جای کادر سفید پیام نمایش داده می‌شود.
function addBaseLayers(m) {
  const layers = {
    street: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri, HERE, Garmin, © OpenStreetMap' }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: '© Esri' }),
  };
  const state = { street: { ok: 0, err: 0 }, satellite: { ok: 0, err: 0 } };
  let current = 'street', failed = false;
  const fail = () => {
    if (failed || !$('#map')) return;
    failed = true; $('#map').hidden = true; $('#map_msg').textContent = t('map_failed');
  };
  Object.entries(layers).forEach(([k, l]) => {
    l.on('tileload', () => { state[k].ok++; });
    l.on('tileerror', () => {
      state[k].err++;
      if (k !== current || state[k].ok || state[k].err < 4) return;
      const other = k === 'street' ? 'satellite' : 'street';
      if (state[other].err >= 4 && !state[other].ok) return fail();
      m.removeLayer(l); layers[other].addTo(m); current = other; toast(t('map_switched'));
    });
  });
  m.on('baselayerchange', e => { current = e.layer === layers.satellite ? 'satellite' : 'street'; });
  layers.street.addTo(m);
  L.control.layers({ [t('map_street')]: layers.street, [t('map_satellite')]: layers.satellite }, null, { position: 'topright' }).addTo(m);
  // اگر پس از مدتی هیچ کاشی‌ای بارگذاری نشد
  setTimeout(() => { if (!state.street.ok && !state.satellite.ok) fail(); }, 15000);
}
function bindApiaryForm(id) {
  renderRegionFields();
  const latIn = $('#ap_lat'), lngIn = $('#ap_lng');
  const showSrc = () => { $('#ap_src').textContent = apForm.locSource ? t('loc_src_' + apForm.locSource) : ''; };
  function setLoc(lat, lng, src, opts2 = {}) {
    apForm.lat = +(+lat).toFixed(6); apForm.lng = +(+lng).toFixed(6); apForm.locSource = src;
    latIn.value = apForm.lat; lngIn.value = apForm.lng; showSrc();
    if (apForm.region.hemisphere?.src !== 'manual') { apForm.region.hemisphere = { v: apForm.lat < 0 ? 's' : 'n', src: 'auto' }; renderRegionFields(); }
    if (map) {
      if (!marker) { marker = L.marker([apForm.lat, apForm.lng], { draggable: true }).addTo(map); marker.on('dragend', e => { const p = e.target.getLatLng(); setLoc(p.lat, p.lng, 'map'); }); }
      else marker.setLatLng([apForm.lat, apForm.lng]);
      if (opts2.fly) map.setView([apForm.lat, apForm.lng], 13);
    }
    if (navigator.onLine && !opts2.noFill) fillRegion(true);
  }
  if (apForm.lat != null) { latIn.value = apForm.lat; lngIn.value = apForm.lng; showSrc(); }

  // نقشه (فقط وقتی کتابخانه و اینترنت در دسترس است)
  map = null; marker = null;
  if (window.L && navigator.onLine) {
    try {
      map = L.map('map', { attributionControl: true }).setView(apForm.lat != null ? [apForm.lat, apForm.lng] : [32.5, 53.5], apForm.lat != null ? 13 : 4);
      addBaseLayers(map);
      map.on('click', e => setLoc(e.latlng.lat, e.latlng.lng, 'map'));
      if (apForm.lat != null) setLoc(apForm.lat, apForm.lng, apForm.locSource || 'map', { noFill: true });
      $('#map_msg').textContent = t('map_tap_hint');
      setTimeout(() => map && map.invalidateSize(), 200);
    } catch { map = null; }
  }
  if (!map) { $('#map').hidden = true; $('#map_msg').textContent = t('map_unavailable'); }

  [latIn, lngIn].forEach(el => el.addEventListener('change', () => {
    if (latIn.value !== '' && lngIn.value !== '') setLoc(latIn.value, lngIn.value, 'manual', { fly: true });
  }));

  $('#ap_gps').onclick = () => {
    if (!navigator.geolocation) { toast(t('gps_failed')); return; }
    toast(t('gps_wait'));
    navigator.geolocation.getCurrentPosition(
      p => { setLoc(p.coords.latitude, p.coords.longitude, 'gps', { fly: true }); toast(t('gps_ok')); },
      () => toast(t('gps_failed')), { enableHighAccuracy: true, timeout: 20000 });
  };

  const doSearch = async () => {
    const q = $('#ap_q').value.trim(); if (!q) return;
    const box = $('#ap_results');
    if (!navigator.onLine) { box.innerHTML = `<div class="hint">${t('search_offline')}</div>`; return; }
    if (Settings.v.mapProvider === 'neshan' && Geo.iranContext() && !Settings.v.neshanKey) toast(t('neshan_no_key'));
    box.innerHTML = `<div class="hint">${t('searching')}</div>`;
    try {
      const res = await Geo.search(q);
      box.innerHTML = res.length ? res.map((r, i) => `<button type="button" class="result" data-i="${i}">${esc(r.name)}</button>`).join('') : `<div class="hint">${t('no_results')}</div>`;
      box.querySelectorAll('.result').forEach(b => b.onclick = () => { const r = res[+b.dataset.i]; box.innerHTML = ''; setLoc(r.lat, r.lng, 'search', { fly: true }); });
    } catch { box.innerHTML = `<div class="hint">${t('search_failed')}</div>`; }
  };
  $('#ap_search').onclick = doSearch;
  $('#ap_q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });

  async function fillRegion(quiet) {
    const msg = $('#ap_fill_msg');
    if (apForm.lat == null) return;
    if (!navigator.onLine) { msg.textContent = t('region_offline'); return; }
    msg.textContent = t('region_filling');
    try {
      const res = await Geo.fillRegion(apForm.region, apForm.lat, apForm.lng);
      if (!$('#regionFields')) return; // کاربر صفحه را ترک کرده
      apForm.region = res.region; renderRegionFields();
      msg.textContent = res.ok ? '' : t('region_failed');
      if (res.ok && !quiet) toast(t('region_filled'));
    } catch { if ($('#ap_fill_msg')) msg.textContent = t('region_failed'); }
  }
  $('#ap_fill').onclick = () => fillRegion(false);

  // ساخت خودکار کندوها: برای هر ردیف یک فیلد تعداد کندو (تعداد کندوی ردیف‌ها ممکن است یکسان نباشد)
  const rowCounts = () => [...document.querySelectorAll('#rowCounts input')].map(i => Math.max(0, parseInt(i.value, 10) || 0));
  const autoMsg = () => {
    const m = $('#ap_auto_msg'); if (!m) return;
    const total = rowCounts().reduce((a, b) => a + b, 0);
    m.textContent = total ? t('hives_auto_total', { n: fmtNum(total) }) : '';
  };
  const renderRowCounts = () => {
    const box = $('#rowCounts'); if (!box) return;
    const prev = rowCounts(), n = Math.max(1, Math.min(200, parseInt($('#ap_rows').value, 10) || 1));
    box.innerHTML = Array.from({ length: n }, (_, i) => `<div><label for="rc_${i}">${t('hives_in_row', { n: fmtNum(i + 1) })}</label><input id="rc_${i}" type="number" min="0" max="500" value="${prev[i] ?? 0}"></div>`).join('');
    box.querySelectorAll('input').forEach(i => i.addEventListener('input', autoMsg));
    autoMsg();
  };
  $('#ap_rows').addEventListener('input', renderRowCounts);
  renderRowCounts();
  // فصل تخم‌ریزی (۷۷): پیش‌فرض بر اساس نیم‌کره/عرض جغرافیایی، قابل تعیین دستی برای هر زنبورستان
  const lsOld = id ? Store.get('apiaries', id).layingSeason : null;
  const lsShow = () => {
    const def = layingSeasonOf({ lat: apForm.lat, region: apForm.region });
    $('#ls_default').textContent = !def ? t('ls_default_unknown') : def.allYear ? t('ls_default_all') : t('ls_default', { a: mdText(def.start), b: mdText(def.end) });
    const cur = lsOld && !lsOld.allYear ? lsOld : def && !def.allYear ? def : LAYING_DEFAULT.n;
    if (!$('#ls_custom').dataset.init) {
      ['start', 'end'].forEach(k => { const c = toCal(mdISO(cur[k])); $(`#ls_${k}_m`).value = c.m; $(`#ls_${k}_d`).value = c.d; });
      $('#ls_custom').dataset.init = 1;
    }
    $('#ls_fields').hidden = !$('#ls_custom').checked;
    $('#ls_range').hidden = $('#ls_all').checked;
  };
  ['ls_custom', 'ls_all'].forEach(k => $('#' + k).addEventListener('change', lsShow));
  lsShow(); apForm.onRegion = lsShow;
  // منطقهٔ زمانی بر اساس IP (قابل تغییر)؛ اگر زنبوردار خودش انتخاب کرد، دیگر عوض نمی‌شود
  let tzTouched = !!id;
  $('#ap_tz').addEventListener('change', () => { tzTouched = true; });
  if (!id && navigator.onLine) Geo.ipTimezone().then(tz => {
    if (tz && !tzTouched && $('#ap_tz')) { $('#ap_tz').innerHTML = tzOptions(tz); $('#ap_tz_msg').textContent = t('tz_from_ip'); }
  }).catch(() => {});
  $('#apForm').onsubmit = e => {
    e.preventDefault();
    const name = $('#ap_name').value.trim();
    const rows = parseInt($('#ap_rows').value, 10);
    if (!name) { $('#ap_name').focus(); return; }
    if (!(rows >= 1)) { $('#ap_rows').focus(); return; }
    const perRowCounts = id ? [] : rowCounts();
    if (id) {
      const old = Store.get('apiaries', id), flat = (a, r) => ({ name: a.name, rows: a.rows, timezone: a.timezone, notes: a.notes,
        location: a.lat != null ? `${(+a.lat).toFixed(5)}, ${(+a.lng).toFixed(5)}` : null,
        ...Object.fromEntries(['country', 'province', 'city', 'elevation', 'hemisphere', 'climate'].map(k => [k, (r || {})[k]?.v ?? null])) });
      logChanges(null, 'apiary', flat(old, old.region), flat({ name, rows, timezone: $('#ap_tz').value, notes: $('#ap_notes').value, lat: apForm.lat, lng: apForm.lng }, apForm.region),
        ['name', 'rows', 'timezone', 'notes', 'location', 'country', 'province', 'city', 'elevation', 'hemisphere', 'climate'], { apiaryId: id });
    }
    const md = k => { const iso = fromCal(toCal(todayISO()).y, +$(`#ls_${k}_m`).value, Math.min(+$(`#ls_${k}_d`).value, calMonthLength(toCal(todayISO()).y, +$(`#ls_${k}_m`).value))); return [+iso.slice(5, 7), +iso.slice(8, 10)]; };
    const layingSeason = !$('#ls_custom').checked ? null : $('#ls_all').checked ? { allYear: true } : { start: md('start'), end: md('end') };
    const rec = Store.upsert('apiaries', Object.assign(id ? { id } : {}, {
      layingSeason, name, rows, notes: $('#ap_notes').value, lat: apForm.lat, lng: apForm.lng, locSource: apForm.locSource, region: apForm.region, timezone: $('#ap_tz').value,
    }));
    // کندوها با شمارهٔ پشت سر هم ساخته می‌شوند؛ نوع کندو بعداً در هر کندو تعیین می‌شود
    let n = 0;
    perRowCounts.forEach((cnt, ri) => {
      for (let p = 1; p <= cnt; p++) {
        const hv = Store.upsert('hives', { apiaryId: rec.id, code: String(++n), row: ri + 1, pos: p, status: 'active', hiveType: null, framesPerBox: null, boxes: 1, boxConfig: [{ kind: 'normal', excluder: false, layout: 'cold' }] });
        Store.logEvent('hive_create', hv.id, { to: rec.id });
      }
    });
    toast(t('saved'));
    if (!id && pendingMigrate) { const src = pendingMigrate; pendingMigrate = null; location.hash = `#/apiary/${src}/migrate/${rec.id}`; return; }
    location.hash = '#/apiary/' + rec.id;
  };
  const del = $('#delAp');
  if (del) del.onclick = async () => {
    if (Store.hivesOf(id).some(h => h.status === 'active')) { toast(t('delete_apiary_blocked')); return; }
    if (!await ask(t('delete_apiary_q'))) return;
    Store.remove('apiaries', id); toast(t('deleted')); location.hash = '#/apiaries';
  };
}

// --- صفحهٔ زنبورستان
function viewApiary(id) {
  const ap = Store.get('apiaries', id);
  if (!ap) return notFound();
  const hives = sortByPriority(Store.hivesOf(id));
  const rows = [...new Set([...Array.from({ length: ap.rows }, (_, i) => i + 1), ...hives.map(h => h.row).filter(r => r != null)])].sort((a, b) => a - b);
  const unplaced = hives.filter(h => h.row == null);
  const r = ap.region || {};
  const kv = (k, v) => v != null && v !== '' ? `<dt>${t(k).replace(/\s*\*$/, '')}</dt><dd>${v}</dd>` : '';
  return `
  <div class="row head-row">
    <h2>${esc(ap.name)}</h2>
    <span class="spacer"></span>
    <a class="btn" href="#/apiary/${ap.id}/edit">${t('edit')}</a>
    ${hives.length ? `<a class="btn" href="#/apiary/${ap.id}/migrate">🚚 ${t('mv_title')}</a>` : ''}
    <a class="btn primary" href="#/hive/new/${ap.id}">${t('new_hive')}</a>
  </div>
  ${hives.length ? apiaryLayoutCard(ap) : ''}
  <div class="card">
    <dl class="kv">
      ${kv('location', ap.lat != null ? `<span dir="ltr">${fmtNum(ap.lat.toFixed(5))}, ${fmtNum(ap.lng.toFixed(5))}</span> <span class="muted">(${t('loc_src_' + (ap.locSource || 'manual'))})</span>` : `<span class="muted">${t('location_none')}</span>`)}
      ${kv('country', esc(r.country?.v))}${kv('province', esc(r.province?.v))}${kv('city', esc(r.city?.v))}
      ${kv('elevation', r.elevation?.v != null ? fmtNum(r.elevation.v) : '')}
      ${kv('hemisphere', r.hemisphere?.v ? t('hemi_' + r.hemisphere.v) : '')}
      ${kv('climate', r.climate?.v ? t(CLIMATES[r.climate.v]) : '')}
      ${kv('apiary_rows', fmtNum(ap.rows))}
      ${(() => { const ls = layingSeasonOf(ap); return kv('laying_season', !ls ? t('ls_default_unknown') : ls.allYear ? t('ls_all_year') : `${mdText(ls.start)} – ${mdText(ls.end)}${ls.custom ? '' : ` <span class="muted">(${t('ls_auto')})</span>`}`); })()}
      ${kv('timezone', esc(ap.timezone))}
      ${kv('apiary_notes', esc(ap.notes))}
    </dl>
    ${ap.lat != null && !r.country?.v ? `<div class="hint" style="margin-top:8px">${t('region_offline')}</div>` : ''}
  </div>
  <div class="row" style="margin-bottom:8px">${levelCounts(hives)}</div>
  ${hives.length ? rows.map(rw => {
    const inRow = hives.filter(h => h.row === rw);
    if (!inRow.length) return '';
    // فقط ردیف‌ها نمایش داده می‌شوند؛ کندوهای نارنجی و بالاتر زیر ردیف، بقیه با باز کردن ردیف
    const urgent = inRow.filter(h => LEVEL_ORDER.indexOf(levelOf(h)) <= LEVEL_ORDER.indexOf('orange'));
    return `<details class="card row-card"${urgent.length ? '' : ''}>
      <summary><b>${t('row_n', { n: fmtNum(rw) })}</b> <span class="muted">${t('hives_count', { n: fmtNum(inRow.length) })}</span><span class="spacer"></span>${levelCounts(inRow)}</summary>
      <div class="row-all">${inRow.map(h => hiveCard(h)).join('')}</div>
    </details>
    ${urgent.length ? `<div class="row-urgent">${urgent.map(h => hiveCard(h)).join('')}</div>` : ''}`;
  }).join('') + (unplaced.length ? `<details class="card row-card" open><summary><b>${t('unplaced')}</b> <span class="muted">${t('hives_count', { n: fmtNum(unplaced.length) })}</span><span class="spacer"></span>${levelCounts(unplaced)}</summary><div class="row-all">${unplaced.map(h => hiveCard(h)).join('')}</div></details>` : '') : `<div class="card empty">${t('no_hives')}<br><br><a class="btn primary" href="#/hive/new/${ap.id}">${t('first_hive')}</a></div>`}
  ${(() => { const ev = Store.apiaryEvents(ap.id); return ev.length ? `<div class="card"><h3>${t('apiary_history')}</h3><ul class="timeline">${ev.map(e => `<li><span class="muted">${fmtDate(e.date)}</span> ${esc(eventText(e))}</li>`).join('')}</ul></div>` : ''; })()}`;
}
function hiveCard(h) {
  const { status, last } = hiveSummary(h);
  const lastD = hiveSummary(h).lastDate;
  const ds = lastD ? daysSince(lastD) : null;
  const overdue = h.status === 'active' && lastD && ds > 14;
  const li = levelInfo(h);
  return `<a class="card hive ${stClass(li)}" href="#/hive/${h.id}">
    ${stBand(li)}
    ${sideView(h)}
    ${h.photoId ? `<img class="thumb" data-media="${h.photoId}" alt="" hidden>` : ''}
    <div class="code">${code(h.code)}</div>
    <div style="flex:1;min-width:0">
      <div><b>${h.name ? esc(h.name) : t('hive_n', { c: codeText(h.code) })}</b> <span class="muted">· ${placeText(h)}</span></div>
      <div class="muted">${lastD ? t('last_visit', { d: fmtDate(lastD), n: t('days_ago', { n: fmtNum(ds) }) }) : t('never_visited')}
        ${h.status !== 'active' ? ' · ' + t(HIVE_STATUS[h.status]) : ''}
        ${overdue ? ` · <span class="warn-text">${t('overdue')}</span>` : ''}</div>
    </div>
  </a>`;
}

// --- طبقه‌ها و نمای بالای کندو
// هر طبقه: نوع (عادی/نیمه)، تعداد جایگاه قاب، ارتفاع قاب (برای نیمه پیش‌فرض نصف و قابل ویرایش)، صفحهٔ ملکه‌گیر زیرش
function boxesOf(h) {
  const base = h.framesPerBox || 10;
  const list = Array.isArray(h.boxConfig) && h.boxConfig.length ? h.boxConfig
    : Array.from({ length: Number(h.boxes) || 1 }, () => ({ kind: 'normal', frameH: h.frameH, excluder: false }));
  // تعداد جایگاه همهٔ طبقه‌ها همیشه برابر مبنای کندو (طبقهٔ ۱) است
  return list.map(b => ({ ...b, slots: base, layout: b.layout || h.layout || 'cold' }));
}
// رنگ وضعیت کندو در بالای همهٔ صفحه‌های مربوط به آن کندو
// دکمهٔ «تعیین وضعیت» فقط در صفحهٔ بازرسی هر کندو (۱۵۷ الف)
// visitId: فقط پس از «پایان بازرسی این کندو» در همان بازدید (۱۷۲ ب، ۱۸۰ الف)
const hiveStatusLine = (h, visitId) => { const li = levelInfo(h); return `<div class="status-line ${stClass(li)}">${stBand(li)}<div class="row st-body"><span>${esc(hiveLabel(h))}</span><span class="spacer"></span>${visitId ? `<button type="button" class="small" data-level-btn="${h.id}" data-visit="${visitId}">✎ ${t('set_level')}</button>` : ''}</div></div>`; };
// محل کندو؛ پس از کوچ تا جایگاه نگرفته «بدون جایگاه» (۱۶۱)
const placePlain = h => h.row == null ? t('unplaced') : t('hive_place', { r: fmtNum(h.row), p: fmtNum(h.pos) });
const placeText = h => h.row == null ? `<span class="badge b-warn">${t('unplaced')}</span>` : t('hive_place', { r: fmtNum(h.row), p: fmtNum(h.pos) });
const typeName = h => h.hiveType ? t('ht_' + h.hiveType) : t('type_unset');
// کندوی بدون نوع (ساخته‌شده به‌صورت خودکار): پیش از کار با قاب‌ها باید نوعش تعیین شود
const typeUnsetBlock = h => `<div class="alert warn"><b>${t('type_unset')}</b>${t('type_unset_hint')}<br><a class="btn primary small" style="margin-top:6px" href="#/hive/${h.id}/type">${t('set_hive_type')}</a></div>`;
const slotsOf = (h, box) => boxesOf(h)[box - 1]?.slots || 0;
const halfH = h => Math.round((Number(h) || 0) / 2);

// شکل بالای یک طبقه. present: Map(slot → frame یا true). زنبوردار پشت کندو (پایین شکل)، دریچه بالای شکل.
function topViewSvg({ layout, slots, present, boxNo, half, excluder }) {
  const warm = layout === 'warm', W = 320, pad = 14, innerW = W - pad * 2;
  const parts = [];
  const lbl = s => localDigits((present.get(s) || {}).label || s);
  let H;
  if (!warm) {
    // سرد: قاب‌ها عمودی؛ جایگاه ۱ سمت راست؛ سطح A سمت راست هر قاب
    H = half ? 110 : 150;
    const gap = innerW / slots, fw = Math.max(4, Math.min(16, gap * 0.55));
    for (let s = 1; s <= slots; s++) {
      const cx = W - pad - gap * (s - 0.5), f = present.get(s);
      parts.push(`<g class="slot ${f ? 'has k-' + (f.kind || 'drawn') + (f.alert ? ' fa fa-' + f.alert : '') : 'empty'}" data-slot="${s}" tabindex="0" role="button" aria-pressed="${!!f}">
        <rect x="${cx - gap / 2}" y="${pad + 14}" width="${gap}" height="${H - 28}" class="hit"/>
        <rect x="${cx - fw / 2}" y="${pad + 20}" width="${fw}" height="${H - 40}" rx="2" class="fr"/>
        ${f ? `<rect x="${cx + fw / 2 - 2}" y="${pad + 20}" width="2" height="${H - 40}" class="side-a"/>` : ''}
        <text x="${cx}" y="${H - 4}" class="sn">${lbl(s)}</text>${f?.w != null ? `<text x="${cx}" y="${pad + 12}" class="fw">${fmtNum(wConv(f.w))}</text>` : ''}</g>`);
    }
    H += 10;
  } else {
    // گرم: قاب‌ها افقی؛ جایگاه ۱ نزدیک زنبوردار؛ سطح A رو به زنبوردار
    const rowH = Math.max(12, Math.min(22, 220 / slots));
    H = rowH * slots + 50;
    for (let s = 1; s <= slots; s++) {
      const cy = H - 26 - rowH * (s - 0.5), f = present.get(s), fh = Math.max(4, rowH * (half ? 0.35 : 0.5));
      parts.push(`<g class="slot ${f ? 'has k-' + (f.kind || 'drawn') + (f.alert ? ' fa fa-' + f.alert : '') : 'empty'}" data-slot="${s}" tabindex="0" role="button" aria-pressed="${!!f}">
        <rect x="${pad}" y="${cy - rowH / 2}" width="${innerW}" height="${rowH}" class="hit"/>
        <rect x="${pad + 30}" y="${cy - fh / 2}" width="${innerW - 40}" height="${fh}" rx="2" class="fr"/>
        ${f ? `<rect x="${pad + 30}" y="${cy + fh / 2 - 2}" width="${innerW - 40}" height="2" class="side-a"/>` : ''}
        <text x="${pad + 14}" y="${cy + 4}" class="sn">${lbl(s)}</text>${f?.w != null ? `<text x="${W - pad - 4}" y="${cy + 4}" class="fw" text-anchor="end">${fmtNum(wConv(f.w))}</text>` : ''}</g>`);
    }
  }
  // برچسب سطح‌ها بیرون از جایگاه‌ها: سرد ← B چپ و A راست (ردیف پایین)؛ گرم ← A سمت زنبوردار و B سمت دریچه
  const sides = warm
    ? `<text x="12" y="${H + 14}" class="side-l">▼ A</text><text x="12" y="11" class="side-l">▲ B</text>`
    : `<text x="10" y="${H + 14}" class="side-l" text-anchor="start">◀ B</text><text x="${W - 10}" y="${H + 14}" class="side-l" text-anchor="end">A ▶</text>`;
  return `<svg viewBox="0 0 ${W} ${H + 16}" class="topview${half ? ' half' : ''}" dir="ltr" data-box="${boxNo}">
    <rect x="4" y="12" width="${W - 8}" height="${H - 8}" rx="6" class="box"/>
    ${sides}
    ${excluder ? `<rect x="4" y="${H + 2}" width="${W - 8}" height="3" class="excl"/>` : ''}
    <rect x="${W / 2 - 40}" y="6" width="80" height="8" rx="3" class="entr"/>
    <text x="${W / 2}" y="11" class="lbl entr-t">${t('entrance')}</text>
    ${parts.join('')}
    <text x="${W / 2}" y="${H + 14}" class="lbl">▲ ${t('beekeeper')}</text>
  </svg>`;
}
const boxTitle = (n, b) => `${t('box_n', { n: fmtNum(n) })} · ${t(b.kind === 'half' ? 'box_half' : 'box_normal')} · ${t(LAYOUTS[b.layout || 'cold'])}${b.excluder ? ' · ' + t('excluder_short') : ''}`;
const sideALegend = (layout = 'cold') => `<div class="legend"><span class="side-a-dot"></span> ${t(layout === 'warm' ? 'sides_warm' : 'sides_cold')}</div>`;
// تعداد قاب موجود هر طبقه، برجسته
const frameCountBadge = (n, s) => `<span class="fcount"><b>${fmtNum(n)}</b><small>/${fmtNum(s)}</small> ${t('frames_word')}</span>`;
// شکل کندو از کنار: طبقهٔ ۱ پایین، روی هر طبقه تعداد قاب
function sideView(h) {
  const boxes = boxesOf(h), counts = boxes.map((b, i) => Store.framesOf(h.id).filter(f => f.box === i + 1).length);
  const W = 64, normalH = 22;
  const heights = boxes.map(b => b.kind === 'half' ? normalH / 2 + 2 : normalH);
  const total = heights.reduce((a, b) => a + b, 0) + 8;
  let y = total - 4, parts = [];
  boxes.forEach((b, i) => {
    const hh = heights[i]; y -= hh;
    parts.push(`<rect x="4" y="${y}" width="${W - 8}" height="${hh - 1}" rx="2" class="sv-box"/>
      <text x="${W / 2}" y="${y + hh / 2 + 4}" class="sv-t">${fmtNum(counts[i])}</text>`);
    if (b.excluder) parts.push(`<rect x="4" y="${y + hh - 2}" width="${W - 8}" height="2" class="excl"/>`);
  });
  return `<svg viewBox="0 0 ${W} ${total}" class="sideview" aria-label="${esc(boxes.map((b, i) => t('box_n', { n: i + 1 }) + ': ' + counts[i]).join('، '))}">
    <rect x="1" y="${y - 4}" width="${W - 2}" height="4" rx="1" class="sv-roof"/>${parts.join('')}</svg>`;
}

// --- عکس (پروفایل کندو، ملکه): دوربین یا گالری
function photoSlot(key, mediaId, opts = {}) {
  return `<div class="photo-slot ${opts.round ? 'round' : ''}" data-key="${key}">
    <img data-media="${mediaId || ''}" alt="" ${mediaId ? '' : 'hidden'} class="photo">
    <div class="photo-empty">${opts.icon || '📷'}</div>
    <div class="photo-btns">
      <button type="button" class="small" data-pcam="${key}" data-facing="${opts.facing || 'environment'}">📷 ${t('camera')}</button>
      <input type="file" id="${key}_cam" accept="image/*" capture="${opts.facing || 'environment'}" hidden>
      <label class="btn small" for="${key}_gal">🖼 ${t('gallery')}</label>
      <input type="file" id="${key}_gal" accept="image/*" hidden>
      <button type="button" class="small photo-del" ${mediaId ? '' : 'hidden'}>${t('remove_photo')}</button>
    </div>
  </div>`;
}
// اتصال دکمه‌های عکس؛ onChange(mediaId یا null)
function bindPhotoSlot(key, onChange) {
  const slot = document.querySelector(`.photo-slot[data-key="${key}"]`);
  if (!slot) return;
  const img = slot.querySelector('img'), del = slot.querySelector('.photo-del');
  const pick = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) await use(f);
  };
  const use = async f => {
    try {
      const id = await Media.addImage(f);
      img.src = await Media.url(id); img.hidden = false; del.hidden = false; slot.classList.add('has-photo');
      onChange(id);
    } catch (err) { photoError(err); }
  };
  slot.querySelector(`#${key}_cam`).onchange = pick;
  // دوربین داخل زنبوریار (۳۰۵ الف): روی رایانه وب‌کم؛ اگر دوربین نبود، انتخاب فایل
  slot.querySelector('[data-pcam]').onclick = async e => {
    const blob = await BeeCamera.capture({ facing: e.currentTarget.dataset.facing, label: t('camera') });
    if (blob === 'fallback') slot.querySelector(`#${key}_cam`).click(); else if (blob) await use(blob);
  };
  slot.querySelector(`#${key}_gal`).onchange = pick;
  del.onclick = () => { img.hidden = true; img.removeAttribute('src'); del.hidden = true; slot.classList.remove('has-photo'); onChange(null); };
  img.onclick = () => img.src && openLightbox(img.src);
}

// --- انتخاب از فهرست کامل، یا «سایر» با نوشتن مقدار تازه
const ORIGINS = ['bought_hive', 'split_cell', 'bought_queen', 'swarm_queen'];
function pickOrOther(id, items, cur, ph) {
  const isOther = cur && !items.includes(cur);
  return `<select id="${id}s" class="pick-sel">${['', ...items].map(i => `<option value="${esc(i)}" ${i === (isOther ? '__other' : cur || '') ? 'selected' : ''}>${esc(i) || t('none')}</option>`).join('')}
      <option value="__other" ${isOther ? 'selected' : ''}>${t('other_write')}</option></select>
    <input id="${id}" value="${esc(isOther ? cur : '')}" placeholder="${esc(ph)}" ${isOther ? '' : 'hidden'} autocomplete="off" style="margin-top:6px">`;
}
const pickValue = id => { const sel = $('#' + id + 's'); return sel.value === '__other' ? $('#' + id).value.trim() : sel.value; };
function bindPicks() {
  document.querySelectorAll('select.pick-sel').forEach(sel => sel.addEventListener('change', () => {
    const inp = document.getElementById(sel.id.slice(0, -1));
    inp.hidden = sel.value !== '__other'; if (!inp.hidden) inp.focus();
  }));
}

// پیام روشن هنگام ذخیره نشدن عکس، به‌جای سکوت
function photoError(err) {
  const blocked = err?.code === 'blocked' || err?.name === 'VersionError';
  ask(t(blocked ? 'photo_blocked' : 'photo_failed_reason', { r: err?.message || err?.name || '' })).then(() => {});
  $('#dlgNo').hidden = true;
  $('#dlgOk').onclick = () => { $('#dlg').hidden = true; $('#dlgNo').hidden = false; };
}

// --- نژاد ملکه: فهرست اولیه + نژادهای واردشده توسط زنبوردار
const BUILTIN_BREEDS = ['meda', 'carnica', 'ligustica', 'caucasica', 'buckfast', 'russian'];
function breedList() {
  const names = BUILTIN_BREEDS.map(k => t('breed_' + k));
  Store.live('breeds').forEach(b => { if (!names.includes(b.name)) names.push(b.name); });
  return names;
}
function rememberBreed(name) {
  name = (name || '').trim();
  if (name && !breedList().includes(name)) Store.upsert('breeds', { name });
}
function queenAgeText(h) {
  const a = ageFrom(h.queenBorn);
  if (a) return a.years ? t('age_ym', { y: fmtNum(a.years), m: fmtNum(a.months) }) : t('age_m', { m: fmtNum(a.months) });
  if (h.queenYear) return t('age_y', { y: fmtNum(new Date().getFullYear() - Number(h.queenYear)) });
  return '';
}

// --- فرم کندو (ایجاد / ویرایش) و ویرایش نوع کندو
let hf = null; // وضعیت فرم کندو
function viewHiveForm(id, apiaryId, mode) {
  const h = id ? Store.get('hives', id) : null;
  if (id && !h) return notFound();
  const apiaries = Store.apiaries();
  if (!apiaries.length) return `<div class="card empty">${t('need_apiary')}<br><br><a class="btn primary" href="#/apiary/new">${t('first_apiary')}</a></div>`;
  const apId = h?.apiaryId || apiaryId || apiaries[0].id;
  const def = HIVE_TYPES.langstroth;
  const nextPos = row => Math.max(0, ...Store.hivesOf(apId).filter(x => x.row === row).map(x => x.pos)) + 1;
  const v = h || { code: nextCode(apId), row: 1, pos: nextPos(1), status: 'active', hiveType: 'langstroth', layout: 'cold', framesPerBox: def.frames, frameW: def.w, frameH: def.h };
  const isNew = !h, typeMode = mode === 'type';
  const present = b => new Map((h ? Store.framesOf(h.id).filter(f => f.box === b) : []).map(f => [f.slot, f]));
  hf = {
    id, base: v.framesPerBox, frameH: v.frameH, photoId: v.photoId || null, queenPhotoId: v.queenPhotoId || null,
    boxes: (h ? boxesOf(h) : [{ kind: 'normal', slots: v.framesPerBox, frameH: v.frameH, excluder: false, layout: 'cold' }])
      .map((b, i) => ({ ...b, present: present(i + 1) })),
  };
  const typeSection = `
    <fieldset><legend>${t('hive_type')}</legend>
      <div class="type-pick" id="typePick">${Object.keys(HIVE_TYPES).map(k => `
        <label class="type-opt"><input type="radio" name="hiveType" value="${k}" ${k === v.hiveType ? 'checked' : ''}>
          ${frameSchematic(HIVE_TYPES[k].w, HIVE_TYPES[k].h, k)}<span>${t('ht_' + k)}</span></label>`).join('')}</div>
      <div class="grid" style="margin-top:10px">
        <div><label for="h_fpb">${t('frames_base')}</label><input id="h_fpb" name="framesPerBox" type="number" min="1" max="40" value="${esc(v.framesPerBox)}"></div>
        <div><label for="h_fw">${t('frame_size')} — ${t('frame_w')}</label><input id="h_fw" name="frameW" type="number" min="50" max="1000" dir="ltr" value="${esc(v.frameW)}"></div>
        <div><label for="h_fh">${t('frame_size')} — ${t('frame_h')}</label><input id="h_fh" name="frameH" type="number" min="50" max="1000" dir="ltr" value="${esc(v.frameH)}"></div>
      </div>
      <div class="hint">${t('frame_size_hint')}</div>
    </fieldset>`;
  const boxesSection = h && !h.hiveType ? `<fieldset><legend>${t('boxes_title')}</legend>${typeUnsetBlock(h)}</fieldset>` : `
    <fieldset><legend>${t('boxes_title')}</legend>
      <div class="hint">${t('boxes_hint')}</div>
      ${isNew ? '' : `<div class="hint">${t('base_fixed', { n: fmtNum(v.framesPerBox) })}</div>`}
      <div id="boxEditors" class="boxes"></div>
      <button type="button" id="addBox" style="margin-top:8px">${t('add_box')}</button>
    </fieldset>
    <fieldset><legend>${t('frames')}</legend>
      <label class="check"><input type="checkbox" id="h_fids" ${v.frameIds ? 'checked' : ''}> ${t('fids_q')}</label>
      <div class="hint">${t('fids_hint')}</div>
      <div class="grid">${wField('h_ftare', v.frameTare, t('w_frame_tare'))}</div>
    </fieldset>`;
  const actions = back => `<div id="h_err" class="alert crit" hidden></div>
    <div class="row form-actions">
      <button class="primary" type="submit">${t('save')}</button>
      <a class="btn" href="${back}">${t('cancel')}</a>
      <span class="spacer"></span>
      ${h && !typeMode ? `<button type="button" class="danger" id="delHive">${t('delete')}</button>` : ''}
    </div>`;

  if (typeMode) return `
    ${hiveStatusLine(h)}
    <h2>${t('edit_hive_type')}</h2>
    <form id="hiveForm" class="card" novalidate>${typeSection}${actions('#/hive/' + h.id)}</form>`;

  return `
  ${h ? hiveStatusLine(h) : ''}
  <h2>${h ? t('edit_hive') : t('new_hive').replace('+ ', '')}</h2>
  <form id="hiveForm" class="card" novalidate>
    <fieldset><legend>${t('identity')}</legend>
      <div class="row profile-row">${photoSlot('h_photo', hf.photoId, { round: true, icon: '🐝' })}</div>
      <div class="grid">
      <div><label for="h_apiary">${t('apiary')} *</label><select id="h_apiary" name="apiaryId" ${h ? 'disabled' : ''}>${apiaries.map(a => `<option value="${a.id}" ${a.id === apId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
      <div><label for="h_code">${t('hive_code')}</label><input id="h_code" name="code" required value="${esc(v.code)}" list="codeSug" autocomplete="off">
        <datalist id="codeSug">${(h ? [] : codeSuggestions(apId)).map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div><label for="h_row">${t('hive_row')}</label><input id="h_row" name="row" type="number" min="1" required value="${esc(v.row)}"></div>
      <div><label for="h_pos">${t('hive_pos')}</label><input id="h_pos" name="pos" type="number" min="1" required value="${esc(v.pos)}"></div>
      <div><label for="h_name">${t('hive_name')}</label><input id="h_name" name="name" value="${esc(v.name)}"></div>
      <div><label for="h_status">${t('status')}</label><select id="h_status" name="status">${opts(HIVE_STATUS, v.status)}</select></div>
    </div></fieldset>
    ${isNew ? typeSection : ''}
    ${boxesSection}
    <fieldset><legend>${t('queen')}</legend>
      <div class="row profile-row">${photoSlot('q_photo', hf.queenPhotoId, { icon: '👑' })}</div>
      <div class="grid">
        <div><label>${t('queen_born')}</label>${dateField('h_qborn', v.queenBorn, { monthOnly: true, empty: true, past: 10 })}<div class="hint" id="q_age"></div></div>
        <div><label for="h_qbs">${t('queen_breed')}</label>${pickOrOther('h_qb', breedList(), v.queenBreed, t('queen_breed_ph'))}</div>
        <div><label for="h_qm">${t('queen_mark')}</label><input id="h_qm" name="queenMark" value="${esc(v.queenMark)}" placeholder="${t('queen_mark_ph')}"></div>
      </div>
    </fieldset>
    <div class="grid">
      <div><label for="h_origins">${t('origin')}</label>${pickOrOther('h_origin', ORIGINS.map(k => t('org_' + k)), v.origin, t('origin_ph'))}</div>
      <div><label>${t('start_date')}</label>${dateField('h_start', v.startDate, { empty: true })}</div>
    </div>
    <label for="h_notes">${t('notes')}</label><textarea id="h_notes" name="notes">${esc(v.notes)}</textarea>
    ${actions(h ? '#/hive/' + h.id : '#/apiary/' + apId)}
  </form>`;
}

// شکل شماتیک قاب با ابعاد، برای زنبوردارانی که نام انواع کندو را نمی‌شناسند
function frameSchematic(w, h, type) {
  const s = 64 / Math.max(w, h), W = w * s, H = h * s, x = (72 - W) / 2, y = (72 - H) / 2 + 4;
  const bar = type === 'topbar' || type === 'warre'
    ? `<path d="M${x} ${y} L${x + W} ${y} L${x + W * 0.8} ${y + H} L${x + W * 0.2} ${y + H} Z" class="sch-comb"/>`
    : `<rect x="${x}" y="${y}" width="${W}" height="${H}" class="sch-frame"/><rect x="${x + 3}" y="${y + 3}" width="${W - 6}" height="${H - 6}" class="sch-comb"/>`;
  return `<svg viewBox="0 0 72 80" class="sch" aria-hidden="true"><rect x="${x - 5}" y="${y - 3}" width="${W + 10}" height="3" class="sch-bar"/>${bar}
    <text x="36" y="79" class="sch-t">${w}×${h}</text></svg>`;
}

// پیشنهاد شمارهٔ کندوی بعدی بر اساس الگوهای شماره‌گذاری موجود (مثلاً ۵ ← ۶، A09 ← A10).
// هر الگو = پیشوند + عدد (با طول ثابت اگر صفر ابتدایی دارد) + پسوند؛ برای هر الگو شمارهٔ بعدی پیشنهاد می‌شود.
function codeSuggestions(apiaryId) {
  const groups = new Map();
  Store.hivesOf(apiaryId).forEach(h => {
    const c = String(h.code).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    const m = c.match(/^(.*?)(\d+)(\D*)$/);
    if (!m) return;
    const width = m[2].startsWith('0') && m[2].length > 1 ? m[2].length : 0;
    const key = `${m[1]}|${width}|${m[3]}`;
    const g = groups.get(key) || { prefix: m[1], width, suffix: m[3], max: 0, count: 0 };
    g.max = Math.max(g.max, parseInt(m[2], 10)); g.count++;
    groups.set(key, g);
  });
  const used = new Set(Store.hivesOf(apiaryId).map(h => String(h.code)));
  return [...groups.values()].sort((a, b) => b.count - a.count)
    .map(g => `${g.prefix}${String(g.max + 1).padStart(g.width, '0')}${g.suffix}`).filter(c => !used.has(c));
}
function nextCode(apiaryId) { return codeSuggestions(apiaryId)[0] || '1'; }

// ویرایشگر طبقه‌ها: هر طبقه شکل بالای خودش را دارد و با لمس جایگاه‌ها قاب‌های موجود مشخص می‌شود
function renderBoxEditors() {
  const wrap = $('#boxEditors');
  if (!wrap) return;
  wrap.innerHTML = hf.boxes.map((b, i) => `
    <div class="box-edit card" data-i="${i}">
      <div class="row"><b>${t('box_n', { n: fmtNum(i + 1) })}</b><span class="spacer"></span>
        ${frameCountBadge([...b.present.keys()].filter(s => s <= hf.base).length, hf.base)}
        ${i === hf.boxes.length - 1 && hf.boxes.length > 1 ? `<button type="button" class="small danger" data-act="remove">${t('remove_box')}</button>` : ''}</div>
      <div class="grid">
        <div><label for="bx_kind_${i}">${t('box_kind')}</label><select id="bx_kind_${i}" data-f="kind">${opts({ normal: 'box_normal', half: 'box_half' }, b.kind)}</select></div>
        <div><label for="bx_layout_${i}">${t('layout')}</label><select id="bx_layout_${i}" data-f="layout">${opts(LAYOUTS, b.layout || 'cold')}</select></div>
        ${b.kind === 'half' ? `<div><label for="bx_h_${i}">${t('half_frame_h')}</label><input id="bx_h_${i}" data-f="frameH" type="number" min="20" max="1000" dir="ltr" value="${b.frameH ?? ''}"><div class="hint">${t('half_frame_h_hint')}</div></div>` : ''}
        ${i > 0 ? `<div class="end"><label class="check"><input type="checkbox" data-f="excluder" ${b.excluder ? 'checked' : ''}> ${t('excluder_below')}</label></div>` : ''}
      </div>
      <div class="box-view">${topViewSvg({ layout: b.layout || 'cold', slots: hf.base, present: b.present, boxNo: i + 1, half: b.kind === 'half', excluder: b.excluder })}${sideALegend(b.layout)}</div>
      <div class="hint">${t('tap_to_toggle')} ${t('add_frame_hint')}</div>
    </div>`).join('');
  wrap.querySelectorAll('.box-edit').forEach(card => {
    const b = hf.boxes[+card.dataset.i];
    card.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => {
      const f = el.dataset.f;
      if (f === 'kind') { b.kind = el.value; b.frameH = b.kind === 'half' ? halfH(hf.frameH) : hf.frameH; }
      else if (f === 'layout') b.layout = el.value;
      else if (f === 'frameH') b.frameH = num(el.value);
      else if (f === 'excluder') b.excluder = el.checked;
      renderBoxEditors();
    }));
    card.querySelector('[data-act=remove]')?.addEventListener('click', () => { hf.boxes.pop(); renderBoxEditors(); });
    card.querySelectorAll('.slot').forEach(g => {
      const toggle = () => {
        const s = +g.dataset.slot;
        if (b.present.has(s)) b.present.delete(s); else b.present.set(s, { kind: 'drawn', isNew: true });
        renderBoxEditors();
      };
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    });
  });
}

function bindHiveForm(id, mode) {
  const form = $('#hiveForm');
  const typeMode = mode === 'type';
  // انتخاب نوع کندو ابعاد و مبنای قاب پیش‌فرض را پر می‌کند
  form.querySelectorAll('input[name=hiveType]').forEach(r => r.addEventListener('change', () => {
    const d = HIVE_TYPES[r.value];
    $('#h_fw').value = d.w; $('#h_fh').value = d.h; $('#h_fpb').value = d.frames;
    hf.base = d.frames; hf.frameH = d.h;
    if (!id) { hf.boxes.forEach(b => { b.slots = d.frames; b.frameH = b.kind === 'half' ? halfH(d.h) : d.h; }); renderBoxEditors(); }
  }));
  $('#h_fpb')?.addEventListener('change', e => {
    hf.base = Math.max(1, parseInt(e.target.value, 10) || 1);
    hf.boxes.forEach(b => { b.slots = hf.base; }); renderBoxEditors();
  });
  $('#h_fh')?.addEventListener('change', e => { hf.frameH = num(e.target.value); hf.boxes.forEach(b => { b.frameH = b.kind === 'half' ? halfH(hf.frameH) : hf.frameH; }); renderBoxEditors(); });
  $('#addBox')?.addEventListener('click', () => {
    hf.boxes.push({ kind: 'normal', slots: hf.base, frameH: hf.frameH, excluder: false, layout: hf.boxes[hf.boxes.length - 1]?.layout || 'cold', present: new Map() });
    renderBoxEditors();
    $('#boxEditors .box-edit:last-child')?.scrollIntoView({ block: 'center' });
  });
  renderBoxEditors();
  bindPicks();
  bindPhotoSlot('h_photo', mid => { hf.photoId = mid; });
  bindPhotoSlot('q_photo', mid => { hf.queenPhotoId = mid; });
  const showAge = () => { const el = $('#q_age'); if (el) el.textContent = $('#h_qborn').value ? queenAgeText({ queenBorn: $('#h_qborn').value }) : ''; };
  $('#h_qborn')?.addEventListener('change', showAge); if ($('#h_qborn')) showAge();

  form.onsubmit = e => {
    e.preventDefault();
    const err = msg => { const el = $('#h_err'); el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'center' }); };
    const f = Object.fromEntries(new FormData(form));
    const h = id ? Store.get('hives', id) : null;
    if (typeMode) {
      const rec = { id, hiveType: f.hiveType || 'other', framesPerBox: Math.max(1, parseInt(f.framesPerBox, 10) || 10), frameW: num(f.frameW), frameH: num(f.frameH) };
      // ارتفاع قاب طبقه‌های عادی همراه نوع کندو به‌روز می‌شود؛ طبقه‌های نیمه مقدار زنبوردار را نگه می‌دارند
      rec.boxConfig = boxesOf(h).map(b => b.kind === 'half' ? b : { ...b, frameH: rec.frameH });
      logChanges(h.id, 'hive', h, rec, ['hiveType', 'framesPerBox', 'frameW', 'frameH']);
      Store.upsert('hives', rec);
      // قاب‌های خارج از مبنای جدید کنار گذاشته می‌شوند
      Store.framesOf(id).filter(x => x.slot > rec.framesPerBox).forEach(x => {
        Store.upsert('frames', { id: x.id, status: 'retired', retiredReason: 'removed', retiredAt: todayISO() });
        Store.logEvent('frame_retire', id, { frameId: x.id, reason: 'removed', box: x.box, slot: x.slot });
      });
      toast(t('saved')); location.hash = '#/hive/' + id; return;
    }
    const apId = h ? h.apiaryId : f.apiaryId;
    const ap = Store.get('apiaries', apId);
    const rec = {
      apiaryId: apId, code: String(f.code).trim(), row: parseInt(f.row, 10), pos: parseInt(f.pos, 10), name: f.name.trim(), status: f.status,
      queenBorn: $('#h_qborn').value || null, queenBreed: pickValue('h_qb'), queenMark: f.queenMark, origin: pickValue('h_origin'),
      startDate: $('#h_start').value || null, notes: f.notes, photoId: hf.photoId, queenPhotoId: hf.queenPhotoId,
      boxConfig: hf.boxes.map(b => ({ kind: b.kind, frameH: b.frameH, excluder: !!b.excluder, layout: b.layout || 'cold', tare: b.tare ?? null })),
    };
    if ($('#h_fids')) Object.assign(rec, { frameIds: $('#h_fids').checked, frameTare: wParse($('#h_ftare').value) });
    if (!h) Object.assign(rec, { hiveType: f.hiveType || 'other', framesPerBox: hf.base, frameW: num(f.frameW), frameH: num(f.frameH) });
    if (rec.queenBorn) rec.queenYear = null;
    rec.boxes = rec.boxConfig.length;
    const others = Store.hivesOf(apId).filter(x => x.id !== id);
    if (!rec.code) return err(t('hive_code'));
    if (others.some(x => x.code === rec.code)) return err(t('err_code_dup'));
    // کندوی «بدون جایگاه» پس از کوچ (۱۶۱) تا ردیف و جایگاه نگرفته، بدون آن ذخیره می‌شود
    if (h && h.row == null && !f.row && !f.pos) { rec.row = null; rec.pos = null; }
    else {
      if (!(rec.row >= 1 && rec.row <= ap.rows)) return err(t('err_row_range', { n: fmtNum(ap.rows) }));
      if (!(rec.pos >= 1)) return err(t('hive_pos'));
    }
    if (rec.status === 'active' && others.some(x => x.row === rec.row && x.pos === rec.pos && x.status === 'active')) return err(t('err_place_dup'));
    if (id) rec.id = id;
    if (h) logChanges(h.id, 'hive', { ...h, boxConfig: boxesOf(h), _frames: boxesOf(h).map((b, i) => Store.framesOf(h.id).filter(x => x.box === i + 1).length) },
      { ...rec, _frames: hf.boxes.map(b => [...b.present.keys()].filter(s => s <= hf.base).length) },
      ['code', 'row', 'pos', 'name', 'status', 'queenBorn', 'queenBreed', 'queenMark', 'origin', 'startDate', 'notes', 'photoId', 'queenPhotoId', 'boxConfig', '_frames']);
    const saved = Store.upsert('hives', rec);
    if (!h) Store.logEvent('hive_create', saved.id, { to: apId, frames: [...hf.boxes].reduce((n, b) => n + [...b.present.keys()].filter(s => s <= b.slots).length, 0) });
    rememberBreed(rec.queenBreed);
    // هماهنگ کردن قاب‌ها با شکل طبقه‌ها: قاب جدید برای جایگاه‌های علامت‌خورده، خارج کردن قاب برداشته‌شده
    const existing = Store.framesOf(saved.id);
    hf.boxes.forEach((b, i) => {
      const box = i + 1;
      for (const [slot, fr] of b.present) {
        if (slot > hf.base) continue;
        if (!existing.some(x => x.box === box && x.slot === slot)) {
          const nf = Store.upsert('frames', { hiveId: saved.id, box, slot, kind: fr.kind || 'drawn', status: 'active', addedAt: todayISO() });
          // تغییر تعداد قاب‌ها در رویداد «تغییر» همین ذخیره ثبت می‌شود؛ رویداد جداگانه برای هر قاب لازم نیست
        }
      }
    });
    existing.forEach(x => {
      const b = hf.boxes[x.box - 1];
      if (!b || x.slot > hf.base || !b.present.has(x.slot)) {
        Store.upsert('frames', { id: x.id, status: 'retired', retiredReason: 'removed', retiredAt: todayISO() });
      }
    });
    toast(t('saved'));
    // قاب‌های شناسه‌دار: صفحهٔ وارد کردن شناسه‌ها (۷۵ د)
    location.hash = saved.frameIds && !h?.frameIds && Store.framesOf(saved.id).some(f => !f.code) ? `#/hive/${saved.id}/codes` : '#/hive/' + saved.id;
  };
  const del = $('#delHive');
  if (del) del.onclick = async () => {
    if (!await ask(t('delete_hive_q'))) return;
    const h = Store.get('hives', id);
    Store.remove('hives', id);
    Store.inspectionsOf(id).forEach(x => Store.remove('inspections', x.id));
    Store.framesOf(id).forEach(x => Store.remove('frames', x.id));
    toast(t('deleted')); location.hash = '#/apiary/' + h.apiaryId;
  };
}

// --- صفحهٔ کندو
function viewHive(id) {
  const h = Store.get('hives', id);
  if (!h) return notFound();
  const ap = apiaryOfHive(h);
  const list = Store.inspectionsOf(id);
  const last = list[0];
  const a = last ? assess(last, h) : null;
  const events = Store.eventsOf(id);
  const ht = HIVE_TYPES[h.hiveType] || HIVE_TYPES.other;
  const qAge = queenAgeText(h);
  return `
  <div class="crumbs"><a href="#/apiary/${ap?.id}">${esc(ap?.name)}</a></div>
  ${(() => { const li = levelInfo(h); return `<div class="card hive-head ${stClass(li)}">${stBand(li)}`; })()}
    <div class="photo-slot round view ${h.photoId ? '' : 'no-photo'}">
      <img data-media="${h.photoId || ''}" alt="" hidden class="photo zoomable"><div class="photo-empty">🐝</div>
    </div>
    <div class="hive-head-main">
      <h2>${t('hive_n', { c: codeText(h.code) })} ${h.name ? '· ' + esc(h.name) : ''}</h2>
      <div class="muted">${esc(ap?.name)} · ${placeText(h)}</div>
      <div class="hint">${levelReason(levelInfo(h))}</div>
      <dl class="kv head-kv">
        <dt>${t('queen_breed')}</dt><dd>${esc(h.queenBreed) || t('none')}</dd>
        <dt>${t('queen_age')}</dt><dd>${qAge || t('none')}</dd>
        <dt>${t('boxes_title')}</dt><dd>${fmtNum(boxesOf(h).length)}</dd>
        <dt>${t('frames')}</dt><dd>${fmtNum(Store.framesOf(h.id).length)}</dd>
      </dl>
      <div class="type-badge">${frameSchematic(h.frameW || ht.w, h.frameH || ht.h, h.hiveType)}<span><b>${typeName(h)}</b><br><span class="muted">${t('frames_base')}: ${fmtNum(h.framesPerBox)}</span></span></div>
    </div>
  </div>
  <div class="row head-row">
    <a class="btn" href="#/hive/${h.id}/edit">${t('edit')}</a>
    <a class="btn" href="#/hive/${h.id}/move">${t('move_hive')}</a>
    <a class="btn" href="#/hive/${h.id}/file">📁 ${t('rf_title')}</a>
    <a class="btn primary" href="#/visit/new/${h.apiaryId}/${h.id}">${t('new_visit')}</a>
  </div>
  <div class="card">
    <dl class="kv">
      <dt>${t('status')}</dt><dd>${t(HIVE_STATUS[h.status] || 'none')}</dd>
      <dt>${t('boxes_title')}</dt><dd>${boxesOf(h).map((b, i) => esc(boxTitle(i + 1, b))).join('<br>')}</dd>
      <dt>${t('frame_size')}</dt><dd dir="ltr" class="ltr-inline">${fmtNum(h.frameW)} × ${fmtNum(h.frameH)} mm</dd>
      ${h.startDate ? `<dt>${t('start_date')}</dt><dd>${fmtDate(h.startDate)}</dd>` : ''}
      ${h.origin ? `<dt>${t('origin')}</dt><dd>${esc(h.origin)}</dd>` : ''}
      ${h.notes ? `<dt>${t('notes')}</dt><dd>${esc(h.notes)}</dd>` : ''}
    </dl>
  </div>
  <div class="card">
    <h3>${t('queen')}</h3>
    <div class="row queen-row">
      ${h.queenPhotoId ? `<div class="photo-slot view"><img data-media="${h.queenPhotoId}" alt="" hidden class="photo zoomable"></div>` : ''}
      <dl class="kv" style="flex:1">
        <dt>${t('queen_breed')}</dt><dd>${esc(h.queenBreed) || t('none')}</dd>
        <dt>${t('queen_age')}</dt><dd>${qAge || t('none')}${h.queenBorn ? ` <span class="muted">(${esc(fmtMonth(h.queenBorn))})</span>` : ''}</dd>
        ${h.queenMark ? `<dt>${t('queen_mark')}</dt><dd>${esc(h.queenMark)}</dd>` : ''}
        ${(() => { const q = queenStatus(h)?.last; return q ? `<dt>${t('q_last_visit')}</dt><dd>${q.queenSeen ? t('q_seen', { d: fmtDate(q.date) }) : `<b class="warn-text">${t('q_not_seen', { d: fmtDate(q.date) })}</b>`}</dd>` : ''; })()}
      </dl>
    </div>
    ${queenAlerts(h)}
    ${qcCard(h)}
  </div>
  ${adviceCard(h)}
  ${a ? `<div class="card">
    <div class="row"><h3>${t('last_assessment')}</h3><span class="spacer"></span>${badge(a.status)}</div>
    <div class="muted">${fmtDate(last.date)}</div>
    ${assessmentBlock(a)}
  </div>` : ''}
  ${healthCard(h)}
  ${summaryCard(h)}
  ${weightCard(h)}
  ${equipCard(h)}
  <div class="card">
    <div class="row"><h3>${t('frames')}</h3><span class="spacer"></span><span class="muted">${t('frames_summary', { n: fmtNum(Store.framesOf(id).length) })}</span></div>
    <div class="hint">${t('frames_hint')} ${t('add_frame_hint')}</div>
    ${h.frameIds ? `<a class="btn small" href="#/hive/${h.id}/codes">${t('fcodes_title')}</a>` : ''}
    ${hasFoulbrood(h) ? `<div class="alert crit">${t('fb_block')}</div>` : ''}
    ${h.hiveType ? (() => { const fw = lastFrameWeights(h.id); return `<div class="boxes">${boxesOf(h).map((b, i) => boxPair(topView(h, i + 1, { decorate: f => ({ ...f, w: fw.get(f.id) }) }), latestBoxPhoto(h.id, i + 1), i + 1, false)).reverse().join('')}</div>`; })() : typeUnsetBlock(h)}
  </div>
  ${(() => {
    const cs = Store.live('frameChecks').filter(c => c.hiveId === h.id);
    const vids = [...new Set(cs.map(c => c.visitId))].map(id => Store.get('visits', id)).filter(Boolean).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return `<div class="card"><h3>${t('visits_of_hive', { n: fmtNum(vids.length) })}</h3>${vids.length ? `<ul class="timeline">${vids.map(v => {
      const n = cs.filter(c => c.visitId === v.id), inc = n.filter(checkIncomplete).length;
      return `<li><a href="#/visit/${v.id}/hive/${h.id}">${fmtDate(v.date)} ${fmtTime(v.startedAt)}</a> — ${t('frames_checked', { n: fmtNum(n.length) })}${inc ? ` · <span class="warn-text">${t('incomplete_n', { n: fmtNum(inc) })}</span>` : ''}</li>`;
    }).join('')}</ul>` : `<div class="muted">${t('no_visits')}</div>`}</div>`;
  })()}
  ${list.length ? `<div class="card">
    <h3>${t('old_inspections', { n: fmtNum(list.length) })}</h3>
    ${list.length ? `<div class="table-wrap"><table>
      <tr><th>${t('th_date')}</th><th>${t('th_queen')}</th><th>${t('th_bees')}</th><th>${t('th_stores')}</th><th>${t('th_status')}</th></tr>
      ${list.map(x => `<tr class="clickable" data-href="#/inspection/${x.id}">
          <td>${fmtDate(x.date)}</td>
          <td>${x.queenSeen ? '👑' : ''}${x.eggs ? '🥚' : ''}${!x.queenSeen && !x.eggs ? t('none') : ''}</td>
          <td>${fmtNum(x.beeFrames)}</td><td>${x.stores ? t(LEVELS[x.stores]) : t('none')}</td>
          <td>${badge(assess(x, h).status)}</td></tr>`).join('')}
    </table></div>` : ''}
  </div>` : ''}
  <div class="card">
    <h3>${t('history')}</h3>
    ${events.length ? `<ul class="timeline">${events.map(e => `<li><span class="muted">${fmtDate(e.date)}</span> ${esc(eventText(e))}${e.data?.notes ? ` — <span class="muted">${esc(e.data.notes)}</span>` : ''}</li>`).join('')}</ul>` : `<div class="muted">${t('no_history')}</div>`}
  </div>
  <div class="card row">
    <span>${t('hive_type')}: <b>${typeName(h)}</b></span><span class="spacer"></span>
    <a class="btn" href="#/hive/${h.id}/type">${t('edit_hive_type')}</a>
  </div>`;
}
function fmtMonth(iso) {
  const c = toCal(iso);
  return `${calMonthName(c.m)} ${fmtNum(c.y)}`;
}

// وزن قاب افزوده/برداشته (۱۶۸) کنار متن رویداد
const eventText = e => eventText0(e) + (e.data?.w != null && /^frame_/.test(e.type) ? ` · ⚖ ${wText(e.data.w)}` : '');
function eventText0(e) {
  const apName = id => Store.data.apiaries.find(a => a.id === id)?.name || '?';
  const hvCode = id => codeText(Store.data.hives.find(h => h.id === id)?.code || '?');
  const d = e.data || {};
  switch (e.type) {
    case 'hive_create': return t('ev_hive_create', { to: apName(d.to) }) + (d.frames ? ` — ${t('frames_summary', { n: fmtNum(d.frames) })}` : '');
    case 'hive_move': return t('ev_hive_move', { from: apName(d.from), to: apName(d.to) });
    case 'hive_migrate': return t('ev_hive_migrate', { from: apName(d.from), to: apName(d.to) });
    case 'hive_place': return t('ev_hive_place', { p: t('hive_place', { r: fmtNum(d.row), p: fmtNum(d.pos) }) });
    case 'migrate_out': return t('ev_migrate_out', { n: fmtNum(d.n), to: apName(d.to) });
    case 'migrate_in': return t('ev_migrate_in', { n: fmtNum(d.n), from: apName(d.from) });
    case 'frame_add': return t('ev_frame_add', { b: fmtNum(d.box), s: fmtNum(d.slot) });
    case 'frame_move': return t('ev_frame_move', { b: fmtNum(d.box), s: fmtNum(d.slot) });
    case 'frame_move_out': return t('ev_frame_move_out', { c: hvCode(d.to) });
    case 'frame_move_in': return t('ev_frame_move_in', { c: hvCode(d.from) });
    case 'frame_retire': return t('ev_frame_retire', { r: t(RETIRE_REASONS[d.reason] || 'rr_other') });
    case 'change': return (d.entity === 'frame' ? t('ch_frame_prefix', { b: fmtNum(d.box), s: fmtNum(d.slot) }) + ' ' : '') + d.changes.map(c => c.text).join(LANG === 'fa' ? '؛ ' : '; ');
    case 'visit': return t('ev_visit', { n: fmtNum(d.frames || 0) });
    case 'case_open': return t('ev_case_open', { s: t('sign2_' + d.sign) });
    case 'treatment': return t('ev_treatment', { s: t('sign2_' + d.sign), p: d.product }) + (d.withdrawalEnd ? ' · ' + t('withdrawal_until', { d: fmtDate(d.withdrawalEnd) }) : '');
    case 'qc_cause': return t('ev_qc_cause', { c: t('qcc_' + d.cause) });
    case 'status': return t('ev_status', { l: t('lv_' + d.level) }) + (d.reason ? ' · ' + t(d.reason) : d.source === 'uneval' ? ' · ' + t('st_uneval') : '');
    case 'varroa_test': return t('ev_varroa_test', { m: t('vr_m_' + d.method), n: fmtNum(d.mites) });
    case 'task_done': return t('ev_task_done', { t: d.title });
    case 'task_skipped': return t('ev_task_skipped', { t: d.title }) + (d.reason ? ' — ' + d.reason : '');
    case 'frame_store': return t('ev_frame_store', { b: fmtNum(d.box), s: fmtNum(d.slot) });
    case 'frame_unstore': return t('ev_frame_unstore', { b: fmtNum(d.box), s: fmtNum(d.slot) });
    case 'weigh': return t('ev_weigh', { w: wText(d.total) });
    case 'queen_emerged': return t('ev_queen_emerged');
    case 'queen_introduced': return t('ev_queen_introduced');
    case 'photo_removed': return t('ev_photo_removed', { b: fmtNum(d.box), s: fmtNum(d.slot), k: t(d.side === 'A' ? 'side_a' : 'side_b') });
    default: return e.type;
  }
}

// نمای بالای یک طبقه در صفحهٔ کندو: لمس جایگاه، صفحهٔ آن قاب را باز می‌کند
function topView(h, box, extra = {}) {
  const b = boxesOf(h)[box - 1];
  // رنگ قاب‌های دارای مشکل در آخرین بازرسی همان قاب (۲۶۳ الف)
  const present = new Map(Store.framesOf(h.id).filter(f => f.box === box).map(f => [f.slot, { ...(extra.decorate ? extra.decorate(f) : f), alert: frameAlert(f.id)?.level || null }]));
  return `<div class="box-view" data-hive="${h.id}" data-box="${box}">
    <div class="row"><div class="section-title">${esc(boxTitle(box, b))}</div><span class="spacer"></span>${frameCountBadge(present.size, b.slots)}</div>
    ${topViewSvg({ layout: b.layout, slots: b.slots, present, boxNo: box, half: b.kind === 'half', excluder: b.excluder })}
    ${sideALegend(b.layout)}
  </div>`;
}

function bindHive() {
  document.querySelectorAll('.box-view[data-hive]').forEach(bv => {
    const go = s => {
      const hiveId = bv.dataset.hive, box = +bv.dataset.box;
      const f = Store.framesOf(hiveId).find(x => x.box === box && x.slot === s);
      location.hash = f ? '#/frame/' + f.id : `#/frame/new/${hiveId}/${box}/${s}`;
    };
    bv.querySelectorAll('.slot').forEach(g => {
      g.addEventListener('click', () => go(+g.dataset.slot));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(+g.dataset.slot); } });
    });
  });
  document.querySelectorAll('img.zoomable').forEach(img => img.onclick = () => img.src && openLightbox(img.src));
  document.querySelectorAll('tr.clickable').forEach(tr => tr.onclick = () => location.hash = tr.dataset.href);
  bindBoxPairs(null);
}

// --- قاب
function viewFrame(id, newArgs) {
  let f, h;
  if (newArgs) {
    h = Store.get('hives', newArgs.hiveId);
    if (!h) return notFound();
    f = { hiveId: h.id, box: newArgs.box, slot: newArgs.slot, kind: 'foundation', isNew: true }; // خانهٔ خالی ← قاب موم‌دار، مگر نوعش عوض شود (۲۶۷)
  } else {
    f = Store.get('frames', id); h = f && Store.get('hives', f.hiveId);
    if (!f || !h || f.status === 'retired') return notFound();
  }
  const fb = hasFoulbrood(h);
  const sameAp = Store.live('hives').filter(x => x.status === 'active' && x.id !== h.id);
  const events = f.isNew ? [] : Store.eventsOf(h.id).filter(e => e.data?.frameId === f.id);
  return `
  ${hiveStatusLine(h)}
  <h2>${frameTitle(f)}</h2>
  ${f.isNew ? `<div class="muted" style="margin-bottom:8px">${t('empty_slot')}</div>` : ''}
  <form id="frameForm" class="card" novalidate>
    <div class="grid">
      <div><label for="f_label">${t('frame_label')}</label><input id="f_label" name="label" value="${esc(f.label)}"><div class="hint">${t('frame_label_hint')}</div></div>
      <div><label for="f_kind">${t('frame_kind')}</label><select id="f_kind" name="kind">${opts(FRAME_KINDS, f.kind)}</select></div>
      ${h.frameIds ? `<div><label for="f_code">${t('fcode')}</label><input id="f_code" inputmode="numeric" maxlength="8" dir="ltr" value="${esc(f.code || '')}"><div class="hint">${t('fcode_hint')}</div></div>` : ''}
    </div>
    <div id="f_err" class="alert crit" hidden></div>
    ${f.addedAt ? `<div class="muted">${t('added_on')}: ${fmtDate(f.addedAt)}</div>` : ''}
    <div class="row form-actions"><button class="primary" type="submit">${f.isNew ? t('add_frame') : t('save')}</button><a class="btn" href="#/hive/${h.id}">${t('cancel')}</a></div>
  </form>
  ${f.isNew ? '' : `
  <div class="card">
    <h3>${t('move_frame')}</h3>
    ${fb ? `<div class="alert crit">${t('fb_block')}</div>` : ''}
    <div class="hint">${t('fm_hint')}</div>
    <div class="row"><a class="btn primary" href="#/fmove/${f.id}">⇄ ${t('move_frame')}</a>${fb ? '' : `<button type="button" id="f_store">📦 ${t('fm_store')}</button>`}</div>
  </div>
  <div class="card">
    <h3>${t('retire_frame')}</h3>
    ${fb ? `<div class="alert warn">${t('fb_destroy')}</div>` : ''}
    <form id="frameRetire" class="grid" novalidate>
      <div><label for="fr_reason">${t('retire_reason')}</label><select id="fr_reason">${opts(RETIRE_REASONS, fb ? 'disease' : 'damaged')}</select></div>
      <div><label for="fr_note">${t('retire_note')}</label><input id="fr_note"></div>
      <div class="end"><button type="submit" class="danger">${t('retire_frame')}</button></div>
    </form>
  </div>
  ${events.length ? `<div class="card"><h3>${t('history')}</h3><ul class="timeline">${events.map(e => `<li><span class="muted">${fmtDate(e.date)}</span> ${esc(eventText(e))}</li>`).join('')}</ul></div>` : ''}`}`;
}

function bindFrame(id, newArgs) {
  $('#frameForm').onsubmit = e => {
    e.preventDefault();
    const label = $('#f_label').value.trim(), kind = $('#f_kind').value;
    const code = $('#f_code') ? toAsciiDigits($('#f_code').value) || null : undefined;
    const cErr = code ? frameCodeError(code, id) : null;
    if (cErr) { $('#f_err').textContent = cErr; $('#f_err').hidden = false; return; }
    if (newArgs) {
      const f = Store.upsert('frames', { hiveId: newArgs.hiveId, box: newArgs.box, slot: newArgs.slot, label, kind, status: 'active', addedAt: todayISO(), ...(code !== undefined ? { code } : {}) });
      Store.logEvent('frame_add', f.hiveId, { frameId: f.id, box: f.box, slot: f.slot });
      toast(t('saved')); location.hash = '#/hive/' + f.hiveId;
    } else {
      const old = Store.get('frames', id);
      logChanges(old.hiveId, 'frame', old, { label, kind, ...(code !== undefined ? { code } : {}) }, ['label', 'kind', ...(code !== undefined ? ['code'] : [])], { frameId: id });
      const ev = Store.live('events').filter(e => e.data?.frameId === id && e.type === 'change').pop();
      if (ev) Store.upsert('events', { id: ev.id, data: { ...ev.data, box: old.box, slot: old.slot } });
      const f = Store.upsert('frames', { id, label, kind, ...(code !== undefined ? { code } : {}) });
      toast(t('saved')); location.hash = '#/hive/' + f.hiveId;
    }
  };
  $('#f_store')?.addEventListener('click', async () => {
    if (!await ask(t('fm_store_q'))) return;
    const f = Store.get('frames', id); storeFrame(id); toast(t('saved')); location.hash = '#/hive/' + f.hiveId;
  });
  const mv = $('#frameMove');
  if (mv) mv.onsubmit = e => {
    e.preventDefault();
    const f = Store.get('frames', id), from = Store.get('hives', f.hiveId);
    const to = Store.get('hives', $('#fm_hive').value);
    const box = parseInt($('#fm_box').value, 10), slot = parseInt($('#fm_slot').value, 10);
    if (hasFoulbrood(from)) { toast(t('fb_block')); return; } // اولویت ۱: جلوگیری از انتقال بیماری
    if (!(box >= 1 && box <= boxesOf(to).length && slot >= 1 && slot <= slotsOf(to, box))) { toast(t('slot_range')); return; }
    if (Store.framesOf(to.id).some(x => x.id !== id && x.box === box && x.slot === slot)) { toast(t('slot_taken')); return; }
    Store.upsert('frames', { id, hiveId: to.id, box, slot });
    if (to.id === from.id) Store.logEvent('frame_move', from.id, { frameId: id, box, slot });
    else {
      Store.logEvent('frame_move_out', from.id, { frameId: id, to: to.id });
      Store.logEvent('frame_move_in', to.id, { frameId: id, from: from.id, box, slot });
    }
    toast(t('frame_moved')); location.hash = '#/hive/' + to.id;
  };
  const rt = $('#frameRetire');
  if (rt) rt.onsubmit = async e => {
    e.preventDefault();
    if (!await ask(t('retire_frame') + '?')) return;
    const f = Store.get('frames', id);
    const reason = $('#fr_reason').value, notes = $('#fr_note').value.trim();
    Store.upsert('frames', { id, status: 'retired', retiredReason: reason, retiredNote: notes, retiredAt: todayISO() });
    Store.logEvent('frame_retire', f.hiveId, { frameId: id, reason, notes, box: f.box, slot: f.slot });
    toast(t('frame_retired')); location.hash = '#/hive/' + f.hiveId;
  };
}

// --- جابه‌جایی (کوچ) کندو
function viewHiveMove(id) {
  const h = Store.get('hives', id);
  if (!h) return notFound();
  const aps = Store.apiaries().filter(a => a.id !== h.apiaryId);
  if (!aps.length) return `<div class="card empty">${t('no_apiaries')}<br><br><a class="btn primary" href="#/apiary/new">${t('new_apiary')}</a></div>`;
  const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return `
  ${hiveStatusLine(h)}
  <h2>${t('move_title', { c: codeText(h.code) })}</h2>
  ${hasFoulbrood(h) ? `<div class="alert crit">${t('mv_block_fb', { l: hiveLabel(h) })}</div>` : healthWarn(h) ? `<div class="alert warn">${t('mv_health_warn', { l: hiveLabel(h) }).split('\n')[0]}</div>` : ''}
  <form id="moveForm" class="card" novalidate>
    <div class="grid">
      <div><label for="mv_ap">${t('move_to')}</label><select id="mv_ap">${aps.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
      <div><label for="mv_row">${t('hive_row')}</label><input id="mv_row" type="number" min="1" placeholder="${t('unplaced')}"></div>
      <div><label for="mv_pos">${t('hive_pos')}</label><input id="mv_pos" type="number" min="1" placeholder="${t('unplaced')}"></div>
      <div><label>${t('move_date')}</label>${dateField('mv_date', todayISO(), { past: 2 })}</div>
      <div><label for="mv_time">${t('mv_time')}</label><input id="mv_time" type="time" value="${hm}" dir="ltr"></div>
    </div>
    <div class="hint">${t('mv_place_optional')}</div>
    <div class="alert info">${t('mv_after', { h: fmtNum(MOVE_REST_HOURS) })}</div>
    <label for="mv_notes">${t('notes')}</label><textarea id="mv_notes"></textarea>
    <div id="mv_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/hive/${h.id}">${t('cancel')}</a></div>
  </form>`;
}
function bindHiveMove(id) {
  $('#moveForm').onsubmit = async e => {
    e.preventDefault();
    const h = Store.get('hives', id), to = Store.get('apiaries', $('#mv_ap').value);
    const rv = $('#mv_row').value.trim(), pv = $('#mv_pos').value.trim();
    const err = m => { const el = $('#mv_err'); el.textContent = m; el.hidden = false; };
    let row = null, pos = null;
    if (rv || pv) { // جایگاه اختیاری است؛ خالی = «بدون جایگاه» (۱۷۳)
      row = parseInt(toAsciiDigits(rv), 10); pos = parseInt(toAsciiDigits(pv), 10);
      if (!(row >= 1 && row <= to.rows)) return err(t('err_row_range', { n: fmtNum(to.rows) }));
      if (!(pos >= 1)) return err(t('hive_pos'));
      if (Store.hivesOf(to.id).some(x => x.row === row && x.pos === pos && x.status === 'active')) return err(t('err_place_dup'));
    }
    const block = moveBlockers([h], to); if (block) return err(block.msg);
    if (!await moveHealthOk([h])) return;
    const date = $('#mv_date').value || todayISO(), at = new Date(`${date}T${$('#mv_time').value || '12:00'}`).toISOString();
    moveHive(h, to, { at, date, row, pos, notes: $('#mv_notes').value.trim() });
    toast(t('moved')); location.hash = '#/hive/' + id;
  };
}

// --- بازدید (فرم موقت تا مرحلهٔ ۲)
function viewInspectForm(hiveId, inspectionId) {
  const x = inspectionId ? Store.get('inspections', inspectionId) : null;
  if (inspectionId && !x) return notFound();
  const hives = Store.live('hives').filter(h => h.status === 'active' || h.id === (x?.hiveId || hiveId));
  if (!hives.length) return `<div class="card empty">${t(Store.apiaries().length ? 'no_hives' : 'need_apiary')}<br><br><a class="btn primary" href="${Store.apiaries().length ? '#/hive/new/' + Store.apiaries()[0].id : '#/apiary/new'}">${t(Store.apiaries().length ? 'first_hive' : 'first_apiary')}</a></div>`;
  const v = x || { date: todayISO(), queenCells: 'none', stores: 'medium', pollen: 'medium', temperament: 'normal', signs: {}, hiveId };
  const radios = (name, map, cur) => `<div class="checks">${Object.keys(map).map(k =>
    `<label><input type="radio" name="${name}" value="${k}" ${k === cur ? 'checked' : ''}> ${t(map[k])}</label>`).join('')}</div>`;
  const check = (name, label, on) => `<label><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${label}</label>`;
  const groups = Store.apiaries().map(ap => {
    const hs = hives.filter(h => h.apiaryId === ap.id).sort((a, b) => (a.row - b.row) || (a.pos - b.pos));
    return hs.length ? `<optgroup label="${esc(ap.name)}">${hs.map(h => `<option value="${h.id}" ${h.id === v.hiveId ? 'selected' : ''}>${esc(hiveLabel(h))} (${placePlain(h)})</option>`).join('')}</optgroup>` : '';
  }).join('');
  return `
  <h2>${x ? t('edit_inspection') : t('record_inspection')}</h2>
  <div class="hint" style="margin-bottom:10px">${t('insp_temp_note')}</div>
  <form id="inspForm" class="card" novalidate>
    <div class="grid" style="margin-bottom:12px">
      <div><label for="i_hive">${t('hive')} *</label><select id="i_hive" name="hiveId" required>${groups}</select></div>
      <div><label>${t('date')}</label>${dateField('i_date', v.date, { past: 3 })}</div>
      <div><label for="i_temp">${t('temp')}</label><input id="i_temp" type="number" name="temp" value="${esc(v.temp)}"></div>
    </div>
    <fieldset><legend>${t('queen_brood')}</legend>
      <div class="checks">${check('queenSeen', t('queen_seen'), v.queenSeen)}${check('eggs', t('eggs'), v.eggs)}${check('larvae', t('larvae'), v.larvae)}${check('cappedBrood', t('capped_brood'), v.cappedBrood)}</div>
      <div class="section-title">${t('queen_cells')}</div>${radios('queenCells', QUEEN_CELLS, v.queenCells)}
    </fieldset>
    <fieldset><legend>${t('pop_stores')}</legend>
      <div class="grid">
        <div><label for="i_bees">${t('bee_frames')}</label><input id="i_bees" type="number" name="beeFrames" min="0" max="40" value="${esc(v.beeFrames)}"></div>
        <div><label for="i_brood">${t('brood_frames')}</label><input id="i_brood" type="number" name="broodFrames" min="0" max="30" value="${esc(v.broodFrames)}"></div>
      </div>
      <div class="section-title">${t('honey_stores')}</div>${radios('stores', LEVELS, v.stores)}
      <div class="section-title">${t('pollen_stores')}</div>${radios('pollen', LEVELS, v.pollen)}
      <div class="section-title">${t('temperament')}</div>${radios('temperament', TEMPER, v.temperament)}
    </fieldset>
    <fieldset><legend>${t('pests')}</legend>
      <div class="checks">${SIGNS.map(k => check('sign_' + k, t('sign_' + k), v.signs?.[k])).join('')}</div>
      <div class="grid" style="margin-top:10px"><div><label for="i_mites">${t('mite_count')}</label><input id="i_mites" type="number" name="miteCount" min="0" value="${esc(v.miteCount)}"></div></div>
    </fieldset>
    <label for="i_actions">${t('actions')}</label><textarea id="i_actions" name="actions" placeholder="${t('actions_ph')}">${esc(v.actions)}</textarea>
    <label for="i_notes" style="margin-top:8px">${t('notes')}</label><textarea id="i_notes" name="notes">${esc(v.notes)}</textarea>
    <div class="row form-actions">
      <button class="primary" type="submit">${t('save_assess')}</button>
      <a class="btn" href="${x ? '#/inspection/' + x.id : (hiveId ? '#/hive/' + hiveId : '#/')}">${t('cancel')}</a>
      <span class="spacer"></span>
      ${x ? `<button type="button" class="danger" id="delInsp">${t('delete')}</button>` : ''}
    </div>
  </form>`;
}

function bindInspectForm(inspectionId) {
  $('#inspForm').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rec = {
      hiveId: fd.get('hiveId'), date: $('#i_date').value || todayISO(), temp: fd.get('temp'),
      queenSeen: fd.has('queenSeen'), eggs: fd.has('eggs'), larvae: fd.has('larvae'), cappedBrood: fd.has('cappedBrood'),
      queenCells: fd.get('queenCells'), beeFrames: fd.get('beeFrames'), broodFrames: fd.get('broodFrames'),
      stores: fd.get('stores'), pollen: fd.get('pollen'), temperament: fd.get('temperament'),
      miteCount: fd.get('miteCount'), actions: fd.get('actions'), notes: fd.get('notes'),
      signs: Object.fromEntries(SIGNS.map(k => [k, fd.has('sign_' + k)])),
    };
    if (inspectionId) rec.id = inspectionId;
    const saved = Store.upsert('inspections', rec);
    toast(t('saved'));
    location.hash = '#/inspection/' + saved.id;
  };
  const del = $('#delInsp');
  if (del) del.onclick = async () => {
    if (!await ask(t('delete_insp_q'))) return;
    const x = Store.get('inspections', inspectionId);
    Store.remove('inspections', inspectionId);
    toast(t('deleted')); location.hash = '#/hive/' + x.hiveId;
  };
}

function viewInspection(id) {
  const x = Store.get('inspections', id);
  const h = x && Store.get('hives', x.hiveId);
  if (!x || !h) return notFound();
  const a = assess(x, h);
  const signs = SIGNS.filter(k => x.signs?.[k]).map(k => t('sign_' + k));
  return `
  <div class="crumbs"><a href="#/hive/${h.id}">${esc(hiveLabel(h))}</a></div>
  <div class="row head-row">
    <h2>${t('inspection_title', { c: codeText(h.code), d: fmtDate(x.date) })}</h2>
    <span class="spacer"></span>
    <a class="btn" href="#/inspection/${x.id}/edit">${t('edit')}</a>
  </div>
  <div class="card">
    <div class="row"><h3>${t('assessment')}</h3><span class="spacer"></span>${badge(a.status)}</div>
    ${assessmentBlock(a)}
  </div>
  <div class="card"><dl class="kv">
    <dt>${t('queen')}</dt><dd>${x.queenSeen ? t('seen') : t('not_seen')}</dd>
    <dt>${t('brood')}</dt><dd>${[x.eggs && t('egg'), x.larvae && t('larva'), x.cappedBrood && t('capped')].filter(Boolean).join('، ') || t('not_seen')}</dd>
    <dt>${t('queen_cells')}</dt><dd>${t(QUEEN_CELLS[x.queenCells])}</dd>
    <dt>${t('bees_brood_frames')}</dt><dd>${fmtNum(x.beeFrames)} / ${fmtNum(x.broodFrames)}</dd>
    <dt>${t('stores_pollen')}</dt><dd>${t(LEVELS[x.stores])} / ${t(LEVELS[x.pollen])}</dd>
    <dt>${t('temperament')}</dt><dd>${t(TEMPER[x.temperament])}</dd>
    ${x.temp ? `<dt>${t('air_temp')}</dt><dd>${fmtNum(x.temp)}°</dd>` : ''}
    <dt>${t('pests')}</dt><dd>${signs.length ? signs.map(esc).join('، ') : t('pests_none')}${x.miteCount ? ` · ${t('mites_in_300', { n: fmtNum(x.miteCount) })}` : ''}</dd>
    ${x.actions ? `<dt>${t('actions')}</dt><dd>${esc(x.actions)}</dd>` : ''}
    ${x.notes ? `<dt>${t('notes')}</dt><dd>${esc(x.notes)}</dd>` : ''}
  </dl></div>`;
}

// --- پشتیبان
function viewBackup() {
  return `
  <h2>💾 ${t('backup')}</h2>
  ${Backup.card()}
  <div class="card">
    <h3>${t('export_text')}</h3>
    <p class="hint">${t('export_text_hint')}</p>
    <div class="row">
      <select id="csvTable" style="width:auto">${Object.keys(CSV_TABLES).map(k => `<option value="${k}">${t('tbl_' + k)}</option>`).join('')}</select>
      <button id="csvBtn">${t('export_csv')}</button>
      <button id="txtBtn">${t('export_history')}</button>
    </div>
  </div>`;
}

// خروجی جدولی (CSV، قابل باز شدن در اکسل) و گزارش متنی سابقه برای خود زنبوردار
const CSV_TABLES = {
  apiaries: () => Store.apiaries().map(a => ({ [t('apiary_name')]: a.name, [t('apiary_rows')]: a.rows, [t('lat')]: a.lat, [t('lng')]: a.lng, [t('timezone')]: a.timezone,
    [t('country')]: a.region?.country?.v, [t('province')]: a.region?.province?.v, [t('city')]: a.region?.city?.v, [t('elevation')]: a.region?.elevation?.v,
    [t('hemisphere')]: a.region?.hemisphere?.v ? t('hemi_' + a.region.hemisphere.v) : '', [t('climate')]: a.region?.climate?.v ? t(CLIMATES[a.region.climate.v]) : '', [t('notes')]: a.notes })),
  hives: () => Store.live('hives').map(h => ({ [t('apiary')]: Store.get('apiaries', h.apiaryId)?.name, [t('hive_code')]: h.code, [t('hive_row')]: h.row, [t('hive_pos')]: h.pos,
    [t('hive_name')]: h.name, [t('status')]: t(HIVE_STATUS[h.status] || 'none'), [t('level')]: t('lv_' + levelOf(h)), [t('hive_type')]: typeName(h),
    [t('frames_base')]: h.framesPerBox, [t('boxes_title')]: boxesOf(h).map((b, i) => boxTitle(i + 1, b)).join(' | '), [t('frames')]: Store.framesOf(h.id).length,
    [t('queen_born')]: h.queenBorn ? fmtMonth(h.queenBorn) : '', [t('queen_age')]: queenAgeText(h), [t('queen_breed')]: h.queenBreed, [t('queen_mark')]: h.queenMark,
    [t('origin')]: h.origin, [t('start_date')]: h.startDate ? fmtDate(h.startDate) : '', [t('notes')]: h.notes })),
  frames: () => Store.live('frames').map(f => { const h = Store.get('hives', f.hiveId); return { [t('apiary')]: Store.get('apiaries', h?.apiaryId)?.name, [t('hive_code')]: h?.code,
    [t('target_box')]: f.box, [t('target_slot')]: f.slot, [t('frame_label')]: f.label, [t('frame_kind')]: t(FRAME_KINDS[f.kind] || 'none'),
    [t('status')]: f.status === 'retired' ? t('rr_' + (f.retiredReason || 'other')) : t('st_active'), [t('added_on')]: f.addedAt ? fmtDate(f.addedAt) : '' }; }),
  frameChecks: () => Store.live('frameChecks').map(c => { const h = Store.get('hives', c.hiveId), v = Store.get('visits', c.visitId); return {
    [t('date')]: v ? fmtDate(v.date) : '', [t('apiary')]: Store.get('apiaries', h?.apiaryId)?.name, [t('hive_code')]: h?.code, [t('target_box')]: c.box, [t('target_slot')]: c.slot,
    [t('side_a')]: t(c.photoA ? 'photo_ok' : 'photo_missing'), [t('side_b')]: t(c.photoB ? 'photo_ok' : 'photo_missing'), [t('voice_note')]: audiosOf(c).length ? fmtNum(audiosOf(c).length) : '',
    ...Object.fromEntries(QUICK_FLAGS.map(k => [t('qf_' + k), c.flags?.[k] ? t('yes_has') : ''])), [t('notes')]: c.note }; }),
  visits: () => Store.live('visits').map(v => ({ [t('date')]: fmtDate(v.date), [t('apiary')]: Store.get('apiaries', v.apiaryId)?.name, [t('visit_hives')]: v.hiveIds.length,
    [t('frames_checked_col')]: checksOf(v.id).length, [t('wx_temp')]: v.weather?.temp, [t('wx_rh')]: v.weather?.rh, [t('wx_pressure')]: v.weather?.pressure,
    [t('wx_wind')]: v.weather?.wind, [t('wx_cloud')]: v.weather?.cloud, [t('wx_uv')]: v.weather?.uv, [t('wx_dust')]: v.weather?.air?.dust, [t('wx_aqi')]: v.weather?.air?.us_aqi,
    [t('wx_high_pollution')]: (v.weather?.high || []).map(p => `${t('pol_' + p.pollutant)} ${p.value}`).join(' | '), [t('notes')]: v.notes })),
  history: () => Store.live('events').sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt)).map(e => {
    const h = e.hiveId && Store.data.hives.find(x => x.id === e.hiveId);
    return { [t('date')]: fmtDate(e.date), [t('apiary')]: Store.data.apiaries.find(a => a.id === (h?.apiaryId || e.apiaryId))?.name, [t('hive_code')]: h?.code || '', [t('history')]: eventText(e) };
  }),
};
function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const head = c => c.replace(/\s*\*$/, '');
  const cell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [cols.map(c => cell(head(c))).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
}
function downloadText(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function historyReport() {
  const lines = [`${t('app_name')} — ${t('export_history')} — ${fmtDate(todayISO())}`, ''];
  Store.apiaries().forEach(ap => {
    lines.push(`■ ${ap.name}`);
    Store.apiaryEvents(ap.id).slice().reverse().forEach(e => lines.push(`  ${fmtDate(e.date)} — ${eventText(e)}`));
    Store.hivesOf(ap.id).forEach(h => {
      lines.push(`  ▸ ${hiveLabel(h)} (${placePlain(h)})`);
      Store.eventsOf(h.id).slice().reverse().forEach(e => lines.push(`      ${fmtDate(e.date)} — ${eventText(e)}`));
    });
    lines.push('');
  });
  return '\ufeff' + lines.join('\r\n');
}

function bindBackup() {
  $('#csvBtn').onclick = () => { const k = $('#csvTable').value; downloadText(`zanbooryar-${k}-${todayISO()}.csv`, toCSV(CSV_TABLES[k]()), 'text/csv;charset=utf-8'); };
  $('#txtBtn').onclick = () => downloadText(`zanbooryar-history-${todayISO()}.txt`, historyReport(), 'text/plain;charset=utf-8');
  Backup.bind();
}

// --- تنظیمات
function viewSettings() {
  const langs = Object.keys(LANGS).filter(l => I18N[l]);
  const iran = Geo.iranContext();
  return `
  <h2>${t('settings')}</h2>
  <div class="card" id="support"><h3>✉ ${t('support_title')}</h3><div class="hint">${t('support_hint')}</div>
    <div class="row support-row"><b dir="ltr" class="support-mail">${SUPPORT_EMAIL}</b>
      <button type="button" class="small" id="supCopy">📋 ${t('copy')}</button>
      <a class="btn small" href="mailto:${SUPPORT_EMAIL}" target="_blank" rel="noopener">✉ ${t('support_send')}</a></div></div>
  <form id="setForm" class="card" novalidate>
    <div class="grid">
      <div><label for="s_lang">${t('language')}</label><select id="s_lang">
        <option value="auto" ${Settings.v.lang === 'auto' ? 'selected' : ''}>${t('lang_auto', { l: I18N[deviceLang()]._name })}</option>
        ${langs.map(l => `<option value="${l}" ${Settings.v.lang === l ? 'selected' : ''}>${I18N[l]._name}${I18N[l]._machine ? ' — ' + t('lang_machine') : ''}</option>`).join('')}</select>
        ${I18N[LANG]._machine ? `<div class="hint">${t('lang_machine_hint')}</div>` : ''}</div>
      <div><label for="s_cal">${t('calendar')}</label><select id="s_cal" class="fit">
        <option value="auto" ${!CALENDARS.includes(Settings.v.calendar) ? 'selected' : ''}>${t('cal_auto', { c: t('cal_' + (LANGS[LANG]?.cal || 'gregory').replace('-umalqura', '')) })}</option>
        ${CALENDARS.map(c => `<option value="${c}" ${Settings.v.calendar === c ? 'selected' : ''}>${t('cal_' + c.replace('-umalqura', ''))}</option>`).join('')}</select></div>
      ${iran ? `<div><label for="s_map">${t('map_provider')}</label><select id="s_map">
        <option value="osm">${t('mp_osm')}</option>
        <option value="neshan" ${Settings.v.mapProvider === 'neshan' ? 'selected' : ''}>${t('mp_neshan')}</option></select></div>` : ''}
      <div><label for="s_wu">${t('weight_unit')}</label><select id="s_wu" class="fit">${['kg', 'lb'].map(u => `<option value="${u}" ${wUnit() === u ? 'selected' : ''}>${t('unit_' + u + '_long')}</option>`).join('')}</select></div>
    </div>
    <div id="neshanBox" ${iran && Settings.v.mapProvider === 'neshan' ? '' : 'hidden'}>
      <label for="s_nkey">${t('neshan_key')}</label><input id="s_nkey" dir="ltr" value="${esc(Settings.v.neshanKey)}" autocomplete="off">
      <div class="hint">${t('neshan_key_hint')}</div>
    </div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div>
    <p class="hint">${t('install_hint')}</p>
  </form>
  <a class="card link-card" href="#/profile"><b>👤 ${t('profile')}</b><div class="muted">${t('pf_card_hint')}</div></a>`;
}
function bindSettings() {
  $('#s_map')?.addEventListener('change', () => { $('#neshanBox').hidden = $('#s_map').value !== 'neshan'; });
  $('#supCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(SUPPORT_EMAIL); toast(t('copied')); }
    catch { const r = document.createRange(); r.selectNodeContents($('.support-mail')); getSelection().removeAllRanges(); getSelection().addRange(r); toast(t('copy_manual')); }
  };
  $('#setForm').onsubmit = e => {
    e.preventDefault();
    Settings.v.lang = $('#s_lang').value;
    Settings.v.calendar = $('#s_cal').value;
    Settings.v.mapProvider = $('#s_map')?.value || 'osm';
    Settings.v.neshanKey = $('#s_nkey').value.trim();
    Settings.v.weightUnit = $('#s_wu').value;
    Settings.save(); applyLang(); renderChrome(); toast(t('saved')); route();
  };
}

function notFound() { return `<div class="card empty">${t('not_found')} <a href="#/">${t('back')}</a></div>`; }

// ---------- مسیریابی ----------
// ارتفاع سربرگ برای نوارهای چسبان زیر آن
function setHeaderVar() { const h = document.querySelector('header'); if (h) document.documentElement.style.setProperty('--hdr', h.offsetHeight + 'px'); }
window.addEventListener('resize', setHeaderVar);
function renderChrome() {
  $('#brandName').textContent = t('app_name');
  // نمادهای خطی زنبوریار (۲۷۱ الف)
  const svg = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const NAV_ICONS = {
    home: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>'),
    community: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.2" cy="9" r="2.5"/><path d="M16.5 14.2c2.6.4 4.5 2.6 4.5 5.3"/>'),
    plan: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="m8.8 15 2.1 2.1 4.3-4.2"/>'),
    apiaries: svg('<path d="M3.5 8.5 12 4l8.5 4.5"/><rect x="5" y="8.5" width="14" height="5.5" rx="1"/><rect x="5" y="14" width="14" height="6" rx="1"/><path d="M10 20h4"/>'),
    visits: svg('<path d="M2.5 4.5h13"/><path d="M4.5 4.5V18h9"/><path d="M13.5 4.5v5"/><path d="m7.5 8 1.5-.9 1.5.9v1.8l-1.5.9-1.5-.9z"/><circle cx="16" cy="14.5" r="3.5"/><path d="m18.6 17.1 2.9 2.9"/>'),
    backup: svg('<path d="M7 18.5a4.2 4.2 0 0 1-.7-8.3A6 6 0 0 1 17.8 9a4.5 4.5 0 0 1-.3 9.5z"/><path d="M12 16v-6"/><path d="M9.5 12.5 12 10l2.5 2.5"/>'),
    settings: svg('<path d="M4 7h9"/><path d="M18 7h2"/><circle cx="15.5" cy="7" r="2.3"/><path d="M4 17h3"/><path d="M12 17h8"/><circle cx="9.5" cy="17" r="2.3"/><path d="M4 12h16"/>'),
  };
  document.querySelectorAll('nav a').forEach(a => { a.innerHTML = `<span class="ni" aria-hidden="true">${NAV_ICONS[a.dataset.nav] || ''}</span><span class="nl">${esc(t('nav_' + a.dataset.nav))}</span>`; });
  $('#hdrLogoutL').textContent = t('on_logout'); $('#hdrLogout').title = t('on_logout'); $('#hdrLogout').onclick = askLogout;
  updateNet();
}

// پس از هر کار، اگر همان صفحه دوباره ساخته شود، صفحه همان‌جا که بود می‌ماند؛ فقط رفتن به صفحهٔ دیگر به بالای صفحه می‌برد
let routeLastHash = null;
function route() {
  const samePage = location.hash === routeLastHash, keepY = window.scrollY;
  routeLastHash = location.hash;
  const p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const app = $('#app');
  // ورود اجباری (۱۸۳ ب، ۱۸۵ الف): بدون حساب و مشخصات کامل، فقط صفحهٔ ورود
  const gate = authGate();
  document.body.classList.toggle('gated', !!gate);
  $('#hdrLogout').hidden = !Net.s.token;
  if (gate) { app.innerHTML = gate.html; gate.bind(); return; }
  try { recordStatuses(); } catch (e) { console.warn(e); } // سابقهٔ تغییر وضعیت کندوها
  let nav = 'apiaries', bind = null, html;
  if (map) { try { map.remove(); } catch {} map = null; }
  if (p[0] === 'apiary' && p[1] === 'new') { html = viewApiaryForm(); bind = () => bindApiaryForm(); }
  else if (p[0] === 'apiary' && p[2] === 'edit') { html = viewApiaryForm(p[1]); bind = () => bindApiaryForm(p[1]); }
  else if (p[0] === 'apiary' && p[2] === 'migrate') { html = viewMigrate(p[1], p[3]); bind = () => bindMigrate(p[1]); }
  else if (p[0] === 'apiary') { html = viewApiary(p[1]); bind = () => bindApiaryLayout(Store.get('apiaries', p[1])); }
  else if (p[0] === 'hive' && p[1] === 'new') { html = viewHiveForm(null, p[2]); bind = () => bindHiveForm(); }
  else if (p[0] === 'hive' && p[2] === 'edit') { html = viewHiveForm(p[1]); bind = () => bindHiveForm(p[1]); }
  else if (p[0] === 'hive' && p[2] === 'type') { html = viewHiveForm(p[1], null, 'type'); bind = () => bindHiveForm(p[1], 'type'); }
  else if (p[0] === 'hive' && p[2] === 'file') { html = viewHiveFile(p[1]); bind = () => bindHiveFile(p[1]); }
  else if (p[0] === 'plan' && p[1] === 'new') { nav = 'plan'; html = viewPlanNew(); bind = bindPlanNew; }
  else if (p[0] === 'plan') { nav = 'plan'; html = viewPlan(); bind = bindPlan; }
  else if (p[0] === 'reports') { nav = 'home'; html = viewReports(); bind = bindReports; }
  else if (IS_ARTIFACT && (p[0] === 'community' || (p[0] === 'profile' && p[1] === 'delete'))) { nav = p[0] === 'community' ? 'community' : 'settings'; html = `<div class="card"><div class="alert warn">${t('artifact_offline')}</div></div>`; }
  else if (p[0] === 'profile' && p[1] === 'delete') { nav = 'settings'; html = viewDeleteAccount(); bind = bindDeleteAccount; }
  else if (p[0] === 'profile') { nav = 'settings'; html = viewProfile(); bind = bindProfile; }
  else if (p[0] === 'community' && p[1] === 'chat') { nav = 'community'; const u = decodeURIComponent(p[2] || ''); html = viewChat(u); bind = () => bindChat(u); }
  else if (p[0] === 'community' && p[1] === 'share-new') { nav = 'community'; html = viewShareNew(p[2]); bind = () => bindShareNew(p[2]); }
  else if (p[0] === 'community' && p[1] === 'share') { nav = 'community'; html = viewShare(p[2]); bind = () => bindShare(p[2]); }
  else if (p[0] === 'community' && p[1] === 'group-new') { nav = 'community'; html = viewGroupNew(); bind = bindGroupNew; }
  else if (p[0] === 'community' && p[1] === 'groups-find') { nav = 'community'; html = viewGroupsFind(); bind = bindGroupsFind; }
  else if (p[0] === 'community' && p[1] === 'group' && p[3] === 'info') { nav = 'community'; html = viewGroupInfo(p[2]); bind = () => bindGroupInfo(p[2]); }
  else if (p[0] === 'community' && p[1] === 'group') { nav = 'community'; html = viewGroup(p[2]); bind = () => bindGroup(p[2]); }
  else if (p[0] === 'community' && p[1] === 'moderation') { nav = 'community'; html = viewModeration(); bind = bindModeration; }
  else if (p[0] === 'community' && p[1] === 'users') { nav = 'community'; html = viewAdminUsers(); bind = bindAdminUsers; }
  else if (p[0] === 'community') { nav = 'community'; html = viewCommunity(); bind = bindCommunity; }
  else if (p[0] === 'hive' && p[2] === 'codes') { html = viewFrameCodes(p[1]); bind = () => bindFrameCodes(p[1]); }
  else if (p[0] === 'equipment') { nav = 'home'; html = viewEquipment(); bind = bindEquipment; }
  else if (p[0] === 'hive' && p[2] === 'equip') { html = viewHiveEquip(p[1]); bind = () => bindHiveEquip(p[1]); }
  else if (p[0] === 'hive' && p[2] === 'weigh') { html = viewWeigh(p[1]); bind = () => bindWeigh(p[1]); }
  else if (p[0] === 'fmove') { html = viewFrameMove(p[1], p[2]); bind = () => bindFrameMove(p[1]); }
  else if (p[0] === 'store') { nav = 'apiaries'; html = viewFrameStore(); bind = bindFrameStore; }
  else if (p[0] === 'hive' && p[2] === 'move') { html = viewHiveMove(p[1]); bind = () => bindHiveMove(p[1]); }
  else if (p[0] === 'hive') { html = viewHive(p[1]); bind = bindHive; }
  else if (p[0] === 'frame' && p[1] === 'new') { const a = { hiveId: p[2], box: +p[3], slot: +p[4] }; html = viewFrame(null, a); bind = () => bindFrame(null, a); }
  else if (p[0] === 'frame') { html = viewFrame(p[1]); bind = () => bindFrame(p[1]); }
  else if (p[0] === 'visits') { nav = 'visits'; html = viewVisits(); }
  else if (p[0] === 'visit' && p[1] === 'new') { nav = 'visits'; html = viewVisitNew(p[2], p[3]); bind = () => bindVisitNew(p[3]); }
  else if (p[0] === 'visit' && p[2] === 'hive') { nav = 'visits'; html = viewVisitHive(p[1], p[3]); bind = () => bindVisitHive(p[1], p[3]); }
  else if (p[0] === 'visit' && p[2] === 'frame') { nav = 'visits'; html = viewFrameCheck(p[1], p[3]); bind = bindFrameCheck; }
  else if (p[0] === 'visit') { nav = 'visits'; html = viewVisit(p[1]); bind = () => bindVisit(p[1]); }
  else if (p[0] === 'eval') { nav = 'visits'; html = viewEval(p[1], p[2]); bind = bindEval; }
  else if (p[0] === 'case') { html = viewCase(p[1]); bind = () => bindCase(p[1]); }
  else if (p[0] === 'pending') { nav = 'visits'; html = viewPending(); }
  else if (p[0] === 'inspection' && p[2] === 'edit') { html = viewInspectForm(null, p[1]); bind = () => bindInspectForm(p[1]); }
  else if (p[0] === 'inspection') html = viewInspection(p[1]);
  else if (p[0] === 'backup') { nav = 'backup'; html = viewBackup(); bind = bindBackup; }
  else if (p[0] === 'inspect') { location.replace('#/visits'); return; }
  else if (p[0] === 'settings') { nav = 'settings'; html = viewSettings(); bind = bindSettings; }
  else if (p[0] === 'apiaries') html = viewApiaries();
  else { nav = 'home'; html = viewHome(); bind = bindHome; }
  // دکمهٔ بازگشت در صفحه‌هایی که از سرفصل‌ها وارد می‌شوند
  const top = !p.length || (p.length === 1 && ['home', 'plan', 'apiaries', 'visits', 'backup', 'settings'].includes(p[0]));
  app.innerHTML = (top ? '' : `<button type="button" class="back-btn" id="backBtn">${t('back_arrow')}</button>`) + html;
  $('#backBtn')?.addEventListener('click', () => { location.hash = parentRoute(p); });
  bindDateFields(app); setHeaderVar();
  if (bind && app.querySelector('form, #exportBtn, .box-view, tr.clickable, #v_finish, #v_reopen, .wx-card, [data-level-btn], [data-qev], [data-retire], [data-cat], .rp-filters, #homeComm, .plan-sec, #onSearch, #onUrlSave, #shView, #chat, #evStage, #grFound, #giView, #mdList, .ac-tabs, #auList, #apLayout, .hv-done, #dlView, #bkView, #pplCard')) bind();
  document.querySelectorAll('[data-level-btn]').forEach(b => b.onclick = async () => { if (await chooseLevel(b.dataset.levelBtn, b.dataset.visit)) route(); });
  // پایان «بدون ملکه»: بیرون آمدن ملکه از شاخون یا معرفی ملکهٔ جدید (۷۳)
  document.querySelectorAll('[data-qev]').forEach(b => b.onclick = async () => {
    if (!await ask(t('q_confirm_' + b.dataset.qev))) return;
    Store.logEvent(b.dataset.qev, b.dataset.hive, {}); toast(t('saved')); route();
  });
  bindQcCard(); // علت شاخون (۲۵۸)
  hydrateMedia(app);
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
  navBadge(!p[0] || (p[0] === 'community' && !p[1])); // خانه و صفحهٔ زنبورداران: همیشه تازه
  if (samePage) window.scrollTo(0, keepY); else window.scrollTo(0, 0);
}

// پس از به‌روزرسانی آب‌وهوا، صفحه‌های نمایشی (نه فرم‌ها) دوباره رسم می‌شوند تا رنگ وضعیت تازه شود
function refreshIfView() {
  const h = location.hash;
  if (!document.querySelector('#app form') && !/edit|new|frame|type|move|settings|backup/.test(h)) route();
}

// صفحهٔ بالادستی هر مسیر برای دکمهٔ بازگشت
function parentRoute(p) {
  const hv = id => Store.data.hives.find(h => h.id === id), fr = id => Store.data.frames.find(f => f.id === id);
  const [a, b, c, d] = p;
  if (a === 'apiary') return b && b !== 'new' && c ? '#/apiary/' + b : '#/apiaries';
  if (a === 'hive') {
    if (b === 'new') return c ? '#/apiary/' + c : '#/apiaries';
    return c ? '#/hive/' + b : (hv(b) ? '#/apiary/' + hv(b).apiaryId : '#/apiaries');
  }
  if (a === 'frame') return b === 'new' ? '#/hive/' + c : (fr(b) ? '#/hive/' + fr(b).hiveId : '#/');
  if (a === 'visit') {
    if (b === 'new' || !c) return '#/visits';
    if (c === 'hive') return '#/visit/' + b;
    if (c === 'frame') return fr(d) ? `#/visit/${b}/hive/${fr(d).hiveId}` : '#/visit/' + b;
  }
  if (a === 'eval') { const c = Store.data.frameChecks.find(x => x.id === b); return c ? `#/visit/${c.visitId}/frame/${c.frameId}` : '#/visits'; }
  if (a === 'case') { const c = Store.data.healthCases.find(x => x.id === b); return c ? '#/hive/' + c.hiveId : '#/'; }
  if (a === 'pending') return '#/visits';
  if (a === 'store') return '#/apiaries';
  if (a === 'community') return b === 'share-new' ? `#/hive/${c}/file` : b === 'group' && d ? '#/community/group/' + c : b ? '#/community' : '#/';
  if (a === 'reports') return '#/';
  if (a === 'plan') return b ? '#/plan' : '#/';
  if (a === 'profile') return b ? '#/profile' : '#/settings';
  if (a === 'fmove') { const f = fr(b); return c && f ? `#/visit/${c}/frame/${b}` : f?.status === 'stored' ? '#/store' : f ? '#/frame/' + b : '#/'; }
  if (a === 'inspection') {
    const x = Store.data.inspections.find(i => i.id === b);
    return c ? '#/inspection/' + b : (x ? '#/hive/' + x.hiveId : '#/');
  }
  return '#/';
}

function updateNet() {
  const n = $('#net');
  n.textContent = navigator.onLine ? t('online') : t('offline');
  n.classList.toggle('off', !navigator.onLine);
}

Settings.load();
applyLang();
Store.useAccount(Net.s.token && Net.s.me?.id || null);
renderChrome();
window.addEventListener('hashchange', route);
window.addEventListener('online', () => { updateNet(); syncWeather(); });
window.addEventListener('offline', updateNet);
route();
setTimeout(syncWeather, 1500);
setTimeout(() => { if (Net.s.token) Backup.run(); }, 4000); // پشتیبان روزانه (۲۱۹)
setInterval(syncWeather, 15 * 60000); // تا وقتی برنامه باز است، هر ۱۵ دقیقه

// نصب و کار آفلاین (فقط وقتی از آدرس اینترنتی باز شده باشد)
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
