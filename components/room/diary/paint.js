// The living page becomes ink on the paper of the 3D book: everything seen on it is drawn once more
// on a canvas, in the same places. Only what a page of the diary may have is known here, not all of CSS.

const px = (value) => parseFloat(value) || 0
const none = (color) => !color || color === 'transparent' || /[,/] ?0\)$/.test(color)
const SHADOW =
  /((?:rgba?|color)\([^)]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px -?[\d.]+px( inset)?/g
/** The tick of a done thing, in a field of 24 x 24. The same picture is in diary.css. */
const TICK = 'M3 12.500C6 14.500 8.500 17.500 10 21C12.500 13.500 17 7 24 1'

/**
 * Draws `page` as it looks now, `scale` pixels of the canvas for one of the page. Its tilts and its
 * own transform are taken off for a moment (data-paint in diary.css): places are read flat.
 */
export function paint(page, canvas, scale) {
  page.dataset.paint = ''
  try {
    const box = page.getBoundingClientRect(),
      pen = canvas.getContext('2d')
    canvas.width = Math.round(box.width * scale)
    canvas.height = Math.round(box.height * scale)
    pen.scale(canvas.width / box.width, canvas.height / box.height)
    pen.translate(-box.left, -box.top)
    pen.fillStyle = '#fff'
    pen.fillRect(box.left, box.top, box.width, box.height)
    draw({ pen, scale, range: document.createRange() }, page, box, [])
  } finally {
    delete page.dataset.paint
  }
  return canvas
}

/** `seen` is the part of the page where something can be seen, `lines` are drawn along the words. */
function draw(to, element, seen, lines) {
  const { pen } = to,
    { dataset, localName } = element
  if (dataset.live !== undefined) return // it is for the hand, not on the paper
  const style = getComputedStyle(element)
  if (style.display === 'none' || style.visibility === 'hidden') return
  const inline = style.display === 'inline',
    box = element.getBoundingClientRect()
  if (box.bottom < seen.top || box.top > seen.bottom) return
  pen.save()
  pen.globalAlpha *= +style.opacity
  if (dataset.tilt) {
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
    pen.translate(x, y)
    pen.rotate((dataset.tilt * Math.PI) / 180)
    pen.translate(-x, -y)
  }
  for (const part of inline ? element.getClientRects() : [box]) surface(to, style, part)
  if (dataset.paper) rule(to, element, box, seen)
  if (localName === 'img') picture(to, element, style, box)
  else if (localName === 'svg') figure(to, element, box)
  else if (localName === 'input' || localName === 'textarea') field(to, element, style, box)
  else {
    if (localName === 'li' && style.listStyleType !== 'none') marker(to, element, style, box)
    if (style.overflowY !== 'visible' && !inline) {
      pen.beginPath()
      pen.rect(box.left, box.top, box.width, box.height)
      pen.clip()
      seen = {
        top: Math.max(seen.top, box.top),
        bottom: Math.min(seen.bottom, box.bottom),
      }
    }
    const { textDecorationLine: line } = style
    if (line !== 'none')
      lines = [
        ...lines,
        {
          line,
          color: style.textDecorationColor,
          offset: px(style.textUnderlineOffset),
          thick: px(style.textDecorationThickness) || 1,
        },
      ]
    for (const node of element.childNodes)
      if (node.nodeType === 1) draw(to, node, seen, lines)
      else if (node.nodeType === 3) words(to, node, style, seen, lines)
  }
  pen.restore()
}

/** The shadow, the colour and the frame of a box. */
function surface({ pen, scale }, style, { left, top, width, height }) {
  const color = style.backgroundColor,
    round = Math.min(px(style.borderTopLeftRadius), width / 2, height / 2),
    shape = (by = 0) => {
      pen.beginPath()
      pen.roundRect(left + by, top + by, width - by * 2, height - by * 2, Math.max(0, round - by))
    }
  if (!none(color)) {
    pen.fillStyle = color
    if (style.boxShadow !== 'none')
      for (const [, tint, x, y, blur, inset] of style.boxShadow.matchAll(SHADOW)) {
        if (inset) continue
        pen.save()
        // shadows of a canvas are measured in its own pixels
        Object.assign(pen, {
          shadowColor: tint,
          shadowOffsetX: x * scale,
          shadowOffsetY: y * scale,
          shadowBlur: blur * scale,
        })
        shape()
        pen.fill()
        pen.restore()
      }
    shape()
    pen.fill()
  }
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => ({
    w: style[`border${side}Style`] === 'none' ? 0 : px(style[`border${side}Width`]),
    color: style[`border${side}Color`],
    dashed: style[`border${side}Style`] === 'dashed',
  }))
  const [{ w, color: tint, dashed }] = sides
  if (w && sides.every((side) => side.w === w)) {
    if (none(tint)) return
    pen.save()
    pen.strokeStyle = tint
    pen.lineWidth = w
    if (dashed) pen.setLineDash([w * 3, w * 3])
    shape(w / 2)
    pen.stroke()
    pen.restore()
    return
  }
  const [a, b, c, d] = sides
  for (const [side, ...rect] of [
    [a, left, top, width, a.w],
    [b, left + width - b.w, top, b.w, height],
    [c, left, top + height - c.w, width, c.w],
    [d, left, top, d.w, height],
  ])
    if (side.w && !none(side.color)) {
      pen.fillStyle = side.color
      pen.fillRect(...rect)
    }
}

/** The lines or the squares of the paper, the same as in diary.css. */
function rule({ pen }, element, { left, top, width, height }, seen) {
  const { paper } = element.dataset,
    style = getComputedStyle(element),
    line = px(style.getPropertyValue('--line'))
  if (paper === 'plain' || !line) return
  const step = paper === 'grid' ? line / 2 : line
  pen.fillStyle = style.getPropertyValue('--rule')
  for (let y = step; y <= height + 0.5; y += step)
    if (top + y > seen.top - 1 && top + y < seen.bottom + 1)
      pen.fillRect(left, top + y - 1, width, 1)
  if (paper === 'grid')
    for (let x = step; x < width; x += step) pen.fillRect(left + x - 1, top, 1, height)
}

function picture({ pen }, image, style, { left, top, width, height }) {
  const [w, h] = [image.naturalWidth, image.naturalHeight]
  if (!w || !h) return
  if (style.objectFit !== 'cover') return pen.drawImage(image, left, top, width, height)
  const k = Math.max(width / w, height / h),
    [sw, sh] = [width / k, height / k]
  pen.drawImage(image, (w - sw) / 2, (h - sh) / 2, sw, sh, left, top, width, height)
}

function figure({ pen }, svg, { left, top, width, height }) {
  const { x, y, width: w, height: h } = svg.viewBox.baseVal,
    [kx, ky] = [width / w, height / h],
    // like xMidYMid meet, but the field of a drawing is stretched
    free = svg.getAttribute('preserveAspectRatio') === 'none',
    k = Math.min(kx, ky)
  pen.save()
  pen.translate(
    left + (free ? 0 : (width - w * k) / 2) - x * k,
    top + (free ? 0 : (height - h * k) / 2) - y * k,
  )
  pen.scale(free ? kx : k, free ? ky : k)
  for (const path of svg.querySelectorAll('path')) {
    const style = getComputedStyle(path),
      shape = new Path2D(path.getAttribute('d'))
    if (style.fill !== 'none') {
      pen.fillStyle = style.fill
      pen.fill(shape)
    }
    if (style.stroke === 'none') continue
    pen.strokeStyle = style.stroke
    pen.lineWidth = px(style.strokeWidth)
    pen.lineCap = style.strokeLinecap
    pen.lineJoin = style.strokeLinejoin
    pen.stroke(shape)
  }
  pen.restore()
}

/** Takes the ink and the letters of a style; tells how far its letters go up and down from their line. */
function dip(pen, style) {
  pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  pen.fillStyle = style.color
  if ('letterSpacing' in pen)
    pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x')
  return { up, down }
}

function words({ pen, range }, node, style, seen, lines) {
  const text = node.data
  if (!text.trim()) return
  const { up } = dip(pen, style),
    put = (from, to) => {
      range.setStart(node, from)
      range.setEnd(node, to)
      const parts = range.getClientRects()
      if (parts.length > 1 && to - from > 1)
        // a long word was broken between two lines
        for (let i = from; i < to; i++) put(i, i + 1)
      else if (parts.length && parts[0].bottom > seen.top && parts[0].top < seen.bottom)
        pen.fillText(text.slice(from, to), parts[0].left, parts[0].top + up)
    }
  for (const { 0: word, index } of text.matchAll(/\S+/g)) put(index, index + word.length)
  if (!lines.length) return
  range.selectNodeContents(node)
  for (const { left, top, width } of range.getClientRects())
    for (const { line, color, offset, thick } of lines) {
      pen.fillStyle = color
      if (line.includes('underline')) pen.fillRect(left, top + up + offset, width, thick)
      if (line.includes('line-through'))
        pen.fillRect(left, top + up - px(style.fontSize) * 0.24, width, thick)
    }
}

/** The dot or the number before a point of a list. */
function marker({ pen }, item, style, { left, top }) {
  const list = item.parentElement,
    order = [...list.children].indexOf(item) + (list.start ?? 1),
    sign = list.localName === 'ol' ? `${order}. ` : '•\u2002',
    { up, down } = dip(pen, style),
    line = px(style.lineHeight)
  pen.fillText(sign, left - pen.measureText(sign).width, top + (line - up - down) / 2 + up)
}

function field({ pen }, input, style, box) {
  if (input.type === 'checkbox') {
    if (!input.checked) return
    pen.save()
    pen.translate(box.left, box.top)
    pen.scale(box.width / 24, box.height / 24)
    pen.strokeStyle = style.color
    pen.lineWidth = 2.6
    pen.lineCap = 'round'
    pen.stroke(new Path2D(TICK))
    pen.restore()
    return
  }
  if (!input.value) return
  const { up, down } = dip(pen, style),
    left = box.left + px(style.paddingLeft) + px(style.borderLeftWidth),
    wide = box.width - px(style.paddingLeft) - px(style.paddingRight)
  pen.beginPath()
  pen.rect(box.left, box.top, box.width, box.height)
  pen.clip()
  if (input.localName === 'input')
    return pen.fillText(input.value, left, box.top + (box.height - up - down) / 2 + up)
  const line = px(style.lineHeight)
  let y = box.top + px(style.paddingTop) + (line - up - down) / 2 + up
  for (const row of input.value.split('\n'))
    for (const part of wrap(pen, row, wide)) {
      pen.fillText(part, left, y)
      y += line
    }
}

/** The lines a row of text is broken into, as a field for text breaks them. */
function wrap(pen, row, wide) {
  const out = []
  let line = ''
  for (const word of row.split(/(?<= )/)) {
    if (line && pen.measureText(line + word.trimEnd()).width > wide) {
      out.push(line)
      line = ''
    }
    line += word
    while (pen.measureText(line.trimEnd()).width > wide && line.trimEnd().length > 1) {
      let n = line.length - 1
      while (n > 1 && pen.measureText(line.slice(0, n)).width > wide) n--
      out.push(line.slice(0, n))
      line = line.slice(n)
    }
  }
  return [...out, line]
}
