const { HEADERS, API_POLICY } = require('./lib/security-headers.js')

/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  // the badge of the dev server lies on top of the compass of the new world
  devIndicators: false,
  experimental: {
    // Pages of the signed-in app carry no data of their own (the browser asks the API), so a
    // space opened once in the last five minutes opens again without a trip to the server.
    staleTimes: { dynamic: 300 },
  },
  headers: async () => [
    { source: '/:path*', headers: HEADERS },
    {
      source: '/api/:path*',
      headers: [{ key: 'Content-Security-Policy', value: API_POLICY }],
    },
    {
      // the paintings of the new world: big and rarely changed
      source: '/world/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=2592000' }],
    },
  ],
}
