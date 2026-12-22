/** @type {import('next').NextConfig} */
module.exports = {
  experimental: {
    // Pages of the signed-in app carry no data of their own (the browser asks the API), so a
    // space opened once in the last five minutes opens again without a trip to the server.
    staleTimes: { dynamic: 300 },
  },
}
