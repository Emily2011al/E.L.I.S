/* E.L.I.S. predetermined formulas for the guided sample.
   Everything the estimate step uses lives here, so the numbers can be changed without touching the code.
   Costs are example values, not real prices. */
window.ELIS = window.ELIS || {};
ELIS.formulas = {
  version: 'sample-1',
  brickMm: 8,                       // one lego-like cell is 8 mm
  fitToleranceMm: 3,                // a design fits when every size is within this many mm of the measured break
  fitShapeMin: 0.85,                // and when its shape overlaps the break by at least this much (0 to 1)

  /* RULE 1: material chosen from the surface AREA of the replacement part (cm2), first row that matches wins */
  materialByArea: [
    { maxCm2: 15, mat: 'PLA',  why: 'Small part: the cheapest and easiest filament is enough.' },
    { maxCm2: 40, mat: 'PETG', why: 'Medium part: a tougher filament, because larger parts carry more load.' },
    { maxCm2: Infinity, mat: 'ASA', why: 'Large part: a filament that also stands heat and sunlight.' },
  ],

  /* RULE 2: colour is the filament nearest (in RGB) to the colour read from the scan */
  colors: [
    { name: 'Red',    hex: '#d7263d', surcharge: 0 },
    { name: 'Blue',   hex: '#1e63d6', surcharge: 0 },
    { name: 'Yellow', hex: '#f5c400', surcharge: 0 },
    { name: 'Green',  hex: '#2e9e4f', surcharge: 0 },
    { name: 'Orange', hex: '#f28c28', surcharge: 0.05 },
    { name: 'White',  hex: '#f2f2f2', surcharge: 0 },
    { name: 'Black',  hex: '#1a1a1a', surcharge: 0 },
  ],

  /* RULE 3: cost = filament + machine time + set-up
       filament = mass(kg) x price per kg x (1 + colour surcharge) x (1 + waste)
       machine  = print hours x machine rate
       set-up   = fixed fee per job                                                            */
  print: { infill: 20, layer: 0.2 },
  cost: { waste: 0.08, machineRatePerHour: 1.5, setupFee: 0.5, currency: '$' },
};
