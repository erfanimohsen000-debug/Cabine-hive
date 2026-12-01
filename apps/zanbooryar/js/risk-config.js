'use strict';
// مقادیر شاخص خطر کلنی — فقط توسط متخصص تکمیل می‌شود (docs/risk-index.md).
// Claude هیچ عددی در این فایل قرار نمی‌دهد. تا وقتی مقادیر null هستند، برنامه از ارزیابی موقت فعلی استفاده می‌کند.
//
// شاخص کندو (۰ تا ۱۰۰): R = 100 × (1 − Π(1 − weight × severity))
//   severity هر عامل از مقدار اندازه‌گیری‌شده و آستانه‌های همان عامل به دست می‌آید (۰ تا ۱).
// خطر سرایت برای سایر کندوهای زنبورستان (فقط عامل‌های واگیر):
//   شدت = میانگین شدت کندوهای آلوده × سهم کندوهای آلوده × transmissibility
const RISK_CONFIG = {
  version: null,        // شمارهٔ نسخهٔ مقادیر
  author: null,         // نام متخصص
  date: null,           // تاریخ تعیین مقادیر (ISO)

  // مرز پایینی شاخص برای هر سطح
  levels: { purple: null, red: null, orange: null, yellow: null },

  // عامل‌ها: unit واحد اندازه‌گیری، thresholds نقاط شدت [{value, severity}]، weight وزن اثر،
  // contagious واگیر بودن، transmissibility ضریب سرایت
  factors: {
    americanFoulbrood: { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    europeanFoulbrood: { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    chalkbrood:        { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    sacbrood:          { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    stonebrood:        { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    spottyBrood:       { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    deadBrood:         { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    varroa:            { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    deformedWing:      { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    nosema:            { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    paralysis:         { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    waxMoth:           { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    hiveBeetle:        { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    hornet:            { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    tropilaelaps:      { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    ants:              { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    mice:              { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    layingWorker:      { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    robbing:           { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    pesticide:         { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    combMold:          { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    highHumidity:      { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    queenless:         { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    lowStores:         { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    weakColony:        { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
    overdueInspection: { unit: null, thresholds: null, weight: null, contagious: null, transmissibility: null },
  },
};
const riskConfigReady = () => RISK_CONFIG.version != null && Object.values(RISK_CONFIG.levels).every(v => v != null);

// --- مقادیر جدول سناریوهای بازرسی (docs/inspection-scenarios.md، ۲۴۹، ۲۵۰، ۲۶۱) — با زنبوردار یا متخصص.
// تا وقتی مقداری null است، قاعدهٔ همان مقدار غیرفعال است و برنامه چیزی حدس نمی‌زند.
// رنگ کندو برای پروندهٔ سلامت باز (ه۱–ه۳): یکی از 'yellow' | 'orange' | 'red' | 'purple'
const CASE_LEVEL = { suspected: null, confirmed: null, treating: null, relapse: null };
// هشدارها و توصیه‌های بازرسی قاب‌به‌قاب (و۱–و۴، و۷، ز۲). مساحت به دسی‌مترمربع (dm²)، پوشش به درصد، وزن به کیلوگرم
const ADVICE_RULE = {
  lowHoneyDm2: null,      // و۱: کمتر از این مساحت عسل (سرپوشیده + باز) در کل کندو ← «ذخیرهٔ کم»
  lowPollenDm2: null,     // و۲: کمتر از این مساحت گرده در فصل فعالیت ← «کمبود گرده»
  weakBeePct: null,       // و۳: کمتر از این درصد پوشش زنبور ← «کلنی ضعیف»
  weakBroodDm2: null,     // و۳: کمتر از این مساحت نوزاد (تخم، لارو، سرپوشیده) ← «کلنی ضعیف»
  harvestHoneyDm2: null,  // و۴: بیشتر از این مساحت عسل سرپوشیده ← «امکان برداشت»
  notLaying: null,        // و۷: true = هشدار «ملکه تخم نمی‌گذارد» (ملکه دیده شد، تخم نه، در فصل تخم‌ریزی)
  weightLossKg: null,     // ز۲: کاهش وزن خالص بیش از این مقدار …
  weightLossDays: null,   // … در این تعداد روز ← هشدار
};
