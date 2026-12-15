# Qortal Web Builders

Custom websites and custom Qortal apps, designed and built around each project's
visual and functional requirements.

This repository is the clean development rewrite of the published QWB site. It is
a single-entry `WEBSITE` QDN application: Vite + TypeScript + vanilla DOM modules,
no framework runtime, no jQuery, no `qapp-core`.

## Source of truth

The only authoritative source for the latest app code and documentation is
[`iffinland/QWB-Qortal-Web-Builders`, branch `main`](https://github.com/iffinland/QWB-Qortal-Web-Builders/tree/main).

Development does not depend on a particular computer, editor, checkout directory,
external report folder or separate reference copy. All paths in the instructions
are relative to this repository's root. Temporary workspaces and downloaded ZIPs
are snapshots; consult GitHub `main` for the current version. Published website
archives and owner-authored QDN content are separate from the source repository.

| Location  | Purpose                                               |
| --------- | ----------------------------------------------------- |
| `src/`    | app code, styles, bundled assets and seed content     |
| `tests/`  | unit and integration tests                            |
| `e2e/`    | browser workflow tests                                |
| `docs/`   | architecture, asset inventory and licence information |
| `public/` | icons and web manifest copied into the build          |
| `dist/`   | generated publishing output, not committed            |

## Commands

```bash
npm install
npm run dev          # Vite dev server
npm run build        # tsc --noEmit && vite build  → dist/
npm run preview      # serve the production build on :4173
npm run typecheck    # tsc --noEmit
npm test             # vitest run
npm run test:browser # Chrome: visitor, owner editor and phone, with a simulated Qortal host
npm run lint         # eslint .
npm run format       # prettier --write .
```

## Publishing target

- Service `WEBSITE`. The QWB deployment uses **`Qortal Web Builders`**, but the
  same archive can be published under any registered name. Ownership, content
  reads/writes and Q-Mail recipients follow the name in the render URL.
- Hash-based routing, because Core's index-fallback routing applies only to `APP`
  resources: every dynamic view lives in the URL hash (`#/works`, `#/posts`,
  `#/post/<slug>`, `#/quote`). The legacy `#section_N` anchors still resolve to the home view.
- All runtime asset URLs are relative (`base: './'`), so the build works from any
  QDN resource path.

## Related project

[`iffi-vaba-mees-QORTAL`](https://github.com/iffinland/iffi-vaba-mees-QORTAL)
provided a reference for contextual editing and Qortal media URL resolution.
It is not the source of truth for this app. Runtime compatibility should be
checked against the Qortal client/node used for deployment; old reference
revisions are not a current compatibility guarantee.

## Architecture in one screen

```text
index.html            viewport meta, skip link, #app, scroll-to-top button
src/main.ts           boot: load content → render the route → owner login on request
src/router.ts         hash routes (#/ , #/works, #/posts, #/post/<slug>, #/quote) + legacy #section_N
src/content/
  schema.ts           entity envelope, payload validators, identifier policy
  seed.ts             built-in starting content
  repository.ts       content-source boundary, tombstone filter, deterministic ordering
  media.ts            image reference → absolute /arbitrary/... URL
src/owner/            editor and owner controls, loaded only after the owner signed in
src/styles/           design tokens, theme, editor and component styles
src/ui/               rendering helpers, images, navbar behaviour, skip link, scroll-to-top
src/views/            one module per section/view: render(data) → HTML, plus a mount() hook
tests/                vitest + jsdom
```

The page renders without asking the visitor for a Qortal account. The small
"Owner login" button at the end of the page asks for it; after a successful login
the same device signs the owner in automatically until they press "Exit".

## Current functionality

**Visitors** see services, portfolio, process, packages, contact, project pages and
articles. `#/quote` turns a few answers into a message that they copy and send with
Q-Mail; the page itself sends and stores nothing. Qortal does not open web
addresses, so a click on one copies it and a large badge confirms that.

**The owner** adds, edits, moves, hides and deletes entries with the buttons beside
the content. The editor has:

- formatted text (Tiptap): headings, bold, italic, underline, strikethrough, links,
  lists, highlighted notes, code, images, tables, dividing lines, undo/redo;
- pictures and videos from the device, with description, order and drag and drop;
- separate fields for menus, buttons, contact rows and lists;
- a preview that uses the public views, and a message at every field that needs it;
- a question before anything unpublished is lost.

Nothing is published before the owner presses Publish. Each publish is checked
against the current revision and read back from the node.

## Build and publish

```bash
npm ci
npm run build
cd dist
zip -r ../qwb-publish.zip .
```

Publish the ZIP as `WEBSITE` under the intended registered name. `index.html` and
`assets/` must be at the archive root, without a wrapping `dist/` directory. App
updates do not erase separately published content. Outside a recognized Qortal
render URL the app shows built-in content and disables owner tools.

Images (up to 10 MiB each) and videos (up to 200 MiB) are copied into memory as soon
as they are chosen, before Android's temporary permission can expire. PNG, JPEG and
WebP pictures are reduced to at most 1920 pixels and stored as WebP when that is
smaller. Media is published as a raw `IMAGE`/`VIDEO` resource before the entry that
refers to it.

## Validation

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check` and
`npm run build` before a release.

For the browser test install FFmpeg and Chrome or Chromium, start
`npm run dev -- --host 127.0.0.1` in another terminal and run
`npm run test:browser`. `CHROMIUM_PATH` selects the browser and `QWB_TEST_URL`
another address. `node e2e/live-node.mjs` runs every editor against a site read from
a real node (`QWB_NODE`, default `http://localhost:12391`, and `QWB_SITE`), with
simulated publishes that appear after `QWB_PUBLISH_DELAY_MS`. Screenshots go to the ignored `test-results/`. The Qortal host is
simulated there, so publish and check a release once in a real Qortal client too.

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — current stack, ownership, persistence and media lifecycle
- [`docs/attribution.md`](docs/attribution.md) — current asset inventory, SHA-256 and provenance notes
- [`docs/third-party-licences.md`](docs/third-party-licences.md) — bundled dependency licences and notices
