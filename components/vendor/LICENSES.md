# Third-party components

Free components used in Chronicle's interface. All of them are free to use; nothing here is paid.

| Component | Source | License | Changes |
| --- | --- | --- | --- |
| `react-bits/Dock.jsx`, `Dock.css` | [React Bits](https://reactbits.dev) — Dock | MIT + Commons Clause | items with `href` render as real links (`DockControl`), so a space opens in a new tab; themed through its CSS variables in `components/shell/shell.css` |
| `react-bits/SpotlightCard.jsx`, `.css` | React Bits — Spotlight Card | MIT + Commons Clause | none |
| `react-bits/Grainient.jsx`, `.css` | React Bits - Grainient | MIT + Commons Clause | the vivid style's living background; the device reduce-motion check is removed |
| `react-bits/Aurora.jsx`, `.css` | React Bits — Aurora | MIT + Commons Clause | none |
| `react-bits/BlurText.jsx` | React Bits — Blur Text | MIT + Commons Clause | added an `as` prop so it can render a heading |
| `react-bits/CountUp.jsx` | React Bits — Count Up | MIT + Commons Clause | none |
| `react-bits/BorderGlow.jsx`, `.css` | React Bits — Border Glow | MIT + Commons Clause | `glowColor` accepts any CSS colour (faded with `color-mix`), a `light` prop overrides the surface guess |
| `react-bits/BubbleMenu.jsx`, `.css` | React Bits — Bubble Menu | MIT + Commons Clause | the toggle sits in the site header, pills are Next.js links with icons and an active state, the overlay is portalled under the header, closes on Escape, a pick or a tap outside, scrolls on phones; uses [GSAP](https://gsap.com) (Standard "no charge" license) |
| `react-bits/BellToggle.jsx`, `.css` | React Bits — Bell Toggle | MIT + Commons Clause | the drawn bell with a clapper is the default, so the Hugeicons packages are not needed |
| `fancy/TextRotate.jsx` | [Fancy Components](https://fancycomponents.dev) — Text Rotate | MIT | ported from TS + Tailwind to JSX + CSS, reduced-motion cross-fade |
| `magicui/BorderBeam.jsx` | [Magic UI](https://magicui.design) — Border Beam | MIT | ported from Tailwind + motion to CSS |
| `magicui/AnimatedBeam.jsx` | Magic UI - Animated Beam | MIT | ported from TS + Tailwind to JSX + CSS; follows the app's own motion setting instead of the device's; dashed and still variants |
| `react-flow-ui/AnimatedSvgEdge.jsx` | [React Flow UI](https://reactflow.dev/ui) - Animated SVG Edge | MIT | ported from TS to JSX, one dot shape, the label is an HTML pill |
| `public/ai/*.svg` | [LobeHub Icons](https://github.com/lobehub/lobe-icons) | MIT; the logos are trademarks of their owners | none |
| `magicui/Marquee.jsx` | Magic UI — Marquee | MIT | ported from Tailwind to CSS |
| `smoothui/RollingDigits.jsx` | [SmoothUI](https://smoothui.dev) - Number Flow | MIT | only the rolling digit is kept, ported from TS + Tailwind to JSX + CSS; takes text such as `24:59`; follows the app's own motion setting instead of the device's |
| `beui/FilmStrip.jsx`, `.css` | [beUI](https://beui.dev) - Timeline | MIT | redrawn as a film strip: equal frames on one moving film with sprocket holes, no years, ruler or cables; ported from TS + Tailwind to JSX + CSS; follows the app's own motion setting |
| `beui/RulerSlider.jsx`, `.css` | beUI - Range Slider, ruler | MIT | ported from TS + Tailwind to JSX + CSS, whole steps only, a `readOnly` mode that shows a running value, no sound or readout |
| `@fontsource/jetbrains-mono` (npm) | [JetBrains Mono](https://www.jetbrains.com/lp/mono/) via [Fontsource](https://fontsource.org) | SIL Open Font License 1.1 | none; the terminal style's font |
| `@fontsource-variable/geologica` (npm) | [Geologica](https://github.com/googlefonts/geologica) by Monokrom Skriftforlag via Fontsource | SIL Open Font License 1.1 | none; the matter style's font |
| `three` (npm) | [three.js](https://threejs.org) | MIT | none; draws the matter style's scene, `RoundedBoxGeometry` comes from its examples |
| `@google/model-viewer` (npm) | [model-viewer](https://modelviewer.dev) by Google, with [three.js](https://threejs.org) (MIT) | Apache-2.0 | none; shows the rank relics on the progress page. The relics themselves are made in Blender by `scripts/blender/rank_relics.py` |
| `public/office/atlas.png` | [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) by Pablo De Lucca: furniture, floors, walls and the cat (`main`), six people (`v1.3.0`). The people are based on [MetroCity](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack) by JIK-A-4 (CC0) | MIT | packed into one file by `scripts/office-atlas.mjs`, floors and walls are tinted for the theme; the office's own code is written for Chronicle |

## React Bits — MIT + Commons Clause

Copyright (c) 2026 David Haz. Permission is granted to use, copy, modify, merge, publish and distribute the Software as part of an application, website, or product, subject to the conditions in the original license (https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md). The Commons Clause forbids selling the components themselves; using them inside a site is allowed.

## Magic UI — MIT

Copyright (c) 2023 Magic UI. https://github.com/magicuidesign/magicui/blob/main/LICENSE.md

## SmoothUI - MIT

Copyright (c) 2024 Eduardo Calvo. https://github.com/educlopez/smoothui/blob/main/LICENSE

## beUI - MIT

Copyright (c) starc007. https://github.com/starc007/ui-components

## React Flow (`@xyflow/react`, npm) - MIT

Copyright (c) webkid GmbH. https://github.com/xyflow/xyflow/blob/main/LICENSE

## Lucide ("brain" icon) - ISC

Copyright (c) Lucide Contributors. https://lucide.dev/license

## Fancy Components — MIT

Copyright (c) Daniel Petho. https://github.com/danielpetho/fancy/blob/main/LICENSE.md

The MIT license: permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to including the copyright notice and this permission notice in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

## Pixel Agents - MIT

Copyright (c) 2026 Pablo De Lucca

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
