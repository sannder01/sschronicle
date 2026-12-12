// Lets the scheduled GitHub workflow call the cron endpoint without a shared secret: the job
// asks GitHub for a signed OIDC token, and here we check GitHub's signature and that the
// token belongs to this repository's notify workflow on main.
import { createRemoteJWKSet, jwtVerify } from 'jose'

export const OIDC_ISSUER = 'https://token.actions.githubusercontent.com'
export const OIDC_AUDIENCE = 'chronicle-cron'
const jwks = createRemoteJWKSet(new URL(OIDC_ISSUER + '/.well-known/jwks'))

/** The claims a token must carry; pure, so it can be tested without GitHub. */
export function allowedClaims(
  claims,
  repo = process.env.CRON_GITHUB_REPO || 'sannder01/sschronicle',
) {
  return Boolean(
    claims &&
      claims.repository === repo &&
      claims.ref === 'refs/heads/main' &&
      typeof claims.workflow_ref === 'string' &&
      claims.workflow_ref.startsWith(repo + '/.github/workflows/notify.yml@'),
  )
}

/** true if the Authorization header holds a valid token from the notify workflow. */
export async function isGithubCron(authorization) {
  const token = /^Bearer (ey[\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization || '')?.[1]
  if (!token) return false
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: OIDC_ISSUER,
      audience: OIDC_AUDIENCE,
      algorithms: ['RS256'],
    })
    return allowedClaims(payload)
  } catch {
    return false
  }
}
