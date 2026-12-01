'use strict';
// گروه‌ها (۱۲۲–۱۲۹): هر کاربر گروه عمومی یا خصوصی (با دعوت) می‌سازد و مدیر آن است. پیام متنی، عکس، فیلم و پیام صوتی
// (هر کدام حداکثر یک دقیقه)، اشتراک کندو، گزارش پیام نامناسب (با ۳ گزارش پنهان و به دستیار هوش مصنوعی و مدیر زنبوریار سپرده می‌شود)
// و اعلان روی گوشی. بدون اینترنت پیام‌ها (همراه فایل) در صف می‌مانند.

const MEDIA_MAX_SEC = 60; // مقدار زنبوردار (۱۲۹)
const mediaMaxMb = () => Net.s.cfg?.mediaMaxMb || 60;

// --- فهرست گروه‌ها (در صفحهٔ ارتباط با زنبورداران)
const groupsCard = () => `<div class="card"><div class="row head-row"><h3>${t('gr_groups')}</h3><span class="spacer"></span>
  <a class="btn small" href="#/community/groups-find">🔎 ${t('gr_find')}</a><a class="btn small primary" href="#/community/group-new">＋ ${t('gr_new')}</a></div>
  <div id="onGroups" class="muted">${t('loading')}</div></div>`;
const lastText = l => !l ? '' : l.hidden ? t('gr_hidden_short') : l.kind === 'text' ? l.body.slice(0, 60) : t('gr_k_' + l.kind) + (l.body ? ' · ' + l.body.slice(0, 40) : '');
function loadGroupsCard() {
  api('GET', '/api/groups').then(list => {
    const box = $('#onGroups'); if (!box) return;
    box.innerHTML = list.length ? list.map(g => `<a class="pick" href="#/community/group/${g.id}"><span class="avatar">${g.isPublic ? '🌐' : '🔒'}</span><span class="pick-main"><b>${esc(g.name)}</b>
      <span class="muted">${g.last ? `${uname(g.last.username)}: ${esc(lastText(g.last))}` : t('gr_n_members', { n: fmtNum(g.members) })}</span></span>
      ${g.unread ? `<span class="badge b-warn">${fmtNum(g.unread)}</span>` : ''}</a>`).join('') : t('gr_none');
  }).catch(x => { const b = $('#onGroups'); if (b) b.textContent = apiErr(x); });
}

// --- ساخت گروه
function viewGroupNew() {
  if (!Net.s.token) return `<div class="card">${t('on_need_login')}<br><br><a class="btn primary" href="#/community">${t('on_login')}</a></div>`;
  return `<h2>👥 ${t('gr_new')}</h2>
  <form id="grForm" class="card" novalidate>
    <label for="gr_name">${t('gr_name')} *</label><input id="gr_name" maxlength="80">
    <label for="gr_desc">${t('gr_desc')}</label><textarea id="gr_desc" maxlength="500"></textarea>
    <label class="check"><input type="radio" name="gr_pub" value="0" checked> 🔒 ${t('gr_private')}</label><div class="hint">${t('gr_private_hint')}</div>
    <label class="check"><input type="radio" name="gr_pub" value="1"> 🌐 ${t('gr_public')}</label><div class="hint">${t('gr_public_hint')}</div>
    <label for="gr_inv">${t('gr_invite')}</label><input id="gr_inv" dir="ltr" placeholder="ali.bee, reza_b">
    <div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button><a class="btn" href="#/community">${t('cancel')}</a></div>
  </form>`;
}
const nameList = v => toAsciiDigits(v).toLowerCase().split(/[\s,،@]+/).filter(Boolean);
function bindGroupNew() {
  const f = $('#grForm'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const name = $('#gr_name').value.trim(), err = $('#on_err');
    if (!name) { err.textContent = t('on_err_empty'); err.hidden = false; return; }
    try {
      const r = await api('POST', '/api/groups', { name, description: $('#gr_desc').value.trim(), isPublic: f.querySelector('[name=gr_pub]:checked').value === '1', invite: nameList($('#gr_inv').value) });
      location.hash = '#/community/group/' + r.id;
    } catch (x) { err.textContent = apiErr(x); err.hidden = false; }
  };
}

// --- پیدا کردن گروه عمومی
function viewGroupsFind() {
  return `<h2>🔎 ${t('gr_find')}</h2><div class="card"><input id="grQ" placeholder="${t('gr_find_ph')}"><div id="grFound" class="muted">${t('loading')}</div></div>`;
}
function bindGroupsFind() {
  let timer = null;
  const load = async () => {
    const box = $('#grFound'); if (!box) return;
    try {
      const list = await api('GET', '/api/groups/discover?q=' + encodeURIComponent($('#grQ').value.trim()));
      box.innerHTML = list.length ? list.map(g => `<div class="pick"><span class="avatar">🌐</span><span class="pick-main"><b>${esc(g.name)}</b><span class="muted">${esc(g.description.slice(0, 100))} · ${t('gr_n_members', { n: fmtNum(g.members) })}</span></span>
        <button type="button" class="small primary" data-join="${g.id}">${t('gr_join')}</button></div>`).join('') : t('none');
      box.querySelectorAll('[data-join]').forEach(b => b.onclick = async () => {
        try { await api('POST', `/api/groups/${b.dataset.join}/join`); location.hash = '#/community/group/' + b.dataset.join; } catch (x) { toast(apiErr(x)); }
      });
    } catch (x) { box.textContent = apiErr(x); }
  };
  $('#grQ').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  load();
}

// --- گفتگوی گروه
function viewGroup(id) {
  return `<div class="row head-row"><h2 id="grTitle">👥 …</h2><span class="spacer"></span><a class="btn small" href="#/community/group/${id}/info">ℹ ${t('gr_info')}</a></div>
  <div class="card chat" id="chat"><div class="muted">${t('loading')}</div></div>
  ${queueAlert(x => x.kind === 'gmsg' && x.path === `/api/groups/${id}/messages`)}
  <div class="row gr-attach">
    <button type="button" class="small" id="grPhoto">📷 ${t('gr_k_photo')}</button>
    <button type="button" class="small" id="grVideo">🎥 ${t('gr_k_video')}</button>
    <button type="button" class="small" id="grRec">🎙 ${t('gr_k_audio')}</button>
    <button type="button" class="small" id="grShare">🐝 ${t('gr_k_share')}</button>
    <span id="grRecMsg" class="muted"></span>
  </div>
  <input type="file" id="grPhotoF" accept="image/*" hidden><input type="file" id="grVideoF" accept="video/*" hidden><input type="file" id="grAudioF" accept="audio/*" hidden>
  <div id="grHives" class="card" hidden></div>
  <div class="hint">${t('gr_limits', { s: fmtNum(MEDIA_MAX_SEC), mb: fmtNum(mediaMaxMb()) })}</div>
  <form id="chatForm" class="row chat-form" novalidate><textarea id="chatText" rows="2" maxlength="4000" placeholder="${t('on_write')}"></textarea><button class="primary" type="submit">${t('on_send')}</button></form>`;
}
// فایل‌ها با توکن دریافت و برای بارگذاری‌های بعدی نگه داشته می‌شوند
const mediaUrls = new Map();
async function serverMediaUrl(id) {
  if (mediaUrls.has(id)) return mediaUrls.get(id);
  const r = await fetch(Net.url() + '/api/media/' + id, { headers: { authorization: 'Bearer ' + Net.s.token } });
  if (!r.ok) return null;
  const u = URL.createObjectURL(await r.blob()); mediaUrls.set(id, u); return u;
}
function hydrateServerMedia(root) {
  root.querySelectorAll('[data-gm]').forEach(async el => {
    const u = await serverMediaUrl(el.dataset.gm).catch(() => null); if (!u) return;
    el.src = u; if (el.tagName === 'IMG') el.onclick = () => openLightbox(u);
  });
}
const mediaTag = m => !m.media ? '' : m.media.mime.startsWith('image/') ? `<img data-gm="${m.media.id}" class="zoomable gm-img" alt="">`
  : m.media.mime.startsWith('video/') ? `<video data-gm="${m.media.id}" controls playsinline preload="metadata" class="gm-video"></video>`
  : `<audio data-gm="${m.media.id}" controls preload="metadata"></audio>`;
function msgHtml(m) {
  const who = m.mine ? '' : `<b>${uname(m.username)}</b>`, when = `<span class="muted">${fmtDate(m.at.slice(0, 10))} ${fmtTime(m.at)}</span>`;
  if (m.kind === 'hidden') return `<div class="msg gm-hidden">${who}<div class="muted">🚫 ${t('gr_hidden')}</div>${when}</div>`;
  const body = m.kind === 'share' ? `<a href="#/community/share/${m.share.id}">🐝 ${esc(m.share.title)}</a>${m.body ? `<div>${esc(m.body)}</div>` : ''}`
    : `${mediaTag(m)}${m.body ? `<div>${esc(m.body)}</div>` : ''}`;
  const report = m.mine ? '' : m.reported ? `<span class="muted">⚑ ${t('gr_reported')}</span>` : `<button type="button" class="link-btn gm-report" data-rep="${m.id}" title="${t('gr_report')}">⚑</button>`;
  return `<div class="msg ${m.mine ? 'mine' : ''}">${who}${m.hidden ? `<div class="alert warn">${t('gr_hidden_own')}</div>` : ''}${body}<div class="row gm-foot">${when}${report}</div></div>`;
}
function bindGroup(id) {
  const path = `/api/groups/${id}/messages`;
  let sig = '';
  api('GET', '/api/groups/' + id).then(g => { const h = $('#grTitle'); if (h) h.textContent = (g.isPublic ? '🌐 ' : '🔒 ') + g.name; }).catch(x => { const h = $('#grTitle'); if (h) h.textContent = apiErr(x); });
  const load = async () => {
    const box = $('#chat'); if (!box) return clearInterval(poll);
    try {
      const list = await api('GET', path), s = JSON.stringify(list.map(m => [m.id, m.kind, m.hidden, m.reported]));
      if (s === sig) return; sig = s; // بدون تغییر: پخش فیلم یا صدا قطع نمی‌شود
      box.innerHTML = list.length ? list.map(msgHtml).join('') : `<div class="muted">${t('on_no_messages')}</div>`;
      hydrateServerMedia(box);
      box.querySelectorAll('[data-rep]').forEach(b => b.onclick = async () => {
        if (!await ask(t('gr_report_ask'))) return;
        try { await api('POST', `${path}/${b.dataset.rep}/report`); toast(t('gr_report_done')); sig = ''; load(); } catch (x) { toast(apiErr(x)); }
      });
      box.scrollTop = box.scrollHeight;
    } catch (x) { box.innerHTML = `<div class="muted">${apiErr(x)}</div>`; }
  };
  const poll = setInterval(load, 10000); load();
  const send = async (body, extra = {}) => { await queueSend('gmsg', path, { kind: 'text', body, ...extra }); sig = ''; load(); };
  $('#chatForm').onsubmit = async e => {
    e.preventDefault();
    const body = $('#chatText').value.trim(); if (!body) return;
    $('#chatText').value = '';
    await send(body);
  };
  // فایل: اول روی گوشی (بیرون از پشتیبان) نگه داشته و در صف گذاشته می‌شود تا بدون اینترنت هم از دست نرود
  const sendFile = async (kind, blob) => {
    const mb = blob.size / 1048576;
    if (kind !== 'photo' && mb > mediaMaxMb()) { toast(t('gr_too_big', { mb: fmtNum(mediaMaxMb()) })); return; }
    const local = await Media.addBlob(blob, 'system');
    const body = $('#chatText').value.trim(); $('#chatText').value = '';
    await queueSend('gmsg', path, { kind, body, upload: { local, mime: blob.type } });
    sig = ''; load();
  };
  $('#grPhoto').onclick = () => $('#grPhotoF').click();
  $('#grPhotoF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const blob = await shrinkToBlob(f, 1600, 0.82).catch(() => null);
    if (!blob) { toast(t('on_err_bad_media')); return; }
    sendFile('photo', blob);
  };
  $('#grVideo').onclick = () => $('#grVideoF').click();
  $('#grVideoF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const sec = await mediaDuration(f, 'video');
    if (sec == null) { toast(t('gr_bad_file')); return; }
    if (sec > MEDIA_MAX_SEC + 0.5) { toast(t('gr_too_long', { s: fmtNum(MEDIA_MAX_SEC) })); return; }
    sendFile('video', f.type ? f : new Blob([f], { type: 'video/mp4' }));
  };
  // پیام صوتی: ضبط با توقف خودکار پس از یک دقیقه
  let rec = null, chunks = [], tick = null;
  $('#grRec').onclick = async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream); chunks = [];
      const started = Date.now();
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        clearInterval(tick); stream.getTracks().forEach(tr => tr.stop());
        const blob = new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] }); rec = null;
        $('#grRec').textContent = '🎙 ' + t('gr_k_audio'); $('#grRecMsg').textContent = '';
        if (blob.size) sendFile('audio', blob);
      };
      rec.start();
      $('#grRec').textContent = '⏹ ' + t('stop');
      tick = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        if (!$('#grRecMsg')) { rec?.stop(); return; }
        $('#grRecMsg').textContent = t('gr_rec_left', { s: fmtNum(MEDIA_MAX_SEC - s) });
        if (s >= MEDIA_MAX_SEC) rec?.stop();
      }, 250);
    } catch { $('#grRecMsg').textContent = t('mic_unavailable'); $('#grAudioF').click(); }
  };
  $('#grAudioF').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const sec = await mediaDuration(f, 'audio');
    if (sec == null) { toast(t('gr_bad_file')); return; }
    if (sec > MEDIA_MAX_SEC + 0.5) { toast(t('gr_too_long', { s: fmtNum(MEDIA_MAX_SEC) })); return; }
    sendFile('audio', f);
  };
  // اشتراک کندو: همان جدول‌های پرونده بدون نام و موقعیت زنبورستان
  $('#grShare').onclick = () => {
    const box = $('#grHives'), hives = Store.live('hives');
    box.hidden = !box.hidden; if (box.hidden) return;
    box.innerHTML = `<div class="alert info">${t('on_share_privacy')}</div>
      <label class="check"><input type="checkbox" id="grShPhotos" checked> ${t('on_share_photos')}</label>
      ${hives.map(h => `<button type="button" class="pick" data-sh="${h.id}"><span class="pick-main"><b>${esc(hiveLabel(h))}</b></span></button>`).join('') || t('none')}`;
    box.querySelectorAll('[data-sh]').forEach(b => b.onclick = async () => {
      const h = Store.get('hives', b.dataset.sh); b.disabled = true;
      const snapshot = shareSnapshot(h), note = $('#chatText').value.trim(); snapshot.note = note;
      const media = $('#grShPhotos').checked ? await shareMedia(h) : [];
      $('#chatText').value = ''; box.hidden = true;
      await send(note, { kind: 'share', title: hiveLabel(h), snapshot, media });
    });
  };
}
async function shrinkToBlob(file, max, q) {
  const img = await ImageEditor.loadImg(URL.createObjectURL(file)), k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/jpeg', q));
}
function mediaDuration(file, tag) {
  return new Promise(res => {
    const el = document.createElement(tag), u = URL.createObjectURL(file);
    const done = v => { URL.revokeObjectURL(u); res(v); };
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      if (isFinite(el.duration)) return done(el.duration);
      // بعضی ضبط‌ها (webm) مدت را فقط پس از رفتن به انتها می‌دهند
      el.ontimeupdate = () => { el.ontimeupdate = null; done(isFinite(el.duration) ? el.duration : null); };
      el.currentTime = 1e9;
    };
    el.onerror = () => done(null);
    setTimeout(() => done(null), 10000);
    el.src = u;
  });
}

// --- اطلاعات گروه، اعضا و مدیریت
function viewGroupInfo(id) { return `<div id="giView"><div class="card muted">${t('loading')}</div></div>`; }
async function bindGroupInfo(id) {
  const box = $('#giView');
  let g;
  try { g = await api('GET', '/api/groups/' + id); } catch (x) { box.innerHTML = `<div class="card">${apiErr(x)}</div>`; return; }
  const admin = g.role === 'admin', canInvite = admin || g.isPublic, meName = Net.s.me?.username;
  box.innerHTML = `<h2>${g.isPublic ? '🌐' : '🔒'} ${esc(g.name)}</h2>
    ${admin ? `<form id="giForm" class="card" novalidate>
      <label for="gi_name">${t('gr_name')}</label><input id="gi_name" maxlength="80" value="${esc(g.name)}">
      <label for="gi_desc">${t('gr_desc')}</label><textarea id="gi_desc" maxlength="500">${esc(g.description)}</textarea>
      <label class="check"><input type="checkbox" id="gi_pub" ${g.isPublic ? 'checked' : ''}> 🌐 ${t('gr_public')}</label><div class="hint">${t('gr_public_hint')}</div>
      <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div></form>`
    : `<div class="card">${g.description ? esc(g.description) : `<span class="muted">${t('none')}</span>`}<div class="hint">${g.isPublic ? t('gr_public_hint') : t('gr_private_hint')}</div></div>`}
    ${canInvite ? `<div class="card"><label for="gi_inv">${t('gr_invite')}</label><div class="row"><input id="gi_inv" dir="ltr" placeholder="ali.bee, reza_b"><button type="button" id="giInvite">${t('gr_invite_btn')}</button></div></div>` : ''}
    <div class="card"><h3>${t('gr_members')} (${fmtNum(g.members.length)})</h3>
      ${g.members.map(m => `<div class="pick">${avatar(m)}<span class="pick-main"><b>${uname(m.username)}</b>${m.role === 'admin' ? `<span class="muted">${t('gr_admin')}</span>` : ''}</span>
        ${m.username && m.username !== meName ? `<a class="btn small" href="#/community/chat/${encodeURIComponent(m.username)}">✉</a>` : ''}
        ${admin && m.username && m.username !== meName ? `<button type="button" class="small" data-role="${esc(m.username)}" data-to="${m.role === 'admin' ? 'member' : 'admin'}">${m.role === 'admin' ? t('gr_unadmin') : t('gr_make_admin')}</button>
          <button type="button" class="small danger" data-rm="${esc(m.username)}">${t('gr_remove')}</button>` : ''}</div>`).join('')}
    </div>
    <div class="row form-actions"><button type="button" id="giLeave">🚪 ${t('gr_leave')}</button></div>`;
  $('#giForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('PUT', '/api/groups/' + id, { name: $('#gi_name').value.trim(), description: $('#gi_desc').value.trim(), isPublic: $('#gi_pub').checked }); toast(t('saved')); route(); } catch (x) { toast(apiErr(x)); }
  });
  $('#giInvite')?.addEventListener('click', async () => {
    try { const r = await api('POST', `/api/groups/${id}/invite`, { usernames: nameList($('#gi_inv').value) }); toast(r.invited.length ? t('gr_invited', { u: r.invited.map(x => '@' + x).join(' ') }) : t('on_err_no_user')); route(); } catch (x) { toast(apiErr(x)); }
  });
  box.querySelectorAll('[data-role]').forEach(b => b.onclick = async () => {
    try { await api('POST', `/api/groups/${id}/role`, { username: b.dataset.role, role: b.dataset.to }); route(); } catch (x) { toast(apiErr(x)); }
  });
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
    if (!await ask(t('gr_remove_ask', { u: '@' + b.dataset.rm }))) return;
    try { await api('POST', `/api/groups/${id}/remove`, { username: b.dataset.rm }); route(); } catch (x) { toast(apiErr(x)); }
  });
  $('#giLeave').onclick = async () => {
    if (!await ask(t('gr_leave_ask'))) return;
    try { await api('POST', `/api/groups/${id}/leave`); location.hash = '#/community'; } catch (x) { toast(apiErr(x)); }
  };
}

// --- مدیر زنبوریار: پیام‌های گزارش‌شده با نظر دستیار هوش مصنوعی؛ تصمیم نهایی با مدیر
function viewModeration() { return `<h2>⚑ ${t('gr_moderation')}</h2><div class="hint">${t('gr_moderation_hint')}</div><div id="mdList"><div class="card muted">${t('loading')}</div></div>`; }
async function bindModeration() {
  const box = $('#mdList');
  try {
    const list = await api('GET', '/api/admin/moderation');
    box.innerHTML = list.length ? list.map(m => {
      const md = m.moderation || {}, open = !md.decision && !['auto_restored', 'auto_removed'].includes(md.status);
      return `<div class="card ${open ? 'gm-open' : ''}">
        <div class="muted">${esc(m.group)} · ${uname(m.username)} · ${fmtDate(m.at.slice(0, 10))} ${fmtTime(m.at)} · ${t('gr_n_reports', { n: fmtNum(m.reports) })}</div>
        ${mediaTag(m)}${m.body ? `<div class="msg">${esc(m.body)}</div>` : ''}
        <div class="alert ${md.verdict === 'remove' ? 'crit' : md.verdict === 'ok' ? 'info' : 'warn'}"><b>${t('gr_ai')}:</b> ${t('gr_md_' + (md.status || 'pending'))}
          ${md.verdict ? ` — ${t('gr_v_' + md.verdict)}${md.categories?.length ? ' (' + md.categories.map(c => t('gr_c_' + c)).join(LANG === 'fa' ? '، ' : ', ') + ')' : ''}${md.reason ? '<br>' + esc(md.reason) : ''}` : ''}</div>
        ${open ? `<div class="row"><button type="button" class="small" data-md="${m.id}" data-a="restore">↩ ${t('gr_restore')}</button><button type="button" class="small danger" data-md="${m.id}" data-a="remove">${t('gr_delete')}</button></div>` : ''}
      </div>`;
    }).join('') : `<div class="card muted">${t('none')}</div>`;
    hydrateServerMedia(box);
    box.querySelectorAll('[data-md]').forEach(b => b.onclick = async () => {
      try { await api('POST', '/api/admin/moderation/' + b.dataset.md, { action: b.dataset.a }); route(); } catch (x) { toast(apiErr(x)); }
    });
  } catch (x) { box.innerHTML = `<div class="card">${apiErr(x)}</div>`; }
}

// --- اعلان روی گوشی (۱۲۶): فقط در نسخهٔ نصب‌شده از نشانی امن سرور
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:' && Net.url() === location.origin;
const pushCard = () => !pushOk() ? `<div class="hint">${t('gr_push_unavailable')}</div>`
  : `<label class="check"><input type="checkbox" id="onPush" ${Net.s.push ? 'checked' : ''}> 🔔 ${t('gr_push')}</label><div class="hint">${t('gr_push_hint')}</div>`;
const b64u = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function setPush(on) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (on) {
    if (await Notification.requestPermission() !== 'granted') throw new ApiError('push_denied');
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u((await api('GET', '/api/push/key')).key) });
    await api('POST', '/api/push/subscribe', { subscription: sub.toJSON(), lang: LANG });
  } else if (sub) {
    await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  Net.s.push = on; Net.save();
}
function bindPush() {
  const c = $('#onPush'); if (!c) return;
  c.onchange = async () => { try { await setPush(c.checked); toast(t('saved')); } catch (x) { c.checked = !c.checked; toast(apiErr(x)); } };
}
