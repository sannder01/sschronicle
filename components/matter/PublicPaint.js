// The first paint of a page outside the account in "Matter", before React loads.
import { headers } from 'next/headers'
import { lookVars } from './looks'
import PublicLook from './PublicLook'

export default async function PublicPaint({ section, children }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <>
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: `try{var r=document.documentElement,v=${JSON.stringify(lookVars(section))};r.dataset.style='matter';for(var k in v)r.style.setProperty(k,v[k])}catch(e){}`,
        }}
      />
      {/* a page may paint itself further: the sign-in page tries every space on */}
      {children || <PublicLook section={section} />}
    </>
  )
}
