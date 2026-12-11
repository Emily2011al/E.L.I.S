# E.L.I.S. — Enhanced Logistics Intelligence System

Local prototype. A camera (an iPhone to start) looks at a broken object, E.L.I.S. works out what is
missing, designs a replacement from a pre-made model, estimates strength, cost and print time, asks a
person to approve, and only then prepares STL / 3MF files for a 3D printer.

## Run it

Open `index.html` in Chrome or Edge (double-click it). No install, no build, no internet needed.

## What is real and what is simulated

| Real | Simulated (demo) |
| --- | --- |
| Camera, camera list, upload of photos and videos, scan guide | AI identification of brand / model / function |
| Measuring from a photo with a reference object | Finding the missing component automatically |
| 5 parametric models, live 3D view, STL + 3MF export | Connection to a printer |
| Weak-point checks, fit simulation, strength / mass / time / cost estimates | Print progress and fault detection |
| Approval, decline, request modification, record, history | |

Estimates use simple formulas and typical material values. They are for planning, not engineering sign-off.

## Files

```
index.html          the app
export.html         code page (view / copy files, download a local ZIP backup)
build-export.py     regenerates export.html from the source files
css/elis.css        colour scheme: turquoise, light orange, light pink, butter yellow
css/sample.css      guided sample styles
js/formulas.js      the predetermined formulas (material by area, colour, cost): change numbers here
js/sample-engine.js the three lego-like parts, the generated photos, the image maths and the 7 pipeline stages (ELIS.pipeline.impl)
js/sample-ui.js     the guided sample screens (Try the sample)
presentation.html   the team slide deck (opened from the Presentation module)
css/gate.css        sign-in screen
js/auth-core.js     sign-in core: salted, stretched SHA-256 (no plain passwords anywhere)
js/users.js         the sign-in hashes (generated; edited through the Admin page)
js/config.js        sign-in screen wording (edited through the Admin page)
js/admin.js         Admin module (Emily only); add panels with ELIS_ADMIN.register(...)
js/gate.js          sign-in screen behaviour
js/util.js          helpers, minimal ZIP writer
js/models.js        parametric models, materials, estimators, STL / 3MF exporters
js/viewer.js        3D viewer (canvas, no libraries)
js/ai-adapter.js    DEMO analysis + the contract a real adapter must follow
js/app.js           interface logic
assets/elis-logo.svg
```

After changing any file, run `python build-export.py` so `export.html` shows the latest code.

## Sign-in and Admin

The first screen asks who you are (Emily, Luke, Isabella or Shamile) and checks the password. Only Emily sees
the **Admin** page: set or reset passwords, add or remove people, edit the sign-in words, see sign-in activity,
and download the changed files to publish. **This is a friendly front door, not real security**: the site is
public static files. Real security needs a server (next phase).

## Source control

Not on GitHub yet, by choice. Everything is local files. The code page can download a ZIP backup.
When you decide to use GitHub, the project is already laid out for it (`.gitignore`, `README.md`).

## Next phase

1. Real web page served over https (needed for the iPhone browser camera).
2. A small server that calls a vision model through the contract in `js/ai-adapter.js`
   (never put an API key in the page).
3. One real printer connector and a real slicer.
