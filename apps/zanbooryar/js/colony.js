'use strict';
// وضعیت ملکه، فصل تخم‌ریزی و اولویت بازدید کندوها.
// قاعده‌ها و مقادیر را زنبوردار تعیین کرده است (docs/open-questions.md، موارد ۶۱ تا ۷۵ و ۹۴)؛
// تا آمدن شاخص متخصص در risk-config.js همین‌ها به کار می‌روند.

// مقادیر زنبوردار
const QUEEN_RULE = {
  // «تخم روز زیاد» در یک طبقه (فقط قاب‌های محدودهٔ تخم‌ریزی؛ قاب‌هایی که فقط عسل دارند حساب نمی‌شوند)
  eggRich: [
    { frames: 4, sides: 8, any: true, pct: 30 },   // حداقل ۴ قاب یا ۸ سطح، میانگین بیش از ۳۰٪
    { frames: 10, sides: 18, any: false, pct: 15 }, // ۱۸ سطح از ۱۰ قاب، میانگین بیش از ۱۵٪
  ],
  queenlessEmergency: 2, // حداقل شاخون اضطراری برای نشانهٔ بدون ملکه
  manyCells: 2,          // بیش از این تعداد شاخون = مشکل جدی
};
// فصل تخم‌ریزی پیش‌فرض (۷۱): اواسط اسفند/اوایل مارس تا اواخر مهر/اواسط اکتبر در نیم‌کرهٔ شمالی؛
// نیم‌کرهٔ جنوبی ۶ ماه جابه‌جا؛ میان دو مدار رأس‌السرطان و رأس‌الجدی (بدون زمستان) تمام سال.
const LAYING_DEFAULT = { n: { start: [3, 5], end: [10, 15] }, s: { start: [9, 5], end: [4, 15] } };
const TROPIC_LAT = 23.44;

function layingSeasonOf(ap) {
  if (ap?.layingSeason) return { ...ap.layingSeason, custom: true };
  const lat = ap?.lat, hm = ap?.region?.hemisphere?.v;
  if (lat != null && Math.abs(lat) < TROPIC_LAT) return { allYear: true };
  const hs = hm || (lat != null ? (lat < 0 ? 's' : 'n') : null);
  if (!hs) return null; // نامعلوم: به نفع سلامت کلنی، فصل تخم‌ریزی فرض می‌شود
  return { ...LAYING_DEFAULT[hs] };
}
// تاریخ (ISO) در فصل تخم‌ریزی هست؟ start/end به‌صورت [ماه، روز] میلادی
function inLayingSeason(ap, iso) {
  const ls = layingSeasonOf(ap);
  if (!ls || ls.allYear) return true;
  const md = +iso.slice(5, 7) * 100 + +iso.slice(8, 10), a = ls.start[0] * 100 + ls.start[1], b = ls.end[0] * 100 + ls.end[1];
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}

// بازدیدهای یک کندو (جدیدترین اول) با بررسی‌های قاب و ارزیابی‌های همان بازدید
function hiveVisits(h) {
  const checks = Store.live('frameChecks').filter(c => c.hiveId === h.id);
  const evals = Store.live('frameEvals').filter(e => e.hiveId === h.id && e.done);
  const byVisit = {};
  checks.forEach(c => (byVisit[c.visitId] ||= { checks: [], evals: [] }).checks.push(c));
  evals.forEach(e => byVisit[e.visitId]?.evals.push(e));
  return Object.entries(byVisit).map(([id, x]) => ({ visit: Store.get('visits', id), ...x }))
    .filter(x => x.visit).sort((a, b) => (b.visit.startedAt || b.visit.date).localeCompare(a.visit.startedAt || a.visit.date));
}

// نتیجهٔ ملکه در یک بازدید
function queenAtVisit(h, vx) {
  const ap = apiaryOfHive(h), boxes = boxesOf(h);
  const checkOf = id => vx.checks.find(c => c.id === id);
  const queenSeen = vx.checks.some(c => c.flags?.queenSeen) || vx.evals.some(e => e.l2?.queenPresent === true);
  const sides = vx.evals.map(e => {
    const c = checkOf(e.checkId), p = e.l1?.pct || {};
    const qc = e.l1?.queenCells || [];
    return { box: c?.box, frameId: c?.frameId, eggs: p.eggs || 0, brood: (p.eggs || 0) + (p.openBrood || 0) + (p.cappedBrood || 0) + (p.droneBrood || 0),
      emergency: qc.filter(q => q[2] === 'emergency').length, cells: qc.length };
  });
  // طبقه‌های پرتخم (۷۵ الف)
  const perBox = {};
  sides.forEach(s => {
    const b = perBox[s.box] ||= { sides: 0, frames: new Set(), eggSum: 0, emergency: 0 };
    b.emergency += s.emergency;
    if (s.brood > 0) { b.sides++; b.frames.add(s.frameId); b.eggSum += s.eggs; }
  });
  const richBoxes = Object.entries(perBox).filter(([, b]) => {
    const mean = b.sides ? b.eggSum / b.sides : 0, f = b.frames.size;
    return QUEEN_RULE.eggRich.some(r => mean > r.pct && (r.any ? (f >= r.frames || b.sides >= r.sides) : (f >= r.frames && b.sides >= r.sides)));
  }).map(([k]) => +k);
  const emergency = sides.reduce((a, s) => a + s.emergency, 0), cells = sides.reduce((a, s) => a + s.cells, 0);
  const eggsAny = sides.some(s => s.eggs > 0);
  const inspected = new Set(vx.checks.map(c => c.box));
  const missingBoxes = boxes.map((_, i) => i + 1).filter(b => !inspected.has(b));
  const checkedFrames = new Set(vx.checks.map(c => c.frameId));
  const missingFrames = Store.framesOf(h.id).filter(f => inspected.has(f.box) && !checkedFrames.has(f.id)).length;
  const date = vx.visit.date || vx.visit.startedAt.slice(0, 10);
  const season = inLayingSeason(ap, date);
  const evaluated = vx.evals.length > 0;
  // قاب‌های دارای شاخون اضطراری که از بازدید قبلی جابه‌جا شده‌اند (۷۵ د)
  const since = vx.prevDate || '0000';
  const moved = new Set(Store.eventsOf(h.id).filter(e => ['frame_move', 'frame_move_in'].includes(e.type) && e.date >= since && e.date <= date).map(e => e.data?.frameId));
  const movedEmergency = sides.filter(s => s.emergency && moved.has(s.frameId)).length;

  let state = null;
  const emergencyInRich = sides.some(s => s.emergency && richBoxes.includes(s.box));
  if (evaluated && emergencyInRich) state = 'warn'; // شاخون اضطراری در طبقهٔ پرتخم ← هشدار ملکه (قرمز)
  else if (evaluated && !queenSeen && season && !eggsAny && emergency >= QUEEN_RULE.queenlessEmergency)
    state = missingBoxes.length ? 'unknown' : 'queenless'; // همهٔ طبقه‌ها بازرسی نشده ← نامعلوم (۷۵ ج)
  return { date, visitId: vx.visit.id, queenSeen, eggsAny, season, evaluated, emergency, cells, richBoxes, missingBoxes, missingFrames, movedEmergency,
    many: cells > QUEEN_RULE.manyCells, manyEdge: cells - emergency > QUEEN_RULE.manyCells, state };
}

// وضعیت ملکهٔ کندو: آخرین بازدید + ماندگاری «بدون ملکه» تا بیرون آمدن ملکه از شاخون، معرفی ملکهٔ جدید،
// یا بازدیدی که ملکه یا تخم در آن دیده شود (۶۵، ۷۳)
function queenStatus(h) {
  const vs = hiveVisits(h);
  if (!vs.length) return null;
  const res = vs.map((vx, i) => queenAtVisit(h, { ...vx, prevDate: vs[i + 1] ? (vs[i + 1].visit.date || vs[i + 1].visit.startedAt.slice(0, 10)) : null }));
  const last = res[0];
  const qi = res.findIndex(r => r.state === 'queenless');
  let queenless = null;
  if (qi >= 0) {
    const after = res.slice(0, qi);
    const cleared = after.some(r => r.queenSeen || r.eggsAny) ||
      Store.eventsOf(h.id).some(e => ['queen_emerged', 'queen_introduced'].includes(e.type) && e.date >= res[qi].date);
    if (!cleared) queenless = res[qi];
  }
  return { last, queenless };
}
// سطح وضعیت ناشی از ملکه
// بیش از ۲ شاخون لبهٔ پایین هم بنفش (۱۰۵)
const queenLevel = qs => qs?.queenless || qs?.last.manyEdge ? 'purple' : qs?.last.state === 'warn' ? 'red' : null;
const queenReason = qs => qs?.queenless ? 'q_queenless' : qs?.last.manyEdge ? 'q_many_edge' : 'q_warn';

// کندوی ارزیابی‌نشده (۷۸ ج): بدون هیچ بازرسی، یا آخرین بازرسی ارزیابی‌نشده
function unevaluated(h) {
  const vs = hiveVisits(h);
  if (!vs.length) return !Store.inspectionsOf(h.id).length;
  const v = vs[0], doneOf = (c, sd) => v.evals.some(e => e.checkId === c.id && e.side === sd);
  return !v.evals.length || v.checks.some(c => ['A', 'B'].some(sd => c['photo' + sd] && !doneOf(c, sd)));
}

// اولویت بازدید (۶۶، ۶۷، ۷۴): وضعیت خطرناک‌تر ← طبقهٔ بیشتر ← قاب بیشتر ← تخم روز کمتر در بازرسی قبلی (درصد)
function priorityKey(h) {
  const s = hiveEvalSummary(h.id);
  const eggs = s && s.comb ? 100 * (s.area.eggs || 0) / s.comb : -1; // بدون ارزیابی: پیش از بقیه
  return [queenCellState(h) ? 0 : 1, LEVEL_ORDER.indexOf(levelOf(h)), -boxesOf(h).length, -Store.framesOf(h.id).length, eggs]; // شاخون بالای فهرست (۲۵۶ الف)
}
function sortByPriority(hives) {
  const keys = new Map(hives.map(h => [h.id, priorityKey(h)]));
  return hives.slice().sort((a, b) => {
    const x = keys.get(a.id), y = keys.get(b.id);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return (a.row - b.row) || (a.pos - b.pos);
  });
}

// متن‌های ملکه برای مشخصات کندو
function queenAlerts(h, qs = queenStatus(h)) {
  if (!qs) return '';
  const L = qs.last, out = [];
  if (qs.queenless) out.push(`<div class="alert crit lv-alert-purple"><b>${t('q_queenless')}</b>${t('q_queenless_hint', { d: fmtDate(qs.queenless.date), n: fmtNum(qs.queenless.emergency) })}
    <div class="row" style="margin-top:6px"><button type="button" class="small" data-hive="${h.id}" data-qev="queen_emerged">${t('q_emerged')}</button><button type="button" class="small" data-hive="${h.id}" data-qev="queen_introduced">${t('q_introduced')}</button></div></div>`);
  if (L.state === 'warn') out.push(`<div class="alert crit"><b>${t('q_warn')}</b>${t('q_warn_hint', { b: L.richBoxes.map(fmtNum).join('، ') })}</div>`);
  if (L.state === 'unknown') out.push(`<div class="alert warn"><b>${t('q_unknown')}</b>${t('q_unknown_hint', { b: L.missingBoxes.map(fmtNum).join('، ') })}</div>`);
  if (L.manyEdge) out.push(`<div class="alert crit lv-alert-purple"><b>${t('q_many_edge')}</b>${t('q_many_edge_hint', { n: fmtNum(L.cells - L.emergency), d: fmtDate(L.date) })}</div>`);
  else if (L.many) out.push(`<div class="alert warn"><b>${t('q_many', { n: fmtNum(L.cells) })}</b></div>`);
  if (L.movedEmergency) out.push(`<div class="hint">${t('q_moved', { n: fmtNum(L.movedEmergency) })}</div>`);
  if (L.state && L.missingFrames) out.push(`<div class="hint">${t('q_missing_frames', { n: fmtNum(L.missingFrames) })}</div>`);
  return out.join('');
}

// --- شاخون (۲۵۱، ۲۵۵ ج، ۲۵۶ الف، ۲۵۷ الف، ۲۵۸ الف، ۲۶۰): مقادیر زنبوردار
// هر شاخونی (هر نوع، حتی اگر حذف شود) ← روز ۰–۱ زرد و هر ۲ روز یک درجه بالاتر تا بنفش؛ بازدید شاخون تا ۷ روز.
// بازدید بعدی بدون شاخون ← برطرف. شاخون دوباره ← «بررسی عمیق‌تر»: همهٔ قاب‌ها از هر دو سطح عکس و ارزیابی، سپس زنبوردار علت را اعلام می‌کند
// و رنگ از روز اعلام دوباره زرد می‌شود و هر ۲ روز یک درجه بالا می‌رود. علت «نامعلوم» ← پیام تماس با متخصص.
const QC_RULE = { start: 'yellow', daysPerLevel: 2, visitWithin: 7 };
const QC_CAUSES = ['swarm', 'queenLoss', 'supersedure', 'layingWorker', 'rearing', 'unknown'];
const qcCount = vx => vx.evals.reduce((a, e) => a + (e.l1?.queenCells || []).length, 0) + vx.checks.filter(c => c.flags?.queenCells).length;
// همهٔ قاب‌های کندو در این بازدید از هر دو سطح عکس و ارزیابی شده‌اند؟
function fullyEvaluated(h, vx) {
  const done = (c, sd) => vx.evals.some(e => e.checkId === c.id && e.side === sd);
  return Store.framesOf(h.id).every(f => { const c = vx.checks.find(x => x.frameId === f.id); return c && c.photoA && c.photoB && done(c, 'A') && done(c, 'B'); });
}
function queenCellState(h) {
  const vs = hiveVisits(h); if (!vs.length) return null;
  const last = vs[0], n = qcCount(last); if (!n) return null;
  const deep = vs.length > 1 && qcCount(vs[1]) > 0;
  const date = last.visit.date || last.visit.startedAt.slice(0, 10);
  const cause = h.qcCause?.visitId === last.visit.id ? h.qcCause : null;
  const complete = deep && fullyEvaluated(h, last);
  const since = cause ? cause.at.slice(0, 10) : date, days = Math.max(0, daysSince(since));
  const level = LEVEL_ORDER[Math.max(0, LEVEL_ORDER.indexOf(QC_RULE.start) - Math.floor(days / QC_RULE.daysPerLevel))];
  const due = new Date(date + 'T12:00:00'); due.setDate(due.getDate() + QC_RULE.visitWithin);
  return { n, deep, complete, cause, level, since, date, visitId: last.visit.id, due: due.toISOString().slice(0, 10) };
}
function qcCard(h, qc = queenCellState(h)) {
  if (!qc) return '';
  const dl = `<div class="hint">${t('qc_due', { d: fmtDate(qc.due) })}</div>`;
  if (!qc.deep) return `<div class="alert warn"><b>${t('qc_alert', { n: fmtNum(qc.n), d: fmtDate(qc.date) })}</b>${t('qc_hint')}${dl}</div>`;
  const causeSel = `<div id="qcCause" data-hive="${h.id}" class="grid" style="margin-top:8px">
      <div><label for="qc_c">${t('qc_cause')}</label><select id="qc_c"><option value="">—</option>${QC_CAUSES.map(c => `<option value="${c}" ${qc.cause?.cause === c ? 'selected' : ''}>${t('qcc_' + c)}</option>`).join('')}</select></div>
      <div><label for="qc_note">${t('notes')}</label><input id="qc_note" value="${esc(qc.cause?.note || '')}"></div>
      <div class="end"><button type="button" class="primary small" id="qcSave">${t('save')}</button></div></div>`;
  return `<div class="alert crit"><b>${t('qc_deep', { n: fmtNum(qc.n), d: fmtDate(qc.date) })}</b>${t('qc_deep_hint')}
    ${qc.complete ? causeSel : `<div class="hint">${t('qc_deep_incomplete')}</div>`}
    ${qc.cause ? `<div class="hint">${t('qc_cause_set', { c: t('qcc_' + qc.cause.cause), d: fmtDate(qc.since) })}</div>` : ''}
    ${qc.cause?.cause === 'unknown' ? `<div class="alert info">${t('qc_expert')}</div>` : ''}${dl}</div>`;
}
function bindQcCard() {
  const box = $('#qcCause'); if (!box) return;
  $('#qcSave').onclick = () => {
    const h = Store.get('hives', box.dataset.hive), qc = queenCellState(h), cause = $('#qc_c').value;
    if (!qc || !cause) { $('#qc_c').focus(); return; }
    Store.upsert('hives', { id: h.id, qcCause: { visitId: qc.visitId, cause, note: $('#qc_note').value.trim(), at: new Date().toISOString() } });
    Store.logEvent('qc_cause', h.id, { cause });
    toast(t('saved')); route();
  };
}

// --- رنگ قاب (۲۶۳–۲۶۵): شدیدترین یافتهٔ آخرین بازرسی همان قاب؛ شدت کم زرد، متوسط نارنجی، زیاد قرمز؛ شاخون بنفش.
// تا بازرسی بعدی همان قاب که مشکل در آن دیده نشود می‌ماند.
const SEV_LEVEL = { low: 'yellow', medium: 'orange', high: 'red' };
function frameAlert(frameId) {
  const c = Store.live('frameChecks').filter(x => x.frameId === frameId).sort((a, b) => (b.checkedAt || '').localeCompare(a.checkedAt || ''))[0];
  if (!c) return null;
  const evs = Store.live('frameEvals').filter(e => e.checkId === c.id && e.done);
  if (c.flags?.queenCells || evs.some(e => (e.l1?.queenCells || []).length)) return { level: 'purple', checkId: c.id, visitId: c.visitId, reason: 'qc' };
  let level = null;
  evs.forEach(e => Object.values(e.l3?.signs || {}).forEach(v => { const l = SEV_LEVEL[v.sev] || (v.sev == null ? 'yellow' : null); if (l && (!level || LEVEL_ORDER.indexOf(l) < LEVEL_ORDER.indexOf(level))) level = l; }));
  if (!level && c.flags?.suspectDisease) level = 'yellow';
  return level ? { level, checkId: c.id, visitId: c.visitId, reason: 'sign' } : null;
}
// قاب‌های رنگی که در این بازدید هنوز بازرسی نشده‌اند (۲۶۵ الف)
const alertFramesPending = (h, visitId) => Store.framesOf(h.id).map(f => ({ f, a: frameAlert(f.id) })).filter(x => x.a && x.a.visitId !== visitId);
