<route lang="yaml">
meta:
  layout: landing
</route>

<!--
  A booking's own page: the one address every booking is shown at. A client lands here after paying a
  deposit on Stripe's page, or from the link they are emailed to pay from once their request is approved.
  The token in the address names the booking; the backend says where it stands.

  Nothing links here, and nothing sends a client here, unless online deposits are switched on for the site.
-->
<template>
  <v-container class="py-12 py-md-16">
    <v-skeleton-loader v-if="state === 'loading'" type="heading, paragraph, button" color="transparent" class="confirmed-column mx-auto" />

    <div v-else-if="state === 'missing'" class="text-center py-10" role="status">
      <h1 class="font-heading text-charcoal confirmed-heading mb-4">We couldn&rsquo;t find that booking</h1>
      <p class="font-display text-charcoal confirmed-copy mx-auto mb-8">
        This link isn&rsquo;t valid any more. If you were sent a newer one, please use it. If you have just booked, your
        confirmation email has the details.
      </p>
      <v-btn color="sage" size="large" rounded="0" class="font-nav tracking-wide text-caption" to="/booking">Back to sessions</v-btn>
    </div>

    <div v-else-if="booking && view" class="confirmed-layout mx-auto">
      <div class="confirmed-main">
        <span class="confirmed-tag font-nav tracking-wide text-caption text-charcoal" :class="`confirmed-tag--${view.tone}`">{{ view.tag }}</span>
        <h1 ref="heading" tabindex="-1" class="font-heading text-charcoal confirmed-heading mt-4 mb-4">{{ view.heading }}</h1>
        <p class="font-display text-charcoal confirmed-copy mb-8">{{ view.body }}</p>

        <div class="d-flex flex-wrap align-center ga-3 mb-4">
          <v-btn
            v-if="view.pay"
            color="sage"
            size="large"
            rounded="0"
            class="font-nav tracking-wide text-caption"
            :loading="paying"
            :disabled="paying"
            @click="pay"
          >
            {{ view.pay }}
          </v-btn>
          <v-btn
            v-if="view.calendar && calendar"
            color="sage"
            size="large"
            rounded="0"
            class="font-nav tracking-wide text-caption"
            :href="calendar.file"
            :download="calendar.name"
          >
            Add to calendar
          </v-btn>
          <v-btn
            v-if="view.calendar && calendar"
            variant="outlined"
            color="sage"
            size="large"
            rounded="0"
            class="font-nav tracking-wide text-caption"
            :href="calendar.google"
            target="_blank"
            rel="noopener"
          >
            Google Calendar
          </v-btn>
          <v-btn variant="text" color="sage" size="large" rounded="0" class="font-nav tracking-wide text-caption" to="/booking">
            Back to sessions
          </v-btn>
        </div>

        <v-alert v-if="payMessage" type="warning" variant="tonal" rounded="0" density="compact" class="font-display mb-4" role="status">
          {{ payMessage }}
        </v-alert>

        <div v-if="view.next" class="confirmed-next mt-10">
          <h2 class="font-nav tracking-widest text-caption text-stone mb-5">WHAT HAPPENS NEXT</h2>
          <ol class="timeline font-display text-charcoal">
            <li><strong class="font-weight-medium">Today</strong>{{ view.today }}</li>
            <li v-if="booking.state === 'Requested'">
              {{ depositLater
                ? 'Once your request is approved, a link to pay your deposit arrives by email. Paying it confirms your session.'
                : "I'll reach out within a day or two to collect your deposit, which confirms your session." }}
            </li>
            <li>The remaining balance is due by the end of your session.</li>
            <li>Your edited gallery arrives within 10&ndash;14 days, in a private online gallery.</li>
          </ol>
        </div>

        <p class="font-display text-stone confirmed-help mt-10 mb-0">
          Need to change something? <router-link to="/contact" class="text-sage">Get in touch</router-link> and we&rsquo;ll sort it out.
        </p>
      </div>

      <v-sheet color="surface" border rounded="0" class="confirmed-summary" tag="aside" aria-label="Your booking">
        <ResponsivePhoto v-if="cover" :photo="cover" :sizes="PHOTO_SIZES.sessionCard" aspect-ratio="1.5" alt="" eager />
        <div class="pa-6 pa-md-7">
          <h2 class="font-heading text-charcoal summary-title mb-1">{{ booking.title }}</h2>
          <p class="font-nav text-stone summary-meta mb-5">{{ meta }}</p>

          <p class="font-display text-charcoal font-weight-medium summary-date mb-0">{{ formatLongDate(booking.start) }}</p>
          <p class="font-display text-stone mb-0">
            {{ formatTime(booking.start) }} &ndash; {{ formatTime(booking.end) }} ({{ timeZoneLabel(booking.start) }})
          </p>

          <template v-if="view.amounts.length">
            <v-divider color="stone-light" opacity="0.6" class="my-5"></v-divider>
            <dl class="summary-amounts font-display">
              <div v-for="amount in view.amounts" :key="amount.label">
                <dt class="text-stone">{{ amount.label }}</dt>
                <dd class="text-charcoal font-weight-medium">{{ amount.value }}</dd>
              </div>
            </dl>
          </template>

          <template v-if="booking.reference">
            <v-divider color="stone-light" opacity="0.6" class="my-5"></v-divider>
            <p class="font-nav text-stone summary-reference mb-0">Reference <strong class="text-charcoal">{{ booking.reference }}</strong></p>
          </template>
        </div>
      </v-sheet>
    </div>
  </v-container>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import apiClient from '@/api/elysianClient'
import ResponsivePhoto from '@/components/Photo/ResponsivePhoto.vue'
import { depositOnApproval, useSessionStore } from '@/store/sessions'
import { usePhotoStore } from '@/store/photos'
import { PHOTO_SIZES } from '@/utils/photoUrls'
import { applyPageSeo, SITE_NAME } from '@/utils/seo'
import { formatDuration, formatLongDate, formatTime, timeZoneLabel } from '@/utils/bookingFormat'
import {
  BOOKING_TOKEN_HEADER, CONFIRMATION_KEY, CONFIRMATION_PATH, asToken, calendarEntry, calendarFile, confirmationLink, confirmationView,
  googleCalendarUrl, isAwaiting, readBookingStatus, type BookingStatus, type ConfirmationKind,
} from '@/utils/bookingStatus'

const route = useRoute()
const router = useRouter()
const sessions = useSessionStore()
const photos = usePhotoStore()

// Never a page to find in a search: it shows one client's booking
applyPageSeo(route.path, {
  page: { title: `Your booking | ${SITE_NAME}`, description: 'Your session booking.', heading: 'Your booking', breadcrumbs: [], noindex: true },
})

const state = ref<'loading' | 'missing' | 'shown'>('loading')
const booking = ref<BookingStatus | null>(null)
const kind = ref<ConfirmationKind>('booking')
const heading = ref<HTMLElement>()
const paying = ref(false)
const payMessage = ref('')
let token = ''

const session = computed(() => booking.value?.slug ? sessions.bySlug(booking.value.slug) : undefined)
const depositLater = computed(() => session.value ? depositOnApproval(session.value) : null)
const view = computed(() => booking.value ? confirmationView(booking.value, kind.value, depositLater.value) : null)
const location = computed(() => session.value?.location?.trim() ?? '')
const meta = computed(() => booking.value
  ? [formatDuration(Math.round((booking.value.end.getTime() - booking.value.start.getTime()) / 60_000)), location.value].filter(Boolean).join(' · ')
  : '')
// The session's own cover, or its category's, as on the session cards
const cover = computed(() => session.value?.coverPhoto
  ?? (session.value?.portfolioCategory ? photos.coverFor(session.value.portfolioCategory) : undefined))

// ---- A calendar entry to keep, once the session is theirs
let calendarUrl = ''
const calendar = computed(() => {
  if (!booking.value || !view.value?.calendar) return null
  const entry = calendarEntry(booking.value, SITE_NAME, location.value, window.location.hostname)
  if (calendarUrl) URL.revokeObjectURL(calendarUrl)
  calendarUrl = URL.createObjectURL(new Blob([calendarFile(entry)], { type: 'text/calendar;charset=utf-8' }))
  return { file: calendarUrl, name: `${booking.value.slug || 'session'}.ics`, google: googleCalendarUrl(entry) }
})
onBeforeUnmount(() => { if (calendarUrl) URL.revokeObjectURL(calendarUrl) })

const kept = {
  read: () => { try { return asToken(sessionStorage.getItem(CONFIRMATION_KEY)) } catch { return null } },
  write: (value: string) => { try { sessionStorage.setItem(CONFIRMATION_KEY, value) } catch { /* the page still works for this load */ } },
  clear: () => { try { sessionStorage.removeItem(CONFIRMATION_KEY) } catch { /* nothing kept */ } },
}

const headers = () => ({ [BOOKING_TOKEN_HEADER]: token })

/**
 * Where the booking stands. Back from a finished checkout, the backend asks Stripe there and then; if it
 * still can't say, it is asked again a few times. Null when nothing is known of the booking, undefined when
 * it couldn't be asked.
 */
async function ask(): Promise<BookingStatus | null | undefined> {
  let last: BookingStatus | undefined
  for (let attempt = 0; attempt < (kind.value === 'paid' ? 4 : 2); attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 1500))
    const response = await apiClient.getData('/api/booking/hold', headers())
    if (response.statusCode === 404) return null
    if (!response.success) continue
    const found = readBookingStatus(response.data)
    if (!found) return null
    if (kind.value !== 'paid' || !isAwaiting(found)) return found
    last = found
  }
  return last
}

async function load() {
  // The token names one booking. Once read it comes off the address, so it isn't kept in history or shared
  // with a copied link; it is kept for the visit (this tab only) so a reload still shows the booking.
  const fromAddress = confirmationLink(route.query)
  if (Object.keys(route.query).length) await router.replace({ path: CONFIRMATION_PATH })
  const remembered = fromAddress ? null : kept.read()
  const link = fromAddress ?? (remembered ? { kind: 'booking' as const, token: remembered } : null)
  if (!link) {
    state.value = 'missing'
    return
  }
  token = link.token
  kind.value = link.kind

  const found = await ask()
  if (!found) {
    if (found === null) kept.clear()
    state.value = 'missing'
    return
  }
  kept.write(token)

  // For the session's cover and where it takes place. A booking is shown without them just as well.
  await Promise.race([sessions.load(), new Promise(resolve => setTimeout(resolve, 4000))])
  photos.load()

  booking.value = found
  state.value = 'shown'
  await nextTick()
  heading.value?.focus()
}

/** On to Stripe's page for the deposit, made there and then. Only ever to Stripe's own checkout. */
async function pay() {
  if (!booking.value || paying.value) return
  // A time held to book already has its page at Stripe
  if (booking.value.state === 'AwaitingPayment' && booking.value.paymentUrl) {
    window.location.assign(booking.value.paymentUrl)
    return
  }

  paying.value = true
  payMessage.value = ''
  const response = await apiClient.postData('/api/booking/hold/pay', null, headers())
  const answer = response.success ? readBookingStatus(response.data) : null

  if (answer?.state === 'AwaitingDeposit' && answer.paymentUrl) {
    window.location.assign(answer.paymentUrl)
    return
  }
  paying.value = false

  // Paid, declined or replaced by a newer link since the page was opened: show what is true now
  if (answer && answer.state !== 'AwaitingDeposit') {
    booking.value = answer
    return
  }
  if (response.statusCode === 404) {
    kept.clear()
    state.value = 'missing'
    return
  }
  payMessage.value = response.statusCode === 429
    ? 'Too many attempts. Please wait a minute and try again.'
    : answer
      ? "Online payment isn't available right now. Please get in touch and we'll sort out your deposit another way."
      : "The payment page couldn't be opened. Please try again in a moment."
}

load()
</script>

<style scoped>
.confirmed-column {
  max-width: 760px;
}

.confirmed-layout {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 3rem 4rem;
  max-width: 1120px;
}

.confirmed-main {
  flex: 999 1 420px;
  min-width: 0;
}

.confirmed-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.875rem;
  border-radius: 999px;
  background: rgba(var(--v-theme-sage), 0.14);
  font-weight: 600;
}

.confirmed-tag::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-sage));
}

.confirmed-tag--waiting::before {
  background: transparent;
  box-shadow: inset 0 0 0 2px rgb(var(--v-theme-sage));
}

.confirmed-tag--closed {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.confirmed-tag--closed::before {
  background: rgba(var(--v-theme-on-surface), 0.45);
}

.confirmed-heading {
  font-size: clamp(2rem, 2.4vw + 1.2rem, 3rem);
  line-height: 1.1;
}

.confirmed-heading:focus {
  outline: none;
}

.confirmed-copy {
  font-size: 1.125rem;
  line-height: 1.6;
  max-width: 34em;
}

.confirmed-help {
  font-size: 1rem;
}

.timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 1.0625rem;
  line-height: 1.6;
}

.timeline li {
  position: relative;
  max-width: 34em;
  padding: 0 0 1.25rem 1.875rem;
}

.timeline li:last-child {
  padding-bottom: 0;
}

.timeline li::before {
  content: '';
  position: absolute;
  top: 0.45em;
  left: 0;
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  border: 2px solid rgb(var(--v-theme-sage));
  border-radius: 50%;
  background: rgb(var(--v-theme-background));
}

.timeline li:first-child::before {
  background: rgb(var(--v-theme-sage));
}

.timeline li::after {
  content: '';
  position: absolute;
  top: calc(0.45em + 16px);
  bottom: -0.25em;
  left: 5px;
  width: 2px;
  background: rgba(var(--v-theme-on-surface), 0.14);
}

.timeline li:last-child::after {
  display: none;
}

.timeline strong {
  display: block;
}

.confirmed-summary {
  flex: 1 1 320px;
  min-width: 0;
  max-width: 460px;
  overflow: hidden;
  box-shadow: 0 24px 48px -24px rgba(33, 31, 28, 0.25);
}

.summary-title {
  font-size: 1.75rem;
  line-height: 1.2;
}

.summary-meta {
  font-size: 0.875rem;
  letter-spacing: 0.02em;
}

.summary-date {
  font-size: 1.125rem;
}

.summary-amounts {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  margin: 0;
}

.summary-amounts div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.summary-amounts dd {
  margin: 0;
  text-align: right;
}

.summary-reference {
  font-size: 0.875rem;
  letter-spacing: 0.04em;
}

@media (max-width: 760px) {
  .confirmed-summary {
    max-width: none;
  }
}
</style>
