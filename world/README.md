# Chronicle World (`world/`)

New Chronicle interface built as a living painted fantasy world in Three.js + React.
Every section is its own place with painted background plates, baked depth + normals, WebGL light/fire/particles, procedural room audio, and physical interactive objects.

## Rules & Boundaries

- Code in `world/**` and `app/world*/**` may import ONLY from `world/`, `lib/`, and npm packages. Never import old `components/` or old `app/` styles/pages (checked by `tests/world.test.mjs`).
- Animations obey ONLY the site's own `document.documentElement.dataset.motion === 'off'` setting (`stage.tweens.still()`). Never listen to `prefers-reduced-motion` (checked by `tests/world.test.mjs`).
- All texts support both Russian and English via `t('Русский', 'English')` from `useWorld()`.
- All assets live locally under `public/world/` (`art/`, `props/`, `icons.svg`) so CSP stays strict with zero external CDN dependencies.

## Layout

- `world/engine/`: Three.js living-painting renderer (`Stage`, `Room`, `View`, `Plate`, `Flow`, `fx`, `math`, `tween`, `assets`, `glsl`).
  - Coordinates are always in painting pixels (`2688x1512`).
  - CSS variable `--s` on projected `<Spot>` elements equals screen pixels per painting pixel.
- `world/ui/`: React shell and shared objects:
  - `World.js`: root provider, WebGL stage, ring transitions, lazy-loaded map of all 17 places.
  - `scene.js`: `<Room>`, `<Plate>`, `<Spot>`, `<Hot>`, `<Flames>`, `<Motes>`, `<Light>`, `<Flow>`, `<Glow>`, `useRoom()`, `useBox()`.
  - `things.js`: `<Icon>`, `<Prop>`, `<Paper>`, `<Button>`, `<Field>`, `<Line>`, `<Area>`, `<Choice>`, `<Pick>`, `<Tick>`, `<Sheet>`, `<Slip>`, `<Pocket>`, `useTall()`, `useKeys()`.
  - `Hud.js`, `Spell.js`, `TaskSheet.js`, `focus.js`, `sound.js`, `back.js`, `Messages.js`, `Cheer.js`, `Magic.js`.
  - `writing/`: shared TipTap editor kit (`useWriting`, `Quills`, `Picture`, `Stickers`, `Still`) used by Diary, Notes, Learning, and Lab.
- `world/data/`: client store (`store.js`), tasks/habits/day/sky hooks, places catalog (`places.js`), baked plate metadata (`plates.json`), prop sizes (`props.json`), and full offline mock server (`mock/`).
- `world/rooms/<key>/`: all 17 places (`home`, `tasks`, `habits`, `challenges`, `schedule`, `calendar`, `board`, `learning`, `notes`, `diary`, `lab`, `brain`, `office`, `progress`, `profile`, `focus`, `portals`) plus standalone `gate` (`/auth`), `lab/PublicLab.js` (`/lab`), and `oauth/ConsentWorld.js` (`/oauth/authorize`).

## Routing & Version Switching

- `middleware.js` rewrites `/app*`, `/auth`, `/lab*`, and `/oauth/authorize` to `/world*` by default while keeping URLs identical and preserving strict nonce CSP.
- Setting cookie `chronicle-version=classic` via `GET /api/version?to=classic` opens the classic 4-style version (`vivid`, `soft`, `plain`, `terminal`).
- `GET /api/version?to=world` switches back to the new world.
- `/world-demo` runs the entire world offline on in-memory mock data with zero `/api/` requests.
