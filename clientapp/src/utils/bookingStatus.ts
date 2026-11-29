/**
 * A booking's own page (/booking/confirmed) and the deposit a booking may need: whose booking the address
 * names, what the backend says about it, what to tell the client, and a calendar entry they can keep.
 *
 * The backend is the only word on where a booking stands. Nothing here runs unless the backend says a
 * deposit is taken online, or a client arrives with a booking's token.
 *
 * No Vue and no DOM, so it reads the same as the shared sites' version of these rules.
 */

/** The page every booking is shown at. The backend sends clients here (Booking:ConfirmationPagePath). */
export const CONFIRMATION_PATH = '/booking/confirmed'

/** The header a booking's token travels in. It must match the backend's. */
export const BOOKING_TOKEN_HEADER = 'X-Booking-Token'

/** Where the token is kept for the visit (this tab only), so a reload of the page still shows the booking */
export const CONFIRMATION_KEY = 'booking-confirmation'

const TOKEN = /^[A-Za-z0-9_-]{43}$/
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,118}[a-z0-9])?$/

/** A booking's token, or null when it isn't one */
export const asToken = (value: unknown): string | null => typeof value === 'string' && TOKEN.test(value) ? value : null

/** Only Stripe's own checkout, over HTTPS, whatever the backend answered */
export function isCheckoutUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com' && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

/** "$100", or "$62.50" */
export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })
}

/** "Sam" from "Sam Rivera" */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? ''

/**
 * Why the visitor is on the booking's page: they have just paid on Stripe's page ("paid", which says nothing
 * about whether the payment went through), they opened the link they were emailed to pay from ("pay"), or
 * they have just made a booking ("booking").
 */
export type ConfirmationKind = 'paid' | 'pay' | 'booking'

/** The booking an address names, or null for a visit without one, or with a token that isn't one */
export function confirmationLink(query: Record<string, unknown>): { kind: ConfirmationKind, token: string } | null {
  for (const kind of ['paid', 'pay', 'booking'] as const) {
    if (query[kind] !== undefined) {
      const token = asToken(query[kind])
      return token ? { kind, token } : null
    }
  }
  return null
}

/** A booking, as the backend tells its client */
export interface BookingStatus {
  state: 'Confirmed' | 'AwaitingPayment' | 'Released' | 'Requested' | 'AwaitingDeposit' | 'Declined'
  slug: string
  title: string
  start: Date
  end: Date
  name: string
  email: string
  depositCents: number | null
  /** It was paid by card on Stripe's page, not straight to the photographer */
  depositPaidOnline: boolean
  /** Stripe's page for the deposit, when one is open; null when there is nowhere to pay, or it isn't Stripe's */
  paymentUrl: string | null
  /** The session's price when it was booked, in cents */
  priceCents: number | null
  isPriceFrom: boolean
  /** A short name for the booking, e.g. "4F7K-2M9Q" */
  reference: string
}

const STATES = ['Confirmed', 'AwaitingPayment', 'Released', 'Requested', 'AwaitingDeposit', 'Declined']

/** The backend's answer about a booking, or null when it isn't one */
export function readBookingStatus(body: unknown): BookingStatus | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const value = body as Record<string, unknown>
  const start = typeof value.start === 'string' ? new Date(value.start) : null
  if (typeof value.state !== 'string' || !STATES.includes(value.state) || !start || Number.isNaN(start.getTime())) return null

  const given = typeof value.end === 'string' ? new Date(value.end) : null
  const minutes = typeof value.durationMinutes === 'number' && value.durationMinutes > 0 && value.durationMinutes <= 1440 ? value.durationMinutes : 60
  const end = given && !Number.isNaN(given.getTime()) && given > start ? given : new Date(start.getTime() + minutes * 60_000)

  return {
    state: value.state as BookingStatus['state'],
    slug: typeof value.slug === 'string' && SLUG.test(value.slug) ? value.slug : '',
    title: typeof value.title === 'string' ? value.title : '',
    start,
    end,
    name: typeof value.name === 'string' ? value.name : '',
    email: typeof value.email === 'string' ? value.email : '',
    depositCents: typeof value.depositCents === 'number' && Number.isFinite(value.depositCents) ? value.depositCents : null,
    depositPaidOnline: value.depositPaidOnline === true,
    paymentUrl: isCheckoutUrl(value.paymentUrl) ? value.paymentUrl : null,
    priceCents: typeof value.priceCents === 'number' && Number.isFinite(value.priceCents) ? value.priceCents : null,
    isPriceFrom: value.isPriceFrom === true,
    reference: typeof value.reference === 'string' && /^[0-9A-Z-]{1,20}$/.test(value.reference) ? value.reference : '',
  }
}

/** A deposit is still being paid: held to book, or approved and waiting */
export const isAwaiting = (booking: BookingStatus) => booking.state === 'AwaitingPayment' || booking.state === 'AwaitingDeposit'

export interface ConfirmationView {
  /** "done" for booked, "waiting" for something still to happen, "closed" for no booking */
  tone: 'done' | 'waiting' | 'closed'
  tag: string
  heading: string
  body: string
  /** What the button that leads to Stripe says; null when there is nothing to pay */
  pay: string | null
  /** The session is theirs, so it can go in their calendar */
  calendar: boolean
  /** "What happens next" belongs here: there is a booking, or a request for one */
  next: boolean
  /** The first line of "what happens next" */
  today: string
  amounts: { label: string, value: string }[]
}

/**
 * What the page says about a booking.
 * @param kind Why the visitor is here
 * @param depositLater The deposit a request is sent a link for once it is approved, in cents; null when none is
 */
export function confirmationView(booking: BookingStatus, kind: ConfirmationKind, depositLater: number | null = null): ConfirmationView {
  const name = firstName(booking.name)
  const deposit = booking.depositCents == null ? '' : formatCents(booking.depositCents)
  const price = booking.priceCents == null ? '' : `${formatCents(booking.priceCents)}${booking.isPriceFrom ? '+' : ''}`
  const amounts = price ? [{ label: 'Session price', value: price }] : []
  const due = deposit ? [...amounts, { label: 'Deposit due', value: deposit }] : amounts
  const base = { pay: null, calendar: false, next: false, today: '', amounts }

  if (booking.state === 'Confirmed') {
    const paid = booking.depositPaidOnline && !!deposit
    return {
      ...base,
      tone: 'done',
      tag: 'Confirmed',
      heading: `Thank you, ${name}. Your session is booked.`,
      body: paid
        ? `Your ${deposit} deposit is paid. A confirmation is on its way to ${booking.email}, and your card receipt comes separately from Stripe.`
        : `Your session is confirmed. A confirmation is on its way to ${booking.email}.`,
      calendar: true,
      next: true,
      today: 'Your confirmation email is on its way, and your time is on my calendar.',
      amounts: paid ? [...amounts, { label: 'Deposit paid', value: deposit }] : amounts,
    }
  }

  // Back from a finished checkout, and Stripe hasn't said "paid" yet: nothing is promised, nothing is asked for again
  if (isAwaiting(booking) && kind === 'paid') {
    return {
      ...base,
      tone: 'waiting',
      tag: 'Payment received',
      heading: `Thank you, ${name}.`,
      body: `Your payment is being confirmed. A confirmation will be sent to ${booking.email} as soon as it is; there is nothing more you need to do.`,
      amounts: due,
    }
  }

  if (booking.state === 'AwaitingDeposit') {
    return {
      ...base,
      tone: 'waiting',
      tag: 'Deposit due',
      heading: `${name}, your session is approved`,
      body: `Pay your ${deposit} deposit to confirm your session. Your time is held for you in the meantime.`,
      pay: 'Pay deposit',
      amounts: due,
    }
  }

  // Held while they pay to book, and they are here instead of on Stripe's page
  if (booking.state === 'AwaitingPayment') {
    return {
      ...base,
      tone: 'waiting',
      tag: 'Deposit due',
      heading: `Thank you, ${name}.`,
      body: `Your time is held for a short while. Pay your ${deposit} deposit to confirm your session.`,
      pay: booking.paymentUrl ? 'Continue to payment' : null,
      amounts: due,
    }
  }

  if (booking.state === 'Declined' || booking.state === 'Released') {
    const declined = booking.state === 'Declined'
    return {
      ...base,
      tone: 'closed',
      tag: 'Not booked',
      heading: declined ? 'This request is no longer open' : 'That time is no longer held',
      body: declined
        ? "This request is no longer open, so there is nothing to pay. You're welcome to choose another time."
        : 'That time was only held for a short while and no payment was taken. Please choose a time again.',
      amounts: [],
    }
  }

  return {
    ...base,
    tone: 'waiting',
    tag: 'Request received',
    heading: `Thank you, ${name}. Your request is in.`,
    body: depositLater
      ? `Once it is approved, a link to pay your ${formatCents(depositLater)} deposit will be emailed to ${booking.email}. Paying it confirms your session.`
      : `I'll follow up at ${booking.email}.`,
    next: true,
    today: 'Your request is with me, and your time is held while I look it over.',
  }
}

// ---- A calendar entry to keep

export interface CalendarEntry {
  title: string
  start: Date
  end: Date
  location: string
  description: string
  /** Names the entry, so adding it twice replaces it and doesn't double it */
  uid: string
}

/** "20261212T130000Z" */
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')

/** Text as an .ics file takes it: backslash, comma, semicolon and line breaks escaped */
const icsText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')

/** A line no longer than a calendar file allows, folded where it has to be */
function fold(line: string): string {
  const parts: string[] = []
  let rest = line
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73))
    rest = rest.slice(73)
  }
  parts.push(rest)
  return parts.join('\r\n ')
}

export function calendarEntry(booking: BookingStatus, siteName: string, location: string, host: string): CalendarEntry {
  return {
    title: siteName ? `${booking.title} with ${siteName}` : booking.title,
    start: booking.start,
    end: booking.end,
    location,
    description: booking.reference ? `Booking reference ${booking.reference}` : '',
    uid: `${booking.reference || stamp(booking.start)}@${host || 'booking'}`,
  }
}

/** The booking as a calendar file (.ics), which Apple Calendar, Outlook and Google Calendar all open */
export function calendarFile(entry: CalendarEntry, now: Date = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Elysian//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsText(entry.uid)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(entry.start)}`,
    `DTEND:${stamp(entry.end)}`,
    `SUMMARY:${icsText(entry.title)}`,
    entry.location ? `LOCATION:${icsText(entry.location)}` : '',
    entry.description ? `DESCRIPTION:${icsText(entry.description)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).map(fold).join('\r\n') + '\r\n'
}

/** The same booking as a link that opens Google Calendar with it filled in */
export function googleCalendarUrl(entry: CalendarEntry): string {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: entry.title,
    dates: `${stamp(entry.start)}/${stamp(entry.end)}`,
  })
  if (entry.location) query.set('location', entry.location)
  if (entry.description) query.set('details', entry.description)
  return `https://calendar.google.com/calendar/render?${query}`
}
