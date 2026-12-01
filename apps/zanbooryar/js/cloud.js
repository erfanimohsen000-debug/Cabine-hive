'use strict';
// نگه‌داری دادهٔ نسخهٔ آزمایشی (آرتیفکت داخل claude.ai) روی claude.ai (۳۸۳ ب):
// حافظهٔ مرورگرِ آرتیفکت (به‌ویژه در برنامهٔ Claude روی آیفون) پس از بستن نگه داشته نمی‌شود؛
// پس دادهٔ زنبوریار در پایگاه دادهٔ خصوصی هر کاربر (`db`، مسیر data/users/<id>/) و عکس/صدا در فضای فایل آرتیفکت (`assets`) هم ذخیره می‌شود.
// فقط وقتی window.ZB_ARTIFACT است کار می‌کند؛ برنامهٔ نصب‌شده از نشانی سرور دست نمی‌خورد.
const Cloud = (() => {
  if (!window.ZB_ARTIFACT) return { ready: Promise.resolve(false) };
  const CHUNK = 180000; // هر سند حداکثر ۲۵۶ کیلوبایت؛ متن داده در تکه‌های کوچک‌تر
  let db = null, assets = null, base = null, timer = null, saving = false, again = false;
  const state = { on: false };

  async function init() {
    const use = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
    const [d, u, a] = await Promise.all([use('db'), use('user'), use('assets')]);
    const uid = u ? await u.id().catch(() => null) : null;
    if (!d || !uid) return false;
    db = d; assets = a; base = 'data/users/' + uid;
    state.on = true;
    await pull();
    return true;
  }

  // خواندن داده از claude.ai؛ اگر نسخهٔ ابر تازه‌تر از نسخهٔ گوشی بود، جایگزین می‌شود
  async function pull() {
    try {
      const meta = await db.doc(base + '/store-meta').get();
      if (!meta.exists) { if (Store.data.apiaries.length) schedule(); return; } // نخستین بار: دادهٔ همین گوشی بالا برود
      const m = meta.data();
      const localAt = (() => { try { return localStorage.getItem(Store.key + '.savedAt') || ''; } catch { return ''; } })();
      if (m.savedAt && localAt && localAt >= m.savedAt) { schedule(); return; }
      const parts = await Promise.all(Array.from({ length: m.n }, (_, i) => db.doc(base + '/store-' + i).get()));
      const json = parts.map(p => p.exists ? p.data().s : '').join('');
      const r = migrate(JSON.parse(json));
      Store.data = r.data; saveLocal(m.savedAt);
      if (m.settings) { Object.assign(Settings.v, m.settings); Settings.save(); applyLang(); renderChrome(); }
      route();
    } catch (e) { console.warn('cloud pull', e); }
  }
  function saveLocal(at) {
    try { localStorage.setItem(Store.key, JSON.stringify(Store.data)); localStorage.setItem(Store.key + '.savedAt', at); } catch {}
  }

  // نوشتن: چند ثانیه پس از آخرین تغییر، کل داده در تکه‌ها
  function schedule() { if (!state.on) return; clearTimeout(timer); timer = setTimeout(push, 2500); }
  async function push() {
    if (saving) { again = true; return; }
    saving = true;
    try {
      const at = new Date().toISOString(), json = JSON.stringify(Store.data), n = Math.max(1, Math.ceil(json.length / CHUNK));
      for (let i = 0; i < n; i++) await db.doc(base + '/store-' + i).set({ s: json.slice(i * CHUNK, (i + 1) * CHUNK) });
      const old = await db.doc(base + '/store-meta').get();
      await db.doc(base + '/store-meta').set({ n, savedAt: at, settings: (({ models, ...rest }) => rest)(Settings.v) });
      if (old.exists) for (let i = n; i < (old.data().n || 0); i++) await db.doc(base + '/store-' + i).delete().catch(() => {});
      try { localStorage.setItem(Store.key + '.savedAt', at); } catch {}
    } catch (e) { console.warn('cloud push', e); if (e?.code === 'quota_exceeded') toast(t('save_failed')); }
    saving = false;
    if (again) { again = false; schedule(); }
  }

  // عکس و صدا: هر فایل پس از ذخیره روی گوشی، در فضای فایل آرتیفکت هم بارگذاری می‌شود؛
  // نشانی آن در سند media-<id>؛ اگر روی گوشی نبود، از همان‌جا برگردانده می‌شود
  async function upMedia(id, blob, kind) {
    if (!state.on || !assets || !blob || kind === 'system' || kind === 'backup') return;
    try { const r = await assets.upload(blob); await db.doc(base + '/media-' + id).set({ url: r.url, type: blob.type || '' }); }
    catch (e) { console.warn('cloud media', e); }
  }
  async function downMedia(id) {
    if (!state.on || !id) return null;
    try {
      const d = await db.doc(base + '/media-' + id).get(); if (!d.exists) return null;
      const blob = await (await fetch(d.data().url)).blob();
      await origPut({ id, blob, type: blob.type || d.data().type, createdAt: new Date().toISOString() });
      return blob;
    } catch (e) { console.warn('cloud media get', e); return null; }
  }
  const origPut = Media.put.bind(Media), origGet = Media.get.bind(Media), origUrl = Media.url.bind(Media);
  const origAddImage = Media.addImage.bind(Media), origAddBlob = Media.addBlob.bind(Media);
  Media.addImage = async f => { const id = await origAddImage(f); upMedia(id, await origGet(id)); return id; };
  Media.addBlob = async (b, kind) => { const id = await origAddBlob(b, kind); upMedia(id, b, kind); return id; };
  Media.put = async rec => { const r = await origPut(rec); upMedia(rec.id, rec.blob, rec.kind); return r; };
  Media.get = async id => (await origGet(id)) || downMedia(id);
  Media.url = async id => (await origUrl(id)) || ((await downMedia(id)) ? origUrl(id) : null);

  const origSave = Store.save.bind(Store);
  Store.save = function () { const ok = origSave(); schedule(); return ok; };
  const origSettings = Settings.save.bind(Settings);
  Settings.save = function () { origSettings(); schedule(); };

  return { ready: init().catch(e => { console.warn('cloud', e); return false; }), state };
})();
