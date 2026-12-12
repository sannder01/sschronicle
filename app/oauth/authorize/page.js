// The approval screen an AI app sends the user to: "ChatGPT wants to use your Chronicle".
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { checkAuthorizeRequest, redirectWith, OAuthError } from '@/lib/oauth'
import Consent from './Consent'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Доступ к Chronicle', robots: { index: false } }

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

export default async function AuthorizePage({ searchParams }) {
  const raw = await searchParams
  const p = {}
  for (const k of FIELDS) if (typeof raw?.[k] === 'string') p[k] = raw[k].slice(0, 2000)
  let client
  try {
    client = await checkAuthorizeRequest(p)
  } catch (error) {
    if (error instanceof OAuthError && error.redirect !== false)
      redirect(
        redirectWith(p.redirect_uri, {
          error: error.error,
          error_description: error.message,
          state: p.state,
        }),
      )
    return (
      <main className="consent-page">
        <section className="consent-card">
          <h1>Не получилось подключить</h1>
          <p className="muted">
            {error instanceof OAuthError ? error.message : 'Ошибка запроса'}. Начните подключение в
            приложении заново.
          </p>
        </section>
      </main>
    )
  }
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    const back = '/oauth/authorize?' + new URLSearchParams(p).toString()
    redirect('/auth?next=' + encodeURIComponent(back))
  }
  return (
    <main className="consent-page">
      <Consent
        params={p}
        app={client.client_name}
        host={new URL(p.redirect_uri).host}
        user={{ name: session.user.name, email: session.user.email }}
      />
    </main>
  )
}
