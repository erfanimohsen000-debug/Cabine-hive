'use strict';
// مرحلهٔ ۳: ارزیابی لایه‌ها روی عکس صاف‌شدهٔ هر سطح قاب
// ۱) آماده‌سازی: صاف کردن با ۴ گوشهٔ بیرونی قاب، مرز داخلی قاب و مرز شان
// ۲) محتوای شان: رنگ‌آمیزی با قلمو (درصد از سطح شان) + شمارش شاخون با نقطه
// ۳) جمعیت و ملکه: پوشش کارگر و نر (درصد از کل مساحت درون قاب) + وجود ملکه و جای آن
// ۴) سلامت: علامت‌گذاری نقطه‌ای یا ناحیه‌ای نشانه‌های بیماری، آفت و مشکل، با شدت
// اندازهٔ قلمو ۴ تا ۱۵ میلی‌متر واقعی است (مقیاس از عرض بیرونی قاب).

const L1_LABELS = [
  ['eggs', '#f5f5f5'], ['openBrood', '#ffd54f'], ['cappedBrood', '#d7a86e'], ['droneBrood', '#bcaaa4'],
  ['cappedHoney', '#90caf9'], ['openHoney', '#ff9800'], ['pollen', '#ce93d8'], ['emptyCells', '#9e9e9e'], ['notEvaluated', '#00e5ff'],
];
const L2_LABELS = [['worker', '#ffeb3b'], ['drone', '#9fa8da']];
// ترتیب ALL_SIGNS شمارهٔ برچسب در ماسک‌های ذخیره‌شده و دادهٔ آموزشی است؛ فقط به انتهای آن افزوده می‌شود
const ALL_SIGNS = ['americanFoulbrood', 'europeanFoulbrood', 'chalkbrood', 'sacbrood', 'stonebrood', 'spottyBrood',
  'varroa', 'deformedWing', 'nosema', 'paralysis', 'waxMoth', 'hiveBeetle', 'hornet', 'tropilaelaps', 'ants', 'mice',
  'layingWorker', 'robbing', 'pesticide', 'combMold', 'highHumidity', 'deadBrood'];
// نشانه‌هایی که در لایهٔ ۳ انتخاب می‌شوند؛ دزدی، زنبور سرخ، مورچه و موش به لایهٔ صفر رفتند (۲۷۸ الف) و «نوزاد مرده» افزوده شد (۲۶۶ الف)
const SIGN_GROUPS = {
  brood: ['americanFoulbrood', 'europeanFoulbrood', 'chalkbrood', 'sacbrood', 'stonebrood', 'spottyBrood', 'deadBrood'],
  adult: ['varroa', 'deformedWing', 'nosema', 'paralysis'],
  pests: ['waxMoth', 'hiveBeetle', 'tropilaelaps'],
  colony: ['layingWorker', 'pesticide', 'combMold', 'highHumidity'],
};
const signColor = i => `hsl(${(i * 360 / ALL_SIGNS.length + 5) % 360} 85% 55%)`;
const L3_LABELS = ALL_SIGNS.map((s, i) => [s, signColor(i)]);
const SEVERITIES = ['low', 'medium', 'high'];
const WORK_MAX = 1200; // بیشینهٔ عرض تصویر کاری برای رنگ‌آمیزی روان روی گوشی

const evalsOf = checkId => Store.live('frameEvals').filter(e => e.checkId === checkId);
const evalOf = (checkId, side) => evalsOf(checkId).find(e => e.side === side);
// سطوحی که عکس دارند ولی هنوز ارزیابی نشده‌اند (برای ارزیابی در فرصت آزاد)
function pendingSides() {
  const out = [];
  Store.live('frameChecks').forEach(c => ['A', 'B'].forEach(sd => {
    if (c['photo' + sd] && !evalOf(c.id, sd)?.done) out.push({ c, side: sd });
  }));
  return out;
}

let ev = null;
function viewEval(checkId, side) {
  const c = Store.get('frameChecks', checkId), h = c && Store.get('hives', c.hiveId), f = c && Store.get('frames', c.frameId);
  if (!c || !h || !c['photo' + side]) return notFound();
  const v = Store.get('visits', c.visitId);
  const prev = evalOf(checkId, side);
  ev = { c, h, f, side, prev, step: prev?.rectId ? 1 : 0, tool: { label: 0, mm: 8, erase: false, mode: 'paint', sev: 'medium' }, zoom: 1, undo: [] };
  const steps = ['ev_step_prep', 'ev_step_l1', 'ev_step_l2', 'ev_step_l3'];
  return `
  ${hiveStatusLine(h)}
  <h2>${t('ev_title', { b: fmtNum(c.box), s: fmtNum(c.slot), side })}</h2>
  <div class="muted">${v ? fmtDate(v.date) : ''}</div>
  <div class="ev-steps">${steps.map((k, i) => `<button type="button" class="ev-step" data-step="${i}">${fmtNum(i + 1)}. ${t(k)}</button>`).join('')}</div>
  <div class="card ev-card">
    <div class="ev-tools" id="evTools"></div>
    <div class="ev-wrap" id="evWrap"><div class="ev-stage" id="evStage">
      <canvas id="evBase"></canvas><canvas id="evOver"></canvas><svg id="evSvg"></svg>
    </div></div>
    <div class="hint" id="evHint"></div>
    <div id="evResults"></div>
    <div class="row form-actions">
      <button type="button" class="primary" id="evSave">${t('save')}</button>
      <button type="button" id="evNext">${t('ev_next')}</button>
      <a class="btn" href="#/visit/${c.visitId}/frame/${c.frameId}">${t('back')}</a>
    </div>
  </div>`;
}

async function bindEval() {
  const { c, side, prev } = ev;
  ev.photo = await ImageEditor.loadImg(await Media.url(c['photo' + side]));
  const b = boxesOf(ev.h)[c.box - 1];
  ev.frameW = ev.h.frameW || 482;
  ev.frameH = (b?.kind === 'half' ? b.frameH : ev.h.frameH) || 232;
  if (prev?.rectId) await loadRect(prev); else ev.corners = null;
  document.querySelectorAll('.ev-step').forEach(btn => btn.onclick = () => goStep(+btn.dataset.step));
  $('#evSave').onclick = () => saveEval(false);
  $('#evNext').onclick = () => goStep(Math.min(3, ev.step + 1));
  bindPointer();
  goStep(ev.step);
}

// --- تصویر صاف‌شده و نقشه‌های رنگ‌آمیزی
async function loadRect(rec) {
  ev.rect = ImageEditor.canvasFrom(await ImageEditor.loadImg(await Media.url(rec.rectId)));
  ev.W = ev.rect.width; ev.H = ev.rect.height; ev.pxPerMm = ev.W / ev.frameW;
  ev.inner = rec.inner; ev.comb = rec.comb; ev.corners = rec.corners;
  ev.maps = {};
  for (const L of ['l1', 'l2', 'l3']) ev.maps[L] = rec[L]?.maskId ? await readMask(rec[L].maskId, ev.W, ev.H) : new Uint8Array(ev.W * ev.H);
  ev.queenCells = rec.l1?.queenCells || []; ev.queenPresent = rec.l2?.queenPresent ?? null; ev.queenPt = rec.l2?.queenPt || null;
  ev.points = rec.l3?.points || []; ev.regionSev = rec.l3?.regionSev || {}; ev.conf = { l1: rec.l1?.conf || '', l2: rec.l2?.conf || '', l3: rec.l3?.conf || '' };
  ev.cellMm = rec.l1?.cellMm ?? null; ev.cellManual = !!rec.l1?.cellManual; ev.manualCounts = rec.l1?.countsManual || {};
  ev.beePts = rec.l2?.beePoints || []; ev.beeComplete = !!rec.l2?.beeComplete; ev.beeManual = rec.l2?.beeManual || {}; ev.beeModel = rec.l2?.beeModel || null;
  ev.ai = rec.ai || {};
  if (ev.cellMm == null) ev.cellMm = FrameDetect.combCheck(ev.rect, ev.pxPerMm).pitchMm; // ارزیابی‌های پیش از شمارش
}
function freshRect(canvas, corners) {
  ev.rect = canvas; ev.W = canvas.width; ev.H = canvas.height; ev.pxPerMm = ev.W / ev.frameW; ev.corners = corners;
  // پیش‌فرض‌ها فقط نقطهٔ شروع‌اند و زنبوردار آن‌ها را روی تصویر تنظیم می‌کند
  const ix = ev.W * 0.05, iy = ev.H * 0.1;
  ev.inner = [[ix, iy], [ev.W - ix, iy], [ev.W - ix, ev.H - iy], [ix, ev.H - iy]];
  ev.comb = ev.inner.flatMap((p, i) => { const q = ev.inner[(i + 1) % 4]; return [p.slice(), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; });
  ev.maps = { l1: new Uint8Array(ev.W * ev.H), l2: new Uint8Array(ev.W * ev.H), l3: new Uint8Array(ev.W * ev.H) };
  ev.queenCells = []; ev.queenPresent = null; ev.queenPt = null; ev.points = []; ev.regionSev = {}; ev.conf = { l1: '', l2: '', l3: '' };
  ev.cellMm = null; ev.cellManual = false; ev.manualCounts = {}; ev.beePts = []; ev.beeComplete = false; ev.beeManual = {}; ev.beeModel = null; ev.ai = {};
}
async function readMask(id, W, H) {
  const img = await ImageEditor.loadImg(await Media.url(id));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = Math.round(d[i * 4] / 8); // برچسب × ۸ در کانال قرمز (بدون اتلاف PNG)
  return m;
}
function maskBlob(m) {
  const cv = document.createElement('canvas'); cv.width = ev.W; cv.height = ev.H;
  const g = cv.getContext('2d'), id = g.createImageData(ev.W, ev.H);
  for (let i = 0; i < m.length; i++) { id.data[i * 4] = m[i] * 8; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
  return new Promise(r => cv.toBlob(r, 'image/png'));
}
const labelsOf = L => L === 'l1' ? L1_LABELS : L === 'l2' ? L2_LABELS : L3_LABELS;
const curLayer = () => ['l1', 'l1', 'l2', 'l3'][ev.step];

// --- گام‌ها
function goStep(n) {
  if (n > 0 && !ev.rect) { toast(t('ev_need_rect')); n = 0; }
  ev.step = n; ev.undo = [];
  ev.tool.label = 0; ev.tool.erase = false; ev.tool.mode = n === 0 ? 'shape' : 'paint';
  document.querySelectorAll('.ev-step').forEach(b => b.classList.toggle('active', +b.dataset.step === n));
  renderTools(); drawAll(); renderResults();
}

function renderTools() {
  const box = $('#evTools'), n = ev.step;
  if (n === 0) {
    if (!ev.rect || ev.reRect) {
      if (!ev.corners) autoCorners();
      const det = ev.detect;
      box.innerHTML = `<div class="hint">${t('ev_prep_corners')}</div>
        ${det === undefined ? '' : `<div class="alert ${det ? 'ok' : 'warn'}">${det ? t('ev_comb_found', { mm: fmtNum(det.comb.pitchMm) }) : t('ev_comb_not_found')}</div>`}
        <div class="row"><button type="button" id="evAuto">${t('ev_auto_corners')}</button><button type="button" class="primary" id="evRectify">${t('ev_rectify')}</button></div>`;
      $('#evAuto').onclick = () => { autoCorners(); renderTools(); drawAll(); };
      $('#evRectify').onclick = rectify;
      $('#evHint').textContent = t('ev_hint_corners');
    } else {
      const cc = ev.combCheck;
      box.innerHTML = `<div class="hint">${t('ev_prep_bounds')}</div>
        ${cc ? `<div class="alert ${cc.ok ? 'ok' : 'warn'}">${cc.ok ? t('ev_comb_found', { mm: fmtNum(cc.pitchMm) }) : t(cc.lowRes ? 'ev_comb_lowres' : 'ev_comb_mismatch')}</div>` : ''}
        <div class="legend-checks"><span class="dot" style="background:#4fc3f7"></span> ${t('ev_inner')} <span class="dot" style="background:#f2c14e"></span> ${t('ev_comb')}</div>
        <div class="row"><button type="button" id="evReRect">${t('ev_rerect')}</button></div>`;
      $('#evReRect').onclick = () => { ev.reRect = true; renderTools(); drawAll(); };
      $('#evHint').textContent = t('ev_hint_bounds');
    }
    return;
  }
  const L = curLayer(), labels = labelsOf(L);
  const chips = L === 'l3'
    ? Object.entries(SIGN_GROUPS).map(([g, list]) => `<div class="section-title">${t('sg_' + g)}</div><div class="ev-chips">${list.map(s => { const i = ALL_SIGNS.indexOf(s); return `<button type="button" class="ev-chip" data-label="${i}"><span class="sw" style="background:${L3_LABELS[i][1]}"></span>${t('sign2_' + s)}</button>`; }).join('')}</div>`).join('')
    : `<div class="ev-chips">${labels.map(([k, col], i) => `<button type="button" class="ev-chip ev-chip-col" data-label="${i}" style="background:${col}">${t('lb_' + k)}</button>`).join('')}</div>`; // دکمه به رنگ همان دسته، نوشتهٔ سیاه (۸۸)
  box.innerHTML = `${chips}
    <div class="row ev-row">
      ${L === 'l1' ? `<button type="button" class="ev-mode" data-mode="qcell">● ${t('ev_queen_cell')}</button><button type="button" class="ev-mode" data-mode="qtype">⇄ ${t('ev_qc_type')}</button>` : ''}
      ${L === 'l2' ? `<button type="button" class="ev-mode" data-mode="queen">👑 ${t('ev_queen_spot')}</button><button type="button" class="ev-mode" data-mode="beept">• ${t('ev_bee_point')}</button>` : ''}
      ${L === 'l3' ? `<button type="button" class="ev-mode" data-mode="point">● ${t('ev_point')}</button>` : ''}
      <button type="button" class="ev-mode" data-mode="paint">🖌 ${t('ev_brush')}</button>
      <button type="button" class="ev-mode" data-mode="erase">⌫ ${t('ev_eraser')}</button>
      <button type="button" class="ev-mode" data-mode="pan">✋ ${t('ev_pan')}</button>
      <button type="button" id="evUndo">↶ ${t('ev_undo')}</button>
    </div>
    <div class="row ev-row">
      <label for="evMm">${t('ev_brush_size')}: <b id="evMmV">${fmtNum(ev.tool.mm)}</b> mm</label>
      <input type="range" id="evMm" min="4" max="15" step="1" value="${ev.tool.mm}" style="width:140px">
      <button type="button" id="evZo">−</button><button type="button" id="evZi">+</button>
    </div>
    ${L === 'l1' ? `<div class="row ev-row"><button type="button" id="evFillEmpty">${t('ev_fill_empty')}</button></div>
      <div class="row ev-row"><label for="evCell">${t('ev_cell_size')}</label><input id="evCell" type="number" min="3" max="9" step="0.1" dir="ltr" style="width:90px" value="${ev.cellMm ?? ''}"> mm
        <span class="hint">${ev.cellManual ? t('ev_cell_manual') : ev.cellMm ? t('ev_cell_auto') : t('ev_cell_none')}</span></div>` : ''}
    ${L === 'l2' ? `<div class="row ev-row"><label class="check"><input type="checkbox" id="evBeeAll" ${ev.beeComplete ? 'checked' : ''}> ${t('ev_bee_complete')}</label></div>
      <div class="row ev-row">${L2_LABELS.map(([k]) => `<label for="evBm_${k}">${t('ev_bee_manual', { k: t('lb_' + k) })}</label><input id="evBm_${k}" type="number" min="0" step="1" style="width:90px" value="${ev.beeManual[k] ?? ''}">`).join('')}</div>` : ''}
    ${aiButtons(L)}
    ${L === 'l2' ? `<div class="row ev-row"><span>${t('queen')}:</span>
      <label class="check"><input type="radio" name="evQ" value="yes" ${ev.queenPresent === true ? 'checked' : ''}> ${t('ev_queen_yes')}</label>
      <label class="check"><input type="radio" name="evQ" value="no" ${ev.queenPresent === false ? 'checked' : ''}> ${t('ev_queen_no')}</label></div>` : ''}
    ${L === 'l3' ? `<div class="row ev-row"><label for="evSev">${t('ev_severity')}</label><select id="evSev" style="width:auto">${SEVERITIES.map(s => `<option value="${s}" ${s === ev.tool.sev ? 'selected' : ''}>${t('sev_' + s)}</option>`).join('')}</select></div>` : ''}
    <div class="row ev-row"><label for="evConf">${t('ev_confidence')}</label><select id="evConf" style="width:auto">
      ${['', 'sure', 'medium', 'unsure'].map(k => `<option value="${k}" ${ev.conf[L] === k ? 'selected' : ''}>${k ? t('conf_' + k) : t('none')}</option>`).join('')}</select></div>`;
  const sync = () => {
    box.querySelectorAll('.ev-chip').forEach(b => b.classList.toggle('active', +b.dataset.label === ev.tool.label && ['paint', 'point', 'beept'].includes(ev.tool.mode)));
    box.querySelectorAll('.ev-mode').forEach(b => b.classList.toggle('active', b.dataset.mode === (ev.tool.erase ? 'erase' : ev.tool.mode)));
    $('#evStage').classList.toggle('pan', ev.tool.mode === 'pan');
  };
  box.querySelectorAll('.ev-chip').forEach(b => b.onclick = () => { ev.tool.label = +b.dataset.label; ev.tool.erase = false; if (!['paint', 'point', 'beept'].includes(ev.tool.mode)) ev.tool.mode = 'paint'; sync(); });
  box.querySelectorAll('.ev-mode').forEach(b => b.onclick = () => {
    const m = b.dataset.mode;
    ev.tool.erase = m === 'erase'; ev.tool.mode = m === 'erase' ? 'paint' : m; sync();
  });
  $('#evUndo').onclick = () => { const u = ev.undo.pop(); if (u) { Object.assign(ev, u.state); ev.maps[u.L] = u.map; drawAll(); renderResults(); } };
  $('#evMm').oninput = e => { ev.tool.mm = +e.target.value; $('#evMmV').textContent = fmtNum(ev.tool.mm); };
  $('#evZi').onclick = () => setZoom(ev.zoom * 1.5); $('#evZo').onclick = () => setZoom(ev.zoom / 1.5);
  $('#evFillEmpty')?.addEventListener('click', fillEmpty);
  $('#evCell')?.addEventListener('change', e => { const v = num(e.target.value); ev.cellMm = v > 0 ? v : null; ev.cellManual = v > 0; renderResults(); });
  $('#evBeeAll')?.addEventListener('change', e => { ev.beeComplete = e.target.checked; renderResults(); });
  L2_LABELS.forEach(([k]) => $('#evBm_' + k)?.addEventListener('change', e => { const v = num(e.target.value); if (v == null || v < 0) delete ev.beeManual[k]; else ev.beeManual[k] = Math.round(v); renderResults(); }));
  bindAiButtons(L);
  box.querySelectorAll('input[name=evQ]').forEach(r => r.onchange = () => { ev.queenPresent = r.value === 'yes'; renderResults(); });
  $('#evSev')?.addEventListener('change', e => { ev.tool.sev = e.target.value; });
  $('#evConf').onchange = e => { ev.conf[L] = e.target.value; };
  $('#evHint').textContent = t('ev_hint_' + L);
  sync();
}
const defaultCorners = () => { const w = ev.photo.naturalWidth, h = ev.photo.naturalHeight; return [[w * .1, h * .1], [w * .9, h * .1], [w * .9, h * .9], [w * .1, h * .9]]; };

// پیشنهاد خودکار گوشه‌ها فقط اگر شان تأیید شود؛ وگرنه کادر پیش‌فرض برای تنظیم دستی
function autoCorners() {
  ev.detect = FrameDetect.find(ev.photo, ev.frameW, ev.frameH);
  ev.corners = ev.detect ? ev.detect.corners : defaultCorners();
}
async function rectify() {
  const src = ImageEditor.canvasFrom(ev.photo);
  // اگر قاب در عکس ایستاده (عمودی) گرفته شده، ترتیب گوشه‌ها چرخانده می‌شود تا ضلع بلند قاب عرض تصویر صاف‌شده شود
  ev.corners = FrameDetect.orient(ev.corners, ev.frameW, ev.frameH);
  const [W, H] = ImageEditor.warpSize(ev.corners, ev.frameW / ev.frameH, WORK_MAX);
  const out = ImageEditor.warpCanvas(src, ev.corners, W, H);
  const hadMaps = ev.maps && ev.rect && !ev.reRect;
  freshRect(out, ev.corners.map(p => p.slice()));
  if (hadMaps) toast(t('ev_rerect_reset'));
  ev.reRect = false;
  ev.rectBlob = await new Promise(r => out.toBlob(r, 'image/jpeg', 0.9));
  // بررسی دوباره با مقیاس واقعی: اندازهٔ سلول در تصویر صاف‌شده باید با سلول زنبور جور باشد
  ev.combCheck = FrameDetect.combCheck(out, W / ev.frameW);
  if (!ev.cellManual) ev.cellMm = ev.combCheck.pitchMm; // اندازهٔ سلول از سلول‌های دیده‌شدهٔ همین سطح (۶۹)
  renderTools(); drawAll(); renderResults();
}

// --- رسم: تصویر پایه، لایهٔ رنگی نیمه‌شفاف، دستگیره‌ها و نقطه‌ها
function setZoom(z) { ev.zoom = Math.max(1, Math.min(6, z)); drawAll(); }
function drawAll() {
  const base = $('#evBase'), over = $('#evOver'), svg = $('#evSvg'), wrap = $('#evWrap');
  if (!base) return;
  const showPhoto = ev.step === 0 && (!ev.rect || ev.reRect);
  const img = showPhoto ? ev.photo : ev.rect;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const fit = Math.min(1, (wrap.clientWidth - 4) / iw) * ev.zoom;
  ev.disp = fit; ev.iw = iw; ev.ih = ih;
  const dw = Math.round(iw * fit), dh = Math.round(ih * fit);
  for (const cv of [base, over]) { cv.width = iw; cv.height = ih; cv.style.width = dw + 'px'; cv.style.height = dh + 'px'; }
  $('#evStage').style.width = dw + 'px'; $('#evStage').style.height = dh + 'px';
  base.getContext('2d').drawImage(img, 0, 0);
  over.getContext('2d').clearRect(0, 0, iw, ih);
  svg.setAttribute('viewBox', `0 0 ${iw} ${ih}`); svg.style.width = dw + 'px'; svg.style.height = dh + 'px';
  const r = 10 / fit; // اندازهٔ ثابت دستگیره روی صفحه
  let s = '';
  if (showPhoto) {
    s += `<polygon points="${ev.corners.map(p => p.join(',')).join(' ')}" class="ev-poly corners"/>` + ev.corners.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r * 1.4}" class="ev-h" data-k="corners" data-i="${i}"/>`).join('');
  } else if (ev.step === 0) {
    s += `<polygon points="${ev.inner.map(p => p.join(',')).join(' ')}" class="ev-poly inner"/><polygon points="${ev.comb.map(p => p.join(',')).join(' ')}" class="ev-poly comb"/>`;
    s += ev.inner.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r * 1.3}" class="ev-h inner" data-k="inner" data-i="${i}"/>`).join('');
    s += ev.comb.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" class="ev-h comb" data-k="comb" data-i="${i}"/>`).join('');
  } else {
    paintOverlay(0, 0, ev.W, ev.H);
    s += `<polygon points="${ev.comb.map(p => p.join(',')).join(' ')}" class="ev-poly comb faint"/>`;
    if (ev.step === 1) { classifyQC(); s += ev.queenCells.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" class="ev-pt qc qc-${p[2]}"/>`).join(''); }
    if (ev.step === 2) s += ev.beePts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${Math.max(2, r * 0.45)}" class="ev-pt bee bee-${p[2]}"/>`).join('');
    if (ev.step === 2 && ev.queenPt) s += `<text x="${ev.queenPt[0]}" y="${ev.queenPt[1]}" font-size="${r * 2.4}" text-anchor="middle" dominant-baseline="central">👑</text>`;
    if (ev.step === 3) s += ev.points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${r * (p.sev === 'high' ? 1.4 : p.sev === 'low' ? .8 : 1.1)}" class="ev-pt" style="fill:${L3_LABELS[ALL_SIGNS.indexOf(p.sign)][1]}"/>`).join('');
  }
  svg.innerHTML = s;
}
const parseCol = c => {
  if (c.startsWith('#')) return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const cv = document.createElement('canvas').getContext('2d'); cv.fillStyle = c; const h = cv.fillStyle;
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
};
const COL_CACHE = new Map();
const colsOf = L => { if (!COL_CACHE.has(L)) COL_CACHE.set(L, labelsOf(L).map(([, c]) => parseCol(c))); return COL_CACHE.get(L); };
function paintOverlay(x0, y0, x1, y1) {
  const L = curLayer(), m = ev.maps[L], cols = colsOf(L);
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(ev.W, Math.ceil(x1)); y1 = Math.min(ev.H, Math.ceil(y1));
  if (x1 <= x0 || y1 <= y0) return;
  const g = $('#evOver').getContext('2d'), id = g.createImageData(x1 - x0, y1 - y0), d = id.data;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const v = m[y * ev.W + x], o = ((y - y0) * (x1 - x0) + (x - x0)) * 4;
    if (!v) continue;
    const c = cols[v - 1]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 120; // نیمه‌شفاف تا زیرش دیده شود
  }
  g.putImageData(id, x0, y0);
}

// --- اشاره‌گر: کشیدن دستگیره‌ها، رنگ‌آمیزی، نقطه‌گذاری
function bindPointer() {
  const svg = $('#evSvg');
  let drag = null, painting = false, last = null;
  const pos = e => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / ev.disp, (e.clientY - r.top) / ev.disp]; };
  svg.addEventListener('pointerdown', e => {
    const p = pos(e);
    if (ev.step === 0) {
      const tgt = e.target.closest?.('.ev-h');
      if (tgt) { drag = { k: tgt.dataset.k, i: +tgt.dataset.i }; svg.setPointerCapture(e.pointerId); e.preventDefault(); }
      return;
    }
    if (ev.tool.mode === 'pan') return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId);
    const L = curLayer();
    pushUndo(L);
    if (ev.tool.mode === 'qcell') { toggleNear(ev.queenCells, p, a => a); renderResults(); drawAll(); return; }
    if (ev.tool.mode === 'qtype') { // تغییر دستی نوع شاخون (اضطراری ↔ لبهٔ پایین)
      const q = ev.queenCells.find(q => dist(q, p) < 18 / ev.disp);
      if (q) { q[2] = q[2] === 'emergency' ? 'edge' : 'emergency'; q[3] = 1; }
      renderResults(); drawAll(); return;
    }
    if (ev.tool.mode === 'queen') { ev.queenPt = ev.queenPt && dist(ev.queenPt, p) < 20 / ev.disp ? null : p; if (ev.queenPt) ev.queenPresent = true; renderTools(); drawAll(); renderResults(); return; }
    if (ev.tool.mode === 'beept') { // نقطه روی هر زنبور (کارگر/نر بر اساس دکمهٔ انتخاب‌شده): دادهٔ آموزش شمارش
      const i = ev.beePts.findIndex(q => dist(q, p) < 8 / ev.disp);
      if (i >= 0) ev.beePts.splice(i, 1); else ev.beePts.push([Math.round(p[0]), Math.round(p[1]), Math.min(ev.tool.label, L2_LABELS.length - 1)]);
      drawAll(); renderResults(); return;
    }
    if (ev.tool.mode === 'point') {
      const i = ev.points.findIndex(q => dist([q.x, q.y], p) < 18 / ev.disp);
      if (i >= 0) ev.points.splice(i, 1); else ev.points.push({ sign: ALL_SIGNS[ev.tool.label], x: Math.round(p[0]), y: Math.round(p[1]), sev: ev.tool.sev });
      drawAll(); renderResults(); return;
    }
    painting = true; last = p; dab(p);
  });
  svg.addEventListener('pointermove', e => {
    const p = pos(e);
    if (drag) {
      const arr = ev[drag.k]; arr[drag.i] = [Math.max(0, Math.min(ev.iw, p[0])), Math.max(0, Math.min(ev.ih, p[1]))];
      drawAll(); return;
    }
    if (!painting) return;
    const rad = brushR(), steps = Math.max(1, Math.ceil(dist(last, p) / (rad / 2)));
    for (let s = 1; s <= steps; s++) dab([last[0] + (p[0] - last[0]) * s / steps, last[1] + (p[1] - last[1]) * s / steps]);
    last = p;
  });
  const end = () => { if (painting) renderResults(); drag = null; painting = false; };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const brushR = () => (ev.tool.mm / 2) * ev.pxPerMm;
function toggleNear(arr, p) { const i = arr.findIndex(q => dist(q, p) < 18 / ev.disp); if (i >= 0) arr.splice(i, 1); else arr.push([Math.round(p[0]), Math.round(p[1])]); }
// نوع شاخون از محل آن (۷۲): روی نوزاد کارگر رنگ‌شده (تخم، لارو، سرپوشیده) = اضطراری؛ جای دیگر (لبهٔ پایین شان) = لبه‌ای.
// شعاع بررسی = اندازهٔ یک سلول بزرگ (واقعیت زیستی). نوعی که زنبوردار دستی عوض کرده ([3] = 1) دست نمی‌خورد.
const QC_BROOD = ['eggs', 'openBrood', 'cappedBrood'].map(k => L1_LABELS.findIndex(([x]) => x === k) + 1);
function classifyQC() {
  const m = ev.maps?.l1; if (!m) return;
  const R = Math.max(2, Math.round(7.2 * ev.pxPerMm));
  ev.queenCells.forEach(q => {
    if (q[3]) return;
    let brood = false;
    for (let y = Math.max(0, q[1] - R); y <= Math.min(ev.H - 1, q[1] + R) && !brood; y++)
      for (let x = Math.max(0, q[0] - R); x <= Math.min(ev.W - 1, q[0] + R); x++)
        if ((x - q[0]) ** 2 + (y - q[1]) ** 2 <= R * R && QC_BROOD.includes(m[y * ev.W + x])) { brood = true; break; }
    q[2] = brood ? 'emergency' : 'edge';
  });
}
function pushUndo(L) {
  ev.undo.push({ L, map: ev.maps[L].slice(), state: { queenCells: ev.queenCells.map(q => q.slice()), beePts: ev.beePts.slice(), points: ev.points.slice(), queenPt: ev.queenPt, queenPresent: ev.queenPresent } });
  if (ev.undo.length > 15) ev.undo.shift();
}
function dab([cx, cy]) {
  const L = curLayer(), m = ev.maps[L], r = brushR(), v = ev.tool.erase ? 0 : ev.tool.label + 1;
  if (L === 'l3' && v) { const sg = ALL_SIGNS[ev.tool.label]; ev.regionSev[sg] = maxSev(ev.regionSev[sg], ev.tool.sev); }
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(ev.W - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(ev.H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m[y * ev.W + x] = v;
  const g = $('#evOver').getContext('2d'); g.clearRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  paintOverlay(x0, y0, x1 + 1, y1 + 1);
}
function fillEmpty() {
  pushUndo('l1');
  const comb = polyMask(ev.comb), m = ev.maps.l1, empty = L1_LABELS.findIndex(([k]) => k === 'emptyCells') + 1;
  for (let i = 0; i < m.length; i++) if (comb[i] && !m[i]) m[i] = empty;
  drawAll(); renderResults();
}
function polyMask(poly) {
  const cv = document.createElement('canvas'); cv.width = ev.W; cv.height = ev.H;
  const g = cv.getContext('2d'); g.beginPath(); poly.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
  const d = g.getImageData(0, 0, ev.W, ev.H).data, out = new Uint8Array(ev.W * ev.H);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return out;
}

// --- محاسبهٔ درصدها و مساحت‌ها
function computeAll() {
  if (!ev.rect) return null;
  const comb = polyMask(ev.comb), inner = polyMask(ev.inner), mm2 = 1 / (ev.pxPerMm * ev.pxPerMm);
  let nComb = 0, nInner = 0, nCombInInner = 0;
  for (let i = 0; i < comb.length; i++) { if (comb[i]) nComb++; if (inner[i]) { nInner++; if (comb[i]) nCombInInner++; } }
  const count = (L, within) => { const n = labelsOf(L).map(() => 0), m = ev.maps[L]; for (let i = 0; i < m.length; i++) if (m[i] && within[i]) n[m[i] - 1]++; return n; };
  const c1 = count('l1', comb), c2 = count('l2', inner), c3 = count('l3', inner);
  const pct = (n, d) => d ? +(100 * n / d).toFixed(1) : 0;
  const l1 = Object.fromEntries(L1_LABELS.map(([k], i) => [k, pct(c1[i], nComb)]));
  const l1Area = Object.fromEntries(L1_LABELS.map(([k], i) => [k, Math.round(c1[i] * mm2)]));
  const unpainted = pct(nComb - c1.reduce((a, b) => a + b, 0), nComb);
  const gap = pct(nInner - nCombInInner, nInner);
  const l2 = Object.fromEntries(L2_LABELS.map(([k], i) => [k, pct(c2[i], nInner)]));
  const l3 = {};
  ALL_SIGNS.forEach((s, i) => {
    const pts = ev.points.filter(p => p.sign === s);
    if (c3[i] || pts.length) l3[s] = { areaPct: pct(c3[i], nInner), points: pts.length, sev: [...pts.map(p => p.sev), ev.regionSev?.[s]].filter(Boolean).sort((a, b) => SEVERITIES.indexOf(b) - SEVERITIES.indexOf(a))[0] || null };
  });
  // تعداد سلول هر دسته = مساحت رنگ‌شده ÷ مساحت یک سلول شش‌ضلعی (فاصلهٔ مرکز تا مرکز d ← مساحت ‎√3/2·d²‎) (۵۷، ۶۹)
  const cellArea = ev.cellMm ? Math.sqrt(3) / 2 * ev.cellMm ** 2 : null;
  const counts = cellArea ? Object.fromEntries(L1_LABELS.map(([k], i) => [k, Math.round(c1[i] * mm2 / cellArea)])) : null;
  const cellsTotal = cellArea ? Math.round(nComb * mm2 / cellArea) : null;
  // زنبور: دستی ← (نقطه‌گذاری کامل) ← تخمین مدل (۵۸)
  const bees = Object.fromEntries(L2_LABELS.map(([k], i) => {
    const pts = ev.beePts.filter(q => q[2] === i).length;
    const v = ev.beeManual[k] != null ? { n: ev.beeManual[k], src: 'manual' } : ev.beeComplete ? { n: pts, src: 'points' } : ev.beeModel?.[k] != null ? { n: ev.beeModel[k], src: 'model' } : pts ? { n: pts, src: 'points_partial' } : { n: null, src: null };
    return [k, { ...v, pts }];
  }));
  classifyQC();
  const qcEmergency = ev.queenCells.filter(q => q[2] === 'emergency').length;
  return { l1, l1Area, unpainted, gap, l2, l3, combMm2: Math.round(nComb * mm2), innerMm2: Math.round(nInner * mm2), queenCells: ev.queenCells.length, qcEmergency, qcEdge: ev.queenCells.length - qcEmergency, counts, cellsTotal, bees };
}
function renderResults() {
  const box = $('#evResults'); if (!box) return;
  const r = computeAll();
  if (!r) { box.innerHTML = ''; return; }
  const row = (k, v, col, n, key) => `<tr><td>${col ? `<span class="sw" style="background:${col}"></span>` : ''}${k}</td><td class="num">${fmtNum(v)}٪</td>${n !== undefined ? `<td class="num">${n == null ? '—' : fmtNum(n)}</td><td><input class="mc" data-mc="${key}" type="number" min="0" step="1" value="${ev.manualCounts[key] ?? ''}" placeholder="${t('ev_manual')}"></td>` : ''}</tr>`;
  if (ev.step <= 1) box.innerHTML = `<div class="section-title">${t('ev_results_l1', { a: fmtNum((r.combMm2 / 1e4).toFixed(1)) })}</div><div class="table-wrap"><table>
      <tr><th></th><th>٪</th><th>${t('ev_count')}</th><th>${t('ev_count_manual')}</th></tr>
      ${L1_LABELS.map(([k, c]) => row(t('lb_' + k), r.l1[k], c, r.counts ? r.counts[k] : null, k)).join('')}
      ${r.cellsTotal != null ? `<tr><td>${t('ev_cells_total')}</td><td></td><td class="num">${fmtNum(r.cellsTotal)}</td><td></td></tr>` : ''}
      ${row(t('ev_unpainted'), r.unpainted)}
      <tr><td>${t('lb_queenCells')}</td><td class="num">${fmtNum(r.queenCells)}</td></tr>
      ${r.queenCells ? `<tr><td>· ${t('qc_t_emergency')}</td><td class="num">${fmtNum(r.qcEmergency)}</td></tr><tr><td>· ${t('qc_edge')}</td><td class="num">${fmtNum(r.qcEdge)}</td></tr>` : ''}
      ${row(t('lb_gap'), r.gap)}</table></div>`;
  else if (ev.step === 2) box.innerHTML = `<div class="section-title">${t('ev_results_l2', { a: fmtNum((r.innerMm2 / 1e4).toFixed(1)) })}</div><div class="table-wrap"><table>
      ${L2_LABELS.map(([k, c]) => row(t('lb_' + k), r.l2[k], c)).join('')}
      ${L2_LABELS.map(([k]) => { const b = r.bees[k]; return `<tr><td>${t('ev_bee_count', { k: t('lb_' + k) })}</td><td class="num">${b.n == null ? '—' : fmtNum(b.n)}${b.src ? ` <span class="muted">(${t('bsrc_' + b.src)})</span>` : ''}</td></tr>`; }).join('')}
      <tr><td>${t('queen')}</td><td class="num">${ev.queenPresent == null ? t('none') : t(ev.queenPresent ? 'ev_queen_yes' : 'ev_queen_no')}</td></tr></table></div>`;
  else box.innerHTML = `<div class="section-title">${t('ev_results_l3')}</div>${Object.keys(r.l3).length ? `<div class="table-wrap"><table>
      ${Object.entries(r.l3).map(([s, v]) => `<tr><td><span class="sw" style="background:${L3_LABELS[ALL_SIGNS.indexOf(s)][1]}"></span>${t('sign2_' + s)}</td><td>${v.points ? t('ev_n_points', { n: fmtNum(v.points) }) : ''} ${v.areaPct ? fmtNum(v.areaPct) + '٪' : ''}</td><td>${v.sev ? t('sev_' + v.sev) : ''}</td></tr>`).join('')}
      </table></div>` : `<div class="muted">${t('ev_no_signs')}</div>`}`;
  // شمارش دستی هر دسته (جایگزین عدد محاسبه‌شده)
  box.querySelectorAll('[data-mc]').forEach(i => i.onchange = () => { const v = num(i.value); if (v == null || v < 0) delete ev.manualCounts[i.dataset.mc]; else ev.manualCounts[i.dataset.mc] = Math.round(v); });
}

// --- ذخیره: تصویر صاف‌شده، نقشه‌ها و نتیجه‌ها؛ نشانه‌های لایهٔ ۳ پروندهٔ سلامت باز می‌کنند
async function saveEval() {
  if (!ev.rect) { toast(t('ev_need_rect')); return; }
  const r = computeAll(), prev = ev.prev;
  let rectId = prev?.rectId;
  if (ev.rectBlob) { rectId = await Media.addBlob(ev.rectBlob); ev.rectBlob = null; }
  const ids = {};
  for (const L of ['l1', 'l2', 'l3']) ids[L] = await Media.addBlob(await maskBlob(ev.maps[L]));
  const rec = {
    checkId: ev.c.id, hiveId: ev.c.hiveId, frameId: ev.c.frameId, visitId: ev.c.visitId, side: ev.side, box: ev.c.box, slot: ev.c.slot,
    rectId, corners: ev.corners, size: [ev.W, ev.H], pxPerMm: ev.pxPerMm, frameMm: [ev.frameW, ev.frameH], inner: ev.inner, comb: ev.comb,
    combMm2: r.combMm2, innerMm2: r.innerMm2,
    l1: { maskId: ids.l1, pct: r.l1, areaMm2: r.l1Area, unpaintedPct: r.unpainted, gapPct: r.gap, queenCells: ev.queenCells, conf: ev.conf.l1,
      cellMm: ev.cellMm, cellManual: ev.cellManual, counts: r.counts && Object.fromEntries(Object.entries(r.counts).map(([k, n]) => [k, ev.manualCounts[k] ?? n])), countsAuto: r.counts, countsManual: ev.manualCounts, cellsTotal: r.cellsTotal },
    l2: { maskId: ids.l2, pct: r.l2, queenPresent: ev.queenPresent, queenPt: ev.queenPt, conf: ev.conf.l2,
      beePoints: ev.beePts, beeComplete: ev.beeComplete, beeManual: ev.beeManual, beeModel: ev.beeModel, bees: Object.fromEntries(Object.entries(r.bees).map(([k, b]) => [k, b.n])) },
    ai: ev.ai,
    l3: { maskId: ids.l3, signs: r.l3, points: ev.points, regionSev: ev.regionSev, conf: ev.conf.l3 },
    done: true, evaluatedAt: new Date().toISOString(),
  };
  if (prev) rec.id = prev.id;
  ev.prev = Store.upsert('frameEvals', rec);
  openCasesFrom(ev.prev);
  toast(t('saved'));
}

// --- پروندهٔ سلامت: هر نشانهٔ تازه برای کندو یک پرونده با وضعیت «مشکوک» باز می‌کند
const CASE_STAGES = ['suspected', 'confirmed', 'treating', 'recovered', 'relapse'];
function openCasesFrom(e) {
  Object.entries(e.l3.signs || {}).forEach(([sign, v]) => {
    const open = Store.live('healthCases').find(c => c.hiveId === e.hiveId && c.sign === sign && c.status !== 'recovered');
    if (open) {
      if (!open.evalIds.includes(e.id)) Store.upsert('healthCases', { id: open.id, evalIds: [...open.evalIds, e.id], severity: maxSev(open.severity, v.sev), lastSeen: todayISO() });
    } else {
      const hc = Store.upsert('healthCases', { hiveId: e.hiveId, apiaryId: Store.get('hives', e.hiveId)?.apiaryId, sign, status: 'suspected', severity: v.sev, openedAt: todayISO(), lastSeen: todayISO(), evalIds: [e.id], treatments: [] });
      Store.logEvent('case_open', e.hiveId, { caseId: hc.id, sign });
    }
  });
}
const maxSev = (a, b) => [a, b].filter(Boolean).sort((x, y) => SEVERITIES.indexOf(y) - SEVERITIES.indexOf(x))[0] || null;
const casesOf = hiveId => Store.live('healthCases').filter(c => c.hiveId === hiveId);
// دورهٔ منع برداشت عسل فعال (تا پایان آن برداشت توصیه نمی‌شود)
const withdrawalUntil = hiveId => casesOf(hiveId).flatMap(c => c.treatments || []).map(tr => tr.withdrawalEnd).filter(d => d && d >= todayISO()).sort().pop() || null;
// بیماری واگیر در زنبورستان: فقط وقتی متخصص در risk-config واگیر بودن را تعیین کرده باشد
function contagionAlerts(h) {
  return Store.live('healthCases').filter(c => c.apiaryId === h.apiaryId && c.hiveId !== h.id && ['confirmed', 'treating', 'relapse'].includes(c.status)
    && RISK_CONFIG.factors[c.sign]?.contagious === true);
}

// --- جمع‌بندی سطح کندو از آخرین بازرسی ارزیابی‌شده (همهٔ قاب‌ها و هر دو سطح)
// جمع‌بندی ارزیابی یک بازدید (پیش‌فرض: آخرین بازدید ارزیابی‌شده)
function hiveEvalSummary(hiveId, visitId) {
  const evs = Store.live('frameEvals').filter(e => e.hiveId === hiveId && e.done && (!visitId || e.visitId === visitId));
  if (!evs.length) return null;
  const lastVisit = evs.map(e => Store.get('visits', e.visitId)).filter(Boolean).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  const list = evs.filter(e => e.visitId === lastVisit?.id);
  const area = {}, counts = {}, bees = {}, beeSides = {}; let comb = 0, inner = 0, worker = 0, drone = 0, qc = 0, queen = false, countedSides = 0;
  list.forEach(e => {
    comb += e.combMm2 || 0; inner += e.innerMm2 || 0; qc += (e.l1.queenCells || []).length; queen = queen || e.l2.queenPresent === true;
    L1_LABELS.forEach(([k]) => { area[k] = (area[k] || 0) + (e.l1.areaMm2?.[k] || 0); });
    worker += (e.l2.pct.worker || 0) * (e.innerMm2 || 0) / 100; drone += (e.l2.pct.drone || 0) * (e.innerMm2 || 0) / 100;
    if (e.l1.counts) { countedSides++; L1_LABELS.forEach(([k]) => { counts[k] = (counts[k] || 0) + (e.l1.counts[k] || 0); }); }
    L2_LABELS.forEach(([k]) => { if (e.l2.bees?.[k] != null) { bees[k] = (bees[k] || 0) + e.l2.bees[k]; beeSides[k] = (beeSides[k] || 0) + 1; } });
  });
  const signs = {};
  list.forEach(e => Object.entries(e.l3.signs || {}).forEach(([s, v]) => {
    const x = signs[s] || (signs[s] = { sides: 0, sev: null, points: 0, areaMm2: 0 });
    x.sides++; x.sev = maxSev(x.sev, v.sev); x.points += v.points || 0; x.areaMm2 += (v.areaPct || 0) * (e.innerMm2 || 0) / 100;
  }));
  return { visit: lastVisit, sides: list.length, comb, inner, area, workerPct: inner ? 100 * worker / inner : 0, dronePct: inner ? 100 * drone / inner : 0, queenCells: qc, queen, signs, counts, countedSides, bees, beeSides };
}
function summaryCard(h) {
  const s = hiveEvalSummary(h.id);
  if (!s) return '';
  const dm2 = mm => fmtNum((mm / 1e4).toFixed(2));
  return `<div class="card"><h3>${t('sum_title')}</h3>
    <div class="muted">${fmtDate(s.visit?.date)} · ${t('sum_sides', { n: fmtNum(s.sides) })}</div>
    <div class="section-title">${t('ev_step_l1')}</div>
    <div class="table-wrap"><table>${L1_LABELS.filter(([k]) => s.area[k]).map(([k, c]) => `<tr><td><span class="sw" style="background:${c}"></span>${t('lb_' + k)}</td><td class="num">${dm2(s.area[k])} dm²</td><td class="num">${s.countedSides ? fmtNum(s.counts[k] || 0) : ''}</td><td class="num">${fmtNum(s.comb ? (100 * s.area[k] / s.comb).toFixed(1) : 0)}٪</td></tr>`).join('')}
      <tr><td>${t('lb_queenCells')}</td><td class="num">${fmtNum(s.queenCells)}</td><td></td><td></td></tr></table></div>
    ${s.countedSides ? `<div class="hint">${t('sum_counts_hint', { n: fmtNum(s.countedSides) })}</div>` : ''}
    <div class="section-title">${t('ev_step_l2')}</div>
    <div>${t('lb_worker')}: ${fmtNum(s.workerPct.toFixed(1))}٪ · ${t('lb_drone')}: ${fmtNum(s.dronePct.toFixed(1))}٪ · ${t('queen')}: ${t(s.queen ? 'ev_queen_yes' : 'sum_queen_not_seen')}</div>
    ${L2_LABELS.some(([k]) => s.bees[k] != null) ? `<div>${L2_LABELS.filter(([k]) => s.bees[k] != null).map(([k]) => t('sum_bees', { k: t('lb_' + k), n: fmtNum(s.bees[k]), s: fmtNum(s.beeSides[k]) })).join(' · ')}</div>` : ''}
    <div class="section-title">${t('ev_step_l3')}</div>
    <div>${Object.keys(s.signs).length ? Object.entries(s.signs).map(([k, v]) => `${t('sign2_' + k)} (${t('sum_sides', { n: fmtNum(v.sides) })}${v.sev ? '، ' + t('sev_' + v.sev) : ''})`).join(' · ') : t('ev_no_signs')}</div>
  </div>`;
}

// --- صفحهٔ پرونده‌های سلامت کندو
function healthCard(h) {
  const cs = casesOf(h.id), wd = withdrawalUntil(h.id), cont = contagionAlerts(h);
  if (!cs.length && !wd && !cont.length) return '';
  return `<div class="card"><h3>${t('cases_title')}</h3>
    ${wd ? `<div class="alert crit"><b>${t('withdrawal_active', { d: fmtDate(wd) })}</b>${t('withdrawal_hint')}</div>` : ''}
    ${cont.map(c => `<div class="alert crit"><b>${t('contagion_alert', { s: t('sign2_' + c.sign) })}</b>${esc(hiveLabel(Store.get('hives', c.hiveId) || {}))}</div>`).join('')}
    ${cs.map(c => `<a class="pick" href="#/case/${c.id}"><span class="pick-main"><b>${t('sign2_' + c.sign)}</b><span class="muted">${t('case_' + c.status)} · ${c.severity ? t('sev_' + c.severity) : ''} · ${fmtDate(c.openedAt)}</span></span></a>`).join('')}
  </div>`;
}
function viewCase(id) {
  const c = Store.get('healthCases', id), h = c && Store.get('hives', c.hiveId);
  if (!c || !h) return notFound();
  return `${hiveStatusLine(h)}
  <h2>${t('case_title', { s: t('sign2_' + c.sign) })}</h2>
  <div class="card">
    <div class="grid">
      <div><label for="cs_status">${t('case_status')}</label><select id="cs_status">${CASE_STAGES.map(k => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${t('case_' + k)}</option>`).join('')}</select></div>
      <div><label>${t('ev_severity')}</label><div>${c.severity ? t('sev_' + c.severity) : t('none')}</div></div>
      <div><label>${t('case_opened')}</label><div>${fmtDate(c.openedAt)}</div></div>
    </div>
    <div class="hint">${t('case_contagious_note')}</div>
  </div>
  <div class="card"><h3>${t('treatments')}</h3>
    ${(c.treatments || []).length ? `<ul class="timeline">${c.treatments.map(tr => `<li><b>${esc(tr.product)}</b> ${esc(tr.dose || '')} — ${fmtDate(tr.start)}${tr.end ? ' – ' + fmtDate(tr.end) : ''}${tr.withdrawalEnd ? ` · ${t('withdrawal_until', { d: fmtDate(tr.withdrawalEnd) })}` : ''}</li>`).join('')}</ul>` : `<div class="muted">${t('none')}</div>`}
    <form id="trForm" class="grid" novalidate style="margin-top:10px">
      <div><label for="tr_p">${t('tr_product')}</label><input id="tr_p"></div>
      <div><label for="tr_d">${t('tr_dose')}</label><input id="tr_d"></div>
      <div><label>${t('tr_start')}</label>${dateField('tr_s', todayISO(), { past: 2 })}</div>
      <div><label>${t('tr_end')}</label>${dateField('tr_e', null, { empty: true, future: true, past: 2 })}</div>
      <div><label>${t('tr_withdrawal')}</label>${dateField('tr_w', null, { empty: true, future: true, past: 2 })}</div>
      <div class="end"><button type="submit" class="primary">${t('tr_add')}</button></div>
    </form>
  </div>`;
}
function bindCase(id) {
  const c = Store.get('healthCases', id);
  $('#cs_status').onchange = e => {
    logChanges(c.hiveId, 'case', { caseStatus: c.status }, { caseStatus: e.target.value }, ['caseStatus']);
    Store.upsert('healthCases', { id, status: e.target.value, statusAt: todayISO() }); toast(t('saved'));
  };
  $('#trForm').onsubmit = e => {
    e.preventDefault();
    const p = $('#tr_p').value.trim(); if (!p) { $('#tr_p').focus(); return; }
    const tr = { product: p, dose: $('#tr_d').value.trim(), start: $('#tr_s').value, end: $('#tr_e').value || null, withdrawalEnd: $('#tr_w').value || null };
    Store.upsert('healthCases', { id, treatments: [...(c.treatments || []), tr], status: c.status === 'suspected' || c.status === 'confirmed' ? 'treating' : c.status });
    Store.logEvent('treatment', c.hiveId, { caseId: id, sign: c.sign, product: p, withdrawalEnd: tr.withdrawalEnd });
    toast(t('saved')); route();
  };
}
