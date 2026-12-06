import { createSiteWorker, forwardToElysian } from '@robsmitha/site-edge'
import { createGalleryEdge } from '@robsmitha/client-gallery/edge'
import * as pages from '@robsmitha/client-gallery/server'
import { adminRedirect } from './adminRedirect'

// This Worker serves one tenant, and says so itself. The browser never chooses.
const TENANT = 'aspensmitha'
const site = createSiteWorker({ tenant: TENANT })

// Paths that are files, never app routes. When one is missing the answer is a 404, not the app's page:
// a browser asking for last week's script after a deploy must not be handed HTML to cache as that script.
// /_t/ holds the client gallery's files, copied from its package when the site is built.
const FILE_PATHS = /^\/(assets\/|_t\/|favicon\.)/

// Everything a client gallery answers: its pages under /g/, and the API calls its page makes. The gallery's
// own code decides which of those calls a browser may make; the rest are a 404, as on every other site.
const GALLERY_PATHS = /^\/(g\/|api\/galleries\/|api\/gallery-folders\/|api\/gallery-preview$)/

interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }

type Env = Parameters<typeof site.fetch>[1] & {
  ELYSIAN_ORIGIN: string
  ELYSIAN_EDGE_CREDENTIAL: string
  /** The edge store Elysian publishes each gallery's head to. Read only, and only this tenant's keys. */
  SITES: { get(key: string): Promise<string | null> }
  DOWNLOAD_LIMITER: RateLimiter
  FAVORITE_LIMITER: RateLimiter
  FORM_LIMITER: RateLimiter
  CF_VERSION_METADATA?: { id: string }
  /** Where the gallery's photos come from: the platform's images host */
  IMAGES_ORIGIN: string
  /** Only for local development, where gallery photos come from the images Worker on this machine */
  GALLERY_IMAGES_ORIGIN?: string
  /** The admin app, which shows a gallery's preview in a frame */
  ADMIN_ORIGIN: string
}

// The same gallery page and rules as every shared-template site, from the gallery's own package. Made on the
// first request, since the origins come from the Worker's settings.
let gallery: ReturnType<typeof createGalleryEdge<Env>> | undefined

function galleryFor(env: Env) {
  gallery ??= createGalleryEdge<Env>({
    tenant: TENANT,
    brand: { name: 'Aspen Smitha Photography', accent: '#5e3ba3' },
    pages,
    store: (_, e) => e.SITES,
    limiters: (_, e) => ({ download: e.DOWNLOAD_LIMITER, favorite: e.FAVORITE_LIMITER, form: e.FORM_LIMITER }),
    build: (_, e) => e.CF_VERSION_METADATA?.id,
    imagesOrigin: env.IMAGES_ORIGIN,
    galleryImagesOrigin: env.GALLERY_IMAGES_ORIGIN,
    adminOrigin: env.ADMIN_ORIGIN,
    forward: (request, tenant) =>
      forwardToElysian(request, { origin: env.ELYSIAN_ORIGIN, credential: env.ELYSIAN_EDGE_CREDENTIAL, tenant }),
  })
  return gallery
}

const notFound = () =>
  new Response('Not found.', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  })

// Files that exist, prerendered pages and the old-address redirects are answered by static assets and never
// reach this code. What does reach it: /api/*, /g/*, and any path with no file behind it.
export default {
  async fetch(request: Request, env: Env, ctx?: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (GALLERY_PATHS.test(pathname)) {
      const answer = await galleryFor(env).handle(request, env, ctx)
      if (answer) return answer
    }

    if (pathname.startsWith('/api/')) {
      return site.fetch(request, env)
    }

    const isRead = request.method === 'GET' || request.method === 'HEAD'
    if (!env.ASSETS || !isRead || FILE_PATHS.test(pathname)) {
      return notFound()
    }

    // An old management address: the admin app has it now. Not cached, so it can change without waiting.
    const moved = adminRedirect(pathname)
    if (moved) {
      return new Response(null, { status: 302, headers: { location: moved, 'cache-control': 'no-store' } })
    }

    // An app route (a story, a booking page), or a gallery address with no gallery behind it: serve the app
    // and let it route, so it shows its own not-found page
    return env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method, headers: request.headers }))
  },
}
