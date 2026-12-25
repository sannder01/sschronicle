// Statuses from a device. The device key is the only way in: a browser session does not work here.
import { api, json, readJson, ApiError } from '@/lib/api'
import { consumeRateLimit } from '@/lib/rate-limit'
import { officeReport } from '@/lib/office/format.mjs'
import { deviceForKey, saveReport } from '@/lib/office/server'
export const dynamic = 'force-dynamic'
export const POST = api(
  async (req) => {
    const device = await deviceForKey(req.headers.get('authorization'))
    if (!device) throw new ApiError(401, 'The key is invalid or expired.', 'UNAUTHORIZED')
    if (!(await consumeRateLimit('office:' + device.id, 60, 60)).allowed)
      throw new ApiError(429, 'Too many statuses, wait a minute.', 'RATE_LIMITED')
    await saveReport(device.id, officeReport(await readJson(req, 16384)))
    return json({ ok: true })
  },
  { auth: false, csrf: false },
)
