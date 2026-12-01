'use strict';
// پرونده و گزارش (نسخهٔ ۴ دور ۴): پروندهٔ کامل هر کندو بر اساس تاریخ و دسته، گزارش نمودار/جدول در طول زمان،
// خروجی اکسل (در گوگل شیت هم باز می‌شود)، PDF (چاپ مرورگر) و ZIP (اکسل + گزارش + عکس‌ها و صداها)، پروفایل زنبوردار.

// --- ثبت تغییر وضعیت کندو (برای سابقه و گزارش): هر بار که رنگ وضعیت عوض شود یک رویداد
function recordStatuses() {
  Store.live('hives').filter(h => h.status === 'active').forEach(h => {
    const li = levelInfo(h), last = Store.eventsOf(h.id).find(e => e.type === 'status');
    if (last?.data?.level !== li.level) Store.logEvent('status', h.id, { level: li.level, source: li.source, reason: li.source === 'queen' ? queenReason(li.queen) : li.source === 'qcell' ? 'st_qcell' : li.source === 'case' ? 'st_case' : null });
  });
}

// --- پروندهٔ کندو (۸۲): همهٔ اطلاعات از لحظهٔ ایجاد، دسته‌بندی‌شده و بر اساس تاریخ
const mediaNames = new Map(); // شناسهٔ فایل ← نام لاتین بخش و تاریخ برای خروجی
const FILE_CATS = ['specs', 'status', 'inspection', 'evaluation', 'population', 'health', 'weight', 'tasks', 'media'];
function pctText(s, k) { return s.comb ? fmtNum((100 * (s.area[k] || 0) / s.comb).toFixed(1)) + '٪' : '—'; }
function hiveFile(h) {
  const out = [], add = (date, cat, text, media = []) => out.push({ date: (date || '').slice(0, 10), cat, text, media: media.filter(Boolean) });
  add(h.createdAt, 'specs', t('rf_created', { c: codeText(h.code) }), [h.photoId, h.queenPhotoId]);
  mediaNames.set(h.photoId, 'hive_photo'); mediaNames.set(h.queenPhotoId, 'queen_photo');
  Store.eventsOf(h.id).forEach(e => {
    if (['visit', 'weigh', 'case_open', 'hive_create'].includes(e.type)) return; // در دسته‌های دیگر آمده‌اند
    const isStatus = e.type === 'status' || (e.type === 'change' && e.data?.changes?.some(c => c.field === 'manualLevel'));
    add(e.date, isStatus ? 'status' : ['treatment', 'varroa_test'].includes(e.type) ? 'health' : e.type.startsWith('task_') ? 'tasks' : 'specs', esc(eventText(e)));
  });
  // بازدیدی که فقط لایهٔ صفر دارد (بدون ثبت قاب)
  const withChecks = new Set(hiveVisits(h).map(vx => vx.visit.id));
  Store.live('visits').filter(v => v.hiveIds?.includes(h.id) && !withChecks.has(v.id) && v.l0?.hives?.[h.id]).forEach(v => {
    const x = v.l0.hives[h.id];
    add(v.date, 'inspection', t('l0_short') + ': ' + esc(l0Summary(x, L0_HIVE) || t('l0_saved')), audiosOf(x).map(a => a.id));
    audiosOf(x).forEach((a, i) => mediaNames.set(a.id, `inspection_${v.date}_layer0_voice${i + 1}`));
  });
  hiveVisits(h).forEach(vx => {
    const v = vx.visit, d = v.date, cs = vx.checks;
    const flags = QUICK_FLAGS.filter(k => cs.some(c => c.flags?.[k])).map(k => t('qf_' + k));
    const notes = [v.notes, ...cs.map(c => c.note)].filter(Boolean).map(esc);
    const hc = hiveCheckOfVisit(v.id, h.id);
    const l0h = l0Of(v, h.id), l0a = l0Of(v, null), l0 = [l0Summary(l0h, L0_HIVE), l0Summary(l0a, L0_APIARY)].filter(Boolean).join(' · ');
    add(d, 'inspection', t('rf_insp', { n: fmtNum(cs.length), i: fmtNum(cs.filter(checkIncomplete).length) }) + (flags.length ? ' · ' + flags.join('، ') : '') + (notes.length ? ' · ' + notes.join(' / ') : '') + (l0 ? ' · ' + t('l0_short') + ': ' + esc(l0) : ''),
      [...cs.flatMap(c => [c.photoA, c.photoB, ...audiosOf(c).map(a => a.id)]), ...(hc?.boxes || []).map(b => b.photoId), ...audiosOf(l0h).map(a => a.id), ...audiosOf(l0a).map(a => a.id)].filter(Boolean));
    audiosOf(l0h).forEach((a, i) => mediaNames.set(a.id, `inspection_${d}_layer0_voice${i + 1}`));
    audiosOf(l0a).forEach((a, i) => mediaNames.set(a.id, `inspection_${d}_apiary_voice${i + 1}`));
    // نام عکس‌ها در خروجی (۱۶۳ ب): بخش + تاریخ + طبقه/قاب/سطح، با حروف لاتین
    cs.forEach(c => { mediaNames.set(c.photoA, `inspection_${d}_box${c.box}_frame${c.slot}_A`); mediaNames.set(c.photoB, `inspection_${d}_box${c.box}_frame${c.slot}_B`); audiosOf(c).forEach((a, i) => mediaNames.set(a.id, `inspection_${d}_box${c.box}_frame${c.slot}_voice${i + 1}`)); });
    (hc?.boxes || []).forEach((b, i) => mediaNames.set(b.photoId, `inspection_${d}_box${i + 1}_top`));
    const s = hiveEvalSummary(h.id, v.id);
    if (s) {
      add(d, 'evaluation', t('rf_eval', { n: fmtNum(s.sides) }) + ' · ' + L1_LABELS.filter(([k]) => s.area[k]).map(([k]) => `${t('lb_' + k)} ${pctText(s, k)}${s.countedSides ? ` (${fmtNum(s.counts[k] || 0)})` : ''}`).join('، ') +
        (s.queenCells ? ` · ${t('lb_queenCells')}: ${fmtNum(s.queenCells)}` : ''));
      add(d, 'population', `${t('lb_worker')} ${fmtNum(s.workerPct.toFixed(1))}٪ · ${t('lb_drone')} ${fmtNum(s.dronePct.toFixed(1))}٪` +
        L2_LABELS.filter(([k]) => s.bees[k] != null).map(([k]) => ' · ' + t('sum_bees', { k: t('lb_' + k), n: fmtNum(s.bees[k]), s: fmtNum(s.beeSides[k]) })).join('') +
        ` · ${t('queen')}: ${t(s.queen ? 'ev_queen_yes' : 'sum_queen_not_seen')}`);
    }
    const vr = varroaMethods().includes('photo') && photoVarroa(h, v.id);
    if (vr) add(d, 'health', `${t('vr_m_photo')}: ${t('vr_mites', { n: fmtNum(vr.mites) })}${vr.per100 != null ? ` · ${fmtNum(vr.per100)} ${t('vr_u_100')}` : ''}`);
    const fw = cs.filter(c => c.weight != null);
    if (fw.length) add(d, 'weight', t('rf_frame_weights', { w: fw.map(c => `${fmtNum(c.box)}-${fmtNum(c.slot)}: ${wText(c.weight)}`).join('، ') }));
  });
  hiveChecksOf(h.id).forEach(x => { if (x.total != null) add(x.date, 'weight', `${t('w_total')}: ${wText(x.total)}`); });
  realGrowth(h).steps.forEach(s => add(s.date, 'weight', `${t('w_real_step')}: ${wSigned(s.real)}${s.frames ? ` (${t('w_frames_adj', { w: wSigned(s.adj), n: fmtNum(s.frames) })})` : ''}`));
  casesOf(h.id).forEach(c => add(c.openedAt, 'health', `${t('sign2_' + c.sign)} · ${t('case_' + c.status)}${c.severity ? ' · ' + t('sev_' + c.severity) : ''}`));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

let rfCat = 'all';
function viewHiveFile(id) {
  const h = Store.get('hives', id);
  if (!h) return notFound();
  const all = hiveFile(h), list = rfCat === 'all' ? all : rfCat === 'media' ? all.filter(e => e.media.length) : all.filter(e => e.cat === rfCat);
  let lastDate = null;
  return `
  ${hiveStatusLine(h)}
  <div class="row head-row"><h2>📁 ${t('rf_title')}</h2><span class="spacer"></span>
    <button type="button" data-exp="xlsx">${ICON_XLSX} ${t('exp_xlsx')}</button><button type="button" data-exp="pdf">🖨 ${t('exp_pdf')}</button><button type="button" data-exp="zip">🗜 ${t('exp_zip')}</button>
    <button type="button" data-exp="gsheet">${ICON_GSHEET} ${t('exp_gsheet')}</button><a class="btn" href="#/community/share-new/${h.id}">🤝 ${t('on_share_hive')}</a></div>
  <div class="hint" style="margin-bottom:8px">${t('rf_hint')}</div>
  <div class="chips">${['all', ...FILE_CATS].map(c => `<button type="button" class="chip ${rfCat === c ? 'active' : ''}" data-cat="${c}">${t('rfc_' + c)}</button>`).join('')}</div>
  <div class="card">${list.length ? (rfCat === 'media'
    ? `<div class="gallery">${list.flatMap(e => e.media.map(m => `<figure><img data-media="${m}" alt="" hidden class="zoomable"><audio data-audio="${m}" controls hidden></audio><figcaption>${fmtDate(e.date)} · ${t('rfc_' + e.cat)}</figcaption></figure>`)).join('')}</div>`
    : `<ul class="timeline rf-list">${list.map(e => {
      const head = e.date !== lastDate ? `<li class="rf-date">${fmtDate(e.date)}</li>` : ''; lastDate = e.date;
      return `${head}<li><span class="tag tag-${e.cat}">${t('rfc_' + e.cat)}</span> ${e.text}${e.media.length ? ` <span class="muted">· ${t('rf_media_n', { n: fmtNum(e.media.length) })}</span>` : ''}</li>`;
    }).join('')}</ul>`) : `<div class="muted">${t('none')}</div>`}</div>`;
}
function bindHiveFile(id) {
  document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { rfCat = b.dataset.cat; route(); });
  document.querySelectorAll('[data-exp]').forEach(b => b.onclick = async () => { const o = await exportOptions(Store.get('hives', id)); if (o) exportHive(Store.get('hives', id), b.dataset.exp, b, o); });
  // صداها: عنصر audio برای فایل‌هایی که تصویر نیستند
  document.querySelectorAll('figure').forEach(async f => {
    const img = f.querySelector('img'), au = f.querySelector('audio'), b = await Media.get(img.dataset.media);
    if (b && !String(b.type).startsWith('image')) { img.remove(); au.src = await Media.url(img.dataset.media); au.hidden = false; }
  });
  document.querySelectorAll('img.zoomable').forEach(img => img.onclick = () => img.src && openLightbox(img.src));
}

// --- اکسل (.xlsx، بدون کتابخانه؛ در گوگل شیت هم باز می‌شود)
const xmlEsc = v => String(v ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const plain = html => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function xlsxBlob(sheets) {
  const enc = s => new TextEncoder().encode(s), rtl = document.documentElement.dir === 'rtl';
  const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const names = sheets.map((s, i) => (s.name.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet' + (i + 1)));
  const sheetXml = rows => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}/></sheetViews><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = col(ci) + (ri + 1);
    return typeof v === 'number' && isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : v == null || v === '' ? '' : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(plain(v))}</t></is></c>`;
  }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [
    { name: '[Content_Types].xml', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`) },
    { name: '_rels/.rels', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`) },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc(sheetXml(s.rows)) })),
  ];
  return new Blob([zipBlob(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// --- برگه‌های پروندهٔ کندو
function hiveSheets(h) {
  const ap = apiaryOfHive(h), num1 = v => v == null ? null : +(+v).toFixed(1);
  const L = k => t(k).replace(/\s*\*$/, '');
  const specs = [[t('rf_field'), t('rf_value')],
    [L('apiary'), ap?.name], [L('hive_code'), codeText(h.code)], [L('hive_name'), h.name], [placePlain(h)],
    [t('hive_type'), typeName(h)], [t('frames_base'), h.framesPerBox], [t('frame_size'), `${h.frameW} × ${h.frameH} mm`],
    [t('boxes_title'), boxesOf(h).map((b, i) => boxTitle(i + 1, b)).join(' | ')], [t('status'), t(HIVE_STATUS[h.status] || 'none')],
    [t('level'), t('lv_' + levelOf(h))], [t('queen_breed'), h.queenBreed], [t('queen_born'), h.queenBorn], [t('queen_mark'), h.queenMark],
    [t('origin'), h.origin], [t('start_date'), h.startDate], [t('notes'), h.notes]];
  const file = [[t('rf_date'), t('rf_cat'), t('rf_text')], ...hiveFile(h).map(e => [e.date, t('rfc_' + e.cat), e.text])];
  const ins = [[t('rf_date'), t('rf_frames_checked'), t('incomplete_n', { n: '' }).trim(), t('qf_queenSeen'), t('qf_queenCells'), t('qf_suspectDisease'), t('notes')]];
  const evals = [[t('rf_date'), t('rf_sides'), ...L1_LABELS.flatMap(([k]) => [t('lb_' + k) + ' ٪', t('lb_' + k) + ' (' + t('ev_count') + ')']), t('lb_worker') + ' ٪', t('lb_drone') + ' ٪', t('ev_bee_count', { k: t('lb_worker') }), t('ev_bee_count', { k: t('lb_drone') }), t('queen')]];
  hiveVisits(h).forEach(vx => {
    const cs = vx.checks, any = k => cs.some(c => c.flags?.[k]) ? '✓' : '';
    ins.push([vx.visit.date, cs.length, cs.filter(checkIncomplete).length, any('queenSeen'), any('queenCells'), any('suspectDisease'), [vx.visit.notes, ...cs.map(c => c.note)].filter(Boolean).join(' / ')]);
    const s = hiveEvalSummary(h.id, vx.visit.id);
    if (s) evals.push([vx.visit.date, s.sides, ...L1_LABELS.flatMap(([k]) => [s.comb ? num1(100 * (s.area[k] || 0) / s.comb) : null, s.countedSides ? s.counts[k] || 0 : null]),
      num1(s.workerPct), num1(s.dronePct), s.bees.worker ?? null, s.bees.drone ?? null, t(s.queen ? 'ev_queen_yes' : 'sum_queen_not_seen')]);
  });
  const wts = [[t('rf_date'), `${t('w_total')} (${t('unit_' + wUnit())})`], ...hiveChecksOf(h.id).filter(x => x.total != null).map(x => [x.date, wConv(x.total)])];
  const health = [[t('rf_date'), t('rf_sign'), t('case_status'), t('ev_severity'), t('tr_product'), t('tr_withdrawal')],
    ...casesOf(h.id).flatMap(c => [[c.openedAt, t('sign2_' + c.sign), t('case_' + c.status), c.severity ? t('sev_' + c.severity) : '', '', ''],
      ...(c.treatments || []).map(tr => [tr.start, t('sign2_' + c.sign), '', '', `${tr.product} ${tr.dose || ''}`.trim(), tr.withdrawalEnd || ''])])];
  return [{ name: t('rf_s_specs'), rows: specs }, { name: t('rf_title'), rows: file }, { name: t('rfc_inspection'), rows: ins }, { name: t('rfc_evaluation'), rows: evals },
    { name: t('rfc_weight'), rows: wts }, { name: t('rfc_health'), rows: health }];
}

// --- خروجی پروندهٔ کندو (۱۶۳–۱۶۵): انتخاب لایه (کل یا بخشی) و بازهٔ «از تا»؛ دو چیدمان در یک فایل (بر حسب زمان و بر حسب پارامتر)؛
// مشخصات و همهٔ تغییرات همیشه؛ نام کاربری زنبوردار؛ نام لاتین عکس‌ها با بخش و تاریخ
const ICON_XLSX = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="3" fill="#1d6f42"/><path d="M7.5 8l9 8M16.5 8l-9 8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
const ICON_GSHEET = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h10l5 5v15H5z" fill="#0f9d58"/><path d="M15 2v5h5" fill="#87ceac"/><rect x="8" y="11" width="9" height="7" fill="#fff"/><path d="M8 13.4h9M8 15.7h9M11.5 11v7" stroke="#0f9d58" stroke-width="1"/></svg>';
const EXP_GROUPS = [
  ['l1', k => /^(l1_|cells_|qcells)/.test(k)], ['l2', k => /^(l2_|bees_)/.test(k)], ['l3', k => /^(sp_|sa_|vr_)/.test(k)], ['weight', k => /^(weight|w_real)$/.test(k)],
];
const expGroupOf = k => EXP_GROUPS.find(([, f]) => f(k))?.[0];
let expLast = null; // آخرین انتخاب (برای کندوی بعدی)
function exportOptions(h) {
  const ps = hiveSeries(h).filter(p => expGroupOf(p.k)), dates = ps.flatMap(p => p.pts.map(x => x[0])).concat(hiveFile(h).map(e => e.date)).filter(Boolean).sort();
  const from0 = expLast?.from || dates[0] || todayISO(), to0 = todayISO();
  const on = k => !expLast || expLast.keys.includes(k), gOn = g => !expLast || expLast.groups.includes(g);
  return new Promise(res => {
    const d = $('#dlg'); d.querySelector('.dlg-box').classList.add('wide'); d.hidden = false;
    $('#dlgMsg').innerHTML = `<b>${t('exp_opts_title')}</b><div class="hint">${t('exp_opts_hint')}</div>
      <div><label>${t('exp_from')}</label>${dateField('exp_from', from0, { past: 40 })}</div><div><label>${t('exp_to')}</label>${dateField('exp_to', to0, { past: 40 })}</div>
      <label class="check"><input type="checkbox" checked disabled> ${t('exp_always')}</label>
      ${[...EXP_GROUPS.map(([g]) => g), 'inspection'].map(g => { const items = ps.filter(p => expGroupOf(p.k) === g);
        return `<details class="exp-g" ${g === 'l1' ? 'open' : ''}><summary><label class="check"><input type="checkbox" data-eg="${g}" ${gOn(g) ? 'checked' : ''}> <b>${t('exp_g_' + g)}</b></label>${items.length ? ` <span class="muted">${t('rp_available', { n: fmtNum(items.length) })}</span>` : ''}</summary>
          ${items.length ? `<div class="rp-params">${items.map(p => `<label class="check"><input type="checkbox" data-ek="${p.k}" data-g="${g}" ${on(p.k) && gOn(g) ? 'checked' : ''}> ${esc(p.label)}${p.unit ? ` <span class="muted">(${esc(p.unit)})</span>` : ''}</label>`).join('')}</div>` : g === 'inspection' ? `<div class="hint">${t('exp_g_inspection_hint')}</div>` : `<div class="muted">${t('none')}</div>`}</details>`; }).join('')}`;
    bindDateFields($('#dlgMsg'));
    const m = $('#dlgMsg');
    m.querySelectorAll('[data-eg]').forEach(c => c.onchange = () => m.querySelectorAll(`[data-g="${c.dataset.eg}"]`).forEach(x => { x.checked = c.checked; }));
    m.querySelectorAll('[data-ek]').forEach(c => c.onchange = () => { const g = m.querySelector(`[data-eg="${c.dataset.g}"]`); g.checked = [...m.querySelectorAll(`[data-g="${c.dataset.g}"]`)].some(x => x.checked); });
    $('#dlgOk').textContent = t('exp_do'); $('#dlgNo').textContent = t('cancel');
    const done = v => { d.hidden = true; d.querySelector('.dlg-box').classList.remove('wide'); res(v); };
    $('#dlgNo').onclick = () => done(null);
    $('#dlgOk').onclick = () => {
      let from = $('#exp_from').value || '0000', to = $('#exp_to').value || todayISO(); if (from > to) [from, to] = [to, from];
      const groups = [...m.querySelectorAll('[data-eg]:checked')].map(c => c.dataset.eg), keys = [...m.querySelectorAll('[data-ek]:checked')].map(c => c.dataset.ek);
      expLast = { from: null, groups, keys }; done({ from, to, groups, keys });
    };
  });
}
const exporter = () => (typeof Net !== 'undefined' && Net.s?.me?.username) || profile().username || '';
// برگه‌های خروجی بر اساس انتخاب زنبوردار
function exportSheets(h, o) {
  const inR = d => d && d >= o.from && d <= o.to;
  const ps = hiveSeries(h).filter(p => o.keys.includes(p.k)).map(p => ({ ...p, pts: p.pts.filter(x => inR(x[0])) })).filter(p => p.pts.length);
  const head = p => p.label + (p.unit ? ` (${p.unit})` : '');
  const dates = [...new Set(ps.flatMap(p => p.pts.map(x => x[0])))].sort();
  const byTime = [[t('rf_date'), ...ps.map(head)], ...dates.map(d => [d, ...ps.map(p => p.pts.find(x => x[0] === d)?.[1] ?? null)])];
  const byParam = [[t('exp_param'), t('exp_unit'), t('rf_date'), t('rf_value')], ...ps.flatMap(p => p.pts.map(x => [p.label, p.unit || '', x[0], x[1]]))];
  const cats = new Set(['specs', 'status', 'tasks', ...(o.groups.includes('inspection') ? ['inspection', 'media'] : []), ...(o.groups.includes('l1') ? ['evaluation'] : []),
    ...(o.groups.includes('l2') ? ['population'] : []), ...(o.groups.includes('l3') ? ['health'] : []), ...(o.groups.includes('weight') ? ['weight'] : [])]);
  const file = [[t('rf_date'), t('rf_cat'), t('rf_text')], ...hiveFile(h).filter(e => inR(e.date) && cats.has(e.cat)).map(e => [e.date, t('rfc_' + e.cat), e.text])];
  const base = hiveSheets(h)[0].rows;
  const specs = [...base, [t('exp_user'), exporter()], [t('exp_range'), `${o.from === '0000' ? '' : o.from} – ${o.to}`],
    [t('exp_layers'), o.groups.map(g => t('exp_g_' + g)).join('، ')], [t('exp_made'), todayISO()]];
  const sheets = [{ name: t('rf_s_specs'), rows: specs }, { name: t('exp_by_time'), rows: byTime }, { name: t('exp_by_param'), rows: byParam }, { name: t('exp_changes'), rows: file }];
  if (o.groups.includes('l3')) sheets.push({ name: t('rfc_health'), rows: hiveSheets(h)[5].rows.filter((r, i) => !i || inR(r[0])) });
  return sheets;
}
async function exportReportHtml(h, o, mediaSrc) {
  const sheets = exportSheets(h, o), dir = document.documentElement.dir, lang = document.documentElement.lang;
  const table = rows => `<table>${rows.map((r, i) => `<tr>${r.map(v => i ? `<td>${esc(plain(v ?? ''))}</td>` : `<th>${esc(plain(v ?? ''))}</th>`).join('')}</tr>`).join('')}</table>`;
  const media = [];
  for (const m of exportMedia(h, o)) {
    const b = await Media.get(m.id);
    if (b && String(b.type).startsWith('image')) media.push(`<figure><img src="${await mediaSrc(m, b)}"><figcaption>${esc(m.caption)}</figcaption></figure>`);
  }
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(t('rf_title'))} — ${esc(hiveLabel(h))}</title>
  <style>body{font-family:Vazirmatn,Tahoma,sans-serif;margin:24px;color:#111}h1{font-size:20px}h2{font-size:16px;margin-top:22px;border-bottom:1px solid #ccc}
  table{border-collapse:collapse;width:100%;font-size:11px}td,th{border:1px solid #ccc;padding:3px 5px;text-align:start;vertical-align:top}th{background:#f3f0ea}
  .g{display:flex;flex-wrap:wrap;gap:8px}figure{margin:0;width:31%;break-inside:avoid}img{width:100%;border-radius:6px}figcaption{font-size:10px;color:#555}
  @media print{h2{break-after:avoid}}</style></head><body>
  <h1>${esc(t('rf_title'))} — ${esc(hiveLabel(h))}</h1><div>${esc(apiaryOfHive(h)?.name || '')} · ${fmtDate(todayISO())}${exporter() ? ` · ${esc(t('exp_user'))}: <span dir="ltr">@${esc(exporter())}</span>` : ''}</div>
  ${sheets.map(s => `<h2>${esc(s.name)}</h2>${table(s.rows)}`).join('')}
  ${media.length ? `<h2>${esc(t('rfc_media'))}</h2><div class="g">${media.join('')}</div>` : ''}</body></html>`;
}
// فایل‌های پیوست در بازه، با نام لاتین (۱۶۳ ب) و عنوان بخش و تاریخ
function exportMedia(h, o) {
  const out = [], seen = new Set();
  hiveFile(h).forEach(e => {
    if (e.cat !== 'specs' && !(e.date >= o.from && e.date <= o.to)) return;
    if (e.cat === 'inspection' && !o.groups.includes('inspection')) return;
    e.media.forEach(id => { if (seen.has(id)) return; seen.add(id); out.push({ id, name: mediaNames.get(id) || `${e.cat}_${e.date}_${out.length + 1}`, caption: `${t('rfc_' + e.cat)} · ${fmtDate(e.date)}${/_box\d+_frame\d+_[AB]$/.test(mediaNames.get(id) || '') ? ' · ' + mediaNames.get(id).replace(/^.*_box(\d+)_frame(\d+)_([AB])$/, (_, b, f, s) => t('exp_side', { b: fmtNum(b), f: fmtNum(f), s })) : ''}` }); });
  });
  return out;
}
const fileStem = h => `zanbooryar-hive-${toAsciiDigits(h.code).replace(/[^A-Za-z0-9_-]/g, "_") || "x"}-${todayISO()}`;
async function exportHive(h, kind, btn, o) {
  if (btn) btn.disabled = true;
  try {
    const sheets = exportSheets(h, o);
    if (kind === 'xlsx') downloadBlob(xlsxBlob(sheets), fileStem(h) + '.xlsx');
    else if (kind === 'gsheet') await exportToSheets(sheets, `${t('rf_title')} — ${plain(hiveLabel(h))} — ${todayISO()}`, btn);
    else if (kind === 'pdf') printHtml(await exportReportHtml(h, o, async (m, b) => blobToDataURL(b)));
    else {
      const ext = b => (String(b.type).split('/')[1] || 'bin').split(';')[0].replace('jpeg', 'jpg'), used = new Map();
      const fname = (m, b) => { let n = `media/${m.name}.${ext(b)}`; if (used.has(n) && used.get(n) !== m.id) n = `media/${m.name}_${m.id.slice(0, 6)}.${ext(b)}`; used.set(n, m.id); return n; };
      const files = [{ name: fileStem(h) + '.xlsx', data: await blobBytes(xlsxBlob(sheets)) }];
      files.push({ name: 'report.html', data: new TextEncoder().encode(await exportReportHtml(h, o, async (m, b) => fname(m, b))) });
      for (const m of exportMedia(h, o)) { const b = await Media.get(m.id); if (b) files.push({ name: fname(m, b), data: await blobBytes(b) }); }
      downloadBlob(zipBlob(files), fileStem(h) + '.zip');
    }
  } catch (e) { console.warn(e); toast(t('exp_failed')); }
  if (btn) btn.disabled = false;
}
// چاپ (ذخیره به PDF در پنجرهٔ چاپ مرورگر)
function printHtml(html) {
  const f = document.createElement('iframe');
  Object.assign(f.style, { position: 'fixed', width: '0', height: '0', border: '0', insetInlineStart: '-9999px' });
  document.body.appendChild(f);
  // @page بدون حاشیه: مرورگر نشانی صفحه (مثلاً IP سرور) و تاریخ را در سربرگ و پانویس چاپ نمی‌کند
  html = html.replace('</head>', '<style>@page{margin:0}@media print{body{margin:14mm !important}}</style></head>');
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 400);
}

// --- گزارش‌ها (۸۴، ۱۱۸): هدف دیدن وضعیت هر کندو نسبت به قبل. برای هر کندوی انتخاب‌شده فقط پارامترهای عددی یا درصدی
// لایهٔ ۱، ۲، ۳، واروآ و وزن که دست‌کم ۲ مقدار دارند برای انتخاب نمایش داده می‌شوند؛ هر کندو نمودارهای جدای خودش (بدون رنگ کندو)
function hiveSeries(h) {
  const out = new Map(), put = (k, label, unit, d, v) => { if (v == null || !isFinite(v)) return; const x = out.get(k) || out.set(k, { k, label, unit, pts: new Map() }).get(k); x.pts.set(d, v); };
  const U = { pct: '٪', cells: t('rp_cells'), bees: t('rp_bees'), w: t('unit_' + wUnit()) };
  hiveChecksOf(h.id).slice().reverse().forEach(x => put('weight', t('w_total'), U.w, x.date, x.total != null ? wConv(x.total) : null));
  // رشد واقعی (۱۶۸): از نخستین وزن‌کشی، بدون وزن قاب‌های افزوده/برداشته؛ روزهای افزودن قاب روی نمودار وزن علامت می‌خورند
  const g = realGrowth(h);
  if (g.steps.length) { put('w_real', t('w_real'), U.w, hiveChecksOf(h.id).filter(x => x.total != null).pop().date, 0); g.steps.forEach(s => put('w_real', t('w_real'), U.w, s.date, wConv(s.cum))); }
  hiveVisits(h).slice().reverse().forEach(vx => {
    const s = hiveEvalSummary(h.id, vx.visit.id); if (!s) return;
    const d = vx.visit.date;
    L1_LABELS.forEach(([k]) => {
      put('l1_' + k, t('lb_' + k), U.pct, d, s.comb ? +(100 * (s.area[k] || 0) / s.comb).toFixed(1) : null);
      put('cells_' + k, t('lb_' + k) + ' (' + t('ev_count') + ')', U.cells, d, s.countedSides ? s.counts[k] || 0 : null);
    });
    put('qcells', t('lb_queenCells'), '', d, s.queenCells);
    put('l2_worker', t('lb_worker'), U.pct, d, +s.workerPct.toFixed(1));
    put('l2_drone', t('lb_drone'), U.pct, d, +s.dronePct.toFixed(1));
    L2_LABELS.forEach(([k]) => put('bees_' + k, t('ev_bee_count', { k: t('lb_' + k) }), U.bees, d, s.bees[k] ?? null));
    Object.entries(s.signs).forEach(([sg, v]) => {
      if (sg === 'varroa') return;
      if (v.points) put('sp_' + sg, t('sign2_' + sg) + ' (' + t('rp_points') + ')', '', d, v.points);
      if (v.areaMm2) put('sa_' + sg, t('sign2_' + sg), U.pct, d, s.inner ? +(100 * v.areaMm2 / s.inner).toFixed(2) : null);
    });
    if (varroaMethods().includes('photo')) {
      const r = photoVarroa(h, vx.visit.id);
      if (r) { put('vr_photo', t('vr_m_photo') + ' — ' + t('vr_total'), t('vr_u_mites'), d, r.mites); put('vr_photo100', t('vr_m_photo'), t('vr_u_100'), d, r.per100); }
    }
  });
  varroaTestsOf(h.id).slice().reverse().forEach(x => put('vr_' + x.method, t('vr_m_' + x.method), testUnit(x.method), x.date, testValue(x)));
  return [...out.values()].map(x => ({ ...x, pts: [...x.pts.entries()].sort((a, b) => a[0].localeCompare(b[0])), ...(['weight', 'w_real'].includes(x.k) ? { marks: g.marks } : {}) }));
}
const RP_DEFAULT = ['vr_photo100', 'vr_photo', 'w_real', 'weight', 'l1_eggs', 'l2_worker', 'bees_worker'];

let rp = null;
function viewReports() {
  const aps = Store.apiaries();
  if (!aps.length) return `<div class="card empty">${t('no_apiaries')}</div>`;
  if (!rp || !Store.get('apiaries', rp.ap)) rp = { ap: aps[0].id, hives: [], sel: {}, range: 'all', view: 'chart' };
  const ap = Store.get('apiaries', rp.ap), all = Store.hivesOf(ap.id).filter(h => h.status === 'active');
  return `
  <div class="row head-row"><h2>📊 ${t('reports')}</h2><span class="spacer"></span>
    <button type="button" id="rpXlsx">${ICON_XLSX} ${t('exp_xlsx')}</button><button type="button" id="rpSheet">${ICON_GSHEET} ${t('exp_gsheet')}</button><button type="button" id="rpPrint">🖨 ${t('exp_pdf')}</button></div>
  <div class="hint" style="margin-bottom:8px">${t('rp_hint')}</div>
  <div class="card rp-filters">
    <div class="grid">
      <div><label for="rp_ap">${t('apiary')}</label><select id="rp_ap">${aps.map(a => `<option value="${a.id}" ${a.id === ap.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
      <div><label for="rp_range">${t('rp_range')}</label><select id="rp_range">${['30', '90', '365', 'all'].map(r => `<option value="${r}" ${rp.range === r ? 'selected' : ''}>${t('rp_r_' + r)}</option>`).join('')}</select></div>
      <div><label>${t('rp_view')}</label><div class="seg">${['chart', 'table'].map(v => `<button type="button" class="${rp.view === v ? 'active' : ''}" data-view="${v}">${t('rp_v_' + v)}</button>`).join('')}</div></div>
    </div>
    <div class="section-title">${t('rp_pick_hives')}</div>
    <div class="rp-hives">${all.map(h => `<label class="check rp-hive"><input type="checkbox" data-hv="${h.id}" ${rp.hives.includes(h.id) ? 'checked' : ''}> <span>${esc(hiveLabel(h))}</span> <span class="muted">· ${placeText(h)}</span></label>`).join('') || `<div class="muted">${t('no_hives')}</div>`}</div>
  </div>
  <div id="rpOut"></div>`;
}
const rpFrom = () => rp.range === 'all' ? '0000' : new Date(Date.now() - rp.range * 86400000).toISOString().slice(0, 10);
// پارامترهای یک کندو با دست‌کم ۲ مقدار در بازهٔ انتخاب‌شده
function hiveParams(h) {
  const from = rpFrom();
  // همهٔ مقدارها صفر یعنی آن مورد هنوز پیش نیامده (مثل لوک) و نمودار لازم ندارد
  return hiveSeries(h).map(p => ({ ...p, pts: p.pts.filter(x => x[0] >= from) })).filter(p => p.pts.length >= 2 && p.pts.some(x => x[1] !== 0));
}
function renderReport() {
  const out = $('#rpOut'); if (!out) return;
  const hs = rp.hives.map(id => Store.get('hives', id)).filter(Boolean);
  if (!hs.length) { out.innerHTML = `<div class="card muted">${t('rp_pick_hive')}</div>`; return; }
  out.innerHTML = hs.map(h => {
    const ps = hiveParams(h);
    if (!rp.sel[h.id]) rp.sel[h.id] = RP_DEFAULT.filter(k => ps.some(p => p.k === k)).slice(0, 3);
    const sel = ps.filter(p => rp.sel[h.id].includes(p.k));
    return `<div class="card rp-card" data-h="${h.id}"><h3>${esc(hiveLabel(h))}</h3>
      ${ps.length ? `<details ${sel.length ? '' : 'open'}><summary>${t('rp_params', { n: fmtNum(sel.length) })} <span class="muted">${t('rp_available', { n: fmtNum(ps.length) })}</span></summary>
        <div class="rp-params">${ps.map(p => `<label class="check"><input type="checkbox" data-pm="${p.k}" data-h="${h.id}" ${rp.sel[h.id].includes(p.k) ? 'checked' : ''}> ${esc(p.label)}${p.unit ? ` <span class="muted">(${esc(p.unit)})</span>` : ''}</label>`).join('')}</div></details>
        ${!sel.length ? '' : rp.view === 'table' ? reportTable(sel) : sel.map(p => `<div class="rp-one"><div class="section-title">${esc(p.label)}${p.unit ? ` <span class="muted">(${esc(p.unit)})</span>` : ''}</div>${reportChart(p, h.id)}${p.marks?.length ? `<div class="hint">▼ ${t('w_marks_hint')}</div>` : ''}</div>`).join('')}`
      : `<div class="muted">${t('rp_not_enough')}</div>`}</div>`;
  }).join('');
  bindCharts();
  out.querySelectorAll('[data-pm]').forEach(c => c.onchange = () => {
    const l = rp.sel[c.dataset.h] || [];
    rp.sel[c.dataset.h] = c.checked ? [...l, c.dataset.pm] : l.filter(x => x !== c.dataset.pm);
    renderReport();
    out.querySelector(`.rp-card[data-h="${c.dataset.h}"] details`)?.setAttribute('open', '');
  });
}
// جدول یک کندو: تاریخ‌ها در ردیف، پارامترها در ستون
function reportTable(ps) {
  const dates = [...new Set(ps.flatMap(p => p.pts.map(x => x[0])))].sort().reverse();
  return `<div class="table-wrap"><table><tr><th>${t('rf_date')}</th>${ps.map(p => `<th>${esc(p.label)}${p.unit ? ` (${esc(p.unit)})` : ''}</th>`).join('')}</tr>
    ${dates.map(d => `<tr><td>${fmtDate(d)}</td>${ps.map(p => { const x = p.pts.find(q => q[0] === d); return `<td class="num">${x ? fmtNum(x[1]) : ''}</td>`; }).join('')}</tr>`).join('')}</table></div>`;
}
// نمودار خطی یک پارامتر یک کندو: خط ۲ پیکسل، نشانگرها، شبکهٔ کم‌رنگ، خط عمودی و راهنمای لمس
function reportChart(p, hid) {
  const W = 640, H = 260, L = 96, R = 16, T = 16, B = 40;
  const xs = p.pts.map(x => Date.parse(x[0])), ys = p.pts.map(x => x[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) { x0 -= 864e5 * 3; x1 += 864e5 * 3; }
  let y0 = Math.min(0, ...ys), y1 = Math.max(...ys); if (y0 === y1) y1 = y0 + 1;
  const step = niceStep((y1 - y0) / 4); y1 = Math.ceil(y1 / step) * step; y0 = Math.floor(y0 / step) * step;
  const X = d => L + (Date.parse(d) - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = Array.from({ length: 5 }, (_, i) => y0 + (y1 - y0) * i / 4);
  const xt = [x0, (x0 + x1) / 2, x1].map(v => new Date(v).toISOString().slice(0, 10));
  return `<div class="rp-chart" data-k="${p.k}" data-h="${hid}"><svg viewBox="0 0 ${W} ${H}" class="chart" dir="ltr" role="img" aria-label="${esc(p.label)}">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 8}" y="${Y(v) + 6}" class="ax" text-anchor="end">${fmtNum(+v.toFixed(2))}</text>`).join('')}
    ${xt.map((d, i) => `<text x="${[L + 70, X(d), W - R - 70][i]}" y="${H - 10}" class="ax" text-anchor="middle">${fmtDate(d)}</text>`).join('')}
    ${(p.marks || []).filter(d => { const v = Date.parse(d); return v >= x0 && v <= x1; }).map(d => `<line x1="${X(d)}" x2="${X(d)}" y1="${T}" y2="${H - B}" class="fmark"/><text x="${X(d)}" y="${T + 12}" class="ax fmark-t" text-anchor="middle">▼</text>`).join('')}
    <g style="--c:var(--s1)"><polyline class="ln" points="${p.pts.map(x => X(x[0]) + ',' + Y(x[1])).join(' ')}"/>${p.pts.map(x => `<circle class="mk" cx="${X(x[0])}" cy="${Y(x[1])}" r="8" data-d="${x[0]}" data-v="${x[1]}"/>`).join('')}</g>
    <line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" hidden/><rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/>
  </svg><div class="rp-tip" hidden></div></div>`;
}
const niceStep = s => { const p = 10 ** Math.floor(Math.log10(s || 1)), f = s / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
function bindCharts() {
  document.querySelectorAll('.rp-chart').forEach(el => {
    const svg = el.querySelector('svg'), tip = el.querySelector('.rp-tip'), xh = svg.querySelector('.xh'), mk = [...svg.querySelectorAll('.mk')];
    const show = e => {
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, x = (e.clientX - r.left) / r.width * vb.width;
      const c = mk.reduce((a, b) => Math.abs(+b.getAttribute('cx') - x) < Math.abs(+a.getAttribute('cx') - x) ? b : a);
      const px = +c.getAttribute('cx'); xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.hidden = false;
      tip.innerHTML = `<b>${fmtDate(c.dataset.d)}</b><div>${fmtNum(+c.dataset.v)}</div>`; tip.hidden = false;
      tip.style.left = Math.min(Math.max(0, px / vb.width * r.width - tip.offsetWidth / 2), r.width - tip.offsetWidth) + 'px';
    };
    const hit = svg.querySelector('.hit');
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; xh.hidden = true; });
  });
}
// برگه‌های خروجی: برای هر کندو یک برگه با پارامترهای انتخاب‌شده
function reportSheets() {
  return rp.hives.map(id => Store.get('hives', id)).filter(Boolean).map(h => {
    const ps = hiveParams(h).filter(p => (rp.sel[h.id] || []).includes(p.k)), dates = [...new Set(ps.flatMap(p => p.pts.map(x => x[0])))].sort();
    return { name: plain(hiveLabel(h)), rows: [[t('rf_date'), ...ps.map(p => p.label + (p.unit ? ` (${p.unit})` : ''))], ...dates.map(d => [d, ...ps.map(p => p.pts.find(q => q[0] === d)?.[1] ?? null)])] };
  });
}
function bindReports() {
  $('#rp_ap').onchange = e => { rp = { ...rp, ap: e.target.value, hives: [] }; route(); };
  $('#rp_range').onchange = e => { rp.range = e.target.value; renderReport(); };
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { rp.view = b.dataset.view; document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('active', x === b)); renderReport(); });
  document.querySelectorAll('[data-hv]').forEach(c => c.onchange = () => { rp.hives = c.checked ? [...rp.hives, c.dataset.hv] : rp.hives.filter(x => x !== c.dataset.hv); renderReport(); });
  $('#rpXlsx').onclick = () => downloadBlob(xlsxBlob(reportSheets()), `zanbooryar-report-${todayISO()}.xlsx`);
  $('#rpSheet').onclick = e => exportToSheets(reportSheets(), `${t('reports')} — ${Store.get('apiaries', rp.ap)?.name} — ${todayISO()}`, e.target);
  $('#rpPrint').onclick = () => {
    const cards = [...document.querySelectorAll('.rp-card')].map(c => { const k = c.cloneNode(true); k.querySelector('details')?.remove(); return k.outerHTML; }).join('');
    const css = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(r => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
    printHtml(`<!doctype html><html lang="${document.documentElement.lang}" dir="${document.documentElement.dir}"><head><meta charset="utf-8"><title>${esc(t('reports'))}</title><style>${css} body{background:#fff;padding:16px} .rp-tip{display:none}</style></head><body><h2>${esc(t('reports'))} — ${esc(Store.get('apiaries', rp.ap)?.name)} · ${fmtDate(todayISO())}</h2>${cards}</body></html>`);
  };
  renderReport();
}

// --- پروفایل زنبوردار (۹۳): فقط نام کاربری (و تصویر با تیک) برای دیگران؛ بقیه خصوصی
const profile = () => Store.get('profile', 'me') || { id: 'me' };
let pfPhoto = null;
function viewProfile() {
  const p = profile(); pfPhoto = p.photoId || null;
  const vis = p.photoVis || (p.showPhoto ? 'all' : 'contacts');
  // تصویر همیشه قابل تغییر (۳۰۳ ب)؛ زیر آن جملهٔ حریم خصوصی و انتخاب نمایش تصویر (۳۰۴، ۳۰۷)
  return `
  <h2>👤 ${t('profile')}</h2>
  <div class="card">
    <div class="row profile-row">${photoSlot('pf_photo', p.photoId, { round: true, icon: '👤', facing: 'user' })}</div>
    <div class="hint">${t('pf_shown_note')}</div>
    <div><label for="pf_vis">${t('pf_photo_vis')}</label><select id="pf_vis" class="fit">${['all', 'contacts', 'none'].map(v => `<option value="${v}" ${vis === v ? 'selected' : ''}>${t('pf_vis_' + v)}</option>`).join('')}</select></div>
  </div>
  ${Net.s.me ? (() => { const me = Net.s.me, d = discoveryInfo(); return `<div class="card" id="pfFind"><h3>🔎 ${t('pf_find_title')}</h3>
    <label class="check"><input type="checkbox" id="pf_disc" ${me.discoverable ? 'checked' : ''}> ${t('pf_discoverable')}</label>
    <div class="hint">${t('pf_disc_hint', { p: esc(d.province || t('none')), b: d.hiveBucket ? t('bk_' + d.hiveBucket) : t('none') })}</div>
    <label class="check"><input type="checkbox" id="pf_phfind" ${me.phoneFindable !== false ? 'checked' : ''}> ${t('pf_phone_findable')}</label>
    <div class="hint">${t('pf_phone_hint')}</div></div>`; })() : ''}
  <form id="pfForm" class="card" novalidate>
    <label class="check"><input type="checkbox" id="pf_edit"> ${t('pf_edit')}</label>
    <fieldset id="pfFields" disabled class="plain-fs"><div class="grid">
      <div><label for="pf_user">${t('pf_username')} *</label><input id="pf_user" dir="ltr" autocomplete="username" value="${esc(p.username || '')}"><div class="hint">${t('pf_username_hint')}</div></div>
      <div><label for="pf_first">${t('pf_first')}</label><input id="pf_first" value="${esc(p.firstName || '')}"></div>
      <div><label for="pf_last">${t('pf_last')}</label><input id="pf_last" value="${esc(p.lastName || '')}"></div>
      <div><label>${t('pf_birth')}</label>${dateField('pf_birth', p.birthDate || null, { empty: true, past: 100 })}</div>
      ${phoneFields(p.country, p.mobile)}
      <div><label for="pf_email">${t('pf_email')}</label><input id="pf_email" type="email" dir="ltr" value="${esc(p.email || '')}"></div>
    </div></fieldset>
    <div id="pf_err" class="alert crit" hidden></div>
    <div class="row form-actions" id="pfSaveRow" hidden><button class="primary" type="submit">${t('save')}</button></div>
  </form>
  ${Net.s.me ? `${accountCard(Net.s.me)}
  <div class="card"><div class="row"><span class="muted" dir="ltr">@${esc(Net.s.me.username || '')}</span><span class="spacer"></span>
    <button type="button" class="small danger" id="pfDelete">🗑 ${t('del_title')}</button></div></div>` : ''}
  <div class="card"><h3>🔒 ${t('pf_privacy_title')}</h3><div class="hint privacy-text">${t('pf_privacy_full')}</div></div>`;
}
function bindProfile() {
  if (Net.s.me) { bindAccountCard(Net.s.me); $('#pfDelete').onclick = async () => { if (await ask(t('del_ask'))) location.hash = '#/profile/delete'; }; }
  // تصویر و نمایش آن بی‌درنگ ذخیره می‌شوند (فیلدهای قفل‌شده در آن دخالتی ندارند)
  const saveVisual = patch => { Store.upsert('profile', { ...profile(), id: 'me', ...patch }); toast(t('saved')); syncProfile(); };
  bindPhotoSlot('pf_photo', id => { pfPhoto = id; saveVisual({ photoId: id }); });
  $('#pf_vis').onchange = e => saveVisual({ photoVis: e.target.value, showPhoto: undefined });
  // پیدا شدن (۳۱۷): بی‌درنگ روی سرور؛ بدون اینترنت پیام
  document.querySelectorAll('#pf_disc, #pf_phfind').forEach(cb => cb.onchange = async () => {
    try { Net.s.me = await api('PUT', '/api/me', { discoverable: $('#pf_disc').checked, phoneFindable: $('#pf_phfind').checked, ...discoveryInfo() }); Net.save(); toast(t('saved')); }
    catch (x) { cb.checked = !cb.checked; toast(apiErr(x)); }
  });
  // قفل مشخصات: یک تیک برای کل فرم (۳۰۳)
  $('#pf_edit').onchange = e => { $('#pfFields').disabled = !e.target.checked; $('#pfSaveRow').hidden = !e.target.checked; };
  $('#pfForm').onsubmit = async e => {
    e.preventDefault();
    const u = toAsciiDigits($('#pf_user').value).toLowerCase(), err = m => { $('#pf_err').textContent = m; $('#pf_err').hidden = false; };
    if (!/^[a-z0-9_.]{3,30}$/.test(u)) return err(t('pf_username_bad'));
    const email = $('#pf_email').value.trim().toLowerCase(), first = $('#pf_first').value.trim(), last = $('#pf_last').value.trim();
    const country = $('#ac_country').value, mobile = fullPhone(country, $('#ac_phone').value);
    // مشخصات حساب (۱۳۸) اجباری‌اند و روی سرور هم به‌روز می‌شوند (۱۸۲ الف)
    if (!first) return err(t('on_err_bad_first_name'));
    if (!last) return err(t('on_err_bad_last_name'));
    if (!country) return err(t('on_err_bad_country'));
    if (!/^\+\d{7,15}$/.test(mobile)) return err(t('on_err_bad_phone'));
    if (!/^[^@\s]{1,64}@[^@\s]+\.[^@\s.]{2,}$/.test(email)) return err(t('on_err_bad_email'));
    Store.upsert('profile', { ...profile(), id: 'me', username: u, firstName: first, lastName: last, birthDate: $('#pf_birth').value || null, mobile, country, email, photoId: pfPhoto });
    Net.s.profileDirty = true; Net.save();
    await pushProfile();
    toast(Net.s.profileDirty ? t('pf_saved_later') : t('saved')); syncProfile(); route();
  };
}
