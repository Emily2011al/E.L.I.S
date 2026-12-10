/* E.L.I.S. pre-made parametric models, materials, estimators and STL / 3MF exporters.
   Units are millimetres, Z is up. A mesh is an array of triangles; a triangle is 9 numbers
   [ax,ay,az, bx,by,bz, cx,cy,cz] wound counter-clockwise when seen from outside. */
(function (E) {
  const TAU = Math.PI * 2;

  /* ---------- geometry helpers ---------- */
  function quad(t, a, b, c, d) { t.push([...a, ...b, ...c], [...a, ...c, ...d]); }

  function box(t, x0, y0, z0, x1, y1, z1) {
    const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y1, z0], D = [x0, y1, z0];
    const F = [x0, y0, z1], G = [x1, y0, z1], H = [x1, y1, z1], I = [x0, y1, z1];
    quad(t, A, D, C, B);   // bottom
    quad(t, F, G, H, I);   // top
    quad(t, A, B, G, F);   // front  (-y)
    quad(t, C, D, I, H);   // back   (+y)
    quad(t, D, A, F, I);   // left   (-x)
    quad(t, B, C, H, G);   // right  (+x)
  }

  /* extruded ring around the Z axis. ro = outer radius (number or fn(i)), ri = inner radius (0 = solid disc) */
  function ring(t, cx, cy, z0, z1, ro, ri, n) {
    const rof = typeof ro === 'function' ? ro : () => ro;
    const O = [], I = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), r = rof(i);
      O.push([cx + r * c, cy + r * s]);
      I.push([cx + ri * c, cy + ri * s]);
    }
    const P = (p, z) => [p[0], p[1], z];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, o0 = O[i], o1 = O[j], i0 = I[i], i1 = I[j];
      if (ri > 0) {
        quad(t, P(o0, z1), P(o1, z1), P(i1, z1), P(i0, z1));       // top
        quad(t, P(o0, z0), P(i0, z0), P(i1, z0), P(o1, z0));       // bottom
        quad(t, P(i0, z0), P(i0, z1), P(i1, z1), P(i1, z0));       // inner wall (faces the axis)
      } else {
        const C = [cx, cy];
        t.push([...P(o0, z1), ...P(o1, z1), ...P(C, z1)]);
        t.push([...P(o0, z0), ...P(C, z0), ...P(o1, z0)]);
      }
      quad(t, P(o0, z0), P(o1, z0), P(o1, z1), P(o0, z1));         // outer wall
    }
  }


  /* extrude a simple polygon given in the X-Z plane (counter-clockwise) along Y from y0 to y1 */
  function prismY(t, pts, y0, y1) {
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    const idx = pts.map((_, i) => i), ears = [];
    let guard = 0;
    while (idx.length > 3 && guard++ < 500) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
        if (cross(pts[a], pts[b], pts[c]) <= 0) continue;
        if (idx.some(j => j !== a && j !== b && j !== c && inside(pts[j], pts[a], pts[b], pts[c]))) continue;
        ears.push([a, b, c]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) ears.push([...idx]);
    const V = (p, y) => [p[0], y, p[1]];
    for (const [a, b, c] of ears) {
      t.push([...V(pts[a], y0), ...V(pts[b], y0), ...V(pts[c], y0)]);   // front cap, faces -y
      t.push([...V(pts[a], y1), ...V(pts[c], y1), ...V(pts[b], y1)]);   // back cap, faces +y
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      quad(t, V(p, y0), V(p, y1), V(q, y1), V(q, y0));
    }
  }

  const shift = (t, dx, dy, dz) => [t[0] + dx, t[1] + dy, t[2] + dz, t[3] + dx, t[4] + dy, t[5] + dz, t[6] + dx, t[7] + dy, t[8] + dz];

  function bounds(tris) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let k = 0; k < 9; k += 3) for (let a = 0; a < 3; a++) {
      if (t[k + a] < mn[a]) mn[a] = t[k + a];
      if (t[k + a] > mx[a]) mx[a] = t[k + a];
    }
    return { min: mn, max: mx };
  }

  /* signed volume (mm3), surface area (mm2) and bounding box of a list of groups */
  E.stats = function (groups) {
    let vol = 0, area = 0;
    const info = groups.map(g => {
      let v = 0, a = 0;
      for (const t of g.tris) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = t;
        v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        a += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      }
      vol += v; area += a;
      const b = bounds(g.tris);
      return { name: g.name, vol: v, area: a, size: b.max.map((m, i) => m - b.min[i]) };
    });
    const b = bounds(groups.flatMap(g => g.tris));
    return { vol, area, info, min: b.min, max: b.max, size: b.max.map((m, i) => m - b.min[i]) };
  };

  /* A/B: one assembled body.  C: every portion laid out flat on the bed, side by side. */
  E.layout = function (groups, variant) {
    if (variant !== 'C' || groups.length < 2) {
      const b = bounds(groups.flatMap(g => g.tris));
      return groups.map(g => ({ name: g.name, tris: g.tris.map(t => shift(t, -b.min[0], -b.min[1], -b.min[2])) }));
    }
    let cx = 0;
    return groups.map(g => {
      const b = bounds(g.tris);
      const out = { name: g.name, tris: g.tris.map(t => shift(t, cx - b.min[0], -b.min[1], -b.min[2])) };
      cx += b.max[0] - b.min[0] + 8;
      return out;
    });
  };

  /* ---------- materials (typical values: always check the datasheet of the filament you buy) ---------- */
  E.materials = {
    PLA:   { name: 'PLA', dens: 1.24, cost: 22, tens: 50, flow: 10, nozzle: 210, bed: 60, cool: 100, strain: 0.02, maxT: 55, uv: false, flex: false, impact: 0, dry: false, brim: false,
             note: 'Easy to print and stiff, but brittle and softens around 55 °C.' },
    PETG:  { name: 'PETG', dens: 1.27, cost: 25, tens: 45, flow: 8, nozzle: 240, bed: 75, cool: 40, strain: 0.04, maxT: 70, uv: 'ok', flex: false, impact: 2, dry: true, brim: false,
             note: 'Tougher than PLA, good for outdoor and moisture; slightly flexible.' },
    ABS:   { name: 'ABS', dens: 1.04, cost: 24, tens: 40, flow: 8, nozzle: 250, bed: 100, cool: 10, strain: 0.03, maxT: 90, uv: false, flex: false, impact: 2, dry: false, brim: true,
             note: 'Heat resistant and sandable; needs an enclosure and ventilation.' },
    ASA:   { name: 'ASA', dens: 1.07, cost: 28, tens: 40, flow: 8, nozzle: 250, bed: 100, cool: 10, strain: 0.03, maxT: 90, uv: true, flex: false, impact: 2, dry: false, brim: true,
             note: 'Like ABS but UV-stable; the usual choice for outdoor parts.' },
    TPU:   { name: 'TPU (flexible)', dens: 1.21, cost: 35, tens: 30, flow: 3, nozzle: 225, bed: 50, cool: 50, strain: 0.3, maxT: 80, uv: 'ok', flex: true, impact: 3, dry: true, brim: false,
             note: 'Rubber-like; for seals, grips, bumpers. Print slowly.' },
    Nylon: { name: 'Nylon (PA)', dens: 1.10, cost: 45, tens: 45, flow: 7, nozzle: 260, bed: 80, cool: 20, strain: 0.05, maxT: 90, uv: false, flex: false, impact: 3, dry: true, brim: true,
             note: 'Tough, wear-resistant (gears, bushings). Absorbs moisture: dry it first.' },
    'PA-CF': { name: 'Carbon-fiber reinforced nylon', dens: 1.15, cost: 70, tens: 70, flow: 6, nozzle: 270, bed: 80, cool: 20, strain: 0.015, maxT: 130, uv: false, flex: false, impact: 1, dry: true, brim: true,
             note: 'Stiff, strong and heat resistant; needs a hardened nozzle.' },
  };

  E.recommend = function (inp) {
    const need = { lt50: 50, mid: 80, gt80: 110 }[inp.temp] || 50;
    const rows = [];
    for (const [key, m] of Object.entries(E.materials)) {
      let s = 0; const why = [];
      if (inp.flex === 'yes') { if (m.flex) { s += 100; why.push('Flexible material requested'); } else s -= 100; }
      else if (m.flex) s -= 60;
      if (m.maxT >= need) { s += Math.min(3, (m.maxT - need) / 10); why.push(`Rated to about ${m.maxT} °C (needed ~${need} °C)`); }
      else { s -= 100; why.push(`Below the ~${need} °C you need: check the datasheet`); }
      if (inp.uv === 'yes') {
        if (m.uv === true) { s += 15; why.push('UV-stable'); } else if (m.uv === 'ok') { s += 5; why.push('Fair outdoors'); } else s -= 30;
      }
      if (inp.load === 'struct') { s += m.tens / 5 + m.impact * 3 - m.cost / 10; why.push('Strength ~' + m.tens + ' MPa'); }
      else if (inp.load === 'light') s += m.tens / 10 - m.cost / 10;
      else s += (60 - m.cost) / 5;
      if (['ABS', 'ASA', 'Nylon', 'PA-CF', 'TPU'].includes(key)) s -= 2.5;   // harder to print: only worth it when needed
      rows.push({ key, m, score: s, why });
    }
    rows.sort((a, b) => b.score - a.score);
    const ok = rows.filter(r => r.score > -50);          // drop options that fail a hard requirement
    return (ok.length ? ok : rows).slice(0, 3);
  };

  E.attachments = function (modelKey, matKey, load) {
    const out = [];
    const struct = load === 'struct';
    if (matKey !== 'TPU') out.push({ method: 'Screws', how: 'Self-tapping screws, or M3/M4 heat-set threaded inserts, into a boss at least 2× the screw diameter wide.' });
    const glue = {
      PLA: 'Cyanoacrylate (super glue) for light loads; two-part epoxy for anything loaded.',
      PETG: 'Two-part epoxy (cyanoacrylate bonds PETG poorly).',
      ABS: 'Solvent welding with acetone, or two-part epoxy.',
      ASA: 'Solvent welding with acetone, or two-part epoxy.',
      TPU: 'Flexible cyanoacrylate or a urethane adhesive; or fit it mechanically.',
      Nylon: 'Scuff the surfaces, then two-part epoxy; or fit it mechanically.',
      'PA-CF': 'Scuff the surfaces, then two-part epoxy.',
    }[matKey];
    out.push({ method: 'Adhesive', how: glue });
    if (['PLA', 'PETG', 'ABS', 'ASA', 'Nylon'].includes(matKey)) out.push({ method: 'Plastic welding', how: 'A hot-air welder, soldering iron or 3D-pen with the same filament joins the portions and fills gaps. Best for joining printed portions to each other.' });
    if (['knob', 'pin'].includes(modelKey)) out.push({ method: 'Press / friction fit', how: 'Use the "press fit" clearance preset in the Design step; add a drop of thread-lock or CA glue if it must not slip.' });
    if (struct) out.push({ method: 'Load note', how: 'For structural use keep the load across screws, not across the glue line, and pair it with a metal washer to spread the force.' });
    return out;
  };

  E.estimate = function (st, mat, opt) {
    const vol = st.vol, shell = Math.min(vol, st.area * 1.2);
    const filled = shell + (vol - shell) * (opt.infill / 100);                 // mm3 of plastic actually extruded
    const massG = filled / 1000 * mat.dens;
    const filLenM = filled / (Math.PI * 0.875 * 0.875) / 1000;                 // 1.75 mm filament
    const layers = Math.max(1, Math.ceil(st.size[2] / opt.layer));
    const timeMin = (filled / mat.flow * 1.25 + layers * 8) / 60;
    return { volCm3: vol / 1000, filledCm3: filled / 1000, massG, filLenM, layers, timeMin, cost: massG / 1000 * mat.cost };
  };

  E.printSettings = function (model, matKey, opt, load) {
    const m = E.materials[matKey];
    return [
      ['Layer height', opt.layer + ' mm'],
      ['Walls', (opt.infill >= 40 || load === 'struct' ? 4 : 3) + ' perimeters'],
      ['Infill', opt.infill + ' %' + (load === 'struct' ? ' (gyroid or cubic)' : '')],
      ['Nozzle / bed', `${m.nozzle} °C / ${m.bed} °C`],
      ['Part cooling fan', m.cool + ' %'],
      ['Speed', m.flow >= 8 ? '50–60 mm/s outer walls' : m.flex ? '15–25 mm/s' : '30–40 mm/s'],
      ['Supports', model.supports],
      ['Bed adhesion', m.brim ? 'Brim 5 mm' : 'Skirt'],
      ['Filament prep', m.dry ? 'Dry the spool first (e.g. 4–6 h in a filament dryer)' : 'No drying normally needed'],
      ['Orientation', model.orient],
    ];
  };

  /* ---------- pre-made parametric models ---------- */
  const sigmaEff = mat => mat.tens * 0.5;   // printed layers are ~half as strong across the layer lines

  E.models = {
    knob: {
      label: 'Knob / cap', desc: 'Round control knob or cap with a bore for a shaft.',
      supports: 'None if printed cap-down; cap overhang needs support if printed cap-up',
      orient: 'Cap face down on the bed, so layer lines run around the bore.',
      params: [
        { k: 'dia', label: 'Outer diameter', min: 10, max: 80, step: 0.5, def: 32 },
        { k: 'height', label: 'Body height', min: 6, max: 50, step: 0.5, def: 22 },
        { k: 'bore', label: 'Bore (= shaft it fits onto)', min: 3, max: 20, step: 0.1, def: 6, mate: 'hole' },
        { k: 'capT', label: 'Cap thickness', min: 1.5, max: 10, step: 0.5, def: 4 },
      ],
      reinforce: p => ({ ...p, capT: p.capT * 1.5 }),
      build(p) {
        let a = [], b = [];
        ring(a, 0, 0, 0, p.height, p.dia / 2, p.bore / 2, 48);
        ring(b, 0, 0, p.height, p.height + p.capT, p.dia / 2 + 3, p.bore / 2, 48);
        return [{ name: 'Body', tris: a }, { name: 'Cap', tris: b }];
      },
      checks(p, m) {
        const o = [], wall = (p.dia - p.bore) / 2;
        if (wall < 3) o.push({ sev: 'bad', text: `Wall around the bore is only ${wall.toFixed(1)} mm: it can split when pressed onto the shaft.` });
        else if (wall < 5) o.push({ sev: 'warn', text: `Wall around the bore is ${wall.toFixed(1)} mm: acceptable, but thin for a tight press fit.` });
        if (p.capT < 2.5) o.push({ sev: 'warn', text: `Cap is ${p.capT} mm thick: may crack where it meets the body.` });
        o.push({ sev: 'info', text: 'The cap-to-body joint is a layer-line plane: loads there are the weakest direction.' });
        return o;
      },
      strength(p, m) {
        const D = p.dia, d = p.bore, tau = 0.6 * sigmaEff(m);
        const zp = Math.PI * (D ** 4 - d ** 4) / (16 * D);
        return { label: 'Torque limit of the knob sleeve', value: tau * zp / 1000, unit: 'N·m', note: 'Shear of the sleeve around the bore.' };
      },
    },

    gear: {
      label: 'Spur gear', desc: 'Straight-cut gear with a hub and a bore.',
      supports: 'None',
      orient: 'Flat on the bed: teeth are then printed along their strongest direction.',
      params: [
        { k: 'teeth', label: 'Number of teeth', min: 8, max: 60, step: 1, def: 20 },
        { k: 'module', label: 'Module (tooth size)', min: 1, max: 4, step: 0.25, def: 2 },
        { k: 'face', label: 'Face width', min: 4, max: 30, step: 0.5, def: 10 },
        { k: 'bore', label: 'Bore (= shaft it fits onto)', min: 3, max: 20, step: 0.1, def: 8, mate: 'hole' },
        { k: 'hub', label: 'Hub diameter', min: 8, max: 40, step: 0.5, def: 16 },
      ],
      reinforce: p => ({ ...p, face: p.face * 1.25 }),
      build(p) {
        const Ro = (p.teeth + 2) * p.module / 2;
        const Rr = Math.max((p.teeth - 2.5) * p.module / 2, p.hub / 2 + 1.5);
        const n = Math.round(p.teeth) * 8, prof = [0, 0, 0.5, 1, 1, 0.5, 0, 0];
        let a = [], b = [];
        ring(a, 0, 0, 0, p.face, i => Rr + prof[i % 8] * (Ro - Rr), p.hub / 2, n);
        ring(b, 0, 0, 0, p.face, p.hub / 2, Math.min(p.bore, p.hub - 2) / 2, n);
        return [{ name: 'Toothed rim', tris: a }, { name: 'Hub', tris: b }];
      },
      checks(p, m) {
        const o = [], Rr = (p.teeth - 2.5) * p.module / 2;
        if (p.module < 1.5) o.push({ sev: 'warn', text: `Module ${p.module} gives teeth only ~${(Math.PI * p.module / 2).toFixed(1)} mm thick: close to what a 0.4 mm nozzle can print cleanly.` });
        if (p.teeth < 12) o.push({ sev: 'warn', text: 'Fewer than 12 teeth: tooth roots get undercut and weak.' });
        if ((p.hub - p.bore) / 2 < 3) o.push({ sev: 'bad', text: `Hub wall is ${((p.hub - p.bore) / 2).toFixed(1)} mm: it may split on the shaft.` });
        if (Rr - p.hub / 2 < 3) o.push({ sev: 'warn', text: 'Rim between the hub and tooth roots is thin; enlarge the module or reduce the hub.' });
        o.push({ sev: 'info', text: 'Tooth shape is a simplified trapezoid, not a true involute: meshing with a metal gear will be rough.' });
        return o;
      },
      strength(p, m) {
        const F = sigmaEff(m) * p.face * p.module * 0.3;   // Lewis equation with Y ≈ 0.3
        return { label: 'Tooth load limit (Lewis, est.)', value: F, unit: 'N', note: `≈ ${(F * p.teeth * p.module / 2 / 1000).toFixed(2)} N·m at the pitch circle.` };
      },
    },

    bracket: {
      label: 'L-bracket', desc: 'Base plate with a vertical upright.',
      supports: 'None',
      orient: 'Lay it on its side so layer lines run along the upright, not across it.',
      params: [
        { k: 'len', label: 'Base length', min: 20, max: 120, step: 1, def: 60 },
        { k: 'height', label: 'Upright height', min: 15, max: 100, step: 1, def: 45 },
        { k: 'width', label: 'Width', min: 10, max: 60, step: 1, def: 25 },
        { k: 'thick', label: 'Thickness', min: 1.5, max: 10, step: 0.5, def: 4 },
      ],
      reinforce: p => ({ ...p, thick: p.thick * 1.25 }),
      build(p) {
        let a = [], b = [];
        box(a, 0, 0, 0, p.len, p.width, p.thick);
        box(b, 0, 0, p.thick, p.thick, p.width, p.thick + p.height);
        return [{ name: 'Base', tris: a }, { name: 'Upright', tris: b }];
      },
      checks(p, m) {
        const o = [];
        if (p.thick < 3) o.push({ sev: 'bad', text: `Thickness ${p.thick} mm is thin for a loaded bracket.` });
        if (p.height / p.thick > 12) o.push({ sev: 'warn', text: `Upright is ${(p.height / p.thick).toFixed(0)}× taller than it is thick: it will flex.` });
        o.push({ sev: 'info', text: 'The inside corner is sharp. Add a fillet or gusset in CAD: sharp corners concentrate stress (not modelled here).' });
        return o;
      },
      strength(p, m) {
        return { label: 'Load at the top of the upright (est.)', value: sigmaEff(m) * p.width * p.thick ** 2 / (6 * p.height), unit: 'N', note: 'Cantilever bending at the root of the upright.' };
      },
    },

    clip: {
      label: 'Snap-fit clip', desc: 'Base with a flexing arm and a hook.',
      supports: 'Hook underside may need a small support',
      orient: 'Lay the arm flat so layer lines run along the arm (flexes without splitting).',
      params: [
        { k: 'len', label: 'Base length', min: 20, max: 80, step: 1, def: 30 },
        { k: 'width', label: 'Width', min: 6, max: 40, step: 1, def: 12 },
        { k: 'baseT', label: 'Base thickness', min: 1.5, max: 6, step: 0.5, def: 2.5 },
        { k: 'armH', label: 'Arm height', min: 8, max: 50, step: 1, def: 20 },
        { k: 'armT', label: 'Arm thickness', min: 1, max: 5, step: 0.25, def: 2 },
        { k: 'hookD', label: 'Hook depth', min: 1, max: 8, step: 0.25, def: 3 },
        { k: 'hookH', label: 'Hook height', min: 2, max: 10, step: 0.5, def: 4 },
      ],
      reinforce: p => ({ ...p, armT: p.armT * 1.25, baseT: p.baseT * 1.25 }),
      build(p) {
        let a = [], b = [];
        box(a, 0, 0, 0, p.len, p.width, p.baseT);
        const top = p.baseT + p.armH;
        prismY(b, [[0, p.baseT], [p.armT, p.baseT], [p.armT, top - p.hookH], [p.armT + p.hookD, top - p.hookH], [p.armT + p.hookD, top], [0, top]], 0, p.width);
        return [{ name: 'Base', tris: a }, { name: 'Arm + hook', tris: b }];
      },
      checks(p, m) {
        const o = [], eps = 1.5 * p.armT * p.hookD / (p.armH ** 2);
        if (eps > m.strain) o.push({ sev: 'bad', text: `Snapping the hook on strains the arm ~${(eps * 100).toFixed(1)} %; ${m.name} tolerates about ${(m.strain * 100).toFixed(1)} %. It will crack: make the arm longer or the hook shallower.` });
        else if (eps > m.strain * 0.6) o.push({ sev: 'warn', text: `Arm strain on snap-on ~${(eps * 100).toFixed(1)} % is near the limit for ${m.name}.` });
        if (p.armH / p.armT > 12) o.push({ sev: 'warn', text: 'Very slender arm: it may fatigue after repeated flexing.' });
        if (m.strain < 0.03) o.push({ sev: 'info', text: `${m.name} is brittle for a snap-fit; PETG or nylon survive repeated flexing better.` });
        return o;
      },
      strength(p, m) {
        return { label: 'Force on the hook before the arm fails (est.)', value: sigmaEff(m) * p.width * p.armT ** 2 / (6 * p.armH), unit: 'N', note: 'Cantilever bending at the arm root.' };
      },
    },

    pin: {
      label: 'Pin / peg', desc: 'Headed pin or peg that fits into a hole.',
      supports: 'None',
      orient: 'Lay the pin on its side: layers then run along the shaft so it does not snap across layer lines.',
      params: [
        { k: 'head', label: 'Head diameter', min: 6, max: 40, step: 0.5, def: 14 },
        { k: 'headT', label: 'Head thickness', min: 1.5, max: 8, step: 0.5, def: 3 },
        { k: 'shaft', label: 'Shaft (= hole it goes into)', min: 2, max: 20, step: 0.1, def: 6, mate: 'shaft' },
        { k: 'len', label: 'Shaft length', min: 8, max: 80, step: 1, def: 30 },
      ],
      reinforce: p => ({ ...p, headT: p.headT * 1.5 }),
      build(p) {
        let a = [], b = [];
        ring(a, 0, 0, 0, p.headT, p.head / 2, 0, 48);
        ring(b, 0, 0, -p.len, 0, p.shaft / 2, 0, 36);
        return [{ name: 'Head', tris: a }, { name: 'Shaft', tris: b }];
      },
      checks(p, m) {
        const o = [];
        if (p.len / p.shaft > 6) o.push({ sev: 'warn', text: `Shaft is ${(p.len / p.shaft).toFixed(1)}× longer than it is wide: it will bend under side loads.` });
        if (p.headT < 2) o.push({ sev: 'warn', text: 'Thin head: it can shear off the shaft.' });
        if (p.head < p.shaft * 1.8) o.push({ sev: 'info', text: 'The head is small compared with the shaft: little bearing area.' });
        return o;
      },
      strength(p, m) {
        return { label: 'Shear load across the shaft (est.)', value: 0.6 * sigmaEff(m) * Math.PI * p.shaft ** 2 / 4, unit: 'N', note: 'Shear across the shaft cross-section.' };
      },
    },
  };

  /* ---------- exporters ---------- */
  E.toSTL = function (groups, name) {
    const lines = [`solid ${name || 'elis'}`];
    for (const g of groups) for (const t of g.tris) {
      const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      lines.push(` facet normal ${nx.toExponential(6)} ${ny.toExponential(6)} ${nz.toExponential(6)}`, '  outer loop');
      for (let k = 0; k < 9; k += 3) lines.push(`   vertex ${t[k].toFixed(5)} ${t[k + 1].toFixed(5)} ${t[k + 2].toFixed(5)}`);
      lines.push('  endloop', ' endfacet');
    }
    lines.push(`endsolid ${name || 'elis'}`);
    return lines.join('\n');
  };

  E.to3MF = function (groups, title) {
    const vmap = new Map(), verts = [], tris = [];
    const vid = (x, y, z) => {
      const k = x.toFixed(4) + ',' + y.toFixed(4) + ',' + z.toFixed(4);
      let i = vmap.get(k);
      if (i === undefined) { i = verts.length; vmap.set(k, i); verts.push(`<vertex x="${x.toFixed(4)}" y="${y.toFixed(4)}" z="${z.toFixed(4)}"/>`); }
      return i;
    };
    for (const g of groups) for (const t of g.tris) {
      const a = vid(t[0], t[1], t[2]), b = vid(t[3], t[4], t[5]), c = vid(t[6], t[7], t[8]);
      if (a !== b && b !== c && a !== c) tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
    const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">` +
      `<metadata name="Title">${String(title || 'E.L.I.S. part').replace(/[<>&"]/g, '')}</metadata><metadata name="Application">E.L.I.S. prototype</metadata>` +
      `<resources><object id="1" type="model"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object></resources>` +
      `<build><item objectid="1"/></build></model>`;
    const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
    return makeZip([{ name: '[Content_Types].xml', data: types }, { name: '_rels/.rels', data: rels }, { name: '3D/3dmodel.model', data: model }]);
  };

  E._geom = { box, ring, bounds };   // exposed for the self-test
})(window.ELIS);
