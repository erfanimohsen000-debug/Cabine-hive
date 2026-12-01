'use strict';
// هوش مصنوعی (نسخهٔ ۳ دور ۴): خروجی دادهٔ آموزشی، وارد کردن مدل، اجرای آفلاین مدل روی گوشی.
// نتیجهٔ مدل فقط پیشنهاد است (۱۰۲): رنگ‌آمیزی و شمارش از پیش پر می‌شود و زنبوردار تأیید یا اصلاح می‌کند؛
// نشانهٔ بیماری از مدل فقط پروندهٔ «مشکوک» باز می‌کند.

// --- ZIP ساده (نوشتن با یا بدون فشرده‌سازی؛ خواندن با و بدون فشرده‌سازی)
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipBlob(files) {
  const enc = new TextEncoder(), parts = [], central = [], d = new Date();
  const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    // f.comp: همان داده که از پیش با deflate فشرده شده (روش ۸)؛ وگرنه بدون فشرده‌سازی
    const name = enc.encode(f.name), data = f.data, crc = crc32(data), body = f.comp || data, method = f.comp ? 8 : 0;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
    h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
    c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name);
    off += 30 + name.length + body.length;
  }
  const cSize = central.reduce((a, b) => a + (b.byteLength ?? b.length), 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}
async function unzip(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf), out = {};
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip');
  let p = dv.getUint32(e + 16, true);
  for (let i = 0, n = dv.getUint16(e + 10, true); i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u.subarray(start, start + size);
    out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    p += 46 + nl + xl + cl;
  }
  return out;
}
const blobBytes = async b => new Uint8Array(await b.arrayBuffer());
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// --- خروجی دادهٔ آموزشی (۷۶ الف، ۱۰۳ ب): همهٔ ارزیابی‌ها با برچسب سطح اطمینان؛ بدون موقعیت و اطلاعات زنبوردار
const trainableEvals = () => Store.live('frameEvals').filter(e => e.done && e.rectId);
async function exportTrainingData() {
  const evs = trainableEvals(), files = [], items = [];
  for (const e of evs) {
    const img = await Media.get(e.rectId); if (!img) continue;
    const id = e.id, it = { id, image: `img/${id}.jpg`, masks: {}, size: e.size, pxPerMm: e.pxPerMm, frameMm: e.frameMm, comb: e.comb, inner: e.inner,
      conf: { l1: e.l1?.conf || '', l2: e.l2?.conf || '', l3: e.l3?.conf || '' }, ai: e.ai || {},
      queenCells: e.l1?.queenCells || [], cellMm: e.l1?.cellMm ?? null, queenPresent: e.l2?.queenPresent ?? null, queenPt: e.l2?.queenPt || null,
      beePoints: e.l2?.beePoints || [], beeComplete: !!e.l2?.beeComplete, beeManual: e.l2?.beeManual || {}, l3Points: e.l3?.points || [], regionSev: e.l3?.regionSev || {} };
    files.push({ name: it.image, data: await blobBytes(img) });
    for (const L of ['l1', 'l2', 'l3']) {
      const m = e[L]?.maskId && await Media.get(e[L].maskId);
      if (m) { it.masks[L] = `mask/${id}_${L}.png`; files.push({ name: it.masks[L], data: await blobBytes(m) }); }
    }
    items.push(it);
  }
  const meta = { format: 'zanbooryar-dataset', version: 1, created: new Date().toISOString(), maskEncoding: 'red = label * 8 (0 = unpainted)',
    labels: { l1: L1_LABELS.map(l => l[0]), l2: L2_LABELS.map(l => l[0]), l3: ALL_SIGNS }, items };
  files.unshift({ name: 'dataset.json', data: new TextEncoder().encode(JSON.stringify(meta, null, 1)) });
  downloadBlob(zipBlob(files), `zanbooryar-training-${todayISO()}.zip`);
  return items.length;
}

// --- مدل‌ها (۸۹ ج): فایل ZIP شامل model.onnx و meta.json (ساختهٔ tools/train/train.py)
const AI_TASKS = { l1: 'ai_task_l1', l2: 'ai_task_l2', bees: 'ai_task_bees', l3: 'ai_task_l3' };
const aiModels = () => Settings.v.models || {};
async function importModel(file) {
  const z = await unzip(await file.arrayBuffer());
  const meta = z['meta.json'] && JSON.parse(new TextDecoder().decode(z['meta.json']));
  if (meta?.format !== 'zanbooryar-model' || !AI_TASKS[meta.task] || !z['model.onnx']) throw new Error('model');
  const old = aiModels()[meta.task];
  const mediaId = await Media.addBlob(new Blob([z['model.onnx']], { type: 'application/octet-stream' }), 'system');
  Settings.v.models = { ...aiModels(), [meta.task]: { mediaId, meta, name: file.name, importedAt: new Date().toISOString() } };
  Settings.save(); AI.sessions[meta.task] = null;
  if (old?.mediaId) Media.remove?.(old.mediaId);
  return meta;
}
function removeModel(task) {
  const m = aiModels()[task]; if (!m) return;
  const rest = { ...aiModels() }; delete rest[task];
  Settings.v.models = rest; Settings.save(); AI.sessions[task] = null;
  Media.remove?.(m.mediaId);
}

// --- اجرای مدل با ONNX Runtime Web (فقط WebAssembly، تک‌رشته‌ای). فایل‌های آن یک بار گرفته و در IndexedDB نگه داشته
// می‌شوند تا بعد از آن بدون اینترنت کار کند: اول از vendor/ort (نسخهٔ نصبی)، وگرنه از CDN.
const ORT_VER = '1.22.0', ORT_FILES = { js: 'ort.wasm.min.js', mjs: 'ort-wasm-simd-threaded.mjs', wasm: 'ort-wasm-simd-threaded.wasm' };
const AI = { sessions: {}, ortReady: null };
async function ortBlobs() {
  const cache = Settings.v.ortCache || {}, urls = {};
  for (const [k, f] of Object.entries(ORT_FILES)) {
    let b = cache[k] && await Media.get(cache[k]);
    if (!b) {
      let r = null;
      try { r = await fetch('vendor/ort/' + f); if (!r.ok) r = null; } catch { r = null; }
      if (!r) r = await fetch(`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/${f}`);
      if (!r.ok) throw new Error('ort');
      const type = k === 'wasm' ? 'application/wasm' : 'text/javascript';
      b = new Blob([await r.arrayBuffer()], { type });
      cache[k] = await Media.addBlob(b, 'system');
      Settings.v.ortCache = cache; Settings.save();
    }
    urls[k] = URL.createObjectURL(b.type ? b : new Blob([b], { type: k === 'wasm' ? 'application/wasm' : 'text/javascript' }));
  }
  return urls;
}
function loadOrt() {
  if (window.ort) return Promise.resolve(window.ort);
  return AI.ortReady ||= (async () => {
    const urls = await ortBlobs();
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = urls.js; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { mjs: urls.mjs, wasm: urls.wasm };
    return ort;
  })().catch(e => { AI.ortReady = null; throw e; });
}
async function aiSession(task) {
  if (AI.sessions[task]) return AI.sessions[task];
  const m = aiModels()[task]; if (!m) return null;
  const ortx = await loadOrt();
  const buf = await (await Media.get(m.mediaId)).arrayBuffer();
  AI.sessions[task] = { s: await ortx.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'] }), meta: m.meta };
  return AI.sessions[task];
}
// اجرای کاشی‌به‌کاشی روی تصویر صاف‌شده با مقیاس مدل (پیکسل بر میلی‌متر)
async function runModel(task, canvas, pxPerMm) {
  const S = await aiSession(task); if (!S) return null;
  const { meta } = S, T = meta.tile, st = meta.stride, k = meta.pxPerMm / pxPerMm;
  const Ws = Math.max(1, Math.round(canvas.width * k)), Hs = Math.max(1, Math.round(canvas.height * k));
  const sc = document.createElement('canvas'); sc.width = Ws; sc.height = Hs;
  sc.getContext('2d').drawImage(canvas, 0, 0, Ws, Hs);
  const g = sc.getContext('2d'), Gw = Math.ceil(Ws / st), Gh = Math.ceil(Hs / st), C = meta.labels.length;
  const seg = meta.kind === 'seg' ? new Uint8Array(Gw * Gh) : null, dens = new Float64Array(C);
  const inName = S.s.inputNames[0], outName = S.s.outputNames[0];
  for (let ty = 0; ty < Hs; ty += T) for (let tx = 0; tx < Ws; tx += T) {
    const w = Math.min(T, Ws - tx), h = Math.min(T, Hs - ty), d = g.getImageData(tx, ty, w, h).data;
    const x = new Float32Array(3 * T * T);
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const i = (y * w + xx) * 4, o = y * T + xx; x[o] = d[i] / 255; x[T * T + o] = d[i + 1] / 255; x[2 * T * T + o] = d[i + 2] / 255; }
    const out = (await S.s.run({ [inName]: new ort.Tensor('float32', x, [1, 3, T, T]) }))[outName], o = out.data, oh = out.dims[2], ow = out.dims[3];
    const vh = Math.ceil(h / st), vw = Math.ceil(w / st);
    for (let y = 0; y < Math.min(vh, oh); y++) for (let xx = 0; xx < Math.min(vw, ow); xx++) {
      if (seg) {
        let best = 0, bv = -Infinity;
        for (let c = 0; c < C; c++) { const v = o[c * oh * ow + y * ow + xx]; if (v > bv) { bv = v; best = c; } }
        seg[(ty / st + y) * Gw + tx / st + xx] = best + 1;
      } else for (let c = 0; c < C; c++) dens[c] += Math.max(0, o[c * oh * ow + y * ow + xx]);
    }
  }
  if (!seg) return { counts: Object.fromEntries(meta.labels.map((l, c) => [l, Math.round(dens[c])])) };
  // برگرداندن برچسب‌ها به اندازهٔ تصویر صاف‌شده؛ برچسب مدل ← شمارهٔ برچسب زنبوریار (۰ = هیچ)
  const appLabels = labelsOf(task === 'l3' ? 'l3' : task), map = meta.labels.map(l => l === 'none' ? 0 : appLabels.findIndex(([key]) => key === l) + 1);
  const W = canvas.width, H = canvas.height, res = new Uint8Array(W * H), f = k / st;
  for (let y = 0; y < H; y++) { const gy = Math.min(Gh - 1, Math.floor(y * f)); for (let x = 0; x < W; x++) { const v = seg[gy * Gw + Math.min(Gw - 1, Math.floor(x * f))]; res[y * W + x] = v ? map[v - 1] : 0; } }
  return { seg: res };
}

// --- دکمه‌های «پیشنهاد مدل» در صفحهٔ ارزیابی
const LAYER_TASKS = { l1: ['l1'], l2: ['l2', 'bees'], l3: ['l3'] };
const aiButtons = L => { const ts = LAYER_TASKS[L].filter(k => aiModels()[k]); return ts.length ? `<div class="row ev-row">${ts.map(k => `<button type="button" class="ai-btn" data-ai="${k}">🤖 ${t('ai_suggest', { t: t(AI_TASKS[k]) })}</button>`).join('')}</div><div class="hint">${t('ai_suggest_hint')}</div>` : ''; };
function bindAiButtons(L) {
  document.querySelectorAll('[data-ai]').forEach(b => b.onclick = async () => {
    const task = b.dataset.ai; b.disabled = true; b.textContent = '⏳ ' + t('ai_running');
    try {
      const r = await runModel(task, ev.rect, ev.pxPerMm);
      if (r?.counts) ev.beeModel = r.counts;
      else if (r?.seg) {
        pushUndo(L);
        // فقط بخش‌های رنگ‌نشده پر می‌شوند؛ رنگ‌آمیزی زنبوردار دست نمی‌خورد
        const within = polyMask(L === 'l1' ? ev.comb : ev.inner), m = ev.maps[L];
        for (let i = 0; i < m.length; i++) if (!m[i] && within[i] && r.seg[i]) m[i] = r.seg[i];
      }
      ev.ai = { ...ev.ai, [task]: { at: new Date().toISOString(), model: aiModels()[task]?.meta.created || null } };
      toast(t('ai_done'));
    } catch (e) { console.warn(e); toast(t('ai_failed')); }
    renderTools(); drawAll(); renderResults();
  });
}

// --- بخش تنظیمات
function aiSettingsCard() {
  const ms = aiModels(), n = trainableEvals().length;
  return `<div class="card">
    <h3>🤖 ${t('ai_title')}</h3>
    <div class="section-title">${t('ai_data')}</div>
    <div class="hint">${t('ai_data_hint', { n: fmtNum(n) })}</div>
    <button type="button" id="aiExport" ${n ? '' : 'disabled'}>⬇ ${t('ai_export')}</button>
    <div class="section-title">${t('ai_models')}</div>
    <div class="hint">${t('ai_models_hint')}</div>
    ${Object.keys(AI_TASKS).map(k => `<div class="row" style="margin:4px 0"><b style="min-width:120px">${t(AI_TASKS[k])}</b>
      ${ms[k] ? `<span class="muted">${esc(ms[k].name)} · ${fmtDate(ms[k].importedAt.slice(0, 10))}${ms[k].meta.samples ? ' · ' + t('ai_samples', { n: fmtNum(ms[k].meta.samples) }) : ''}</span><span class="spacer"></span><button type="button" class="small danger" data-aidel="${k}">${t('remove')}</button>` : `<span class="muted">${t('ai_none')}</span>`}</div>`).join('')}
    <label class="btn" for="aiImport" style="margin-top:8px">⬆ ${t('ai_import')}</label><input type="file" id="aiImport" accept=".zip,application/zip" hidden>
  </div>`;
}
function bindAiSettings() {
  $('#aiExport')?.addEventListener('click', async e => {
    e.target.disabled = true;
    try { const n = await exportTrainingData(); toast(t('ai_exported', { n: fmtNum(n) })); } catch (err) { console.warn(err); toast(t('ai_failed')); }
    e.target.disabled = false;
  });
  $('#aiImport')?.addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const m = await importModel(f); toast(t('ai_imported', { t: t(AI_TASKS[m.task]) })); route(); } catch (err) { console.warn(err); toast(t('ai_bad_model')); }
  });
  document.querySelectorAll('[data-aidel]').forEach(b => b.onclick = async () => { if (await ask(t('ai_remove_q'))) { removeModel(b.dataset.aidel); route(); } });
}
