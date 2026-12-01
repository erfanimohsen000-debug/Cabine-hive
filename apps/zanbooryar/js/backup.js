'use strict';
// پشتیبان روزانه (۱۹۳–۱۹۷، ۲۰۷–۲۱۱، ۲۱۷–۲۲۰): هر روزی که تغییری بوده، یک فایل ZIP فشرده و کوچک با تاریخ همان روز
// روی گوشی ساخته می‌شود (فقط تغییرات و عکس/صداهای تازه) و همان فایل به سرور زنبوریار می‌رود؛ سرور همه را برای همیشه نگه می‌دارد.
// تغییرات امروز فردا پشتیبان می‌شوند (یک فایل برای هر روز، نه فایل عظیم و نه چند فایل در روز؛ ۲۱۹).
// روی گوشی فایل‌های رسیده به سرور فقط ۳۰ روز می‌مانند (۲۲۰ الف)؛ اصل داده‌ها در خود زنبوریار است و با پاک شدن پشتیبان از دست نمی‌رود.
// بازیابی (۲۱۱ ب): موارد پاک‌شده یا تغییرکرده پس از تاریخ انتخابی به حالت همان تاریخ برمی‌گردند و موارد تازه‌تر می‌مانند.
const Backup = (() => {
  const KEEP_DAYS = 30; // مقدار زنبوردار (۲۲۰ الف)
  const KEY = () => 'zanbooryar.bk.' + (Net.s.me?.id || '');
  const st = () => { try { return JSON.parse(localStorage.getItem(KEY()) || '{}'); } catch { return {}; } };
  const setSt = v => { try { localStorage.setItem(KEY(), JSON.stringify(v)); } catch { toast(t('save_failed')); } };
  const localDay = iso => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
  const stamp = r => r.updatedAt || r.createdAt || '';
  const ext = type => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'video/mp4': 'mp4', 'video/webm': 'webm' }[type] || 'bin');
  const userMedia = async () => { const refs = JSON.stringify(Store.data); return (await Media.all()).filter(m => !m.kind && refs.includes(m.id)); };
  let running = false;

  // تغییرات بازهٔ (since, until]؛ since خالی = همه چیز (نخستین پشتیبان)
  async function changes(since, until) {
    const data = {}; let n = 0, last = '';
    for (const tb of TABLES) {
      data[tb] = Store.data[tb].filter(r => stamp(r) > since && stamp(r) <= until);
      n += data[tb].length; data[tb].forEach(r => { if (stamp(r) > last) last = stamp(r); });
    }
    const media = (await userMedia()).filter(m => (m.createdAt || '') > since && (m.createdAt || '') <= until);
    media.forEach(m => { if (m.createdAt > last) last = m.createdAt; });
    return { data, n, media, last };
  }
  // ZIP: backup.json فشرده (deflate) + عکس و صداها (خودشان فشرده‌اند)
  async function deflate(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
  }
  async function makeZip(c, meta) {
    const files = [], list = [];
    for (const m of c.media) { const name = `media/${m.id}.${ext(m.type)}`; list.push({ id: m.id, type: m.type, createdAt: m.createdAt, file: name }); files.push({ name, data: await blobBytes(m.blob) }); }
    const json = new TextEncoder().encode(JSON.stringify({ app: 'zanbooryar', v: 1, schemaVersion: SCHEMA_VERSION, user: Net.s.me?.username || '', ...meta, data: c.data, media: list }));
    files.unshift({ name: 'backup.json', data: json, comp: await deflate(json) });
    return zipBlob(files);
  }

  // پشتیبان روزانه: تغییرات تا آغاز امروز (upto: تا همین لحظه، پیش از بازیابی)
  async function run(upto) {
    if (!Net.s.me?.id || !Store.key || running) return; running = true;
    try {
      const s = st(), until = upto || startOfToday();
      if ((s.base || '') < until) {
        const c = await changes(s.base || '', until);
        if (c.n || c.media.length) {
          const day = localDay(c.last || until), blob = await makeZip(c, { kind: 'daily', day, since: s.base || null, until });
          const id = await Media.addBlob(blob, 'backup');
          (s.list ||= []).push({ day, id, size: blob.size, sent: false, at: new Date().toISOString() });
        }
        s.base = until; setSt(s);
      }
      await send(); await prune();
    } catch (e) { console.warn('backup', e); } finally { running = false; }
  }
  async function send() {
    const s = st();
    for (const b of (s.list || []).filter(x => !x.sent)) {
      const blob = await Media.get(b.id); if (!blob) { b.sent = true; continue; }
      let r;
      try { r = await fetch(Net.url().replace(/\/$/, '') + '/api/backups?day=' + b.day, { method: 'POST', headers: { 'content-type': 'application/zip', authorization: 'Bearer ' + Net.s.token }, body: blob }); }
      catch { break; } // بدون اینترنت: بعداً
      if (r.ok) { b.sent = true; b.sentAt = new Date().toISOString(); delete b.err; }
      else { b.err = (await r.json().catch(() => null))?.error || 'server_error'; if (r.status === 401) break; }
    }
    setSt(s);
  }
  async function prune() {
    const s = st(), old = localDay(new Date(Date.now() - KEEP_DAYS * 86400000).toISOString());
    const drop = (s.list || []).filter(b => b.sent && b.day < old);
    for (const b of drop) await Media.remove(b.id).catch(() => {});
    if (drop.length) { s.list = s.list.filter(b => !drop.includes(b)); setSt(s); }
  }

  // ذخیره روی فلش یا حافظهٔ دیگر: یک ZIP کامل از همهٔ داده‌ها و عکس‌ها
  async function full() {
    const data = Object.fromEntries(TABLES.map(tb => [tb, Store.data[tb]])), media = await userMedia(), now = new Date().toISOString();
    return makeZip({ data, media }, { kind: 'full', day: localDay(now), since: null, until: now });
  }

  // --- بازیابی
  async function read(buf) {
    const z = await unzip(buf), j = JSON.parse(new TextDecoder().decode(z['backup.json']));
    if (j.app !== 'zanbooryar') throw new Error('format');
    return { j, file: name => z[name] };
  }
  // ترکیب (۲۱۱ ب): رکوردی که نیست یا با نسخهٔ پشتیبان فرق دارد، به حالت پشتیبان برمی‌گردد؛ رکوردهای تازه‌تر می‌مانند
  const same = r => JSON.stringify(Object.keys(r).filter(k => k !== 'updatedAt' && k !== 'syncStatus').sort().map(k => [k, r[k]]));
  async function merge(data, media) {
    const d = migrate({ ...data, schemaVersion: data.schemaVersion || SCHEMA_VERSION }).data, now = new Date().toISOString();
    let n = 0;
    for (const tb of TABLES) {
      const m = new Map(Store.data[tb].map(r => [r.id, r]));
      d[tb].forEach(r => { const cur = m.get(r.id); if (!cur || same(cur) !== same(r)) { m.set(r.id, { ...r, updatedAt: now, syncStatus: 'pending' }); n++; } });
      Store.data[tb] = [...m.values()];
    }
    for (const x of media) if (!(await Media.get(x.id))) { try { await Media.put({ id: x.id, type: x.type, createdAt: x.createdAt, blob: new Blob([x.bytes], { type: x.type }) }); } catch {} }
    Store.save();
    return n;
  }
  // حالت داده‌ها در یک تاریخ = همهٔ پشتیبان‌های روزانه تا آن تاریخ (جدیدترین نسخهٔ هر رکورد)
  async function restoreDay(day, list) {
    await run(new Date().toISOString()); // پیش از بازیابی، تغییرات تا همین لحظه هم پشتیبان می‌شود
    const files = list.filter(b => b.day <= day).sort((a, b) => (a.day + a.name).localeCompare(b.day + b.name));
    const data = Object.fromEntries(TABLES.map(tb => [tb, new Map()])), media = new Map();
    for (const b of files) {
      const r = await fetch(Net.url().replace(/\/$/, '') + '/api/backups/' + encodeURIComponent(b.name), { headers: { authorization: 'Bearer ' + Net.s.token } });
      if (!r.ok) throw new ApiError('server_error', r.status);
      const { j, file } = await read(await r.arrayBuffer());
      for (const tb of TABLES) (j.data?.[tb] || []).forEach(x => { const cur = data[tb].get(x.id); if (!cur || stamp(x) >= stamp(cur)) data[tb].set(x.id, x); });
      (j.media || []).forEach(x => { const bytes = file(x.file); if (bytes) media.set(x.id, { ...x, bytes }); });
    }
    // بازیابی خودش «تغییر» است و پشتیبان فردا آن را دربر می‌گیرد
    return merge(Object.fromEntries(TABLES.map(tb => [tb, [...data[tb].values()]])), [...media.values()]);
  }
  async function restoreFile(file) {
    const buf = await file.arrayBuffer();
    if (/\.zip$/i.test(file.name) || new Uint8Array(buf.slice(0, 2))[0] === 0x50) {
      const { j, file: f } = await read(buf);
      return merge(j.data || {}, (j.media || []).map(x => ({ ...x, bytes: f(x.file) })).filter(x => x.bytes));
    }
    // پشتیبان قدیمی (JSON)
    const raw = JSON.parse(new TextDecoder().decode(buf));
    if (!Array.isArray(raw.hives)) throw new Error('format');
    const media = [];
    for (const m of raw.media || []) { try { const b = await dataURLToBlob(m.data); media.push({ id: m.id, type: m.type, createdAt: m.createdAt, bytes: new Uint8Array(await b.arrayBuffer()) }); } catch {} }
    return merge(raw, media);
  }

  // ورود روی گوشی تازه (بدون داده): پیشنهاد بازیابی آخرین پشتیبان
  async function afterSignIn() {
    if (Store.live('apiaries').length || Store.live('hives').length) return;
    let list; try { list = await api('GET', '/api/backups'); } catch { return; }
    if (!list.length || !await ask(t('bk_new_device', { d: fmtDate(list[0].day) }))) return;
    try { const n = await restoreDay(list[0].day, list); toast(t('bk_restored', { n: fmtNum(n) })); route(); } catch (x) { toast(apiErr(x)); }
  }

  // --- صفحهٔ پشتیبان
  function card() {
    const s = st(), list = s.list || [], unsent = list.filter(b => !b.sent), sent = list.filter(b => b.sent).sort((a, b) => b.day.localeCompare(a.day));
    const late = unsent.length && daysSince(unsent[0].day) >= 3, err = unsent.find(b => b.err)?.err;
    return `<div class="card" id="bkView"><h3>☁ ${t('bk_daily')}</h3><p class="hint">${t('bk_daily_hint')}</p>
      <dl class="kv">
        <dt>${t('bk_last_sent')}</dt><dd>${sent[0] ? fmtDate(sent[0].day) : '—'}</dd>
        ${unsent.length ? `<dt>${t('bk_unsent')}</dt><dd>${fmtNum(unsent.length)}${err ? ` · ${esc(apiErr({ code: err }))}` : ''}</dd>` : ''}
        <dt>${t('bk_on_phone')}</dt><dd>${fmtNum(list.length)} · ${fmtSize(list.reduce((a, b) => a + (b.size || 0), 0))}</dd>
      </dl>
      ${late ? `<div class="alert warn">${t('bk_late')}</div>` : ''}
      <div class="row"><button type="button" class="primary" id="bkFlash">💾 ${t('bk_flash')}</button></div><div class="hint">${t('bk_flash_hint')}</div></div>
    <div class="card"><h3>⟲ ${t('bk_restore')}</h3><p class="hint">${t('bk_restore_hint')}</p><div id="bkList" class="muted">${t('loading')}</div>
      <div class="row"><label class="btn file-btn" for="importFile">📂 ${t('bk_restore_file')}</label><input type="file" id="importFile" accept=".zip,.json,application/zip,application/json" hidden></div></div>`;
  }
  const fmtSize = n => n >= 1048576 ? fmtNum(Math.round(n / 104857.6) / 10) + ' MB' : fmtNum(Math.max(1, Math.round(n / 1024))) + ' KB';
  async function bind() {
    $('#bkFlash').onclick = async e => {
      e.target.disabled = true;
      try { downloadBlob(await full(), `zanbooryar-${Net.s.me?.username || 'backup'}-${todayISO()}-full.zip`); } catch { toast(t('save_failed')); }
      e.target.disabled = false;
    };
    $('#importFile').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (!await ask(t('bk_restore_file_q', { f: f.name }))) return;
      try { await run(new Date().toISOString()); const n = await restoreFile(f); toast(t('bk_restored', { n: fmtNum(n) })); route(); } catch { toast(t('restore_bad')); }
    };
    const box = $('#bkList');
    let list;
    try { list = await api('GET', '/api/backups'); } catch (x) { box.textContent = x.code === 'offline' ? t('bk_offline') : apiErr(x); return; }
    if (!box.isConnected) return;
    const days = [...new Set(list.map(b => b.day))];
    if (!days.length) { box.textContent = t('bk_none'); return; }
    // چندمرحله‌ای (۱۹۶): اول آخرین تاریخ، بعد تاریخ‌های قبل‌تر
    box.innerHTML = `<div class="row"><button type="button" class="primary" data-bk="${days[0]}">⟲ ${t('bk_restore_latest', { d: fmtDate(days[0]) })}</button></div>
      ${days.length > 1 ? `<details><summary>${t('bk_older')}</summary>${days.slice(1).map(d => `<div class="row pick"><span class="pick-main">${fmtDate(d)}</span><button type="button" class="small" data-bk="${d}">⟲ ${t('bk_restore_this')}</button></div>`).join('')}</details>` : ''}`;
    box.querySelectorAll('[data-bk]').forEach(b => b.onclick = async () => {
      if (!await ask(t('bk_restore_q', { d: fmtDate(b.dataset.bk) }))) return;
      b.disabled = true;
      try { const n = await restoreDay(b.dataset.bk, list); toast(t('bk_restored', { n: fmtNum(n) })); route(); } catch (x) { b.disabled = false; toast(apiErr(x)); }
    });
  }

  window.addEventListener('online', () => { if (Net.s.token) send(); });
  setInterval(() => { if (Net.s.token) run(); }, 3600000);
  return { run, send, card, bind, afterSignIn, full, restoreFile, changes, st };
})();
