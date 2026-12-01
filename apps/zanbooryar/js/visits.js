'use strict';
// مرحلهٔ ۲: بازرسی میدانی قاب‌به‌قاب.
// بازرسی ← انتخاب کندوها به ترتیب سطح وضعیت ← انتخاب قاب روی شکل هر طبقه ← عکس سطح A و B، صدا، یادداشت، علامت‌های سریع.
// هیچ موردی اجباری نیست؛ کمبودها فقط با نشان «ناقص» یادآوری می‌شوند. ارزیابی لایه‌ها بعداً روی همین عکس‌ها انجام می‌شود.

const QUICK_FLAGS = ['queenSeen', 'queenCells', 'suspectDisease'];
// لایهٔ صفر (۲۷۶–۲۸۲): مشاهدهٔ بیرونی پیش از باز کردن هر کندو، و یک بار برای کل زنبورستان در شروع بازدید.
// فعلاً فقط ثبت و نمایش می‌شود؛ اثر هر مورد روی رنگ و هشدار را زنبوردار/متخصص بعداً تعیین می‌کند (۲۷۹ الف).
const L0_HIVE = ['syrupLeft', 'bearding', 'deadBees', 'broodOut', 'traffic', 'crawling', 'feces', 'waxDebris', 'entranceBlocked', 'smell', 'sound', 'damage', 'robbing', 'hornet', 'ants', 'mice'];
const L0_APIARY = ['hornetApiary', 'robbingWide', 'deadMany', 'water', 'forage', 'animals', 'weatherDamage', 'flood', 'antsWide'];
const l0Of = (v, hiveId) => (hiveId ? v.l0?.hives?.[hiveId] : v.l0?.apiary) || {};
const l0Summary = (x, list) => [...list.filter(k => x.items?.includes(k)).map(k => t('l0_' + k)), x.note].filter(Boolean).join('، ');
function l0Card(v, hiveId) {
  const x = l0Of(v, hiveId), list = hiveId ? L0_HIVE : L0_APIARY, n = (x.items || []).length + (x.note ? 1 : 0) + audiosOf(x).length;
  return `<details class="card" id="l0Card" data-hive="${hiveId || ''}" ${n ? '' : 'open'}><summary><b>👁 ${t(hiveId ? 'l0_title' : 'l0_apiary_title')}</b>
      ${n ? ` <span class="muted">${esc(l0Summary(x, list)) || t('l0_saved')}</span>` : ''}</summary>
    <div class="hint">${t(hiveId ? 'l0_hint' : 'l0_apiary_hint')}</div>
    <div class="checks l0-list">${list.map(k => `<label><input type="checkbox" data-l0="${k}" ${x.items?.includes(k) ? 'checked' : ''}> ${t('l0_' + k)}</label>`).join('')}</div>
    <label for="l0_note">${t('l0_other')}</label><textarea id="l0_note" rows="2">${esc(x.note || '')}</textarea>
    <div class="section-title">${t('voice_notes')}</div><div id="l0Aud"></div>
    <div class="row form-actions"><button type="button" class="primary" id="l0Save">${t('save')}</button></div></details>`;
}
const l0HiveCard = (v, h) => l0Card(v, h.id);
function bindL0Card(visitId) {
  const card = $('#l0Card'); if (!card) return;
  const hiveId = card.dataset.hive || null, v = Store.get('visits', visitId), x = l0Of(v, hiveId);
  const audios = audiosOf(x).map(a => ({ ...a }));
  bindAudioList('l0a', audios, $('#l0Aud'));
  $('#l0Save').onclick = () => {
    const rec = { items: [...card.querySelectorAll('[data-l0]:checked')].map(i => i.dataset.l0), note: $('#l0_note').value.trim(), audios, audioId: null, at: new Date().toISOString() };
    const cur = Store.get('visits', visitId), l0 = { apiary: cur.l0?.apiary || null, hives: { ...(cur.l0?.hives || {}) } };
    if (hiveId) l0.hives[hiveId] = rec; else l0.apiary = rec;
    Store.upsert('visits', { id: visitId, l0 }); toast(t('saved')); route();
  };
}
// فهرست صداها (۳۰۱ الف): هر ضبط تازه اضافه می‌شود (نه جایگزین)، با نام قابل تغییر و حذف با تأیید.
// رکوردهای قبلی با یک صدا (audioId) هم خوانده می‌شوند.
const audiosOf = x => x?.audios || (x?.audioId ? [{ id: x.audioId, name: '', at: x.at || x.checkedAt || null }] : []);
const audioName = (a, i) => a.name || t('audio_n', { n: fmtNum(i + 1), t: a.at ? fmtTime(a.at) : '' });
function audioListHtml(pfx, list) {
  return `<div class="audio-list" id="${pfx}_list">${list.map((a, i) => `<div class="audio-row" data-i="${i}">
      <input class="audio-name" data-an="${i}" value="${esc(audioName(a, i))}" aria-label="${t('audio_name')}">
      <audio controls data-aud="${a.id}"></audio>
      <button type="button" class="small" data-adel="${i}" aria-label="${t('remove')}">🗑</button></div>`).join('')}</div>
    <div class="row"><button type="button" id="${pfx}_rec">🎙 ${t('record')}</button>
      <label class="btn small" for="${pfx}_file">${t('audio_file')}</label><input type="file" id="${pfx}_file" accept="audio/*" hidden>
      <span class="hint" id="${pfx}_msg"></span></div>`;
}
// list: آرایهٔ زنده؛ onChange پس از هر افزودن/حذف (بازسازی همان بخش)
function bindAudioList(pfx, list, box) {
  const render = () => { box.innerHTML = audioListHtml(pfx, list); bind(); };
  const add = async blob => { const id = await Media.addBlob(blob); list.push({ id, name: '', at: new Date().toISOString() }); render(); $(`#${pfx}_msg`).textContent = t('recorded'); };
  const bind = () => {
    box.querySelectorAll('audio[data-aud]').forEach(el => Media.url(el.dataset.aud).then(u => { if (u) el.src = u; }));
    box.querySelectorAll('[data-an]').forEach(inp => inp.oninput = () => { list[+inp.dataset.an].name = inp.value.trim(); });
    box.querySelectorAll('[data-adel]').forEach(b => b.onclick = async () => { if (!await ask(t('audio_del_q'))) return; list.splice(+b.dataset.adel, 1); render(); });
    let rec = null;
    const btn = $(`#${pfx}_rec`), msg = $(`#${pfx}_msg`);
    btn.onclick = async () => {
      if (rec) { rec.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = e => chunks.push(e.data);
        rec.onstop = async () => { stream.getTracks().forEach(tr => tr.stop()); const type = rec.mimeType || 'audio/webm'; rec = null; await add(new Blob(chunks, { type })); };
        rec.start(); btn.textContent = '⏹ ' + t('stop'); msg.textContent = t('recording');
      } catch { msg.textContent = t('mic_unavailable'); $(`#${pfx}_file`).click(); }
    };
    $(`#${pfx}_file`).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await add(f); };
  };
  render();
  return { stop: () => {} };
}

const checksOf = visitId => Store.live('frameChecks').filter(c => c.visitId === visitId);
const checkIncomplete = c => !c.photoA || !c.photoB;
const sortByLevel = hives => sortByPriority(hives); // اولویت بازدید (colony.js)

// --- فهرست بازرسی‌ها
function viewVisits() {
  const visits = Store.live('visits').sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
  return `
  <div class="row head-row">
    <h2>${t('visits')}</h2><span class="spacer"></span>
    <a class="btn primary" href="#/visit/new">${t('new_visit')}</a>
  </div>
  ${(() => { const n = pendingSides().length; return n ? `<a class="card link-card pending-card" href="#/pending"><b>🖌 ${t('pending_title', { n: fmtNum(n) })}</b><div class="muted">${t('pending_hint')}</div></a>` : ''; })()}
  ${visits.length ? visits.map(v => {
    const ap = Store.get('apiaries', v.apiaryId), cs = checksOf(v.id), inc = cs.filter(checkIncomplete).length;
    return `<a class="card link-card" href="#/visit/${v.id}">
      <div class="row"><b>${fmtDate(v.date)}</b> <span class="muted">${fmtTime(v.startedAt)}</span><span class="spacer"></span>
        <span class="badge ${v.status === 'done' ? 'b-ok' : 'b-warn'}">${t(v.status === 'done' ? 'visit_done' : 'visit_open')}</span></div>
      <div class="muted">${esc(ap?.name)} · ${t('visit_stats', { h: fmtNum(v.hiveIds.length), f: fmtNum(cs.length) })}${inc ? ` · <span class="warn-text">${t('incomplete_n', { n: fmtNum(inc) })}</span>` : ''}</div>
    </a>`;
  }).join('') : `<div class="card empty">${t('no_visits')}<br><br><a class="btn primary" href="#/visit/new">${t('new_visit')}</a></div>`}`;
}
const fmtTime = iso => iso ? new Date(iso).toLocaleTimeString(I18N[LANG]._locale, { hour: '2-digit', minute: '2-digit' }) : '';

// --- بازرسی جدید: انتخاب زنبورستان و کندوها
function viewVisitNew(apiaryId, hiveId) {
  const aps = Store.apiaries();
  if (!aps.length) return `<div class="card empty">${t('need_apiary')}<br><br><a class="btn primary" href="#/apiary/new">${t('first_apiary')}</a></div>`;
  const apId = apiaryId || aps[0].id;
  const hives = sortByLevel(Store.hivesOf(apId).filter(h => h.status === 'active'));
  return `
  <h2>${t('new_visit')}</h2>
  <form id="visitForm" class="card" novalidate>
    <div class="sticky-act row"><span id="v_count" class="muted"></span><span class="spacer"></span>
      <a class="btn" href="#/visits">${t('cancel')}</a><button class="primary" type="submit">▶ ${t('start_visit')}</button></div>
    <div class="grid">
      <div><label for="v_ap">${t('apiary')}</label><select id="v_ap">${aps.map(a => `<option value="${a.id}" ${a.id === apId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
    </div>
    <div class="row" style="margin-top:12px"><h3>${t('choose_hives')}</h3><span class="spacer"></span>
      <button type="button" class="small" id="v_all">${t('select_all')}</button><button type="button" class="small" id="v_none">${t('select_none')}</button></div>
    <div class="hint">${t('choose_hives_hint')}</div>
    <div class="hive-pick">${hives.length ? hives.map(h => {
      const li = levelInfo(h), ld = hiveSummary(h).lastDate;
      return `<label class="pick ${stClass(li)}">${stBand(li)}<input type="checkbox" name="hv" value="${h.id}" ${h.id === hiveId ? 'checked' : ''}>
        <span class="code">${code(h.code)}</span>
        <span class="pick-main"><b>${h.name ? esc(h.name) : t('hive_n', { c: codeText(h.code) })}</b>
          <span class="muted">${placeText(h)} · ${ld ? t('days_ago', { n: fmtNum(daysSince(ld)) }) : t('never_visited')}</span></span></label>`;
    }).join('') : `<div class="empty">${t('no_hives')}</div>`}</div>
    <label for="v_notes" style="margin-top:10px">${t('notes')}</label><textarea id="v_notes"></textarea>
    <div class="hint">${t('visit_weather_hint')}</div>
  </form>`;
}
function bindVisitNew(hiveId) {
  $('#v_ap').onchange = e => { location.hash = '#/visit/new/' + e.target.value; };
  const boxes = () => [...document.querySelectorAll('input[name=hv]')];
  const count = () => { $('#v_count').textContent = t('v_selected', { n: fmtNum(boxes().filter(b => b.checked).length) }); };
  $('#v_all').onclick = () => { boxes().forEach(b => { b.checked = true; }); count(); };
  $('#v_none').onclick = () => { boxes().forEach(b => { b.checked = false; }); count(); };
  boxes().forEach(b => b.addEventListener('change', count)); count();
  $('#visitForm').onsubmit = async e => {
    e.preventDefault();
    const ids = boxes().filter(b => b.checked).map(b => b.value);
    if (!ids.length) { toast(t('choose_hives_err')); return; }
    // کمتر از ۴۸ ساعت پس از کوچ: هشدار با تأیید/انصراف (۱۶۲ ب)
    const rest = moveRestWarning(ids.map(id => Store.get('hives', id)));
    if (rest && !await ask(rest)) return;
    // هشدار شرایط جوی برای باز کردن کندو؛ زنبوردار تصمیم می‌گیرد (۱۱۹ ب)
    const btn = e.submitter || $('#visitForm button[type=submit]'); btn.disabled = true;
    const warn = await inspectionWeatherWarnings(Store.get('apiaries', $('#v_ap').value), ids.map(id => Store.get('hives', id))).catch(() => []);
    btn.disabled = false;
    if (warn.length && !await ask(t('iw_title', { m: fmtNum(warn[0].win) }) + '\n' + warn.map(a => '• ' + t('iw_' + a.type, { v: fmtNum(Math.round(a.peak)), min: fmtNum(INSPECT_WEATHER.minTempC) })).join('\n') + '\n\n' + t('iw_continue'))) return;
    const now = new Date();
    const v = Store.upsert('visits', {
      apiaryId: $('#v_ap').value, hiveIds: ids, date: todayISO(), startedAt: now.toISOString(),
      timezone: Store.get('apiaries', $('#v_ap').value)?.timezone || deviceTZ(), notes: $('#v_notes').value.trim(), status: 'open', weather: null,
    });
    location.hash = '#/visit/' + v.id;
    // ثبت شرایط جوی همان لحظه؛ اگر اینترنت نبود بعداً از دادهٔ تاریخی تکمیل می‌شود
    try {
      const ap = Store.get('apiaries', v.apiaryId);
      await Weather.backfill(ap);
      const w = await Weather.at(ap.id, v.startedAt);
      if (w) { Store.upsert('visits', { id: v.id, weather: snapshotWeather(w) }); if (location.hash === '#/visit/' + v.id) route(); }
    } catch {}
  };
}

// --- صفحهٔ بازرسی: کندوهای انتخاب‌شده و پیشرفت
// شرایط جوی در کادرهای منظم: هر مقدار یک کادر با عنوان و عدد
function wxTiles(w, full = true) {
  const tile = (k, val, unit = '', cls = '') => val == null ? '' : `<div class="wx-tile ${cls}"><span class="wx-l">${t(k)}</span><b class="wx-v">${val}<small>${unit}</small></b></div>`;
  const aqi = w.air?.us_aqi, o3 = w.air?.us_aqi_ozone;
  return `<div class="wx-tiles">
    ${tile('wx_temp', w.temp != null ? fmtNum(w.temp) : null, ' °C', wxClass('temp', w.temp))}${tile('wx_rh', w.rh != null ? fmtNum(w.rh) : null, ' %')}
    ${tile('wx_wind', w.wind != null ? fmtNum(w.wind) : null, ' km/h', wxClass('wind', w.wind))}${full ? tile('wx_pressure', w.pressure != null ? fmtNum(Math.round(w.pressure)) : null, ' hPa') : ''}
    ${full ? tile('wx_cloud', w.cloud != null ? fmtNum(w.cloud) : null, ' %') : ''}${tile('wx_uv', w.uv != null ? fmtNum(w.uv) : null, '', wxClass('uv', w.uv))}
    ${full ? tile('wx_dust', w.air?.dust != null ? fmtNum(w.air.dust) : null, ' μg/m³', wxClass('pm10', w.air?.dust)) : ''}${tile('wx_aqi', aqi != null ? fmtNum(aqi) : null, '', wxClass('aqi', aqi))}
    ${tile('wx_ozone', w.air?.ozone != null ? fmtNum(Math.round(w.air.ozone)) : null, ' μg/m³', wxClass('aqi', o3))}
  </div>${(aqi != null && aqi > 50) || (o3 != null && o3 > 50) ? `<div class="hint">🐝 ${t('wx_bee_air')}</div>` : ''}`;
}
function weatherCard(v) {
  const w = v.weather;
  if (!w) return `<div class="card"><h3>${t('weather_title')}</h3><div class="muted">${t('weather_pending')}</div></div>`;
  return `<div class="card"><h3>${t('weather_title')}</h3>
    ${wxTiles(w)}
    ${w.high?.length ? `<div class="alert warn"><b>${t('wx_high_pollution')}</b>${w.high.map(p => `${t('pol_' + p.pollutant)}: ${fmtNum(p.value)} (AQI ${fmtNum(p.aqi)})`).join('، ')}</div>` : ''}
    <div id="wxDay" class="muted"></div>
    <div class="hint">${t('wx_source', { t: fmtTime(w.t) })}</div>
  </div>`;
}
function viewVisit(id) {
  const v = Store.get('visits', id);
  if (!v) return notFound();
  const ap = Store.get('apiaries', v.apiaryId), cs = checksOf(id);
  const hives = sortByLevel(v.hiveIds.map(h => Store.get('hives', h)).filter(Boolean));
  return `
  <div class="row head-row">
    <h2>${t('visit_title', { d: fmtDate(v.date) })}</h2><span class="spacer"></span>
    <span class="badge ${v.status === 'done' ? 'b-ok' : 'b-warn'}">${t(v.status === 'done' ? 'visit_done' : 'visit_open')}</span>
  </div>
  <div class="muted" style="margin-bottom:10px">${esc(ap?.name)} · ${fmtTime(v.startedAt)} · ${esc(v.timezone || '')}</div>
  ${weatherCard(v)}
  ${l0Card(v, null)}
  <div class="card">
    <h3>${t('visit_hives')}</h3>
    <div class="hint">${t('visit_hives_hint')}</div>
    ${hives.map(h => {
      const hc = cs.filter(c => c.hiveId === h.id), inc = hc.filter(checkIncomplete).length;
      const li = levelInfo(h);
      return `<a class="card hive link-card ${stClass(li)}" href="#/visit/${id}/hive/${h.id}">
        ${stBand(li)}
        ${sideView(h)}<div class="code">${code(h.code)}</div>
        <div style="flex:1;min-width:0"><b>${h.name ? esc(h.name) : t('hive_n', { c: codeText(h.code) })}</b>
          <div class="muted">${hc.length ? t('frames_checked', { n: fmtNum(hc.length) }) : t('not_started')}${inc ? ` · <span class="warn-text">${t('incomplete_n', { n: fmtNum(inc) })}</span>` : ''}</div></div>
        ${hc.length ? `<span class="badge ${inc ? 'b-warn' : 'b-ok'}">${hc.length && !inc ? '✓' : '…'}</span>` : ''}
      </a>`;
    }).join('')}
  </div>
  ${v.notes ? `<div class="card"><b>${t('notes')}</b><div>${esc(v.notes)}</div></div>` : ''}
  <div class="row form-actions">
    ${v.status === 'done' ? `<button id="v_reopen">${t('visit_reopen')}</button>` : `<button class="primary" id="v_finish">${t('visit_finish')}</button>`}
  </div>`;
}
function bindVisit(id) {
  const v = Store.get('visits', id);
  bindL0Card(id);
  $('#v_finish')?.addEventListener('click', () => {
    Store.upsert('visits', { id, status: 'done', finishedAt: new Date().toISOString() });
    // یک رویداد متنی در سابقهٔ هر کندوی بازرسی‌شده
    const cs = checksOf(id);
    v.hiveIds.forEach(h => { const n = cs.filter(c => c.hiveId === h).length; if (n) Store.logEvent('visit', h, { visitId: id, frames: n }, v.date); });
    toast(t('saved')); location.hash = '#/visits';
  });
  $('#v_reopen')?.addEventListener('click', () => { Store.upsert('visits', { id, status: 'open' }); route(); });
  if (v?.weather) Weather.daySummary(v.apiaryId, v.startedAt).then(d => {
    const el = $('#wxDay'); if (!el || !d.count) return;
    const span = s => `${fmtTime(s.from)}–${fmtTime(new Date(new Date(s.to).getTime() + 15 * 60000).toISOString())}`;
    el.innerHTML = `${t('wx_cloudy_times')}: ${d.cloudy.length ? d.cloudy.map(span).join('، ') : t('none')}<br>${t('wx_rainy_times')}: ${d.rainy.length ? d.rainy.map(span).join('، ') : t('none')}`;
  }).catch(() => {});
}

// --- کندو در بازرسی: انتخاب قاب روی شکل طبقه‌ها
function viewVisitHive(visitId, hiveId) {
  const v = Store.get('visits', visitId), h = Store.get('hives', hiveId);
  if (!v || !h) return notFound();
  const cs = checksOf(visitId).filter(c => c.hiveId === hiveId);
  const deco = f => { const c = cs.find(x => x.frameId === f.id); return { ...f, w: c?.weight, kind: c ? (checkIncomplete(c) ? 'checked-inc' : 'checked') : f.kind }; };
  const hc = hiveCheckOfVisit(visitId, hiveId);
  return `
  <div class="crumbs"><a href="#/visit/${visitId}">${t('visit_title', { d: fmtDate(v.date) })}</a></div>
  ${hiveStatusLine(h, v.hiveDone?.[hiveId] ? visitId : null)}
  ${l0HiveCard(v, h)}
  ${qcCard(h) ? `<div class="card">${qcCard(h)}</div>` : ''}
  ${(() => { const pf = alertFramesPending(h, visitId); return pf.length ? `<div class="card"><h3>⚠ ${t('fa_title', { n: fmtNum(pf.length) })}</h3><div class="hint">${t('fa_hint')}</div>
    <div class="lay-chips">${pf.map(({ f, a }) => `<a class="chip lv-chip-${a.level}" href="#/visit/${visitId}/frame/${f.id}">${frameTitle(f)}</a>`).join('')}</div></div>` : ''; })()}
  <div class="card row hv-done">${v.hiveDone?.[hiveId]
    ? `<span>✓ ${t('hv_done_at', { t: fmtTime(v.hiveDone[hiveId]) })}</span><span class="spacer"></span><button type="button" class="small" id="hvReopen">${t('hv_reopen')}</button>`
    : `<span class="hint">${t('hv_done_hint')}</span><span class="spacer"></span><button type="button" class="primary small" id="hvDone">✓ ${t('hv_done')}</button>`}</div>
  <div class="card">
    <div class="hint">${t('pick_frame_hint')}</div>
    <div class="legend-checks"><span class="dot dot-checked"></span> ${t('frame_checked')} <span class="dot dot-inc"></span> ${t('frame_incomplete')} <span class="dot dot-todo"></span> ${t('frame_todo')}</div>
    ${h.hiveType ? `<div class="boxes">${boxesOf(h).map((b, i) => boxPair(topView(h, i + 1, { decorate: deco }), hc?.boxes?.[i]?.photoId, i + 1, true)).reverse().join('')}</div>` : typeUnsetBlock(h)}
  </div>
  ${varroaVisitLine(h, visitId)}
  ${h.hiveType ? `<form id="vwForm" class="card" novalidate>
    <h3>${t('weights')}</h3>
    ${weighFields(h, hc)}
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div>
  </form>` : ''}`;
}
function bindVisitHive(visitId, hiveId) {
  bindL0Card(visitId);
  // پایان بازرسی این کندو ← «تعیین وضعیت» فعال؛ «ادامهٔ بازرسی» دوباره باز می‌کند (۱۸۰ الف)
  const setDone = on => { const v = Store.get('visits', visitId), d = { ...(v.hiveDone || {}) }; if (on) d[hiveId] = new Date().toISOString(); else delete d[hiveId]; Store.upsert('visits', { id: visitId, hiveDone: d }); route(); };
  // قاب‌های رنگی بازرسی‌نشده (۲۶۵ الف): هشدار پیش از پایان
  $('#hvDone')?.addEventListener('click', async () => {
    const pf = alertFramesPending(Store.get('hives', hiveId), visitId);
    if (pf.length && !await ask(t('fa_done_q', { n: fmtNum(pf.length) }))) return;
    setDone(true);
  });
  $('#hvReopen')?.addEventListener('click', () => setDone(false));
  const h = Store.get('hives', hiveId), v = Store.get('visits', visitId);
  const saveHc = patch => { const cur = hiveCheckOfVisit(visitId, hiveId); return Store.upsert('hiveChecks', { ...(cur ? { id: cur.id } : { hiveId, visitId, date: v.date, total: null, boxes: boxesOf(h).map(() => ({ w: null, photoId: null })) }), ...patch }); };
  // عکس بالای طبقه (۸۷ الف): بلافاصله ذخیره می‌شود
  bindBoxPairs((box, photoId) => {
    const cur = hiveCheckOfVisit(visitId, hiveId), boxes = (cur?.boxes || boxesOf(h).map(() => ({ w: null, photoId: null }))).map(b => ({ ...b }));
    while (boxes.length < boxesOf(h).length) boxes.push({ w: null, photoId: null });
    boxes[box - 1].photoId = photoId; saveHc({ boxes }); toast(t('saved')); route();
  });
  const wf = $('#vwForm');
  if (wf) wf.onsubmit = e => { e.preventDefault(); const r = readWeighFields(h, hiveCheckOfVisit(visitId, hiveId)); saveHc({ ...r, ...(r.total != null ? weighSnapshot(h) : {}) }); toast(t('saved')); };
  document.querySelectorAll('.box-view[data-hive]').forEach(bv => {
    bv.querySelectorAll('.slot').forEach(g => {
      const go = () => {
        const f = Store.framesOf(hiveId).find(x => x.box === +bv.dataset.box && x.slot === +g.dataset.slot);
        if (!f) { toast(t('empty_slot_msg')); return; }
        location.hash = `#/visit/${visitId}/frame/${f.id}`;
      };
      g.addEventListener('click', go);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  });
}

// --- ثبت قاب: عکس سطح A و B، صدا، یادداشت، علامت‌های سریع
let fc = null;
function viewFrameCheck(visitId, frameId) {
  const v = Store.get('visits', visitId), f = Store.get('frames', frameId), h = f && Store.get('hives', f.hiveId);
  if (!v || !f || !h) return notFound();
  const c = checksOf(visitId).find(x => x.frameId === frameId) || {};
  fc = { visitId, frameId, hiveId: h.id, id: c.id || null, photoA: c.photoA || null, photoB: c.photoB || null, audios: audiosOf(c).map(a => ({ ...a })),
    photoAOrig: c.photoAOrig || null, photoBOrig: c.photoBOrig || null, dropEval: {} };
  const b = boxesOf(h)[f.box - 1];
  const side = (k, label) => `
    <div class="side-cap">
      <div class="row"><b>${label}</b><span class="spacer"></span><span class="badge ${fc['photo' + k] ? 'b-ok' : 'b-warn'}" id="st_${k}">${t(fc['photo' + k] ? 'photo_ok' : 'photo_missing')}</span></div>
      <div class="photo-slot cap" data-side="${k}">
        <img data-media="${fc['photo' + k] || ''}" alt="" ${fc['photo' + k] ? '' : 'hidden'} class="photo zoomable">
        <div class="photo-empty">${k}</div>
        <div class="photo-btns">
          <button type="button" class="primary small" data-cam="${k}">📷 ${t('bee_camera')}</button>
          <label class="btn small" for="gal_${k}">🖼 ${t('gallery')}</label><input type="file" id="gal_${k}" accept="image/*" hidden><input type="file" id="camf_${k}" accept="image/*" capture="environment" hidden>
          <button type="button" class="small" data-edit="${k}" ${fc['photo' + k] ? '' : 'hidden'}>✏ ${t('ed_open')}</button>
          <button type="button" class="small" data-del="${k}" ${fc['photo' + k] ? '' : 'hidden'}>🗑 ${t('remove_photo')}</button>
          <button type="button" class="small primary" data-evlink="${k}" ${fc['photo' + k] ? '' : 'hidden'}>🖌 ${t(c.id && evalOf(c.id, k)?.done ? 'ev_open_done' : 'ev_open')}</button>
        </div>
      </div>
    </div>`;
  return `
  ${hiveStatusLine(h)}
  <div class="row"><h2>${frameTitle(f)}${f.label ? ` <span class="muted">(${esc(localDigits(f.label))})</span>` : ''}</h2><span class="spacer"></span>
    <a class="btn small" href="#/fmove/${f.id}/${visitId}">⇄ ${t('move_frame')}</a></div>
  <div class="muted" style="margin-bottom:8px">${esc(boxTitle(f.box, b))}</div>
  <div class="alert info">${t('camera_tip')}</div>
  <form id="fcForm" class="card" novalidate>
    <div class="caps">${side('A', t('side_a'))}${side('B', t('side_b'))}</div>
    <fieldset><legend>${t('quick_flags')}</legend>
      <div class="checks">${QUICK_FLAGS.map(k => `<label><input type="checkbox" id="qf_${k}" ${c.flags?.[k] ? 'checked' : ''}> ${t('qf_' + k)}</label>`).join('')}</div>
    </fieldset>
    <fieldset><legend>${t('voice_notes')}</legend><div id="fcAud"></div></fieldset>
    <div class="grid">${wField('fc_w', c.weight, t('w_frame'))}</div>
    <label for="fc_note">${t('notes')}</label><textarea id="fc_note">${esc(c.note || '')}</textarea>
    <div class="row form-actions">
      <button class="primary" type="submit">${t('save')}</button>
      <a class="btn" href="#/visit/${visitId}/hive/${h.id}">${t('cancel')}</a>
    </div>
    <div class="hint">${t('nothing_required')}</div>
    ${c.id ? '' : `<div class="hint">${t('ev_after_save')}</div>`}
  </form>`;
}
function bindFrameCheck() {
  const h = Store.get('hives', fc.hiveId), f = Store.get('frames', fc.frameId), b = boxesOf(h)[f.box - 1];
  const aspect = (h.frameW || 482) / ((b.kind === 'half' ? b.frameH : h.frameH) || 232);
  const setPhoto = async (k, id) => {
    fc['photo' + k] = id;
    const slot = document.querySelector(`.photo-slot[data-side="${k}"]`), img = slot.querySelector('img');
    img.src = await Media.url(id); img.hidden = false; slot.classList.add('has-photo');
    const st = $('#st_' + k); st.textContent = t('photo_ok'); st.className = 'badge b-ok';
    document.querySelector(`[data-edit="${k}"]`).hidden = false;
    document.querySelector(`[data-del="${k}"]`).hidden = false;
    document.querySelector(`[data-evlink="${k}"]`).hidden = false;
  };
  // حذف تصویر سطح (۵۶ الف): ارزیابی همان سطح هم هنگام ذخیره حذف نرم می‌شود
  document.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const k = btn.dataset.del, ev = fc.id && evalOf(fc.id, k);
    if (!await ask(ev ? t('photo_del_eval_q') : t('photo_del_q'))) return;
    fc['photo' + k] = null; fc['photo' + k + 'Orig'] = null;
    if (ev) fc.dropEval[k] = ev.id;
    const slot = document.querySelector(`.photo-slot[data-side="${k}"]`), img = slot.querySelector('img');
    img.hidden = true; img.removeAttribute('src'); slot.classList.remove('has-photo');
    const st = $('#st_' + k); st.textContent = t('photo_missing'); st.className = 'badge b-warn';
    btn.hidden = true; document.querySelector(`[data-edit="${k}"]`).hidden = true;
    document.querySelector(`[data-evlink="${k}"]`).hidden = true;
    toast(t('photo_del_pending'));
  });
  // ویرایش تصویر؛ نسخهٔ اصلی همیشه نگه داشته می‌شود
  document.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = async () => {
    const k = btn.dataset.edit, cur = fc['photo' + k];
    if (!cur) return;
    const orig = fc['photo' + k + 'Orig'] || cur;
    const blob = await ImageEditor.open(await Media.url(cur), { aspect, frameMm: [h.frameW || 482, (b.kind === 'half' ? b.frameH : h.frameH) || 232], originalSrc: await Media.url(orig) });
    if (!blob) return;
    fc['photo' + k + 'Orig'] = orig;
    const id = await Media.addBlob(blob);
    await setPhoto(k, id);
  });
  document.querySelectorAll('[data-cam]').forEach(btn => btn.onclick = async () => {
    const k = btn.dataset.cam;
    const blob = await BeeCamera.capture({ aspect, label: `${t('frame_title', { b: fmtNum(f.box), s: fmtNum(f.slot) })} · ${t(k === 'A' ? 'side_a' : 'side_b')}` });
    if (blob === 'fallback') { $('#camf_' + k).click(); return; } // دوربین گوشی؛ ورودی جدا از گالری
    if (blob) { try { fc['photo' + k + 'Orig'] = null; await setPhoto(k, await Media.addImage(blob)); } catch (err) { photoError(err); } }
  });
  ['A', 'B'].forEach(k => $('#gal_' + k).onchange = $('#camf_' + k).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (file) { try { fc['photo' + k + 'Orig'] = null; await setPhoto(k, await Media.addImage(file)); } catch (err) { photoError(err); } }
  });
  document.querySelectorAll('img.zoomable').forEach(img => img.onclick = () => img.src && openLightbox(img.src));
  // یادداشت‌های صوتی (۳۰۱ الف)
  bindAudioList('fca', fc.audios, $('#fcAud'));
  // ارزیابی از همان عکس اول: ثبت قاب ذخیره و صفحهٔ ارزیابی باز می‌شود
  document.querySelectorAll('[data-evlink]').forEach(btn => btn.onclick = () => {
    const k = btn.dataset.evlink; if (!fc['photo' + k]) return;
    const id = saveCheck(); location.hash = `#/eval/${id}/${k}`;
  });
  const saveCheck = () => {
    const rec2 = {
      visitId: fc.visitId, hiveId: fc.hiveId, frameId: fc.frameId, box: f.box, slot: f.slot,
      photoA: fc.photoA, photoB: fc.photoB, photoAOrig: fc.photoAOrig, photoBOrig: fc.photoBOrig, audios: fc.audios, audioId: null, note: $('#fc_note').value.trim(),
      flags: Object.fromEntries(QUICK_FLAGS.map(k => [k, $('#qf_' + k).checked])), checkedAt: new Date().toISOString(), weight: wParse($('#fc_w').value),
    };
    if (fc.id) rec2.id = fc.id;
    fc.id = Store.upsert('frameChecks', rec2).id;
    Object.entries(fc.dropEval).forEach(([k, id]) => { Store.remove('frameEvals', id); Store.logEvent('photo_removed', fc.hiveId, { side: k, box: f.box, slot: f.slot }); });
    fc.dropEval = {};
    toast(checkIncomplete(rec2) ? t('saved_incomplete') : t('saved'));
    return fc.id;
  };
  $('#fcForm').onsubmit = e => {
    e.preventDefault();
    saveCheck();
    location.hash = `#/visit/${fc.visitId}/hive/${fc.hiveId}`;
  };
}

// --- دوربین زنبوریار: کادر راهنما هم‌نسبت با قاب، فلش خودکار (هر جا دستگاه اجازه دهد)
const BeeCamera = (() => {
  let stream = null;
  // aspect: نسبت کادر راهنما (بدون aspect، بدون کادر)؛ facing: 'environment' (پشت) یا 'user' (جلو، برای پروفایل)
  async function capture({ aspect, label, facing = 'environment' }) {
    if (!navigator.mediaDevices?.getUserMedia) return 'fallback';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
    } catch { return 'fallback'; }
    const ov = $('#cam'), video = ov.querySelector('video'), guide = ov.querySelector('.cam-guide');
    ov.querySelector('.cam-label').textContent = label;
    ov.querySelector('.cam-close').textContent = t('cam_close');
    ov.querySelector('.cam-shot').setAttribute('aria-label', t('cam_shot'));
    ov.querySelector('.cam-torch').title = t('cam_torch');
    ov.querySelector('.cam-noflash').textContent = t('cam_noflash');
    video.srcObject = stream; ov.hidden = false;
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    const torchBtn = ov.querySelector('.cam-torch');
    let torch = false;
    const setTorch = async on => { try { await track.applyConstraints({ advanced: [{ torch: on }] }); torch = on; torchBtn.classList.toggle('on', on); } catch {} };
    torchBtn.hidden = !caps.torch;
    ov.querySelector('.cam-noflash').hidden = !!caps.torch;
    if (caps.torch) await setTorch(true);
    torchBtn.onclick = () => setTorch(!torch);
    // کادر راهنما با نسبت ابعاد قاب، تا حد امکان بزرگ داخل تصویر
    guide.hidden = !aspect;
    const fit = () => {
      if (!aspect) return;
      const r = ov.querySelector('.cam-view').getBoundingClientRect(), pad = 0.92;
      let w = r.width * pad, hh = w / aspect;
      if (hh > r.height * pad) { hh = r.height * pad; w = hh * aspect; }
      Object.assign(guide.style, { width: w + 'px', height: hh + 'px' });
    };
    fit(); window.addEventListener('resize', fit);
    const result = await new Promise(res => {
      ov.querySelector('.cam-shot').onclick = () => {
        const c = document.createElement('canvas');
        c.width = video.videoWidth; c.height = video.videoHeight;
        c.getContext('2d').drawImage(video, 0, 0);
        c.toBlob(b => res(b), 'image/jpeg', 0.92);
      };
      ov.querySelector('.cam-close').onclick = () => res(null);
    });
    window.removeEventListener('resize', fit);
    if (torch) await setTorch(false);
    stream.getTracks().forEach(tr => tr.stop()); stream = null;
    ov.hidden = true; video.srcObject = null;
    return result;
  }
  return { capture };
})();

// --- سطوح در انتظار ارزیابی (برای ارزیابی در فرصت آزاد)
function viewPending() {
  const list = pendingSides();
  return `<h2>${t('pending_title', { n: fmtNum(list.length) })}</h2>
  <div class="hint" style="margin-bottom:10px">${t('pending_hint')}</div>
  ${list.length ? list.map(({ c, side }) => {
    const h = Store.get('hives', c.hiveId), v = Store.get('visits', c.visitId);
    return `<a class="pick" href="#/eval/${c.id}/${side}"><span class="code">${code(h?.code)}</span>
      <span class="pick-main"><b>${t('ev_title', { b: fmtNum(c.box), s: fmtNum(c.slot), side })}</b><span class="muted">${v ? fmtDate(v.date) : ''} · ${esc(Store.get('apiaries', h?.apiaryId)?.name)}</span></span>
      ${h ? levelBadge(levelOf(h)) : ''}</a>`;
  }).join('') : `<div class="card empty">${t('pending_none')}</div>`}`;
}
