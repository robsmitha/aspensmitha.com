<template>
  <v-sheet color="ivory-deep" class="testimonials py-16 py-md-24">
    <v-container>
      <SectionHeading>Testimonials</SectionHeading>

      <div
        class="testimonials__region"
        role="region"
        aria-roledescription="carousel"
        aria-label="Client testimonials"
        @mouseenter="onHover(true)"
        @mouseleave="onHover(false)"
        @focusin="onFocusIn"
        @focusout="onFocusOut"
      >
        <!-- What screen readers get: the envelopes below are decoration -->
        <figure class="d-sr-only" :aria-live="playing ? 'off' : 'polite'">
          <blockquote>{{ active.quote }}</blockquote>
          <figcaption>{{ byline(active) }}</figcaption>
        </figure>

        <div ref="stageRef" class="pile" :class="`is-${phase}`" aria-hidden="true">
          <div class="pile__ground"></div>

          <div
            v-for="(item, k) in TESTIMONIALS"
            :key="k"
            class="pile__slot"
            :class="slotClass(k)"
          >
            <div class="envelope">
              <div class="envelope__back"></div>

              <div class="envelope__letter">
                <v-icon color="blush" size="28">mdi-format-quote-open</v-icon>
                <p class="envelope__quote font-display font-italic">{{ item.quote }}</p>
                <p class="envelope__byline font-nav tracking-widest">{{ byline(item) }}</p>
              </div>

              <div class="envelope__pocket">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path d="M0 0 L50 55 L100 0" class="envelope__fold" />
                  <path d="M0 100 L50 61 L100 100" class="envelope__fold envelope__fold--faint" />
                </svg>
                <span class="envelope__label font-nav tracking-widest">{{ byline(item) }}</span>
              </div>

              <div class="envelope__flap">
                <div class="envelope__face envelope__face--out">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                    <path d="M0 0 L50 100 L100 0" class="envelope__fold envelope__fold--edge" />
                  </svg>
                </div>
                <div class="envelope__face envelope__face--in"></div>
              </div>

              <div class="envelope__seal font-heading">AS</div>
            </div>
          </div>
        </div>

        <template v-if="count > 1">
          <div class="d-flex align-center justify-center ga-2 mt-10">
            <v-btn
              icon="mdi-chevron-left"
              variant="text"
              color="sage"
              size="small"
              aria-label="Previous testimonial"
              @click="go((target() - 1 + count) % count)"
            ></v-btn>

            <div class="d-flex align-center">
              <button
                v-for="(_, i) in TESTIMONIALS"
                :key="i"
                type="button"
                class="testimonials__dot"
                :class="{ 'testimonials__dot--active': i === current }"
                :aria-label="`Show testimonial ${i + 1} of ${count}`"
                :aria-current="i === current ? 'true' : undefined"
                @click="go(i)"
              ></button>
            </div>

            <v-btn
              icon="mdi-chevron-right"
              variant="text"
              color="sage"
              size="small"
              aria-label="Next testimonial"
              @click="go((target() + 1) % count)"
            ></v-btn>

            <span class="testimonials__sep" aria-hidden="true"></span>

            <v-btn
              :icon="playing ? 'mdi-pause' : 'mdi-play'"
              variant="text"
              color="sage"
              size="small"
              :aria-label="playing ? 'Pause testimonials' : 'Play testimonials'"
              @click="togglePlay"
            ></v-btn>
          </div>

          <!-- Fills while the timer runs down to the next testimonial -->
          <div class="testimonials__timer" aria-hidden="true">
            <div
              class="testimonials__timer-bar"
              :class="{ 'is-running': armed }"
              :style="{ animationDuration: `${AUTOPLAY_MS}ms` }"
            ></div>
          </div>
        </template>
      </div>
    </v-container>
  </v-sheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SectionHeading from '@/components/Landing/SectionHeading.vue'
import { TESTIMONIALS, type Testimonial } from '@/content/testimonials'

// A pile of envelopes, one per review. The top one opens and its letter comes
// out; on next the letter goes back in, the envelope is sealed, it swaps with
// the next envelope in the pile and that one opens.
//
// Phases (class on the pile):
//   closed  - everything sealed and still (also the state before it is seen)
//   open    - top envelope opens, letter rises out and settles in front
//   closing - letter goes back in, flap closes, seal presses
//   swap    - envelopes move to their new places; the old top tucks under
//
// These times must match the CSS animations in the style block.
const OPEN_MS = 1850
const CLOSE_MS = 1650
const SWAP_MS = 1000
const INTRO_DELAY_MS = 250
const AUTOPLAY_MS = 7000

type Phase = 'closed' | 'open' | 'closing' | 'swap'

const count = TESTIMONIALS.length
const current = ref(0)
const leaving = ref<number | null>(null)
const phase = ref<Phase>('closed')
const playing = ref(true)
const armed = ref(false)
const stageRef = ref<HTMLElement>()

const active = computed(() => TESTIMONIALS[current.value])

let timers: ReturnType<typeof setTimeout>[] = []
let autoTimer: ReturnType<typeof setTimeout> | undefined
let busy = false
let started = false
let pending: number | null = null
let inView = false
let hovering = false
let focused = false
let reduceMotion = false
let observer: IntersectionObserver | undefined

function byline (t: Testimonial) {
  return t.name ? `${t.name} · ${t.session}` : t.session
}

function slotClass (k: number) {
  const place = Math.min((k - current.value + count) % count, 2)
  return [`pos-${place}`, { 'is-top': k === current.value, 'is-leaving': k === leaving.value }]
}

function later (ms: number, fn: () => void) {
  timers.push(setTimeout(fn, reduceMotion ? Math.min(ms, 40) : ms))
}

function clearTimers () {
  timers.forEach(clearTimeout)
  timers = []
}

function target () {
  return pending ?? current.value
}

// Autoplay waits while the pointer or keyboard focus is on the slider, while
// it is off screen and while the tab is hidden.
function disarm () {
  clearTimeout(autoTimer)
  armed.value = false
}

function arm () {
  if (armed.value) return
  if (!playing.value || busy || !inView || hovering || focused || document.hidden || count < 2) return
  armed.value = true
  autoTimer = setTimeout(() => go((current.value + 1) % count), AUTOPLAY_MS)
}

function settle () {
  busy = false
  const next = pending
  pending = null
  if (next !== null && next !== current.value) go(next)
  else arm()
}

function open () {
  leaving.value = null
  phase.value = 'open'
  later(OPEN_MS, settle)
}

function intro () {
  started = true
  busy = true
  later(INTRO_DELAY_MS, open)
}

function go (k: number) {
  if (!started) {
    current.value = k
    intro()
    return
  }
  if (busy) {
    pending = k
    return
  }
  if (k === current.value) return

  disarm()
  busy = true
  phase.value = 'closing'
  later(CLOSE_MS, () => {
    leaving.value = current.value
    current.value = k
    phase.value = 'swap'
  })
  later(CLOSE_MS + SWAP_MS, open)
}

function togglePlay () {
  playing.value = !playing.value
  if (playing.value) arm()
  else disarm()
}

function onHover (on: boolean) {
  hovering = on
  if (on) disarm()
  else arm()
}

function onFocusIn (e: FocusEvent) {
  // Only keyboard focus pauses; a mouse click on a button also focuses it
  if (!(e.target as Element).matches(':focus-visible')) return
  focused = true
  disarm()
}

function onFocusOut (e: FocusEvent) {
  const region = e.currentTarget as HTMLElement
  if (region.contains(e.relatedTarget as Node | null)) return
  focused = false
  arm()
}

function onVisibility () {
  if (document.hidden) disarm()
  else arm()
}

onMounted(() => {
  reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // No autoplay for people who asked for less motion; they can still press play
  if (reduceMotion) playing.value = false

  document.addEventListener('visibilitychange', onVisibility)

  // Open the first envelope when the pile is on screen, not on page load
  if (!('IntersectionObserver' in window) || !stageRef.value) {
    inView = true
    intro()
    return
  }
  observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    if (!inView) disarm()
    else if (!started) intro()
    else arm()
  }, { threshold: 0.5 })
  observer.observe(stageRef.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
  clearTimers()
  disarm()
})
</script>

<style scoped>
.testimonials {
  /* The envelope swings out sideways during a swap; don't let it widen the page */
  overflow-x: clip;
}

/* ---- Pile geometry. Fixed heights, so nothing below moves when the testimonial changes. ---- */
.pile {
  --env-h: 350px;
  --flap-h: 200px;
  --letter-x: 20px;
  --letter-top: 18px;
  --letter-h: 316px;
  /* How far the letter sits above the envelope once out, and its tilt */
  --rest: -70px;
  --tilt: -1.2deg;
  /* Highest point of the letter on its way out: just clear of the envelope */
  --peak: calc(-1 * (var(--letter-top) + var(--letter-h) + 12px));
  --pile-x: 18px;
  --seal: 64px;
  /* Room above the open flap for most of the letter's lift; the rest passes over the heading's margin */
  --headroom: 64px;

  position: relative;
  height: calc(var(--headroom) + var(--flap-h) + var(--env-h) + 24px);
}

@media (max-width: 639px) {
  /* Nearly square envelope on phones so the longest review still fits at a readable size */
  .pile {
    --env-h: 372px;
    --flap-h: 212px;
    --letter-x: 12px;
    --letter-top: 16px;
    --letter-h: 340px;
    --rest: -48px;
    --pile-x: 10px;
    --seal: 52px;
    --headroom: 96px;
  }
}

.pile__ground {
  position: absolute;
  left: 50%;
  bottom: 4px;
  width: min(700px, 110%);
  height: 48px;
  transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(44, 49, 38, 0.15), rgba(44, 49, 38, 0));
}

/* Where each envelope sits in the pile */
.pile__slot {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 24px;
  width: min(580px, 100%);
  height: var(--env-h);
  margin-inline: auto;
}

.pos-0 { transform: rotate(-0.5deg); z-index: 3; }
.pos-1 { transform: translate(var(--pile-x), 12px) rotate(2.4deg); z-index: 2; }
.pos-2 { transform: translate(calc(-1 * var(--pile-x)), 20px) rotate(-2.8deg); z-index: 1; }

/* ---- One envelope: white paper outside, sage lining inside ---- */
.envelope {
  position: absolute;
  inset: 0;
  perspective: 1600px;
  border-radius: 3px;
  box-shadow: 0 16px 28px -20px rgba(44, 49, 38, 0.5);
}

.envelope__back,
.envelope__face--in {
  background-image: repeating-linear-gradient(135deg, rgba(249, 250, 246, 0.1) 0 1px, transparent 1px 9px);
}

.envelope__back {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: 3px;
  background-color: rgb(var(--v-theme-sage));
}

.envelope__letter {
  position: absolute;
  left: var(--letter-x);
  right: var(--letter-x);
  top: var(--letter-top);
  height: var(--letter-h);
  z-index: 2;
  box-sizing: border-box;
  padding: 24px 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  background: #fff;
  border-radius: 2px;
  box-shadow: 0 1px 2px rgba(44, 49, 38, 0.08), 0 22px 40px -22px rgba(44, 49, 38, 0.4);
}

.envelope__quote {
  margin: 0;
  font-size: 18px;
  line-height: 1.55;
  color: rgb(var(--v-theme-charcoal));
}

.envelope__byline {
  margin: 6px 0 0;
  font-size: 12px;
  text-transform: uppercase;
  color: rgb(var(--v-theme-charcoal-light));
}

@media (max-width: 639px) {
  .envelope__letter {
    padding: 18px 20px;
    gap: 8px;
  }

  .envelope__quote {
    font-size: 15px;
    line-height: 1.5;
  }
}

.envelope__pocket {
  position: absolute;
  inset: 0;
  z-index: 3;
  border-radius: 3px;
  background: #f7f8f2;
  clip-path: polygon(0 0, 50% 55%, 100% 0, 100% 100%, 0 100%);
}

.envelope__pocket svg,
.envelope__face svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.envelope__fold {
  fill: none;
  stroke: rgba(44, 49, 38, 0.14);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.envelope__fold--faint {
  stroke: rgba(44, 49, 38, 0.07);
  stroke-width: 1;
}

.envelope__fold--edge {
  stroke: rgba(44, 49, 38, 0.18);
}

.envelope__label {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 22px;
  font-size: 11px;
  text-align: center;
  text-transform: uppercase;
  color: rgb(var(--v-theme-charcoal-light));
}

.envelope__flap {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: var(--flap-h);
  z-index: 4;
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}

.envelope__face {
  position: absolute;
  inset: 0;
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

.envelope__face--out {
  clip-path: polygon(0 0, 100% 0, 50% 100%);
  background: #fcfcf8;
}

/* The inside of the flap, seen once it has swung up */
.envelope__face--in {
  transform: rotateX(180deg);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  background-color: rgb(var(--v-theme-blush-dark));
}

.envelope__seal {
  position: absolute;
  left: 50%;
  top: var(--flap-h);
  width: var(--seal);
  height: var(--seal);
  margin: calc(var(--seal) / -2 - 2px) 0 0 calc(var(--seal) / -2);
  z-index: 5;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgb(var(--v-theme-sage));
  box-shadow:
    0 2px 0 rgba(44, 49, 38, 0.18),
    inset 0 0 0 5px rgba(249, 250, 246, 0.1),
    inset 0 0 0 6px rgba(44, 49, 38, 0.12);
  font-size: calc(var(--seal) * 0.31);
  letter-spacing: 0.04em;
  color: rgb(var(--v-theme-ivory));
}

/* ---- OPEN: seal lifts, flap swings up (behind the letter once edge-on), letter rises out and settles in front ---- */
.is-open .is-top .envelope__seal {
  transform: translateY(-18px) scale(0.6);
  opacity: 0;
  transition: transform 0.28s cubic-bezier(0.5, 0, 0.75, 0), opacity 0.22s linear;
}

.is-open .is-top .envelope__flap {
  transform: rotateX(180deg);
  z-index: 1;
  transition: transform 0.6s cubic-bezier(0.55, 0, 0.25, 1) 0.15s, z-index 0s 0.45s;
}

.is-open .is-top .envelope__letter {
  animation: letter-out 1.25s 0.55s both;
}

@keyframes letter-out {
  0% { transform: translateY(0); z-index: 2; animation-timing-function: cubic-bezier(0.45, 0, 0.25, 1); }
  50% { transform: translateY(var(--peak)); z-index: 2; animation-timing-function: cubic-bezier(0.2, 0.7, 0.2, 1); }
  50.1% { z-index: 6; }
  100% { transform: translateY(var(--rest)) rotate(var(--tilt)); z-index: 6; }
}

/* ---- CLOSING: letter lifts, slips back behind the pocket, flap closes, seal presses ---- */
.is-closing .is-top .envelope__letter {
  animation: letter-in 0.9s both;
}

@keyframes letter-in {
  0% { transform: translateY(var(--rest)) rotate(var(--tilt)); z-index: 6; animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  45% { transform: translateY(var(--peak)); z-index: 6; animation-timing-function: cubic-bezier(0.5, 0, 0.2, 1); }
  45.1% { z-index: 2; }
  100% { transform: translateY(0); z-index: 2; }
}

.is-closing .is-top .envelope__flap {
  transition: transform 0.5s cubic-bezier(0.55, 0, 0.25, 1) 0.85s, z-index 0s 1.1s;
}

.is-closing .is-top .envelope__seal {
  transition: transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.5) 1.3s, opacity 0.15s linear 1.3s;
}

/* ---- SWAP: every envelope glides to its new place. The sealed one swings out and tucks
   underneath while the next one lifts up and forward; layers trade places mid-swing. ---- */
.is-swap .pile__slot {
  transition: transform 0.95s cubic-bezier(0.45, 0, 0.25, 1), z-index 0s 0.44s;
}

.is-swap .is-leaving .envelope {
  animation: envelope-leave 0.95s both;
}

.is-swap .is-top .envelope {
  animation: envelope-arrive 0.95s both;
}

@keyframes envelope-leave {
  0% { transform: none; animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
  46% { transform: translate(-53%, -8px) rotate(-7deg); animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
  100% { transform: none; }
}

@keyframes envelope-arrive {
  0% { transform: none; animation-timing-function: cubic-bezier(0.3, 0, 0.2, 1); }
  50% { transform: translate(26px, -40px) rotate(1.5deg) scale(1.015); animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1); }
  100% { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .pile *,
  .pile__slot {
    animation-duration: 1ms !important;
    animation-delay: 0s !important;
    transition-duration: 1ms !important;
    transition-delay: 0s !important;
  }
}

/* ---- Controls ---- */
/* 24px tap target around an 8px dot */
.testimonials__dot {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.testimonials__dot::after {
  content: '';
  width: 8px;
  height: 8px;
  border: 1px solid rgb(var(--v-theme-sage));
  border-radius: 50%;
  transition: background-color 0.2s ease;
}

.testimonials__dot--active::after {
  background-color: rgb(var(--v-theme-sage));
}

.testimonials__dot:focus-visible {
  outline: 2px solid rgb(var(--v-theme-sage));
  outline-offset: 3px;
}

.testimonials__sep {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: rgb(var(--v-theme-stone-light));
}

.testimonials__timer {
  width: 72px;
  height: 1px;
  margin: 14px auto 0;
  overflow: hidden;
  background: rgb(var(--v-theme-stone-light));
}

.testimonials__timer-bar {
  height: 1px;
  background: rgb(var(--v-theme-sage));
  transform: scaleX(0);
  transform-origin: 0 50%;
}

/* Duration is set inline from AUTOPLAY_MS */
.testimonials__timer-bar.is-running {
  animation: timer-fill linear both;
}

@keyframes timer-fill {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
</style>
