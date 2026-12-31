// Where the open book is in the window, and how a flat page of the site lies on a sheet that is seen
// at an angle. Only numbers: no React and no three.js.

const FOV = 34
const rad = (degrees) => (degrees * Math.PI) / 180

/** On a narrow or a low window one page is read at a time. */
export const isSingle = (w, h) => w < 880 || h < 560 || w / h < 1.05

/** The part of the window that belongs to the book, the rest is for the buttons. */
function room(w, h) {
  if (!isSingle(w, h)) return { wide: Math.min(w * 0.86, 1900), top: 34, bottom: h - 96, tilt: 27 }
  return { wide: Math.min(w - 8, 640), top: 60, bottom: h - 66, tilt: 13 }
}

/**
 * How the camera stands over the open book. `page` is the size of a page. The camera looks at the
 * middle of the spread (of one page on a narrow window) from the side of the reader:
 * `tilt` radians from the vertical, `far` away and `lift` higher along the picture.
 */
export function lens(w, h, page) {
  const { wide, top, bottom, tilt } = room(w, h),
    one = isSingle(w, h),
    [s, c] = [Math.sin(rad(tilt)), Math.cos(rad(tilt))],
    focus = h / 2 / Math.tan(rad(FOV) / 2), // pixels in a unit at the distance of a unit
    A = one ? page.w / 2 : page.w,
    B = page.h / 2,
    // the lower edge is nearer and wider: it must fit across, and both edges down
    across = (2 * A * focus) / wide + B * s,
    q = (2 * B * c * focus) / (bottom - top),
    down = (q + Math.sqrt(q * q + 4 * B * B * s * s)) / 2,
    // a low window shows the upper part of a page, not a page too small to read
    far = h < 560 ? across : Math.max(across, down),
    [upper, lower] = [1 / (far + B * s), 1 / (far - B * s)],
    middle = (h / 2 - (top + bottom) / 2) / focus,
    lift =
      far === across && B * c * (upper + lower) * focus > bottom - top
        ? B * c - (h / 2 - top) / focus / upper
        : (B * c * (upper - lower) - 2 * middle) / (upper + lower)
  return { fov: FOV, tilt: rad(tilt), far, lift }
}

/** The shut book, seen from the chair. */
export const lensShut = (w, h, page) => ({
  fov: FOV,
  tilt: rad(47),
  far: (page.h / (2 * Math.tan(rad(FOV) / 2))) * Math.max(1.9, (1.25 * h) / w),
  lift: 0,
})

/**
 * The matrix that lays a box of `w` x `h` pixels on four points: left top, right top, right bottom,
 * left bottom. As `[a, b, c, d, e, f, g, h]`: x' = (ax + by + c) / (gx + hy + 1), y' = (dx + ey + f) / same.
 */
export function flat(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const [ax, ay] = [x1 - x2, y1 - y2],
    [bx, by] = [x3 - x2, y3 - y2],
    [sx, sy] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3],
    all = ax * by - bx * ay,
    g = (sx * by - bx * sy) / all,
    k = (ax * sy - sx * ay) / all
  return [
    (x1 - x0 + g * x1) / w,
    (x3 - x0 + k * x3) / h,
    x0,
    (y1 - y0 + g * y1) / w,
    (y3 - y0 + k * y3) / h,
    y0,
    g / w,
    k / h,
  ]
}

/** The same for CSS. */
export function matrix3d([a, b, c, d, e, f, g, h]) {
  const all = [a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1]
  return `matrix3d(${all.map((n) => +n.toFixed(9)).join()})`
}

/** Back: a point of the window in the pixels of the box. */
export function through([a, b, c, d, e, f, g, h], x, y) {
  const [p, q, r, s] = [a - g * x, b - h * x, d - g * y, e - h * y],
    all = p * s - q * r
  return [((x - c) * s - q * (y - f)) / all, (p * (y - f) - (x - c) * r) / all]
}
