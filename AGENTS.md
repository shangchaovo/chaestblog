# Repository Guidelines

## Project Overview

Chase Xie’s personal hub publishes project links, notes, a market watchlist, and an assistant grounded in public site content. Visitors can read the static HTML before JavaScript loads. Editors manage live content through **更多 → 管理**.

## Architecture & Data Flow

- On `/`, `functions/index.js` fetches the static homepage and current notes in parallel. Preserve the `hub:notes` and `hub:note-count` comment pairs in `index.html`, the readable fallback markup, and the asset’s security headers.
- The homepage boots through `js/main.js` → `js/app.js`. `boot()` memoizes its promise. `loadContent()` requests `/api/content`, falling back to JSON seeds on failure. Admin saves await the write, refetch authoritative content, then render. Keep state consumers on the same module URL.
- Production reads `HUB_KV`, then the deployed `data/` seed, then a code default. Editing a seed affects missing keys. To change an existing live record, use the authenticated editorial API. Local `server.js` serves equivalent routes, writes JSON by temporary-file rename, and keeps undo history in memory. Apply API contract changes in both adapters.
- Handwritten `notes/<slug>/index.html` takes precedence over dynamic Markdown. Short notes use `/notes/#note-<id>` and appear in the archive and RSS. Only standalone articles get individual sitemap entries. Use `noteHref()` for links.

## Key Directories

- `js/` and `css/` own browser behavior and themes. `js/page.js` initializes theme, motion, and assistant controls on secondary pages.
- `functions/` adapts HTTP requests to Cloudflare Pages and KV. Put reusable validation, rendering, and assistant logic in `shared/` so the local server uses the same implementation.
- `data/` contains public seeds and assistant excerpts. `assets/shots/` holds real project screenshots. `quantse-site/` deploys to a separate Pages project with its own dashboard data.

## Development Commands

```sh
node server.js                             # http://127.0.0.1:8777
PORT=8780 node server.js                   # explicit alternative if the port is occupied
node scripts/build-static.mjs              # regenerate the physical 404.html
python3 scripts/make-webp.py               # regenerate WebP siblings for JPG/PNG screenshots
python3 scripts/sync-assistant-knowledge.py # refresh data/assistant.json from public sources
```

For local editing, copy `.env.example` to `.env` on first setup and set `HUB_ADMIN_TOKEN`. Review skipped sources and the generated diff after refreshing assistant knowledge. The hub has no frontend compilation or configured lint command.

## Code Conventions & Common Patterns

- Match the surrounding JavaScript with two-space indentation, double quotes, semicolons, `camelCase` functions, and `UPPER_SNAKE_CASE` constants. Keep mutable browser state in its owning module and initialization idempotent.
- Use `js/util.js`’s `api()` for JSON requests. It throws with HTTP `status` and parsed `data`. Surface required-operation failures to the user. Optional health and visit updates patch existing badges or counters so marquee position and hero animation survive. Escape content with `esc()` or assign `textContent`.
- In `shared/assistant.mjs`, `assistantResponse()` accepts `loadContent`, `consumeQuota`, and `fetcher` from the runtime adapter. Follow that pattern for storage and network access. Keep model credentials server-side and stream source IDs with the answer.
- Keep backgrounds, glass, and decorative shadows neutral. Preserve original image and accent colors. Animate transforms and opacity, stop idle frame loops, and respect reduced motion and transparency. Keep decorative marquee clones out of keyboard navigation.
- A public project with a live URL belongs in the site directory. Source-only projects with a public GitHub URL belong in the repository list. Keep the HTML fallback, browser renderer, and search consistent when changing either group.

## Important Files

- `shared/rules.mjs` owns input validation and limits. `shared/notes.mjs` owns public note URLs. `shared/view.mjs` owns HTML/XML templates, escaped Markdown rendering, and `ASSET_V`.
- `functions/api/[[path]].js` and `server.js` implement the production and local APIs. Use versioned writes for editorial content. Public visitor messages and hit counts have separate handlers.
- `_headers` defines static caching and CSP. When changing app CSS or JS, bump `?v=YYYYMMDDxx` in static pages, `rss.xsl`, browser imports, and `ASSET_V`, then regenerate `404.html`. Keep vendor versions independent.
- `.github/workflows/deploy-pages.yml` publishes `main`. `scripts/deploy-pages.sh` also defaults to production. Update both staging allowlists for a new top-level deployable path. Configure `HUB_KV` and secrets in Pages and redeploy after binding changes.

## Runtime/Tooling Preferences

Use Node 22+ and native browser ESM. The CommonJS local server dynamically imports `shared/*.mjs`. Running the hub requires no package installation or bundler. Use Python 3 for maintenance scripts, Pillow for screenshot conversion, and the workflow’s pinned Wrangler for Cloudflare runtime checks.

## Testing & QA

Run the standalone checks that exercise the changed behavior. There is no configured coverage percentage.

```sh
python3 scripts/test-api.py                             # local HTTP routes and content writes
node --experimental-vm-modules scripts/test-modules.mjs # single boot, state, asset-version consistency
node --experimental-vm-modules scripts/test-marquee.mjs # input, pause/release, idle frames
node scripts/test-home-function.mjs                     # homepage SSR, fallbacks, escaping, headers
node scripts/test-assistant.mjs                         # grounding, streaming, quotas, relay fixtures
node scripts/test-assistant-workerd.mjs                 # actual Workers runtime, needs Wrangler on PATH
python3 scripts/test-assistant-ui.py                    # running server and Python Playwright + Chromium
```

`test-api.py` starts its own server and temporarily rewrites five seed files before restoring them. Run it separately from content edits or tests reading those files. The Pages deploy workflow runs the assistant backend and workerd checks. For UI changes, exercise the affected control on desktop and touch layouts, including keyboard focus and reduced motion.
