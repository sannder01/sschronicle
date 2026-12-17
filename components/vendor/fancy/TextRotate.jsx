'use client'
/* Adapted from Fancy Components "Text Rotate" (https://fancycomponents.dev),
   (c) Daniel Petho, MIT. Ported from TypeScript + Tailwind to plain JSX + CSS
   (see components/vendor/vendor.css). Reduced motion swaps the per-letter
   spring for a plain cross-fade. */
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useMotionOff } from '../../motion'

function splitIntoCharacters(text) {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' })
    return Array.from(segmenter.segment(text), ({ segment }) => segment)
  }
  return Array.from(text)
}

export default function TextRotate({
  texts,
  rotationInterval = 2400,
  staggerDuration = 0.022,
  staggerFrom = 'first',
  transition = { type: 'spring', damping: 32, stiffness: 380 },
  className = '',
  auto = true,
  onNext,
}) {
  const [index, setIndex] = useState(0)
  const reduced = useMotionOff()

  useEffect(() => {
    if (!auto || texts.length < 2) return undefined
    const id = setInterval(() => {
      setIndex((current) => {
        const next = (current + 1) % texts.length
        onNext?.(next)
        return next
      })
    }, rotationInterval)
    return () => clearInterval(id)
  }, [auto, texts.length, rotationInterval, onNext])

  const words = useMemo(() => {
    const parts = String(texts[index] ?? '').split(' ')
    return parts.map((word, i) => ({
      characters: splitIntoCharacters(word),
      needsSpace: i !== parts.length - 1,
    }))
  }, [texts, index])

  const total = words.reduce((sum, word) => sum + word.characters.length, 0)
  const delayFor = (i) => {
    if (staggerFrom === 'last') return (total - 1 - i) * staggerDuration
    if (staggerFrom === 'center') return Math.abs(Math.floor(total / 2) - i) * staggerDuration
    return i * staggerDuration
  }

  return (
    <span className={`text-rotate ${className}`}>
      <span className="text-rotate-sr">{texts[index]}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={index} className="text-rotate-line" aria-hidden="true">
          {reduced ? (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              {texts[index]}
            </motion.span>
          ) : (
            words.map((word, wordIndex) => {
              const before = words
                .slice(0, wordIndex)
                .reduce((sum, item) => sum + item.characters.length, 0)
              return (
                <span key={wordIndex} className="text-rotate-word">
                  {word.characters.map((char, charIndex) => (
                    <span key={charIndex} className="text-rotate-clip">
                      <motion.span
                        className="text-rotate-char"
                        initial={{ y: '100%', opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: '-120%', opacity: 0 }}
                        transition={{ ...transition, delay: delayFor(before + charIndex) }}
                      >
                        {char}
                      </motion.span>
                    </span>
                  ))}
                  {word.needsSpace && <span className="text-rotate-space"> </span>}
                </span>
              )
            })
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
