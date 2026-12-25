'use client'
// This browser's web push subscription: turning it on and off, and bringing it back when the
// browser drops it on its own (iOS does that now and then, and the server cannot tell: the push
// service keeps accepting messages for a while, but the phone shows nothing).
import { api } from '@/lib/client'

// what the user last chose on this device: {user, on, endpoint, checked}.
// The name has no "chronicle" prefix on purpose: signing out must not forget an "off".
const KEY = 'push-choice'

export function readChoice() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null
  } catch {
    return null
  }
}
function saveChoice(choice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice))
  } catch {
    // storage is off: the check simply runs again next time
  }
}

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function keyBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
export function deviceName() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Mac OS X/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Browser'
}

export async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) || null
}

/** Subscribes this device (permission is already granted) and tells the server. */
export async function subscribeHere(userId, publicKey, { fresh = false } = {}) {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (sub && fresh) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub)
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    })
  let state = await api('/api/push', {
    method: 'POST',
    body: { subscription: sub.toJSON(), device: deviceName() },
  })
  // the subscription this one replaces is dead: do not keep it as a second device
  const old = readChoice()
  if (old?.user === userId && old.endpoint && old.endpoint !== sub.endpoint)
    state = await api('/api/push', { method: 'DELETE', body: { endpoint: old.endpoint } }).catch(
      () => state,
    )
  saveChoice({ user: userId, on: true, endpoint: sub.endpoint, checked: Date.now() })
  return state
}

/** Turns this device off. Returns the new server state, or null when nothing was subscribed. */
export async function unsubscribeHere(userId) {
  const sub = await currentSubscription()
  let state = null
  if (sub) {
    state = await api('/api/push', { method: 'DELETE', body: { endpoint: sub.endpoint } })
    await sub.unsubscribe()
  }
  saveChoice({ user: userId, on: false })
  return state
}

const DAY = 24 * 3600 * 1000

/** Signing out takes this device off the server's list: compare again at the next opening. */
export function forgetPushCheck() {
  const choice = readChoice()
  if (choice?.on) saveChoice({ ...choice, checked: 0 })
}

/**
 * Puts a lost subscription back. Never turns on what the user turned off, and never asks for
 * permission by itself. Returns 'ok' | 'restored' | 'ask' (the browser forgot the permission,
 * only a tap can bring it back) | null (nothing to do here).
 */
export async function restorePush(userId) {
  if (!pushSupported()) return null
  const choice = readChoice()
  if (choice && (choice.user !== userId || !choice.on)) return null
  if (Notification.permission !== 'granted')
    return choice && Notification.permission === 'default' ? 'ask' : null
  const sub = await currentSubscription()
  // all is in place: compare with the server once a day
  if (sub && choice?.endpoint === sub.endpoint && Date.now() - choice.checked < DAY) return 'ok'
  const state = await api('/api/push')
  if (!state.configured) return null
  const known = state.devices.some((d) => d.device === deviceName())
  if (sub && known) {
    // also after the browser swapped the subscription for a new one: send it again
    await subscribeHere(userId, state.public_key)
    return 'ok'
  }
  // no choice stored (turned on before this code existed): only the server's list can tell
  // a lost subscription from one that was turned off
  if (!choice && !known) return null
  // `fresh`: the server dropped this device because the push service said it is gone
  await subscribeHere(userId, state.public_key, { fresh: Boolean(sub) })
  // after a sign-in this is expected, there is nothing to tell the user
  return choice?.checked === 0 ? 'ok' : 'restored'
}
