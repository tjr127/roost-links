// Makes the TEST app from the real app's files: node testapp/build.mjs  ->  dist-test/
// Stops with an error if the app changed so much that a swap no longer fits, rather than shipping a half-guarded copy.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), out = path.join(root, 'dist-test'), build = String(Date.now());
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const swap = (s, a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) throw new Error(`expected ${n} of ${JSON.stringify(a)}, found ${c}`); return s.split(a).join(b); };
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
let h = read('index.html');
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://script.google.com https://script.googleusercontent.com https://mrnoxorwnhudckkipuzj.supabase.co; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'";
h = swap(h, '<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="robots" content="noindex">\n<script src="made-rules.js?v=${build}"></script>\n<script src="madeup.js?v=${build}"></script>\n<script src="guard.js?v=${build}"></script>`);
h = swap(h, '<title>Roost Golf</title>', '<title>Roost TEST</title>');
h = swap(h, 'name="apple-mobile-web-app-title" content="Roost Golf"', 'name="apple-mobile-web-app-title" content="Roost TEST"');
const ver = h.match(/<meta name="rl-version" content="v(\d+), updated [A-Z][a-z]{2} \d+">/), swv = read('sw.js').match(/'roost-links-v(\d+)'/);
if (!ver || !swv || ver[1] !== swv[1]) throw new Error('the version in index.html (rl-version) and sw.js must match');
h = swap(h, 'name="rl-version" content="', 'name="rl-version" content="TEST ');
h = swap(h, '<h1>Roost Golf</h1>', '<h1>Roost TEST</h1>');
h = swap(h, '<script src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" defer></script>\n', '');
const live = h.match(/<script src="live\.js\?v=\d+"><\/script>\n/g); if (live?.length !== 1) throw new Error('live.js tag');
h = h.replace(live[0], '');   // live scores of the real night: not here
h = swap(h, '</head>', `<link rel="stylesheet" href="test.css?v=${build}">\n</head>`);
fs.writeFileSync(path.join(out, 'index.html'), h);
const used = [...h.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))\?v=/g)].map((m) => m[1]).filter((f) => !['guard.js', 'test.css', 'madeup.js', 'made-rules.js'].includes(f));
for (const f of used) {
  let s = read(f);
  if (f === 'app.js') { s = swap(s, 'Who are you?', 'View the practice night as', s.split('Who are you?').length - 1); s = swap(s, "Just looking (you can\\'t pick a tee time or enter scores)", 'Just looking'); s = swap(s, "'Signed in as <b>'", "'Viewing as <b>'"); s = swap(s, 'Install Roost Golf', 'Install Roost TEST', 2); s = swap(s, '>Roost Golf</div>', '>Roost TEST</div>'); s = swap(s, '>Sign out</button>', '>Switch player</button>'); }
  if (f.endsWith('.css')) s = s.replaceAll('env(safe-area-inset-top)', '0px');   // the TEST bar already clears the notch
  fs.writeFileSync(path.join(out, f), s);
}
// The made-up night runs the real rules: the server's head-to-head check, and live.js's team math with every game switched on.
const lj = read('live.js'), a0 = lj.indexOf('  function rnd(v, p)'), a1 = lj.indexOf('  function badge(on)'); if (a0 < 0 || a1 < a0) throw new Error('live.js team math');
fs.writeFileSync(path.join(out, 'made-rules.js'), read('apps-script/night-setup.gs').split('\n').filter(l => /^(var SIX_HOLES_ =|\[10, 12, 15, 16\]\.forEach)/.test(l)).join('\n') + '\n' + read('apps-script/night-h2h.gs') + '\n' + read('apps-script/ctp.gs').split('// ---------- Google side ----------')[0] + '\nvar madeTeams = (function () {\n' + swap(lj.slice(a0, a1), '!GAMES[td.game] || ', '') + '\n  return liveVegas;\n})();\n');
for (const f of ['guard.js', 'test.css', 'madeup.js', 'par3-regular.json']) fs.copyFileSync(path.join(here, f), path.join(out, f));
fs.writeFileSync(path.join(out, 'sw.js'), swap(fs.readFileSync(path.join(here, 'sw.js'), 'utf8'), '__BUILD__', build));
const m = JSON.parse(read('manifest.webmanifest')); m.id = './?test'; m.name = m.short_name = 'Roost TEST'; m.description = 'Practice copy of Roost Golf. Nothing is saved.'; m.theme_color = '#F5B301';
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(m, null, 2));
for (const f of fs.readdirSync(path.join(root, 'icons'))) { const t = path.join(here, 'icons', f); fs.copyFileSync(fs.existsSync(t) ? t : path.join(root, 'icons', f), path.join(out, 'icons', f)); }
console.log('built', out, used.length, 'files');
