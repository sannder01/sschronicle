// Headers that tell the browser what these pages may do. CommonJS: next.config.js reads it too.
const dev = process.env.NODE_ENV === 'development'

/** Sent with every answer. HSTS is added by the hosting. */
const HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
]

/** API answers are data; the few small pages among them have inline styles only. */
const API_POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** Pages run only this site's script files, and inline scripts that carry this answer's nonce. */
function pagePolicy(nonce) {
  return [
    "default-src 'self'",
    // the 3D models are unpacked by WebAssembly; `next dev` compiles modules with eval
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
    // React, the editor and the toasts set styles inline
    "style-src 'self' 'unsafe-inline'",
    // the avatar comes from Google, photos in the diary and in notes are data: addresses
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

module.exports = { HEADERS, API_POLICY, pagePolicy }
