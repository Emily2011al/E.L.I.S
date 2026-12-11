/* E.L.I.S. guided sample: screens. Three parts, each one handled on its own.
   Needs util.js, models.js, viewer.js, formulas.js and sample-engine.js. */
(function (E) {
  'use strict';
  const PARTS = E.sample.PARTS, KEYS = Object.keys(PARTS), pipe = E.pipeline, F = E.formulas;
  const STEPS = [
    { k: 'capture', t: '1 · Scan', tags: [['sim', 'SIMULATED photo']],
      now: 'You choose a photo or a short video of the broken part. In this sample the picture is drawn by the page, with a ruler lying next to the part. The ruler matters: it is the scale for the measuring step.',
      real: 'The camera of a phone or laptop takes the pictures. Every shot has a ruler, a printed marker or a bank card in view. Several angles, or a video from which the sharpest frames are picked.' },
    { k: 'analyze', t: '2 · Good or bad?', tags: [['real', 'REAL pixel comparison']],
      now: 'The scan is compared, pixel by pixel, with a photo of a good part. Where they differ, something is missing or broken. If almost nothing differs, the part is good.',
      real: 'An AI vision model does this comparison. It also lines the photo up with the reference first, because a real camera is never in exactly the same spot, and it can name the damage (crack, missing piece, worn thread).' },
    { k: 'measure', t: '3 · Measure', tags: [['real', 'REAL measuring from pixels']],
      now: 'The ruler is found in each picture by reading its black and white segments. Each black segment is 10 mm, so we know how many pixels make one millimetre. Then the size of the broken area, in pixels, is converted to millimetres.',
      real: 'A printed marker (QR or ArUco) or a credit card is detected instead of a ruler, and the lens distortion of the camera is corrected. Two views give width, depth and height.' },
    { k: 'design', t: '4 · Choose a design', tags: [['real', 'REAL fit rule'], ['sim', 'SIMULATED 3D shape check']],
      now: 'A pool of ready-made replacement designs is compared with the measured break. A design fits when every size is within a small tolerance and its shape matches the break. The best fit is recommended, and you choose.',
      real: 'A library of parametric designs (or CAD generated for the job). The shape check uses a 3D reconstruction from the photos instead of the hidden answer this sample keeps.' },
    { k: 'estimate', t: '5 · Material, colour, cost', tags: [['real', 'REAL formulas']],
      now: 'The surface area of the chosen design picks the material by a fixed rule. The colour is read from the scan and matched to the nearest filament. The cost adds filament, machine time and a set-up fee. All of it is written out below so you can check the maths.',
      real: 'The same formulas, with your real filament prices and printer speed, kept in one settings file so they can be changed without touching the program.' },
    { k: 'approve', t: '6 · Approve', tags: [['real', 'REAL approval record (saved on this computer)']],
      now: 'Nothing is printed until a person checks the design, size, material and cost and approves. The approval is recorded with a name, a time and a reference.',
      real: 'The signed-in user approves, and the record is kept on a server with an audit trail. Some parts could require a second approver.' },
    { k: 'print', t: '7 · Print', tags: [['sim', 'SIMULATED printer'], ['real', 'REAL STL / 3MF files']],
      now: 'The approved file is sent to a printer. Here the printer is pretend, but the files you can download are real and would print on a real machine.',
      real: 'A server sends the file to the printer (OctoPrint, Moonraker or the maker\'s own cloud) and reports progress back. A person checks the printed part against the measurements.' },
  ];
  const S = { cur: null, parts: {}, busy: false };
  const fresh = () => ({ step: 0, done: [], d: {}, source: 'photo', intact: false, choice: null, infill: F.print.infill });
  KEYS.forEach(k => { S.parts[k] = fresh(); });
  const root = () => document.getElementById('demoBody');
  const fmt = (n, d = 1) => Number(n).toFixed(d);
  const money = n => F.cost.currency + Number(n).toFixed(2);
  const userName = () => { try { return sessionStorage.getItem('elis.user') || ''; } catch (e) { return ''; } };

  function viewer(groups, palette, cls) {
    const box = h('div', { class: 'vbox ' + (cls || '') }), cv = h('canvas');
    box.append(cv);
    const v = new E.Viewer(cv); v.palette = palette; v.set(groups); box._v = v;
    return box;
  }
  const tag = (cls, text) => h('span', { class: 'tag ' + cls }, text);
  function status(P) {
    if (P.d.print) return ['Printed ✓', 'ok']; if (P.d.approve) return ['Approved: ready to print', 'go'];
    if (P.d.analyze && P.d.analyze.verdict === 'good') return ['Good part: nothing to replace', 'ok'];
    if (P.d.capture) return ['Step ' + (P.step + 1) + ' of 7', 'go']; return ['Not started', ''];
  }
  function repaired(part, design, hl) {
    const rem = E.sample.mesh(part.remaining), add = E.sample.mesh(design.cells, part.missingMin);
    return [{ name: 'Original part', tris: rem.tris }, { name: 'New part', tris: add.tris }];
  }

  /* ---------- page ---------- */
  function render() {
    const r = root(); if (!r) return;
    r.innerHTML = '';
    r.append(
      h('div', { class: 'panel' },
        h('h2', {}, 'Three broken parts, three separate jobs'),
        h('p', {}, 'Each figure below is its own part, with its own part number, scan, measurements, design, approval and print job. Pick one and walk through the seven steps. Nothing you do on one part changes the others.'),
        h('div', { class: 'tagrow' }, tag('real', 'REAL = the page really calculates it'), tag('demo', 'SIMULATED = pretend, so you can see the idea')),
        h('p', { class: 'mut sm' }, 'The photos are drawn by the page, with a part broken on purpose. The measuring, comparing, formulas and the downloadable files are real.')),
      h('div', { class: 'parts', role: 'list' }, KEYS.map(k => {
        const p = PARTS[k], P = S.parts[k], [st, cls] = status(P);
        return h('button', { class: 'pcard' + (S.cur === k ? ' on' : ''), role: 'listitem', onclick: () => { S.cur = k; render(); } },
          h('span', { class: 'ic', 'aria-hidden': 'true' }, p.icon), h('b', {}, p.name), h('code', {}, p.partNo), h('span', { style: 'font-size:.82rem;color:var(--mut)' }, p.broken), h('span', { class: 'st ' + cls }, st));
      })));
    if (S.cur) r.append(workspace(S.cur));
    r.append(realMap());
  }

  function workspace(k) {
    const part = PARTS[k], P = S.parts[k], st = STEPS[P.step];
    const wrap = h('div', { class: 'panel', id: 'demoWork' });
    wrap.append(h('div', { class: 'row', style: 'justify-content:space-between' },
      h('h2', { style: 'margin:0' }, part.icon + ' ' + part.name + ' ', h('code', { style: 'font-size:.8rem;color:var(--mut)' }, part.partNo)),
      h('button', { class: 'btn ghost sm', onclick: () => { if (confirm('Start this part again from step 1? Other parts are not affected.')) { S.parts[k] = fresh(); render(); } } }, 'Start this part again')));
    const stepper = h('div', { class: 'stepper', role: 'tablist' }, STEPS.map((s, i) => {
      const reach = i === 0 || P.done[i - 1];
      return h('button', { role: 'tab', class: (P.step === i ? 'on ' : '') + (P.done[i] ? 'ok' : ''), disabled: !reach, onclick: () => { P.step = i; render(); } }, s.t);
    }));
    wrap.append(stepper, h('div', { class: 'tagrow' }, st.tags.map(t => tag(t[0] === 'real' ? 'real' : 'demo', t[1]))),
      h('div', { class: 'learn' }, h('div', { class: 'now' }, h('h4', {}, 'What happens here'), st.now), h('div', { class: 'real' }, h('h4', {}, 'In the real app'), st.real)));
    const body = h('div', { id: 'stepBody' }); wrap.append(body);
    ({ capture: sCapture, analyze: sAnalyze, measure: sMeasure, design: sDesign, estimate: sEstimate, approve: sApprove, print: sPrint })[st.k](part, P, body);
    const nextOk = P.done[P.step] && !(P.step === 1 && P.d.analyze && P.d.analyze.verdict === 'good');
    wrap.append(h('div', { class: 'navrow' },
      h('button', { class: 'btn ghost', disabled: P.step === 0, onclick: () => { P.step--; render(); } }, '← Back'),
      P.step < 6 ? h('button', { class: 'btn', disabled: !nextOk, onclick: () => { P.step++; render(); }, title: nextOk ? '' : 'Finish this step first' }, 'Next step →') : ''));
    return wrap;
  }
  const refresh = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  const busyBtn = (b, on) => { b.disabled = on; };

  /* ---------- 1 scan ---------- */
  function sCapture(part, P, body) {
    const src = h('div', { class: 'row' },
      ['photo', 'video'].map(s => h('button', { class: 'btn ' + (P.source === s ? '' : 'ghost'), onclick: () => { P.source = s; refresh(); } }, s === 'photo' ? '📷 Photo' : '🎥 Video')),
      h('label', { style: 'display:flex;gap:.4rem;align-items:center;flex:0 0 auto' }, h('input', { type: 'checkbox', checked: P.intact, style: 'width:auto', onchange: e => { P.intact = e.target.checked; P.d = {}; P.done = []; P.choice = null; refresh(); } }), 'Pretend this part is NOT broken (to see a good result)'));
    body.append(src);
    const area = h('div', { id: 'capArea' });
    const go = h('button', { class: 'btn or' }, P.source === 'photo' ? 'Take the sample photo' : 'Record the sample video');
    go.onclick = async () => {
      busyBtn(go, true);
      if (P.source === 'video') {
        area.innerHTML = ''; const cells = P.intact ? part.cells : part.remaining, vb = viewer([{ name: 'part', tris: E.sample.mesh(cells).tris }], [part.color]);
        const rec = h('span', { class: 'rec' }, '● REC 0:00'); vb.append(rec); area.append(h('div', { class: 'pics' }, h('figure', {}, vb, h('figcaption', {}, 'Moving the camera around the part…'))));
        for (let i = 1; i <= 3; i++) { await new Promise(r => setTimeout(r, 800)); rec.textContent = '● REC 0:0' + i; }
        rec.remove(); vb._v.auto = false;
        area.append(h('p', { class: 'mut sm' }, 'Picking the two sharpest frames from the video…'));
      }
      P.d = { capture: await pipe.run('capture', { part: part.key, intact: P.intact, source: P.source }) }; P.done = [true]; P.choice = null;
      refresh(); toast(P.source === 'video' ? 'Two frames picked from the video.' : 'Photo taken.');
    };
    body.append(h('div', { class: 'row' }, go), area);
    if (P.d.capture) body.append(h('div', { class: 'pics' }, P.d.capture.frames.map(f => h('figure', {}, f.canvas, h('figcaption', {}, (f.view === 'front' ? 'Front view' : 'Side view') + ' · ruler beside the part (each black block = 10 mm)')))), h('div', { class: 'okbox' }, `${P.d.capture.intact ? 'An intact' : 'A broken'} ${part.name.toLowerCase()} was captured from two angles. Click “Next step”.`));
  }

  /* ---------- 2 analyze ---------- */
  function sAnalyze(part, P, body) {
    const run = h('button', { class: 'btn or' }, P.d.analyze ? 'Run the analysis again' : 'Analyze the part');
    const list = h('ul', { class: 'stages' });
    run.onclick = async () => {
      busyBtn(run, true); list.innerHTML = '';
      const res = await pipe.run('analyze', { part: part.key, capture: P.d.capture }, (i, text) => {
        [...list.children].forEach(li => { li.className = 'done'; }); list.append(h('li', { class: 'cur' }, text));
      });
      P.d.analyze = res; P.done[1] = true; P.d.measure = null; P.done[2] = false; P.choice = null; refresh();
    };
    body.append(h('div', { class: 'row' }, run), list);
    const a = P.d.analyze; if (!a) return;
    const pct = (a.ratio * 100);
    body.append(h('p', {}, h('span', { class: 'verdict ' + a.verdict }, a.verdict === 'bad' ? '✖ BAD: a piece is missing' : '✔ GOOD: nothing is missing'), ` ${fmt(pct, 1)}% of the part's pixels differ from the good photo.`));
    body.append(h('div', { class: 'pics' }, a.views.flatMap(v => [
      h('figure', {}, v.reference, h('figcaption', {}, (v.view === 'front' ? 'Front' : 'Side') + ': photo of a good part')),
      h('figure', {}, v.overlay, h('figcaption', {}, (v.view === 'front' ? 'Front' : 'Side') + ': scan, differences in pink')),
    ])));
    body.append(a.verdict === 'bad' ? h('div', { class: 'okbox' }, 'The part is bad, so the next steps work out how to replace what is missing. Click “Next step”.')
      : h('div', { class: 'warnbox' }, 'This part is good, so there is nothing to replace and the job ends here. To see the full process, go back to step 1, untick “Pretend this part is NOT broken” and scan again.'));
  }

  /* ---------- 3 measure ---------- */
  function sMeasure(part, P, body) {
    const run = h('button', { class: 'btn or' }, P.d.measure ? 'Measure again' : 'Measure the missing piece');
    run.onclick = async () => { busyBtn(run, true); P.d.measure = await pipe.run('measure', { part: part.key, analyze: P.d.analyze }); P.done[2] = !!P.d.measure.ok; P.d.design = null; P.done[3] = false; P.choice = null; refresh(); };
    body.append(h('div', { class: 'row' }, run));
    const m = P.d.measure; if (!m) return;
    if (!m.ok) { body.append(h('div', { class: 'warnbox' }, 'The ruler or the break could not be found in a picture. Take the photo again with the ruler fully in view.')); return; }
    const figs = m.views.map(v => {
      const src = P.d.analyze.views.find(x => x.view === v.view), cv = document.createElement('canvas'); cv.width = src.overlay.width; cv.height = src.overlay.height;
      const g = cv.getContext('2d'); g.drawImage(src.overlay, 0, 0);
      g.strokeStyle = '#40E0D0'; g.lineWidth = 3; g.beginPath(); g.moveTo(v.ruler.x0, v.ruler.y - 14); g.lineTo(v.ruler.x1, v.ruler.y - 14); g.stroke();
      g.fillStyle = '#40E0D0'; g.font = 'bold 13px sans-serif'; g.fillText(`ruler found: ${fmt(v.pxPerMm, 2)} px per mm`, v.ruler.x0, v.ruler.y - 20);
      const b = src.box; g.fillStyle = '#FFF1A6'; g.fillText(`${fmt(v.wMm, 1)} mm`, b.x0, b.y0 - 8); g.save(); g.translate(b.x1 + 16, b.y0 + b.h / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(`${fmt(v.hMm, 1)} mm`, 0, 0); g.restore();
      return h('figure', {}, cv, h('figcaption', {}, (v.view === 'front' ? 'Front' : 'Side') + ' view with the scale and the break measured'));
    });
    body.append(h('div', { class: 'pics' }, figs));
    const snap = x => Math.round(x / E.sample.U) * E.sample.U;
    body.append(h('table', { class: 'dtable' }, h('tr', {}, ['Size of the missing piece', 'Measured', 'How it was worked out'].map(t => h('th', {}, t))),
      h('tr', {}, h('td', {}, 'Width'), h('td', {}, h('b', {}, fmt(m.width, 1) + ' mm')), h('td', {}, `front view: ${m.views[0].wPx} px ÷ ${fmt(m.views[0].pxPerMm, 2)} px/mm`)),
      h('tr', {}, h('td', {}, 'Depth'), h('td', {}, h('b', {}, fmt(m.depth, 1) + ' mm')), h('td', {}, `side view: ${m.views[1].wPx} px ÷ ${fmt(m.views[1].pxPerMm, 2)} px/mm`)),
      h('tr', {}, h('td', {}, 'Height'), h('td', {}, h('b', {}, fmt(m.height, 1) + ' mm')), h('td', {}, `average of the two views (they differ by ${fmt(m.spread, 1)} mm)`))),
      h('p', { class: 'mut sm' }, `These parts are built from 8 mm bricks, so the sizes round to ${snap(m.width)} × ${snap(m.depth)} × ${snap(m.height)} mm. The two cameras sit at different distances, which is why each picture has its own scale.`),
      h('div', { class: 'okbox' }, 'Measured. Click “Next step” to choose a design.'));
  }

  /* ---------- 4 design ---------- */
  async function ensureDesign(part, P) { if (!P.d.design) P.d.design = await pipe.run('design', { part: part.key, measure: P.d.measure }); return P.d.design; }
  function sDesign(part, P, body) {
    const slot = h('div'); body.append(slot);
    ensureDesign(part, P).then(D => {
      if (!P.choice) { /* nothing chosen yet */ }
      const m = P.d.measure;
      slot.append(h('p', {}, `Break to fill: ${fmt(m.width, 0)} × ${fmt(m.depth, 0)} × ${fmt(m.height, 0)} mm. Tap a design to choose it.`),
        h('div', { class: 'pool', role: 'radiogroup' }, D.pool.map(d => {
          const card = h('button', { class: 'dcard' + (P.choice === d.id ? ' on' : ''), role: 'radio', 'aria-checked': String(P.choice === d.id), onclick: () => { P.choice = d.id; P.done[3] = d.fits; P.d.estimate = null; P.done[4] = false; P.d.approve = null; P.done[5] = false; refresh(); } },
            viewer(d.groups, [part.color]),
            h('b', {}, d.name, d.id === D.best ? h('span', { class: 'tag real', style: 'margin-left:.4rem' }, 'recommended') : ''),
            h('small', {}, `${d.dims.join(' × ')} mm · ${fmt(d.stats.area / 100, 1)} cm²`),
            h('span', { class: 'fit ' + (d.fits ? 'y' : 'n') }, d.fits ? '✔ fits the break' : '✖ does not fit'),
            h('small', {}, d.fits ? d.note : 'Because ' + d.issues.join(' and ') + '.'));
          return card;
        })));
      const sel = D.pool.find(d => d.id === P.choice);
      if (sel) {
        slot.append(sel.fits ? h('div', { class: 'okbox' }, `“${sel.name}” fits the break (largest size difference ${fmt(sel.worst, 1)} mm, shape match ${Math.round(sel.iou * 100)}%). Preview of the repaired part below. Click “Next step”.`)
          : h('div', { class: 'warnbox' }, `“${sel.name}” would not fit: ${sel.issues.join(' and ')}. Choose another design to continue.`));
        const pv = viewer(repaired(part, sel), [part.color, '#40E0D0']);
        slot.append(h('div', { class: 'pics' }, h('figure', {}, pv, h('figcaption', {}, 'Preview: the new part in turquoise, in place. Drag to turn it.'))));
      }
    });
  }

  /* ---------- 5 estimate ---------- */
  function sEstimate(part, P, body) {
    const D = P.d.design, sel = D.pool.find(d => d.id === P.choice), slot = h('div'); body.append(slot);
    P.done[4] = true;                       // the estimate is instant and always succeeds once a design that fits is chosen
    const run = async () => {
      const e = await pipe.run('estimate', { design: sel, capture: P.d.capture, infill: P.infill }); P.d.estimate = e;
      slot.innerHTML = '';
      const m = e.mat, est = e.est, C = F.cost;
      slot.append(
        h('div', { class: 'tiles' },
          h('div', { class: 'tile' }, h('small', {}, 'Material'), h('b', {}, m.name), h('span', {}, `by area: ${fmt(e.areaCm2, 1)} cm²`)),
          h('div', { class: 'tile' }, h('small', {}, 'Colour'), h('b', {}, h('span', { class: 'swatch', style: 'display:inline-block;background:' + e.color.hex }), e.color.name), h('span', {}, 'read from the scan')),
          h('div', { class: 'tile' }, h('small', {}, 'Estimated cost'), h('b', {}, money(e.total)), h('span', {}, `${fmt(est.massG, 1)} g · ${fmt(est.timeMin, 0)} min`))),
        h('div', { class: 'row' }, h('label', {}, `Infill (how solid the inside is): ${P.infill}%`, h('input', { type: 'range', min: 10, max: 100, step: 5, value: P.infill, oninput: ev => { P.infill = +ev.target.value; ev.target.previousSibling.textContent = `Infill (how solid the inside is): ${P.infill}%`; }, onchange: () => { P.d.approve = null; P.done[5] = false; run(); } }))),
        h('h3', {}, 'How it was worked out'),
        h('p', { class: 'sm' }, h('b', {}, 'Rule 1, material from area. '), `The new part has ${fmt(e.areaCm2, 1)} cm² of surface. The rule table says: ${F.materialByArea.map(r => (r.maxCm2 === Infinity ? 'bigger' : 'up to ' + r.maxCm2 + ' cm²') + ' → ' + r.mat).join(', ')}.`),
        h('div', { class: 'formula' }, `${fmt(e.areaCm2, 1)} cm²  →  ${e.rule.mat}   (${e.rule.why})`),
        h('p', { class: 'sm' }, h('b', {}, 'Rule 2, colour. '), `Average colour of the lit faces in the scan is RGB(${e.colorInfo.avg.join(', ')}). The nearest filament is ${e.color.name}; the next nearest is ${e.colorInfo.runnerUp.name}.`),
        h('p', { class: 'sm' }, h('b', {}, 'Rule 3, cost. '), 'Filament + machine time + set-up.'),
        h('div', { class: 'formula' }, `mass     = ${fmt(e.volCm3, 2)} cm³ → ${fmt(est.filledCm3, 2)} cm³ printed at ${e.opt.infill}% infill × ${m.dens} g/cm³ = ${fmt(est.massG, 1)} g`),
        h('div', { class: 'formula' }, `filament = ${fmt(est.massG, 1)} g ÷ 1000 × ${money(m.cost)}/kg × (1 + ${e.color.surcharge} colour) × (1 + ${C.waste} waste) = ${money(e.filament)}`),
        h('div', { class: 'formula' }, `machine  = ${fmt(est.timeMin, 0)} min ÷ 60 × ${money(C.machineRatePerHour)}/h = ${money(e.machine)}`),
        h('div', { class: 'formula' }, `set-up   = ${money(e.setup)}`),
        h('div', { class: 'formula' }, `TOTAL    = ${money(e.filament)} + ${money(e.machine)} + ${money(e.setup)} = ${money(e.total)}`),
        h('p', { class: 'mut sm' }, 'Prices are example values from formulas.js, not real quotes.'),
        h('div', { class: 'okbox' }, 'Material, colour and cost are set. Click “Next step”.'));
    };
    run();
  }

  /* ---------- 6 approve ---------- */
  function sApprove(part, P, body) {
    const e = P.d.estimate, sel = P.d.design.pool.find(d => d.id === P.choice);
    body.append(h('table', { class: 'dtable' },
      [['Part', `${part.name} (${part.partNo})`], ['Replacement design', sel.name], ['Size', sel.dims.join(' × ') + ' mm'], ['Material', e.mat.name], ['Colour', e.color.name], ['Estimated cost', money(e.total)], ['Print time', fmt(e.est.timeMin, 0) + ' min']].map(([a, b]) => h('tr', {}, h('th', {}, a), h('td', {}, b)))));
    if (P.d.approve) {
      const a = P.d.approve;
      body.append(h('div', { class: 'stamp' }, 'APPROVED'), h('p', {}, `Approved by ${a.by} on ${new Date(a.at).toLocaleString()}. Reference ${a.ref}.`), h('div', { class: 'okbox' }, 'Approval recorded on this computer. Click “Next step” to print.'));
      return;
    }
    const chk = h('input', { type: 'checkbox', id: 'apChk', style: 'width:auto' }), name = h('input', { type: 'text', value: userName(), placeholder: 'Your name', 'aria-label': 'Your name' });
    const btn = h('button', { class: 'btn or', disabled: true }, 'Approve this part');
    const upd = () => { btn.disabled = !(chk.checked && name.value.trim()); };
    chk.onchange = upd; name.oninput = upd; upd();
    btn.onclick = async () => {
      busyBtn(btn, true);
      P.d.approve = await pipe.run('approve', { user: name.value.trim(), partNo: part.partNo, designName: sel.name, material: e.mat.name, color: e.color.name, cost: e.total }); P.done[5] = true; refresh();
    };
    body.append(h('label', { style: 'display:flex;gap:.5rem;align-items:flex-start;margin:.7rem 0' }, chk, 'I have checked the design, the size, the material and the cost, and I approve printing this part.'), h('div', { class: 'row' }, h('label', {}, 'Approved by', name), btn),
      h('p', { class: 'mut sm' }, 'The system never prints a part on its own: this step is where a person decides.'));
  }

  /* ---------- 7 print ---------- */
  function sPrint(part, P, body) {
    const e = P.d.estimate, sel = P.d.design.pool.find(d => d.id === P.choice);
    const slot = h('div'); body.append(slot);
    if (P.d.print) { printed(part, P, slot, e, sel); return; }
    const printer = h('select', { 'aria-label': 'Printer' }, h('option', {}, 'Demo printer (simulated)'));
    const go = h('button', { class: 'btn or' }, '🖨 Send to the printer'), list = h('ul', { class: 'stages' }), bar = h('div', { class: 'bar' }, h('i')), info = h('p', { class: 'mut sm' });
    go.onclick = async () => {
      busyBtn(go, true);
      const res = await pipe.run('print', { design: sel, estimate: e }, pr => {
        if (pr.step < 3) { [...list.children].forEach(li => { li.className = 'done'; }); list.append(h('li', { class: 'cur' }, pr.text)); }
        else { if (!list.querySelector('.p')) { [...list.children].forEach(li => { li.className = 'done'; }); list.append(h('li', { class: 'cur p' }, pr.text)); } bar.firstChild.style.width = Math.round(pr.pct * 100) + '%'; info.textContent = `Layer ${pr.layer} of ${pr.layers}`; }
      });
      P.d.print = res; P.done[6] = true; refresh(); toast(`${part.name}: print complete (simulated).`);
    };
    slot.append(h('p', {}, `Sending “${sel.name}” in ${e.color.name} ${e.mat.name} for ${part.partNo}.`), h('div', { class: 'row' }, h('label', {}, 'Printer', printer), go), list, bar, info);
  }
  function printed(part, P, slot, e, sel) {
    const j = P.d.print, groups = repaired(part, sel), gold = [part.color, e.color.hex];
    const v = viewer(groups, gold), hl = h('input', { type: 'checkbox', style: 'width:auto', onchange: ev => { v._v.palette = ev.target.checked ? ['#5b6b70', '#40E0D0'] : gold; } });
    const file = sel.groups, nm = `${part.partNo}-${sel.name.replace(/[^a-z0-9]+/gi, '-')}`;
    slot.append(h('div', { class: 'stamp' }, 'PRINT COMPLETE (simulated)'), h('p', {}, `${j.job} on ${j.printer}: ${j.layers} layers, about ${fmt(j.minutes, 0)} minutes.`),
      h('div', { class: 'pics' }, h('figure', {}, v, h('figcaption', {}, h('label', { style: 'display:inline-flex;gap:.4rem;align-items:center' }, hl, 'Highlight the new part')))),
      h('p', { class: 'sm' }, 'The part is whole again. These files are real and would print on a real printer:'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => download(nm + '.stl', E.toSTL(file, nm), 'model/stl') }, '⬇ STL file'),
        h('button', { class: 'btn pk', onclick: () => download(nm + '.3mf', E.to3MF(file, nm)) }, '⬇ 3MF file'),
        h('button', { class: 'btn ghost', onclick: () => download(part.partNo + '-job.json', JSON.stringify(record(part, P), null, 2), 'application/json') }, '⬇ Job record (JSON)')));
    const next = KEYS.find(k => !S.parts[k].d.print && k !== part.key);
    slot.append(next ? h('div', { class: 'row' }, h('button', { class: 'btn or', onclick: () => { S.cur = next; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, `Next part: ${PARTS[next].name} →`)) : h('div', { class: 'okbox' }, 'All three parts are done. Each one went through its own seven steps.'));
  }
  function record(part, P) {
    const m = P.d.measure, e = P.d.estimate, sel = P.d.design.pool.find(d => d.id === P.choice);
    return { part: part.partNo, name: part.name, simulated: ['photos', 'printer'], verdict: P.d.analyze.verdict,
      measured_mm: { width: +m.width.toFixed(1), depth: +m.depth.toFixed(1), height: +m.height.toFixed(1) }, scale_px_per_mm: m.views.map(v => +v.pxPerMm.toFixed(3)),
      design: { name: sel.name, size_mm: sel.dims, area_cm2: +e.areaCm2.toFixed(2), volume_cm3: +e.volCm3.toFixed(3) },
      material: e.mat.name, color: e.color.name, infill_percent: e.opt.infill, mass_g: +e.est.massG.toFixed(2), minutes: Math.round(e.est.timeMin),
      cost: { filament: +e.filament.toFixed(2), machine: +e.machine.toFixed(2), setup: e.setup, total: +e.total.toFixed(2), currency: F.cost.currency },
      approval: P.d.approve, print: P.d.print, formulas: F.version };
  }

  /* ---------- how this becomes real ---------- */
  function realMap() {
    const rows = [
      ['1 Scan', 'Picture drawn by the page', 'Real camera (phone or laptop) with a ruler or marker in view'],
      ['2 Good or bad', 'Pixel difference against a good photo (real maths)', 'AI vision model, with alignment, that names the damage'],
      ['3 Measure', 'Ruler found by reading pixels, then pixels ÷ px per mm (real maths)', 'Marker detection, lens correction, 3D reconstruction from the angles'],
      ['4 Design', 'Fixed pool of designs, real fit rule', 'Library of parametric designs, or CAD generated for the job'],
      ['5 Material, colour, cost', 'Formulas in formulas.js (real maths)', 'The same formulas with real prices and printer data'],
      ['6 Approve', 'Saved on this computer', 'Signed-in user, saved on a server with an audit trail'],
      ['7 Print', 'Pretend printer; STL and 3MF files are real', 'Server sends the file to the printer and reports progress'],
    ];
    return h('details', { class: 'panel real-map' }, h('summary', {}, 'How this sample becomes the real thing'),
      h('p', { class: 'sm' }, 'The seven stages run through one list, ', h('code', {}, 'ELIS.pipeline.impl'), ', in js/sample-engine.js. To make a stage real, replace its function with one that calls a real service and returns the same kind of result. The screens do not change. The formulas live in ', h('code', {}, 'js/formulas.js'), '.'),
      h('table', { class: 'dtable' }, h('tr', {}, ['Step', 'In this sample', 'In the real app'].map(t => h('th', {}, t))), rows.map(r => h('tr', {}, r.map(c => h('td', {}, c))))));
  }

  E.demo = { render, state: S };
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.querySelector('[data-view=demo]'); if (b) b.addEventListener('click', () => setTimeout(render, 0));
  });
})(window.ELIS);
