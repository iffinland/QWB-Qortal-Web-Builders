# QWB architecture

Version 0.2.1, updated 2026-12-15. The authoritative version of the app
and its documentation is [GitHub `main`](https://github.com/iffinland/QWB-Qortal-Web-Builders/tree/main).
Paths here are repository-relative. No external audit folder, editor-specific
workspace or separate visual reference is required to develop or publish the app.

## Runtime and ownership

Vite, TypeScript and vanilla DOM modules produce a single-entry QDN `WEBSITE`.
Bootstrap is CSS only; DOMPurify sanitizes rich text; Tiptap is the owner's text editor. Hash routing and relative
build assets support Qortal render paths without server-side route fallback.

`config.ts` resolves the publishing name from `/render/WEBSITE/<name>/…` or
`/render/APP/<name>/…`. `qortal/owner.ts` compares the connected account with the
publishing name's account-name list/registered owner. Missing context or failed
checks deny owner tools. The viewer's name never determines the contact recipient.
`content/contact-link.ts` resolves the site-owner placeholder (and the historical
hard-coded recipient) in Q-Mail links to the publishing name. A recipient the owner
chose is kept; the quote page uses the first Q-Mail link of the contact section.

## Modules and lifecycle

- `main.ts`: loads the content, renders the route, retries entries that the node did
  not have yet, and handles the owner login. No account request happens before the
  owner asks for it, or has signed in on this device before.
- `content/`: validated schema-v1 entities, built-in content, QDN source, revisions,
  save verification, media URLs, link rules and the quote request text.
- `qortal/adapter.ts`: public HTTP reads and bridge-based JSON/file publishes.
- `views/`: pure renderers receiving a content bundle. Text is escaped; formatted
  content passes through the DOMPurify allowlist in `ui/rich-text.ts`.
- `owner/tools.ts`: the controls beside the content. `main.ts` imports it lazily, so
  visitors never download the editor.
- `owner/editor.ts`: the dialog with edit and preview, the publish sequence and the
  guard for unpublished changes. `owner/forms.ts` describes the fields of each kind
  and converts between entities and field values; `owner/fields.ts`,
  `owner/media-field.ts` and `owner/rich-editor.ts` are the controls.
- `owner/uploads.ts`: chosen files. Each gets its permanent identifier at once, so the
  content can refer to it; the files are published with the entry.
- `ui/external-links.ts`: copies web addresses and confirms with the badge in
  `ui/toast.ts`.
- `ui/qdn-media.ts`: host resource URL resolution with bounded retries.

Hidden entries have an owner-only list at the end of the page. Hidden sections and
the footer remain visible to the owner with a marker, so they can be restored.

## Routes

| Hash                        | View                       |
| --------------------------- | -------------------------- |
| `#/` or empty               | home                       |
| `#section_1` … `#section_5` | legacy home anchors        |
| `#/works`                   | portfolio index            |
| `#/work/<slug>`             | project, gallery and video |
| `#/posts`                   | article index              |
| `#/post/<slug>`             | article                    |
| `#/quote`                   | free quote request         |
| other                       | not found                  |

`#main-content` is a reserved focus target, not a route. Same-view hash changes
scroll rather than replacing the view.

## Content and persistence

All entities, including articles, use QDN `JSON` under the publishing name.

| Kind           | Identifier    |
| -------------- | ------------- |
| site singleton | `qwb_site_v1` |
| service        | `qwb_svc_*`   |
| step           | `qwb_step_*`  |
| work           | `qwb_work_*`  |
| price          | `qwb_price_*` |
| article        | `qwb_post_*`  |

The envelope includes schema, identifier, kind, revision, state, hidden flag,
timestamps, sparse order, title, payload and optional `richText` field map.
Identifiers are permanent, lowercase `[a-z0-9_-]`, at most 60 characters. Ordering
is order, creation timestamp, then identifier. Optional site UI copy has defaults
for older schema-v1 resources. Rich HTML supplements plain-text payloads and is
sanitized at render time; scripts, event handlers and unsafe link schemes are
removed. Structured CTA/navigation and rich-text links
accept hashes, `qortal://` and HTTP(S); a click on the last copies the address.

`ContentLoadResult` separates public `bundle` from owner `raw` and records
`publishedIds` and `unreadIds`. The QDN source lays published resources over the
built-in content and honours hidden and deleted records. An entry in an unknown or
old format is skipped with a console diagnostic. An entry that the node cannot
deliver within ten seconds is left out, counted as unread and tried again later;
only that, or a failed search, shows the visitor a notice. Unread entries cannot be
edited, because the editor would start from an outdated text.

Built-in images are stored as `asset:<key>` (`content/bundled-assets.ts`), so saved
content does not depend on the file names of one build. The address (slug) of a
project or article is fixed once it exists.

A seed entity's first save is a create (`expectedRev: null`, revision 1), not an
update of a nonexistent remote resource. Subsequent saves compare remote revisions.
`saveEntity` validates and checks the remote revision before publishing JSON and
reads it back. A node can show a new version minutes later: the published entity is
then kept as pending (`content/pending.ts`, localStorage per name, one hour), shown
instead of the older remote version, accepted as the base of the next save and
confirmed in the background (`confirmPublished`); a later save of the same entry
replaces that check. A read-back that differs and a conflict with another version
are reported explicitly. Failed saves keep the editor open for correction/retry.

Hide toggles the hidden flag. Delete republishes a tombstone with `state: deleted`
and a deletion timestamp after confirmation; it does not erase QDN bytes. Section
visibility and footer visibility are reversible site settings, not deletion of
the site's schema-defined section structure. Removing media removes its reference
from content; previously published media bytes remain on QDN.

## Media pipeline

1. Copy the chosen file immediately, independently of temporary document-provider
   permissions. Limits: images 10 MiB, videos 200 MiB. PNG, JPEG and WebP pictures
   are reduced to 1920 pixels and stored as WebP when that is smaller.
2. Validate the form, then publish the files through `PUBLISH_QDN_RESOURCE` as raw
   `IMAGE` or `VIDEO`. Files above 10 MiB are handed over as a file, smaller ones as
   base64. A file that went through is not sent again after a later failure.
3. Publish and verify the entity JSON.
4. Resolve display URLs through `GET_QDN_RESOURCE_URL`, with the absolute
   `/arbitrary/<service>/<name>/<id>` path as fallback and bounded retries.

## Validation and boundaries

Vitest/jsdom cover schema, loading, forms, ownership, revisions, rich text, links,
the owner tools and the booted app. `e2e/editor.mjs` runs Chrome with a simulated
Qortal host and node: visitor, the complete editor on a desktop screen, and a phone.
`e2e/live-node.mjs` reads a published site from a real node (`QWB_NODE`, `QWB_SITE`),
simulates the Qortal host and delays each publish (`QWB_PUBLISH_DELAY_MS`): every
editor, quick action and new entry. Neither replaces a check in a real Qortal client.

Comments, visitor accounts, automated deployment and a central admin dashboard are
outside the current implementation.
