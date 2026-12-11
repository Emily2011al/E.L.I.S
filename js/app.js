/* E.L.I.S. application logic (local prototype). Plain script, no build step. */
(function () {
  'use strict';
  const E = window.ELIS;

  const GUIDE = ['Front', 'Back', 'Left side', 'Right side', 'Top', 'Bottom', 'Close-up of the break', 'Reference scale in frame (card, coin or ruler)'];
  const BED = [220, 220, 250];                                      // assumed printer build volume, mm
  const MODEL_KEYS = Object.keys(E.models);

  const S = {
    step: 'scan',
    images: [], guide: GUIDE.map(() => false), gi: 0, scanNotified: false,
    object: { name: '', brand: '', modelNo: '', fn: '', category: 'knob' },
    mImg: null, mMode: null, mPts: [], lines: {},
    design: { model: 'knob', variant: 'A', params: {}, clear: 0.2 },
    mat: { load: 'light', temp: 'lt50', uv: 'no', flex: 'no', choice: 'PETG', auto: true, infill: 25, layer: 0.2 },
    appr: { status: 'none', approver: '', note: '', log: [] },
    rev: 0, jobId: null, thumb: '', sim: null,
  };
  let cache = null;

  /* ---------------------------------------------------------------- core model ---------- */
  function defaults(key) { const p = {}; E.models[key].params.forEach(q => { p[q.k] = q.def; }); return p; }
  S.design.params = defaults('knob');

  function compute() {
    const key = JSON.stringify([S.design, S.mat]);
    if (cache && cache.key === key) return cache.v;
    const m = E.models[S.design.model];
    let p = { ...S.design.params };
    if (S.design.variant === 'B') p = m.reinforce(p);
    const c = S.design.clear, pc = { ...p };
    m.params.forEach(q => { if (q.mate === 'hole') pc[q.k] = p[q.k] + c; if (q.mate === 'shaft') pc[q.k] = p[q.k] - c; });
    const groups = E.layout(m.build(pc), S.design.variant);
    const st = E.stats(groups), mat = E.materials[S.mat.choice];
    const est = E.estimate(st, mat, { infill: +S.mat.infill, layer: +S.mat.layer });
    const checks = [...m.checks(pc, mat)];
    if (S.design.variant === 'C') checks.push({ sev: 'info', text: `Printed as ${groups.length} separate portions laid flat on the bed; join them with plastic welding or adhesive. The joints are the weakest points.` });
    if (st.size[0] > BED[0] || st.size[1] > BED[1] || st.size[2] > BED[2]) checks.push({ sev: 'bad', text: `Part is ${st.size.map(x => x.toFixed(0)).join(' × ')} mm: larger than an assumed ${BED.join(' × ')} mm printer. Use design C (portions).` });
    const v = { m, p, pc, groups, st, mat, est, checks, strength: m.strength(pc, mat) };
    cache = { key, v };
    return v;
  }

  function logA(text) { S.appr.log.unshift({ ts: Date.now(), text }); }

  function touch(why) {
    S.rev++; cache = null;
    if (S.appr.status === 'approved') {
      S.appr.status = 'none';
      logA('Approval cancelled: ' + (why || 'the design changed'));
      toast('Approval cancelled because the design changed. It needs a new approval before printing.', 'warn');
    }
    renderCurrent();
  }

  const num = (v, d = 1) => (+v).toFixed(d);
  const fmtNum = v => v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const money = v => '$' + v.toFixed(2);
  const when = ts => new Date(ts).toLocaleString();

  function notify(title, body) {
    toast(`${title}: ${body}`);
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body }); } catch (e) { /* ignore */ }
  }

  /* ---------------------------------------------------------------- navigation ---------- */
  function go(step) {
    S.step = step;
    $$('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + step));
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === step));
    renderCurrent();
    window.scrollTo({ top: 0 });
  }
  function renderCurrent() {
    ({ scan: renderScan, analyze: renderAnalyze, measure: renderMeasure, design: renderDesign, material: renderMaterial, approve: renderApprove, print: renderPrint, history: renderHistory }[S.step] || (() => { }))();
  }

  /* ---------------------------------------------------------------- 1 scan ---------- */
  let stream = null;
  const video = $('#camVideo');

  function renderGuide() {
    const ol = $('#guide'); ol.innerHTML = '';
    GUIDE.forEach((g, i) => ol.append(h('li', { class: (S.guide[i] ? 'done ' : '') + (i === S.gi ? 'cur' : ''), onclick: () => { S.gi = i; renderGuide(); } }, g)));
    $('#guideCount').textContent = `${S.guide.filter(Boolean).length} / ${GUIDE.length}`;
  }
  function thumbs(box, list, opts = {}) {
    box.innerHTML = '';
    if (!list.length) { box.append(h('p', { class: 'empty' }, 'Nothing yet.')); return; }
    list.forEach(im => box.append(h('figure', { class: 'thumb' + (opts.sel === im.id ? ' sel' : ''), style: 'margin:0' },
      h('img', { src: im.url, alt: im.label, onclick: opts.pick ? () => opts.pick(im) : null }),
      h('figcaption', {}, im.label),
      opts.del === false ? null : h('button', { class: 'x', title: 'Remove', 'aria-label': 'Remove ' + im.label, onclick: () => { S.images = S.images.filter(x => x.id !== im.id); renderScan(); } }, '×'))));
  }
  function renderScan() {
    renderGuide();
    const scans = S.images.filter(i => i.kind === 'scan');
    thumbs($('#caps'), scans); $('#capCount').textContent = scans.length;
    thumbs($('#goods'), S.images.filter(i => i.kind === 'good'));
    thumbs($('#bads'), S.images.filter(i => i.kind === 'bad'));
  }
  function addImage(kind, label, url) {
    const im = { id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind, label, url };
    S.images.push(im);
    if (kind === 'scan') {
      S.guide[S.gi] = true;
      const nx = S.guide.findIndex(x => !x); if (nx >= 0) S.gi = nx;
      if (S.guide.every(Boolean) && !S.scanNotified) { S.scanNotified = true; notify('E.L.I.S.', 'Scanning is complete: all 8 steps are captured.'); }
      if (!S.mImg) S.mImg = im.id;
    }
    renderScan();
    return im;
  }
  async function fileToUrl(file) {
    const bmp = await createImageBitmap(file);
    const sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  }
  async function videoFrames(file, n = 8) {
    const u = URL.createObjectURL(file), v = h('video'); v.muted = true; v.playsInline = true; v.src = u;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('video')); });
    if (!isFinite(v.duration) || !v.videoWidth) throw new Error('video');
    const out = [];
    for (let i = 1; i <= n; i++) {
      await new Promise(r => { v.onseeked = r; v.currentTime = v.duration * i / (n + 1); });
      const sc = Math.min(1, 2000 / Math.max(v.videoWidth, v.videoHeight)), c = h('canvas');
      c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', 0.9));
    }
    URL.revokeObjectURL(u);
    return out;
  }
  async function handleFiles(files, kind) {
    for (const f of files) {
      try {
        if (f.type.startsWith('video/')) {
          toast('Cutting the video into 8 frames…');
          const fr = await videoFrames(f);
          fr.forEach((u, i) => addImage(kind, `${f.name} · frame ${i + 1}`, u));
        } else addImage(kind, f.name, await fileToUrl(f));
      } catch (e) {
        toast(`Could not read "${f.name}". iPhone HEIC pictures are not readable by most browsers: on the iPhone choose Settings > Camera > Formats > Most Compatible, or send the picture as JPEG.`, 'bad', 9000);
      }
    }
  }
  async function listCams() {
    try {
      const sel = $('#camSel'), cur = sel.value, devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      sel.innerHTML = '<option value="">Default (rear camera / first available)</option>';
      devs.forEach((d, i) => sel.append(h('option', { value: d.deviceId }, d.label || 'Camera ' + (i + 1))));
      sel.value = cur;
    } catch (e) { /* ignore */ }
  }
  async function camStart() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast(window.isSecureContext === false
        ? 'Browsers only allow the live camera on a secure https:// page, and this page is on http:// for now. On a phone or tablet tap "Take photo with camera app" instead; on a laptop use Upload.'
        : 'This browser does not allow the live camera. Tap "Take photo with camera app" or use Upload.', 'bad', 10000);
      return;
    }
    camStop();
    const id = $('#camSel').value, hi = $('#camRes').value === '4k';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : { facingMode: 'environment' }), width: { ideal: hi ? 3840 : 1920 }, height: { ideal: hi ? 2160 : 1080 } } });
      video.srcObject = stream; await video.play();
      const s = stream.getVideoTracks()[0].getSettings();
      $('#camStatus').textContent = `${s.width || '?'} × ${s.height || '?'} live`;
      $('#camShot').disabled = false; $('#camStop').disabled = false;
      listCams();
    } catch (e) {
      toast(`Camera could not start (${e.name}). Check the browser permission, that no other app is using the camera, or use Upload.`, 'bad', 8000);
    }
  }
  function camStop() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; video.srcObject = null;
    $('#camStatus').textContent = 'Camera off'; $('#camShot').disabled = true; $('#camStop').disabled = true;
  }
  function camShot() {
    if (!video.videoWidth) return;
    const c = h('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    addImage('scan', GUIDE[S.gi], c.toDataURL('image/jpeg', 0.92));
  }
  function demoPhoto() {
    const c = h('canvas'); c.width = 1200; c.height = 800;
    const x = c.getContext('2d'), k = 8;                         // 8 px per mm
    const g = x.createLinearGradient(0, 0, 1200, 800); g.addColorStop(0, '#6b5a48'); g.addColorStop(1, '#3d3226');
    x.fillStyle = g; x.fillRect(0, 0, 1200, 800);
    x.fillStyle = '#e9e9f0'; x.beginPath(); x.roundRect(60, 330, 85.6 * k, 53.98 * k, 28); x.fill();
    x.fillStyle = '#334'; x.font = '600 28px sans-serif'; x.fillText('REFERENCE CARD  85.6 × 53.98 mm', 92, 560);
    const cx = 890, cy = 300;
    x.fillStyle = '#9ea4ad'; x.beginPath(); x.arc(cx, cy, 19 * k, 0, 7); x.fill();                     // cap (diameter 38 mm)
    x.fillStyle = '#c3c8d0'; x.beginPath(); x.arc(cx, cy, 16 * k, 0, 7); x.fill();                     // body (diameter 32 mm)
    x.fillStyle = '#20252b'; x.beginPath(); x.arc(cx, cy, 3 * k, 0, 7); x.fill();                      // bore (6 mm)
    x.fillStyle = '#4a3c2e'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, 19 * k + 4, -0.35, 0.55); x.closePath(); x.fill();   // broken-off wedge
    x.fillStyle = '#fff'; x.font = '600 24px sans-serif'; x.fillText('DEMO IMAGE: scale is 8 px per mm', 60, 60);
    x.font = '20px sans-serif'; x.fillText('Knob body = 32 mm. Click the card ends to set the scale, then measure the knob.', 60, 96);
    addImage('scan', 'Demo photo', c.toDataURL('image/jpeg', 0.92));
  }

  /* ---------------------------------------------------------------- 2 analyze ---------- */
  let analysis = null;
  function renderAnalyze() {
    $('#aiName').textContent = 'Adapter: ' + E.ai.name;
    if (!analysis) { const ul = $('#aStages'); ul.innerHTML = ''; E.AI_STAGES.forEach(s => ul.append(h('li', {}, s))); }
  }
  async function runAnalysis() {
    const btn = $('#runAnalysis'); btn.disabled = true; $('#aResult').innerHTML = '';
    const lis = $$('#aStages li');
    lis.forEach(li => li.className = '');
    const pick = k => S.images.filter(i => i.kind === k);
    try {
      analysis = await E.ai.analyze({ scans: pick('scan'), goods: pick('good'), bads: pick('bad'), object: S.object }, i => {
        lis.forEach((li, j) => li.className = j < i ? 'done' : j === i ? 'run' : '');
      });
      lis.forEach(li => li.className = 'done');
      setModel(analysis.missing.category, true);
      const r = analysis;
      $('#aResult').append(
        h('h3', {}, 'Result ', h('span', { class: 'tag demo' }, r.simulated ? 'simulated' : 'AI')),
        h('table', {}, ...[['Brand', r.brand], ['Model', r.model], ['Intended function', r.fn], ['Missing component', r.missing.component], ['Why', r.missing.reason]].map(([a, b]) => h('tr', {}, h('th', {}, a), h('td', {}, b)))),
        h('ul', { class: 'list', style: 'margin-top:.6rem' }, ...r.notes.map(n => h('li', { class: 'info' }, n))),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => go('measure') }, 'Next: measure the missing piece →'), h('button', { class: 'btn ghost', onclick: () => go('design') }, 'Skip to design')));
      notify('E.L.I.S.', 'Analysis finished (simulated).');
    } finally { btn.disabled = false; }
  }

  /* ---------------------------------------------------------------- 3 measure ---------- */
  const imgCache = {};
  const mc = $('#mCanvas'), mx = mc.getContext('2d');
  const scaleOf = id => { const l = (S.lines[id] || []).find(x => x.kind === 'scale'); return l ? Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / l.mm : null; };
  function refMm() { const v = $('#mRef').value; return v === 'custom' ? +$('#mCustom').value || 0 : +v; }

  function renderMeasure() {
    const scans = S.images.filter(i => i.kind === 'scan');
    if (!scans.find(i => i.id === S.mImg)) S.mImg = scans[0] ? scans[0].id : null;
    thumbs($('#mThumbs'), scans, { sel: S.mImg, pick: im => { S.mImg = im.id; S.mMode = null; S.mPts = []; renderMeasure(); }, del: false });
    if (!S.mImg) { mc.width = 10; mc.height = 10; $('#mHint').textContent = 'Add a photo in the Scan step (or use "Add demo photo") to start.'; renderMeasureSide(); return; }
    const im = S.images.find(i => i.id === S.mImg);
    const draw = () => {
      const el = imgCache[im.id];
      mc.width = el.naturalWidth; mc.height = el.naturalHeight;
      mx.drawImage(el, 0, 0);
      const lw = Math.max(3, mc.width / 300), fs = Math.max(16, mc.width / 55);
      const ppm = scaleOf(im.id);
      (S.lines[im.id] || []).forEach(l => {
        const col = l.kind === 'scale' ? '#FFF1A6' : '#FFB27A';
        mx.strokeStyle = col; mx.fillStyle = col; mx.lineWidth = lw;
        mx.beginPath(); mx.moveTo(...l.a); mx.lineTo(...l.b); mx.stroke();
        [l.a, l.b].forEach(p => { mx.beginPath(); mx.arc(p[0], p[1], lw * 1.8, 0, 7); mx.fill(); });
        const px = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
        const txt = l.kind === 'scale' ? `${l.mm} mm (reference)` : ppm ? `${(px / ppm).toFixed(1)} mm` : `${px.toFixed(0)} px`;
        mx.font = `700 ${fs}px sans-serif`; const tw = mx.measureText(txt).width, tx = (l.a[0] + l.b[0]) / 2 - tw / 2, ty = (l.a[1] + l.b[1]) / 2 - lw * 3;
        mx.fillStyle = 'rgba(0,0,0,.65)'; mx.fillRect(tx - 4, ty - fs, tw + 8, fs + 8); mx.fillStyle = col; mx.fillText(txt, tx, ty);
      });
      S.mPts.forEach(p => { mx.fillStyle = '#40E0D0'; mx.beginPath(); mx.arc(p[0], p[1], lw * 2, 0, 7); mx.fill(); });
    };
    if (imgCache[im.id]) draw(); else { const el = new Image(); el.onload = () => { imgCache[im.id] = el; draw(); }; el.src = im.url; }
    renderMeasureSide();
  }
  function renderMeasureSide() {
    const ppm = S.mImg ? scaleOf(S.mImg) : null;
    $('#mScaleInfo').textContent = ppm ? `Scale set: ${ppm.toFixed(2)} px per mm.` : 'Scale not set for this photo.';
    $('#mHint').textContent = S.mMode ? (S.mPts.length ? 'Now click the second point.' : (S.mMode === 'scale' ? 'Click one end of the reference object…' : 'Click the first end of the feature…')) : (S.mImg ? 'Choose "Set the scale" or "Measure", then click on the photo.' : $('#mHint').textContent);
    const box = $('#mList'); box.innerHTML = '';
    const ms = (S.lines[S.mImg] || []).filter(l => l.kind === 'measure');
    if (!ms.length) { box.append(h('p', { class: 'empty' }, 'No measurements yet.')); return; }
    const m = E.models[S.design.model];
    ms.forEach((l, i) => {
      const px = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
      const sel = h('select', { 'aria-label': 'Send measurement to a parameter', onchange: e => { if (e.target.value) { setParam(e.target.value, +(px / ppm).toFixed(1)); e.target.value = ''; } } },
        h('option', { value: '' }, 'Send to parameter…'), ...m.params.map(q => h('option', { value: q.k }, q.label)));
      sel.disabled = !ppm;
      box.append(h('div', { class: 'row', style: 'border-top:1px solid rgba(64,224,208,.15);padding-top:.4rem' },
        h('b', {}, ppm ? `${(px / ppm).toFixed(1)} mm` : `${px.toFixed(0)} px`), sel,
        h('button', { class: 'btn ghost sm', onclick: () => { S.lines[S.mImg] = S.lines[S.mImg].filter(x => x !== l); renderMeasure(); } }, 'Delete')));
    });
  }
  function mStart(mode) {
    if (!S.mImg) { toast('Add a photo first.', 'warn'); return; }
    if (mode === 'scale' && !refMm()) { toast('Enter the reference length in mm.', 'warn'); return; }
    S.mMode = mode; S.mPts = []; renderMeasure();
  }
  mc.addEventListener('click', e => {
    if (!S.mMode || !S.mImg) return;
    const r = mc.getBoundingClientRect();
    S.mPts.push([(e.clientX - r.left) * mc.width / r.width, (e.clientY - r.top) * mc.height / r.height]);
    if (S.mPts.length === 2) {
      const list = S.lines[S.mImg] = S.lines[S.mImg] || [];
      if (S.mMode === 'scale') { S.lines[S.mImg] = list.filter(l => l.kind !== 'scale'); S.lines[S.mImg].push({ kind: 'scale', a: S.mPts[0], b: S.mPts[1], mm: refMm() }); }
      else list.push({ kind: 'measure', a: S.mPts[0], b: S.mPts[1] });
      S.mMode = null; S.mPts = [];
    }
    renderMeasure();
  });
  function setParam(k, val) {
    const q = E.models[S.design.model].params.find(p => p.k === k);
    const v = Math.max(q.min, Math.min(q.max, val));
    if (v !== val) toast(`${q.label}: ${val} mm is outside the allowed ${q.min}–${q.max} mm, so ${v} mm was used.`, 'warn');
    else toast(`${q.label} set to ${v} mm.`);
    S.design.params[k] = v; syncParamInputs(); touch('a dimension changed');
  }

  /* ---------------------------------------------------------------- 4 design ---------- */
  const vMain = new E.Viewer($('#cv3d')), vB = new E.Viewer($('#cv3dB'));

  function setModel(key, keepToast) {
    S.design.model = key; S.design.params = defaults(key);
    $('#dModel').value = key; buildParams(); touch('the model changed');
  }
  function buildParams() {
    const m = E.models[S.design.model], box = $('#dParams'); box.innerHTML = '';
    $('#dDesc').textContent = m.desc;
    m.params.forEach(q => {
      const id = 'p_' + q.k;
      const num_ = h('input', { type: 'number', id: id + '_n', min: q.min, max: q.max, step: q.step, value: S.design.params[q.k], 'aria-label': q.label });
      const rng = h('input', { type: 'range', id: id + '_r', min: q.min, max: q.max, step: q.step, value: S.design.params[q.k], 'aria-label': q.label + ' slider' });
      const upd = el => { const v = Math.max(q.min, Math.min(q.max, +el.value || q.min)); S.design.params[q.k] = v; num_.value = v; rng.value = v; touch('a dimension changed'); };
      rng.oninput = () => upd(rng); num_.onchange = () => upd(num_);
      box.append(h('div', { class: 'prow' }, h('div', { class: 'ph' }, h('span', {}, q.label), h('span', {}, num_, ' mm')), rng));
    });
  }
  function syncParamInputs() {
    E.models[S.design.model].params.forEach(q => { const a = $('#p_' + q.k + '_n'), b = $('#p_' + q.k + '_r'); if (a) a.value = b.value = S.design.params[q.k]; });
  }
  function tiles(list) { return list.map(([v, l]) => h('div', { class: 'tile' }, h('b', {}, v), h('span', {}, l))); }
  function sevList(box, checks, none) {
    box.innerHTML = '';
    if (!checks.length) box.append(h('li', { class: 'ok' }, none));
    checks.forEach(c => box.append(h('li', { class: c.sev }, c.text)));
  }
  function renderDesign() {
    const v = compute(), m = v.m;
    [...$('#dVariant').children].forEach(b => b.classList.toggle('on', b.dataset.v === S.design.variant));
    const diff = S.design.variant === 'B' ? m.params.filter(q => v.p[q.k] !== S.design.params[q.k]).map(q => `${q.label} ${S.design.params[q.k]} → ${+v.p[q.k].toFixed(2)} mm`).join('; ') : '';
    $('#dVarNote').textContent = { A: 'One body, dimensions as measured.', B: 'Stronger sections: ' + diff + '.', C: 'Each portion is laid out flat to print separately, then joined. Use it when the original cannot be replicated in one piece or is bigger than the printer.' }[S.design.variant];
    vMain.set(v.groups);
    $('#legend').innerHTML = '';
    v.groups.forEach((g, i) => $('#legend').append(h('span', {}, h('i', { style: 'background:' + E.COLORS[i % 4] }), g.name)));
    $('#dTiles').replaceChildren(...tiles([[v.st.size.map(x => x.toFixed(0)).join(' × '), 'Size mm'], [num(v.est.volCm3, 1) + ' cm³', 'Volume'], [v.groups.length, v.groups.length > 1 && S.design.variant === 'C' ? 'Portions' : 'Bodies'], [num(v.est.massG, 1) + ' g', 'Mass']]));
    sevList($('#dWeak'), v.checks, 'No weak points flagged by the automatic checks.');
    // fit simulation
    const mates = m.params.filter(q => q.mate), c = S.design.clear, box = $('#dFitTbl');
    if (!mates.length) box.innerHTML = '<p class="mut sm">This model has no mating dimension.</p>';
    else {
      const verdict = c < 0.1 ? ['tight', 'May need reaming or sanding'] : c <= 0.4 ? ['ok', 'Good fit'] : ['bad', 'Loose: will rattle'];
      box.replaceChildren(h('table', {}, h('tr', {}, ...['Feature', 'Existing', 'Printed', 'Gap', 'Result'].map(t => h('th', {}, t))),
        ...mates.map(q => h('tr', {}, h('td', {}, q.label), h('td', {}, num(v.p[q.k], 2)), h('td', {}, num(v.pc[q.k], 2)), h('td', {}, num(c, 2)), h('td', {}, h('span', { class: 'tag ' + (verdict[0] === 'ok' ? 'ok' : verdict[0] === 'tight' ? 'warn' : 'bad') }, verdict[1]))))),
        h('p', { class: 'mut sm' }, `The printed size is the measured size ${mates[0].mate === 'hole' ? '+' : '−'} the gap, because printers make holes small and shafts large.`));
    }
    const s = v.strength;
    $('#dStrength').replaceChildren(h('div', { class: 'tiles' }, ...tiles([[fmtNum(s.value) + ' ' + s.unit, s.label]])),
      h('p', { class: 'mut sm' }, s.note + ` For real use keep the working load under about ⅓ of this (≈ ${fmtNum(s.value / 3)} ${s.unit}). Layer lines make printed parts about half as strong across the layers. Estimate only, not an engineering check.`));
  }

  /* ---------------------------------------------------------------- 5 material ---------- */
  function onUseCase() {
    ['Load', 'Temp', 'UV', 'Flex'].forEach(k => { S.mat[k.toLowerCase()] = $('#m' + k).value; });
    const rec = E.recommend(S.mat);
    if (S.mat.auto) S.mat.choice = rec[0].key;
    touch('the material changed');
  }
  function renderMaterial() {
    const rec = E.recommend(S.mat);
    if (S.mat.auto) S.mat.choice = rec[0].key;
    const v = compute(), box = $('#mRec'); box.innerHTML = '';
    rec.forEach((r, i) => box.append(h('div', { class: 'rec' + (r.key === S.mat.choice ? ' top' : ''), tabindex: 0, role: 'button', onclick: () => pickMat(r.key), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickMat(r.key); } } },
      h('b', {}, r.m.name), i === 0 ? h('span', { class: 'tag ok', style: 'margin-left:.5rem' }, 'best match') : '', r.key === S.mat.choice ? h('span', { class: 'tag', style: 'margin-left:.4rem' }, 'in use') : '',
      h('div', { class: 'mut sm' }, r.why.join(' · ')))));
    $('#mChoose').value = S.mat.choice;
    $('#mNote').textContent = v.mat.note + ` Typical values: ~${v.mat.nozzle} °C nozzle, ${v.mat.dens} g/cm³, about $${v.mat.cost}/kg. Check your spool's datasheet.`;
    const e = v.est;
    $('#mTiles').replaceChildren(...tiles([[num(e.massG, 1) + ' g', 'Material mass'], [num(e.filLenM, 1) + ' m', 'Filament (1.75 mm)'], [fmtTime(e.timeMin), 'Print time'], [money(e.cost), 'Material cost'], [e.layers, 'Layers']]));
    $('#mAttach').replaceChildren(...E.attachments(S.design.model, S.mat.choice, S.mat.load).map(a => h('li', { class: 'info' }, h('b', {}, a.method + ': '), a.how)));
  }
  function pickMat(k) { S.mat.auto = false; S.mat.choice = k; touch('the material changed'); }

  /* ---------------------------------------------------------------- 6 approve ---------- */
  function renderApprove() {
    const v = compute(), e = v.est;
    vB.set(v.groups);
    $('#aTiles').replaceChildren(...tiles([[E.models[S.design.model].label + ' · ' + S.design.variant, 'Design'], [v.mat.name, 'Material'], [money(e.cost), 'Est. material cost'], [fmtTime(e.timeMin), 'Print time'], [fmtNum(v.strength.value) + ' ' + v.strength.unit, 'Strength est.']]));
    sevList($('#aWeak'), v.checks.filter(c => c.sev !== 'info'), 'No open concerns from the automatic checks.');
    const st = S.appr.status, label = { none: 'Not decided', approved: 'Approved', declined: 'Declined', changes: 'Changes requested' }[st];
    const b = $('#aStatus'); b.className = 'status ' + st; b.textContent = label;
    const log = $('#aLog'); log.innerHTML = '';
    if (!S.appr.log.length) log.append(h('p', { class: 'empty' }, 'No decisions recorded yet.'));
    S.appr.log.forEach(l => log.append(h('div', {}, h('span', { class: 'mut' }, when(l.ts) + ' · '), l.text)));
    $('#aName').value = S.appr.approver;
  }
  function decide(kind) {
    const name = $('#aName').value.trim(), note = $('#aNote').value.trim();
    if (!name) { toast('Enter your name first.', 'warn'); $('#aName').focus(); return; }
    if (kind !== 'approved' && !note) { toast('Add a note explaining your decision.', 'warn'); $('#aNote').focus(); return; }
    const v = compute();
    S.appr.status = kind; S.appr.approver = name; S.appr.note = note;
    const what = { approved: 'Approved', declined: 'Declined', changes: 'Requested modification' }[kind];
    logA(`${what} by ${name}: ${E.models[S.design.model].label} (${S.design.variant}), ${v.mat.name}, ${money(v.est.cost)}, ${fmtTime(v.est.timeMin)}.` + (note ? ` Note: ${note}` : ''));
    $('#aNote').value = '';
    snapshot(); saveJob({ approved: 'Approved', declined: 'Declined', changes: 'Changes requested' }[kind]);
    renderApprove();
    toast(`${what}.`);
    if (kind === 'changes') setTimeout(() => go('design'), 700);
  }

  /* ---------------------------------------------------------------- 7 print ---------- */
  function printers() { return store.get('printers', [{ name: 'Demo printer A (Klipper / Moonraker)', addr: 'demo' }, { name: 'Demo printer B (OctoPrint)', addr: 'demo' }]); }
  function renderPrinters() {
    const sel = $('#pPrinter'), cur = sel.value; sel.innerHTML = '';
    printers().forEach((p, i) => sel.append(h('option', { value: i }, p.name + (p.addr && p.addr !== 'demo' ? ' · ' + p.addr : ''))));
    if (cur) sel.value = cur;
  }
  function renderPrint() {
    const ok = S.appr.status === 'approved';
    $('#pLock').style.display = ok ? 'none' : ''; $('#pBody').style.display = ok ? '' : 'none';
    if (!ok) return;
    const v = compute();
    renderPrinters();
    $('#pSettings').replaceChildren(h('table', {}, ...E.printSettings(v.m, S.mat.choice, { infill: +S.mat.infill, layer: +S.mat.layer }, S.mat.load).map(([a, b]) => h('tr', {}, h('th', {}, a), h('td', {}, b)))));
  }
  function baseName() { return `elis-${S.design.model}-${S.design.variant}-${new Date().toISOString().slice(0, 10)}`; }
  function simTick() {
    const q = S.sim; if (!q || q.paused) return;
    q.pct = Math.min(100, q.pct + 100 / 240);
    $('#pBar').style.width = q.pct + '%';
    const e = compute().est;
    $('#pInfo').textContent = `Printing (time-lapse): ${q.pct.toFixed(0)} % · layer ${Math.max(1, Math.ceil(q.pct / 100 * e.layers))} of ${e.layers} · about ${fmtTime(e.timeMin * (1 - q.pct / 100))} left (simulated)`;
    if (q.pct >= 100) { simStop(); $('#pInfo').textContent = 'Print finished (simulation).'; notify('E.L.I.S.', 'Print finished (simulation).'); saveJob('Printed (simulation)'); }
  }
  function simStop() { clearInterval(S.sim && S.sim.t); S.sim = null; $('#pStart').disabled = false; $('#pFault').disabled = true; $('#pCancel').disabled = true; $('#pFault').textContent = 'Simulate a fault'; }
  function simStart() {
    if (S.appr.status !== 'approved') { toast('Approve the design first.', 'warn'); return; }
    simStop(); S.sim = { pct: 0, paused: false, t: setInterval(simTick, 250) };
    $('#pStart').disabled = true; $('#pFault').disabled = false; $('#pCancel').disabled = false; $('#pBar').style.width = '0';
    logA('Print started (simulation) on ' + ($('#pPrinter').selectedOptions[0] || {}).textContent);
    saveJob('Printing (simulation)');
  }
  function simFault() {
    const q = S.sim; if (!q) return;
    q.paused = !q.paused;
    if (q.paused) { $('#pInfo').textContent = '⚠ Possible failure detected (simulated): the part may be lifting off the bed. Print paused. Check the printer, then resume or cancel.'; $('#pFault').textContent = 'Resume'; notify('E.L.I.S.', 'Possible print failure detected (simulated). Paused.'); }
    else { $('#pFault').textContent = 'Simulate a fault'; }
  }

  /* ---------------------------------------------------------------- history ---------- */
  function snapshot() {
    const cv = [vB, vMain].map(v => v.c).find(c => c.offsetParent !== null && c.width > 20);
    if (cv) { const t = h('canvas'); t.width = 180; t.height = 120; const x = t.getContext('2d'); x.fillStyle = '#03121a'; x.fillRect(0, 0, 180, 120); const r = Math.min(180 / cv.width, 120 / cv.height); x.drawImage(cv, (180 - cv.width * r) / 2, (120 - cv.height * r) / 2, cv.width * r, cv.height * r); S.thumb = t.toDataURL('image/jpeg', 0.7); }
  }
  function saveJob(status) {
    if (!S.jobId) S.jobId = 'J' + Date.now().toString(36);
    const v = compute();
    const rec = { id: S.jobId, ts: Date.now(), name: S.object.name || v.m.label, model: S.design.model, variant: S.design.variant, params: { ...S.design.params }, clear: S.design.clear, mat: S.mat.choice, status, cost: v.est.cost, timeMin: v.est.timeMin, massG: v.est.massG, approver: S.appr.approver, log: S.appr.log.slice(0, 20), thumb: S.thumb };
    const hist = store.get('history', []), i = hist.findIndex(x => x.id === rec.id);
    if (i >= 0) hist[i] = rec; else hist.unshift(rec);
    if (!store.set('history', hist.slice(0, 30))) toast('Could not save to this browser (storage full or blocked).', 'warn');
  }
  function renderHistory() {
    const box = $('#hList'), hist = store.get('history', []); box.innerHTML = '';
    if (!hist.length) { box.append(h('p', { class: 'empty' }, 'No saved jobs yet. Jobs are saved when you approve, decline, or print, or with "Save current job".')); return; }
    hist.forEach(r => box.append(h('div', { class: 'hcard' },
      r.thumb ? h('img', { src: r.thumb, alt: '' }) : h('div', { style: 'width:90px;height:64px' }),
      h('div', {}, h('b', {}, r.name), h('span', { class: 'tag', style: 'margin-left:.5rem' }, r.status),
        h('div', { class: 'mut sm' }, `${when(r.ts)} · ${E.models[r.model] ? E.models[r.model].label : r.model} (${r.variant}) · ${E.materials[r.mat] ? E.materials[r.mat].name : r.mat} · ${money(r.cost)} · ${fmtTime(r.timeMin)}` + (r.approver ? ' · ' + r.approver : ''))),
      h('div', { class: 'row', style: 'margin:0' },
        h('button', { class: 'btn ghost sm', onclick: () => loadJob(r) }, 'Load'),
        h('button', { class: 'btn ghost sm', onclick: () => { store.set('history', store.get('history', []).filter(x => x.id !== r.id)); renderHistory(); } }, 'Delete')))));
  }
  function loadJob(r) {
    if (!E.models[r.model]) return;
    S.design = { model: r.model, variant: r.variant, params: { ...r.params }, clear: r.clear };
    S.mat.choice = r.mat; S.mat.auto = false; S.jobId = r.id; S.object.name = r.name;
    S.appr = { status: 'none', approver: r.approver || '', note: '', log: [{ ts: Date.now(), text: 'Loaded from history; needs a new approval.' }, ...(r.log || [])] };
    $('#dModel').value = r.model; $('#dFit').value = String(r.clear); $('#mChoose').value = r.mat; $('#oName').value = r.name;
    buildParams(); cache = null; go('design');
  }

  /* ---------------------------------------------------------------- wiring ---------- */
  function init() {
    $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));
    // scan
    $('#camStart').onclick = camStart; $('#camStop').onclick = camStop; $('#camShot').onclick = camShot; $('#demoPhoto').onclick = demoPhoto;
    $('#fileShot').onchange = e => { handleFiles([...e.target.files], 'scan'); e.target.value = ''; };
    $('#fileVid').onchange = e => { handleFiles([...e.target.files], 'scan'); e.target.value = ''; };
    $('#fileScan').onchange = e => { handleFiles([...e.target.files], 'scan'); e.target.value = ''; };
    $('#fileGood').onchange = e => { handleFiles([...e.target.files], 'good'); e.target.value = ''; };
    $('#fileBad').onchange = e => { handleFiles([...e.target.files], 'bad'); e.target.value = ''; };
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listCams);
    // analyze
    MODEL_KEYS.forEach(k => $('#oCat').append(h('option', { value: k }, E.models[k].label)));
    [['oName', 'name'], ['oBrand', 'brand'], ['oModel', 'modelNo'], ['oFn', 'fn']].forEach(([id, k]) => $('#' + id).oninput = e => { S.object[k] = e.target.value; });
    $('#oCat').onchange = e => { S.object.category = e.target.value; };
    $('#runAnalysis').onclick = runAnalysis;
    // measure
    $('#mRef').onchange = () => { $('#mCustomWrap').style.display = $('#mRef').value === 'custom' ? '' : 'none'; };
    $('#mSetScale').onclick = () => mStart('scale'); $('#mMeasure').onclick = () => mStart('measure');
    $('#mClear').onclick = () => { if (S.mImg) { S.lines[S.mImg] = []; S.mMode = null; S.mPts = []; renderMeasure(); } };
    // design
    MODEL_KEYS.forEach(k => $('#dModel').append(h('option', { value: k }, E.models[k].label)));
    $('#dModel').onchange = e => { S.object.category = e.target.value; $('#oCat').value = e.target.value; setModel(e.target.value); };
    $$('#dVariant button').forEach(b => b.onclick = () => { S.design.variant = b.dataset.v; touch('the design variant changed'); });
    $('#dFit').onchange = e => { S.design.clear = +e.target.value; touch('the fit changed'); };
    $('#vAuto').onchange = e => { vMain.auto = vB.auto = e.target.checked; };
    $('#vWire').onchange = e => { vMain.wire = vB.wire = e.target.checked; };
    $('#vReset').onclick = () => { vMain.reset(); vB.reset(); };
    buildParams();
    // material
    Object.entries(E.materials).forEach(([k, m]) => $('#mChoose').append(h('option', { value: k }, m.name)));
    ['Load', 'Temp', 'UV', 'Flex'].forEach(k => $('#m' + k).onchange = onUseCase);
    $('#mChoose').onchange = e => pickMat(e.target.value);
    $('#mInfill').onchange = e => { S.mat.infill = +e.target.value; touch('the print plan changed'); };
    $('#mLayer').onchange = e => { S.mat.layer = +e.target.value; touch('the print plan changed'); };
    $('#mChoose').value = S.mat.choice;
    // approve
    $('#aApprove').onclick = () => decide('approved'); $('#aChange').onclick = () => decide('changes'); $('#aDecline').onclick = () => decide('declined');
    // print
    $('#pStl').onclick = () => { if (S.appr.status !== 'approved') return; download(baseName() + '.stl', E.toSTL(compute().groups, baseName()), 'model/stl'); };
    $('#p3mf').onclick = () => { if (S.appr.status !== 'approved') return; download(baseName() + '.3mf', E.to3MF(compute().groups, baseName())); };
    $('#pAdd').onclick = () => {
      const n = $('#pnName').value.trim(); if (!n) { toast('Give the printer a name.', 'warn'); return; }
      const list = printers(); list.push({ name: n, addr: $('#pnAddr').value.trim() }); store.set('printers', list);
      $('#pnName').value = ''; $('#pnAddr').value = ''; renderPrinters(); $('#pPrinter').value = list.length - 1;
    };
    $('#pStart').onclick = simStart; $('#pFault').onclick = simFault; $('#pCancel').onclick = () => { simStop(); $('#pInfo').textContent = 'Print cancelled.'; $('#pBar').style.width = '0'; logA('Print cancelled (simulation).'); };
    // history
    $('#hSave').onclick = () => { snapshot(); saveJob(S.appr.status === 'approved' ? 'Approved' : 'Draft'); renderHistory(); toast('Saved to history.'); };
    $('#hClear').onclick = () => { if (confirm('Delete all saved jobs from this browser?')) { store.set('history', []); renderHistory(); } };
    // notifications
    const nb = $('#btnNotify');
    if (!('Notification' in window)) nb.style.display = 'none';
    else if (Notification.permission === 'granted') nb.textContent = 'Notifications on';
    nb.onclick = async () => { try { const p = await Notification.requestPermission(); nb.textContent = p === 'granted' ? 'Notifications on' : 'Notifications blocked'; toast(p === 'granted' ? 'Notifications enabled.' : 'Notifications are blocked in this browser; you will still see on-screen messages.', p === 'granted' ? 'ok' : 'warn'); } catch (e) { toast('Notifications are not available here; you will still see on-screen messages.', 'warn'); } };
    window.addEventListener('beforeunload', camStop);
    renderScan();
  }
  init();
  window.ELIS_APP = { S, compute, go };   // handy for debugging in the console
})();
