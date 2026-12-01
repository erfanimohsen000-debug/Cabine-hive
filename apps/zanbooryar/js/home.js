'use strict';
// خانه (داشبورد): آب‌وهوای منطقهٔ هر زنبورستان، هشدار ۴۸ ساعته و کندوهای نیازمند بازرسی

function viewHome() {
  const aps = Store.apiaries();
  if (!aps.length) return `<div class="card empty">${t('no_apiaries')}<br><br><a class="btn primary" href="#/apiary/new">${t('first_apiary')}</a></div>`;
  const needs = sortByLevel(Store.live('hives').filter(h => h.status === 'active' && levelOf(h) !== 'green'));
  return `
  <h2>${t('home')}</h2>
  ${(() => { const n = pendingSides().length; return n ? `<a class="card link-card pending-card" href="#/pending"><b>🖌 ${t('pending_title', { n: fmtNum(n) })}</b><div class="muted">${t('pending_hint')}</div></a>` : ''; })()}
  ${planCard()}
  <div class="home-links">
    <a class="card link-card" href="#/reports"><b>📊 ${t('reports')}</b><div class="muted">${t('reports_hint')}</div></a>
    <a class="card link-card" href="#/equipment"><b>🧰 ${t('eq_title')}</b><div class="muted">${t('eq_card_hint')}</div></a>
  </div>
  ${aps.map(ap => `
    <div class="card wx-card" data-ap="${ap.id}">
      <div class="row"><a class="card-title" href="#/apiary/${ap.id}">${esc(ap.name)}</a><span class="spacer"></span>${levelCounts(Store.hivesOf(ap.id))}</div>
      ${ap.lat == null ? `<div class="hint">${t('wx_need_location')}</div>` : `
      <div class="wx-now muted">${t('weather_pending')}</div>
      <div class="wx-alerts"></div>`}
    </div>`).join('')}
  <div class="card">
    <h3>${t('needs_inspection', { n: fmtNum(needs.length) })}</h3>
    <div class="hint">${t('needs_inspection_hint')}</div>
    ${needs.length ? needs.map(h => {
      const ap = Store.get('apiaries', h.apiaryId), li = levelInfo(h);
      return `<a class="pick ${stClass(li)}" href="#/hive/${h.id}">${stBand(li)}
        <span class="code">${code(h.code)}</span>
        <span class="pick-main"><b>${esc(ap?.name)} · ${placeText(h)}</b>
          <span class="muted">${levelReason(li)}</span></span></a>`;
    }).join('') : `<div class="muted">${t('none_needs_inspection')}</div>`}
    ${needs.length ? `<a class="btn primary" style="margin-top:10px" href="#/visit/new">${t('new_visit')}</a>` : ''}
  </div>`;
}

function bindHome() {
  document.querySelectorAll('.wx-card[data-ap]').forEach(async card => {
    const ap = Store.get('apiaries', card.dataset.ap);
    if (!ap || ap.lat == null) return;
    const now = card.querySelector('.wx-now'), al = card.querySelector('.wx-alerts');
    try {
      let w = await Weather.latest(ap.id);
      if (!w && navigator.onLine) { await Weather.backfill(ap); w = await Weather.latest(ap.id); } // زنبورستان تازه‌ثبت‌شده
      if (w && now.isConnected) now.innerHTML = `${wxTiles(w, false)}<div class="hint">${t('wx_source', { t: fmtTime(w.t) })}</div>`;
    } catch {}
    try {
      const hours = await Weather.forecast(ap);
      if (!al.isConnected) return;
      if (!hours) { al.innerHTML = `<div class="hint">${t('wx_alerts_offline')}</div>`; return; }
      const list = Weather.alerts(hours);
      // جدول روزانه (۲۹۳ الف): هر روز یک سطر؛ هر نوع هشدار با رنگ خودش و همهٔ بازه‌هایش؛ بسیار شدید تا ۷۲ ساعت (۲۹۸، ۲۹۹)
      const hh = iso => fmtTime(iso), span = a => a.from === a.to ? hh(a.from) : `${hh(a.from)}–${hh(new Date(new Date(a.to).getTime() + 3600000).toISOString())}`;
      al.innerHTML = `<div class="section-title">${t('wx_alerts_48')}</div>` + (list.length
        ? `<div class="table-wrap"><table class="wx-days">${Weather.alertDays(list).map(d => `<tr><th>${new Date(d.at).toLocaleDateString(I18N[LANG]._dateLocale + '-u-ca-' + calKind(), { weekday: 'short', day: 'numeric' })}</th>
            <td>${d.types.map(x => `<span class="wa wa-${x.type}${x.severe ? ' wa-severe' : ''}">${x.severe ? `<b>${t('wx_severe')}</b> ` : ''}${t('alert_' + x.type)} ${x.spans.map(span).join('، ')}${x.spans.map(alertPeak).find(Boolean) || ''}</span>`).join(' ')}</td></tr>`).join('')}</table></div>`
        : `<div class="alert ok"><b>${t('wx_no_alerts')}</b></div>`);
    } catch { if (al.isConnected) al.innerHTML = `<div class="hint">${t('wx_alerts_failed')}</div>`; }
  });
}
const fmtDayTime = iso => `${new Date(iso).toLocaleDateString(I18N[LANG]._dateLocale, { weekday: 'short' })} ${fmtTime(iso)}`;
function alertPeak(a) {
  if (a.type === 'heat' || a.type === 'cold') return ` · ${fmtNum(Math.round(a.peak))} °C`;
  if (a.type === 'wind') return ` · ${fmtNum(Math.round(a.peak))} km/h`;
  if (a.type === 'pollution') return ` · ${String(a.peak).split(',').map(p => t('pol_' + p)).join('، ')}`;
  return '';
}
// توضیح علت رنگ وضعیت (قاعدهٔ موقت دما یا انتخاب زنبوردار)
function levelReason(li) {
  const parts = [];
  if (['queen', 'qcell', 'case', 'uneval'].includes(li.source)) parts.push(levelWhy(li));
  if (li.manual) parts.push(t('lvl_manual', { l: t('lv_' + li.base) }));
  if (li.manual && li.unev) parts.push(t('lvl_manual_uneval'));
  parts.push(t('lvl_counted', { n: fmtNum(li.counted), d: fmtDate(li.since) }));
  if (!li.known) parts.push(t('lvl_no_weather'));
  return parts.join(' · ');
}

// تعیین رنگ وضعیت توسط زنبوردار (۱۵۴): انتخاب رنگ ← «ثبت» ← اگر کم‌خطرتر از وضعیت فعلی است، هشدار و تأیید یا انصراف.
// انتخاب زنبوردار بر قاعدهٔ دما و «ارزیابی‌نشده» مقدم است؛ هشدار ملکه فقط با ثبت دیدن ملکه یا تخم در بازرسی برطرف می‌شود.
function chooseLevel(hiveId, visitId) {
  const h = Store.get('hives', hiveId), li = levelInfo(h);
  return new Promise(res => {
    const d = $('#dlg'); d.hidden = false;
    let pick;
    $('#dlgMsg').innerHTML = `<b>${t('set_level')}</b><div class="hint">${t('set_level_hint')}</div>
      <div class="lvl-pick">${LEVEL_ORDER.map(l => `<button type="button" class="lvl lv-${l}" data-l="${l}" aria-pressed="false">${t('lv_' + l)}</button>`).join('')}
      ${h.manualLevel ? `<button type="button" data-l="" aria-pressed="false">${t('level_auto')}</button>` : ''}</div>`;
    const ok = $('#dlgOk'); ok.textContent = t('level_save'); ok.disabled = true; $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; ok.disabled = false; res(v); };
    $('#dlgNo').onclick = () => done(undefined);
    ok.onclick = () => pick !== undefined && done(pick);
    $('#dlgMsg').querySelectorAll('[data-l]').forEach(b => b.onclick = () => {
      pick = b.dataset.l; ok.disabled = false;
      $('#dlgMsg').querySelectorAll('[data-l]').forEach(x => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', x === b); });
    });
  }).then(async l => {
    if (l === undefined) return false;
    const rank = x => LEVEL_ORDER.indexOf(x);
    if (l && rank(l) > rank(li.level)) { // کم‌خطرتر از وضعیت فعلی: یادآوری خطر نبودن بازرسی
      const qLevel = queenLevel(li.queen), keepsQueen = qLevel && rank(l) > rank(qLevel);
      if (!await ask(t('level_lower_warn', { from: t('lv_' + li.level), to: t('lv_' + l) }) + (keepsQueen ? '\n\n' + t('level_queen_stays') : ''))) return false;
    }
    const nw = l ? { level: l, at: new Date().toISOString(), visitId: visitId || null } : null;
    logChanges(h.id, 'hive', { manualLevel: h.manualLevel?.level || null }, { manualLevel: nw?.level || null }, ['manualLevel']);
    Store.upsert('hives', { id: h.id, manualLevel: nw });
    toast(t('saved'));
    return true;
  });
}
