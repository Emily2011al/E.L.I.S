/* E.L.I.S. Admin module. Only Emily sees and opens it.

   HONEST NOTE: "only Emily" is enforced in this page, which is fine for a friendly school project but it is not
   bank-grade security: the site is public static files. What really decides what everyone sees is who can change
   the files on Emily's GitHub account. Changes made here are saved in THIS browser; use "Publish" to download the
   files and upload them to GitHub so everyone gets them.

   Adding a new admin feature later: call ELIS_ADMIN.register({ id, title, render(box, ctx) }) from any script that
   loads after this file. ctx.confirm() asks Emily's password (returns true/false), ctx.rerender() redraws the page,
   ctx.dirty() marks "saved here, not published yet". */
(function () {
  'use strict';
  const A = window.ELIS_AUTH;
  if (!A) return;
  const panels = [];
  let badTries = 0, lockUntil = 0;

  const isAdmin = () => { try { return sessionStorage.getItem('elis.user') === 'Emily'; } catch (e) { return false; } };
  function register(p) { panels.push(p); }

  /* ---- shared helpers ---- */
  function confirmPw() {
    const f = document.getElementById('adPw'), now = Date.now();
    if (now < lockUntil) { toast(`Too many wrong tries. Wait ${Math.ceil((lockUntil - now) / 1000)} seconds.`, 'warn'); return false; }
    if (!f.value) { toast('Type your password in the box at the top first.', 'warn'); f.focus(); return false; }
    if (!A.check('Emily', f.value)) {
      f.value = '';
      if (++badTries >= 5) { badTries = 0; lockUntil = Date.now() + 30000; toast('That is 5 wrong tries. Locked for 30 seconds.', 'bad'); }
      else toast('That is not Emily\'s password, so nothing was changed.', 'bad');
      return false;
    }
    badTries = 0; f.value = ''; return true;
  }
  const saveUsers = o => localStorage.setItem('elis.users', JSON.stringify(o));
  const ctx = {
    confirm: confirmPw, rerender: () => render(),
    dirty() { try { localStorage.setItem('elis.dirty', '1'); } catch (e) { /* ignore */ } const b = document.getElementById('adDirty'); if (b) b.hidden = false; },
  };
  const validName = n => /^[A-Za-z]{2,20}$/.test(n);
  const validPw = (n, p) => p.length >= 6 && p.toLowerCase() !== n.toLowerCase();

  /* ---- panel: people & passwords ---- */
  register({
    id: 'people', title: 'People & passwords',
    render(box) {
      const users = A.users(), names = Object.keys(users);
      box.append(h('p', { class: 'mut sm' }, 'Set a new password for someone, add a new person, or remove one. Passwords are turned into hashes right here and are never stored or shown.'));
      const rows = names.map(n => {
        const pw = h('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password', 'aria-label': 'New password for ' + n });
        return h('tr', {},
          h('td', {}, h('b', {}, n), n === 'Emily' ? h('span', { class: 'tag real', style: 'margin-left:.5rem' }, 'admin') : ''),
          h('td', {}, pw),
          h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => {
            if (!validPw(n, pw.value)) { toast('A password needs at least 6 characters and must not be just the name.', 'warn'); return; }
            if (!confirmPw()) return;
            const l = A.localUsers(); l[n] = A.hashLogin(n, pw.value); saveUsers(l); ctx.dirty(); toast(`New password saved for ${n}.`); render();
          } }, 'Set password')),
          h('td', {}, n === 'Emily' ? '' : h('button', { class: 'btn ghost sm', onclick: () => {
            if (!confirm(`Remove ${n}? They will not be able to log in.`)) return;
            if (!confirmPw()) return;
            const l = A.localUsers(); l[n] = null; saveUsers(l); ctx.dirty(); toast(`${n} removed.`); render();
          } }, 'Remove')));
      });
      box.append(h('div', { class: 'tablewrap' }, h('table', {}, h('tr', {}, ...['Name', 'New password', '', ''].map(t => h('th', {}, t))), ...rows)));
      box.append(h('h3', {}, 'Add a person'));
      const nn = h('input', { type: 'text', placeholder: 'First name (letters only)', autocomplete: 'off', 'aria-label': 'New person name' });
      const np = h('input', { type: 'password', placeholder: 'Password (6+ characters)', autocomplete: 'new-password', 'aria-label': 'New person password' });
      box.append(h('div', { class: 'row' }, h('label', {}, 'Name', nn), h('label', {}, 'Password', np),
        h('button', { class: 'btn', onclick: () => {
          const n = nn.value.trim(), name = n.charAt(0).toUpperCase() + n.slice(1);
          if (!validName(n)) { toast('Use 2 to 20 letters for the name.', 'warn'); return; }
          if (names.some(x => x.toLowerCase() === name.toLowerCase())) { toast('That name already exists.', 'warn'); return; }
          if (!validPw(name, np.value)) { toast('A password needs at least 6 characters and must not be just the name.', 'warn'); return; }
          if (!confirmPw()) return;
          const l = A.localUsers(); l[name] = A.hashLogin(name, np.value); saveUsers(l); ctx.dirty(); toast(`${name} added.`); render();
        } }, 'Add person')));
    },
  });

  /* ---- panel: sign-in screen wording ---- */
  register({
    id: 'messages', title: 'Sign-in screen words',
    render(box) {
      const cfg = ELIS_CONFIG_EFFECTIVE();
      const c = h('textarea', { rows: 7, 'aria-label': 'Cheer sentences' }, cfg.cheers.join('\n'));
      const w = h('textarea', { rows: 5, 'aria-label': 'Floating words' }, cfg.words.join('\n'));
      box.append(h('p', { class: 'mut sm' }, 'One per line. The cheers rotate in the yellow-pink badge; the words float around the page.'),
        h('label', {}, 'Cheer sentences', c), h('label', { style: 'margin-top:.6rem' }, 'Floating words', w),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => {
            const cl = c.value.split('\n').map(s => s.trim()).filter(Boolean), wl = w.value.split('\n').map(s => s.trim()).filter(Boolean);
            if (!cl.length || !wl.length) { toast('Keep at least one line in each box.', 'warn'); return; }
            if (!confirmPw()) return;
            localStorage.setItem('elis.config', JSON.stringify({ cheers: cl.slice(0, 30), words: wl.slice(0, 40) })); ctx.dirty(); toast('Saved. You will see it the next time the sign-in screen opens.');
          } }, 'Save words'),
          h('button', { class: 'btn ghost', onclick: () => { if (!confirmPw()) return; localStorage.removeItem('elis.config'); ctx.dirty(); toast('Back to the original words.'); render(); } }, 'Reset to original')));
    },
  });

  /* ---- panel: activity ---- */
  register({
    id: 'activity', title: 'Sign-in activity on this computer',
    render(box) {
      let a = []; try { a = JSON.parse(localStorage.getItem('elis.log') || '[]'); } catch (e) { /* ignore */ }
      if (!a.length) box.append(h('p', { class: 'empty' }, 'No sign-ins recorded on this computer yet.'));
      else box.append(h('div', { class: 'tablewrap' }, h('table', {}, h('tr', {}, ...['When', 'Name', 'Result'].map(t => h('th', {}, t))),
        ...a.slice(0, 15).map(r => h('tr', {}, h('td', {}, new Date(r.t).toLocaleString()), h('td', {}, r.name), h('td', {}, h('span', { class: 'tag ' + (r.ok ? 'ok' : 'bad') }, r.ok ? 'signed in' : 'wrong password')))))));
      box.append(h('p', { class: 'mut sm' }, 'Only this browser records its own sign-ins. Passwords are never recorded.'),
        h('button', { class: 'btn ghost sm', onclick: () => { localStorage.removeItem('elis.log'); render(); } }, 'Clear activity'));
    },
  });

  /* ---- panel: publish ---- */
  register({
    id: 'publish', title: 'Publish changes to everyone',
    render(box) {
      box.append(h('p', {}, 'Changes you make here are saved in this browser only. To give them to everyone, download these two files and replace the files with the same names in the ', h('code', {}, 'js'), ' folder of the project on GitHub.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => download('users.js', `/* Generated sign-in hashes (salted, stretched SHA-256). No passwords are stored here. See auth-core.js. */\nwindow.ELIS_USERS = ${JSON.stringify(A.users(), null, 2)};\n`, 'text/javascript') }, 'Download users.js'),
          h('button', { class: 'btn or', onclick: () => {
            const c = ELIS_CONFIG_EFFECTIVE();
            download('config.js', `/* E.L.I.S. sign-in screen wording. Emily can change this from the Admin page and download a new copy of this file. */\nwindow.ELIS_CONFIG = ${JSON.stringify(c, null, 2)};\n/* what this browser actually shows: the file above, unless Emily saved changes on this computer */\nwindow.ELIS_CONFIG_EFFECTIVE = function () {\n  let o = {};\n  try { o = JSON.parse(localStorage.getItem('elis.config') || '{}'); } catch (e) { /* ignore */ }\n  return { cheers: o.cheers && o.cheers.length ? o.cheers : ELIS_CONFIG.cheers, words: o.words && o.words.length ? o.words : ELIS_CONFIG.words };\n};\n`, 'text/javascript');
          } }, 'Download config.js')),
        h('p', { class: 'mut sm' }, 'After the files are on GitHub, the saved changes in this browser are no longer needed.'),
        h('button', { class: 'btn ghost sm', onclick: () => {
          if (!confirm('Forget the changes saved in this browser and go back to the published files?')) return;
          if (!confirmPw()) return;
          localStorage.removeItem('elis.users'); localStorage.removeItem('elis.config'); localStorage.removeItem('elis.dirty'); toast('This browser now matches the published files.'); render();
        } }, 'Forget changes saved in this browser'));
    },
  });

  /* ---- page ---- */
  function render() {
    const root = document.getElementById('adminBody');
    if (!root) return;
    root.innerHTML = '';
    if (!isAdmin()) { root.append(h('div', { class: 'lock' }, '🔒 Only Emily can open the Admin page.')); return; }
    let dirty = false; try { dirty = !!localStorage.getItem('elis.dirty'); } catch (e) { /* ignore */ }
    root.append(
      h('div', { class: 'banner', id: 'adDirty', hidden: !dirty }, '⚠ You have changes saved in this browser that are not published yet. Use "Publish" at the bottom.'),
      h('div', { class: 'panel' }, h('label', {}, 'Confirm with your password (Emily). Needed for every change on this page.',
        h('input', { type: 'password', id: 'adPw', autocomplete: 'current-password', placeholder: 'Emily\'s password' }))));
    panels.forEach(p => { const box = h('div', { class: 'panel', id: 'ad-' + p.id }, h('h2', {}, p.title)); root.append(box); p.render(box, ctx); });
  }

  /* show or hide the Admin button for whoever is signed in */
  function refresh() {
    const b = document.getElementById('navAdmin');
    if (b) b.hidden = !isAdmin();
    if (!isAdmin() && document.getElementById('view-admin') && document.getElementById('view-admin').classList.contains('on')) document.querySelector('[data-view=scan]').click();
  }
  window.ELIS_ADMIN = { register, render, refresh, isAdmin };
  const navBtn = document.getElementById('navAdmin');
  if (navBtn) navBtn.addEventListener('click', () => setTimeout(render, 0));   // draw the page whenever the Admin tab is opened
  refresh();
})();
