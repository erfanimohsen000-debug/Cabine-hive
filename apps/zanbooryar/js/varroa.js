'use strict';
// اندازه‌گیری کنهٔ واروآ (۱۲۰، ۱۲۱): روش پیش‌فرض و فعال «شمارش روی عکس» در لایهٔ ۳ (یک شمارش برای همهٔ کنه‌های داخل عکس،
// روی زنبور یا شان). روش‌های دیگر (شست‌وشو با الکل، غلتاندن در پودر قند، کف‌پوش چسبناک) را زنبوردار فعال می‌کند.
// اینکه چه مقداری «زیاد» است عدد شاخص است و فقط متخصص در risk-config.js تعیین می‌کند؛ این‌جا فقط ثبت و نمایش.

// ۱۵۸: فقط شمارش روی عکس می‌ماند (آزمون الکل فقط روی ۱۰۰ زنبور است، نه کل کندو؛ همهٔ سنجش‌ها روی قاب‌اند و جمعشان برای کندو).
// اگر این روش در آموزش مدل موفق بود، عملاً معرفی می‌شود. آزمون‌های دستیِ ثبت‌شدهٔ قبلی فقط در پرونده و گزارش دیده می‌شوند.
const varroaMethods = () => ['photo'];
// نتیجهٔ عکس در یک بازدید: تعداد کل کنه و «کنه در ۱۰۰ زنبورِ همان عکس‌ها» (اگر زنبورها شمرده شده باشند)
function photoVarroa(h, visitId) {
  const s = hiveEvalSummary(h.id, visitId); if (!s) return null;
  const mites = s.signs.varroa?.points || 0, bees = (s.bees.worker || 0) + (s.bees.drone || 0);
  return { mites, per100: bees ? +(100 * mites / bees).toFixed(2) : null, sides: s.sides };
}
const varroaTestsOf = hiveId => Store.live('varroaTests').filter(x => x.hiveId === hiveId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
const testValue = x => x.method === 'sticky' ? (x.days ? +(x.mites / x.days).toFixed(2) : null) : (x.sample ? +(100 * x.mites / x.sample).toFixed(2) : null);
const testUnit = m => t(m === 'sticky' ? 'vr_u_day' : 'vr_u_100');
// خلاصهٔ واروآی همین بازرسی در صفحهٔ بازرسی کندو (جمع شمارش‌های لایهٔ ۳ همهٔ سطح‌ها)
function varroaVisitLine(h, visitId) {
  const r = photoVarroa(h, visitId);
  return `<div class="card"><h3>🕷 ${t('vr_title')}</h3><div class="hint">${t('vr_photo_hint')}</div>
    ${r ? `<div>${t('vr_mites', { n: fmtNum(r.mites) })}${r.per100 != null ? ` · <b>${fmtNum(r.per100)}</b> ${t('vr_u_100')}` : ` · <span class="muted">${t('vr_no_bees')}</span>`}</div>` : `<div class="muted">${t('vr_photo_none')}</div>`}</div>`;
}
