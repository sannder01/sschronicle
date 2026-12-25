import Demo from './Demo'
import './demo.css'

// A trial page of the matter style: made-up data, no sign-in, no database.
export const metadata = {
  title: 'Материя, пробная страница',
  description: 'Проверка 3D-сцены на выдуманных данных',
  robots: { index: false, follow: false, nocache: true },
}
// not built in advance: the scripts of a page carry the nonce of its own answer (middleware.js)
export const dynamic = 'force-dynamic'
export default function Page() {
  return <Demo />
}
