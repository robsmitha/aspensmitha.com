// Utilities
import { defineStore } from 'pinia'
import apiClient from '@/api/elysianClient'
import type { PortfolioPhoto } from '@/utils/photoUrls'

/**
 * A session product (edited in the admin app, under Sessions). The
 * Investment page and both booking pages read the same list.
 */
export type BookingSession = {
  productId: number
  /** URL segment: /booking/{slug} */
  slug: string
  title: string
  /** Paragraphs separated by blank lines; the first is the short summary */
  description: string | null
  durationMinutes: number
  price: number | null
  /** Variable pricing: shown as a starting price, e.g. "$400+" */
  isPriceFrom: boolean
  location: string | null
  /** Investment page section, e.g. "Portraits" */
  collection: string
  features: string[]
  /** Portfolio category slug, used for the fallback cover and the Contact form */
  portfolioCategory: string | null
  isBookable: boolean
  sortOrder: number
  coverPhoto: PortfolioPhoto | null
  /**
   * The deposit taken online for this session, in cents. Absent or null unless online deposits are switched
   * on for the site and its payment account can take them: nothing about deposits shows without it.
   */
  depositCents?: number | null
  /** "Required": paid to book. "AfterApproval": paid from a link the client is emailed once the booking is approved. */
  depositMode?: string | null
}

/** The deposit a client pays on Stripe's page to book this session, in cents; null when none is */
export const depositToBook = (session: Pick<BookingSession, 'depositCents' | 'depositMode'>): number | null =>
  session.depositCents && session.depositMode === 'Required' ? session.depositCents : null

/** The deposit a client is sent a link for once their request is approved, in cents; null when none is */
export const depositOnApproval = (session: Pick<BookingSession, 'depositCents' | 'depositMode'>): number | null =>
  session.depositCents && session.depositMode === 'AfterApproval' ? session.depositCents : null

type State = {
  sessions: BookingSession[]
  loaded: boolean
  failed: boolean
}

// One in-flight request shared by every caller; the response is HTTP-cached for a few minutes
let loading: Promise<void> | null = null

export const useSessionStore = defineStore('sessions', {
  state: (): State => ({
    sessions: [],
    loaded: false,
    failed: false,
  }),
  getters: {
    bySlug: (state: State) => (slug: string): BookingSession | undefined => state.sessions.find(s => s.slug === slug),
    /** Sessions grouped by collection, in the order collections first appear */
    collections: (state: State): { name: string, sessions: BookingSession[] }[] => {
      const groups = new Map<string, BookingSession[]>()
      for (const session of state.sessions) {
        groups.set(session.collection, [...(groups.get(session.collection) ?? []), session])
      }
      return Array.from(groups, ([name, sessions]) => ({ name, sessions }))
    },
  },
  actions: {
    load(): Promise<void> {
      loading ??= (async () => {
        const response = await apiClient.getData('/api/booking/sessions')
        if (response.success && Array.isArray(response.data)) {
          this.sessions = response.data
          this.failed = false
        } else {
          console.error('Failed to load sessions.', response.errorMessage)
          this.failed = true
          loading = null
        }
        this.loaded = true
      })()
      return loading
    },
  },
})
