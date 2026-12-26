// Собирает public/world/icons.svg: только те значки, что нужны миру. На странице: <Icon name="quill" />.
// Наборы ставятся отдельно, в проект они не входят:
//   npm install @iconify-json/game-icons @iconify-json/lucide   (в любой папке)
//   node scripts/world/pick-icons.mjs <эта папка>/node_modules
// Новый значок: дописать строку в THINGS (game-icons.net, CC BY 3.0) или SIGNS (Lucide, ISC) и запустить снова.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const THINGS = {
  quill: 'quill-ink', scroll: 'tied-scroll', scrollOpen: 'scroll-unfurled', write: 'scroll-quill', candle: 'candle-light', flame: 'candle-flame',
  compass: 'compass', crystal: 'floating-crystal', crystals: 'crystal-growth', crystalBall: 'crystal-ball', lute: 'pan-flute', bell: 'ringing-bell',
  seal: 'wax-seal', stamp: 'stamper', pin: 'pin', flag: 'flying-flag', star: 'polar-star', stars: 'star-formation', moon: 'moon', sun: 'sun', clock: 'cuckoo-clock',
  hourglass: 'hourglass', calendar: 'calendar', spyglass: 'spyglass', key: 'skeleton-key', keys: 'keyring', lock: 'padlock', unlock: 'padlock-open',
  chest: 'open-chest', chestClosed: 'chest', book: 'spell-book', bookOpen: 'open-book', books: 'book-pile', shelf: 'bookshelf', bookmark: 'bookmark', ribbon: 'ribbon',
  eye: 'brass-eye', recycle: 'cycle', rings: 'linked-rings', chain: 'crossed-chains', anchor: 'anchor', folder: 'open-folder', archive: 'archive-research',
  camera: 'photo-camera', brush: 'paint-brush', palette: 'palette', letter: 'envelope', envelope: 'love-letter', paper: 'papers', note: 'stabbed-note',
  gears: 'gears', gear: 'cog', hammer: 'flat-hammer', anvil: 'anvil', shield: 'checked-shield', swords: 'crossed-swords', trophy: 'laurels-trophy', medal: 'star-medal',
  laurels: 'laurels', fire: 'campfire', torch: 'torch', brazier: 'fire-bowl', drop: 'water-drop', splash: 'droplet-splash', can: 'watering-can', sprout: 'sprout',
  seed: 'plant-seed', leaf: 'oak-leaf', flower: 'lotus-flower', pot: 'flower-pot', tree: 'fruit-tree', potion: 'round-potion', flask: 'bubbling-flask', brain: 'brain',
  golem: 'rock-golem', golemHead: 'robot-golem', ghost: 'floating-ghost', portal: 'magic-portal', gate: 'magic-gate', door: 'wooden-door', castle: 'elven-castle',
  tower: 'white-tower', village: 'huts-village', house: 'house', map: 'treasure-map', path: 'path-distance', globe: 'globe', exit: 'exit-door', magic: 'magic-swirl',
  wand: 'crystal-wand', hat: 'pointy-hat', cards: 'card-random', card: 'card-draw', mirror: 'mirror-mirror', horn: 'hunting-horn', owl: 'owl', feather: 'feather',
  mind: 'enlightenment', body: 'biceps', spirit: 'meditation', world: 'earth-asia-oceania', discipline: 'sundial', creativity: 'large-paint-brush', bread: 'sliced-bread',
  skull: 'death-skull', stairs: 'stairs', dungeon: 'dungeon-gate', rope: 'rope-coil', apple: 'shiny-apple', run: 'running-shoe', water: 'water-bottle', sleep: 'night-sleep',
  coin: 'two-coins', sack: 'swap-bag', telescope: 'telescopic-baton', orbit: 'moon-orbit', eclipse: 'eclipse', scales: 'scales', sword: 'broadsword', lantern: 'lantern-flame',
  painting: 'mona-lisa', person: 'cowled', people: 'three-friends', phone: 'smartphone', computer: 'pc', speaking: 'talk', plug: 'plug', sparkles: 'sparkles',
}
const SIGNS = {
  plus: 'plus', minus: 'minus', check: 'check', close: 'x', left: 'chevron-left', right: 'chevron-right', up: 'chevron-up', down: 'chevron-down', back: 'arrow-left',
  forward: 'arrow-right', more: 'ellipsis', search: 'search', trash: 'trash-2', edit: 'pencil', undo: 'undo-2', redo: 'redo-2', refresh: 'refresh-cw', repeat: 'repeat',
  bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikethrough', heading: 'heading', h1: 'heading-1', h2: 'heading-2', h3: 'heading-3', list: 'list',
  ordered: 'list-ordered', checks: 'list-checks', quote: 'quote', code: 'code', link: 'link', unlink: 'unlink', image: 'image', table: 'table', highlight: 'highlighter',
  alignLeft: 'align-left', alignCenter: 'align-center', alignRight: 'align-right', alignJustify: 'align-justify', sup: 'superscript', sub: 'subscript', eraser: 'eraser',
  indent: 'indent-increase', outdent: 'indent-decrease', ruler: 'minus', download: 'download', upload: 'upload', copy: 'copy', external: 'external-link', sort: 'arrow-down-up',
  move: 'move', expand: 'maximize-2', shrink: 'minimize-2', play: 'play', pause: 'pause', stop: 'square', sound: 'volume-2', mute: 'volume-x', info: 'info', alert: 'triangle-alert',
  eyeOff: 'eye-off', settings: 'sliders-horizontal', file: 'file-text', print: 'printer', tag: 'tag', grid: 'layout-grid', restore: 'archive-restore', smile: 'smile', sticker: 'sticky-note',
  pen: 'pen-line', type: 'type', color: 'palette', cloud: 'cloud', offline: 'cloud-off', target: 'target', split: 'split', history: 'history', filter: 'list-filter', home: 'house',
}
const from = process.argv[2]
const read = (set) => JSON.parse(readFileSync(join(from, '@iconify-json', set, 'icons.json'), 'utf8'))
const out = []
const missing = []
for (const [set, list, kind] of [['game-icons', THINGS, 'fill'], ['lucide', SIGNS, 'line']]) {
  const { icons, aliases = {} } = read(set)
  for (const [name, source] of Object.entries(list)) {
    const icon = icons[source] ?? icons[aliases[source]?.parent]
    if (!icon) missing.push(`${name}: ${source}`)
    else if (kind === 'fill') out.push(`<symbol id="${name}" viewBox="0 0 512 512">${icon.body}</symbol>`)
    // чуть толще и мягче, чем в наборе: как пером
    else out.push(`<symbol id="${name}" viewBox="0 0 24 24">${icon.body.replaceAll('stroke-width="2"', 'stroke-width="2.3"')}</symbol>`)
  }
}
writeFileSync('public/world/icons.svg', `<svg xmlns="http://www.w3.org/2000/svg">\n${out.join('\n')}\n</svg>\n`)
console.log(out.length, 'значков', missing.length ? `нет: ${missing.join(', ')}` : '')
