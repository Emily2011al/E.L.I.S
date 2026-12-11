/* E.L.I.S. sign-in screen. Needs auth-core.js and users.js. See the honest note in auth-core.js. */
(function () {
  'use strict';
  const COLORS = ['#40E0D0', '#FFB27A', '#FFC1D6', '#FFF1A6'];
  const CFG = window.ELIS_CONFIG_EFFECTIVE ? ELIS_CONFIG_EFFECTIVE() : { cheers: ['Best Project'], words: ['Fun'] };
  const CHEERS = CFG.cheers, WORDS = CFG.words;
  /* the people list comes from users.js plus anything Emily changed on the Admin page */
  const NAMES = ELIS_AUTH.names().map((n, i) => ({ n, c: COLORS[i % 4] }));
  const $ = (s, r = document) => r.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gate = $('#gate');
  if (!gate) return;

  /* --- floating positive words (decorative) --- */
  const bg = $('.gate-bg');
  WORDS.forEach((w, i) => {
    const s = document.createElement('span');
    s.className = 'fw'; s.textContent = w;
    const side = i % 2, row = Math.floor(i / 2);        // alternate left / right columns so the words never pile up
    const x = side ? 70 + (i * 5) % 10 : 3 + (i * 7) % 10, y = 4 + (row * 100 / Math.max(8, Math.ceil(WORDS.length / 2))) % 90;
    s.style.cssText = `--x:${x}%;--y:${y}%;--s:${0.85 + (i % 4) * 0.12}rem;--c:${COLORS[i % 4]};--d:${5 + (i % 5) * 1.3}s`;
    bg.append(s);
  });

  /* --- rotating cheers --- */
  const cheer = $('#cheer'); let ci = 0;
  if (!reduce) setInterval(() => {
    cheer.classList.add('out');
    setTimeout(() => { ci = (ci + 1) % CHEERS.length; cheer.textContent = CHEERS[ci]; cheer.classList.remove('out'); }, 350);
  }, 2800);

  /* --- name tiles --- */
  const who = $('.who'), form = $('#gateForm'), nameIn = $('#gName'), pass = $('#gPass'), err = $('#gErr');
  NAMES.forEach(({ n, c }) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.dataset.name = n; b.style.setProperty('--c', c);
    b.innerHTML = `<span class="ini" aria-hidden="true">${n[0]}</span><span>${n}</span>`;
    b.onclick = () => pick(n);
    who.append(b);
  });
  function pick(n) {
    [...who.children].forEach(b => b.setAttribute('aria-checked', String(b.dataset.name === n)));
    nameIn.value = n; form.hidden = false; err.textContent = '';
    $('#gHi').textContent = `Hi ${n}! 👋 Type your password to log in.`;
    pass.value = ''; pass.focus();
  }

  /* --- show / hide password --- */
  $('#gShow').onclick = () => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password'; $('#gShow').textContent = show ? 'Hide' : 'Show'; $('#gShow').setAttribute('aria-pressed', String(show));
  };

  /* --- log in, with a short lock after too many wrong tries --- */
  let fails = 0, lockUntil = 0;
  form.onsubmit = e => {
    e.preventDefault();
    const now = Date.now();
    if (now < lockUntil) { err.textContent = `Take a deep breath 😊 Try again in ${Math.ceil((lockUntil - now) / 1000)} seconds.`; return; }
    const typed = nameIn.value.trim().toLowerCase();
    const user = NAMES.find(u => u.n.toLowerCase() === typed);
    const go = $('.gate-go'); go.disabled = true;
    setTimeout(() => {                                   // lets the button show it is working; the hashing takes a moment
      const ok = user && ELIS_AUTH.check(user.n, pass.value);
      go.disabled = false;
      ELIS_AUTH.log(user ? user.n : typed.slice(0, 20), !!ok);
      if (ok) return success(user.n);
      fails++; pass.value = ''; pass.focus();
      if (fails >= 5) { fails = 0; lockUntil = Date.now() + 30000; err.textContent = 'That is 5 tries. Take a deep breath 😊 and try again in 30 seconds.'; }
      else err.textContent = 'Oops! That name and password don\'t match. Give it another go. 💪';
    }, 30);
  };

  function success(name) {
    try { sessionStorage.setItem('elis.user', name); } catch (e) { /* private mode: still let them in for this visit */ }
    $('#gWho').textContent = `Welcome, ${name}! 🎉`;
    gate.classList.add('is-in');
    confetti();
    const enter = () => { document.documentElement.classList.add('authed'); showWho(); window.scrollTo(0, 0); };
    $('#gEnter').onclick = enter; $('#gEnter').focus();
    setTimeout(() => { if (!document.documentElement.classList.contains('authed')) enter(); }, reduce ? 1200 : 3200);
  }

  function showWho() {
    let name = ''; try { name = sessionStorage.getItem('elis.user') || ''; } catch (e) { /* ignore */ }
    const chip = $('#whoami'), out = $('#btnLogout');
    if (chip && name) { chip.textContent = `Hi, ${name} 👋`; chip.hidden = false; }
    if (window.ELIS_ADMIN) ELIS_ADMIN.refresh();
    if (out) out.onclick = () => { try { sessionStorage.removeItem('elis.user'); } catch (e) { /* ignore */ } location.reload(); };
  }
  showWho();

  /* --- confetti --- */
  function confetti() {
    const cv = $('#confetti'); if (!cv || reduce) return;
    const ctx = cv.getContext('2d'); cv.width = innerWidth; cv.height = innerHeight;
    const bits = Array.from({ length: 160 }, () => ({
      x: cv.width / 2 + (Math.random() - .5) * 200, y: cv.height * .45, vx: (Math.random() - .5) * 16, vy: -Math.random() * 15 - 4,
      r: 4 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - .5) * .4, c: COLORS[(Math.random() * 4) | 0],
    }));
    let t = 0;
    (function frame() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      bits.forEach(p => { p.vy += .32; p.x += p.vx; p.y += p.vy; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); });
      if (++t < 150) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
  }
})();
