/**
 * The optional "Instagram or Facebook" field shared by the contact and booking forms. It lets Aspen see a
 * real person is on the other end. The server keeps it as typed (max 100 characters, Elysian's SocialHandles)
 * and shows it to Aspen only when one is given.
 */
import { maxLength, type Rule } from '@/utils/formRules'

export const SOCIAL_HANDLE_MAX = 100

export const SOCIAL_HANDLE_LABEL = 'Instagram or Facebook'

export const SOCIAL_HANDLE_PLACEHOLDER = '@yourhandle'

export const SOCIAL_HANDLE_HINT
  = "Totally optional! It just helps me know there's a real person on the other side of the screen (and lets me say hi)."

export const socialHandleRules: Rule[] = [maxLength(SOCIAL_HANDLE_MAX, 'Your Instagram or Facebook')]

/** Value sent to the server: trimmed, or left out when nothing was typed */
export function socialHandleValue(value: string): string | undefined {
  return value.trim() || undefined
}
