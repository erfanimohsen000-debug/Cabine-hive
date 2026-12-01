'use strict';
// قاب‌ها و وزن (نسخهٔ ۲ دور ۴): شناسهٔ قاب، جابه‌جایی قاب با شکل طبقه‌ها، انبار قاب‌ها،
// وزن کندو/طبقه/قاب، عکس بالای هر طبقه کنار شکل آن.

// --- واحد وزن را زنبوردار در تنظیمات تعیین می‌کند (۸۵)؛ ذخیره همیشه به کیلوگرم
const LB = 0.45359237;
const wUnit = () => Settings.v.weightUnit || 'kg';
const wConv = kg => +(wUnit() === 'lb' ? kg / LB : kg).toFixed(2);
const wText = kg => kg == null ? '—' : `${fmtNum(wConv(kg))} ${t('unit_' + wUnit())}`;
const wInput = kg => kg == null ? '' : wConv(kg);
const wParse = v => { const n = num(String(v).trim()); return n == null || isNaN(n) ? null : +(wUnit() === 'lb' ? n * LB : n).toFixed(3); };
const wField = (id, kg, label) => `<div><label for="${id}">${label} (${t('unit_' + wUnit())})</label><input id="${id}" type="number" min="0" step="0.01" inputmode="decimal" dir="ltr" value="${wInput(kg)}"></div>`;

// --- شناسهٔ قاب (۹۶): حداکثر ۸ رقم، فقط عدد، یکتا میان همهٔ قاب‌های زنبوردار
const frameTitle = f => `${t('frame_title', { b: fmtNum(f.box), s: fmtNum(f.slot) })}${f.code ? ` · <span class="fcode">#${localDigits(f.code)}</span>` : ''}`;
function frameCodeError(code, frameId) {
  if (!code) return null;
  if (!/^\d{1,8}$/.test(code)) return t('fcode_bad');
  if (Store.live('frames').some(f => f.id !== frameId && f.status !== 'retired' && f.code === code)) return t('fcode_dup', { c: localDigits(code) });
  return null;
}
const toAsciiDigits = s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();

function viewFrameCodes(hiveId) {
  const h = Store.get('hives', hiveId);
  if (!h) return notFound();
  const frames = Store.framesOf(h.id).sort((a, b) => (a.box - b.box) || (a.slot - b.slot));
  return `
  ${hiveStatusLine(h)}
  <h2>${t('fcodes_title')}</h2>
  <form id="codesForm" class="card" novalidate>
    <div class="hint">${t('fcodes_hint')}</div>
    ${frames.length ? `<div class="table-wrap"><table>${frames.map(f => `<tr><td>${t('frame_title', { b: fmtNum(f.box), s: fmtNum(f.slot) })}</td>
      <td><input data-fid="${f.id}" inputmode="numeric" maxlength="8" dir="ltr" value="${esc(f.code || '')}" style="max-width:140px"></td></tr>`).join('')}</table></div>`
      : `<div class="muted">${t('no_frames')}</div>`}
    <div id="codesErr" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/hive/${h.id}">${t('cancel')}</a></div>
  </form>`;
}
function bindFrameCodes(hiveId) {
  $('#codesForm').onsubmit = e => {
    e.preventDefault();
    const inputs = [...document.querySelectorAll('[data-fid]')], ids = new Set(inputs.map(i => i.dataset.fid)), seen = new Set();
    const others = new Set(Store.live('frames').filter(f => !ids.has(f.id) && f.status !== 'retired' && f.code).map(f => f.code));
    for (const el of inputs) {
      const c = toAsciiDigits(el.value);
      const err = !c ? null : !/^\d{1,8}$/.test(c) ? t('fcode_bad') : others.has(c) || seen.has(c) ? t('fcode_dup', { c: localDigits(c) }) : null;
      if (err) { const box = $('#codesErr'); box.textContent = err; box.hidden = false; el.focus(); return; }
      if (c) seen.add(c);
    }
    inputs.forEach(el => {
      const f = Store.get('frames', el.dataset.fid), c = toAsciiDigits(el.value) || null;
      if ((f.code || null) !== c) { logChanges(f.hiveId, 'frame', { code: f.code || null }, { code: c }, ['code'], { frameId: f.id, box: f.box, slot: f.slot }); Store.upsert('frames', { id: f.id, code: c }); }
    });
    toast(t('saved')); location.hash = '#/hive/' + hiveId;
  };
}

// --- انبار قاب‌ها (۹۵ ج): قاب‌هایی که از کندو برداشته شده‌اند ولی کنار گذاشته نشده‌اند
const storedFrames = () => Store.live('frames').filter(f => f.status === 'stored');
function storeFrame(id, w) {
  const f = Store.get('frames', id);
  Store.upsert('frames', { id, status: 'stored', box: null, slot: null, storedAt: todayISO() });
  Store.logEvent('frame_store', f.hiveId, { frameId: id, box: f.box, slot: f.slot, ...(w != null ? { w } : {}) });
}
// قرار دادن قاب در جایگاه (از کندوی دیگر، همین کندو، یا انبار) با ثبت سابقه
// w: وزن قاب (۱۶۸، ۱۷۶) — همان لحظه در صفحهٔ جابه‌جایی پرسیده می‌شود
function placeFrame(id, toId, box, slot, w) {
  const f = Store.get('frames', id), from = Store.get('hives', f.hiveId), W = w != null ? { w } : {};
  Store.upsert('frames', { id, hiveId: toId, box, slot, status: 'active' });
  if (f.status === 'stored') Store.logEvent('frame_unstore', toId, { frameId: id, box, slot, ...W });
  else if (from && from.id === toId) Store.logEvent('frame_move', toId, { frameId: id, box, slot, fromBox: f.box, fromSlot: f.slot });
  else {
    if (from) Store.logEvent('frame_move_out', from.id, { frameId: id, to: toId, ...W });
    Store.logEvent('frame_move_in', toId, { frameId: id, from: from?.id, box, slot, ...W });
  }
}
function viewFrameStore() {
  const list = storedFrames().sort((a, b) => (b.storedAt || '').localeCompare(a.storedAt || ''));
  return `
  <h2>${t('fstore_title')}</h2>
  <div class="hint" style="margin-bottom:8px">${t('fstore_hint')}</div>
  ${list.length ? list.map(f => {
    const h = Store.get('hives', f.hiveId);
    return `<div class="card row">
      <div style="flex:1;min-width:0"><b>${f.code ? '#' + localDigits(f.code) : t(FRAME_KINDS[f.kind] || 'frame')}</b>
        <div class="muted">${t('fstore_from', { h: h ? esc(hiveLabel(h)) : '—', d: fmtDate(f.storedAt) })}</div></div>
      <a class="btn small primary" href="#/fmove/${f.id}">${t('fstore_place')}</a>
      <button type="button" class="small danger" data-retire="${f.id}">${t('retire_frame')}</button>
    </div>`;
  }).join('') : `<div class="card empty">${t('fstore_empty')}</div>`}`;
}
function bindFrameStore() {
  document.querySelectorAll('[data-retire]').forEach(b => b.onclick = async () => {
    if (!await ask(t('retire_frame') + '?')) return;
    const f = Store.get('frames', b.dataset.retire);
    Store.upsert('frames', { id: f.id, status: 'retired', retiredReason: 'removed', retiredAt: todayISO() });
    Store.logEvent('frame_retire', f.hiveId, { frameId: f.id, reason: 'removed', fromStore: true });
    toast(t('frame_retired')); route();
  });
}

// --- جابه‌جایی قاب (۷۵ د، ۹۵): انتخاب کندو ← شکل طبقه‌ها ← لمس جایگاه.
// جایگاه خالی: انتقال. جایگاه پر: پرسش اطمینان؛ سپس قاب آن جایگاه «به انبار» یا «تغییر محل» (پیش‌فرض همان کندو).
let fm = null;
function viewFrameMove(frameId, visitId) {
  const f = Store.get('frames', frameId);
  if (!f || f.status === 'retired') return notFound();
  const from = f.status === 'stored' ? null : Store.get('hives', f.hiveId);
  if (!fm || fm.id !== frameId) fm = { id: frameId, visitId, hiveId: from?.id || Store.live('hives').find(h => h.status === 'active' && h.hiveType)?.id, plan: null };
  const hives = Store.apiaries().flatMap(ap => Store.hivesOf(ap.id).filter(h => h.status === 'active' && h.hiveType).map(h => ({ h, ap })));
  const moving = fm.plan ? Store.get('frames', fm.plan.displaced) : f;
  const target = Store.get('hives', fm.hiveId);
  return `
  ${from ? hiveStatusLine(from) : ''}
  <h2>${t(fm.plan ? 'fm_title_displaced' : 'fm_title')}</h2>
  <div class="card">
    <div class="muted">${moving.status === 'stored' ? t('fm_from_store') : frameTitle(moving)}</div>
    ${fm.plan ? `<div class="alert info">${t('fm_displaced_hint')}</div>` : `<div class="hint">${t('fm_hint')}</div>`}
    ${from && hasFoulbrood(from) ? `<div class="alert crit">${t('fb_block')}</div>` : ''}
    ${!fm.plan && target && (f.status === 'stored' || target.id !== f.hiveId) && [from, target].some(x => x && hiveChecksOf(x.id).some(c => c.total != null))
      ? `<div class="grid">${wField('fm_w', frameLastWeight(f.id), t('fm_weight'))}</div><div class="hint">${t('fw_hint')}</div>` : ''}
    <label for="fm_h">${t('move_frame_to_hive')}</label>
    <select id="fm_h">${hives.map(({ h, ap }) => `<option value="${h.id}" ${h.id === fm.hiveId ? 'selected' : ''}>${esc(ap.name)} — ${esc(hiveLabel(h))}</option>`).join('')}</select>
    ${target ? `<div class="boxes" style="margin-top:10px">${boxesOf(target).map((b, i) => {
      const present = new Map(Store.framesOf(target.id).filter(x => x.box === i + 1).map(x => [x.slot, x]));
      if (fm.plan) { // جای قاب منتقل‌شده پر و جای قبلی آن خالی دیده می‌شود
        if (f.hiveId === target.id && f.box === i + 1 && f.status !== 'stored') present.delete(f.slot);
        if (fm.plan.to === target.id && fm.plan.box === i + 1) present.set(fm.plan.slot, { ...f, kind: 'moving' });
      } else if (f.hiveId === target.id && f.box === i + 1 && f.status !== 'stored') present.set(f.slot, { ...f, kind: 'moving' });
      return `<div class="box-view fm-box" data-box="${i + 1}"><div class="section-title">${esc(boxTitle(i + 1, b))}</div>
        ${topViewSvg({ layout: b.layout, slots: b.slots, present, boxNo: i + 1, half: b.kind === 'half', excluder: b.excluder })}</div>`;
    }).reverse().join('')}</div>` : ''}
    <div class="legend-checks"><span class="dot" style="background:var(--act)"></span> ${t('fm_moving')}</div>
    <div class="row form-actions">
      ${fm.plan ? `<button type="button" id="fm_tostore">${t('fm_to_store')}</button>` : ''}
      <a class="btn" href="${fmBack(f)}" id="fm_cancel">${t('cancel')}</a>
    </div>
  </div>`;
}
const fmBack = f => fm?.visitId ? `#/visit/${fm.visitId}/hive/${f.hiveId}` : f.status === 'stored' ? '#/store' : '#/frame/' + f.id;
function bindFrameMove(frameId) {
  const f = Store.get('frames', frameId);
  $('#fm_h').onchange = e => { fm.hiveId = e.target.value; fm.w = $('#fm_w')?.value; route(); };
  if ($('#fm_w') && fm.w != null) $('#fm_w').value = fm.w;
  const W = () => $('#fm_w') ? wParse($('#fm_w').value) : null;
  $('#fm_cancel').addEventListener('click', () => { fm = null; });
  const done = toHive => { const back = fm.visitId ? `#/visit/${fm.visitId}/hive/${toHive}` : '#/hive/' + toHive; fm = null; toast(t('frame_moved')); location.hash = back; };
  $('#fm_tostore')?.addEventListener('click', () => {
    const p = fm.plan; storeFrame(p.displaced); placeFrame(frameId, p.to, p.box, p.slot, fm.planW); done(p.to);
  });
  document.querySelectorAll('.fm-box').forEach(bv => bv.querySelectorAll('.slot').forEach(g => g.addEventListener('click', async () => {
    const box = +bv.dataset.box, slot = +g.dataset.slot, to = Store.get('hives', fm.hiveId);
    const from = f.status === 'stored' ? null : Store.get('hives', f.hiveId);
    if (from && hasFoulbrood(from) && to.id !== from.id) { toast(t('fb_block')); return; } // اولویت ۱: جلوگیری از انتقال بیماری
    if (fm.plan) { // جای قاب جابه‌جاشده: فقط جایگاه خالی
      const p = fm.plan;
      const occupied = (p.to === to.id && p.box === box && p.slot === slot) ||
        Store.framesOf(to.id).some(x => x.box === box && x.slot === slot && x.id !== f.id && x.id !== p.displaced);
      if (occupied) { toast(t('slot_taken')); return; }
      placeFrame(frameId, p.to, p.box, p.slot, fm.planW); placeFrame(p.displaced, to.id, box, slot); done(p.to); return;
    }
    if (f.hiveId === to.id && f.box === box && f.slot === slot && f.status !== 'stored') return;
    const other = Store.framesOf(to.id).find(x => x.box === box && x.slot === slot);
    if (!other) { placeFrame(frameId, to.id, box, slot, W()); done(to.id); return; }
    if (!await ask(t('fm_sure'))) return; // «نه»: جای دیگری انتخاب شود
    const choice = await chooseDisplaced();
    if (!choice) return;
    if (choice === 'store') {
      if (hasFoulbrood(to)) { toast(t('fb_block')); return; }
      storeFrame(other.id); placeFrame(frameId, to.id, box, slot, W()); done(to.id); return;
    }
    fm.planW = W(); fm.plan = { to: to.id, box, slot, displaced: other.id }; route();
  })));
}
// قاب جایگاه پر: حذف (به انبار) یا تغییر محل
function chooseDisplaced() {
  return new Promise(res => {
    const d = $('#dlg'); d.hidden = false;
    $('#dlgMsg').innerHTML = `<b>${t('fm_displaced_q')}</b><div class="lvl-pick">
      <button type="button" class="primary" data-c="move">${t('fm_relocate')}</button><button type="button" data-c="store">${t('fm_store')}</button></div>`;
    $('#dlgOk').hidden = true; $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; $('#dlgOk').hidden = false; res(v); };
    $('#dlgNo').onclick = () => done(null);
    $('#dlgMsg').querySelectorAll('[data-c]').forEach(b => b.onclick = () => done(b.dataset.c));
  });
}

// --- وزن و عکس بالای طبقه در هر بازرسی (۸۷ الف، ۹۲) و وزن‌کشی جداگانه
// جدول hiveChecks: { hiveId, visitId (یا null برای وزن‌کشی جداگانه), date, total, boxes: [{ w, photoId }] }
const hiveChecksOf = hiveId => Store.live('hiveChecks').filter(x => x.hiveId === hiveId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
const hiveCheckOfVisit = (visitId, hiveId) => Store.live('hiveChecks').find(x => x.visitId === visitId && x.hiveId === hiveId);
const latestBoxPhoto = (hiveId, box) => hiveChecksOf(hiveId).map(x => x.boxes?.[box - 1]?.photoId).find(Boolean) || null;
// آخرین وزن ثبت‌شدهٔ هر قاب (برای نمایش روی شکل)
function lastFrameWeights(hiveId, visitId) {
  const m = new Map();
  Store.live('frameChecks').filter(c => c.hiveId === hiveId && c.weight != null && (!visitId || c.visitId === visitId))
    .sort((a, b) => (a.checkedAt || '').localeCompare(b.checkedAt || '')).forEach(c => m.set(c.frameId, c.weight));
  return m;
}

// شکل طبقه کنار عکس بالای آن؛ لمس هر کدام آن را بزرگ‌تر می‌کند
function boxPair(inner, photoId, box, editable) {
  return `<div class="box-pair${photoId ? ' has-bp' : ''}" data-box="${box}">
    <div class="bp-photo">
      ${photoId ? `<img data-media="${photoId}" alt="" hidden>` : `<div class="bp-empty">${t('box_photo')}</div>`}
      ${editable ? `<div class="bp-btns"><label class="btn small" for="bpc_${box}">📷</label><input type="file" id="bpc_${box}" accept="image/*" capture="environment" hidden>
        <label class="btn small" for="bpg_${box}">🖼</label><input type="file" id="bpg_${box}" accept="image/*" hidden>
        ${photoId ? `<button type="button" class="small" data-bpdel="${box}">🗑</button>` : ''}</div>` : ''}
    </div>
    <div class="bp-schem">${inner}</div>
  </div>`;
}
function bindBoxPairs(onPhoto) {
  document.querySelectorAll('.box-pair').forEach(p => {
    const img = p.querySelector('.bp-photo img');
    img?.addEventListener('click', () => { if (p.classList.contains('photo-big')) openLightbox(img.src); else p.classList.add('photo-big'); });
    // وقتی عکس بزرگ است، لمس شکل فقط آن را دوباره بزرگ می‌کند (نه باز کردن قاب)
    p.querySelector('.bp-schem').addEventListener('click', e => { if (p.classList.contains('photo-big')) { e.stopPropagation(); e.preventDefault(); p.classList.remove('photo-big'); } }, true);
    if (!onPhoto) return;
    const box = +p.dataset.box;
    const pick = async e => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file) return;
      try { onPhoto(box, await Media.addImage(file)); } catch (err) { photoError(err); }
    };
    p.querySelector(`#bpc_${box}`).onchange = pick; p.querySelector(`#bpg_${box}`).onchange = pick;
    p.querySelector(`[data-bpdel="${box}"]`)?.addEventListener('click', async () => { if (await ask(t('photo_del_q'))) onPhoto(box, null); });
  });
}

// فرم وزن (بازرسی یا وزن‌کشی جداگانه)
// فقط وزن کل کندو (۱۵۹)؛ وزن طبقه‌ها پرسیده نمی‌شود (مقدارهای قبلی پاک نمی‌شوند)
function weighFields(h, rec) {
  return `<div class="grid">${wField('w_total', rec?.total, t('w_total'))}</div>
    <div class="hint">${t('w_hint')}</div>`;
}
const readWeighFields = (h, prev) => ({
  total: wParse($('#w_total').value),
  boxes: boxesOf(h).map((b, i) => ({ w: prev?.boxes?.[i]?.w ?? null, photoId: prev?.boxes?.[i]?.photoId || null })),
});
function viewWeigh(hiveId) {
  const h = Store.get('hives', hiveId);
  if (!h) return notFound();
  return `
  ${hiveStatusLine(h)}
  <h2>${t('weigh_title')}</h2>
  <form id="weighForm" class="card" novalidate>
    <div><label>${t('w_date_l')}</label>${dateField('w_date', todayISO())}</div>
    ${weighFields(h, null)}
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/hive/${h.id}">${t('cancel')}</a></div>
  </form>`;
}
function bindWeigh(hiveId) {
  const h = Store.get('hives', hiveId);
  $('#weighForm').onsubmit = e => {
    e.preventDefault();
    const r = readWeighFields(h, null);
    if (r.total == null) { toast(t('w_empty')); return; }
    Store.upsert('hiveChecks', { hiveId, visitId: null, date: $('#w_date').value || todayISO(), ...r, ...weighSnapshot(h) });
    Store.logEvent('weigh', hiveId, { total: r.total }, $('#w_date').value || todayISO());
    toast(t('saved')); location.hash = '#/hive/' + hiveId;
  };
}
// کارت وزن در صفحهٔ کندو: فقط وزن ناخالص کل کندو (۱۰۷، ۱۵۹) و رشد واقعی (۱۶۸)
function weightCard(h) {
  const list = hiveChecksOf(h.id).filter(x => x.total != null);
  const g = realGrowth(h), lastG = g.steps[g.steps.length - 1];
  // دست‌کم ۵ وزن‌کشی آخر: وزن ناخالص (ترازو) و وزن خالص (۲۳۳، ۲۷۰)
  return `<div class="card">
    <div class="row"><h3>${t('weights')}</h3><span class="spacer"></span><a class="btn small" href="#/hive/${h.id}/weigh">⚖ ${t('weigh_new')}</a></div>
    ${list.length ? `<div class="table-wrap"><table>
        <tr><th>${t('date')}</th><th class="num">${t('w_gross')}</th><th class="num">${t('w_net')}</th></tr>
        ${list.slice(0, 5).map(x => `<tr><td>${fmtDate(x.date)}${x.at ? ` <span class="muted">${fmtTime(x.at)}</span>` : ''}${x.visitId ? ` <span class="muted">· ${t('w_in_visit')}</span>` : ''}</td>
          <td class="num">${wText(x.total)}</td><td class="num">${netOf(x) != null ? wText(netOf(x)) : `<span class="muted">${x.tare === undefined ? '—' : t('eq_incomplete')}</span>`}</td></tr>`).join('')}
      </table></div>
      ${lastG ? `<div>${t('w_real_step')}: <b>${wSigned(lastG.real)}</b>${lastG.net ? '' : ` <span class="muted">(${t('w_real_gross')})</span>`}${lastG.frames ? ` <span class="muted">(${t('w_frames_adj', { w: wSigned(lastG.adj), n: fmtNum(lastG.frames) })})</span>` : ''}${lastG.unknown ? ` <span class="warn-text">${t('w_frames_unknown')}</span>` : ''}</div>` : ''}
      <div class="hint">${t('w_before_feed')}</div>`
      : `<div class="muted">${t('w_none')}</div>`}
  </div>`;
}

// --- وزن قاب افزوده یا برداشته (۱۵۹، ۱۶۸): مثلاً قاب بافته‌شده (پوکه) به‌جای قاب خام وزن کندو را بالا می‌برد؛
// این وزن از تغییر وزن کل کم یا به آن افزوده می‌شود تا «رشد واقعی» کلنی جدا دیده شود.
const FRAME_IN = ['frame_add', 'frame_move_in', 'frame_unstore'], FRAME_OUT = ['frame_move_out', 'frame_store', 'frame_retire'];
// وزن ناگفته: آخرین وزن ثبت‌شدهٔ همان قاب (یا وزن قاب خالیِ کندو برای قاب تازه) به‌جای آن؛ پنجرهٔ جدا باز نمی‌شود (۱۷۶)
function fillFrameWeight(e) {
  if (!e.hiveId || !e.data?.frameId || e.data.fromStore || e.data.w != null || ![...FRAME_IN, ...FRAME_OUT].includes(e.type)) return;
  const w = frameLastWeight(e.data.frameId) ?? (e.type === 'frame_add' ? Store.get('hives', e.hiveId)?.frameTare : null);
  if (w != null) Store.upsert('events', { id: e.id, data: { ...e.data, w } });
}
// آخرین وزن ثبت‌شدهٔ یک قاب (بازرسی یا افزودن/برداشتن قبلی)
function frameLastWeight(frameId) {
  const c = Store.live('frameChecks').filter(x => x.frameId === frameId && x.weight != null).sort((a, b) => (b.checkedAt || '').localeCompare(a.checkedAt || ''))[0];
  const e = Store.live('events').filter(x => x.data?.frameId === frameId && x.data.w != null).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))[0];
  return [c && { w: c.weight, k: c.checkedAt }, e && { w: e.data.w, k: e.createdAt }].filter(Boolean).sort((a, b) => (b.k || '').localeCompare(a.k || ''))[0]?.w ?? null;
}
const wSigned = kg => kg == null ? '—' : (kg > 0 ? '+' : '') + wText(kg);
// رشد واقعی: تغییر وزن کل میان دو وزن‌کشی، منهای وزن قاب‌های افزوده و به‌علاوهٔ قاب‌های برداشته در همان فاصله
function realGrowth(h) {
  const key = x => (x.date || '') + (x.createdAt || '');
  const ws = hiveChecksOf(h.id).filter(x => x.total != null).slice().reverse();
  const evs = Store.eventsOf(h.id).filter(e => e.data?.frameId && !e.data.fromStore && [...FRAME_IN, ...FRAME_OUT].includes(e.type));
  const steps = []; let cum = 0;
  for (let i = 1; i < ws.length; i++) {
    const a = key(ws[i - 1]), b = key(ws[i]), between = evs.filter(e => key(e) > a && key(e) <= b);
    const adj = between.reduce((s, e) => s + (e.data.w == null ? 0 : FRAME_IN.includes(e.type) ? -e.data.w : e.data.w), 0);
    // با وزن لوازم هر دو وزن‌کشی: تغییر لوازم غیر از قاب‌ها (مثلاً شربت‌خوری یا طبقهٔ تازه) هم کم می‌شود (۲۷۰)
    const A = ws[i - 1], B = ws[i], net = A.tareOk && B.tareOk && A.tare != null && B.tare != null;
    const other = net ? (B.tare - B.tareFrames) - (A.tare - A.tareFrames) : 0;
    const real = +(B.total - A.total + adj - other).toFixed(3); cum = +(cum + real).toFixed(3);
    steps.push({ date: B.date, real, adj: +adj.toFixed(3), cum, frames: between.length, unknown: between.some(e => e.data.w == null), net });
  }
  return { steps, marks: [...new Set(evs.map(e => e.date))] };
}
