'use client'
// The sections of Chronicle an AI app is let into: the approval screen and Profile → AI apps.
import { SECTIONS, SECTION_NAMES } from '@/lib/sections.mjs'

export function sectionsText(sections, language = 0) {
  if (sections.length === SECTIONS.length) return ['все разделы', 'every section'][language]
  if (!sections.length) return ['ни одного раздела', 'no sections'][language]
  return sections.map((name) => SECTION_NAMES[name][language]).join(', ')
}

export default function SectionChecks({ value, onChange, legend, language = 0 }) {
  function toggle(name, on) {
    // the personal folder lives inside Brain
    const next = value.filter((one) => one !== name && (on || name !== 'brain' || one !== 'me'))
    if (on) next.push(name, ...(name === 'me' ? ['brain'] : []))
    onChange(SECTIONS.filter((one) => next.includes(one)))
  }
  return (
    <fieldset className="section-checks">
      <legend>{legend}</legend>
      {SECTIONS.map((name) => (
        <label key={name}>
          <input
            type="checkbox"
            checked={value.includes(name)}
            onChange={(event) => toggle(name, event.target.checked)}
          />
          {SECTION_NAMES[name][language]}
        </label>
      ))}
    </fieldset>
  )
}
