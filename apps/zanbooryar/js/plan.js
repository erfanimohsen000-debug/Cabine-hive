'use strict';
// برنامهٔ کار (نسخهٔ ۵ دور ۴؛ ۷۹ تا ۸۱): کارهای امروز، هفتهٔ جاری و فصل پیش رو.
// ترتیب اولویت (۸۰): ۱) وضعیت کندوها (خودکار) ۲) کارهای خود زنبوردار ۳) پیشنهاد متخصص (فعلاً نیست، ۱۱۱)
// ۴) موارد منتشرشده در زنبوریار (task-catalog.js) که زنبوردار انتخاب می‌کند.
// انجام‌نشده (۸۱): روزانه ← روز بعد، هفتگی ← هفتهٔ بعد، فصلی ← منتقل نمی‌شود و «انجام‌نشده» ثبت می‌شود.
// هیچ کاری اجباری نیست: رد کردن آزاد است و ذکر دلیل اختیاری.

const PLAN_GROUP = { status: 1, user: 2, expert: 3, catalog: 4 };
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
// مرز تقریبی فصل‌ها (اعتدال و انقلاب) در نیم‌کرهٔ شمالی؛ جنوبی ۶ ماه جابه‌جا. [ماه، روز] آغاز هر فصل
const SEASON_START_N = { spring: [3, 20], summer: [6, 21], autumn: [9, 23], winter: [12, 21] };
const planHemi = () => { const ap = Store.apiaries()[0]; const h = ap?.region?.hemisphere?.v || (ap?.lat != null && ap.lat < 0 ? 's' : 'n'); return h; };
function seasonOf(iso, hemi = planHemi()) {
  const md = +iso.slice(5, 7) * 100 + +iso.slice(8, 10);
  const startMd = s => SEASON_START_N[s][0] * 100 + SEASON_START_N[s][1];
  let n = 'winter';
  for (const s of ['spring', 'summer', 'autumn', 'winter']) if (md >= startMd(s)) n = s;
  if (md < startMd('spring')) n = 'winter';
  return hemi === 's' ? SEASONS[(SEASONS.indexOf(n) + 2) % 4] : n;
}
// بازهٔ فصل بعد: [آغاز، پایان] به ISO
function nextSeason(today = todayISO(), hemi = planHemi()) {
  const cur = seasonOf(today, hemi), nxt = SEASONS[(SEASONS.indexOf(cur) + 1) % 4];
  const nameN = hemi === 's' ? SEASONS[(SEASONS.indexOf(nxt) + 2) % 4] : nxt, after = SEASONS[(SEASONS.indexOf(nameN) + 1) % 4];
  const y = +today.slice(0, 4), iso = (yy, [m, d]) => isoOf(yy, m, d);
  let start = iso(y, SEASON_START_N[nameN]); if (start <= today) start = iso(y + 1, SEASON_START_N[nameN]);
  let endStart = iso(+start.slice(0, 4), SEASON_START_N[after]); if (endStart <= start) endStart = iso(+start.slice(0, 4) + 1, SEASON_START_N[after]);
  const end = new Date(endStart + 'T12:00:00'); end.setDate(end.getDate() - 1);
  return { name: nxt, start, end: end.toISOString().slice(0, 10) };
}
// آغاز هفته بر اساس زبان: شنبه برای فارسی، دوشنبه برای بقیه
function weekStart(iso = todayISO()) {
  const d = new Date(iso + 'T12:00:00'), first = LANG === 'fa' ? 6 : 1;
  d.setDate(d.getDate() - ((d.getDay() - first + 7) % 7));
  return d.toISOString().slice(0, 10);
}
const tasks = () => Store.live('tasks');
const openTasks = () => tasks().filter(x => x.status === 'open');

// --- همگام‌سازی: کارهای خودکار وضعیت کندوها و انتقال کارهای انجام‌نشده
function syncPlan() {
  const today = todayISO(), wk = weekStart(today), byKey = new Map(openTasks().filter(x => x.key).map(x => [x.key, x]));
  const want = new Map();
  // ۱) وضعیت کندوها: بنفش، قرمز و نارنجی ← امروز؛ زرد ← این هفته
  Store.live('hives').filter(h => h.status === 'active').forEach(h => {
    const li = levelInfo(h); if (li.level === 'green') return;
    const horizon = li.level === 'yellow' ? 'week' : 'day';
    want.set(`insp:${h.id}`, { hiveId: h.id, apiaryId: h.apiaryId, horizon, level: li.level,
      title: t('pl_t_inspect', { h: plain(hiveLabel(h)), l: t('lv_' + li.level) }) + (levelWhy(li) ? ' · ' + levelWhy(li) : '') });
    // بازدید شاخون با مهلت ۷ روز (۲۵۶ الف)
    if (li.qc) want.set(`qc:${h.id}:${li.qc.visitId}`, { hiveId: h.id, apiaryId: h.apiaryId, horizon: 'week', level: li.qc.level,
      title: t('pl_t_qc', { h: plain(hiveLabel(h)), d: fmtDate(li.qc.due) }) });
  });
  const pend = pendingSides().length;
  if (pend) want.set('eval:pending', { horizon: 'week', title: t('pl_t_evaluate', { n: fmtNum(pend) }) });
  Store.live('healthCases').filter(c => c.status === 'suspected').forEach(c => {
    const h = Store.get('hives', c.hiveId); if (!h) return;
    want.set(`case:${c.id}`, { hiveId: h.id, apiaryId: h.apiaryId, horizon: 'day', title: t('pl_t_case', { s: t('sign2_' + c.sign), h: plain(hiveLabel(h)) }) });
  });
  // کارهای خودکاری که دیگر لازم نیست (مثلاً کندو بازرسی شد) خودکار بسته می‌شوند؛ عنوان کارهای باز به‌روز می‌شود
  for (const [key, x] of byKey) if (key.includes(':') && !want.has(key) && x.source === 'status') Store.upsert('tasks', { id: x.id, status: 'done', doneAt: new Date().toISOString(), autoClosed: true });
  for (const [key, w] of want) {
    const ex = byKey.get(key);
    if (ex) { if (ex.title !== w.title || ex.horizon !== w.horizon) Store.upsert('tasks', { id: ex.id, title: w.title, horizon: w.horizon, level: w.level || null }); }
    // کاری که امروز انجام یا رد شده، تا فردا دوباره ساخته نمی‌شود
    else if (!tasks().some(x => x.key === key && x.status !== 'open' && (x.doneAt || '').slice(0, 10) === today))
      Store.upsert('tasks', { key, source: 'status', status: 'open', due: w.horizon === 'week' ? wk : today, carried: 0, ...w });
  }
  // انتقال انجام‌نشده‌ها (۸۱)
  openTasks().forEach(x => {
    if (x.horizon === 'day' && x.due < today) Store.upsert('tasks', { id: x.id, due: today, carried: (x.carried || 0) + 1 });
    else if (x.horizon === 'week' && x.due < wk) Store.upsert('tasks', { id: x.id, due: wk, carried: (x.carried || 0) + 1 });
    else if (x.horizon === 'season' && x.due < today) Store.upsert('tasks', { id: x.id, status: 'missed', doneAt: new Date().toISOString() });
  });
}
const sortTasks = list => list.slice().sort((a, b) => (PLAN_GROUP[a.source] - PLAN_GROUP[b.source]) ||
  (LEVEL_ORDER.indexOf(a.level || 'green') - LEVEL_ORDER.indexOf(b.level || 'green')) || (a.createdAt || '').localeCompare(b.createdAt || ''));

function viewPlan() {
  syncPlan();
  const today = todayISO(), wk = weekStart(today), ns = nextSeason(today), open = openTasks();
  const sec = (key, title, list) => `<div class="card plan-sec"><h3>${title} <span class="muted">(${fmtNum(list.length)})</span></h3>
    ${list.length ? sortTasks(list).map(taskRow).join('') : `<div class="muted">${t('pl_none')}</div>`}</div>`;
  const hist = tasks().filter(x => x.status !== 'open').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 40);
  const cat = TASK_CATALOG.filter(c => c.seasons?.includes(ns.name) || c.seasons?.includes(seasonOf(today)));
  return `
  <div class="row head-row"><h2>🗓 ${t('plan')}</h2><span class="spacer"></span><a class="btn primary" href="#/plan/new">+ ${t('pl_add')}</a></div>
  <div class="hint" style="margin-bottom:8px">${t('pl_hint')}</div>
  ${sec('day', t('pl_today', { d: fmtDate(today) }), open.filter(x => x.horizon === 'day' && x.due <= today))}
  ${sec('week', t('pl_week', { d: fmtDate(wk) }), open.filter(x => x.horizon === 'week'))}
  ${sec('season', t('pl_season', { s: t('season_' + ns.name), a: fmtDate(ns.start), b: fmtDate(ns.end) }), open.filter(x => x.horizon === 'season'))}
  <div class="card"><h3>${t('pl_catalog')}</h3>${cat.length ? cat.map(c => `<div class="row task"><span class="pick-main"><b>${esc(c.title[LANG] || c.title.en)}</b>${c.note ? `<span class="muted">${esc(c.note[LANG] || c.note.en)}</span>` : ''}</span>
      ${tasks().some(x => x.catalogId === c.id && x.status === 'open') ? `<span class="muted">✓</span>` : `<button type="button" class="small" data-cat-add="${c.id}">+ ${t('pl_add_to_plan')}</button>`}</div>`).join('') : `<div class="muted">${t('pl_catalog_empty')}</div>`}</div>
  ${hist.length ? `<details class="card"><summary>${t('pl_history')}</summary><ul class="timeline">${hist.map(x => `<li><span class="muted">${fmtDate((x.doneAt || '').slice(0, 10))}</span> <span class="tag">${t('pl_st_' + x.status)}</span> ${esc(x.title)}${x.reason ? ` <span class="muted">— ${esc(x.reason)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}`;
}
function taskRow(x) {
  const h = x.hiveId && Store.get('hives', x.hiveId);
  return `<div class="task row${x.level ? ' lv-border-' + x.level : ''}" data-task="${x.id}">
    <label class="check"><input type="checkbox" data-done="${x.id}"></label>
    <span class="pick-main"><b>${esc(x.title)}</b>
      <span class="muted">${t('pl_src_' + x.source)}${h && x.source !== 'status' ? ` · <a href="#/hive/${h.id}">${esc(hiveLabel(h))}</a>` : ''}${x.carried ? ` · <span class="warn-text">${t('pl_carried', { n: fmtNum(x.carried) })}</span>` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</span></span>
    ${h && x.source === 'status' ? `<a class="btn small" href="#/hive/${h.id}">${t('pl_open')}</a>` : ''}
    <button type="button" class="small" data-skip="${x.id}">${t('pl_skip')}</button>
  </div>`;
}
function bindPlan() {
  document.querySelectorAll('[data-done]').forEach(c => c.onchange = () => {
    const x = Store.get('tasks', c.dataset.done);
    Store.upsert('tasks', { id: x.id, status: 'done', doneAt: new Date().toISOString() });
    if (x.hiveId) Store.logEvent('task_done', x.hiveId, { title: x.title });
    toast(t('pl_done_toast')); route();
  });
  document.querySelectorAll('[data-skip]').forEach(b => b.onclick = async () => {
    const reason = await askReason(); if (reason === null) return; // دلیل اختیاری است (۸۱)
    const x = Store.get('tasks', b.dataset.skip);
    Store.upsert('tasks', { id: x.id, status: 'skipped', reason: reason || null, doneAt: new Date().toISOString() });
    if (x.hiveId) Store.logEvent('task_skipped', x.hiveId, { title: x.title, reason: reason || null });
    route();
  });
  document.querySelectorAll('[data-cat-add]').forEach(b => b.onclick = () => {
    const c = TASK_CATALOG.find(x => x.id === b.dataset.catAdd);
    Store.upsert('tasks', { source: 'catalog', catalogId: c.id, title: c.title[LANG] || c.title.en, note: c.note ? c.note[LANG] || c.note.en : null, horizon: c.horizon, due: dueFor(c.horizon), status: 'open', carried: 0 });
    route();
  });
}
const dueFor = horizon => horizon === 'day' ? todayISO() : horizon === 'week' ? weekStart() : nextSeason().end;
// رد کردن: پرسش با دلیل اختیاری؛ null یعنی انصراف
function askReason() {
  return new Promise(res => {
    const d = $('#dlg'); d.hidden = false;
    $('#dlgMsg').innerHTML = `<b>${t('pl_skip_q')}</b><textarea id="dlgReason" rows="2" placeholder="${t('pl_reason_ph')}"></textarea>`;
    $('#dlgOk').textContent = t('pl_skip'); $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; res(v); };
    $('#dlgOk').onclick = () => done($('#dlgReason').value.trim()); $('#dlgNo').onclick = () => done(null);
  });
}
// افزودن کار توسط زنبوردار (اولویت ۲)
function viewPlanNew() {
  const hives = Store.apiaries().flatMap(ap => Store.hivesOf(ap.id).filter(h => h.status === 'active').map(h => ({ h, ap })));
  return `<h2>+ ${t('pl_add')}</h2>
  <form id="plForm" class="card" novalidate>
    <label for="pl_title">${t('pl_title')} *</label><input id="pl_title" maxlength="200">
    <div class="grid">
      <div><label for="pl_h">${t('pl_horizon')}</label><select id="pl_h">${['day', 'week', 'season'].map(k => `<option value="${k}">${t('pl_hz_' + k)}</option>`).join('')}</select></div>
      <div><label for="pl_hive">${t('pl_hive')}</label><select id="pl_hive"><option value="">${t('none')}</option>${hives.map(({ h, ap }) => `<option value="${h.id}">${esc(ap.name)} — ${esc(hiveLabel(h))}</option>`).join('')}</select></div>
    </div>
    <label for="pl_note">${t('notes')}</label><textarea id="pl_note" maxlength="1000"></textarea>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/plan">${t('cancel')}</a></div>
  </form>`;
}
function bindPlanNew() {
  $('#plForm').onsubmit = e => {
    e.preventDefault();
    const title = $('#pl_title').value.trim(); if (!title) { $('#pl_title').focus(); return; }
    const horizon = $('#pl_h').value, hiveId = $('#pl_hive').value || null;
    Store.upsert('tasks', { source: 'user', title, note: $('#pl_note').value.trim() || null, horizon, hiveId, apiaryId: hiveId ? Store.get('hives', hiveId)?.apiaryId : null, due: dueFor(horizon), status: 'open', carried: 0 });
    toast(t('saved')); location.hash = '#/plan';
  };
}
// کارت خانه
function planCard() {
  syncPlan();
  const today = todayISO(), n = openTasks().filter(x => x.horizon === 'day' && x.due <= today).length, w = openTasks().filter(x => x.horizon === 'week').length;
  return `<a class="card link-card" href="#/plan"><b>🗓 ${t('plan')}</b><div class="muted">${t('pl_card', { n: fmtNum(n), w: fmtNum(w) })}</div></a>`;
}
