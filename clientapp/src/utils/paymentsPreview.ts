/**
 * The site's payments preview: the owner's private link to the site as it will be once deposits are live.
 * The link carries a key in its address ("/booking?paypreview=..."). The router takes the key off the
 * address and keeps it here for this browser tab; calls to the booking API then send it, and the backend
 * answers as it would for a live site. Without the key, or with a wrong one, nothing changes for anyone.
 */
import { ref } from 'vue'

/** Must match the backend (BookingLinks.PreviewParameter) */
export const PREVIEW_PARAMETER = 'paypreview'

/** Must match the backend (BookingFunctions.PaymentsPreviewHeader) */
export const PREVIEW_HEADER = 'X-Payments-Preview'

const STORAGE_KEY = 'payments-preview'
const KEY = /^[A-Za-z0-9_-]{43}$/

/** A preview key, or null when there is none or it isn't one */
export const asPreviewKey = (value: unknown): string | null => typeof value === 'string' && KEY.test(value) ? value : null

function kept(): string | null {
  try {
    return asPreviewKey(window.sessionStorage.getItem(STORAGE_KEY))
  } catch {
    // No storage (a private window): no key is carried from page to page
    return null
  }
}

/** The key this tab holds, for the note that says the site is being previewed. Null for every ordinary visitor. */
export const previewKey = ref<string | null>(kept())

/** Keeps a key that arrived in the address. Anything that isn't one is dropped and changes nothing. */
export function rememberPreviewKey(value: unknown): void {
  const key = asPreviewKey(value)
  if (!key) return
  previewKey.value = key
  try {
    window.sessionStorage.setItem(STORAGE_KEY, key)
  } catch {
    // Kept in memory only: the preview lasts until the page is reloaded
  }
}

/** What a call to the booking API carries besides its own headers: the key, when this tab holds one */
export function previewHeadersFor(endpoint: string): { [key: string]: string } {
  return previewKey.value && endpoint.startsWith('/api/booking/') ? { [PREVIEW_HEADER]: previewKey.value } : {}
}
