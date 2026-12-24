---
name: run-desktop
description: Run, start, launch, drive or screenshot the Facturier desktop app (apps/desktop, Next.js renderer of the Electron client) on a throwaway SQLite database with the network cut off; go through setup/login and open sidebar sections (Clients, Factures, Devis, Gestion de stock...) to see a change working in the real app.
---

# Run Facturier desktop (apps/desktop)

All paths are relative to `apps/desktop/`. Verified on Windows 11 (Git Bash for these
commands), Node 22, Next.js 16.4.3 (webpack), Playwright 1.63, on 2026-12-24.

The app is driven in its **Next.js renderer**, not inside Electron: the existing launcher
`tests/audit-08/tools/launch-app.mjs` starts `next dev` on a **temporary database** with
Supabase/AI/SMTP neutralised and a network guard; then
`.claude/skills/run-desktop/driver.mjs` (Playwright, headless Chromium) gets into the app
and screenshots the sections you ask for. Never use `npm run dev` for an agent run: it reads
`.env.local` (real Cloud keys) and the real local database.

## Prerequisites

Nothing to install: `playwright` and its Chromium are already in the root `node_modules` and
`%LOCALAPPDATA%\ms-playwright`. Free RAM is often below 1 GB on this machine: run one server,
nothing heavy alongside.

## Run (agent path)

1. Launch the server **in the background** (Bash `run_in_background: true`). `D` must be a
   new directory **outside the repo** (scratchpad); the database, backups and `next-dev.log`
   go there.

```bash
cd apps/desktop && node tests/audit-08/tools/launch-app.mjs --dir "$D" --port 3108
```

2. Wait for the ready line (seconds; it prints `serveur terminé` instead if it died):

```bash
until grep -qE "Ready in|EADDRINUSE|already running|serveur terminé" "$D/next-dev.log" 2>/dev/null; do sleep 1; done; grep -E "Ready in|EADDRINUSE|already running|serveur terminé" "$D/next-dev.log"
```

3. Drive it. `--nav` takes **sidebar labels** (without their counter badge), comma-separated:

```bash
cd apps/desktop && node .claude/skills/run-desktop/driver.mjs --base http://localhost:3108 --out "$D/shots-1" --nav "Clients,Factures"
```

   - Fresh `D` → lands on `/setup`, fills the 2-step wizard (company "Entreprise Démo Run",
     admin `admin.demo@example.invalid` / `DemoRun2026x`).
   - Same `D` again → lands on `/login` and signs in with those credentials.
   - Output: `<out>/NN-<step>.png`, `<out>/report.json` (`ok`, `consoleErrors`, `finalUrl`).
     Exit 0 = all steps passed; exit 1 = `<out>/FAILED.png` + `error` in the report.
   - Other flags: `--email`, `--password`, `--timeout <s>` (default 240, wait for the
     dashboard), `--headed`.
   - **Open the PNGs and look at them.** First run took ~37 s on a fresh server (compiles).

   Sidebar labels seen: Tableau de bord, Livre des comptes, Factures, Devis, Avoirs, Clients,
   Services, Gestion de stock, Utilisateurs, Journal d'audit, Paramètres.

4. Stop **your** server: the launcher watches for a `STOP` file and kills only its own tree.

```bash
touch "$D/STOP"; sleep 4; tail -1 "$D/next-dev.log"; netstat -ano | grep ":3108 .*LISTEN" || echo "port 3108 free"
```

   `serveur terminé code=1` is normal (forced `taskkill /F`).

### With an existing user (copy of the real database)

To log in with an account that already exists, run on a **copy** of the dev database
(`data/database.sqlite` + its `-wal`/`-shm`: without the WAL the latest rows are missing).
Never point the launcher at `data/` itself (it refuses anyway). The copy is migrated in place
(v13 → v14 on 2026-12-24); the original stays untouched. Passwords are bcrypt, so the
launcher's dummy `PASSWORD_SALT` does not matter (it only verifies legacy SHA-256 hashes).

```bash
cd apps/desktop && mkdir -p "$D" && cp data/database.sqlite "$D/existing.sqlite" && cp data/database.sqlite-wal "$D/existing.sqlite-wal" && cp data/database.sqlite-shm "$D/existing.sqlite-shm"
cd apps/desktop && node tests/audit-08/tools/launch-app.mjs --dir "$D" --port 3108 --db existing.sqlite
```

Then step 2, and step 3 with the account (ask the user for it; don't commit it):

```bash
cd apps/desktop && node .claude/skills/run-desktop/driver.mjs --base http://localhost:3108 --out "$D/shots-existing" --email '<email>' --password '<password>' --nav "Clients,Factures,Gestion de stock,Utilisateurs"
```

To go deeper than screenshots (fill a form, create a client), copy the driver's pattern:
`getByRole('button', { name: /^Factures(\s*\d+)?$/ })`, `getByRole('textbox', { name })`.

## Run (human path)

`npm run dev` (port 3000, real `.env.local` and real data) then a browser, or Electron via
`npm run dev:electron`. Not used by agents; Electron was not launched for this skill.

## Test

From **PowerShell** in `apps/desktop` (under Git Bash Vitest fails before any test):

```powershell
npx vitest run tests/unit/amount-in-words.test.ts
```

## Gotchas

- **Single-page shell: the URL stays `/`.** Sections are sidebar **buttons**, not links:
  `getByRole('link', { name: 'Clients' })` matches nothing, and `text=Clients` is ambiguous
  (the dashboard has a "Top Clients" card). Use `getByRole('button', { name })`.
- **Sidebar buttons get counter badges once there is data**: their accessible name becomes
  "Factures 12", "Avoirs 4", "Gestion de stock 2", so an `exact: true` match on "Factures" works
  on an empty database and times out on real data. The driver matches `^label(\s*\d+)?$`.
- **White page for ~30 s right after "Lancer Facturier"** (and on first visit of any section):
  that is `next dev` compiling the route on a low-RAM machine, not a crash. Watch
  `next-dev.log` for `○ Compiling /page ...` then `GET / 200`.
- **Fake hydration error from screenshots.** Playwright's default `caret: 'hide'` injects
  `caret-color: transparent` into inputs; screenshotting `/login` before hydration then makes
  React log "A tree hydrated but some attributes ... didn't match". The driver passes
  `caret: 'initial'`; keep it if you add screenshots.
- **Sections fade in** and the clicked sidebar button keeps a hover style: screenshot too early
  and the page is half-transparent. The driver parks the mouse and waits 1.2 s.
- **One `next dev` per project**: a second one refuses to start ("Another next dev server is
  already running", seen in earlier sessions). If the user already runs one, do not stop it; ask.
- **Desktop refuses superadmin**: an email containing `superadmin` (or role superadmin) is
  redirected to `/login?error=forbidden` (read in `app/page.tsx`, not triggered). Don't pick such a test email.
- **Wrong password = silent timeout**, no error in the report beyond the wait: run with
  `--timeout 20` when testing login failures.
- **Playwright MCP is a poor substitute here**: it refuses to write screenshots outside the
  repo and drops `.playwright-mcp/` + PNGs in the repo root. Use the driver.
- The only console error on a fresh run is the benign `favicon.ico` 404.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Driver `FAILED: locator.fill ... waiting for locator('#username')`, report shows `ERR_CONTENT_LENGTH_MISMATCH` + `ChunkLoadError: Loading chunk app/layout failed` | Dev server sent a truncated chunk (seen with ~650 MB free RAM). Not an app bug: run the driver again on the same server. |
| Driver `FAILED: ... waiting for getByRole('button', { name: 'Tableau de bord' })` | Wrong credentials for that `D`, or the dashboard compile exceeded `--timeout`. Open `FAILED.png`; use a fresh `D` to get the setup path. |
| Vitest: "Cannot read properties of undefined (reading 'config')" on every file | You ran it from Git Bash; use PowerShell (seen 2026-11-17). |
