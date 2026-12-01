'use strict';
// درگاه حساب کاربری (۱۳۰–۱۴۳): ثبت‌نام با نام، نام خانوادگی، نام کاربری، تلفن، ایمیل و رمز دومرحله‌ای (رمز + تکرار)،
// ورود با نام کاربری یا ایمیل، فراموشی رمز (کد ایمیلی یا رمز موقت مدیر)، کامل کردن مشخصات پس از ورود با گوگل،
// و جلوگیری از ربات: تلهٔ ربات (فیلد پنهان)، معمای پنهان (اثبات کار در مرورگر) و معمای تصویری ساده.

// --- SHA-256 (برای معمای پنهان؛ crypto.subtle در همه‌جا، مثل فایل باز شده، در دسترس نیست)
const SHA_K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const SHA_H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
// اولین کلمهٔ ۳۲ بیتی چکیدهٔ یک متن ASCII
function sha256Word0(str) {
  const n = str.length, blocks = Math.ceil((n + 9) / 64), m = new Uint8Array(blocks * 64);
  for (let i = 0; i < n; i++) m[i] = str.charCodeAt(i);
  m[n] = 0x80; const bits = n * 8; m[m.length - 4] = bits >>> 24; m[m.length - 3] = bits >>> 16; m[m.length - 2] = bits >>> 8; m[m.length - 1] = bits;
  const h = SHA_H.slice(), w = new Uint32Array(64), r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let b = 0; b < blocks; b++) {
    for (let i = 0; i < 16; i++) { const o = b * 64 + i * 4; w[i] = (m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3]; }
    for (let i = 16; i < 64; i++) { const a = w[i - 15], c = w[i - 2]; w[i] = (w[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7] + (r(c, 17) ^ r(c, 19) ^ (c >>> 10))) | 0; }
    let [A, B, C, D, E, F, G, H] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (H + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + ((E & F) ^ (~E & G)) + SHA_K[i] + w[i]) | 0, t2 = ((r(A, 2) ^ r(A, 13) ^ r(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
      H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
    }
    h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0; h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
  }
  return h[0] >>> 0;
}
// معمای پنهان: عددی که چکیده‌اش با bits صفر شروع شود (تکه‌تکه تا صفحه قفل نشود)
function solvePow(salt, bits) {
  return new Promise(res => {
    let nonce = 0; const shift = 32 - bits;
    const step = () => {
      for (let end = nonce + 20000; nonce < end; nonce++) if ((sha256Word0(salt + ':' + nonce) >>> shift) === 0) return res(nonce);
      setTimeout(step, 0);
    };
    step();
  });
}

// --- معما (تصویری + پنهان): یک بار مصرف؛ پس از هر ارسال تازه گرفته می‌شود
let challenge = null;
const captchaBox = () => `<div class="captcha" id="capBox"><label for="cap_ans">${t('cap_label')} *</label>
  <div class="row"><img id="cap_img" alt="${t('cap_alt')}" width="230" height="70"><button type="button" class="small" id="cap_new" title="${t('cap_new')}">↻</button></div>
  <input id="cap_ans" inputmode="numeric" autocomplete="off" dir="ltr" maxlength="3"><div class="hint" id="cap_state"></div></div>`;
// تلهٔ ربات: فیلدی که انسان نمی‌بیند و ربات پر می‌کند
const honeypot = () => `<div class="hp" aria-hidden="true"><label for="ac_website">${t('hp_label')}</label><input id="ac_website" name="website" tabindex="-1" autocomplete="off"></div>`;
async function newChallenge(pow = true) {
  const img = $('#cap_img'); if (!img) return;
  $('#cap_ans').value = ''; $('#cap_state').textContent = t('cap_loading');
  try {
    const c = await api('GET', '/api/auth/challenge?lang=' + LANG), mine = challenge = { id: c.id, nonce: null };
    if (!img.isConnected) return;
    img.src = c.image;
    mine.ready = pow ? solvePow(c.salt, c.bits).then(n => { mine.nonce = n; if (challenge === mine && $('#cap_state')) $('#cap_state').textContent = ''; }) : Promise.resolve();
    if (pow) $('#cap_state').textContent = t('cap_checking'); else $('#cap_state').textContent = '';
  } catch (x) { if ($('#cap_state')) $('#cap_state').textContent = apiErr(x); }
}
async function captchaValue() {
  if (!challenge) return null;
  await challenge.ready;
  return { id: challenge.id, nonce: challenge.nonce, answer: toAsciiDigits($('#cap_ans').value) };
}

// --- کشور شمارهٔ تلفن (۲۲۱): هنگام ثبت‌نام انتخاب می‌شود؛ شماره با پیش‌شمارهٔ کشور ذخیره می‌شود
const DIAL = Object.fromEntries(('AF93 AL355 DZ213 AD376 AO244 AR54 AM374 AU61 AT43 AZ994 BH973 BD880 BY375 BE32 BJ229 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 '
  + 'KH855 CM237 CA1 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 DO1 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 '
  + 'FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GR30 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IL972 IT39 JM1 JP81 JO962 '
  + 'KZ7 KE254 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MR222 MU230 MX52 MD373 MC377 MN976 ME382 '
  + 'MA212 MZ258 MM95 NA264 NP977 NL31 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 OM968 PK92 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 QA974 RO40 RU7 RW250 SA966 '
  + 'SN221 RS381 SL232 SG65 SK421 SI386 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TT1 TN216 TR90 TM993 UG256 '
  + 'UA380 AE971 GB44 US1 UY598 UZ998 VE58 VN84 YE967 ZM260 ZW263').split(' ').map(x => [x.slice(0, 2), x.slice(2)]));
const countryName = cc => { try { return new Intl.DisplayNames([LANG], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
// حدس کشور از منطقهٔ زمانی و زبان دستگاه (زنبوردار می‌تواند عوض کند)
function guessCountry() {
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const byTz = { 'Asia/Tehran': 'IR', 'Asia/Kabul': 'AF', 'Asia/Dubai': 'AE', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Australia/Sydney': 'AU', 'America/Toronto': 'CA' }[tz];
  if (byTz) return byTz;
  for (const l of navigator.languages || [navigator.language]) { const m = /-([A-Z]{2})$/i.exec(l || ''); if (m && DIAL[m[1].toUpperCase()]) return m[1].toUpperCase(); }
  return '';
}
// شمارهٔ کامل: «۰۹۱۲…» با ایران ← ‎+98912…
function fullPhone(cc, raw) {
  let p = toAsciiDigits(raw || '').replace(/[\s\-().]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (p.startsWith('+') || !p) return p;
  return DIAL[cc] ? '+' + DIAL[cc] + p.replace(/^0+/, '') : p;
}
const countryOptions = sel => `<option value="">—</option>` + Object.keys(DIAL).map(cc => [cc, countryName(cc)]).sort((a, b) => a[1].localeCompare(b[1], LANG))
  .map(([cc, n]) => `<option value="${cc}" ${cc === sel ? 'selected' : ''}>${esc(n)} (+${DIAL[cc]})</option>`).join('');
const phoneFields = (cc, phone) => `<div><label for="ac_country">${t('ac_country')} *</label><select id="ac_country" autocomplete="country">${countryOptions(cc || guessCountry())}</select><div class="field-err" id="ac_country_e" hidden></div></div>
  ${acField('ac_phone', t('pf_mobile'), 'type="tel" dir="ltr" autocomplete="tel" maxlength="20"', phone || '')}<div class="hint">${t('ac_phone_hint')}</div>`;

// --- فیلدها
const PW_RULES = { len: p => p.length >= 8, letter: p => /\p{L}/u.test(p), digit: p => /\p{Nd}/u.test(p), symbol: p => /[^\p{L}\p{Nd}\s]/u.test(p) };
const passOk = p => Object.values(PW_RULES).every(f => f(p));
const acField = (id, label, attrs = '', val = '') => `<div><label for="${id}">${label} *</label><input id="${id}" ${attrs} value="${esc(val)}"><div class="field-err" id="${id}_e" hidden></div></div>`;
const pwField = (id, label, auto) => `<div><label for="${id}">${label} *</label><div class="pw-wrap"><input id="${id}" type="password" dir="ltr" autocomplete="${auto}"><button type="button" class="small pw-eye" data-eye="${id}" aria-label="${t('pw_show')}">👁</button></div><div class="field-err" id="${id}_e" hidden></div></div>`;
// رمز تازه + تکرار آن با نمایش قدرت رمز و شرط‌ها (۱۳۴)
const newPwFields = () => `${pwField('ac_pw', t('pw_new'), 'new-password')}
  <div class="pw-meter" aria-hidden="true"><span id="pwBar"></span></div>
  <ul class="pw-rules">${Object.keys(PW_RULES).map(k => `<li data-rule="${k}">${t('pw_rule_' + k)}</li>`).join('')}</ul>
  ${pwField('ac_pw2', t('pw_repeat'), 'new-password')}<div class="hint" id="pwMatch"></div>`;
function bindPwFields(root) {
  root.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => { const i = $('#' + b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; });
  const p1 = $('#ac_pw'), p2 = $('#ac_pw2'); if (!p1) return;
  const upd = () => {
    const v = p1.value, ok = Object.keys(PW_RULES).filter(k => PW_RULES[k](v));
    root.querySelectorAll('[data-rule]').forEach(li => li.classList.toggle('ok', ok.includes(li.dataset.rule)));
    const score = ok.length + (v.length >= 12 ? 1 : 0) + (v.length >= 16 ? 1 : 0);
    const bar = $('#pwBar'); bar.style.width = Math.min(100, score / 6 * 100) + '%'; bar.className = score >= 5 ? 'strong' : score >= 4 ? 'ok' : 'weak';
    const m = $('#pwMatch');
    m.textContent = !p2.value ? '' : p2.value === v ? '✓ ' + t('pw_match') : '✗ ' + t('on_err_password_mismatch');
    m.className = 'hint ' + (p2.value && p2.value !== v ? 'bad' : 'good');
  };
  p1.oninput = p2.oninput = upd; upd();
}
const fieldErr = (id, msg) => { const e = $('#' + id + '_e'); if (e) { e.textContent = msg; e.hidden = !msg; } if (msg) $('#' + id)?.focus(); return !msg; };
// بررسی در گوشی پیش از ارسال؛ سرور هم دوباره بررسی می‌کند
function checkFields(ids) {
  const v = id => $('#' + id)?.value.trim() ?? '';
  const rules = {
    ac_first: () => v('ac_first') ? '' : t('on_err_bad_first_name'),
    ac_last: () => v('ac_last') ? '' : t('on_err_bad_last_name'),
    ac_user: () => /^[a-z0-9_.]{3,30}$/.test(toAsciiDigits(v('ac_user')).toLowerCase()) ? '' : t('on_err_bad_username'),
    ac_country: () => v('ac_country') ? '' : t('on_err_bad_country'),
    ac_phone: () => /^\+\d{7,15}$/.test(fullPhone(v('ac_country'), v('ac_phone'))) ? '' : t('on_err_bad_phone'),
    ac_email: () => /^[^@\s]{1,64}@[^@\s]+\.[^@\s.]{2,}$/.test(v('ac_email')) ? '' : t('on_err_bad_email'),
    ac_pw: () => passOk($('#ac_pw').value) ? '' : t('on_err_weak_password'),
    ac_pw2: () => $('#ac_pw2').value === $('#ac_pw').value ? '' : t('on_err_password_mismatch'),
  };
  ids.forEach(id => fieldErr(id, ''));
  const ok = [...ids].reverse().map(id => fieldErr(id, rules[id]())).every(Boolean);
  if ($('#pwMatch')?.textContent && $('#ac_pw2_e')) $('#ac_pw2_e').hidden = true; // پیام هم‌خوانی رمز همان زیر فیلد دیده می‌شود
  return ok;
}
const profileBody = () => ({ firstName: $('#ac_first').value.trim(), lastName: $('#ac_last').value.trim(), username: toAsciiDigits($('#ac_user').value.trim()).toLowerCase(),
  country: $('#ac_country').value, phone: fullPhone($('#ac_country').value, $('#ac_phone').value), email: $('#ac_email').value.trim().toLowerCase() });
const errToField = { bad_first_name: 'ac_first', bad_last_name: 'ac_last', bad_username: 'ac_user', username_taken: 'ac_user', bad_phone: 'ac_phone', bad_country: 'ac_country', bad_email: 'ac_email',
  email_taken: 'ac_email', weak_password: 'ac_pw', password_mismatch: 'ac_pw2', captcha_wrong: 'cap_ans', bad_current_password: 'ac_cur', bad_code: 'ac_code' };
function showErr(x) {
  const f = errToField[x?.code];
  if (f && $('#' + f)) fieldErr(f, apiErr(x)); else { const b = $('#on_err'); b.textContent = apiErr(x); b.hidden = false; }
}
// مشخصات روی گوشی هم به‌روز می‌شود (صفحهٔ پروفایل)
function saveLocalProfile(m) {
  const p = profile();
  Store.upsert('profile', { ...p, id: 'me', username: m.username || p.username, firstName: m.firstName || p.firstName, lastName: m.lastName || p.lastName, mobile: m.phone || p.mobile,
    country: m.country || p.country, email: m.email || p.email });
}

// --- صفحهٔ ورود / ثبت‌نام / فراموشی رمز
let acMode = 'login', loginCaptcha = false, forgotStep = 1, forgotLogin = '', googleLink = null;
function viewAccountGate() {
  if (googleLink) return viewGoogleLink();
  const p = profile(), tabs = ['login', 'register', 'forgot'].map(m => `<button type="button" class="${m === acMode ? 'primary' : ''}" data-acmode="${m}">${t('ac_tab_' + m)}</button>`).join('');
  let body;
  if (acMode === 'register') body = `<form id="acForm" class="grid" novalidate autocomplete="on">
      <div class="hint">${t('ac_register_hint')}</div>
      ${acField('ac_first', t('pf_first'), 'autocomplete="given-name" maxlength="60"', p.firstName || '')}
      ${acField('ac_last', t('pf_last'), 'autocomplete="family-name" maxlength="60"', p.lastName || '')}
      ${acField('ac_user', t('pf_username'), 'dir="ltr" autocomplete="username" maxlength="30"', p.username || '')}<div class="hint">${t('pf_username_hint')}</div>
      ${phoneFields(p.country, p.mobile)}
      ${acField('ac_email', t('pf_email'), 'type="email" dir="ltr" autocomplete="email" maxlength="254"', p.email || '')}<div class="hint">${t('ac_email_verify_hint')}</div>
      ${newPwFields()}${honeypot()}${captchaBox()}
      <div class="alert info">${t('ac_privacy')}</div>
      <div class="row form-actions"><button class="primary" type="submit">${t('on_register')}</button></div></form>`;
  else if (acMode === 'forgot') body = !Net.s.cfg?.emailReset ? `<div class="alert info">${t('ac_forgot_admin')}</div>`
    : forgotStep === 1 ? `<form id="acForm" class="grid" novalidate><div class="hint">${t('ac_forgot_hint')}</div>
      ${acField('ac_login', t('ac_login_id'), 'dir="ltr" autocomplete="username"', forgotLogin)}${honeypot()}${captchaBox()}
      <div class="row form-actions"><button class="primary" type="submit">${t('ac_send_code')}</button></div></form>`
    : `<form id="acForm" class="grid" novalidate><div class="alert info">${t('ac_code_sent')}</div>
      ${acField('ac_code', t('ac_code'), 'dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}${newPwFields()}
      <div class="row form-actions"><button class="primary" type="submit">${t('ac_reset')}</button><button type="button" id="acBack">${t('ac_code_again')}</button></div><div class="hint">${t('ac_forgot_admin')}</div></form>`;
  else body = `<form id="acForm" class="grid" novalidate autocomplete="on">
      ${acField('ac_login', t('ac_login_id'), 'dir="ltr" autocomplete="username"', p.username || '')}
      ${pwField('ac_cur', t('on_password'), 'current-password')}
      ${loginCaptcha ? captchaBox() : ''}
      <div class="row form-actions"><button class="primary" type="submit">${t('on_login')}</button></div></form>
      <div id="on_err" class="alert crit" hidden></div>
      ${Net.googleOk() ? `<div class="section-title">${t('on_or')}</div><div id="gBtn"></div>` : `<div class="hint">${t('on_google_https')}</div>`}`;
  return `<div id="gateNet"></div><div class="card"><div class="row ac-tabs">${tabs}</div>${body}${acMode === 'login' ? '' : '<div id="on_err" class="alert crit" hidden></div>'}</div>${serverCard()}`;
}
function bindAccountGate(onSignedIn) {
  const signedIn = r => { acMode = 'login'; loginCaptcha = false; forgotStep = 1; return onSignedIn(r); };
  document.querySelectorAll('[data-acmode]').forEach(b => b.onclick = () => { acMode = b.dataset.acmode; forgotStep = 1; route(); });
  const f = $('#acForm');
  if ($('#cap_img')) { newChallenge(acMode !== 'login'); $('#cap_new').onclick = () => newChallenge(acMode !== 'login'); }
  if (f) bindPwFields(f);
  if ($('#gBtn')) googleSignIn($('#gBtn'), async idToken => {
    try {
      const r = await api('POST', '/api/auth/google', { idToken });
      // حسابی با همین ایمیل هست ولی ایمیلش تأیید نشده: یک بار رمز حساب زنبوریار (۱۹۰ الف)
      if (r.link) { googleLink = { idToken, login: r.login }; route(); return; }
      await signedIn(r);
    } catch (x) { showErr(x); }
  });
  if (!f) return;
  $('#acBack')?.addEventListener('click', () => { forgotStep = 1; route(); });
  f.onsubmit = async e => {
    e.preventDefault(); $('#on_err').hidden = true;
    const btn = f.querySelector('button[type=submit]'), cap = !!$('#cap_img');
    try {
      if (acMode === 'register') {
        if (!checkFields(['ac_first', 'ac_last', 'ac_user', 'ac_country', 'ac_phone', 'ac_email', 'ac_pw', 'ac_pw2'])) return;
        if (!$('#cap_ans').value.trim()) return fieldErr('cap_ans', t('cap_label'));
        btn.disabled = true;
        const r = await api('POST', '/api/auth/register', { ...profileBody(), lang: LANG, password: $('#ac_pw').value, password2: $('#ac_pw2').value, website: $('#ac_website').value, captcha: await captchaValue() });
        verifySent(r.me.email); // کد تأیید را سرور هنگام ثبت‌نام فرستاده است
        await signedIn(r);
      } else if (acMode === 'forgot' && forgotStep === 1) {
        forgotLogin = $('#ac_login').value.trim(); if (!forgotLogin) return fieldErr('ac_login', t('on_err_no_user'));
        btn.disabled = true;
        await api('POST', '/api/auth/forgot', { login: forgotLogin, lang: LANG, website: $('#ac_website').value, captcha: await captchaValue() });
        forgotStep = 2; route();
      } else if (acMode === 'forgot') {
        if (!checkFields(['ac_pw', 'ac_pw2'])) return;
        btn.disabled = true;
        const r = await api('POST', '/api/auth/reset', { login: forgotLogin, code: toAsciiDigits($('#ac_code').value), password: $('#ac_pw').value, password2: $('#ac_pw2').value });
        await signedIn(r);
      } else {
        btn.disabled = true;
        const r = await api('POST', '/api/auth/login', { login: toAsciiDigits($('#ac_login').value.trim()), password: $('#ac_cur').value, captcha: cap ? await captchaValue() : undefined });
        await signedIn(r);
      }
    } catch (x) {
      if (btn) btn.disabled = false;
      if (acMode === 'login' && ['captcha_required', 'bad_login_captcha'].includes(x.code) && !loginCaptcha) { loginCaptcha = true; route(); setTimeout(() => showErr(x), 0); return; }
      showErr(x);
      if (cap) newChallenge(acMode !== 'login'); // معما یک بار مصرف است
    }
  };
}

// --- اتصال ورود با گوگل به حساب موجود: رمز همان حساب زنبوریار (نه رمز جیمیل؛ آن را فقط خود گوگل می‌پرسد)
function viewGoogleLink() {
  return `<div class="card"><h3>🔗 ${t('ac_glink_title')}</h3><form id="acForm" class="grid" novalidate>
    <div class="alert info">${t('ac_glink_hint', { u: esc(googleLink.login) })}</div>
    ${pwField('ac_cur', t('ac_glink_pw'), 'current-password')}
    <div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('ac_glink_ok')}</button><button type="button" id="glCancel">${t('cancel')}</button></div></form></div>`;
}
function bindGoogleLink(signedIn) {
  bindPwFields($('#acForm'));
  $('#glCancel').onclick = () => { googleLink = null; route(); };
  $('#acForm').onsubmit = async e => {
    e.preventDefault(); $('#on_err').hidden = true;
    try { const r = await api('POST', '/api/auth/google/link', { idToken: googleLink.idToken, password: $('#ac_cur').value }); googleLink = null; await signedIn(r); }
    catch (x) { showErr(x); }
  };
}

// --- تأیید ایمیل (۲۰۶، ۲۱۵ الف): کد ۶ رقمی به ایمیل؛ تا تأیید، بقیهٔ بخش‌ها بسته است
const verifySent = email => { Net.s.verifySent = email; Net.save(); };
function viewVerifyEmail(me) {
  return `<h2>✉ ${t('ac_verify_title')}</h2><form id="acForm" class="card grid" novalidate>
    <div class="alert info">${t('ac_verify_hint', { e: `<bdi>${esc(me.email)}</bdi>` })}</div>
    ${acField('ac_code', t('ac_code6'), 'dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}
    <div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('ac_verify_ok')}</button><button type="button" id="veResend">↻ ${t('ac_code_again')}</button></div>
    <details><summary>${t('ac_verify_change')}</summary><div class="grid">
      ${acField('ac_email', t('pf_email'), 'type="email" dir="ltr" autocomplete="email" maxlength="254"', me.email)}
      <div class="row"><button type="button" id="veEmail">${t('save')}</button></div></div></details></form>`;
}
function bindVerifyEmail(me, done) {
  const send = async () => { verifySent(me.email); try { await api('POST', '/api/me/verify-email/send', { lang: LANG }); toast(t('ac_code_sent_short')); } catch (x) { showErr(x); } };
  if (Net.s.verifySent !== me.email) send(); // حساب‌های قبلی (۲۱۵ الف): بار اول خودکار فرستاده می‌شود
  $('#veResend').onclick = send;
  $('#veEmail').onclick = async () => {
    if (!checkFields(['ac_email'])) return;
    try { const m = await api('PUT', '/api/me', { email: $('#ac_email').value.trim().toLowerCase(), lang: LANG }); verifySent(m.email); toast(t('ac_code_sent_short')); done(m); }
    catch (x) { showErr(x); }
  };
  $('#acForm').onsubmit = async e => {
    e.preventDefault(); $('#on_err').hidden = true;
    const code = toAsciiDigits($('#ac_code').value.trim()); if (!/^\d{6}$/.test(code)) return fieldErr('ac_code', t('on_err_bad_code'));
    try { done(await api('POST', '/api/me/verify-email', { code })); toast(t('ac_verified')); } catch (x) { showErr(x); }
  };
}

// --- کامل کردن مشخصات (ورود با گوگل یا حساب قدیمی) و عوض کردن رمز موقت
function viewCompleteProfile(me) {
  const p = profile(), v = (a, b) => a || b || '';
  return `<h2>🤝 ${t('community')}</h2><form id="acForm" class="card grid" novalidate>
    <div class="alert info">${t('ac_complete_hint')}</div>
    ${acField('ac_first', t('pf_first'), 'autocomplete="given-name" maxlength="60"', v(me.firstName, p.firstName))}
    ${acField('ac_last', t('pf_last'), 'autocomplete="family-name" maxlength="60"', v(me.lastName, p.lastName))}
    ${acField('ac_user', t('pf_username'), 'dir="ltr" autocomplete="username" maxlength="30"', v(me.username, p.username))}<div class="hint">${t('pf_username_hint')}</div>
    ${phoneFields(v(me.country, p.country), v(me.phone, p.mobile))}
    ${acField('ac_email', t('pf_email'), 'type="email" dir="ltr" autocomplete="email" maxlength="254"', v(me.email, p.email))}
    ${me.password ? '' : `<div class="hint">${t('ac_google_pw')}</div>${newPwFields()}`}
    <div class="alert info">${t('ac_privacy')}</div><div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div></form>`;
}
function bindCompleteProfile(me, done) {
  const f = $('#acForm'); bindPwFields(f);
  f.onsubmit = async e => {
    e.preventDefault(); $('#on_err').hidden = true;
    const ids = ['ac_first', 'ac_last', 'ac_user', 'ac_country', 'ac_phone', 'ac_email', ...(me.password ? [] : ['ac_pw', 'ac_pw2'])];
    if (!checkFields(ids)) return;
    try {
      const m = await api('PUT', '/api/me', { ...profileBody(), lang: LANG, ...(me.password ? {} : { password: $('#ac_pw').value, password2: $('#ac_pw2').value }) });
      if (m.email !== me.email) verifySent(m.email); // ایمیل تازه: سرور کد فرستاده
      saveLocalProfile(m); done(m);
    } catch (x) { showErr(x); }
  };
}
function viewMustChange() {
  return `<h2>🔑 ${t('ac_change_pw')}</h2><form id="acForm" class="card grid" novalidate><div class="alert warn">${t('ac_must_change')}</div>
    ${newPwFields()}<div id="on_err" class="alert crit" hidden></div>
    <div class="row form-actions"><button class="primary" type="submit">${t('save')}</button></div></form>`;
}
function bindMustChange(done) {
  const f = $('#acForm'); bindPwFields(f);
  f.onsubmit = async e => {
    e.preventDefault(); if (!checkFields(['ac_pw', 'ac_pw2'])) return;
    try { done(await api('PUT', '/api/me', { password: $('#ac_pw').value, password2: $('#ac_pw2').value })); } catch (x) { showErr(x); }
  };
}
// حساب من: مشخصات خصوصی و عوض کردن رمز
// کارت «رمز» (۳۰۴): فقط عوض کردن رمز؛ مشخصات در خود پروفایل است
const accountCard = me => `<details class="card" id="acMine"><summary>🔑 ${t('ac_password')}</summary>
  <form id="pwForm" class="grid" novalidate>${me.password ? pwField('ac_cur', t('pw_current'), 'current-password') : ''}${newPwFields()}
    <div id="on_err" class="alert crit" hidden></div><div class="row form-actions"><button class="primary" type="submit">${t('ac_change_pw')}</button></div></form></details>`;
function bindAccountCard(me) {
  const f = $('#pwForm'); if (!f) return; bindPwFields(f);
  f.onsubmit = async e => {
    e.preventDefault(); $('#on_err').hidden = true;
    if (!checkFields(['ac_pw', 'ac_pw2'])) return;
    try { Net.s.me = await api('PUT', '/api/me', { currentPassword: $('#ac_cur')?.value, password: $('#ac_pw').value, password2: $('#ac_pw2').value }); Net.save(); toast(t('saved')); route(); }
    catch (x) { showErr(x); }
  };
}

// --- مدیر زنبوریار: زنبورداران ثبت‌نام‌کرده و رمز موقت (۱۴۰ الف)
function viewAdminUsers() { return `<h2>👥 ${t('ac_users')}</h2><div class="hint">${t('ac_users_hint')}</div><div id="auList"><div class="card muted">${t('loading')}</div></div>`; }
async function bindAdminUsers() {
  const box = $('#auList');
  try {
    const list = await api('GET', '/api/admin/users');
    box.innerHTML = `<div id="auOut"></div>${list.map(u => `<div class="card au-user"><div class="row"><b dir="ltr">${u.username ? '@' + esc(u.username) : '—'}</b>${u.google ? ' <span class="muted">Google</span>' : ''}
        ${!u.complete ? `<span class="badge b-warn">${t('ac_incomplete')}</span>` : ''}${u.deleting ? `<span class="badge b-crit">${t('ac_deleting')}</span>` : ''}
        <span class="spacer"></span>${u.username && !u.deleting ? `<button type="button" class="small" data-tmp="${esc(u.username)}">🔑 ${t('ac_temp_pw')}</button>` : ''}
        ${u.admin ? '' : `<button type="button" class="small danger" data-del="${u.id}" data-name="${esc(u.username ? '@' + u.username : u.email || '—')}">🗑 ${t('ac_admin_delete')}</button>`}</div>
        <div>${esc(u.firstName || '')} ${esc(u.lastName || '')}</div><div class="muted" dir="ltr">${u.country ? esc(u.country) + ' · ' : ''}${esc(u.phone || '')} · ${esc(u.email || '')}${u.email && !u.emailVerified ? ' ⚠' : ''}</div>
        <div class="hint">${t('ac_joined')}: ${fmtDate(u.at.slice(0, 10))}</div></div>`).join('')}`;
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await ask(t('ac_admin_delete_ask', { u: b.dataset.name }))) return;
      try { await api('POST', `/api/admin/users/${b.dataset.del}/delete`); toast(t('ac_deleted_done')); route(); } catch (x) { toast(apiErr(x)); }
    });
    box.querySelectorAll('[data-tmp]').forEach(b => b.onclick = async () => {
      if (!await ask(t('ac_temp_ask', { u: '@' + b.dataset.tmp }))) return;
      try { const r = await api('POST', `/api/admin/users/${encodeURIComponent(b.dataset.tmp)}/temp-password`); $('#auOut').innerHTML = `<div class="alert warn">${t('ac_temp_done', { u: '@' + esc(b.dataset.tmp) })}<div class="temp-pw" dir="ltr">${esc(r.password)}</div></div>`; }
      catch (x) { toast(apiErr(x)); }
    });
  } catch (x) { box.innerHTML = `<div class="card">${apiErr(x)}</div>`; }
}

// --- ورود اجباری (۱۸۳ ب، ۱۸۵ الف، ۱۸۶ الف): بدون حساب، زنبوریار فقط صفحهٔ ورود را نشان می‌دهد؛
// داده‌های هر حساب روی گوشی جداست (۱۸۷ ب). پس از ورود بدون اینترنت هم کار می‌کند.
const gateShell = inner => `<div class="gate-brand"><img src="${document.querySelector('header .logo')?.src || 'assets/logo-96.png'}" alt=""><h2>${t('app_name')}</h2><div class="hint">${t('gate_hint')}</div></div>${inner}`;
// نسخهٔ آزمایشی آرتیفکت (۳۸۲ الف): به سرور دسترسی ندارد، پس بدون صفحهٔ ورود
const IS_ARTIFACT = !!window.ZB_ARTIFACT;
function authGate() {
  if (IS_ARTIFACT) return null;
  const me = Net.s.me;
  if (!Net.s.token || !me?.id) return { html: gateShell(viewAccountGate()), bind: () => { if (googleLink) bindGoogleLink(onSignedIn); else bindAccountGate(onSignedIn); bindServerCard(); checkServer(); } };
  if (me.mustChangePassword) return { html: gateShell(viewMustChange()), bind: () => bindMustChange(onMe) };
  if (me.needsProfile) return { html: gateShell(viewCompleteProfile(me)), bind: () => bindCompleteProfile(me, onMe) };
  if (me.needsVerify) return { html: gateShell(viewVerifyEmail(me)), bind: () => bindVerifyEmail(me, onMe) };
  return null;
}
// سرور در دسترس نیست (لپ‌تاپ خاموش یا بدون اینترنت): «تلاش دوباره»
async function checkServer() {
  const c = await loadServerConfig(), box = $('#gateNet'); if (!box) return;
  box.innerHTML = c?.server ? '' : `<div class="alert warn">${t('gate_offline')}<div class="row" style="margin-top:6px"><button type="button" class="primary small" id="gateRetry">↻ ${t('gate_retry')}</button></div></div>`;
  $('#gateRetry')?.addEventListener('click', () => route());
}
async function onSignedIn(r) {
  Net.s.token = r.token; Net.s.me = r.me; Net.save();
  Store.useAccount(r.me.id); saveLocalProfile(r.me);
  if (r.reactivated) toast(t('ac_reactivated')); // ورود در مهلت ۳۰ روزه: حساب برگشت (۲۰۳ ب)
  syncProfile(); flushOutbox(); location.hash = '#/'; route();
  Backup.afterSignIn?.();
}
function onMe(m) { Net.s.me = m; Net.save(); saveLocalProfile(m); route(); }
async function logout() {
  try { await api('POST', '/api/auth/logout'); } catch {}
  signOutLocal();
}
function signOutLocal() { Net.s.token = null; Net.s.me = null; Net.save(); Store.useAccount(null); location.hash = '#/'; route(); }
// آیکون خروج بالای صفحه (۱۹۹ الف): پرسش تأیید؛ اگر چیزی در صف ارسال مانده، هشدار
async function askLogout() {
  const q = outbox().length;
  if (await ask(t('logout_ask') + (q ? '\n\n⚠ ' + t('logout_queue', { n: fmtNum(q) }) : ''))) logout();
}

// --- حذف حساب (۱۹۸–۲۰۶): «مطمئن هستید؟» (در پروفایل) ← مدیر بعدی گروه‌ها ← رمز ← کد ایمیلی ← حذف.
// حساب ۳۰ روز غیرفعال می‌ماند و با ورود دوباره برمی‌گردد؛ داده‌های روی گوشی می‌مانند (۲۰۵ ب).
let delInfo = null, delStep = 1;
function viewDeleteAccount() { delStep = 1; delInfo = null; return `<h2>🗑 ${t('del_title')}</h2><div id="dlView"><div class="card muted">${t('loading')}</div></div>`; }
async function bindDeleteAccount() {
  const box = $('#dlView');
  try { delInfo = await api('GET', '/api/me/delete'); } catch (x) { box.innerHTML = `<div class="card alert warn">${x.code === 'offline' ? t('del_offline') : apiErr(x)}</div>`; return; }
  const render = () => {
    if (delInfo.admin) { box.innerHTML = `<div class="card alert warn">${t('del_admin')}</div>`; return; }
    const groups = delInfo.groups.map(g => g.members.length
      ? `<div><label for="dl_g_${g.id}">${t('del_successor', { g: esc(g.name) })} *</label><select id="dl_g_${g.id}" data-g="${g.id}"><option value="">—</option>${g.members.map(m => `<option value="${esc(m)}" dir="ltr">@${esc(m)}</option>`).join('')}</select></div>`
      : `<div class="hint">• ${t('del_group_close', { g: esc(g.name) })}</div>`).join('');
    box.innerHTML = `<form id="dlForm" class="card grid" novalidate>
      <div class="alert warn">${t('del_info')}</div>
      ${groups ? `<div class="section-title">${t('del_groups')}</div>${groups}` : ''}
      ${delStep === 1 ? `${pwField('ac_cur', t('on_password'), 'current-password')}<div class="hint">${t('del_code_hint', { e: `<bdi>${esc(delInfo.email)}</bdi>` })}</div>`
        : `<div class="alert info">${t('del_code_sent')}</div>${acField('ac_code', t('ac_code6'), 'dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}`}
      <div id="on_err" class="alert crit" hidden></div>
      <div class="row form-actions">${delStep === 1 ? `<button class="primary" type="submit">${t('del_send_code')}</button>` : `<button class="danger" type="submit">🗑 ${t('del_confirm')}</button><button type="button" id="dlBack">${t('ac_code_again')}</button>`}
        <a class="btn" href="#/profile">${t('cancel')}</a></div></form>`;
    bindPwFields(box);
    $('#dlBack')?.addEventListener('click', () => { delStep = 1; render(); });
    const succ = {}; box.querySelectorAll('[data-g]').forEach(s => { s.value = delInfo.pick?.[s.dataset.g] || ''; s.onchange = () => { (delInfo.pick ||= {})[s.dataset.g] = s.value; }; });
    $('#dlForm').onsubmit = async e => {
      e.preventDefault(); $('#on_err').hidden = true;
      for (const s of box.querySelectorAll('[data-g]')) { if (!s.value) { s.focus(); return showErr({ code: 'choose_successor' }); } succ[s.dataset.g] = s.value; }
      try {
        if (delStep === 1) { await api('POST', '/api/me/delete/start', { password: $('#ac_cur').value, lang: LANG }); delStep = 2; render(); return; }
        const code = toAsciiDigits($('#ac_code').value.trim()); if (!/^\d{6}$/.test(code)) return fieldErr('ac_code', t('on_err_bad_code'));
        await api('POST', '/api/me/delete/confirm', { code, successors: succ });
        await alertBox(t('del_done'));
        signOutLocal();
      } catch (x) { showErr(x); }
    };
  };
  render();
}
// مشخصات پروفایل روی سرور (۱۸۲ الف)؛ بدون اینترنت بعداً فرستاده می‌شود
async function pushProfile() {
  if (!Net.s.token || !Net.s.profileDirty) return;
  const p = profile();
  try {
    const m = await api('PUT', '/api/me', { username: p.username, firstName: p.firstName, lastName: p.lastName, phone: p.mobile, country: p.country, email: p.email, lang: LANG });
    if (Net.s.me && m.email !== Net.s.me.email) verifySent(m.email); // ایمیل تازه: سرور کد تأیید فرستاده
    Net.s.me = m; Net.s.profileDirty = false; Net.save(); if (m.needsVerify) route();
  }
  catch (x) { if (x.code !== 'offline') { Net.s.profileDirty = false; Net.save(); toast(apiErr(x)); } }
}
window.addEventListener('online', () => pushProfile());
