"""Regenerates export.html: a page that shows every source file with Copy / Download buttons,
and a Download-all-as-ZIP button for a local backup. No GitHub steps yet (by choice).
Run:  python build-export.py"""
import json, pathlib

root = pathlib.Path(__file__).parent
files = ['index.html', 'presentation.html', 'css/elis.css', 'css/gate.css', 'css/sample.css', 'js/formulas.js', 'js/sample-engine.js', 'js/sample-ui.js', 'js/util.js', 'js/models.js', 'js/viewer.js', 'js/ai-adapter.js', 'js/app.js',
         'js/auth-core.js', 'js/users.js', 'js/config.js', 'js/admin.js', 'js/gate.js',
         'assets/elis-logo.svg', 'README.md', '.gitignore', 'build-export.py']
data = [{'name': f, 'text': (root / f).read_text(encoding='utf-8')} for f in files]
blob = json.dumps(data).replace('</', '<\\/')

page = r'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>E.L.I.S. — Code (local copy)</title>
<meta name="robots" content="noindex, nofollow"><link rel="icon" href="assets/elis-logo.svg" type="image/svg+xml"><link rel="stylesheet" href="css/elis.css">
<script>try { if (!sessionStorage.getItem('elis.user')) location.replace('index.html'); } catch (e) { location.replace('index.html'); }</script>
<style>main{max-width:1000px;margin:0 auto;padding:1.4rem 1.2rem 3rem;position:relative;z-index:1}.app{display:block}
.fcard summary{display:flex;gap:.8rem;align-items:center;flex-wrap:wrap;cursor:pointer}.fcard pre{max-height:420px}</style></head>
<body>
<header class="top"><a class="brand" href="index.html"><img class="logo" src="assets/elis-logo.svg" alt=""><div><b class="word">E.L.I.S</b><span>Code export</span></div></a><div class="spacer"></div><a class="btn ghost sm" href="index.html">← Back to the app</a></header>
<main>
<h1>Code <em>(local copy)</em></h1>
<p class="lead">This is the coding component of E.L.I.S., kept on its own page. Everything the app runs on is listed below. Nothing here is sent anywhere: it is all local files for now.</p>

<div class="panel"><h2>Local backup (optional, about 10 seconds)</h2>
<p>This downloads one ZIP with every file in the right folders. The live project is the <code>elis</code> folder you opened this page from.</p>
<div class="row"><button class="btn" id="zipAll">Download elis-source.zip</button><span class="mut sm" id="zipInfo"></span></div>
<p class="mut sm">To restore from it, right-click the ZIP, choose <b>Extract All</b>, and change the end of the path to <b>\elis</b> on your Desktop (so the folder is <code>Desktop\elis</code>).</p></div>

<div class="panel"><h2>The source files</h2><p class="mut sm" id="fileCount"></p><div id="files"></div></div>
</main>
<script src="js/util.js"></script>
<script type="application/json" id="src">__BLOB__</script>
<script>
const FILES = JSON.parse(document.getElementById('src').textContent);
const box = document.getElementById('files');
document.getElementById('fileCount').textContent = FILES.length + ' files, ' + FILES.reduce((a, f) => a + f.text.length, 0).toLocaleString() + ' characters.';
FILES.forEach(f => {
  const lines = f.text.split('\n').length;
  const pre = h('pre', {}); pre.textContent = f.text;
  const copy = h('button', { class: 'btn ghost sm', onclick: async e => { e.preventDefault(); try { await navigator.clipboard.writeText(f.text); toast('Copied ' + f.name); } catch (x) { toast('Copy was blocked: use Download instead.', 'warn'); } } }, 'Copy');
  const dl = h('button', { class: 'btn ghost sm', onclick: e => { e.preventDefault(); download(f.name.split('/').pop(), f.text, 'text/plain'); } }, 'Download');
  box.append(h('details', { class: 'fcard' }, h('summary', {}, h('b', {}, f.name), h('span', { class: 'mut sm' }, lines + ' lines'), copy, dl), pre));
});
document.getElementById('zipAll').onclick = () => {
  const blob = makeZip(FILES.map(f => ({ name: f.name, data: f.text })));
  download('elis-source.zip', blob);
  document.getElementById('zipInfo').textContent = 'Downloaded ' + FILES.length + ' files.';
};
</script></body></html>
'''
(root / 'export.html').write_text(page.replace('__BLOB__', blob), encoding='utf-8')
print('export.html written,', len(files), 'files embedded')
