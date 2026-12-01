'use strict';
// بخش آنلاین (۹۹، ۱۰۹، ۱۱۰، ۱۱۲): حساب کاربری (نام کاربری و رمز، یا گوگل)، پیدا کردن زنبوردار، پیام، اشتراک کندو برای بررسی،
// نظر، و ارسال به گوگل شیت. بدون اینترنت، پیام‌ها و اشتراک‌ها در صف می‌مانند و بعداً فرستاده می‌شوند.
// فقط نام کاربری و (با اجازه) تصویر به سرور می‌رود؛ نام، تاریخ تولد، موبایل، جیمیل و موقعیت زنبورستان روی گوشی می‌ماند.

const DEFAULT_SERVER = 'https://zanbooryar.tailbb98c3.ts.net';
const GOOGLE_CLIENT_ID_DEFAULT = '408359131120-0g8kcp4r599e1qh697pblht9g3as22ev.apps.googleusercontent.com';
const Net = {
  get s() { return Settings.v.server || (Settings.v.server = {}); },
  save() { Settings.save(); },
  // وقتی برنامه از خود سرور باز شده، همان نشانی سرور است
  // پیش‌فرض: سرور زنبوریار (۱۸۵)؛ اگر برنامه از خود سرور باز شده، همان نشانی
  url() { return this.s.url || (/^https?:$/.test(location.protocol) && /(\.ts\.net|^localhost|^127\.0\.0\.1)$/.test(location.hostname) ? location.origin : DEFAULT_SERVER); },
  clientId() { return this.s.googleClientId || GOOGLE_CLIENT_ID_DEFAULT; },
  // ورود با گوگل و گوگل شیت فقط از نشانی امن (https یا localhost)
  googleOk() { return location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname); },
};
class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
async function api(method, path, body) {
  const base = Net.url(); if (!base) throw new ApiError('no_server', 0);
  let r;
  try {
    r = await fetch(base.replace(/\/$/, '') + path, { method, headers: { 'content-type': 'application/json', ...(Net.s.token ? { authorization: 'Bearer ' + Net.s.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError('offline', 0); }
  const data = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => null) : null;
  if (r.status === 401 && Net.s.token && path !== '/api/auth/login') { // نشست پایان یافته (مثلاً رمز موقت مدیر): برگشت به ورود
    Net.s.token = null; Net.s.me = null; Net.save(); Store.useAccount(null); setTimeout(route, 0);
  }
  if (data?.error === 'profile_required' && Net.s.me) refreshMe(); // مشخصات ناقص، رمز موقت یا ایمیل تأییدنشده
  if (!r.ok) throw new ApiError(data?.error || 'server_error', r.status);
  return data;
}
let meAt = 0;
async function refreshMe() {
  if (Date.now() - meAt < 10000) return; meAt = Date.now();
  try { Net.s.me = await api('GET', '/api/me'); Net.save(); route(); } catch {}
}
async function upload(blob, mime) {
  let r;
  try { r = await fetch(Net.url().replace(/\/$/, '') + '/api/upload', { method: 'POST', headers: { 'content-type': mime || blob.type, authorization: 'Bearer ' + Net.s.token }, body: blob }); }
  catch { throw new ApiError('offline', 0); }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(data?.error || 'server_error', r.status);
  return data;
}
const apiErr = e => t('on_err_' + (e?.code || 'server_error')) || e?.code;
async function loadServerConfig() {
  try { const c = await api('GET', '/config.json'); if (c) { if (c.googleClientId) Net.s.googleClientId = c.googleClientId; Net.s.cfg = { mediaMaxMb: c.mediaMaxMb, moderation: c.moderation, emailReset: !!c.emailReset }; Net.save(); } return c; } catch { return null; }
}

// --- صف ارسال (بدون اینترنت)
// صف ارسال هر حساب جدا (۱۸۷ ب)
const OUTBOX_KEY = () => 'zanbooryar.outbox' + (Net.s.me?.id ? '.' + Net.s.me.id : '');
const outbox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX_KEY()) || '[]'); } catch { return []; } };
const setOutbox = l => { try { localStorage.setItem(OUTBOX_KEY(), JSON.stringify(l)); } catch { toast(t('save_failed')); } };
async function queueSend(kind, path, body) {
  const item = { id: newId(), kind, path, body: { ...body, id: body.id || newId() }, at: new Date().toISOString() };
  setOutbox([...outbox(), item]);
  await flushOutbox();
  return item;
}
// خطای سرور (۵xx) فقط همان مورد را نگه می‌دارد و بقیهٔ صف فرستاده می‌شود (۱۹۲)؛ علت خطا کنار صف نمایش داده می‌شود
let flushing = false;
async function flushOutbox() {
  if (flushing || !Net.s.token) return; flushing = true;
  const keep = (it, e) => setOutbox(outbox().map(x => x.id === it.id ? { ...it, err: e.code || 'server_error', tries: (it.tries || 0) + 1 } : x));
  try {
    for (const it of outbox()) {
      try {
        if (it.body.upload && !it.body.mediaId) { // فایل پیام گروه: اول بارگذاری، سپس پیام
          const blob = await Media.get(it.body.upload.local);
          if (blob) it.body.mediaId = (await upload(blob, it.body.upload.mime)).id;
          setOutbox(outbox().map(x => x.id === it.id ? it : x));
        }
        await api('POST', it.path, it.body); setOutbox(outbox().filter(x => x.id !== it.id));
        if (it.body.upload) Media.remove(it.body.upload.local).catch(() => {});
      }
      catch (e) {
        if (e.code === 'offline') break;
        if (e.status >= 500 || e.status === 401 || e.status === 403) { keep(it, e); continue; }
        setOutbox(outbox().filter(x => x.id !== it.id)); if (it.body.upload) Media.remove(it.body.upload.local).catch(() => {}); toast(apiErr(e));
      }
    }
  } finally { flushing = false; }
}
window.addEventListener('online', () => flushOutbox());

// صف ارسال با علت آخرین خطا
function queueAlert(filter = () => true) {
  const l = outbox().filter(filter); if (!l.length) return '';
  const err = l.find(x => x.err)?.err;
  return `<div class="alert warn">${t('on_queued', { n: fmtNum(l.length) })}${err ? `<div class="hint">${t('on_queue_err')}: ${esc(apiErr({ code: err }))}</div>` : ''}</div>`;
}

// --- ورود و ثبت‌نام
function viewCommunity() {
  const p = profile(), me = Net.s.me;
  if (!Net.url()) return `<h2>🤝 ${t('community')}</h2>${serverCard()}`;
  if (!Net.s.token) return viewAccountGate();
  if (me?.mustChangePassword) return viewMustChange();
  if (!me || me.needsProfile) return viewCompleteProfile(me || {});
  const q = outbox().length;
  return `
  <div class="row head-row"><h2>🤝 ${t('community')}</h2><span class="spacer"></span><a class="btn small" href="#/profile" dir="ltr">👤 @${esc(me.username)}</a></div>
  ${queueAlert()}
  ${peopleCard(me)}
  <div class="card" id="ctCard"><h3>👥 ${t('ct_title')}</h3><div id="ctBox" class="muted">${t('loading')}</div></div>
  ${groupsCard()}
  <div class="card"><h3>${t('on_messages')}</h3><div id="onConvs" class="muted">${t('loading')}</div></div>
  <div class="card"><h3>${t('on_shares')}</h3><div class="hint">${t('on_shares_hint')}</div><div id="onShares" class="muted">${t('loading')}</div></div>
  <div class="card">${pushCard()}${me.admin ? `<div class="row"><a class="btn small" href="#/community/moderation">⚑ ${t('gr_moderation')}</a><a class="btn small" href="#/community/users">👥 ${t('ac_users')}</a></div>` : ''}</div>
  ${serverCard()}`;
}
const serverCard = () => `<details class="card"><summary>${t('on_server')}</summary>
  <div class="hint">${t('on_server_hint')}</div>
  <div class="row"><input id="onUrl" dir="ltr" placeholder="https://…ts.net" value="${esc(Net.s.url || '')}"><button type="button" id="onUrlSave">${t('save')}</button></div>
  ${!Net.s.url && Net.url() ? `<div class="hint" dir="ltr">${esc(Net.url())}</div>` : ''}</details>`;
// نشانی سرور (تغییر آن یعنی ورود دوباره)
function bindServerCard() {
  $('#onUrlSave')?.addEventListener('click', async () => {
    Net.s.url = $('#onUrl').value.trim().replace(/\/$/, ''); Net.s.token = null; Net.s.me = null; Net.save(); Store.useAccount(null);
    const c = await loadServerConfig(); toast(c?.server ? t('on_server_ok') : t('on_err_offline')); route();
  });
}
function bindCommunity() {
  bindServerCard();
  const signedIn = async r => { Net.s.token = r.token; Net.s.me = r.me; Net.save(); await syncProfile(); flushOutbox(); route(); };
  const done = m => { Net.s.me = m; Net.save(); syncProfile(); route(); };
  if (!Net.s.token) { const had = Net.s.cfg?.emailReset; loadServerConfig().then(c => { if (c && !!c.emailReset !== !!had && acMode === 'forgot') route(); }); return bindAccountGate(signedIn); }
  if (Net.s.me?.mustChangePassword) bindMustChange(done);
  else if (!Net.s.me || Net.s.me.needsProfile) bindCompleteProfile(Net.s.me || {}, done);
  $('#onLogout')?.addEventListener('click', logout);
  if (!Net.s.me?.username || Net.s.me.needsProfile || Net.s.me.mustChangePassword) return;
  flushOutbox();
  loadGroupsCard(); bindPush();
  if (!Net.s.cfg) loadServerConfig();
  api('GET', '/api/me').then(m => { const o = Net.s.me || {}; Net.s.me = m; Net.save(); if (o.admin !== m.admin || m.needsProfile || m.mustChangePassword) route(); }).catch(() => {});
  bindPeople(); loadContacts();
  api('GET', '/api/conversations').then(list => {
    if (!$('#onConvs')) return;
    $('#onConvs').innerHTML = list.length ? list.map(c => `<a class="pick" ${c.username ? `href="#/community/chat/${encodeURIComponent(c.username)}"` : ''}>${avatar(c)}<span class="pick-main"><b>${uname(c.username)}</b><span class="muted">${c.mine ? '↩ ' : ''}${esc(c.last.slice(0, 60))}</span></span>${c.unread ? `<span class="badge b-warn">${fmtNum(c.unread)}</span>` : ''}</a>`).join('') : t('on_no_messages');
  }).catch(x => { if ($('#onConvs')) $('#onConvs').textContent = apiErr(x); });
  api('GET', '/api/shares').then(list => {
    if (!$('#onShares')) return;
    $('#onShares').innerHTML = list.length ? list.map(s => `<a class="pick" href="#/community/share/${s.id}"><span class="pick-main"><b>${esc(s.title)}</b><span class="muted">${s.mine ? t('on_shared_to', { u: s.recipients.map(x => x ? '@' + x : t('user_deleted')).join(' ') }) : t('on_shared_by', { u: s.owner ? '@' + s.owner : t('user_deleted') })} · ${fmtDate(s.at.slice(0, 10))} · ${t('on_n_comments', { n: fmtNum(s.comments) })}</span></span>${s.unseen ? `<span class="badge b-warn">${t('on_new')}</span>` : ''}</a>`).join('') : t('on_no_shares');
  }).catch(x => { if ($('#onShares')) $('#onShares').textContent = apiErr(x); });
}
// نام کاربری؛ حساب حذف‌شده: «کاربر حذف‌شده» (۲۰۰ الف)
const uname = n => n ? `<span dir="ltr">@${esc(n)}</span>` : `<i class="muted">${t('user_deleted')}</i>`;
const avatar = u => u.photo ? `<img class="avatar" src="${esc(u.photo)}" alt="">` : `<span class="avatar">👤</span>`;
// --- ارتباط زنبورداران (۳۱۰–۳۱۹): نام کاربری دقیق، فهرست با فیلتر (فقط «پیدا شوم»)، مخاطبان گوشی (اندروید)، درخواست ارتباط
const BUCKETS = ['1-10', '11-50', '51-200', '200+'];
const relAction = u => u.rel === 'contact' ? `<a class="btn small" href="#/community/chat/${encodeURIComponent(u.username)}">✉ ${t('on_message')}</a>`
  : u.rel === 'sent' ? `<span class="badge">${t('ct_sent')}</span>`
  : u.rel === 'received' ? `<span class="badge b-warn">${t('ct_received')}</span>`
  : `<button type="button" class="small primary" data-req="${esc(u.username)}">➕ ${t('ct_request')}</button>`;
const personRow = u => `<div class="pick">${avatar(u)}<span class="pick-main"><b dir="ltr">@${esc(u.username)}</b>
  ${u.province || u.hiveBucket ? `<span class="muted">${esc(u.province || '')}${u.province && u.hiveBucket ? ' · ' : ''}${u.hiveBucket ? t('pp_hives', { b: t('bk_' + u.hiveBucket) }) : ''}</span>` : ''}</span>${relAction(u)}</div>`;
function peopleCard(me) {
  return `<div class="card" id="pplCard"><h3>🔎 ${t('pp_title')}</h3>
    <label for="onSearch">${t('pp_by_user')}</label><input id="onSearch" dir="ltr" placeholder="${t('on_search_ph')}"><div id="onFound"></div>
    <details id="ppFilter"><summary>${t('pp_filter')}</summary><div class="hint">${t('pp_filter_hint')}</div>
      <div class="grid"><div><label for="pp_country">${t('ac_country')}</label><select id="pp_country">${countryOptions(me?.country || '')}</select></div>
        <div><label for="pp_prov">${t('province')}</label><input id="pp_prov" maxlength="60"></div>
        <div><label for="pp_bucket">${t('pp_bucket')}</label><select id="pp_bucket"><option value="">${t('pp_any')}</option>${BUCKETS.map(b => `<option value="${b}">${t('bk_' + b)}</option>`).join('')}</select></div></div>
      <div class="row form-actions"><button type="button" class="primary" id="ppGo">${t('search')}</button></div><div id="ppList"></div></details>
    ${'contacts' in navigator && 'ContactsManager' in window ? `<button type="button" id="ppPhone">📱 ${t('pp_from_phone')}</button><div id="ppPhoneList"></div>` : ''}</div>`;
}
const bindReq = box => box.querySelectorAll('[data-req]').forEach(b => b.onclick = async () => {
  b.disabled = true;
  try { const r = await api('POST', '/api/contacts/request', { username: b.dataset.req }); b.outerHTML = `<span class="badge">${t(r.rel === 'contact' ? 'ct_now_contact' : 'ct_sent')}</span>`; loadContacts(); }
  catch (x) { b.disabled = false; toast(apiErr(x)); }
});
function bindPeople() {
  let timer = null, page = 0;
  $('#onSearch').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const box = $('#onFound'), q = toAsciiDigits(e.target.value).toLowerCase().replace(/^@/, '');
      if (q.length < 3) { box.innerHTML = ''; return; }
      try { const list = await api('GET', '/api/users?q=' + encodeURIComponent(q)); box.innerHTML = list.length ? list.map(personRow).join('') : `<div class="muted">${t('pp_exact_none')}</div>`; bindReq(box); }
      catch (x) { box.innerHTML = `<div class="muted">${apiErr(x)}</div>`; }
    }, 400);
  });
  const search = async more => {
    page = more ? page + 1 : 0;
    const box = $('#ppList'), qs = new URLSearchParams({ country: $('#pp_country').value, province: $('#pp_prov').value.trim(), bucket: $('#pp_bucket').value, page });
    try {
      const r = await api('GET', '/api/people?' + qs);
      const html = r.list.map(personRow).join('') + (r.more ? `<button type="button" class="small" id="ppMore">${t('pp_more')}</button>` : '');
      if (more) { $('#ppMore')?.remove(); box.insertAdjacentHTML('beforeend', html); } else box.innerHTML = html || `<div class="muted">${t('none')}</div>`;
      bindReq(box); $('#ppMore')?.addEventListener('click', () => search(true));
    } catch (x) { box.innerHTML = `<div class="muted">${apiErr(x)}</div>`; }
  };
  $('#ppGo').onclick = () => search(false);
  // مخاطبان گوشی (فقط کروم اندروید؛ ۳۱۴ الف): فقط شماره‌های انتخاب‌شده، فقط برای همین جست‌وجو
  $('#ppPhone')?.addEventListener('click', async () => {
    try {
      const picked = await navigator.contacts.select(['tel'], { multiple: true });
      const cc = Net.s.me?.country || '', phones = picked.flatMap(c => c.tel || []).map(p => fullPhone(cc, p));
      const list = await api('POST', '/api/people/by-phone', { phones });
      const box = $('#ppPhoneList'); box.innerHTML = list.length ? list.map(personRow).join('') : `<div class="muted">${t('pp_phone_none')}</div>`; bindReq(box);
    } catch (x) { if (x?.code) toast(apiErr(x)); }
  });
}
async function loadContacts() {
  const box = $('#ctBox'); if (!box) return;
  try {
    const r = await api('GET', '/api/contacts'); if (!box.isConnected) return;
    box.classList.remove('muted');
    box.innerHTML = `${r.incoming.length ? `<div class="section-title">${t('ct_incoming', { n: fmtNum(r.incoming.length) })}</div>${r.incoming.map(x => `<div class="pick">${avatar(x)}<span class="pick-main"><b dir="ltr">@${esc(x.username)}</b>${x.province ? `<span class="muted">${esc(x.province)}</span>` : ''}</span>
        <button type="button" class="small primary" data-acc="${x.id}">${t('ct_accept')}</button><button type="button" class="small" data-dec="${x.id}">${t('ct_decline')}</button></div>`).join('')}` : ''}
      ${r.contacts.length ? r.contacts.map(personRow).join('') : `<div class="muted">${t('ct_none')}</div>`}
      ${r.outgoing.length ? `<div class="hint">${t('ct_outgoing', { n: fmtNum(r.outgoing.length) })}</div>` : ''}`;
    box.querySelectorAll('[data-acc],[data-dec]').forEach(b => b.onclick = async () => {
      try { await api('POST', '/api/contacts/requests/' + (b.dataset.acc || b.dataset.dec), { action: b.dataset.acc ? 'accept' : 'decline' }); loadContacts(); } catch (x) { toast(apiErr(x)); }
    });
  } catch (x) { box.textContent = apiErr(x); }
}
// استان و بازهٔ تعداد کندو برای جست‌وجو (۳۱۵، ۳۱۶): از زنبورستانی که بیشترین کندو را دارد؛ فقط نام استان و بازه
function discoveryInfo() {
  const hives = Store.live('hives').filter(h => h.status === 'active'), n = hives.length;
  const top = Store.apiaries().map(a => [a, hives.filter(h => h.apiaryId === a.id).length]).sort((x, y) => y[1] - x[1])[0]?.[0];
  return { province: top?.region?.province?.v || '', hiveBucket: !n ? '' : n <= 10 ? '1-10' : n <= 50 ? '11-50' : n <= 200 ? '51-200' : '200+' };
}
// پروفایل: فقط تصویر (اگر اجازه داده شده) به سرور می‌رود
async function syncProfile() {
  if (!Net.s.token) return;
  const p = profile();
  let photo = null;
  const photoVis = p.photoVis || (p.showPhoto ? 'all' : 'contacts');
  if (photoVis !== 'none' && p.photoId) { const b = await Media.get(p.photoId); if (b) photo = await shrinkToDataURL(b, 256, 0.8); }
  try { Net.s.me = await api('PUT', '/api/me', { photoVis, photo, ...discoveryInfo() }); Net.save(); } catch {}
}
async function shrinkToDataURL(blob, max, q) {
  const img = await ImageEditor.loadImg(URL.createObjectURL(blob)), k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}

// --- گفتگو
function viewChat(username) {
  const pending = outbox().filter(x => x.kind === 'message' && x.body.to === username);
  return `<div class="row head-row"><h2 dir="ltr">✉ @${esc(username)}</h2></div>
  <div class="card chat" id="chat"><div class="muted">${t('loading')}</div></div>
  ${pending.length ? `<div class="hint">${t('on_queued', { n: fmtNum(pending.length) })}</div>` : ''}
  <form id="chatForm" class="row chat-form" novalidate><textarea id="chatText" rows="2" maxlength="4000" placeholder="${t('on_write')}"></textarea><button class="primary" type="submit">${t('on_send')}</button></form>`;
}
function bindChat(username) {
  const load = async () => {
    const box = $('#chat'); if (!box) return clearInterval(poll);
    try {
      const list = await api('GET', '/api/messages/' + encodeURIComponent(username));
      box.innerHTML = list.length ? list.map(m => `<div class="msg ${m.mine ? 'mine' : ''}"><div>${esc(m.body)}</div><span class="muted">${fmtDate(m.at.slice(0, 10))} ${fmtTime(m.at)}</span></div>`).join('') : `<div class="muted">${t('on_no_messages')}</div>`;
      box.scrollTop = box.scrollHeight;
    } catch (x) { box.innerHTML = `<div class="muted">${apiErr(x)}</div>`; }
  };
  const poll = setInterval(load, 15000); load();
  // پیام خصوصی فقط با مخاطبان (۳۱۸): اگر مخاطب نیست، به‌جای فرم «درخواست ارتباط»
  api('GET', '/api/contacts').then(r => {
    if (r.contacts.some(c => c.username === username) || !$('#chatForm')) return;
    const sent = r.outgoing.includes(username), inc = r.incoming.find(x => x.username === username);
    $('#chatForm').outerHTML = `<div class="card" id="chatReq"><div class="hint">${t('ct_need')}</div>${inc ? `<span class="badge b-warn">${t('ct_received')}</span>` : sent ? `<span class="badge">${t('ct_sent')}</span>` : `<button type="button" class="small primary" data-req="${esc(username)}">➕ ${t('ct_request')}</button>`}</div>`;
    bindReq($('#chatReq'));
  }).catch(() => {});
  $('#chatForm').onsubmit = async e => {
    e.preventDefault();
    const body = $('#chatText').value.trim(); if (!body) return;
    $('#chatText').value = '';
    await queueSend('message', '/api/messages', { to: username, body });
    load();
  };
}

// --- اشتراک کندو برای بررسی: جدول‌های پروندهٔ کندو بدون نام و موقعیت زنبورستان + عکس‌های آخرین بازرسی
function shareSnapshot(h) {
  const ap = t('apiary').replace(/\s*\*$/, ''), sheets = hiveSheets(h).map(s => s.name === t('rf_s_specs') ? { ...s, rows: s.rows.filter(r => r[0] !== ap) } : s);
  // نام هیچ زنبورستانی (مثلاً در سابقهٔ کوچ) فرستاده نمی‌شود
  const names = Store.live('apiaries').map(x => x.name).filter(n => n && n.length > 1).sort((x, y) => y.length - x.length);
  const clean = v => typeof v === 'string' ? names.reduce((acc, n) => acc.split(n).join('—'), v) : v;
  return { v: 1, hive: hiveLabel(h), type: typeName(h), sheets: sheets.map(x => ({ name: x.name, rows: x.rows.map(r => r.map(clean)) })) };
}
async function shareMedia(h) {
  const last = hiveVisits(h)[0]; if (!last) return [];
  const ids = [...last.checks.flatMap(c => [[c.photoA, `${fmtNum(c.box)}-${fmtNum(c.slot)} A`], [c.photoB, `${fmtNum(c.box)}-${fmtNum(c.slot)} B`]]),
    ...(hiveCheckOfVisit(last.visit.id, h.id)?.boxes || []).map((b, i) => [b.photoId, t('box_photo') + ' ' + fmtNum(i + 1)])].filter(x => x[0]).slice(0, 24);
  const out = [];
  for (const [id, caption] of ids) { const b = await Media.get(id); if (b && String(b.type).startsWith('image')) out.push({ data: await shrinkToDataURL(b, 1280, 0.8), caption }); }
  return out;
}
function viewShareNew(hiveId) {
  const h = Store.get('hives', hiveId); if (!h) return notFound();
  if (!Net.s.token) return `<div class="card">${t('on_need_login')}<br><br><a class="btn primary" href="#/community">${t('on_login')}</a></div>`;
  return `${hiveStatusLine(h)}<h2>🤝 ${t('on_share_hive')}</h2>
  <form id="shForm" class="card" novalidate>
    <div class="alert info">${t('on_share_privacy')}</div>
    <label for="sh_to">${t('on_share_to')}</label><input id="sh_to" dir="ltr" placeholder="ali.bee, reza_b"><div id="shFound"></div>
    <label for="sh_note">${t('on_share_note')}</label><textarea id="sh_note" maxlength="4000"></textarea>
    <label class="check"><input type="checkbox" id="sh_photos" checked> ${t('on_share_photos')}</label>
    <div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('on_send')}</button><a class="btn" href="#/hive/${h.id}/file">${t('cancel')}</a></div>
  </form>`;
}
function bindShareNew(hiveId) {
  const h = Store.get('hives', hiveId), f = $('#shForm'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const to = toAsciiDigits($('#sh_to').value).toLowerCase().split(/[\s,،@]+/).filter(Boolean);
    if (!to.length) { $('#on_err').textContent = t('on_err_no_recipients'); $('#on_err').hidden = false; return; }
    f.querySelector('button[type=submit]').disabled = true;
    const snapshot = shareSnapshot(h); snapshot.note = $('#sh_note').value.trim();
    const media = $('#sh_photos').checked ? await shareMedia(h) : [];
    await queueSend('share', '/api/shares', { title: hiveLabel(h), to, snapshot, media });
    toast(outbox().length ? t('on_queued', { n: fmtNum(outbox().length) }) : t('on_sent'));
    location.hash = '#/community';
  };
}
function viewShare(id) { return `<div id="shView"><div class="card muted">${t('loading')}</div></div>`; }
async function bindShare(id) {
  const box = $('#shView');
  try {
    const s = await api('GET', '/api/shares/' + id), sn = s.snapshot || {};
    box.innerHTML = `<h2>🤝 ${esc(s.title)}</h2>
      <div class="muted">${s.mine ? t('on_yours') : t('on_shared_by', { u: s.owner ? '@' + s.owner : t('user_deleted') })} · ${fmtDate(s.at.slice(0, 10))} · ${esc(sn.type || '')}</div>
      ${sn.note ? `<div class="card">${esc(sn.note)}</div>` : ''}
      ${s.media.length ? `<div class="card"><div class="gallery" id="shMedia">${s.media.map(m => `<figure><img data-sm="${m.id}" alt="" class="zoomable"><figcaption>${esc(m.caption || '')}</figcaption></figure>`).join('')}</div></div>` : ''}
      ${(sn.sheets || []).map(x => `<details class="card"><summary>${esc(x.name)}</summary><div class="table-wrap"><table>${(x.rows || []).map((r, i) => `<tr>${r.map(v => i ? `<td>${esc(plain(v ?? ''))}</td>` : `<th>${esc(plain(v ?? ''))}</th>`).join('')}</tr>`).join('')}</table></div></details>`).join('')}
      <div class="card"><h3>${t('on_comments')}</h3>${s.comments.map(c => `<div class="msg"><b>${uname(c.username)}</b><div>${esc(c.body)}</div><span class="muted">${fmtDate(c.at.slice(0, 10))}</span></div>`).join('') || `<div class="muted">${t('none')}</div>`}
        <form id="cmForm" class="row chat-form" novalidate><textarea id="cmText" rows="2" maxlength="4000" placeholder="${t('on_write_comment')}"></textarea><button class="primary" type="submit">${t('on_send')}</button></form></div>`;
    // عکس‌ها با توکن دریافت می‌شوند
    box.querySelectorAll('[data-sm]').forEach(async img => {
      try { const r = await fetch(Net.url() + '/api/media/' + img.dataset.sm, { headers: { authorization: 'Bearer ' + Net.s.token } }); if (r.ok) img.src = URL.createObjectURL(await r.blob()); } catch {}
      img.onclick = () => img.src && openLightbox(img.src);
    });
    $('#cmForm').onsubmit = async e => {
      e.preventDefault(); const body = $('#cmText').value.trim(); if (!body) return;
      await queueSend('comment', `/api/shares/${id}/comments`, { body }); route();
    };
  } catch (x) { box.innerHTML = `<div class="card">${apiErr(x)}</div>`; }
}
// تعداد پیام‌ها، اشتراک‌ها و پیام‌های گروه خوانده‌نشده روی «زنبورداران» در منوی بالا (حداکثر هر دقیقه یک بار)
let badgeAt = 0;
function navBadge(force) {
  if (!force && Date.now() - badgeAt < 60000) return;
  badgeAt = Date.now(); unreadBadge(document.querySelector('nav a[data-nav=community]'));
}
async function unreadBadge(el) {
  if (!Net.s.token || !el) return;
  try { const u = await api('GET', '/api/unread'), n = u.messages + u.shares + (u.groups || 0); el.querySelector('.badge')?.remove(); if (n && el.isConnected) el.insertAdjacentHTML('beforeend', ` <span class="badge b-warn">${fmtNum(n)}</span>`); } catch {}
}

// --- گوگل: ورود و گوگل شیت (کتابخانهٔ رسمی گوگل، فقط با اینترنت)
let gisReady = null;
const loadGis = () => gisReady ||= new Promise((res, rej) => {
  if (window.google?.accounts) return res(window.google);
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => res(window.google); s.onerror = () => { gisReady = null; rej(new ApiError('offline')); }; document.head.appendChild(s);
});
async function googleSignIn(el, cb) {
  try {
    const g = await loadGis();
    g.accounts.id.initialize({ client_id: Net.clientId(), callback: r => cb(r.credential) });
    g.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with', locale: LANG });
  } catch { el.innerHTML = `<div class="hint">${t('on_err_offline')}</div>`; }
}
async function googleToken() {
  const g = await loadGis();
  return new Promise((res, rej) => {
    const c = g.accounts.oauth2.initTokenClient({ client_id: Net.clientId(), scope: 'https://www.googleapis.com/auth/drive.file',
      callback: r => r.access_token ? res(r.access_token) : rej(new ApiError('google_denied')), error_callback: () => rej(new ApiError('google_denied')) });
    c.requestAccessToken();
  });
}
// ارسال برگه‌ها به یک گوگل شیت تازه (دسترسی فقط به همین فایل: drive.file)
async function exportToSheets(sheets, title, btn) {
  if (!Net.googleOk()) { toast(t('on_google_https')); return; }
  if (btn) btn.disabled = true;
  try {
    const tok = await googleToken(), H = { authorization: 'Bearer ' + tok, 'content-type': 'application/json' };
    const names = sheets.map((s, i) => (s.name.replace(/[\[\]:*?/\\']/g, ' ').slice(0, 90) || 'Sheet' + (i + 1)));
    const rtl = document.documentElement.dir === 'rtl';
    let r = await fetch('https://sheets.googleapis.com/v4/spreadsheets', { method: 'POST', headers: H,
      body: JSON.stringify({ properties: { title, locale: LANG === 'fa' ? 'fa_IR' : 'en_US' }, sheets: names.map(n => ({ properties: { title: n, rightToLeft: rtl } })) }) });
    if (!r.ok) throw new ApiError('google_failed');
    const ss = await r.json();
    r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${ss.spreadsheetId}/values:batchUpdate`, { method: 'POST', headers: H,
      body: JSON.stringify({ valueInputOption: 'RAW', data: sheets.map((s, i) => ({ range: `'${names[i]}'!A1`, values: s.rows.map(row => row.map(v => typeof v === 'number' ? v : plain(v ?? ''))) })) }) });
    if (!r.ok) throw new ApiError('google_failed');
    toast(t('on_sheets_done'));
    window.open(ss.spreadsheetUrl, '_blank');
  } catch (e) { toast(apiErr(e)); }
  if (btn) btn.disabled = false;
}
