import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { gzipSync } from 'node:zlib'
import { getPublic, publicAddress, publicLookup } from '../lib/public-fetch.js'
import { feedUrl, fetchCalendar } from '../lib/calendar-feeds.js'

test('only addresses of the open internet are public, however they are written', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '2a00:1450::1'])
    assert.equal(publicAddress(ip), true, ip)
  for (const ip of [
    '127.0.0.1',
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '192.0.0.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '::7f00:1',
    '64:ff9b::7f00:1',
    '64:ff9b:1::1',
    '2002:7f00:1::',
    '2001:0:1::1',
    '2001:db8::1',
    'fc00::1',
    'fd12::1',
    'fe80::1',
    'fe80::1%eth0',
    'fec0::1',
    'ff02::1',
    'localhost',
    '',
  ])
    assert.equal(publicAddress(ip), false, ip)
})

const dns =
  (...answers) =>
  (host, options, callback) =>
    callback(
      null,
      answers.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    )
const ask = (lookup, options) =>
  new Promise((done) =>
    lookup('calendar.example', options, (error, address) => done(error?.code ?? address)),
  )

test('the socket gets an address only when every answer of the DNS is public', async () => {
  assert.equal(await ask(publicLookup(dns('8.8.8.8')), {}), '8.8.8.8')
  assert.deepEqual(await ask(publicLookup(dns('8.8.8.8')), { all: true }), [
    { address: '8.8.8.8', family: 4 },
  ])
  for (const answers of [['127.0.0.1'], ['8.8.8.8', '10.0.0.1'], ['::ffff:7f00:1'], []])
    for (const all of [true, false])
      assert.equal(await ask(publicLookup(dns(...answers)), { all }), 'ADDRESS_NOT_ALLOWED')
})

/** A local server that counts connections. */
async function server(handler, work) {
  let connections = 0
  const one = http.createServer(handler)
  one.on('connection', () => connections++)
  await new Promise((done) => one.listen(0, '127.0.0.1', done))
  try {
    return await work(one.address().port, () => connections)
  } finally {
    one.closeAllConnections()
    one.close()
  }
}

test('a name that points inside is refused before anything connects', async () => {
  await server(
    (req, res) => res.end('secret'),
    async (port, connections) => {
      for (const host of ['rebind.example', '127.0.0.1', '[::ffff:7f00:1]', '0x7f.1'])
        await assert.rejects(
          getPublic(new URL(`http://${host}:${port}/`), {
            transport: http,
            resolve: dns('127.0.0.1'),
          }),
          { code: 'ADDRESS_NOT_ALLOWED' },
          host,
        )
      assert.equal(connections(), 0)
    },
  )
})

test('an allowed answer is read, unpacked, and its redirect is only reported', async () => {
  await server(
    (req, res) => {
      if (req.url === '/moved') return res.writeHead(302, { Location: 'http://10.0.0.1/' }).end()
      res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(gzipSync('BEGIN:VCALENDAR'))
    },
    async (port) => {
      const get = (path) =>
        getPublic(new URL(`http://calendar.example:${port}${path}`), {
          transport: http,
          resolve: dns('127.0.0.1'),
          permit: () => true,
        })
      const answer = await get('/')
      let text = ''
      for await (const chunk of answer.body) text += chunk
      assert.equal(text, 'BEGIN:VCALENDAR')
      const moved = await get('/moved')
      assert.deepEqual([moved.status, moved.location], [302, 'http://10.0.0.1/'])
      moved.body.destroy()
    },
  )
})

test('calendar links to inside addresses are refused', async () => {
  assert.equal(feedUrl('webcal://lms.example/a.ics').href, 'https://lms.example/a.ics')
  for (const url of [
    'https://127.0.0.1/x.ics',
    'https://2130706433/x.ics',
    'https://[::1]/x.ics',
    'https://[::ffff:127.0.0.1]/x.ics',
    'https://[::ffff:a9fe:a9fe]/x.ics',
    'https://localhost/x.ics',
    'https://lms.example:8443/x.ics',
    'http://lms.example/x.ics',
  ])
    await assert.rejects(fetchCalendar(url), { status: 400, code: 'BAD_URL' }, url)
})
