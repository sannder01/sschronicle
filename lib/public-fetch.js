// GET of a link that a user typed. The address is checked at the moment of connecting, in the
// same DNS answer the socket uses, so a name cannot show one address to a check and another to
// the connection.
import { lookup as systemLookup } from 'node:dns'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'
import { pipeline } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

const reserved4 = new BlockList()
for (const range of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [net, bits] = range.split('/')
  reserved4.addSubnet(net, Number(bits), 'ipv4')
}
// IPv6 is the other way round: only global unicast is public, minus the ranges inside it that
// wrap an IPv4 address or are kept for special use.
const global6 = new BlockList()
global6.addSubnet('2000::', 3, 'ipv6')
const reserved6 = new BlockList()
reserved6.addSubnet('2001::', 23, 'ipv6')
reserved6.addSubnet('2001:db8::', 32, 'ipv6')
reserved6.addSubnet('2002::', 16, 'ipv6')
reserved6.addSubnet('3fff::', 20, 'ipv6')

/** True for an address on the open internet, however it is written. */
export function publicAddress(ip) {
  const family = isIP(ip)
  if (family === 4) return !reserved4.check(ip, 'ipv4')
  if (family !== 6 || ip.includes('%')) return false
  return global6.check(ip, 'ipv6') && !reserved6.check(ip, 'ipv6')
}

const refused = () =>
  Object.assign(new Error('The address is not public'), { code: 'ADDRESS_NOT_ALLOWED' })

/** A `lookup` for sockets that answers only with public addresses. */
export const publicLookup =
  (resolve = systemLookup, permit = publicAddress) =>
  (hostname, options, callback) =>
    resolve(hostname, { ...options, all: true }, (error, list) => {
      if (error) return callback(error)
      if (!list.length || !list.every((one) => permit(one.address))) return callback(refused())
      if (options.all) return callback(null, list)
      callback(null, list[0].address, list[0].family)
    })

const UNPACK = { gzip: createGunzip, 'x-gzip': createGunzip, deflate: createInflate, br: createBrotliDecompress } // prettier-ignore

/**
 * One request, no redirects followed: { status, location, body } with `body` a readable stream.
 * `resolve`, `permit` and `transport` are there for the tests.
 */
export function getPublic(
  url,
  { headers = {}, signal, resolve, permit = publicAddress, transport = https } = {},
) {
  return new Promise((done, fail) => {
    // a socket does not look up a host that is already an address
    const host = url.hostname.replace(/^\[|\]$/g, '')
    if (isIP(host) && !permit(host)) return fail(refused())
    const request = transport.request(
      url,
      {
        headers: { 'User-Agent': 'Chronicle', 'Accept-Encoding': 'identity', ...headers },
        lookup: publicLookup(resolve, permit),
        // a pooled socket would skip the check
        agent: false,
        signal,
      },
      (response) => {
        const unpack = UNPACK[String(response.headers['content-encoding'] || '').toLowerCase()]
        done({
          status: response.statusCode,
          location: response.headers.location,
          body: unpack ? pipeline(response, unpack(), () => {}) : response,
        })
      },
    )
    request.on('error', fail)
    request.end()
  })
}
