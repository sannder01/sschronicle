// The approval screen's answer. Same-origin only (session cookie + Origin check), returns the
// address to send the browser back to the app.
import { api, json, readJson } from '@/lib/api'
import { sectionList } from '@/lib/sections.mjs'
import { checkAuthorizeRequest, issueCode, redirectWith, OAuthError } from '@/lib/oauth'
export const dynamic = 'force-dynamic'
const FIELDS = [
  'client_id',
  'redirect_uri',
  'response_type',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
]
export const POST = api(async (req, _ctx, { user }) => {
  const body = await readJson(req, 20000)
  const p = {}
  for (const k of FIELDS)
    if (typeof body.params?.[k] === 'string') p[k] = body.params[k].slice(0, 2000)
  try {
    await checkAuthorizeRequest(p)
  } catch (error) {
    if (error instanceof OAuthError && error.redirect !== false)
      return json({
        redirect: redirectWith(p.redirect_uri, { error: error.error, state: p.state }),
      })
    return json({ error: error.message, code: 'INVALID_REQUEST' }, 400)
  }
  if (body.allow !== true)
    return json({
      redirect: redirectWith(p.redirect_uri, { error: 'access_denied', state: p.state }),
    })
  const code = await issueCode(user.id, p, {
    canSync: body.computer === true,
    sections: sectionList(body.sections),
  })
  return json({ redirect: redirectWith(p.redirect_uri, { code, state: p.state }) })
})
