<template>
  <v-sheet color="surface" border rounded="0" class="booking-form pa-6 pa-sm-8 pa-md-10">
    <span class="font-nav tracking-widest text-caption text-blush">YOUR SESSION</span>
    <h2 class="font-heading text-charcoal booking-form__heading mt-1 mb-6">Confirm your details</h2>

    <dl class="booking-recap mb-8">
      <div>
        <dt class="font-nav tracking-wide text-caption text-stone">Session</dt>
        <dd class="font-display text-charcoal">{{ session.title }}</dd>
      </div>
      <div>
        <dt class="font-nav tracking-wide text-caption text-stone">Date</dt>
        <dd class="font-display text-charcoal">{{ formatLongDate(start) }}</dd>
      </div>
      <div>
        <dt class="font-nav tracking-wide text-caption text-stone">Time</dt>
        <dd class="font-display text-charcoal">{{ formatTime(start) }} &ndash; {{ formatTime(end) }}</dd>
      </div>
      <div>
        <dt class="font-nav tracking-wide text-caption text-stone">Time zone</dt>
        <dd class="font-display text-charcoal">{{ timeZoneLabel(start) }}</dd>
      </div>
      <div>
        <dt class="font-nav tracking-wide text-caption text-stone">Price</dt>
        <dd class="font-display text-charcoal">{{ formatPrice(session) }}</dd>
      </div>
      <!-- Only while a deposit is taken online for the session -->
      <div v-if="session.depositCents">
        <dt class="font-nav tracking-wide text-caption text-stone">{{ payToBook ? 'Deposit due now' : 'Deposit, once approved' }}</dt>
        <dd class="font-display text-charcoal">{{ formatCents(session.depositCents) }}</dd>
      </div>
    </dl>

    <v-form ref="formRef" class="booking-fields" validate-on="blur lazy" @submit.prevent="submit">
      <label for="booking-name" class="font-nav tracking-wide text-caption text-stone field-label">Name *</label>
      <v-text-field
        id="booking-name"
        v-model="form.name"
        :rules="nameRules"
        :error-messages="fieldErrors.name"
        variant="outlined"
        color="blush"
        rounded="0"
        placeholder="Enter your name"
        autocomplete="name"
        maxlength="100"
        class="font-display mb-4"
        @update:model-value="fieldErrors.name = []"
      ></v-text-field>

      <v-row>
        <v-col cols="12" sm="6">
          <label for="booking-email" class="font-nav tracking-wide text-caption text-stone field-label">Email *</label>
          <v-text-field
            id="booking-email"
            v-model="form.email"
            :rules="emailRules"
            :error-messages="fieldErrors.email"
            variant="outlined"
            color="blush"
            rounded="0"
            type="email"
            placeholder="Enter your email"
            autocomplete="email"
            maxlength="320"
            class="font-display mb-4"
            @update:model-value="fieldErrors.email = []"
          ></v-text-field>
        </v-col>

        <v-col cols="12" sm="6">
          <label for="booking-phone" class="font-nav tracking-wide text-caption text-stone field-label">Phone *</label>
          <v-text-field
            id="booking-phone"
            v-model="form.phone"
            :rules="requiredPhoneRules"
            :error-messages="fieldErrors.phone"
            variant="outlined"
            color="blush"
            rounded="0"
            type="tel"
            placeholder="Enter your phone number"
            autocomplete="tel"
            maxlength="30"
            class="font-display mb-4"
            @update:model-value="fieldErrors.phone = []"
          ></v-text-field>
        </v-col>
      </v-row>

        <label for="booking-referral" class="font-nav tracking-wide text-caption text-stone field-label">
          How did you hear about me? *
        </label>
        <v-select
          id="booking-referral"
          v-model="form.referralSource"
          :items="REFERRAL_SOURCES"
          :rules="referralSourceRules"
          :error-messages="fieldErrors.referralSource"
          variant="outlined"
          color="blush"
          rounded="0"
          placeholder="Select an option"
          class="font-display mb-4"
          @update:model-value="fieldErrors.referralSource = []"
        ></v-select>

        <template v-if="form.referralSource === OTHER_REFERRAL_SOURCE">
          <label for="booking-referral-other" class="font-nav tracking-wide text-caption text-stone field-label">
            Please specify *
          </label>
          <v-text-field
            id="booking-referral-other"
            v-model="form.referralOther"
            :rules="referralOtherRules(() => form.referralSource)"
            :error-messages="fieldErrors.referralSource"
            variant="outlined"
            color="blush"
            rounded="0"
            placeholder="Where did you hear about me?"
            maxlength="190"
            class="font-display mb-4"
            @update:model-value="fieldErrors.referralSource = []"
          ></v-text-field>
        </template>

      <label for="booking-social" class="font-nav tracking-wide text-caption text-stone field-label">
        {{ SOCIAL_HANDLE_LABEL }}
      </label>
      <v-text-field
        id="booking-social"
        v-model="form.socialHandle"
        :rules="socialHandleRules"
        :error-messages="fieldErrors.socialHandle"
        :hint="SOCIAL_HANDLE_HINT"
        persistent-hint
        variant="outlined"
        color="blush"
        rounded="0"
        :placeholder="SOCIAL_HANDLE_PLACEHOLDER"
        :maxlength="SOCIAL_HANDLE_MAX"
        autocapitalize="off"
        spellcheck="false"
        class="font-display social-field mb-6"
        @update:model-value="fieldErrors.socialHandle = []"
      ></v-text-field>

      <label for="booking-message" class="font-nav tracking-wide text-caption text-stone field-label">
        Tell me about your session
      </label>
      <v-textarea
        id="booking-message"
        v-model="form.message"
        :rules="messageRules"
        :error-messages="fieldErrors.message"
        variant="outlined"
        color="blush"
        rounded="0"
        rows="4"
        placeholder="Location ideas, who'll be joining, must-have images, or add-ons..."
        :counter="MESSAGE_MAX"
        class="font-display mb-2"
        @update:model-value="fieldErrors.message = []"
      ></v-textarea>

      <!-- Policies agreement is turned off for now; restore this block, the dialog and the script pieces marked "Policies" to bring it back
      <v-checkbox
        v-model="form.policiesAccepted"
        :rules="[(value: boolean) => value || 'Please confirm you\'ve read and agree to the policies.']"
        :error-messages="fieldErrors.policiesAccepted"
        color="charcoal"
        density="compact"
        class="booking-policies mb-4"
        @update:model-value="fieldErrors.policiesAccepted = []"
      >
        <template #label>
          <span class="font-display text-charcoal">
            I've read and agree to the
            <a href="#" class="text-sage booking-link" @click.prevent.stop="policiesOpen = true">Payment and Gallery Policies</a>.
          </span>
        </template>
      </v-checkbox>

      <BookingPoliciesDialog v-model="policiesOpen" @agree="agreeToPolicies" />
      -->

      <!-- Honeypot: invisible to people, so only bots fill it in -->
      <div class="booking-honeypot" aria-hidden="true">
        <label for="booking-website">Website</label>
        <input id="booking-website" v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off">
      </div>

      <TurnstileWidget
        ref="turnstileRef"
        :site-key="TURNSTILE_SITE_KEY"
        @verified="onTurnstileVerified"
        @expired="turnstileToken = ''"
        @error="onTurnstileError"
        @interactive="turnstileInteractive = $event"
      />

      <div v-if="turnstileError" class="font-display text-error booking-feedback mb-4" role="alert">
        {{ turnstileError }}
        <a href="#" class="text-sage booking-link ml-1" @click.prevent="retryVerification">Retry verification</a>
      </div>

      <div v-if="submitError" class="font-display text-error booking-feedback mb-4" role="alert">
        {{ submitError }}
      </div>

      <v-btn
        type="submit"
        color="sage"
        size="large"
        rounded="0"
        :loading="submitting"
        :disabled="submitting"
        class="font-nav tracking-wide text-caption mt-2"
      >
        {{ payToBook ? 'Continue to payment' : 'Confirm booking' }}
      </v-btn>
    </v-form>
  </v-sheet>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { event } from 'vue-gtag'
import TurnstileWidget from '@/components/_helpers/TurnstileWidget.vue'
// Policies: import BookingPoliciesDialog from '@/components/Booking/BookingPoliciesDialog.vue'
import apiClient from '@/api/elysianClient'
import { depositToBook, type BookingSession } from '@/store/sessions'
import { CONFIRMATION_PATH, asToken, formatCents, isCheckoutUrl } from '@/utils/bookingStatus'
import { CONTACT_EMAIL } from '@/utils/contact'
import { browserTimeZone, formatLongDate, formatPrice, formatTime, timeZoneLabel } from '@/utils/bookingFormat'
import { MESSAGE_MAX, camelCaseErrors, emailRules, messageRules, nameRules, requiredPhoneRules } from '@/utils/formRules'
import { OTHER_REFERRAL_SOURCE, REFERRAL_SOURCES, referralOtherRules, referralSourceRules, referralSourceValue } from '@/utils/referralSources'
import { SOCIAL_HANDLE_HINT, SOCIAL_HANDLE_LABEL, SOCIAL_HANDLE_MAX, SOCIAL_HANDLE_PLACEHOLDER, socialHandleRules, socialHandleValue } from '@/utils/socialHandle'

export interface BookingConfirmation {
  slug: string
  title: string
  start: string
  end: string
  durationMinutes: number
  price: number | null
  isPriceFrom: boolean
  location: string | null
  name: string
  email: string
}

const props = defineProps<{
  session: BookingSession
  start: Date
}>()

const emit = defineEmits<{
  booked: [confirmation: BookingConfirmation]
  /** The time was taken in the meantime; the server's message is passed along */
  conflict: [message: string]
  /** Booking can't happen online right now */
  unavailable: [message: string]
}>()

const router = useRouter()

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY
/** Error key (after camelCasing) for a missing or failed Turnstile token, see Elysian's CreateBookingCommand */
const TURNSTILE_ERROR_KEY = 'turnstileToken'

type FieldName = 'name' | 'email' | 'phone' | 'referralSource' | 'socialHandle' | 'message' | 'policiesAccepted'

const end = computed(() => new Date(props.start.getTime() + props.session.durationMinutes * 60_000))

/** A deposit is paid on Stripe's page to book this session. False unless online deposits are on for the site. */
const payToBook = computed(() => depositToBook(props.session) !== null)

const form = reactive({
  name: '',
  email: '',
  phone: '',
  referralSource: '',
  referralOther: '',
  socialHandle: '',
  message: '',
  policiesAccepted: false,
  website: '',
})

// Policies: turned off for now
// const policiesOpen = ref(false)
//
// function agreeToPolicies() {
//   form.policiesAccepted = true
//   fieldErrors.policiesAccepted = []
//   policiesOpen.value = false
// }

const formRef = ref<{ validate: () => Promise<{ valid: boolean }> }>()
const turnstileRef = ref<InstanceType<typeof TurnstileWidget>>()

const turnstileToken = ref('')
const turnstileError = ref('')
const turnstileInteractive = ref(false)
const submitError = ref('')
const submitting = ref(false)
const fieldErrors = reactive<Record<FieldName, string[]>>({
  name: [],
  email: [],
  phone: [],
  referralSource: [],
  socialHandle: [],
  message: [],
  policiesAccepted: [],
})

function onTurnstileVerified(token: string) {
  turnstileToken.value = token
  turnstileError.value = ''
}

function onTurnstileError() {
  turnstileToken.value = ''
  turnstileError.value = "Verification couldn't be completed."
}

function retryVerification() {
  turnstileError.value = ''
  turnstileRef.value?.reset()
}

function clearServerErrors() {
  submitError.value = ''
  turnstileError.value = ''
  for (const key of Object.keys(fieldErrors) as FieldName[]) {
    fieldErrors[key] = []
  }
}

async function submit() {
  // The button is disabled while submitting; this also stops a double Enter press
  if (submitting.value) return
  clearServerErrors()

  const { valid } = await formRef.value!.validate()
  if (!valid) return

  if (!turnstileToken.value) {
    turnstileError.value = turnstileInteractive.value
      ? 'Please complete the verification check above before confirming.'
      : "We're still checking your browser. Please try again in a moment."
    return
  }

  submitting.value = true
  const response = await apiClient.postData(`/api/booking/sessions/${encodeURIComponent(props.session.slug)}`, {
    start: props.start.toISOString(),
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    referralSource: referralSourceValue(form.referralSource, form.referralOther),
    socialHandle: socialHandleValue(form.socialHandle),
    message: form.message.trim(),
    // Policies: the checkbox is turned off for now, but Elysian's CreateBookingCommand still requires true.
    // Switch back to form.policiesAccepted when the checkbox returns.
    policiesAccepted: true,
    timeZone: browserTimeZone(),
    website: form.website,
    turnstileToken: turnstileToken.value,
  })

  // 202: the time is held, and it becomes a booking once the deposit is paid on Stripe's page. Nothing is
  // booked yet, so nothing here says it is. The form stays locked while the browser leaves, and it only
  // ever leaves for Stripe's own checkout.
  if (response.success && response.statusCode === 202) {
    if (isCheckoutUrl(response.data?.paymentUrl)) {
      event('begin_checkout', { lead_source: 'booking', session_type: props.session.slug })
      window.location.assign(response.data.paymentUrl)
      return
    }
    submitting.value = false
    turnstileRef.value?.reset()
    turnstileToken.value = ''
    submitError.value = `Something went wrong starting your payment. Please try again, or email me directly at ${CONTACT_EMAIL}.`
    return
  }

  submitting.value = false

  // Tokens are single use, so every attempt needs a fresh challenge
  turnstileRef.value?.reset()
  turnstileToken.value = ''

  if (response.success) {
    event('generate_lead', { lead_source: 'booking', session_type: props.session.slug })
    // On a site that takes its deposit online, a booking has a page of its own, where the deposit is later
    // paid from. Without online deposits the confirmation is shown here, as it always has been.
    const token = props.session.depositCents ? asToken(response.data?.token) : null
    if (token) {
      await router.push({ path: CONFIRMATION_PATH, query: { booking: token } })
      return
    }
    emit('booked', response.data as BookingConfirmation)
    return
  }

  if (response.statusCode === 409) {
    emit('conflict', response.errors?.get('SLOT_UNAVAILABLE')?.[0] ?? 'Sorry, that time is no longer available. Please choose another time.')
    return
  }
  if (response.statusCode === 503) {
    emit('unavailable', response.errors?.get('BOOKING_UNAVAILABLE')?.[0] ?? '')
    return
  }

  const errors = camelCaseErrors(response.errors)
  if (errors.has(TURNSTILE_ERROR_KEY)) {
    turnstileError.value = "We couldn't verify you're human. Please complete the verification again and resubmit."
    return
  }

  let hasFieldErrors = false
  for (const [key, messages] of errors) {
    if (key in fieldErrors) {
      fieldErrors[key as FieldName] = messages
      hasFieldErrors = true
    }
  }
  if (hasFieldErrors) return

  submitError.value = response.statusCode === 429
    ? "You've made a few booking attempts in a short time. Please wait a few minutes and try again."
    : `Something went wrong confirming your booking. Please try again, or email me directly at ${CONTACT_EMAIL}.`
}
</script>

<style scoped>
.booking-form {
  box-shadow: 0 24px 48px -24px rgba(33, 31, 28, 0.25);
}

.booking-form__heading {
  font-size: clamp(1.75rem, 1.5vw + 1.1rem, 2.25rem);
  line-height: 1.15;
}

.booking-recap {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1.25rem 2rem;
  margin: 0;
}

.booking-recap dd {
  font-size: 1.125rem;
  line-height: 1.4;
  margin: 0.25rem 0 0;
}

.field-label {
  display: block;
  margin-bottom: 0.5rem;
  /* Beats Vuetify's .text-caption (0.75rem !important) */
  font-size: 1rem !important;
}

.booking-fields :deep(.v-field) {
  border-radius: 0;
}

.booking-fields :deep(.v-field__input) {
  font-family: var(--font-display);
  font-size: 1.0625rem;
}

/* The "why I ask" line under the Instagram field: in the form's voice, flush with the label above */
.social-field :deep(.v-input__details) {
  padding-inline: 0;
}

.social-field :deep(.v-messages__message) {
  font-family: var(--font-display);
  font-size: 0.875rem;
  line-height: 1.45;
}

.booking-policies :deep(.v-label) {
  opacity: 1;
  font-size: 1.0625rem;
}

.booking-link {
  text-underline-offset: 3px;
}

.booking-honeypot {
  position: absolute;
  left: -10000px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

.booking-feedback {
  font-size: 1rem;
  line-height: 1.5;
}
</style>
