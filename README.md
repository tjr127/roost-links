# Roost Links

Installable phone app (PWA) for the indoor golf league. Served by GitHub Pages; all data comes from the league's Google Sheet through its Apps Script web app (`?api=data`, and POST actions `login`, `setup`, `logout`, `save`).

- `index.html` — the league page (moved from Board.html in Apps Script; `google.script.run` is provided by `app.js`).
- `app.js` — API calls, PIN sign-in, install prompts. The web app URL is at the top.
- `supabase/signin` — every PIN check (Jan 1, 2027): 5 wrong = 5 minutes, 5 more = 10, 5 more = 15, 5 more = locked until Ty unlocks it (Admin, or the League menu in the sheet). Ty's PIN is 6 to 10 digits. `signin.sql` first, then the function, then `apps-script/app-api.gs` and the app together; `signin-undo.sql` goes back.
- `app.css` — sign-in screen, install tip, phone safe areas.
- `sw.js` — network-first service worker (offline fallback only; league data is never cached).
- `manifest.webmanifest`, `icons/` — app name, colors and icon.

Page changes go live when pushed here. New data from the sheet still needs a Web.gs edit and a new Apps Script deployment version.
