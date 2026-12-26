// The interface style belongs to the device: each browser keeps its own in a cookie. The style
// saved in the account is only what a new device starts with. The server sets the cookie, because
// Safari forgets cookies written by a page's own script after a week.
import { cookies } from 'next/headers'
import { STYLE_KEYS } from '../components/styles.js'

// The number grew when "Matter" became the default: choices made before it are forgotten once.
export const STYLE_COOKIE = 'chronicle-style-2'
const YEAR = 365 * 24 * 3600

export async function deviceStyle() {
  const value = (await cookies()).get(STYLE_COOKIE)?.value
  return STYLE_KEYS.includes(value) ? value : null
}

/** The profile as this device shows it: its own style over the account's. */
export async function withDeviceStyle(profile) {
  const style = await deviceStyle()
  return profile && style ? { ...profile, settings: { ...profile.settings, style } } : profile
}

/** Ties a style to this browser. */
export async function keepDeviceStyle(style) {
  ;(await cookies()).set(STYLE_COOKIE, style, {
    maxAge: YEAR,
    path: '/',
    sameSite: 'lax',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
  })
}
