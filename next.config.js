const { HEADERS, API_POLICY } = require('./lib/security-headers.js')

/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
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
  ],
}
