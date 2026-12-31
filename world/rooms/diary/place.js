// Where the open book lies on the screen. Its painting is 1057x668: the fold is at 528, a page is 458 wide.
export const [W, H, FOLD, PAGE] = [1057, 668, 528, 458]

/** One page fills a narrow or a low screen, otherwise the whole book lies in the middle. */
export const isSingle = (w, h) => w < 880 || h < 560 || w / h < 0.9
export function place(w, h) {
  if (isSingle(w, h)) {
    const u = (w - 8) / PAGE
    const [top, bottom] = [h < 560 ? 8 : 56, h < 560 ? 52 : 62]
    const v = (h - top - bottom) / 566
    return [-FOLD * u, top - 13 * v, (W - FOLD) * u, top - 13 * v + H * v]
  }
  const width = Math.min(w * 0.86, ((h - 92) * W) / H, 1900)
  const height = (width * H) / W
  const x = (w - width) / 2
  const y = Math.max(10, (h - height - 70) / 2)
  return [x, y, x + width, y + height]
}

/** The same for a camera over a real book: its fold, the middle and the height of its pages in parts of the screen. */
export function aim(w, h) {
  const [x0, y0, x1, y1] = place(w, h)
  const [across, down] = [(x1 - x0) / W, (y1 - y0) / H]
  return { fold: (x0 + FOLD * across) / w, middle: (y0 + 296 * down) / h, page: (566 * down) / h }
}
