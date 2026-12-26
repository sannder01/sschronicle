// Generates app/styles/{plain,terminal,matter}-auto.css from every stylesheet
// of the signed-in app: the same selectors, prefixed with the style, with flatter values.
//   plain:    corners of more than 10px become 10px (pills and circles stay), soft drop shadows
//             and backdrop blur go away
//   matter:   corners of more than 4px become 4px, the same shadows go away
//   terminal: every corner is square, soft drop shadows and backdrop blur go away
// Rings drawn with a spread-only shadow (no blur) and inset shadows stay: they draw borders.
// Run after changing component CSS: node scripts/style-overrides.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKIP = ['components/landing/', 'app/styles/', 'app/matter-demo/']

function cssFiles(dir) {
  // sorted: Linux lists files in any order, and the order of rules matters
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return cssFiles(path)
      return name.endsWith('.css') ? [path] : []
    })
}

// split on commas that are not inside brackets
function splitTop(value) {
  const parts = []
  let depth = 0,
    start = 0
  for (let i = 0; i < value.length; i++) {
    const c = value[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(value.slice(start).trim())
  return parts
}

function tokens(part) {
  const out = []
  let depth = 0,
    current = ''
  for (const c of part) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (/\s/.test(c) && depth === 0) {
      if (current) out.push(current)
      current = ''
    } else current += c
  }
  if (current) out.push(current)
  return out
}

const isLength = (t) => /^-?(\d*\.?\d+)(px|em|rem)?$/.test(t)

// a soft drop shadow: not inset and blurred
function isSoftShadow(part) {
  const list = tokens(part)
  if (list.includes('inset')) return false
  const lengths = list.filter(isLength)
  if (lengths.length < 3) return false
  return parseFloat(lengths[2]) > 0
}

function flatShadow(value) {
  if (/^none$/i.test(value.trim()) || /var\(--focus-ring\)/.test(value)) return null
  const parts = splitTop(value)
  const kept = parts.filter((part) => !isSoftShadow(part))
  if (kept.length === parts.length) return null
  return kept.length ? kept.join(', ') : 'none'
}

function radius(value, style) {
  if (style === 'terminal') return /^0(px)?$/.test(value.trim()) ? null : '0'
  let changed = false
  // matter: everything has the corner of a cube, pills too; only circles (50%) stay
  if (style === 'matter') {
    const next = value.replace(/(\d*\.?\d+)px/g, (match, n) => {
      if (parseFloat(n) <= 4) return match
      changed = true
      return '4px'
    })
    return changed ? next : null
  }
  const next = value.replace(/(\d*\.?\d+)px/g, (match, n) => {
    const px = parseFloat(n)
    if (px > 10 && px < 90) {
      changed = true
      return '10px'
    }
    return match
  })
  return changed ? next : null
}

const ON_ROOT = /^(:root|html)(?=[\s[:.>~+]|$)/

function prefixSelector(selector, style) {
  const tag = `[data-style='${style}']`
  return splitTop(selector)
    .map((s) => {
      if (ON_ROOT.test(s)) return s.replace(ON_ROOT, (m) => `${m}${tag}`)
      // attributes that live on <html>: [data-theme], [data-motion], [data-transparency]
      if (/^\[data-(theme|motion|transparency)/.test(s)) return `:root${tag}${s}`
      if (s.startsWith('::')) return `:root${tag} ${s}`
      return `:root${tag} ${s}`
    })
    .join(',\n')
}

function build(style) {
  const out = postcss.root()
  for (const file of cssFiles(join(ROOT, 'app')).concat(cssFiles(join(ROOT, 'components')))) {
    const name = relative(ROOT, file).replace(/\\/g, '/')
    if (SKIP.some((skip) => name.startsWith(skip))) continue
    const source = postcss.parse(readFileSync(file, 'utf8'), { from: file })
    source.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
      if (/::view-transition|@page/.test(rule.selector)) return
      const decls = []
      rule.each((node) => {
        if (node.type !== 'decl') return
        const prop = node.prop.toLowerCase()
        let value = null
        if (/^border(-(top|bottom)-(left|right))?-radius$/.test(prop))
          value = radius(node.value, style)
        else if (prop === 'box-shadow') value = flatShadow(node.value)
        else if (prop === 'backdrop-filter' || prop === '-webkit-backdrop-filter')
          value = /none/.test(node.value) ? null : 'none'
        if (value !== null)
          decls.push(postcss.decl({ prop: node.prop, value, important: node.important }))
      })
      if (!decls.length) return
      const copy = postcss.rule({ selector: prefixSelector(rule.selector, style) })
      decls.forEach((d) => copy.append(d))
      // keep @media / @supports wrappers
      let target = copy,
        parent = rule.parent
      while (parent && parent.type === 'atrule') {
        const wrap = postcss.atRule({ name: parent.name, params: parent.params })
        wrap.append(target)
        target = wrap
        parent = parent.parent
      }
      out.append(target)
    })
  }
  const header = `/* Generated by scripts/style-overrides.mjs for the ${style} style. Do not edit by hand. */\n`
  writeFileSync(join(ROOT, 'app/styles', `${style}-auto.css`), header + out.toString() + '\n')
  return out.nodes.length
}

for (const style of ['plain', 'terminal', 'matter']) console.log(style, build(style), 'rules')
