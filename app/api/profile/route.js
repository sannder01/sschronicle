import { api, json, readJson } from '@/lib/api'
import { query } from '@/lib/db'
import { profileFor, validateProfile } from '@/lib/profile'
import { ensureDailyQuests } from '@/lib/quests-server'
import { deviceStyle, keepDeviceStyle, withDeviceStyle } from '@/lib/device-style'
import { styleOf } from '@/components/styles'
export const dynamic = 'force-dynamic'
export const GET = api(async (req, context, { user, viaToken }) => {
  const profile = await profileFor(user.id)
  if (viaToken) return json(profile)
  // first visit from this device: from now on, a change made elsewhere does not reach it
  if (!(await deviceStyle())) await keepDeviceStyle(styleOf(profile?.settings?.style))
  return json(await withDeviceStyle(profile))
})
export const PATCH = api(async (req, context, { user, viaToken }) => {
  const updates = validateProfile(await readJson(req, 8192))
  const fields = [],
    values = []
  for (const [key, value] of Object.entries(updates)) {
    values.push(key === 'settings' ? JSON.stringify(value) : value)
    fields.push(
      key === 'settings'
        ? 'settings=settings || $' + values.length + '::jsonb'
        : key + '=$' + values.length,
    )
  }
  if (updates.avatar_id === null) fields.push('image=google_image')
  values.push(user.id)
  await query('UPDATE users SET ' + fields.join(',') + ' WHERE id=$' + values.length, values)
  // deal or remove today's quests right away, so every page agrees after the switch
  if (updates.settings?.daily_quests !== undefined) await ensureDailyQuests(user.id)
  const profile = await profileFor(user.id)
  if (viaToken) return json(profile)
  if (updates.settings?.style) await keepDeviceStyle(updates.settings.style)
  return json(await withDeviceStyle(profile))
})
