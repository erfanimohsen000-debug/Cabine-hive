'use strict';
// لوازم کندو و وزن خالص (۲۶۷–۲۷۳، ۲۸۱): فهرست لوازم با وزن هر قلم در داشبورد (جدول equipment)؛
// برای هر کندو تعداد هر قلم × وزن آن = وزن قلم، و جمع آن‌ها = وزن لوازم. وزن خالص = وزن ناخالص (ترازو) − وزن لوازم.
// تعداد اقلام خودکار از ساختار کندو (طبقه‌ها، مانع ملکه، قاب‌ها) یا پیش‌فرض؛ زنبوردار می‌تواند تعداد را عوض یا تیک را بردارد.
// وزن لوازم هنگام هر وزن‌کشی در همان رکورد نگه داشته می‌شود تا وزن خالص گذشته با تغییر لوازم عوض نشود (۲۶۸ الف).
// وزن‌کشی همیشه پیش از شربت‌دهی؛ فقط وزن شربت‌خوری خالی کم می‌شود (۲۶۹).
const COMB_KINDS = ['drawn', 'brood', 'honey', 'pollen'];
const EQUIP_BUILTIN = [
  { key: 'hiveLid', auto: h => boxesOf(h).length ? 1 : 0 },                                         // کندو با درب (طبقهٔ اول، کف و درب)
  { key: 'extraBox', auto: h => boxesOf(h).slice(1).filter(b => b.kind !== 'half').length },       // «طبق»: طبقه‌های دوم به بعد (۲۹۲، ۲۹۷)
  { key: 'halfBox', auto: h => boxesOf(h).slice(1).filter(b => b.kind === 'half').length },          // نیم‌طبق
  { key: 'excluder', auto: h => boxesOf(h).filter(b => b.excluder).length },                           // مانع ملکه
  { key: 'foundationFrame', auto: h => Store.framesOf(h.id).filter(f => f.kind === 'foundation').length, frame: true }, // قاب موم‌دار
  { key: 'drawnFrame', auto: h => Store.framesOf(h.id).filter(f => COMB_KINDS.includes(f.kind || 'drawn')).length, frame: true }, // پوکه
  { key: 'frameFeeder', auto: h => Store.framesOf(h.id).filter(f => f.kind === 'feeder').length },  // شربت‌خوری قابی
  { key: 'plateFeeder', def: 0 }, { key: 'pollenTrap', def: 0 },
];
// اقلامی که از فهرست برداشته شدند (۲۹۲، ۲۹۷): درپوش داخلی، پلاستیک، عایق
const EQUIP_DROPPED = ['innerCover', 'plastic', 'insulation'];
const builtinOf = key => EQUIP_BUILTIN.find(b => b.key === key);
// فهرست لوازم (اقلام پیش‌فرض یک بار ساخته می‌شوند؛ اقلام تازهٔ زنبوردار پس از آن‌ها)
function equipCatalog() {
  if (Store.key) Store.live('equipment').filter(r => EQUIP_DROPPED.includes(r.key)).forEach(r => Store.remove('equipment', r.id));
  const rows = Store.live('equipment');
  if (Store.key && EQUIP_BUILTIN.some(b => !rows.some(r => r.key === b.key))) {
    EQUIP_BUILTIN.forEach((b, i) => { if (!rows.some(r => r.key === b.key)) Store.upsert('equipment', { key: b.key, weight: null, order: i }); });
    return Store.live('equipment').sort(equipOrder);
  }
  return rows.sort(equipOrder);
}
const equipOrder = (a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt || '').localeCompare(b.createdAt || '');
const equipName = r => r.key ? t('eq_' + r.key) : r.name;
// لوازم یک کندو: هر قلم با تعداد خودکار/پیش‌فرض، تعداد انتخابی زنبوردار و تیک
function hiveEquip(h) {
  const ov = h.equip || {};
  const items = equipCatalog().map(r => {
    const b = r.key && builtinOf(r.key), auto = b?.auto ? b.auto(h) : null, base = auto ?? b?.def ?? 0, o = ov[r.id] || {};
    const count = o.count ?? base, on = o.on ?? (base > 0);
    const n = on ? count : 0;
    return { row: r, name: equipName(r), auto: b?.auto ? auto : null, base, count, on, n, weight: r.weight, total: n && r.weight != null ? +(n * r.weight).toFixed(3) : n ? null : 0, frame: !!b?.frame };
  });
  const used = items.filter(x => x.n > 0), ok = used.length > 0 && used.every(x => x.weight != null);
  const sum = list => +list.reduce((a, x) => a + (x.total || 0), 0).toFixed(3);
  return { items, ok, tare: ok ? sum(used) : null, tareFrames: ok ? sum(used.filter(x => x.frame)) : null };
}
// برای ثبت در هر وزن‌کشی
const weighSnapshot = h => { const e = hiveEquip(h); return { at: new Date().toISOString(), tare: e.tare, tareFrames: e.tareFrames, tareOk: e.ok }; };
const netOf = x => x.total != null && x.tareOk && x.tare != null ? +(x.total - x.tare).toFixed(3) : null;

// --- صفحهٔ فهرست لوازم (از داشبورد)
function viewEquipment() {
  const list = equipCatalog(), u = t('unit_' + wUnit());
  return `<h2>🧰 ${t('eq_title')}</h2>
  <form id="eqForm" class="card" novalidate>
    <div class="hint">${t('eq_hint')}</div>
    <div class="table-wrap"><table>
      <tr><th>${t('eq_item')}</th><th>${t('eq_weight')} (${u})</th><th></th></tr>
      ${list.map(r => `<tr><td>${esc(equipName(r))}</td>
        <td><input type="number" min="0" step="0.01" inputmode="decimal" dir="ltr" data-eqw="${r.id}" value="${wInput(r.weight)}" style="max-width:120px" aria-label="${esc(equipName(r))}"></td>
        <td>${r.key ? '' : `<button type="button" class="small" data-eqdel="${r.id}" aria-label="${t('remove')}">🗑</button>`}</td></tr>`).join('')}
    </table></div>
    <div class="section-title">${t('eq_add')}</div>
    <div class="grid"><div><label for="eq_name">${t('eq_item')}</label><input id="eq_name" maxlength="60"></div>${wField('eq_w', null, t('eq_weight'))}</div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div>
  </form>`;
}
function bindEquipment() {
  document.querySelectorAll('[data-eqdel]').forEach(b => b.onclick = async () => {
    if (!await ask(t('eq_del_q'))) return;
    Store.remove('equipment', b.dataset.eqdel); route();
  });
  $('#eqForm').onsubmit = e => {
    e.preventDefault();
    document.querySelectorAll('[data-eqw]').forEach(i => {
      const r = Store.get('equipment', i.dataset.eqw), w = wParse(i.value);
      if (r && (r.weight ?? null) !== w) Store.upsert('equipment', { id: r.id, weight: w });
    });
    const name = $('#eq_name').value.trim();
    if (name) Store.upsert('equipment', { key: null, name, weight: wParse($('#eq_w').value), order: 500 });
    toast(t('saved')); route();
  };
}

// --- لوازم یک کندو
function equipCard(h) {
  const e = hiveEquip(h);
  return `<div class="card"><div class="row"><h3>🧰 ${t('eq_hive')}</h3><span class="spacer"></span><a class="btn small" href="#/hive/${h.id}/equip">${t('edit')}</a></div>
    <div>${t('eq_tare')}: <b>${e.ok ? wText(e.tare) : `<span class="warn-text">${t('eq_incomplete')}</span>`}</b></div>
    <div class="muted">${e.items.filter(x => x.n > 0).map(x => `${esc(x.name)} × ${fmtNum(x.n)}`).join('، ') || t('none')}</div></div>`;
}
function viewHiveEquip(id) {
  const h = Store.get('hives', id); if (!h) return notFound();
  const e = hiveEquip(h);
  return `${hiveStatusLine(h)}<h2>🧰 ${t('eq_hive')}</h2>
  <form id="heForm" class="card" novalidate>
    <div class="hint">${t('eq_hive_hint')}</div>
    <div class="table-wrap"><table>
      <tr><th></th><th>${t('eq_item')}</th><th>${t('eq_count')}</th><th>${t('eq_weight')}</th><th>${t('eq_total')}</th></tr>
      ${e.items.map(x => `<tr><td><input type="checkbox" data-heon="${x.row.id}" ${x.on ? 'checked' : ''} aria-label="${esc(x.name)}"></td>
        <td>${esc(x.name)}${x.auto != null ? ` <span class="muted">(${t('eq_auto', { n: fmtNum(x.auto) })})</span>` : ''}</td>
        <td><input type="number" min="0" max="99" step="1" inputmode="numeric" dir="ltr" data-hen="${x.row.id}" value="${x.count}" style="max-width:70px" aria-label="${t('eq_count')}"></td>
        <td class="num">${x.weight != null ? wText(x.weight) : `<span class="warn-text">—</span>`}</td>
        <td class="num">${x.n ? (x.total != null ? wText(x.total) : '—') : ''}</td></tr>`).join('')}
      <tr><th></th><th>${t('eq_tare')}</th><th></th><th></th><th class="num">${e.ok ? wText(e.tare) : `<span class="warn-text">${t('eq_incomplete')}</span>`}</th></tr>
    </table></div>
    ${e.ok ? '' : `<div class="alert warn">${t('eq_incomplete_hint')} <a href="#/equipment">${t('eq_title')}</a></div>`}
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/hive/${h.id}">${t('cancel')}</a></div>
  </form>`;
}
function bindHiveEquip(id) {
  const h = Store.get('hives', id);
  $('#heForm').onsubmit = ev => {
    ev.preventDefault();
    const cur = hiveEquip(h), equip = {};
    cur.items.forEach(x => {
      const on = document.querySelector(`[data-heon="${x.row.id}"]`).checked;
      const n = Math.max(0, Math.min(99, parseInt(toAsciiDigits(document.querySelector(`[data-hen="${x.row.id}"]`).value), 10) || 0));
      // فقط آنچه با خودکار/پیش‌فرض فرق دارد نگه داشته می‌شود تا تعداد خودکار با تغییر کندو به‌روز بماند
      const o = {}; if (n !== x.base) o.count = n; if (on !== (x.base > 0)) o.on = on;
      if (Object.keys(o).length) equip[x.row.id] = o;
    });
    logChanges(h.id, 'hive', { equipTare: cur.tare }, { equipTare: hiveEquip({ ...h, equip }).tare }, ['equipTare']);
    Store.upsert('hives', { id: h.id, equip }); toast(t('saved')); location.hash = '#/hive/' + h.id;
  };
}
