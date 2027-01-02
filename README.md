# CrowdNote

React frontend (`src/`) plus a small PHP + MySQL API (`api/`). Both deploy to
https://crowdnote.colinmatti.com when `main` changes (see `.github/workflows/deploy.yml`):
the site at `/`, the API at `/api/`.

## Backend

- **Endpoints:** each folder in `api/` is one endpoint (`signup`, `login`, `logout`, `me`, `concerts`,
  `concert?id=`, `festivals`, `festival?id=`, `setlist`, `artist-image`). Shared code is in `api/lib/`.
- **Logins:** PHP sessions (an HttpOnly cookie). Passwords are stored with `password_hash`. Every concert and
  festival query is limited to the logged-in user.
- **Database schema:** `db/schema.sql` (MySQL 8). Production is the SiteGround database `dbblhpoqpqogsc`.
- **Config and secrets are not in this repo.** The API reads a MySQL-style option file:
  `~/.crowdnote-db.cnf` on the server (outside `public_html`), or the file named by `CROWDNOTE_CONFIG` locally.

  ```ini
  [client]
  user=...
  password=...
  database=...
  host=localhost          # or socket=/path/to/mysql.sock

  [crowdnote]
  session_dir=/home/<account>/.crowdnote-sessions
  setlistfm_key=...       # https://api.setlist.fm/docs/1.0/index.html
  beta_setlistfm_import=... # who can import from setlist.fm: usernames with commas between them, or *
  ticketmaster_key=...    # https://developer.ticketmaster.com (also powers Discover)
  apns_key_id=...         # notifications on the iPhone app: a "Sandbox & Production" key for "Apple Push Notifications service (APNs)", made at
  apns_private_key_file=... # developer.apple.com > Keys, and the path to its .p8 file, outside public_html (see api/lib/push.php)
  fcm_service_account_file=... # notifications on the Android app: the path to a service account's JSON key, outside public_html (see api/lib/fcm.php)
  # Browser notifications need no setup: the site makes its own key. See "Background work" for price drops, reminders and emails.
  spotify_client_id=...   # optional, for Connect Spotify: an app at https://developer.spotify.com/dashboard
  spotify_client_secret=...
  ```

  For Connect Spotify, add `https://crowdnote.colinmatti.com/spotify/callback` as a Redirect URI in the Spotify app.
  A new Spotify app starts in Spotify's Personal tier (formerly Development Mode): the owner needs Spotify Premium, and
  only the owner plus up to five people added under **User Management** can connect. Anyone else gets a
  "Spotify didn't let CrowdNote in yet" message, and Discover still works from their shows. Opening it to everyone
  needs Spotify's Business tier (a registered business, verified by Spotify).

### Developing locally

Everything runs on your Mac against a local **development database** (`crowdnote_dev` in MAMP's MySQL),
never the production one. You need MAMP installed; the app doesn't need to be open.

| Command | What it does |
|---|---|
| `npm run dev` | The whole app with live reload at http://localhost:3000. Starts MAMP's MySQL if needed, creates the dev database and a demo account the first time, and runs the PHP API on port 8787 (log in `.dev/api.log`). Ctrl+C stops it all. |
| `npm run preview` | The production build served the way SiteGround serves it, at http://localhost:8090. Use it for a last check before pushing. |
| `npm run test:api` | 39 end-to-end API checks (signup, login, permissions between accounts, validation, routing) against the dev database. |
| `npm run dev:reset-db` | Wipes the dev database and recreates the tables and the demo accounts. |
| `npm run dev:db` | Opens a `mysql` prompt on the dev database. |

**Demo logins:** `demouser` / `demo-password` has 5 concerts (3 past, 2 upcoming) and 2 festivals, dated
relative to today. `demofriend` / `demo-password` (Sam Rivera) is a second account for trying friends and shared stubs: it's
`demouser`'s friend and has invited `demouser` to `demouser`'s most recent past show, rated it and left a comment. Either account is added
again on the next `npm run dev` if it's missing.

The local config is `~/.config/crowdnote/local-dev.cnf` (created on first run, MAMP's default `root`/`root` login).
Add `ticketmaster_key` / `setlistfm_key` there to get artist photos, setlists and Discover locally. To try Connect
Spotify locally, add the Spotify keys, register `http://127.0.0.1:3000/spotify/callback` in the Spotify app, and open
the app at `http://127.0.0.1:3000` (Spotify doesn't accept `localhost`). `scripts/mock-providers.php` stands in for
Spotify in the API tests. The scripts refuse to touch
any database whose name doesn't end in `_dev`.

A typical change: `npm run dev` and work in the browser → `npm run test:api` → `npm run preview` →
push a branch and open a PR. The PR build checks it compiles; merging to `main` deploys.

### Background work

Price drops, show reminders, new shows near people and the notification emails are done by `api/lib/notify-worker.php`. It starts
itself, at most every 10 minutes, when someone has CrowdNote open. So that it also runs when nobody does, add a cron job in
SiteGround's Site Tools (Devs > Cron Jobs), every 15 minutes:

    /usr/local/bin/php82 ~/www/crowdnote.colinmatti.com/public_html/api/lib/notify-worker.php

To see what it would do locally: `CROWDNOTE_CONFIG=~/.config/crowdnote/local-dev.cnf php api/lib/notify-worker.php` (emails go to `mail_dir`).

### Backups

`bash scripts/backup.sh install` makes this Mac copy the live database and uploads to `~/CrowdNote-backups/` once a day, and keep each copy
for 30 days. It checks every hour, so a day when the Mac was asleep is caught up later. Its settings go in
`~/.config/crowdnote/backup.cnf` (see the top of the script). They hold people's personal information, and the live site's config
(`~/.crowdnote-db.cnf`, with the keys) isn't in them. If there hasn't been one for three days, the site emails errors@crowdnote.colinmatti.com.

### Errors

What breaks on the server or in someone's browser is kept in the `error_reports` table for 30 days, without who it happened to, and emailed to
errors@crowdnote.colinmatti.com once a day at most, only if something did (`api/lib/errors.php`, `src/errors.tsx`). The background work sends it.

---

# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.\
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).
