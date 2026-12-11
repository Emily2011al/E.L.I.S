/* E.L.I.S. sign-in core: hashing only, no page access (so it can be tested outside a browser).

   HONEST NOTE: this is a friendly front door for a school project, not real security.
   The site is a public static page, so anyone can read this code. Passwords are stored as salted,
   repeated SHA-256 hashes (never as plain text), which stops casual peeking, but a short guessable
   password can still be found by someone who really tries. Do not put anything secret behind it.
   Real security needs a server that checks the password (a later phase).

   SHA-256 is written out here on purpose: the browser's built-in crypto is only available on secure
   (https) pages, and this site must also work before https is switched on and from a local file. */
(function (root) {
  const K = new Uint32Array(64), H0 = new Uint32Array(8);
  (function () {
    const isPrime = x => { for (let d = 2; d * d <= x; d++) if (x % d === 0) return false; return true; };
    const frac = x => Math.floor((x - Math.floor(x)) * 4294967296);
    for (let n = 2, i = 0; i < 64; n++) {
      if (!isPrime(n)) continue;
      if (i < 8) H0[i] = frac(Math.sqrt(n));
      K[i++] = frac(Math.cbrt(n));
    }
  })();

  function sha256(data) {
    const l = data.length, padLen = ((l + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(padLen); buf.set(data); buf[l] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor(l * 8 / 4294967296)); dv.setUint32(padLen - 4, (l * 8) >>> 0);
    const H = Uint32Array.from(H0), w = new Uint32Array(64);
    for (let o = 0; o < padLen; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
    return out;
  }

  const SALT = 'elis-school-project-2026', ROUNDS = 20000;
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

  /* salted + stretched hash of (name, password): 20,000 rounds make each guess cost a little work */
  function hashLogin(name, password) {
    const enc = new TextEncoder(), salt = enc.encode(SALT);
    let h = sha256(enc.encode(SALT + '|' + name + '|' + password));
    for (let i = 0; i < ROUNDS; i++) {
      const b = new Uint8Array(h.length + salt.length); b.set(h); b.set(salt, h.length);
      h = sha256(b);
    }
    return hex(h);
  }

  /* users = the shipped hashes (users.js) + any changes Emily saved in this browser (admin page) */
  function localUsers() { try { return JSON.parse(localStorage.getItem('elis.users') || '{}'); } catch (e) { return {}; } }
  function users() {
    const o = Object.assign({}, root.ELIS_USERS || {}), l = localUsers();
    for (const k of Object.keys(l)) { if (l[k] === null) delete o[k]; else o[k] = l[k]; }
    return o;
  }
  function log(name, ok) {                       // sign-in activity on this browser only; never stores passwords
    try {
      const a = JSON.parse(localStorage.getItem('elis.log') || '[]');
      a.unshift({ t: Date.now(), name: String(name).slice(0, 30), ok: !!ok });
      localStorage.setItem('elis.log', JSON.stringify(a.slice(0, 50)));
    } catch (e) { /* ignore */ }
  }

  root.ELIS_AUTH = {
    sha256, hashLogin, users, localUsers, log,
    names() { return Object.keys(users()); },
    check(name, password) {
      const u = users();
      return Object.prototype.hasOwnProperty.call(u, name) && u[name] === hashLogin(name, password);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
