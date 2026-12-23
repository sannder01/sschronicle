// Chronicle service worker: shows web push notifications and opens the page they point to.
// It does not cache anything.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Chronicle', {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/app' },
    }),
  )
})

// The browser replaced or dropped the subscription while the site was closed: subscribe again.
// Browsers that never send this event are covered by components/push.js on the next opening.
self.addEventListener('pushsubscriptionchange', (event) => {
  const send = (method, body) =>
    fetch('/api/push', {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription
      const key = old?.options?.applicationServerKey
      const fresh =
        event.newSubscription ||
        (key &&
          (await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          })))
      if (!fresh) return
      const ua = self.navigator.userAgent
      const device =
        ['iPhone', 'iPad', 'Android', 'Windows', 'Linux'].find((name) => ua.includes(name)) ||
        (ua.includes('Mac OS X') ? 'Mac' : 'Browser')
      const saved = await send('POST', { subscription: fresh.toJSON(), device })
      if (saved.ok && old && old.endpoint !== fresh.endpoint)
        await send('DELETE', { endpoint: old.endpoint })
    })().catch(() => {}),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/app', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.navigate(url).catch(() => {})
          return client.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
