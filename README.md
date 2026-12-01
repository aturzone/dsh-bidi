# dsh-bidi

Per-block bidirectional text direction for DeepSeek Harness chat messages.

Persian, Arabic, and Hebrew prose reads right-to-left. English prose stays
left-to-right. Code stays left-to-right and isolated. The document, the UI
chrome, settings, and dialogs keep their own direction.

| Before | After |
| --- | --- |
| ![Before](docs/before.png) | ![After](docs/after.png) |

On the installed `dsh` 0.2.2-rc.5 runtime, chat message content carries no
direction information, so a Persian paragraph is painted left-to-right and its
mixed inline runs and punctuation reorder. This plugin sets the direction at
runtime, per block, without touching the app shell.

## Install

```sh
dsh plugin --profile web add github:aturzone/dsh-bidi
```

Then restart the Web UI (`dsh web` or the running profile) so the client bundle
joins the boot graph.

Uninstall:

```sh
dsh plugin --profile web remove @aturzone/dsh-bidi
```

Restart again to drop the plugin.

From a local checkout, use the same command with a `file:` spec:

```sh
dsh plugin --profile web add file:/path/to/dsh-bidi
```

Requires DeepSeek Harness `>=0.2.2-0 <0.3.0` (the `dsh.client` and
`data-chat-flow-kind` surfaces this plugin uses).

## What it changes

Inside chat message content only:

| Element | Direction |
| --- | --- |
| `p`, `h1`–`h6`, `li`, `blockquote`, `th`, `td` | `dir="auto"` (first strong character decides) |
| User message bubble | `dir="auto"` (user text has no paragraph wrapper) |
| `pre`, `code` (fenced and inline) | `dir="ltr"` plus `unicode-bidi: isolate` |

`dir="auto"` is the browser's own first-strong-character algorithm, so a
mixed Persian/English paragraph follows its first strong character and inline
runs keep their internal order. Code is isolated because a fenced block may
contain Persian strings but its layout and line order must stay left-to-right.

Everything is applied through a `MutationObserver` on child-list additions, so
a streaming reply is handled block by block as it paints (see
[`docs/streaming.png`](docs/streaming.png): the Persian paragraph is already
`dir="auto"` while the reply is still streaming). The observer only watches
`childList`, not `attributes`, and only writes `dir`/`unicode-bidi`, so it
cannot retrigger itself. Elements that already carry an authored or future-core
`dir` are left alone, which makes the plugin a no-op once the core fix ships.

## Disable it

Three switches, all documented in the client bundle:

1. **localStorage** (survives reloads):

   ```js
   localStorage.setItem('dsh-bidi', 'off') // remove the item to re-enable
   ```

2. **Query parameter** on a page that is already authenticated (the first
   tokenized URL redirects to `/` and drops query parameters):

   ```
   http://127.0.0.1:3080/?dsh-bidi=off
   ```

3. **Runtime API** from the browser console:

   ```js
   window.__DSH_BIDI__.disable()  // restores every direction it changed
   window.__DSH_BIDI__.enable()   // re-applies
   ```

`disable()` restores each element to the exact `dir` and `unicode-bidi` value
it had before the plugin touched it.

## How it finds message content

The client half matches the chat render units by their stable data attributes:

- `[data-chat-flow-kind="user"]` for user messages
- `[data-chat-flow-kind="assistant-step"]` (and `assistant` for newer cores)
  for assistant messages
- `[data-message-bubble]` for the user bubble

The prose/code elements are then selected by tag inside those units. No
CSS-module class names, no React internals, no server-side changes. Settings,
dialogs, menus, the sidebar, and the document root are never in scope.

## Verified

Tested end-to-end against the installed `dsh` 0.2.2-rc.5 runtime with a local
OpenAI-compatible mock provider (no model key) and Playwright:

| Check | Before | After |
| --- | --- | --- |
| Persian paragraph | `dir` absent, `direction: ltr` | `dir="auto"`, `direction: rtl` |
| English paragraph | `direction: ltr` | `dir="auto"`, `direction: ltr` |
| Mixed paragraph | `direction: ltr` | `dir="auto"`, `direction: rtl` |
| Persian list item | `direction: ltr` | `dir="auto"`, `direction: rtl` |
| Fenced code block | `dir` absent | `dir="ltr"`, `unicode-bidi: isolate` |
| Inline code | `dir` absent | `dir="ltr"`, `unicode-bidi: isolate` |
| User bubble (Persian first) | `direction: ltr` | `dir="auto"`, `direction: rtl` |
| Document root | no `dir`, `ltr` | no `dir`, `ltr` (unchanged) |
| Settings labels | no `dir`, `ltr` | no `dir`, `ltr` (untouched) |

Mid-stream, with the reply still running: the first Persian paragraph already
had `dir="auto"` and `direction: rtl`. `disable()` restored all 17 attributed
elements to their original state, and re-enabling twice produced the same 17
attributes (idempotent). Both disable switches produced a page with zero
`dir` attributes on the same conversation.

## Limitations

- **DOM stopgap, not the core fix.** This plugin is an ecosystem workaround for
  runtimes without bidi support. The durable fix belongs in the app's own
  message renderer (the `feat/locale-writing-direction` core work, not part of
  this repository). Keep the plugin only until that ships; it automatically
  steps aside for any element that already has `dir`.
- **Message content only.** It does not mirror the whole UI for an RTL language
  pack. A Persian locale bundle that sets the document direction is out of
  scope; this plugin deliberately leaves the document and chrome unchanged.
- **First-strong-character granularity for user text.** A user bubble with no
  markup gets one direction for the whole bubble, matching how user content is
  rendered. Assistant Markdown gets per-block direction.
- **Requires client-plugin loading.** The host half only mounts a Loader row;
  all behavior is in the browser half, discovered from the package's
  `dsh.client` manifest. A profile composition that excludes client plugins
  will not run it.
- **Version-coupled selectors.** `data-chat-flow-kind` is the current public
  chat-render attribute (rc.5 / 0.2.2–0.2.3). If a future release renames it,
  update `CONTENT_ROOT` in `client.js`. The plugin declares its `engines.dsh`
  window accordingly.

## Package layout

```
index.js            host half: mounts the Loader row, registers nothing
client.js           browser half: observer + per-block direction, classic-script
cordis.patch.yml    bundle patch that inserts the host row
```

`client.js` is a classic script, not an ES module: DSH loads it through the
in-page module loader, so it registers a factory with
`window.__ModuleLoader__.load({ id, factory })` and exposes `name`, `inject`,
and `apply` from that factory (the same packaging pattern as other ecosystem
client plugins). It has no build step and no dependencies.

## License

MIT.
