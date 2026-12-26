import Demo from '@/world/ui/Demo'

// the start script needs the nonce of this very answer
export const dynamic = 'force-dynamic'
export const metadata = {
  title: { absolute: 'Chronicle: мир, в котором живёшь' },
  description: 'Новый мир Chronicle с выдуманными записями: всё можно трогать, ничего не сохраняется.',
  robots: { index: false, follow: false },
}
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#0b0908',
}

export default async function WorldDemoPage({ params, searchParams }) {
  const { path = [] } = await params
  const query = new URLSearchParams(await searchParams).toString()
  return <Demo first={['/world-demo', ...path].join('/') + (query && `?${query}`)} />
}
