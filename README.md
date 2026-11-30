![Tournamenter](media/Tournamenter.png)

# Tournamenter

Run a tournament on a local network. Organizers manage teams, matches, scoring tables and rotating displays. Spectators open the public views from a browser on the same network. The server, fonts, styles, flags, scripts and ranking engine run on the event computer.

## Run from source

Use Node.js 22.11 or newer. The maintained desktop build uses Node.js 24.

```sh
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. Other devices use the server computer's LAN address and port. Installing dependencies needs internet. Starting the built server, managing an event and displaying local slides work offline. Online imports and synchronization in extensions need their external services.

The browser interface uses React and Next.js static export. The desktop launcher packages the export and the Node server together. To install the companion application, see [TournamenterApp](https://github.com/TendaDigital/TournamenterApp).

## Event administration

| Page | Use |
| --- | --- |
| `/teams/manage` | Create teams and edit names and locations |
| `/groups/manage` | Schedule games and manage group standings |
| `/tables/manage` | Configure columns, import teams, enter scores and download CSV |
| `/views/manage` | Compose and order slides for a display |
| `/views/view` | Open a public presentation |

The administrative ranking uses the full column count. **Score Columns (View)** limits the columns used to compute and display public results. Existing named ranking methods, method chains and score-only JavaScript formulas are supported. Custom JavaScript runs in an embedded QuickJS interpreter with the score array as input. Extensions register named methods for scoring rules that need host services.

## Server settings

| Variable | Purpose |
| --- | --- |
| `PORT`, `HOST` | Defaults to port 3000 on all interfaces |
| `APP_UID`, `APP_NAME`, `APP_LOGO` | Event identifier, display name and path to a local logo |
| `PASSWORD` | Organizer password. Leave empty for an open local event |
| `DB_FOLDER` or `DB_PATH` | Event directory or full path to a .db file. The default is .tmp/&lt;APP_UID&gt;.db in the application directory |
| `DB_ADAPTER` | disk (default), mongo or memory. The original sails-disk, sails-mongo and sails-memory values also work |
| `DB_URL` | MongoDB connection string including the event database name when using mongo |
| `SESSION_SECRET` | Optional signing secret. Local sessions otherwise use a fresh secret at startup |
| `TOURNAMENTER_EXTENSIONS_JSON` | JSON array of local extension paths, including Windows paths |
| `TOURNAMENTER_EXTENSIONS` | Legacy path list, separated by the platform path delimiter, comma or semicolon |

The disk adapter reads the original sails-disk file format. Writes retain the other collections, schema metadata, counters and extension fields in that file. For an existing event, stop its old server and copy its .db file before opening it with the new version. The desktop app keeps a separate event file per server profile. MongoDB uses the native driver and retains legacy collection names and ObjectId lookup.

## Extensions

Tournamenter starts with an empty extension list. The built-in teams, groups, matches, tables and displays are available in every event. Each organizer chooses the plugins for that event. Installing an extension places its package on the computer. Enabling it adds its path to the event server's startup configuration.

The [arena example](client/test/fixture-pageview) is an installable CommonJS package with no dependencies. Its `package.json` supplies the plugin name and entry point. Its `index.js` contributes the **Arena rules** menu and route, an **Arena announcement** presentation and an `arenaNet` ranking method that subtracts the second score column from the first. A tournament can provide its own npm package in the same format and include its compiled assets for offline use.

To try the example from a source checkout on macOS or Linux:

```sh
npm install --prefix "$HOME/tournament-plugins" "$PWD/client/test/fixture-pageview" --offline --no-audit --no-fund
TOURNAMENTER_EXTENSIONS="$HOME/tournament-plugins/node_modules/fixture-pageview" npm start
```

Open **Arena rules** or select `arenaNet` in the table options. Stop the server and restart with `TOURNAMENTER_EXTENSIONS_JSON='[]'` to return to the built-in features. Teams, scores and plugin configuration stored in the event database survive this change. Re-enable the plugin to use its scoring rules and slides again. In TournamenterApp, install the package in the extension manager, select it for the desired server profile, then start that server.

An extension exports a CommonJS object. The host creates its models and controllers, calls `getAssets(host)` to register guards and serve local asset roots, then calls `initialize(host)` before the core routes. Extensions can contribute menus and replace the home route. Register named ranking methods on `host.models.Table.evaluateMethods` during initialization. Each entry is a factory returning a function that accepts a row's score values. Model reads and writes support promises, callbacks and `.exec(callback)`. Run one event per process when using extensions that depend on legacy process globals.

A presentation extension may provide `type: 'pageview'` and `client: { name, entry }`. Serve the ES module at the same-origin path named by `entry`. Its `Display` and optional `Configure` components receive React and the current page. The configuration editor can call `saveOptions`. The server-side `process(page, callback)` hook supplies the display data. See the [tested page extension](client/test/fixture-pageview/index.js).

## Hosted edition

`require('tournamenter').createApplication({ env, sessionStore })` initializes the Express request handler as `host.server`. It opens storage without binding a TCP port. The desktop CLI calls `listen()` around that handler. A future Vercel function can reuse the initialized application within an instance. Serve the exported client assets from the CDN and send the application paths and API requests to the handler.

Use a persistent event database and a shared Express session store for hosted instances. Configure a stable session signing secret and organizer authentication. For each enabled extension, move credentials and other durable state into the appropriate shared store and run recurring synchronization in a scheduled job. Vercel Functions use instance-local temporary storage. See [Vercel runtime storage](https://vercel.com/docs/functions/runtimes#file-system-support) and [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports).

## Verification

`npm test` covers legacy disk data, concurrent edits, login, CRUD, standings, presentations and CSV. Set `TOURNAMENTER_TEST_MONGO_URL` to test the native driver against MongoDB. The suite creates a uniquely named test database and removes it when the test finishes.

After a client build, run `npx --prefix client playwright install chromium` and `npm --prefix client run test:e2e` for browser tests. The CI workflow also checks the packed CLI.

## Credits

Created by [Ivan Seidel](https://github.com/ivanseidel). Released under the MIT license.
