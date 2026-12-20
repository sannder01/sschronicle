// Pure helpers of the terminal command line (no browser or network), tested in tests/terminal.test.mjs
import { SITES, SITE_BY_KEY } from '../sites.js'

export function findSite(name = '') {
  const want = name.toLowerCase().replace(/^~\/?|\/$/g, '')
  if (!want || want === '~' || want === '..' || want === '/') return SITE_BY_KEY.home
  return SITES.find(
    (site) =>
      site.key === want ||
      site.name.some((label) => label.toLowerCase() === want) ||
      site.href === `/app/${want}`,
  )
}

/** "~", "~/tasks" - the working directory for a route */
export function cwdFor(pathname = '/app') {
  const rest = pathname.replace(/^\/app\/?/, '')
  return rest ? `~/${rest}` : '~'
}

/** split "tasks add buy bread" into ['tasks', 'add', 'buy', 'bread'], keeping "quoted words" */
export function parse(line) {
  return (line.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((part) => part.replace(/^["']|["']$/g, ''))
}
