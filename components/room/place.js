// Where the site stands on the monitor of the 3D room, and how to count in its own pixels there.
export const BAR = 34 // the title bar of the window
const GAP = 8

/** Where a page of `width` x `height` stands on the lit part of the monitor, in pixels. */
export function placeOn(glass, width, height) {
  const tasks = glass.h * 0.048, // the task bar of his desktop stays in sight
    w = Math.min(glass.w, width) - GAP * 2,
    h = glass.h - tasks - BAR - GAP * 2,
    k = Math.max(0.05, Math.min(1, w / width, h / height))
  return {
    k,
    x: glass.x + glass.w / 2 - (width * k) / 2,
    y: glass.y + GAP + BAR + (h - height * k) / 2,
  }
}

/**
 * A point of the browser's window in the pixels of the page. Usually it is the same, but on the
 * monitor the whole page is drawn smaller and stands elsewhere.
 */
export function onPage(x, y) {
  if (!document.documentElement.dataset.desk) return [x, y]
  const { left, top, width } = document.body.getBoundingClientRect(),
    k = width / innerWidth || 1
  return [(x - left) / k, (y - top) / k]
}
