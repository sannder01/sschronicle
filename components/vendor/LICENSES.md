# Third-party components

Free components used in Chronicle's interface. All of them are free to use; nothing here is paid.

| Component | Source | License | Changes |
| --- | --- | --- | --- |
| `react-bits/Dock.jsx`, `Dock.css` | [React Bits](https://reactbits.dev) — Dock | MIT + Commons Clause | items with `href` render as real links (`DockControl`), so a space opens in a new tab; themed through its CSS variables in `components/shell/shell.css` |
| `react-bits/SpotlightCard.jsx`, `.css` | React Bits — Spotlight Card | MIT + Commons Clause | none |
| `react-bits/Aurora.jsx`, `.css` | React Bits — Aurora | MIT + Commons Clause | none |
| `react-bits/BlurText.jsx` | React Bits — Blur Text | MIT + Commons Clause | added an `as` prop so it can render a heading |
| `react-bits/CountUp.jsx` | React Bits — Count Up | MIT + Commons Clause | none |
| `react-bits/BorderGlow.jsx`, `.css` | React Bits — Border Glow | MIT + Commons Clause | `glowColor` accepts any CSS colour (faded with `color-mix`), a `light` prop overrides the surface guess |
| `react-bits/BubbleMenu.jsx`, `.css` | React Bits — Bubble Menu | MIT + Commons Clause | the toggle sits in the site header, pills are Next.js links with icons and an active state, the overlay is portalled under the header, closes on Escape, a pick or a tap outside, scrolls on phones; uses [GSAP](https://gsap.com) (Standard "no charge" license) |
| `react-bits/BellToggle.jsx`, `.css` | React Bits — Bell Toggle | MIT + Commons Clause | the drawn bell with a clapper is the default, so the Hugeicons packages are not needed |
| `fancy/TextRotate.jsx` | [Fancy Components](https://fancycomponents.dev) — Text Rotate | MIT | ported from TS + Tailwind to JSX + CSS, reduced-motion cross-fade |
| `magicui/BorderBeam.jsx` | [Magic UI](https://magicui.design) — Border Beam | MIT | ported from Tailwind + motion to CSS |
| `magicui/Marquee.jsx` | Magic UI — Marquee | MIT | ported from Tailwind to CSS |
| `react-bits/ClickSpark.jsx` | React Bits - Click Spark | MIT + Commons Clause | a `global` prop listens to the whole window (the vivid style's full-screen spark layer); the device reduce-motion check is removed |
| `react-bits/Particles.jsx`, `.css` | React Bits - Particles | MIT + Commons Clause | the device reduce-motion check is removed |
| `react-bits/SplashCursor.jsx`, `.css` | React Bits - Splash Cursor | MIT + Commons Clause | the internal `use` helper is renamed `bindProgram` (lint), the device reduce-motion check is removed |
| `react-bits/Noise.jsx`, `.css` | React Bits - Noise | MIT + Commons Clause | the device reduce-motion check is removed |
| `@fontsource/jetbrains-mono` (npm) | [JetBrains Mono](https://www.jetbrains.com/lp/mono/) via [Fontsource](https://fontsource.org) | SIL Open Font License 1.1 | none; the terminal style's font |
| `@google/model-viewer` (npm) | [model-viewer](https://modelviewer.dev) by Google, with [three.js](https://threejs.org) (MIT) | Apache-2.0 | none; shows the rank relics on the progress page. The relics themselves are made in Blender by `scripts/blender/rank_relics.py` |

## React Bits — MIT + Commons Clause

Copyright (c) 2026 David Haz. Permission is granted to use, copy, modify, merge, publish and distribute the Software as part of an application, website, or product, subject to the conditions in the original license (https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md). The Commons Clause forbids selling the components themselves; using them inside a site is allowed.

## Magic UI — MIT

Copyright (c) 2023 Magic UI. https://github.com/magicuidesign/magicui/blob/main/LICENSE.md

## Fancy Components — MIT

Copyright (c) Daniel Petho. https://github.com/danielpetho/fancy/blob/main/LICENSE.md

The MIT license: permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to including the copyright notice and this permission notice in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
