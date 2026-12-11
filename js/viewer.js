/* E.L.I.S. tiny 3D viewer: draws shaded triangles on a 2D canvas, no libraries, works offline. */
(function (E) {
  const registry = [];
  const COLORS = ['#40E0D0', '#FFB27A', '#FFC1D6', '#FFF1A6'];   // turquoise, light orange, light pink, butter yellow
  const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const L = (() => { const v = [-0.35, -0.55, 0.75], l = Math.hypot(...v); return v.map(x => x / l); })();

  class Viewer {
    constructor(canvas) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.yaw = -0.7; this.pitch = 0.5; this.zoom = 1; this.auto = true; this.wire = false;
      this.tris = []; this.center = [0, 0, 0]; this.radius = 1; this.zmin = 0; this.drag = null;
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', e => { this.drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointermove', e => {
        if (!this.drag) return;
        this.yaw += (e.clientX - this.drag.x) * 0.01;
        this.pitch = Math.max(-0.3, Math.min(1.5, this.pitch + (e.clientY - this.drag.y) * 0.01));
        this.drag = { x: e.clientX, y: e.clientY };
      });
      const end = () => { this.drag = null; };
      canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(4, this.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });
      canvas.addEventListener('dblclick', () => this.reset());
      registry.push(this);
    }
    reset() { this.yaw = -0.7; this.pitch = 0.5; this.zoom = 1; }
    set(groups) {
      this.tris = [];
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      groups.forEach((g, gi) => g.tris.forEach(t => {
        const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        this.tris.push({ v: t, n: [nx / l, ny / l, nz / l], g: gi });
        for (let k = 0; k < 9; k += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], t[k + a]); mx[a] = Math.max(mx[a], t[k + a]); }
      }));
      if (!this.tris.length) { mn.fill(0); mx.fill(1); }
      this.center = mn.map((m, i) => (m + mx[i]) / 2);
      this.radius = Math.max(1, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2);
      this.zmin = mn[2];
    }
    draw() {
      const c = this.c, dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
      if (!W || !H) return;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      if (this.auto && !this.drag) this.yaw += 0.006;
      const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const R = this.radius, f = R * 4, sc = Math.min(W, H) / (R * 2.7) * this.zoom;
      const [cx0, cy0, cz0] = this.center;
      const proj = (x, y, z) => {
        x -= cx0; y -= cy0; z -= cz0;
        const x1 = x * cyw - y * syw, y1 = x * syw + y * cyw, y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp, s = f / (f + y2);
        return [W / 2 + x1 * s * sc, H / 2 + H * 0.03 - z2 * s * sc, y2];
      };
      // ground grid
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(64,224,208,0.16)'; ctx.beginPath();
      const gs = R * 0.4;
      for (let k = -4; k <= 4; k++) {
        let a = proj(cx0 + k * gs, cy0 - 4 * gs, this.zmin), b = proj(cx0 + k * gs, cy0 + 4 * gs, this.zmin);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        a = proj(cx0 - 4 * gs, cy0 + k * gs, this.zmin); b = proj(cx0 + 4 * gs, cy0 + k * gs, this.zmin);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      // triangles
      const polys = [];
      for (const T of this.tris) {
        const n = T.n, x1 = n[0] * cyw - n[1] * syw, y1 = n[0] * syw + n[1] * cyw, ny = y1 * cp - n[2] * sp, nz = y1 * sp + n[2] * cp;
        if (ny >= 0) continue;                                    // facing away
        const t = T.v, a = proj(t[0], t[1], t[2]), b = proj(t[3], t[4], t[5]), d = proj(t[6], t[7], t[8]);
        const dot = x1 * L[0] + ny * L[1] + nz * L[2];
        polys.push({ a, b, d, z: a[2] + b[2] + d[2], s: 0.28 + 0.72 * Math.max(0, dot), g: T.g });
      }
      polys.sort((p, q) => q.z - p.z);
      ctx.lineJoin = 'round';
      for (const p of polys) {
        const pal = this.palette || COLORS, [r, g, b] = hex(pal[p.g % pal.length]);
        const col = `rgb(${Math.round(r * p.s)},${Math.round(g * p.s)},${Math.round(b * p.s)})`;
        ctx.beginPath(); ctx.moveTo(p.a[0], p.a[1]); ctx.lineTo(p.b[0], p.b[1]); ctx.lineTo(p.d[0], p.d[1]); ctx.closePath();
        if (this.wire) { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.6; ctx.stroke(); ctx.fillStyle = 'rgba(8,24,32,0.8)'; ctx.fill(); ctx.stroke(); }
        else { ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 0.7; ctx.fill(); ctx.stroke(); }
      }
    }
  }

  (function loop() {
    for (const v of registry) if (v.c.offsetParent !== null) v.draw();
    requestAnimationFrame(loop);
  })();

  E.Viewer = Viewer;
  E.COLORS = COLORS;
})(window.ELIS);
