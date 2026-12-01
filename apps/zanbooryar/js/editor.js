'use strict';
// ویرایش تصویر قاب: چرخش، تنظیم نور، صاف کردن با لمس ۴ گوشهٔ قاب (اصلاح پرسپکتیو) و برش.
// تصویر اصلی هیچ‌وقت تغییر نمی‌کند؛ نتیجه به‌صورت تصویر جدید ذخیره می‌شود.
const ImageEditor = (() => {
  let work = null, mode = null, pts = null, bright = 100, aspect = null, frameMm = null, resolveFn = null, original = null, drag = -1;

  const el = sel => document.querySelector('#imged ' + sel);
  const canvasFrom = img => { const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height; c.getContext('2d').drawImage(img, 0, 0); return c; };
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  // نمایش: بوم کار به اندازهٔ کادر، با نور پیش‌نمایش و دستگیره‌ها
  function draw() {
    const view = el('.ed-view'), cv = el('canvas.ed-show');
    const r = view.getBoundingClientRect(), s = Math.min(r.width / work.width, r.height / work.height);
    cv.width = Math.round(work.width * s); cv.height = Math.round(work.height * s);
    const g = cv.getContext('2d');
    g.filter = `brightness(${bright}%)`;
    g.drawImage(work, 0, 0, cv.width, cv.height);
    g.filter = 'none';
    const svg = el('svg.ed-over');
    svg.setAttribute('width', cv.width); svg.setAttribute('height', cv.height);
    svg.style.left = cv.offsetLeft + 'px'; svg.style.top = cv.offsetTop + 'px';
    if (!pts) { svg.innerHTML = ''; return; }
    const P = pts.map(p => [p[0] * s, p[1] * s]);
    const shape = mode === 'crop'
      ? `<rect x="${Math.min(P[0][0], P[1][0])}" y="${Math.min(P[0][1], P[1][1])}" width="${Math.abs(P[1][0] - P[0][0])}" height="${Math.abs(P[1][1] - P[0][1])}" class="ed-shape"/>`
      : `<polygon points="${P.map(p => p.join(',')).join(' ')}" class="ed-shape"/>`;
    svg.innerHTML = shape + P.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="14" class="ed-h" data-i="${i}"/>`).join('');
    svg.dataset.scale = s;
  }

  function startMode(m) {
    mode = m;
    const w = work.width, h = work.height, ix = w * 0.08, iy = h * 0.08;
    pts = m === 'crop' ? [[ix, iy], [w - ix, h - iy]] : ((frameMm && FrameDetect.find(work, frameMm[0], frameMm[1])?.corners) || [[ix, iy], [w - ix, iy], [w - ix, h - iy], [ix, h - iy]]);
    el('.ed-apply').hidden = false;
    el('.ed-hint').textContent = t(m === 'crop' ? 'ed_crop_hint' : 'ed_warp_hint');
    draw();
  }
  function endMode() { mode = null; pts = null; el('.ed-apply').hidden = true; el('.ed-hint').textContent = ''; draw(); }

  function rotate(dir) {
    const c = document.createElement('canvas'); c.width = work.height; c.height = work.width;
    const g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2); g.rotate(dir * Math.PI / 2); g.drawImage(work, -work.width / 2, -work.height / 2);
    work = c; endMode();
  }

  function crop() {
    const x = Math.round(Math.min(pts[0][0], pts[1][0])), y = Math.round(Math.min(pts[0][1], pts[1][1]));
    const w = Math.round(Math.abs(pts[1][0] - pts[0][0])), h = Math.round(Math.abs(pts[1][1] - pts[0][1]));
    if (w < 10 || h < 10) return;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(work, x, y, w, h, 0, 0, w, h);
    work = c;
  }

  // ماتریس هموگرافی که مستطیل خروجی را به چهارضلعی انتخاب‌شده روی تصویر می‌برد
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) { // حذف گاوسی با محورگیری
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    return b.map((v, i) => v / A[i][i]);
  }
  // اندازهٔ خروجی صاف‌شده: عرض از ضلع‌های افقی، ارتفاع از نسبت ابعاد قاب (اگر معلوم باشد)
  function warpSize(q, asp, maxSide = 2000) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let W = Math.round(Math.max(d(q[0], q[1]), d(q[3], q[2])));
    let H = Math.round(asp ? W / asp : Math.max(d(q[0], q[3]), d(q[1], q[2])));
    const k = Math.min(1, maxSide / Math.max(W, H));
    return [Math.round(W * k), Math.round(H * k)];
  }
  function warp() {
    const [W, H] = warpSize(pts, aspect);
    work = warpCanvas(work, pts, W, H);
  }
  // اصلاح پرسپکتیو: چهارضلعی q روی بوم src به مستطیل W×H
  function warpCanvas(src, q, W, H) {
    const m = homography([[0, 0], [W, 0], [W, H], [0, H]], q);
    const sw = src.width, sh = src.height, sd = src.getContext('2d').getImageData(0, 0, sw, sh).data;
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const g = out.getContext('2d'), od = g.createImageData(W, H), o = od.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const z = m[6] * x + m[7] * y + 1, sx = (m[0] * x + m[1] * y + m[2]) / z, sy = (m[3] * x + m[4] * y + m[5]) / z;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, oi = (y * W + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { o[oi + 3] = 255; continue; }
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++)
        o[oi + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      o[oi + 3] = 255;
    }
    g.putImageData(od, 0, 0);
    return out;
  }

  function bindPointer() {
    const svg = el('svg.ed-over');
    const pos = e => { const r = svg.getBoundingClientRect(), s = +svg.dataset.scale; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    svg.onpointerdown = e => {
      if (!pts) return;
      const p = pos(e), s = +svg.dataset.scale;
      drag = pts.reduce((best, q, i) => Math.hypot(q[0] - p[0], q[1] - p[1]) * s < 40 && (best < 0 || Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(pts[best][0] - p[0], pts[best][1] - p[1])) ? i : best, -1);
      if (drag >= 0) { svg.setPointerCapture(e.pointerId); e.preventDefault(); }
    };
    svg.onpointermove = e => {
      if (drag < 0) return;
      const p = pos(e);
      pts[drag] = [Math.max(0, Math.min(work.width, p[0])), Math.max(0, Math.min(work.height, p[1]))];
      draw();
    };
    svg.onpointerup = svg.onpointercancel = () => { drag = -1; };
  }

  async function open(src, opts = {}) {
    aspect = opts.aspect || null; frameMm = opts.frameMm || null; bright = 100; mode = null; pts = null;
    const img = await loadImg(src);
    work = canvasFrom(img);
    original = opts.originalSrc || src;
    const ov = document.getElementById('imged');
    ov.hidden = false;
    el('.ed-bright').value = 100;
    ['rot_l', 'rot_r', 'warp', 'crop', 'reset', 'save', 'cancel', 'apply'].forEach(k => { const b = el('.ed-' + k.replace('_', '-')); if (b) b.textContent = t('ed_' + k); });
    el('.ed-bright-l').textContent = t('ed_bright');
    el('.ed-rot-l').onclick = () => rotate(-1);
    el('.ed-rot-r').onclick = () => rotate(1);
    el('.ed-warp').onclick = () => startMode('warp');
    el('.ed-crop').onclick = () => startMode('crop');
    el('.ed-apply').onclick = () => { if (mode === 'crop') crop(); else if (mode === 'warp') warp(); endMode(); };
    el('.ed-reset').onclick = async () => { work = canvasFrom(await loadImg(original)); bright = 100; el('.ed-bright').value = 100; endMode(); };
    el('.ed-bright').oninput = e => { bright = +e.target.value; draw(); };
    bindPointer();
    window.addEventListener('resize', draw);
    endMode();
    return new Promise(res => {
      resolveFn = res;
      el('.ed-cancel').onclick = () => close(null);
      el('.ed-save').onclick = () => {
        const c = document.createElement('canvas'); c.width = work.width; c.height = work.height;
        const g = c.getContext('2d'); g.filter = `brightness(${bright}%)`; g.drawImage(work, 0, 0);
        c.toBlob(b => close(b), 'image/jpeg', 0.9);
      };
    });
  }
  function close(v) {
    document.getElementById('imged').hidden = true;
    window.removeEventListener('resize', draw);
    const r = resolveFn; resolveFn = null; work = null;
    r && r(v);
  }
  return { open, warpCanvas, warpSize, canvasFrom, loadImg };
})();

// تشخیص خودکار قاب (بدون آموزش، آفلاین): پیشنهاد ۴ گوشهٔ چوب قاب و بررسی شان.
// گوشه‌ها فقط وقتی پیشنهاد می‌شوند که داخل آن‌ها الگوی شش‌ضلعی با اندازهٔ واقعی سلول زنبور دیده شود؛
// وگرنه حالت دستی می‌ماند. نتیجه فقط پیشنهاد است و زنبوردار تأیید یا جابه‌جا می‌کند.
const FrameDetect = (() => {
  // اندازهٔ سلول (فاصلهٔ مرکز تا مرکز، میلی‌متر): از سلول کوچک کارگر تا سلول نر — واقعیت زیستی، نه مقدار شاخص
  const CELL_MM = [4.6, 7.2], CELL_REF = 5.4;
  function gray(src, maxSide) {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const k = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(8, Math.round(sw * k)), h = Math.max(8, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return { w, h, px: out, k, c };
  }
  // ترتیب گوشه‌ها طوری که ضلع بلند قاب عرض تصویر صاف‌شده شود (قاب ایستاده در عکس)
  function orient(q, fw, fh) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const across = d(q[0], q[1]) + d(q[3], q[2]), down = d(q[0], q[3]) + d(q[1], q[2]);
    return (across < down) !== (fw < fh) ? [q[3], q[0], q[1], q[2]] : q;
  }
  // نامزدهای چهارضلعی با تبدیل هاف (خطوط تقریباً افقی و عمودی، جفت‌های قوی و دور از هم)
  function candidates(src) {
    const { w, h, px, k } = gray(src, 360);
    const mag = new Float32Array(w * h), gxA = new Float32Array(w * h), gyA = new Float32Array(w * h);
    let mx = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = px[i + 1 - w] + 2 * px[i + 1] + px[i + 1 + w] - px[i - 1 - w] - 2 * px[i - 1] - px[i - 1 + w];
      const gy = px[i + w - 1] + 2 * px[i + w] + px[i + w + 1] - px[i - w - 1] - 2 * px[i - w] - px[i - w + 1];
      mag[i] = Math.hypot(gx, gy); gxA[i] = gx; gyA[i] = gy; if (mag[i] > mx) mx = mag[i];
    }
    const out = [];
    if (mx) {
      const thr = mx * 0.25, angles = [];
      for (let a = -20; a <= 20; a += 1) angles.push(a);
      const lines = vertical => {
        const diag = Math.ceil(Math.hypot(w, h)), acc = new Float32Array(angles.length * (2 * diag + 1));
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const i = y * w + x; if (mag[i] < thr) continue;
          if ((Math.abs(gxA[i]) > Math.abs(gyA[i])) !== vertical) continue;
          angles.forEach((a, ai) => {
            const th = (vertical ? a : 90 + a) * Math.PI / 180;
            acc[ai * (2 * diag + 1) + Math.round(x * Math.cos(th) + y * Math.sin(th)) + diag] += mag[i];
          });
        }
        const cand = [];
        for (let ai = 0; ai < angles.length; ai++) for (let r = 0; r <= 2 * diag; r++) {
          const v = acc[ai * (2 * diag + 1) + r]; if (v > 0) cand.push({ v, a: angles[ai], r: r - diag, vert: vertical });
        }
        cand.sort((p, q) => q.v - p.v);
        const top = cand.slice(0, 40), pairs = [];
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
          const sep = Math.abs(top[i].r - top[j].r);
          if (sep > (vertical ? w : h) * 0.3) pairs.push({ score: (top[i].v + top[j].v) * sep, l: [top[i], top[j]].sort((p, q) => p.r - q.r) });
        }
        pairs.sort((p, q) => q.score - p.score);
        // جفت‌های متفاوت (نه تکرار تقریبی یک جفت)
        const pick = [];
        for (const p of pairs) {
          if (pick.every(q => Math.abs(q.l[0].r - p.l[0].r) + Math.abs(q.l[1].r - p.l[1].r) > (vertical ? w : h) * 0.06)) pick.push(p);
          if (pick.length === 3) break;
        }
        return pick;
      };
      const inter = (l1, l2) => {
        const t1 = (l1.vert ? l1.a : 90 + l1.a) * Math.PI / 180, t2 = (l2.vert ? l2.a : 90 + l2.a) * Math.PI / 180;
        const det = Math.cos(t1) * Math.sin(t2) - Math.sin(t1) * Math.cos(t2);
        if (Math.abs(det) < 1e-6) return null;
        return [(l1.r * Math.sin(t2) - l2.r * Math.sin(t1)) / det, (l2.r * Math.cos(t1) - l1.r * Math.cos(t2)) / det];
      };
      const V = lines(true), Hh = lines(false);
      V.forEach(v => Hh.forEach(hz => {
        const [L, R] = v.l, [T, B] = hz.l;
        const q = [inter(L, T), inter(R, T), inter(R, B), inter(L, B)];
        if (q.some(p => !p || p[0] < -w * 0.05 || p[1] < -h * 0.05 || p[0] > w * 1.05 || p[1] > h * 1.05)) return;
        out.push({ score: v.score * hz.score, q: q.map(p => [Math.max(0, Math.min(w, p[0])) / k, Math.max(0, Math.min(h, p[1])) / k]) });
      }));
      out.sort((p, q) => q.score - p.score);
    }
    // قاب کل عکس را پر کرده (عکس با کادر راهنمای دوربین)
    const W = w / k, H = h / k;
    out.push({ q: [[0, 0], [W, 0], [W, H], [0, H]] });
    return out.map(c => c.q);
  }

  // بررسی شان روی تصویر صاف‌شده با مقیاس معلوم: خودهمبستگی وصله‌ها باید در ۶ جهتِ ۶۰ درجه‌ای، در فاصلهٔ
  // یک سلول واقعی، قله داشته باشد؛ در جهت‌های میانی و در نیم‌فاصله نه (الگوی راه‌راه یا شطرنجی رد می‌شود)
  function combCheck(src, pxPerMm) {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const s = Math.min(1, 10 / (CELL_REF * pxPerMm));
    const { w, h, px } = gray(src, Math.max(sw, sh) * s);
    const sc = w / sw, rMin = CELL_MM[0] * pxPerMm * sc, rMax = CELL_MM[1] * pxPerMm * sc;
    if (rMin < 3) return { ok: false, lowRes: true, hits: 0, pitchMm: null };
    // حذف تغییرات آهستهٔ نور (کم کردن میانگین محلی با تصویر انتگرالی)
    const R = Math.ceil(rMax), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += px[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const a = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      a[y * w + x] = px[y * w + x] - sum / ((x1 - x0) * (y1 - y0));
    }
    const D = Math.ceil(rMax) + 2, P = Math.round(4.5 * rMax), half = Math.floor(P / 2);
    const results = [];
    for (const fy of [0.25, 0.5, 0.75]) for (const fx of [0.2, 0.4, 0.6, 0.8]) {
      const cx = Math.round(fx * w), cy = Math.round(fy * h);
      const X0 = cx - half, Y0 = cy - half;
      if (X0 - D < 0 || Y0 - D < 0 || X0 + P + D > w || Y0 + P + D > h) continue;
      // همبستگی نرمال‌شده برای جابه‌جایی‌های نیم‌صفحهٔ بالا (C(-d) = C(d))
      const N = 2 * D + 1, C = new Float32Array(N * (D + 1)).fill(NaN);
      let e0 = 0;
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const v = a[(Y0 + y) * w + X0 + x]; e0 += v * v; }
      if (e0 / (P * P) < 4) continue; // سطح یکنواخت
      const need = (dx, dy) => { const r = Math.hypot(dx, dy); return (r >= rMin - 2 && r <= rMax + 2) || (r >= rMin / 2 - 2 && r <= rMax / 2 + 2); };
      for (let dy = 0; dy <= D; dy++) for (let dx = -D; dx <= D; dx++) {
        if (!need(dx, dy)) continue;
        let c = 0, e1 = 0;
        for (let y = 0; y < P; y++) {
          const r0 = (Y0 + y) * w + X0, r1 = (Y0 + y + dy) * w + X0 + dx;
          for (let x = 0; x < P; x++) { const u = a[r0 + x], v = a[r1 + x]; c += u * v; e1 += v * v; }
        }
        C[dy * N + dx + D] = c / Math.sqrt(e0 * e1 || 1);
      }
      const at = (r, deg) => {
        let x = r * Math.cos(deg * Math.PI / 180), y = r * Math.sin(deg * Math.PI / 180);
        if (y < 0) { x = -x; y = -y; }
        const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
        const g = (xx, yy) => yy > D ? NaN : C[yy * N + xx + D];
        const val = g(x0, y0) * (1 - u) * (1 - v) + g(x0 + 1, y0) * u * (1 - v) + g(x0, y0 + 1) * (1 - u) * v + g(x0 + 1, y0 + 1) * u * v;
        return Number.isNaN(val) ? 0 : val;
      };
      let best = { score: -1 };
      for (let r = rMin; r <= rMax; r += 0.25) for (let t0 = 0; t0 < 60; t0 += 2) {
        const on = [0, 60, 120].map(d => at(r, t0 + d)), off = [30, 90, 150].map(d => at(r, t0 + d));
        const halfMax = Math.max(...[0, 60, 120].map(d => at(r / 2, t0 + d)));
        const minOn = Math.min(...on), score = minOn - Math.max(off.reduce((p, q) => p + q, 0) / 3, halfMax);
        if (score > best.score) best = { score, minOn, r };
      }
      // مقدارهای فنی تشخیص تصویر (نه شاخص خطر)
      results.push({ ok: best.minOn > 0.2 && best.score > 0.15, ...best });
    }
    const hits = results.filter(r => r.ok);
    const pitch = hits.length ? hits.map(r => r.r).sort((p, q) => p - q)[Math.floor(hits.length / 2)] / (pxPerMm * sc) : null;
    return { ok: hits.length >= 2, hits: hits.length, tested: results.length, pitchMm: pitch && Math.round(pitch * 10) / 10 };
  }

  // پیدا کردن قاب: نامزدها به ترتیب قوت بررسی می‌شوند و نخستین چهارضلعی دارای شان پذیرفته می‌شود
  function find(src, fw, fh) {
    if (!fw || !fh) return null;
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const base = gray(src, 1400), kb = base.k;
    for (const cand of candidates(src).slice(0, 10)) {
      const q = orient(cand, fw, fh), qb = q.map(p => [p[0] * kb, p[1] * kb]);
      const [W, H] = ImageEditor.warpSize(qb, fw / fh, 1400);
      if (W < 50 || H < 30) continue;
      const res = combCheck(ImageEditor.warpCanvas(base.c, qb, W, H), W / fw);
      if (res.ok) return { corners: q.map(p => [Math.max(0, Math.min(sw, p[0])), Math.max(0, Math.min(sh, p[1]))]), comb: res };
    }
    return null;
  }
  return { find, combCheck, orient };
})();
