'use strict';
// چیدمان زنبورستان و کوچ (۱۶۰–۱۶۲، ۱۶۹):
// - شکل ردیف‌ها و جایگاه‌ها در صفحهٔ هر زنبورستان؛ فاصلهٔ کندوها و فاصلهٔ ردیف‌ها روی همین شکل (فقط چیدمان منظم؛ نامنظم برای نسخه‌های بعد)
// - کوچ: انتقال یک‌جای کندوها به زنبورستان دیگر با تاریخ کوچ؛ کندوها «بدون جایگاه» می‌مانند تا زنبوردار هر وقت فرصت داشت
//   روی جایگاه لمس کند و کندو را از فهرست (با جست‌وجو) انتخاب کند. سابقهٔ زنبورستان و زمان قبلی در خود کندو می‌ماند.
// - تا MOVE_REST_HOURS پس از کوچ، شروع بازرسی هشدار با «تأیید/انصراف» دارد (۱۶۲ ب)

const MOVE_REST_HOURS = 48; // مقدار زنبوردار

// زنبورستان کندو در یک تاریخ (پیش از کوچ: زنبورستان قبلی) و آب‌وهوای روزانهٔ کندو از همان محل‌ها
function apiaryAt(h, dateISO) {
  const past = (h.locHistory || []).filter(x => dateISO < (x.until || '').slice(0, 10)).sort((a, b) => a.until.localeCompare(b.until))[0];
  return past ? past.apiaryId : h.apiaryId;
}
function hiveDaily(h) {
  const ids = [...new Set([h.apiaryId, ...(h.locHistory || []).map(x => x.apiaryId)])];
  if (ids.length === 1) return Weather.dailyOf(h.apiaryId);
  const all = Object.fromEntries(ids.map(id => [id, Weather.dailyOf(id)])), out = {};
  ids.forEach(id => Object.keys(all[id]).forEach(d => { if (apiaryAt(h, d) === id) out[d] = all[id][d]; }));
  return out;
}
// کندوهایی که کمتر از MOVE_REST_HOURS از کوچشان گذشته
const restingHives = hives => hives.filter(h => h.movedAt && Date.now() - Date.parse(h.movedAt) < MOVE_REST_HOURS * 3600000);
function moveRestWarning(hives) {
  const r = restingHives(hives); if (!r.length) return null;
  const left = Math.max(...r.map(h => MOVE_REST_HOURS - (Date.now() - Date.parse(h.movedAt)) / 3600000));
  return t('mv_rest_warn', { h: fmtNum(MOVE_REST_HOURS), n: fmtNum(r.length), left: fmtNum(Math.ceil(left)) });
}

// --- شکل چیدمان
// تعداد جایگاه هر ردیف: تعیین‌شده، یا آن‌قدر که همهٔ کندوها (از جمله بدون جایگاه) جا شوند
const apCols = ap => { const hs = Store.hivesOf(ap.id).filter(h => h.status === 'active'); return Math.max(ap.cols || 0, ...hs.filter(h => h.row != null).map(h => h.pos), Math.ceil(hs.length / Math.max(1, ap.rows || 1)), 1); };
const gapPx = m => Math.round(Math.min(28, Math.max(4, (m || 0) * 8)));
let lay = { ap: null, sel: null, move: false };
function apiaryLayoutCard(ap) {
  if (lay.ap !== ap.id) lay = { ap: ap.id, sel: null, move: false };
  const hives = Store.hivesOf(ap.id).filter(h => h.status === 'active');
  const placed = new Map(hives.filter(h => h.row != null).map(h => [h.row + ':' + h.pos, h])), unplaced = hives.filter(h => h.row == null);
  const rows = Math.max(ap.rows || 1, ...hives.filter(h => h.row != null).map(h => h.row)), cols = apCols(ap), u = distUnit();
  return `<div class="card" id="apLayout">
    <div class="row head-row"><h3>🗺 ${t('lay_title')}</h3><span class="spacer"></span>
      <button type="button" class="small ${lay.move ? 'primary' : ''}" id="layMove">⇄ ${t('lay_move')}</button></div>
    <div class="hint">${t(lay.move ? (lay.sel ? 'lay_move_to' : 'lay_move_pick') : 'lay_hint')}</div>
    <div class="lay-wrap"><div class="lay-grid" style="grid-template-columns:auto repeat(${cols}, 40px);column-gap:${gapPx(ap.hiveGap)}px;row-gap:${gapPx(ap.rowGap)}px">
      <span></span>${Array.from({ length: cols }, (_, i) => `<span class="lay-ax">${fmtNum(i + 1)}</span>`).join('')}
      ${Array.from({ length: rows }, (_, r) => `<span class="lay-ax">${t('row_short', { n: fmtNum(r + 1) })}</span>${Array.from({ length: cols }, (_, c) => {
        const h = placed.get(`${r + 1}:${c + 1}`), li = h && levelInfo(h);
        return h ? `<button type="button" class="lay-cell lv-${li.level} ${li.blink ? 'lay-blink' : ''} ${lay.sel === h.id ? 'sel' : ''}" data-hive="${h.id}" title="${esc(hiveLabel(h))}">${code(h.code)}</button>`
          : `<button type="button" class="lay-cell empty" data-r="${r + 1}" data-c="${c + 1}" aria-label="${esc(t('hive_place', { r: fmtNum(r + 1), p: fmtNum(c + 1) }))}">＋</button>`;
      }).join('')}`).join('')}
    </div></div>
    <form id="layForm" class="grid lay-dims" novalidate>
      <div><label for="lay_hg">↔ ${t('lay_hive_gap')} (${t('unit_' + u)})</label><input id="lay_hg" type="number" min="0" step="0.1" inputmode="decimal" dir="ltr" value="${dInput(ap.hiveGap)}"></div>
      <div><label for="lay_rg">↕ ${t('lay_row_gap')} (${t('unit_' + u)})</label><input id="lay_rg" type="number" min="0" step="0.1" inputmode="decimal" dir="ltr" value="${dInput(ap.rowGap)}"></div>
      <div><label for="lay_cols">${t('lay_cols')}</label><input id="lay_cols" type="number" min="1" max="200" dir="ltr" value="${cols}"></div>
      <div class="end"><button type="submit" class="small">${t('save')}</button></div>
    </form>
    <div class="hint">${t('lay_regular_only')}</div>
    ${unplaced.length ? `<div class="alert warn"><b>${t('lay_unplaced', { n: fmtNum(unplaced.length) })}</b><div class="lay-chips">${unplaced.map(h => `<a class="chip" href="#/hive/${h.id}">${esc(hiveLabel(h))}</a>`).join('')}</div><div class="hint">${t('lay_unplaced_hint')}</div></div>` : ''}
  </div>`;
}
// فاصله به متر ذخیره می‌شود؛ اگر واحد وزن پوند است، فوت نمایش داده می‌شود
const FT = 0.3048;
const distUnit = () => wUnit() === 'lb' ? 'ft' : 'm';
const dInput = m => m == null ? '' : +(distUnit() === 'ft' ? m / FT : m).toFixed(2);
const dParse = v => { const n = num(toAsciiDigits(String(v))); return n == null || isNaN(n) || n < 0 ? null : +(distUnit() === 'ft' ? n * FT : n).toFixed(3); };
function bindApiaryLayout(ap) {
  const card = $('#apLayout'); if (!card) return;
  $('#layMove').onclick = () => { lay.move = !lay.move; lay.sel = null; route(); };
  $('#layForm').onsubmit = e => {
    e.preventDefault();
    const rec = { hiveGap: dParse($('#lay_hg').value), rowGap: dParse($('#lay_rg').value), cols: Math.max(1, Math.min(200, parseInt(toAsciiDigits($('#lay_cols').value), 10) || 1)) };
    logChanges(null, 'apiary', { hiveGap: ap.hiveGap ?? null, rowGap: ap.rowGap ?? null, cols: ap.cols ?? null }, rec, ['hiveGap', 'rowGap', 'cols'], { apiaryId: ap.id });
    Store.upsert('apiaries', { id: ap.id, ...rec }); toast(t('saved')); route();
  };
  const place = (h, row, pos) => {
    const old = h.row == null ? null : `${h.row}:${h.pos}`;
    Store.upsert('hives', { id: h.id, row, pos });
    Store.logEvent('hive_place', h.id, { from: old, row, pos });
  };
  card.querySelectorAll('[data-hive]').forEach(b => b.onclick = () => {
    if (!lay.move) { location.hash = '#/hive/' + b.dataset.hive; return; }
    if (!lay.sel) { lay.sel = b.dataset.hive; route(); return; }
    if (lay.sel === b.dataset.hive) { lay.sel = null; route(); return; }
    // دو کندو جا عوض می‌کنند
    const a = Store.get('hives', lay.sel), c = Store.get('hives', b.dataset.hive), ar = a.row, ap2 = a.pos;
    place(a, c.row, c.pos); place(c, ar, ap2); lay.sel = null; toast(t('saved')); route();
  });
  card.querySelectorAll('.lay-cell.empty').forEach(b => b.onclick = async () => {
    const row = +b.dataset.r, pos = +b.dataset.c;
    if (lay.move && lay.sel) { place(Store.get('hives', lay.sel), row, pos); lay.sel = null; toast(t('saved')); route(); return; }
    const id = await pickHive(ap, row, pos); if (!id) return;
    place(Store.get('hives', id), row, pos); toast(t('saved')); route();
  });
}
// انتخاب کندو برای یک جایگاه خالی: کندوهای بدون جایگاه اول، با جست‌وجوی نام یا شماره
function pickHive(ap, row, pos) {
  const all = Store.hivesOf(ap.id).filter(h => h.status === 'active').sort((a, b) => (a.row == null ? 0 : 1) - (b.row == null ? 0 : 1) || String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
  return new Promise(res => {
    const d = $('#dlg'); d.hidden = false;
    $('#dlgMsg').innerHTML = `<b>${t('lay_pick_title', { p: t('hive_place', { r: fmtNum(row), p: fmtNum(pos) }) })}</b>
      <input id="lay_q" placeholder="${t('lay_search')}" autocomplete="off" style="margin-top:8px">
      <div class="lay-pick-list">${all.map(h => `<button type="button" class="pick" data-pk="${h.id}" data-s="${esc((hiveLabel(h) + ' ' + h.code + ' ' + localDigits(h.code)).toLowerCase())}">
        <span class="code">${code(h.code)}</span><span class="pick-main"><b>${esc(hiveLabel(h))}</b><span class="muted">${placeText(h)}</span></span></button>`).join('') || `<div class="muted">${t('no_hives')}</div>`}</div>`;
    $('#dlgOk').hidden = true; $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; $('#dlgOk').hidden = false; res(v); };
    $('#dlgNo').onclick = () => done(null);
    $('#lay_q').oninput = e => { const q = toAsciiDigits(e.target.value).toLowerCase().trim(); $('#dlgMsg').querySelectorAll('[data-pk]').forEach(b => { b.hidden = !!q && !toAsciiDigits(b.dataset.s).includes(q); }); };
    $('#dlgMsg').querySelectorAll('[data-pk]').forEach(b => b.onclick = () => done(b.dataset.pk));
    $('#lay_q').focus();
  });
}

// --- جابه‌جایی کندو (یکی‌شده برای انتقال تک‌کندو و کوچ، ۱۷۳): شمارهٔ کندو عوض نمی‌شود (۱۷۴)؛ فقط محل؛ سابقهٔ محل و زمان رسیدن
function moveHive(h, dst, { at, date, row = null, pos = null, notes = '' }) {
  Store.upsert('hives', { id: h.id, apiaryId: dst.id, row, pos, movedAt: at,
    locHistory: [...(h.locHistory || []), { apiaryId: h.apiaryId, row: h.row, pos: h.pos, until: at }] });
  Store.logEvent('hive_migrate', h.id, { from: h.apiaryId, to: dst.id, at, fromRow: h.row, fromPos: h.pos, row, pos, notes }, date);
}
// مانع‌ها: شمارهٔ تکراری در مقصد (۱۷۹: زنبورستان کناری تعریف شود) و کندوی مشکوک به لوک (۱۷۵ الف، اولویت ۱)
function moveBlockers(hs, dst) {
  const fb = hs.filter(hasFoulbrood);
  if (fb.length) return { msg: t('mv_block_fb', { l: fb.map(hiveLabel).join('، ') }) };
  const codes = new Set(Store.hivesOf(dst.id).filter(x => x.status === 'active' && !hs.some(h => h.id === x.id)).map(x => String(x.code)));
  const dup = hs.filter(h => codes.has(String(h.code)));
  if (dup.length) return { msg: t('mv_block_dup', { l: dup.map(hiveLabel).join('، '), a: dst.name }), newApiary: true };
  const seen = new Set(), self = hs.filter(h => seen.has(String(h.code)) || !seen.add(String(h.code)));
  if (self.length) return { msg: t('mv_block_dup', { l: self.map(hiveLabel).join('، '), a: dst.name }), newApiary: true };
  return null;
}
// هشدار سلامت: کندوی قرمز یا بنفش، یا دارای پروندهٔ سلامت باز
const healthWarn = h => ['red', 'purple'].includes(levelOf(h)) || casesOf(h.id).some(c => c.status !== 'recovered') || ['crit', 'warn'].includes(hiveSummary(h).status);
async function moveHealthOk(hs) {
  const w = hs.filter(healthWarn);
  return !w.length || ask(t('mv_health_warn', { l: w.map(hiveLabel).join('، ') }));
}

// --- کوچ (۱۶۰ ب): زنبورستان مقصد (موجود یا تازه) ← تاریخ و ساعت کوچ ← انتخاب کندوها (همه با یک انتخاب)
let pendingMigrate = null; // پس از ساخت زنبورستان تازه به همین صفحه برمی‌گردد
function viewMigrate(srcId, dstId) {
  const src = Store.get('apiaries', srcId); if (!src) return notFound();
  const dests = Store.apiaries().filter(a => a.id !== srcId), dst = dstId && Store.get('apiaries', dstId);
  const hives = Store.hivesOf(srcId).filter(h => h.status === 'active');
  const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return `<div class="crumbs"><a href="#/apiary/${src.id}">${esc(src.name)}</a></div>
  <h2>🚚 ${t('mv_title')}</h2>
  <form id="mgForm" class="card" novalidate>
    <div class="hint">${t('mv_hint')}</div>
    <label for="mg_dst">${t('mv_dest')}</label>
    <div class="row"><select id="mg_dst" style="flex:1"><option value="">${t('mv_dest_pick')}</option>${dests.map(a => `<option value="${a.id}" ${dst?.id === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <button type="button" id="mg_new">＋ ${t('mv_new_apiary')}</button></div>
    <div class="grid">
      <div><label>${t('mv_date')}</label>${dateField('mg_date', todayISO())}</div>
      <div><label for="mg_time">${t('mv_time')}</label><input id="mg_time" type="time" value="${hm}" dir="ltr"></div>
    </div>
    <div class="row" style="margin-top:10px"><b>${t('mv_hives', { n: fmtNum(hives.length) })}</b><span class="spacer"></span>
      <label class="check"><input type="checkbox" id="mg_all" checked> ${t('mv_all')}</label></div>
    <div class="mg-list">${hives.map(h => `<label class="check"><input type="checkbox" name="mg" value="${h.id}" checked> ${esc(hiveLabel(h))} <span class="muted">· ${placeText(h)}</span></label>`).join('') || `<div class="muted">${t('no_hives')}</div>`}</div>
    <div class="alert info">${t('mv_after', { h: fmtNum(MOVE_REST_HOURS) })}</div>
    <div id="mg_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">🚚 ${t('mv_do')}</button><a class="btn" href="#/apiary/${src.id}">${t('cancel')}</a></div>
  </form>`;
}
function bindMigrate(srcId) {
  const f = $('#mgForm'); if (!f) return;
  const boxes = () => [...f.querySelectorAll('[name=mg]')];
  $('#mg_all').onchange = e => boxes().forEach(b => { b.checked = e.target.checked; });
  boxes().forEach(b => b.onchange = () => { $('#mg_all').checked = boxes().every(x => x.checked); });
  $('#mg_new').onclick = () => { pendingMigrate = srcId; location.hash = '#/apiary/new'; };
  f.onsubmit = async e => {
    e.preventDefault();
    const err = m => { $('#mg_err').textContent = m; $('#mg_err').hidden = false; };
    const dst = Store.get('apiaries', $('#mg_dst').value), ids = boxes().filter(b => b.checked).map(b => b.value);
    if (!dst) return err(t('mv_dest_pick'));
    if (!ids.length) return err(t('choose_hives_err'));
    const date = $('#mg_date').value || todayISO(), at = new Date(`${date}T${$('#mg_time').value || '12:00'}`).toISOString();
    const src = Store.get('apiaries', srcId), hs = ids.map(id => Store.get('hives', id));
    const block = moveBlockers(hs, dst); if (block) { err(block.msg); if (block.newApiary) $('#mg_new').focus(); return; }
    if (!await moveHealthOk(hs)) return;
    if (!await ask(t('mv_confirm', { n: fmtNum(ids.length), a: src.name, b: dst.name }))) return;
    hs.forEach(h => moveHive(h, dst, { at, date }));
    Store.logApiaryEvent('migrate_out', src.id, { to: dst.id, n: ids.length, at });
    Store.logApiaryEvent('migrate_in', dst.id, { from: src.id, n: ids.length, at });
    toast(t('mv_done', { n: fmtNum(ids.length) }));
    location.hash = '#/apiary/' + dst.id;
  };
}
