/* E.L.I.S. guided sample: engine.

   Three lego-like figures (cube, pyramid, sphere). Each one is an INDIVIDUAL PART with its own part number,
   its own scan, analysis, measurements, design, estimate, approval and print job.

   WHAT IS SIMULATED: the photos. They are drawn by this file, with a part broken on purpose, a ruler beside it
   and a little camera noise. The printer is also simulated.
   WHAT IS REAL: everything that works on those pictures. The ruler is found by reading pixels, the good-vs-bad
   check is a pixel difference against a photo of a good part, the size comes from pixels / (pixels per mm),
   the material, colour and cost come from the formulas in formulas.js, and the STL / 3MF files are real.

   HOW THIS BECOMES THE REAL THING: the seven stages below are called through ELIS.pipeline.run(stage, ctx).
   Replace any entry of ELIS.pipeline.impl with a function that talks to a real service and returns the same
   shape of result, and the screens do not change. The shapes are written above each stage. */
(function (E) {
  const F = E.formulas, U = F.brickMm, W = 480, H = 360;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const key = (x, y, z) => x + ',' + y + ',' + z;
  const hexRgb = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

  /* ---------- the three parts (cells are 8 mm lego-like bricks: x right, y back, z up) ---------- */
  const grid = (nx, ny, nz, pred) => { const a = []; for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (!pred || pred(x, y, z)) a.push([x, y, z]); return a; };
  const octant = (r, n) => grid(n, n, n, (x, y, z) => Math.hypot(x + .5, y + .5 - n, z + .5) <= r);
  const norm = cells => { const m = [0, 1, 2].map(a => Math.min(...cells.map(c => c[a]))); return cells.map(c => [c[0] - m[0], c[1] - m[1], c[2] - m[2]]); };

  const PARTS = {
    cube: {
      key: 'cube', partNo: 'SAMPLE-CUBE-01', name: 'Lego-style cube', color: '#d7263d', icon: '🟥',
      broken: 'The front-right-top corner block snapped off.',
      cells: grid(4, 4, 4), isMissing: c => c[0] >= 2 && c[1] <= 1 && c[2] >= 2,
      cam: { front: 4.6, side: 4.2 },
      pool: () => [
        { name: 'Corner block 2×2×2', cells: grid(2, 2, 2), note: 'A solid corner block.' },
        { name: 'Thin corner plate 2×2×1', cells: grid(2, 2, 1), note: 'Only half as tall as the break.' },
        { name: 'Large corner block 3×3×2', cells: grid(3, 3, 2), note: 'Bigger than the break.' },
        { name: 'Beam 2×4×2', cells: grid(2, 4, 2), note: 'Twice as deep as the break.' },
      ],
    },
    pyramid: {
      key: 'pyramid', partNo: 'SAMPLE-PYR-02', name: 'Lego-style pyramid', color: '#f5c400', icon: '🟨',
      broken: 'The whole top tier is missing.',
      cells: [...grid(6, 6, 1), ...grid(4, 4, 1).map(c => [c[0] + 1, c[1] + 1, 1]), ...grid(2, 2, 1).map(c => [c[0] + 2, c[1] + 2, 2])],
      isMissing: c => c[2] === 2,
      cam: { front: 4.9, side: 4.4 },
      pool: () => [
        { name: 'Top tier 2×2×1', cells: grid(2, 2, 1), note: 'A single tier, like the original.' },
        { name: 'Tall cap 2×2×2', cells: grid(2, 2, 2), note: 'Twice as tall as the break.' },
        { name: 'Wide tier 4×4×1', cells: grid(4, 4, 1), note: 'Wider than the break.' },
        { name: 'Pointed cap', cells: [...grid(2, 2, 1), [0, 0, 1]], note: 'Pointy, but taller than the break.' },
      ],
    },
    sphere: {
      key: 'sphere', partNo: 'SAMPLE-SPH-03', name: 'Lego-style sphere', color: '#1e63d6', icon: '🟦',
      broken: 'A curved chunk (one eighth of the ball) broke off the front-right-top.',
      cells: grid(6, 6, 6, (x, y, z) => Math.hypot(x + .5 - 3, y + .5 - 3, z + .5 - 3) <= 2.9),
      isMissing: c => c[0] >= 3 && c[1] <= 2 && c[2] >= 3,
      cam: { front: 4.7, side: 4.3 },
      pool: () => [
        { name: 'Curved ball segment', cells: octant(2.9, 3), note: 'Curved like the original ball.' },
        { name: 'Cube block 3×3×3', cells: grid(3, 3, 3), note: 'Same size, but square: it will not follow the curve.' },
        { name: 'Small ball segment', cells: octant(2.0, 3), note: 'Curved, but too small.' },
        { name: 'Big ball segment', cells: octant(3.9, 4), note: 'Curved, but too big.' },
      ],
    },
  };
  for (const p of Object.values(PARTS)) {
    p.missing = p.cells.filter(p.isMissing);
    p.remaining = p.cells.filter(c => !p.isMissing(c));
    p.missingBox = [0, 1, 2].map(a => (Math.max(...p.missing.map(c => c[a])) - Math.min(...p.missing.map(c => c[a])) + 1) * U);   // truth, used only to build the photo and to grade the fit
    p.missingMin = [0, 1, 2].map(a => Math.min(...p.missing.map(c => c[a])));
  }

  /* ---------- meshes (mm, z up, closed, outward) ---------- */
  const quad = (t, a, b, c, d) => t.push([...a, ...b, ...c], [...a, ...c, ...d]);
  const STUD = { r: 2.4, h: 1.7, n: 12 };
  function mesh(cells, offset) {
    const S = new Set(cells.map(c => key(...c))), t = [], off = offset || [0, 0, 0];
    let studs = 0;
    for (const [cx, cy, cz] of cells) {
      const x0 = (cx + off[0]) * U, y0 = (cy + off[1]) * U, z0 = (cz + off[2]) * U, x1 = x0 + U, y1 = y0 + U, z1 = z0 + U;
      const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y1, z0], D = [x0, y1, z0], Fv = [x0, y0, z1], G = [x1, y0, z1], Hh = [x1, y1, z1], I = [x0, y1, z1];
      if (!S.has(key(cx, cy, cz - 1))) quad(t, A, D, C, B);
      if (!S.has(key(cx, cy, cz + 1))) {
        quad(t, Fv, G, Hh, I);
        studs++;
        const mx = x0 + U / 2, my = y0 + U / 2, zt = z1 + STUD.h, P = (a, z) => [mx + STUD.r * Math.cos(a), my + STUD.r * Math.sin(a), z];
        for (let i = 0; i < STUD.n; i++) {
          const a0 = i / STUD.n * Math.PI * 2, a1 = (i + 1) / STUD.n * Math.PI * 2;
          quad(t, P(a0, z1), P(a1, z1), P(a1, zt), P(a0, zt));                    // wall
          t.push([...P(a0, zt), ...P(a1, zt), mx, my, zt]);                         // top
          t.push([...P(a0, z1), mx, my, z1, ...P(a1, z1)]);                         // underside (cancels the cell top inside the stud)
        }
      }
      if (!S.has(key(cx, cy - 1, cz))) quad(t, A, B, G, Fv);
      if (!S.has(key(cx, cy + 1, cz))) quad(t, C, D, I, Hh);
      if (!S.has(key(cx - 1, cy, cz))) quad(t, D, A, Fv, I);
      if (!S.has(key(cx + 1, cy, cz))) quad(t, B, C, Hh, G);
    }
    return { tris: t, studs };
  }
  /* surface area without the hidden stud undersides, so the number is the true outside area */
  function statsOf(groups, studs) {
    const st = E.stats(groups);
    st.area -= studs * 2 * Math.PI * STUD.r * STUD.r;
    return st;
  }

  /* ---------- drawing the photos ---------- */
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const shade = (rgb, f) => rgb.map(v => Math.round(Math.max(0, Math.min(255, v * f))));
  const css = rgb => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

  /* view 'front' looks along +y (right = +x); view 'side' looks from +x (right = +y). nearest brick is drawn, darker when farther. */
  function renderPhoto(part, cells, view, seed) {
    const k = part.cam[view], cell = U * k, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(seed);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#cfcac1'); bg.addColorStop(1, '#bdb7ac');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // nearest depth per column
    const hAxis = view === 'front' ? 0 : 1, dAxis = view === 'front' ? 1 : 0, near = new Map();
    const maxD = Math.max(...cells.map(c => c[dAxis]));
    for (const c of cells) {
      const kk = c[hAxis] + ',' + c[2], depth = view === 'front' ? c[1] : maxD - c[0];
      if (!near.has(kk) || depth < near.get(kk)) near.set(kk, depth);
    }
    const hs = cells.map(c => c[hAxis]), hmin = Math.min(...hs), hmax = Math.max(...hs);
    const full = part.cells, fmin = Math.min(...full.map(c => c[hAxis])), fmax = Math.max(...full.map(c => c[hAxis]));
    const x0 = (W - (fmax - fmin + 1) * cell) / 2 - (fmin - fmin) * cell, base = 292, rgb = hexRgb(part.color);
    for (const [kk, depth] of near) {
      const [hh, zz] = kk.split(',').map(Number), px = x0 + (hh - fmin) * cell, py = base - (zz + 1) * cell;
      g.fillStyle = css(shade(rgb, Math.max(0.28, 1 - 0.22 * depth)));
      g.fillRect(px, py, cell, cell);
      g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1; g.strokeRect(px + .5, py + .5, cell - 1, cell - 1);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.arc(px + cell / 2, py + cell / 2, cell * .27, 0, 7); g.fill();
    }
    // the ruler beside the part: 6 segments of 10 mm, black / white
    const rx = 40, ry = 318, seg = 10 * k;
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#f6f6f6' : '#141414'; g.fillRect(rx + i * seg, ry, seg, 18); }
    g.strokeStyle = '#141414'; g.lineWidth = 1; g.strokeRect(rx + .5, ry + .5, 6 * seg - 1, 17);
    g.fillStyle = '#222'; g.font = '11px sans-serif'; g.textAlign = 'center';
    for (let i = 0; i <= 6; i++) g.fillText(String(i * 10), rx + i * seg, ry + 31);
    g.textAlign = 'left'; g.fillText('mm', rx + 6 * seg + 8, ry + 14);
    // camera noise
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 12; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(im, 0, 0);
    cv.dataset.view = view;
    return cv;
  }
  const px = cv => cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height);

  /* ---------- image math (REAL: works on pixels) ---------- */
  /* find the black/white ruler in the lower band and return pixels per millimetre (each black segment is 10 mm) */
  function findRuler(cv) {
    const im = px(cv), d = im.data, w = im.width;
    let best = null;
    for (let y = 300; y < cv.height - 4; y++) {
      const runs = []; let start = -1;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, dark = (d[i] + d[i + 1] + d[i + 2]) / 3 < 90;
        if (dark && start < 0) start = x; if (!dark && start >= 0) { runs.push([start, x - start]); start = -1; }
      }
      const good = runs.filter(r => r[1] > 15);
      if (!best || good.length > best.runs.length) best = { y, runs: good };
    }
    if (!best || best.runs.length < 2) return null;
    const lens = best.runs.map(r => r[1]).sort((a, b) => a - b), med = lens[Math.floor(lens.length / 2)];
    return { y: best.y, pxPerMm: med / 10, segments: best.runs.length, x0: best.runs[0][0], x1: best.runs[best.runs.length - 1][0] + best.runs[best.runs.length - 1][1] };
  }
  /* pixels where the scan differs from the photo of a good part */
  function diff(scan, ref) {
    const a = px(scan), b = px(ref), w = a.width, h = a.height, m = new Uint8Array(w * h);
    for (let y = 0; y < 296; y++) for (let x = 0; x < w; x++) {          // above the ruler band
      const i = (y * w + x) * 4;
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 45) m[y * w + x] = 1;
    }
    const o = new Uint8Array(w * h);                                      // drop stray noise: a pixel stays only if most of its 3x3 neighbours are set
    let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 1; y < 295; y++) for (let x = 1; x < w - 1; x++) {
      if (!m[y * w + x]) continue;
      let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c += m[(y + dy) * w + x + dx];
      if (c >= 6) { o[y * w + x] = 1; n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    return { mask: o, count: n, box: n ? { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null, w, h };
  }
  function overlay(scan, df) {
    const cv = document.createElement('canvas'); cv.width = scan.width; cv.height = scan.height;
    const g = cv.getContext('2d'); g.drawImage(scan, 0, 0);
    const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
    for (let i = 0; i < df.mask.length; i++) if (df.mask[i]) { d[i * 4] = d[i * 4] * .4 + 255 * .6; d[i * 4 + 1] *= .4; d[i * 4 + 2] = d[i * 4 + 2] * .4 + 90 * .6; }
    g.putImageData(im, 0, 0);
    if (df.box) { g.strokeStyle = '#FFF1A6'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(df.box.x0 - 3, df.box.y0 - 3, df.box.w + 6, df.box.h + 6); }
    return cv;
  }
  function nearestColor(cv) {
    const d = px(cv).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let y = 20; y < 290; y++) for (let x = 0; x < cv.width; x++) {
      const i = (y * cv.width + x) * 4, mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx - mn > 60 && mx > 150) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }       // bright, saturated pixels = the lit faces of the part
    }
    if (!n) return null;
    const avg = [r / n, gg / n, b / n];
    const rows = F.colors.map(c => ({ c, dist: Math.hypot(...hexRgb(c.hex).map((v, i) => v - avg[i])) })).sort((p, q) => p.dist - q.dist);
    return { avg: avg.map(Math.round), color: rows[0].c, runnerUp: rows[1].c };
  }

  /* ---------- the seven stages ---------- */
  const seeds = { cube: 11, pyramid: 23, sphere: 37 };
  const impl = {
    /* 1 capture   in: { part, intact:bool, source:'photo'|'video' }   out: { source, frames:[{ view, canvas }] }   (real: camera frames, each with a ruler or marker in view) */
    async capture(ctx) {
      const p = PARTS[ctx.part], cells = ctx.intact ? p.cells : p.remaining;
      await sleep(ctx.source === 'video' ? 900 : 300);
      return { source: ctx.source, intact: !!ctx.intact, frames: ['front', 'side'].map(v => ({ view: v, canvas: renderPhoto(p, cells, v, seeds[p.key] + (v === 'side' ? 5 : 0)) })) };
    },
    /* 2 analyze   in: capture output   out: { verdict:'good'|'bad', ratio, views:[{ view, scan, reference, overlay, box, pixels }] }
       real: a vision model that also aligns the photo, because a real camera never sits at exactly the same spot */
    async analyze(ctx, progress) {
      const p = PARTS[ctx.part], stages = ['Reading both camera views', 'Loading the photo of a good part (same camera spot)', 'Comparing pixel by pixel', 'Filtering out camera noise', 'Outlining what is different'];
      for (let i = 0; i < stages.length; i++) { progress && progress(i, stages[i]); await sleep(330); }
      const views = ctx.capture.frames.map(f => {
        const ref = renderPhoto(p, p.cells, f.view, seeds[p.key] + 100 + (f.view === 'side' ? 5 : 0)), df = diff(f.canvas, ref);
        let objPx = 0; { const d = px(ref).data; for (let y = 0; y < 296; y++) for (let x = 0; x < ref.width; x++) { const i = (y * ref.width + x) * 4; if (Math.abs(d[i] - 200) + Math.abs(d[i + 1] - 196) + Math.abs(d[i + 2] - 187) > 90) objPx++; } }
        return { view: f.view, scan: f.canvas, reference: ref, overlay: overlay(f.canvas, df), box: df.box, pixels: df.count, objPx };
      });
      const ratio = Math.max(...views.map(v => v.pixels / Math.max(1, v.objPx)));
      return { verdict: ratio > 0.01 ? 'bad' : 'good', ratio, views };
    },
    /* 3 measure   in: analyze output   out: { views:[{ view, pxPerMm, rulerSegments, w, h }], width, depth, height, spread }   mm
       real: a printed marker (QR / ArUco) or a credit card instead of a ruler, plus lens-distortion correction */
    async measure(ctx) {
      await sleep(500);
      const out = ctx.analyze.views.map(v => {
        const rl = findRuler(v.scan);
        if (!rl || !v.box) return { view: v.view, ok: false };
        return { view: v.view, ok: true, pxPerMm: rl.pxPerMm, ruler: rl, wPx: v.box.w, hPx: v.box.h, wMm: v.box.w / rl.pxPerMm, hMm: v.box.h / rl.pxPerMm };
      });
      if (out.some(o => !o.ok)) return { ok: false, views: out };
      const f = out.find(o => o.view === 'front'), s = out.find(o => o.view === 'side');
      return { ok: true, views: out, width: f.wMm, depth: s.wMm, height: (f.hMm + s.hMm) / 2, spread: Math.abs(f.hMm - s.hMm) };
    },
    /* 4 design    in: measure output   out: { pool:[{ id, name, note, cells, dims, mesh, fit }], best }
       real: a library of parametric templates (or generated CAD) ranked by how well they match a 3D reconstruction */
    async design(ctx) {
      const p = PARTS[ctx.part], m = ctx.measure, truth = new Set(norm(p.missing).map(c => key(...c)));
      const pool = p.pool().map((d, i) => {
        const cells = norm(d.cells), dims = [0, 1, 2].map(a => (Math.max(...cells.map(c => c[a])) + 1) * U), mine = new Set(cells.map(c => key(...c)));
        let inter = 0; for (const k of mine) if (truth.has(k)) inter++;
        const iou = inter / (mine.size + truth.size - inter);
        const err = [dims[0] - m.width, dims[1] - m.depth, dims[2] - m.height];
        const worst = Math.max(...err.map(Math.abs));
        const fits = worst <= F.fitToleranceMm && iou >= F.fitShapeMin;
        const issues = [];
        ['width', 'depth', 'height'].forEach((n, a) => { if (Math.abs(err[a]) > F.fitToleranceMm) issues.push(`${n} ${err[a] > 0 ? 'is ' + Math.round(err[a]) + ' mm too big' : 'is ' + Math.round(-err[a]) + ' mm too small'}`); });
        if (iou < F.fitShapeMin) issues.push(`its shape matches only ${Math.round(iou * 100)}% of the break`);
        const mm = mesh(cells), grp = [{ name: d.name, tris: mm.tris }], st = statsOf(grp, mm.studs);
        return { id: 'D' + (i + 1), name: d.name, note: d.note, cells, dims, iou, worst, fits, issues, groups: grp, studs: mm.studs, stats: st };
      });
      const best = pool.filter(d => d.fits).sort((a, b) => a.worst - b.worst)[0] || pool.sort((a, b) => a.worst - b.worst)[0];
      return { pool, best: best.id };
    },
    /* 5 estimate  in: { design, measure, capture, infill }   out: { material, color, area, volume, mass, time, cost lines }   uses formulas.js (real maths) */
    async estimate(ctx) {
      await sleep(250);
      const d = ctx.design, st = d.stats, areaCm2 = st.area / 100;
      const rule = F.materialByArea.find(r => areaCm2 <= r.maxCm2), mat = E.materials[rule.mat];
      const col = nearestColor(ctx.capture.frames[0].canvas) || { color: F.colors[0], avg: [0, 0, 0], runnerUp: F.colors[1] };
      const opt = { infill: ctx.infill != null ? ctx.infill : F.print.infill, layer: F.print.layer };
      const e = E.estimate(st, mat, opt), C = F.cost;
      const filament = e.massG / 1000 * mat.cost * (1 + col.color.surcharge) * (1 + C.waste), machine = e.timeMin / 60 * C.machineRatePerHour, total = filament + machine + C.setupFee;
      return { rule, matKey: rule.mat, mat, color: col.color, colorInfo: col, areaCm2, volCm3: st.vol / 1000, est: e, opt, filament, machine, setup: C.setupFee, total, size: st.size };
    },
    /* 6 approve   in: { user, summary }   out: { by, at, ref }   real: signed in user, stored on a server with an audit trail */
    async approve(ctx) {
      await sleep(250);
      const rec = { by: ctx.user, at: Date.now(), ref: ctx.partNo + '-' + Math.random().toString(36).slice(2, 7).toUpperCase(), part: ctx.partNo, design: ctx.designName, material: ctx.material, color: ctx.color, cost: +ctx.cost.toFixed(2) };
      try { const log = JSON.parse(localStorage.getItem('elis.demoApprovals') || '[]'); log.unshift(rec); localStorage.setItem('elis.demoApprovals', JSON.stringify(log.slice(0, 50))); } catch (e) { /* ignore */ }
      return rec;
    },
    /* 7 print     in: { design, estimate }   out: { job, printer, layers, minutes }   (SIMULATED printer; real: OctoPrint / Moonraker / vendor API through a server) */
    async print(ctx, progress) {
      const m = ctx.estimate.mat, layers = Math.max(1, Math.ceil(ctx.estimate.size[2] / ctx.estimate.opt.layer));
      const steps = [`Exporting the file (${ctx.design.name}.stl)`, 'Slicing into layers', `Heating the nozzle to ${m.nozzle} °C and the bed to ${m.bed} °C`, 'Printing'];
      for (let i = 0; i < 3; i++) { progress && progress({ step: i, text: steps[i] }); await sleep(650); }
      const N = 24;
      for (let i = 1; i <= N; i++) { progress && progress({ step: 3, text: steps[3], pct: i / N, layer: Math.round(i / N * layers), layers }); await sleep(130); }
      return { job: 'JOB-' + Math.random().toString(36).slice(2, 7).toUpperCase(), printer: 'Demo printer (simulated)', layers, minutes: ctx.estimate.est.timeMin };
    },
  };

  E.pipeline = {
    stages: ['capture', 'analyze', 'measure', 'design', 'estimate', 'approve', 'print'],
    impl,                                                  // swap any of these for a real service
    run(stage, ctx, progress) { return E.pipeline.impl[stage](ctx, progress); },
  };
  E.sample = { PARTS, mesh, statsOf, STUD, U, norm };
})(window.ELIS);
