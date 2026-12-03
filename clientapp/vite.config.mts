// Plugins
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import Fonts from 'unplugin-fonts/vite'
import Layouts from 'vite-plugin-vue-layouts'
import Vue from '@vitejs/plugin-vue'
import VueRouter from 'unplugin-vue-router/vite'
import Vuetify, { transformAssetUrls } from 'vite-plugin-vuetify'

// Utilities
import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import * as fs from 'fs';
import * as path from 'node:path'
import { ServerResponse } from 'node:http'
import { INDEXABLE_PATHS, renderSeoBody, renderSeoHead, renderSitemap } from './src/utils/seo'
import { PLACEMENT_SLOTS, SITE_DEFAULT_PLACEMENT, placementPreloadTag, placementSlot } from './src/utils/placementImages'
import { HERO_PRELOAD, HERO_SHOWCASE_PLACEMENTS, SITE_PLACEMENTS } from './src/utils/sitePlacements'
import { PHOTO_SIZES } from './src/utils/photoUrls'
import { buildSiteManifest, checkSiteLayouts } from './src/utils/siteManifest'

/**
 * Fills index.html's <!--seo-head--> / <!--seo-body--> placeholders from
 * src/utils/seo.ts, then writes a copy per indexable page (dist/contact.html,
 * dist/portfolio/weddings.html, ...) plus sitemap.xml. Crawlers and link
 * previews that don't run JS get each page's own title, description, canonical
 * and breadcrumbs; staticwebapp.config.json rewrites each route to its file.
 */
/**
 * unplugin-fonts preloads every font file in the bundle, which for the MDI
 * icon font means the eot/woff/ttf fallbacks too (~3MB nobody needs, competing
 * with the hero photos). Every supported browser uses the woff2.
 */
function woff2PreloadsOnly(): Plugin {
  return {
    name: 'woff2-preloads-only',
    transformIndexHtml: {
      order: 'post',
      handler: html => html.replace(/^\s*<link rel="preload" as="font" type="font\/(?!woff2")[^>]*>\r?\n/gm, ''),
    },
  }
}

function seoPages(): Plugin {
  let outDir = 'dist'
  let heroPreload = ''
  // Matches the bare placeholder (source index.html) or a filled block (built
  // index.html), so the same fill works for both
  const block = (name: string) => new RegExp(`<!--${name}-->(?:[\\s\\S]*?<!--/${name}-->)?`)
  // The hero preload goes in the home page's head only: this template also
  // becomes every other page's HTML, and they'd fetch images they never show
  const head = (page: string) => (page === '/' && heroPreload ? `${renderSeoHead(page)}\n    ${heroPreload}` : renderSeoHead(page))
  const fill = (html: string, page: string) => html
    .replace(block('seo-head'), () => `<!--seo-head-->\n    ${head(page)}\n    <!--/seo-head-->`)
    .replace(block('seo-body'), () => `<!--seo-body-->${renderSeoBody(page)}<!--/seo-body-->`)

  return {
    name: 'seo-pages',
    configResolved (config) {
      outDir = path.resolve(config.root, config.build.outDir)
      checkPlacementSlots()
      checkSiteLayouts()
      heroPreload = heroPreloadTags(config.env)
    },
    transformIndexHtml (html) {
      return fill(html, '/')
    },
    closeBundle () {
      const indexPath = path.join(outDir, 'index.html')
      if (!fs.existsSync(indexPath)) return
      const index = fs.readFileSync(indexPath, 'utf-8')

      // A file for each page, with that page's own tags. The Worker's static assets serve "/weddings" from
      // "weddings.html" by themselves (html_handling in worker/wrangler.jsonc), so no rewrite rule is needed.
      for (const page of INDEXABLE_PATHS.filter(p => p !== '/')) {
        const file = `${page}.html`
        const target = path.join(outDir, file)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, fill(index, page))
      }
      fs.writeFileSync(path.join(outDir, 'sitemap.xml'), renderSitemap())

      // What this site says about itself, for the shared admin app and the image publisher. The backend keeps
      // a copy; no page reads this file.
      fs.mkdirSync(path.join(outDir, '_site'), { recursive: true })
      fs.writeFileSync(path.join(outDir, '_site', 'manifest.json'), JSON.stringify(buildSiteManifest(), null, 2))
    },
  }
}

/**
 * Static preloads for the hero slides on screen at load, so the browser starts
 * them from Cloudflare while it's still parsing the HTML, before any JS. Only
 * when the site uses the fixed CDN URLs (src/utils/placementImages.ts).
 */
function heroPreloadTags (env: Record<string, string>): string {
  const base = env.VITE_PLACEMENT_IMAGE_BASE
  if (env.VITE_PLACEMENT_SOURCE !== 'cdn' || !base) return ''

  return HERO_PRELOAD
    .map(n => placementSlot(HERO_SHOWCASE_PLACEMENTS[n - 1]))
    .filter(slot => slot !== undefined)
    .map((slot, i) => placementPreloadTag(base, slot!, PHOTO_SIZES.showcase, i === 0))
    .join('\n    ')
}

/**
 * src/content/placementSlots.json is what the Function App publishes;
 * sitePlacements.ts is what the admin edits. A Home or Portfolio spot missing
 * from the catalogue would never be published, so fail the build instead.
 */
function checkPlacementSlots () {
  const known = new Set(SITE_PLACEMENTS.map(p => p.key))
  const published = new Set(PLACEMENT_SLOTS.map(s => s.key))
  const unknown = [...published, SITE_DEFAULT_PLACEMENT].filter(key => !known.has(key))
  // Recent Sessions isn't on the live home page (Landing/Portfolio.vue isn't rendered)
  const missing = SITE_PLACEMENTS
    .filter(p => (p.page === 'home' || p.page === 'portfolio') && !p.key.startsWith('home-recent-'))
    .filter(p => !published.has(p.key))
    .map(p => p.key)

  if (unknown.length || missing.length) {
    const problems = [
      unknown.length ? `not a placement in sitePlacements.ts: ${unknown.join(', ')}` : '',
      missing.length ? `missing from placementSlots.json: ${missing.join(', ')}` : '',
    ].filter(Boolean)
    throw new Error(`Placement slots out of sync (${problems.join('; ')})`)
  }
}

/**
 * Where /api goes while developing (`yarn dev`); the built site has no proxy, the Worker does this job.
 *
 *  - yarn dev       the Elysian host on this machine (elysian-platform: npm run dev:host), as this site's
 *                   tenant. It trusts local callers without an edge credential, in Development only.
 *  - yarn dev:live  the live site's API, for real photos and stories. Reads only: a form sent from here
 *                   would otherwise email Aspen or hold a real booking slot.
 */
const DEV_TENANT = 'aspensmitha'
const LOCAL_HOST = 'http://127.0.0.1:7071'
const LIVE_SITE = 'https://www.aspensmitha.com'

function devApi (): Plugin {
  const live = process.env.DEV_API === 'live'
  const target = live ? LIVE_SITE : LOCAL_HOST

  // In the { KEY: [messages] } shape ApiClient shows for a 503, so the reason appears on the page too
  const unavailable = (res: ServerResponse, message: string) => {
    if (res.headersSent || res.writableEnded) return
    res.writeHead(503, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ DEV_API: [message] }))
  }

  return {
    name: 'dev-api',
    apply: 'serve',
    config: () => ({
      server: {
        proxy: {
          '/api': {
            target,
            changeOrigin: true,
            configure: proxy => {
              proxy.on('proxyReq', (proxyReq, req) => {
                if (live) return
                // What the Worker sets when deployed
                proxyReq.setHeader('X-Tenant', DEV_TENANT)
                if (req.headers.host) proxyReq.setHeader('X-Forwarded-Host', req.headers.host)
              })
              proxy.on('error', (_error, _req, res) => {
                if (!(res instanceof ServerResponse)) return
                unavailable(res, live
                  ? `${LIVE_SITE} did not answer.`
                  : `The Elysian host is not running on ${LOCAL_HOST}. Start it in elysian-platform: npm run dev:host`)
              })
            },
          },
        },
      },
    }),
    configureServer (server) {
      if (live) {
        server.middlewares.use('/api', (req, res, next) => {
          if (req.method === 'GET' || req.method === 'HEAD') return next()
          server.config.logger.warn(`[dev:live] refused ${req.method} /api${req.url}: reads only against the live site`)
          unavailable(res, 'Not sent: yarn dev:live only reads from the live site. Use yarn dev with the local host to try forms.')
        })
      }
      server.httpServer?.once('listening', () => {
        server.config.logger.info(`  /api -> ${target}${live ? ' (reads only)' : ` as tenant "${DEV_TENANT}"`}`)
      })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    devApi(),
    VueRouter(),
    seoPages(),
    // Do not pass `layoutsDirs` even though it's just the default ('src/layouts'):
    // vite-plugin-vue-layouts@0.10's canEnableClientLayout() checks for a key named
    // "layoutDirs" (no "s"), so passing the real "layoutsDirs" option always fails
    // that check and forces the heavier server-side layout mode. That mode installs
    // its own configureServer file watcher which intercepts every change under
    // src/layouts/** and routes it through a manual full-reload instead of letting
    // Vite's normal per-component HMR run - which is why editing files like
    // layouts/default/AppBar.vue or Footer.vue silently didn't hot reload. Omitting
    // the option keeps the plugin on its lightweight import.meta.glob-based client
    // layout path, which has no custom watcher and hot reloads normally.
    Layouts({
      defaultLayout: 'landing',
    }),
    Vue({
      template: { transformAssetUrls },
    }),
    // https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin#readme
    Vuetify({
      autoImport: true,
      styles: {
        configFile: 'src/styles/settings.scss',
      },
    }),
    Components(),
    Fonts({
      google: {
        families: [
          {
            name: 'Roboto',
            styles: 'wght@100;300;400;500;700;900',
          },
          {
            name: 'Inter',
            styles: 'wght@300;400;500;600;700;800',
          },
          {
            name: 'JetBrains Mono',
            styles: 'wght@400;500;600;700',
          },
          {
            name: 'Bodoni Moda',
            styles: 'ital,opsz,wght@0,6..96,400..700;1,6..96,400..700',
          },
          {
            name: 'Playfair Display',
            styles: 'ital,wght@0,400;0,500;1,400;1,500',
          },
          {
            name: 'Pinyon Script',
          },
          {
            name: 'Rufina',
            styles: 'wght@400;700',
          },
        ],
      },
    }),
    woff2PreloadsOnly(),
    AutoImport({
      imports: [
        'vue',
        'vue-router',
      ],
      dts: true,
      eslintrc: {
        enabled: true,
      },
      vueTemplate: true,
    }),
  ],
  define: { 'process.env': {} },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    extensions: [
      '.js',
      '.json',
      '.jsx',
      '.mjs',
      '.ts',
      '.tsx',
      '.vue',
    ],
  },
  server: {
    port: 3000,
  },
})
