'use strict';
// ذخیرهٔ تصاویر در IndexedDB (localStorage برای عکس جا ندارد). تصاویر پیش از ذخیره کوچک و فشرده می‌شوند.
const Media = (() => {
  const DB = 'zanbooryar-media', STORE = 'media';
  let dbp = null;
  const urls = new Map();
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
        // آب‌وهوای ۱۵ دقیقه‌ای: کلید «زنبورستان|زمان» تا جستجوی بازه‌ای ساده باشد
        if (!d.objectStoreNames.contains('weather')) d.createObjectStore('weather', { keyPath: 'key' });
      };
      r.onsuccess = () => {
        const d = r.result;
        // اگر نسخهٔ تازه‌تری از برنامه در زبانهٔ دیگری باز شد، این زبانه پایگاه داده را رها می‌کند تا آن یکی قفل نشود
        d.onversionchange = () => { d.close(); dbp = null; };
        res(d);
      };
      r.onerror = () => { dbp = null; rej(r.error || new Error('idb')); };
      // نسخهٔ قدیمی برنامه در زبانهٔ دیگری باز است و پایگاه داده را نگه داشته
      r.onblocked = () => { dbp = null; rej(Object.assign(new Error('blocked'), { code: 'blocked' })); };
    });
    return dbp;
  }
  const tx = async (mode, fn, store = STORE) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), req = fn(t.objectStore(store));
      t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error);
    });
  };
  // کوچک کردن تصویر تا حداکثر ۱۶۰۰ پیکسل و ذخیره به‌صورت JPEG
  async function compress(file, max = 1600, quality = 0.82) {
    const img = await new Promise((res, rej) => {
      const u = URL.createObjectURL(file), i = new Image();
      i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = rej; i.src = u;
    });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(res, 'image/jpeg', quality));
  }
  return {
    async addImage(file) {
      // اگر مرورگر نتوانست تصویر را باز کند (مثلاً قالب HEIC)، خود فایل بدون فشرده‌سازی ذخیره می‌شود
      const blob = await compress(file).catch(() => null) || file;
      const id = newId();
      await tx('readwrite', s => s.put({ id, blob, type: blob.type, createdAt: new Date().toISOString() }));
      return id;
    },
    async url(id) {
      if (!id) return null;
      if (urls.has(id)) return urls.get(id);
      const rec = await tx('readonly', s => s.get(id)).catch(() => null);
      if (!rec) return null;
      const u = URL.createObjectURL(rec.blob); urls.set(id, u); return u;
    },
    // صدا یا هر فایل دیگر بدون فشرده‌سازی
    async addBlob(blob, kind) {
      const id = newId();
      await tx('readwrite', s => s.put({ id, blob, type: blob.type, createdAt: new Date().toISOString(), ...(kind ? { kind } : {}) }));
      return id;
    },
    async get(id) { const rec = id && await tx('readonly', s => s.get(id)).catch(() => null); return rec?.blob || null; },
    // فقط برای فایل‌های دستگاه (مدل و موتور اجرای هوش مصنوعی)، نه داده‌های زنبوردار
    async remove(id) { urls.delete(id); return tx('readwrite', s => s.delete(id)); },
    async putWeather(recs) { return tx('readwrite', s => { recs.forEach(r => s.put(r)); }, 'weather'); },
    async weatherRange(apiaryId, fromIso, toIso) {
      return tx('readonly', s => s.getAll(IDBKeyRange.bound(`${apiaryId}|${fromIso}`, `${apiaryId}|${toIso}`)), 'weather');
    },
    async all() { return tx('readonly', s => s.getAll()); },
    async put(rec) { return tx('readwrite', s => s.put(rec)); },
    async count() { return tx('readonly', s => s.count()).catch(() => 0); },
  };
})();

// نمایش تصاویر ذخیره‌شده: هر <img data-media="id"> پس از رندر پر می‌شود
async function hydrateMedia(root = document) {
  for (const img of root.querySelectorAll('img[data-media]')) {
    const u = await Media.url(img.dataset.media);
    if (u) { img.src = u; img.hidden = false; img.closest('.photo-slot')?.classList.add('has-photo'); }
  }
}
function openLightbox(src) {
  const lb = document.getElementById('lightbox');
  lb.querySelector('img').src = src; lb.hidden = false;
}
const blobToDataURL = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const dataURLToBlob = async u => (await fetch(u)).blob();
