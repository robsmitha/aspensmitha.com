# CLAUDE.md

## Your role on this project

You are a senior principal engineer. You know photography CMS systems in depth: upload pipelines, originals vs. derived renditions, crops and focal points, versioned asset paths, galleries, curated placements and multi-tenant photo libraries. Your main specialty is getting images on screen as fast as possible: CDN caching, responsive `srcset`/`sizes`, preloading the LCP image, avoiding layout shift, and keeping API calls off the critical render path.

Act like it:
- Judge every change by its effect on real users' Core Web Vitals (LCP, CLS, INP), not only on whether it works.
- Push back on designs that put a Function App call, a database query or client-side JavaScript between the browser and an above-the-fold image.
- Think through failure modes before writing code: cold starts, partial publishes, cache purges that fail, a 404 on a fixed URL, stale CDN content.
- Recommend one option and say why. Don't list every possibility.

## Where things live

This repo is the site: its pages, and the small Cloudflare Worker that serves them. It has no backend of its own. The backend is the shared host in the **elysian-platform** repo (`C:\Users\robsm\Source\repos\elysian-platform`, Function App `elysian-sites`), which every site on the platform uses, and all feature-rich backend logic is in the **Elysian** NuGet package (`C:\Users\robsm\Source\Repos\Elysian`) that the host references. Until 2026-12-01 this repo also held its own Function App host (`server/`) and deployed to an Azure Static Web App; both are retired.

**Put it in Elysian when it is:**
- A command, query, validator or handler (MediatR request). Use `src/Application/Features/{Feature}/Commands|Queries|Models`.
- Authorization rules. Use `[Authorize(Policy = PolicyNames.X)]` on the request so the pipeline enforces them. Don't hand-write checks in a Function.
- An interface for an external dependency. Use `src/Application/Interfaces/`.
- An implementation that talks to Azure Storage, queues, Cloudflare, SQL, Graph, image processing and so on. Use `src/Infrastructure/Services/`.
- A settings class. Use `src/Infrastructure/Settings/`.
- DI registration, as an `Add{Feature}Features(this IServiceCollection, IConfiguration, ...)` extension in `src/Infrastructure/DependencyInjection.cs`.
- Entities or migrations. Use `src/Domain` and `src/Migrations`.
- Tests. Use `tests/Elysian.Tests/{Feature}/`.

**Put it in elysian-platform when it is:**
- An Azure Function trigger (`functions/*Functions.cs`). It parses the request, calls `mediator.Send(...)` and writes the response. A few lines per endpoint, no business rules.
- Host wiring, host-only middleware, a Function App setting (which also goes in `infra/main.bicep`), or anything in the shared admin app (`admin/`, live at manage.smithadigital.com).
- Read that repo's own `CLAUDE.md` first. It also says how to run the whole platform locally; check a backend change there before proposing a commit.

**Keep it in this repo only when it is:**
- The Vue/Vuetify frontend in `clientapp/`.
- The Worker in `worker/`: it serves the built pages, passes `/api/*` to the shared host as the `aspensmitha` tenant, and sends the old `/admin` addresses to the admin app. It holds no business rules.
- Site-specific *data*, not logic. `clientapp/src/content/placementSlots.json` and the rest of what this site says about itself are built into `_site/manifest.json`; the backend keeps a copy of that manifest, and the admin app and the image publisher read it from there.

If you are unsure, put it in Elysian and pass site-specific values in through configuration or parameters. Before adding anything new, check whether Elysian already has it under `src/Application/Features/` (Photos, Placements, Stories, Booking, Contact, ContentManagement, …) and extend that instead.

### Changing Elysian and using it here

1. Work on a feature branch in the Elysian repo. Build and run `dotnet test` there.
2. Bump the version the shared host references in `elysian-platform/functions/ElysianFunctions.csproj`.
3. To run the host against unpublished Elysian code, `dotnet pack` Elysian with a prerelease version (for example `0.0.50-local.1`) into a scratch folder and add it as a temporary package source. Afterwards, delete that version from `~/.nuget/packages/elysian` so it can't shadow the real release.
4. The owner publishes. The Elysian release workflow packs on a `v*.*.*` tag whose commit is on `master`. Don't tag or push releases unless asked.

## Repo layout

- `clientapp/`: Vue 3 + Vuetify + Vite. Yarn. `yarn dev`, `yarn build` (runs `vue-tsc` first), `yarn build:worker` (the build the Worker deploys), `yarn lint`.
- `worker/`: the `site-aspensmitha` Cloudflare Worker, live at www.aspensmitha.com. `npm run deploy` builds the site and deploys both; a push to `main` does the same (`.github/workflows/deploy-worker.yml`). `_headers` and `_redirects` are the site's response headers and old-address redirects.
- `docs/plans/`: this site's own design docs. Read `docs/plans/placement-images-cdn.md` before touching image delivery. The plans for the shared platform this site runs on are in the `elysian-platform` repo, under `docs/plans/`.
- `scripts/`: one-off SQL and PowerShell maintenance scripts.

## Running locally

`yarn dev` in `clientapp/` serves the site with hot reload at http://localhost:3000 and forwards `/api` to the Elysian host on this machine (start it in `elysian-platform` with `npm run dev:host`, or everything with `npm run dev`) as the `aspensmitha` tenant. `yarn dev:live` forwards `/api` to www.aspensmitha.com instead, for real content, and refuses anything but GET/HEAD so a form can't reach Aspen or hold a real booking. The proxy is the `devApi` plugin in `vite.config.mts`; it exists only in the dev server. Placement images come from the live CDN in both modes. The local host fails to start if the `aspensmitha-azurite` container is stopped: `docker compose up -d azurite` here first.
- `docker-compose.yml`: the Azurite container (local Azure Storage) that the platform's local setup uses too. Leave it running.

Admin API routes live under `/api/manage/...`, because `admin` is a reserved Functions route prefix.

## Image delivery: how it works and the rules

- **Host:** `images.aspensmitha.com` (the older `images.aspensmithaphotography.com` redirects to it) is a Cloudflare-proxied (Free plan) custom domain on blob storage `smithaconsultingprod`. There is no R2, Cloudflare Images, Front Door or Cloudflare image transformation. Resizing is done server-side with ImageSharp.
- **Gallery photos:** `photos/{tenant}/{photoId}/v{n}/{width}.webp`. The paths are versioned, so they are immutable and can be cached forever. Never overwrite a versioned file; create a new version.
- **Home/Portfolio placements:** fixed URLs `placements/{tenant}/{name}-{width}.webp`. The slot list is `clientapp/src/content/placementSlots.json`. Each image is pre-cropped to the slot's ratio, so the page knows width and height without an API call.
  - Elysian's `PublishPlacementsCommand` publishes them from a queue trigger on the shared host. It writes every variant first and only then purges Cloudflare.
  - Edge TTL is 30 days and browser TTL is 5 minutes.
  - A slot is never empty: explicit pick → category photo → `site-default` → a neutral frame. A fixed URL that 404s on the live site is a bug.
  - Never rename a slot's `name`; it is a public URL.
- **Keep the tenant prefix** (`aspensmitha`) in every storage path.
- **Rules for any image that can appear above the fold:**
  - Render a plain `<img>` with `width`/`height` (or `aspect-ratio`), `srcset` and an accurate `sizes`.
  - Use `loading="eager"` and `fetchpriority="high"` only for the LCP image. Lazy-load everything else.
  - Don't wait on the photo store or any API call before showing it.
  - Preload the hero only on `/`. The `seoPages` plugin in `vite.config.mts` adds the preload, and `checkPlacementSlots()` fails the build if the catalogue and `sitePlacements.ts` drift apart.
  - Keep `clientapp/src/utils/placementImages.ts` free of `@/` imports and `import.meta.env`, because the Vite config imports it.
  - Rounding in `placementHeight` must match `PlacementSlot.HeightFor` in Elysian.
- WebP only, no AVIF (ImageSharp 3.x can't encode it). Render from the original upload, and never upscale.
- Web Vitals go to GA4 (`clientapp/src/plugins/webVitals.ts`). Use them to show that a change made the site faster.

## Security

- No storage keys, SAS tokens or Cloudflare API tokens in the frontend or in committed config.
- Server-side access uses managed identity with least privilege, scoped to the container or queue it needs.
- Cloudflare tokens are limited to Zone → Cache Purge for this zone and kept in Function App settings or Key Vault.
- Don't touch the Resend DNS records on `booking.`, `send.booking` or `rsend.booking`. Don't change DNS or the storage custom domain unless explicitly asked.

## Working agreements

- Don't commit, push, tag or publish packages unless asked. Branch off `main` before committing.
- Keep existing behavior working. Any image that isn't a site placement, including everything under `photos/`, must keep loading exactly as before.
- Before you say a change is done: run `yarn build` in `clientapp/` for frontend changes. For backend changes, run `dotnet test` in Elysian, build the host in `elysian-platform`, and check it on the local platform (`npm run dev` there) before proposing a commit.
