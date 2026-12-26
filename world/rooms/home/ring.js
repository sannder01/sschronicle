'use client'
// The magic circle on the floor is the clock of the day: noon is far, midnight is near, the day goes clockwise.
import { useEffect, useMemo } from 'react'
import { CanvasTexture, DataTexture, LinearFilter, RepeatWrapping, RGBAFormat } from 'three'
import { hash, random } from '../../engine/math'
import { paint } from '../../data/words'
import { Glow } from '../../ui/scene'
import { rune } from '../../ui/Magic'

/** The square around the outer golden ring, 1.12 of its radius, as it lies on the painted floor. */
export const FLOOR = [[851.4, 1069.6], [1836.6, 1069.6], [2300.3, 1436.3], [387.7, 1436.3]]
/** A point of the circle (u to the right, v away from us, the golden ring is 1) → picture pixels and its scale. */
export const floor = (u, v) => [1344 + (2032 * u) / (3.5 + v), 680 + 1800 / (3.5 + v), 2.5 / (3.5 + v)]

const STEPS = 720

/** The day as a strip of colours: the first row holds plans, the second one sparks of tasks with an hour. */
function useStrip(list, sparks) {
  const strip = useMemo(() => {
    const texture = new DataTexture(new Uint8Array(STEPS * 2 * 4), STEPS, 2, RGBAFormat)
    texture.minFilter = texture.magFilter = LinearFilter
    texture.wrapS = RepeatWrapping
    return texture
  }, [])
  const key = JSON.stringify([list.map((e) => [e.start, e.end, e.color, e.done]), sparks.map((s) => s.at)])
  useEffect(() => {
    const { data } = strip.image
    data.fill(0)
    const [plans, points] = JSON.parse(key)
    for (const [start, end, color, done] of plans) {
      const hex = paint(color)
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      for (let i = Math.round(start / 2) + 1; i < Math.round(end / 2); i++) data.set([...rgb, done ? 70 : 255], i * 4)
    }
    for (const at of points)
      for (let d = -5; d <= 5; d++) {
        const i = (Math.round(at / 2) + d + STEPS) % STEPS
        data[(STEPS + i) * 4] = Math.max(data[(STEPS + i) * 4], 255 * Math.exp(-(d * d) / 5))
      }
    strip.needsUpdate = true
  }, [strip, key])
  useEffect(() => () => strip.dispose(), [strip])
  return strip
}

function useRunes() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 64
    const c = canvas.getContext('2d')
    const next = random(hash('tower'))
    c.strokeStyle = '#fff'
    c.lineWidth = 1.7
    c.lineCap = 'round'
    for (let i = 0; i < 44; i++) {
      c.setTransform(2.5, 0, 0, 2.5, i * (2048 / 44) + 10, 12)
      c.stroke(new Path2D(rune(next)))
    }
    const t = new CanvasTexture(canvas)
    t.wrapS = RepeatWrapping
    t.flipY = false
    return t
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const RING = /* glsl */ `
const float PI = 3.14159265;
float line(float d, float w) { return exp(-d * d / (w * w)); }
vec4 fx(vec2 uv) {
  vec2 p = (uv * 2. - 1.) * 1.12;
  float r = length(p);
  float a = atan(p.x, -p.y);
  float f = fract(a / (2. * PI) + .5);
  vec3 blue = vec3(.24, .62, 1.), gold = vec3(1., .74, .3);
  vec3 mood = mix(blue, gold, uAll);
  vec3 c = vec3(0);

  // plans of the day: coloured light that flows inside the ring
  vec4 plan = texture(uDay, vec2(f, .25));
  float band = smoothstep(.752, .778, r) * smoothstep(.968, .942, r);
  float flow = fbm(vec2(f * 70. - uTime * .3, r * 11. + uTime * .1));
  float edge = line(r - .765, .009) + line(r - .955, .009);
  c += plan.rgb * plan.a * (band * (.3 + 1.05 * flow * flow) + edge * .95);
  // hours: small marks, the four quarters longer
  float h = f * 24.;
  float near = abs(fract(h + .5) - .5) * r * 2. * PI / 24.;
  float quarter = step(abs(fract(h / 6. + .5) - .5) * 6., .3);
  c += mood * line(near, .0042) * smoothstep(1.005, .995, r) * smoothstep(mix(.95, .88, quarter), mix(.955, .885, quarter), r) * .75;
  // tasks that have an hour
  float spark = texture(uDay, vec2(f, .75)).r;
  c += vec3(1., .86, .5) * spark * line(r - .86, .03) * (1.5 + .5 * sin(uTime * 3. + f * 50.));

  // the way the day has already gone
  float gone = step(f, uNow) * exp((f - uNow) * 3.);
  c += mood * line(r - .721, .011) * (.22 + 1.1 * gone);
  c += mood * (line(r - 1., .012) * .3 + line(r - .449, .009) * (.25 + .5 * uPower));

  // now: a beam from the middle
  float d = f - uNow; d -= floor(d + .5);
  float away = abs(d) * 2. * PI * r;
  float ray = smoothstep(.44, .5, r) * smoothstep(1.06, .99, r);
  float live = .85 + .15 * sin(uTime * 5.) * noise(vec2(uTime * 3., 1.));
  c += vec3(1., .93, .74) * (line(away, .009) * 1.5 + exp(-away * 17.) * .42) * ray * live;

  // letters turn slowly between the inner rings
  float letter = texture(uRunes, vec2(fract(f + uTime * .0045), clamp((.685 - r) / .19, 0., 1.))).r * step(.49, r) * step(r, .69);
  c += mood * letter * (.2 + .75 * uPower) * (.65 + .35 * sin(uTime * .8 + f * 40.));

  // the star in the middle wakes up with every habit
  float star = 0.;
  for (int k = 0; k < 3; k++) {
    float t = float(k) * PI / 3. + uTime * .03;
    vec2 q = mat2(cos(t), -sin(t), sin(t), cos(t)) * p;
    star += line(abs(q.y) - .205, .0065) * step(abs(q.x), .36);
  }
  star += line(r - .205, .006) + line(r - .41, .005);
  c += mood * star * step(r, .44) * (.12 + 1.05 * uPower);
  c += mood * exp(-r * r * 9.) * (.05 + .3 * uPower * (.8 + .2 * sin(uTime * 1.3)));
  c *= uLight;
  return vec4(c, max(max(c.r, c.g), c.b) * .16);
}
`

/** power: 0..1 how many habits of the day are done; all: every one of them; light: brighter in the dark */
export function DayRing({ list, sparks, minutes, power, all, light = 1 }) {
  const uDay = useStrip(list, sparks)
  const uRunes = useRunes()
  return <Glow quad={FLOOR} near={1.55} lift={0.02} frag={RING} depthTest={false} uniforms={{ uDay, uRunes, uNow: minutes / 1440, uPower: power, uAll: all ? 1 : 0, uLight: light }} />
}
