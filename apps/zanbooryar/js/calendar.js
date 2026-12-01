'use strict';
// تقویم شمسی (جلالی) و فیلد تاریخ بر اساس تقویم کاربر.
// همهٔ تاریخ‌ها به‌صورت ISO میلادی (YYYY-MM-DD) ذخیره می‌شوند و فقط نمایش و ورود طبق تقویم کاربر است.
const Jalali = (() => {
  const div = (a, b) => ~~(a / b), mod = (a, b) => a - ~~(a / b) * b;
  const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  function jalCal(jy, withoutLeap) {
    const gy = jy + 621;
    let leapJ = -14, jp = BREAKS[0], jump = 0, i;
    for (i = 1; i < BREAKS.length; i++) {
      const jm = BREAKS[i]; jump = jm - jp;
      if (jy < jm) break;
      leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (withoutLeap) return { gy, march };
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    let leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap, gy, march };
  }
  function g2d(gy, gm, gd) {
    let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  }
  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
    return { gy: div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd };
  }
  const j2d = (jy, jm, jd) => { const r = jalCal(jy, true); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; };
  function d2j(jdn) {
    const gy = d2g(jdn).gy, r = jalCal(gy - 621, false);
    let jy = gy - 621, k = jdn - g2d(gy, 3, r.march);
    if (k >= 0) {
      if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
      k -= 186;
    } else { jy -= 1; k += 179; if (r.leap === 1) k += 1; }
    return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
  }
  return {
    toJalali: (gy, gm, gd) => d2j(g2d(gy, gm, gd)),
    toGregorian: (jy, jm, jd) => d2g(j2d(jy, jm, jd)),
    monthLength: (jy, jm) => jm <= 6 ? 31 : jm <= 11 ? 30 : (jalCal(jy).leap === 0 ? 30 : 29),
  };
})();

const pad2 = n => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
// تقویم کاربر (۳۱۳ الف): شمسی، میلادی یا قمری (ام‌القری)؛ پیش‌فرض از زبان (فارسی شمسی، عربی قمری، بقیه میلادی)
const CALENDARS = ['persian', 'gregory', 'islamic-umalqura'];
const calKind = () => CALENDARS.includes(Settings.v.calendar) ? Settings.v.calendar : (LANGS[LANG]?.cal || 'gregory');
const useJalali = () => calKind() === 'persian';
// قمری با Intl: تاریخ میلادی ← {y, m, d} قمری، و برعکس با جست‌وجوی نزدیک
const hijriFmt = (() => { let f = null; return () => f ||= (() => { try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' }); } catch { return new Intl.DateTimeFormat('en-u-ca-islamic-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' }); } })(); })();
function toHijri(iso) {
  const p = Object.fromEntries(hijriFmt().formatToParts(new Date(iso + 'T00:00:00Z')).map(x => [x.type, x.value]));
  return { y: parseInt(p.year, 10), m: +p.month, d: +p.day };
}
function fromHijri(y, m, d) {
  // تقریب: آغاز تقویم قمری ۱۶ ژوئیهٔ ۶۲۲، سال قمری ۳۵۴٫۳۶۷ روز، ماه ۲۹٫۵۳ روز؛ سپس تصحیح با Intl
  let t0 = Date.UTC(622, 6, 16) + ((y - 1) * 354.36667 + (m - 1) * 29.530589 + (d - 1)) * 86400000;
  for (let i = 0; i < 6; i++) {
    const iso = new Date(t0).toISOString().slice(0, 10), h = toHijri(iso);
    const diff = (y - h.y) * 354 + (m - h.m) * 29.5 + (d - h.d);
    if (!Math.round(diff)) return iso;
    t0 += Math.round(diff) * 86400000;
  }
  return new Date(t0).toISOString().slice(0, 10);
}

// تبدیل تاریخ ISO به {y, m, d} در تقویم کاربر و برعکس
function toCal(iso) {
  const [y, m, d] = iso.split('-').map(Number), k = calKind();
  if (k === 'persian') { const j = Jalali.toJalali(y, m, d); return { y: j.jy, m: j.jm, d: j.jd }; }
  if (k === 'islamic-umalqura') return toHijri(iso);
  return { y, m, d };
}
function fromCal(y, m, d) {
  const k = calKind();
  if (k === 'persian') { const g = Jalali.toGregorian(y, m, d); return isoOf(g.gy, g.gm, g.gd); }
  if (k === 'islamic-umalqura') return fromHijri(y, m, d);
  return isoOf(y, m, d);
}
const calMonthLength = (y, m) => {
  const k = calKind();
  if (k === 'persian') return Jalali.monthLength(y, m);
  if (k === 'islamic-umalqura') { const a = fromHijri(y, m, 1), b = m === 12 ? fromHijri(y + 1, 1, 1) : fromHijri(y, m + 1, 1); return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  return new Date(y, m, 0).getDate();
};
// نام ماه: از فایل زبان اگر هست (فارسی و انگلیسی)، وگرنه از Intl به زبان کاربر
function calMonthName(m) {
  const k = calKind(), key = k === 'persian' ? 'month_' + m + '_j' : k === 'gregory' ? 'month_' + m + '_g' : null;
  if (key && I18N[LANG]?.[key]) return I18N[LANG][key];
  const iso = k === 'persian' ? fromCal(1403, m, 15) : k === 'islamic-umalqura' ? fromHijri(1446, m, 15) : isoOf(2025, m, 15);
  try { return new Intl.DateTimeFormat(I18N[LANG]._dateLocale + '-u-ca-' + k, { month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z')); } catch { return t(key || 'month_' + m + '_g'); }
}

// فیلد تاریخ: انتخاب روز، ماه و سال طبق تقویم کاربر؛ مقدار ISO در input مخفی با همان id
function dateField(id, iso, opts = {}) {
  const v = iso || (opts.empty ? '' : todayISO());
  const cur = v ? toCal(v) : null, now = toCal(todayISO());
  const years = [];
  for (let y = now.y + (opts.future ? 2 : 0); y >= now.y - (opts.past || 40); y--) years.push(y);
  const sel = (cls, items, val, label) => `<select class="${cls}" aria-label="${label}">${opts.empty ? '<option value=""></option>' : ''}${items.map(([k, l]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const days = Array.from({ length: 31 }, (_, i) => [i + 1, fmtNum(i + 1)]);
  const months = Array.from({ length: 12 }, (_, i) => [i + 1, calMonthName(i + 1)]);
  return `<div class="datef" data-for="${id}">
    ${opts.monthOnly ? '' : sel('d-day', days, cur?.d, t('day'))}${sel('d-mon', months, cur?.m, t('month'))}${sel('d-year', years.map(y => [y, fmtNum(y)]), cur?.y, t('year'))}
    <input type="hidden" id="${id}" value="${v}">
  </div>`;
}
function bindDateFields(root = document) {
  root.querySelectorAll('.datef').forEach(w => {
    const hid = w.querySelector('input[type=hidden]');
    const dd = w.querySelector('.d-day'), mm = w.querySelector('.d-mon'), yy = w.querySelector('.d-year');
    const sync = () => {
      const y = +yy.value, m = +mm.value;
      if (!y || !m) { hid.value = ''; return; }
      let d = 15; // فقط ماه و سال: میانهٔ ماه
      if (dd) {
        const len = calMonthLength(y, m);
        [...dd.options].forEach(o => { if (o.value) o.disabled = +o.value > len; });
        if (+dd.value > len) dd.value = len;
        d = +dd.value || 1;
      }
      hid.value = fromCal(y, m, d);
      hid.dispatchEvent(new Event('change'));
    };
    [dd, mm, yy].forEach(s => s && s.addEventListener('change', sync));
    if (dd && yy.value && mm.value) {
      const len = calMonthLength(+yy.value, +mm.value);
      [...dd.options].forEach(o => { if (o.value) o.disabled = +o.value > len; });
    }
  });
}

// سن بر اساس سال و ماه: {years, months}
function ageFrom(iso) {
  if (!iso) return null;
  const [y, m] = iso.split('-').map(Number), n = new Date();
  let months = (n.getFullYear() - y) * 12 + (n.getMonth() + 1 - m);
  if (months < 0) months = 0;
  return { years: Math.floor(months / 12), months: months % 12, total: months };
}
