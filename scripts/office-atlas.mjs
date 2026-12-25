// Packs the office pictures from Pixel Agents (MIT, https://github.com/pixel-agents-hq/pixel-agents)
// into one file: node scripts/office-atlas.mjs <assets folder> <folder with char_0..5.png from v1.3.0>
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const [assets, people] = process.argv.slice(2)
if (!assets || !people) throw new Error('Usage: office-atlas.mjs <assets> <characters>')

const furniture = (folder, ...files) =>
  files.map((file) => [file.toLowerCase(), join(assets, 'furniture', folder, file + '.png')])
const sources = [
  ...[0, 1, 2, 3, 4, 5].map((n) => ['person_' + n, join(people, `char_${n}.png`)]),
  ['cat', join(assets, 'pets/gitcat/pet.png')],
  ['wall', join(assets, 'walls/wall_0.png')],
  ['floor_plain', join(assets, 'floors/floor_0.png')],
  ['floor_planks', join(assets, 'floors/floor_6.png')],
  ['floor_checker', join(assets, 'floors/floor_8.png')],
  ...furniture('TABLE_FRONT', 'TABLE_FRONT'),
  ...furniture('LARGE_PLANT', 'LARGE_PLANT'),
  ...furniture('DESK', 'DESK_FRONT'),
  ...furniture('PC', 'PC_FRONT_OFF', 'PC_FRONT_ON_1', 'PC_FRONT_ON_2', 'PC_FRONT_ON_3', 'PC_SIDE'),
  ...furniture('WOODEN_CHAIR', 'WOODEN_CHAIR_SIDE'),
  ...furniture('SOFA', 'SOFA_SIDE', 'SOFA_FRONT', 'SOFA_BACK'),
  ...furniture('COFFEE_TABLE', 'COFFEE_TABLE'),
  ...furniture('SMALL_TABLE', 'SMALL_TABLE_FRONT'),
  ...furniture('WHITEBOARD', 'WHITEBOARD'),
  ...furniture('DOUBLE_BOOKSHELF', 'DOUBLE_BOOKSHELF'),
  ...furniture('LARGE_PAINTING', 'LARGE_PAINTING'),
  ...furniture('SMALL_PAINTING', 'SMALL_PAINTING'),
  ...furniture('SMALL_PAINTING_2', 'SMALL_PAINTING_2'),
  ...furniture('CLOCK', 'CLOCK'),
  ...furniture('HANGING_PLANT', 'HANGING_PLANT'),
  ...furniture('PLANT', 'PLANT'),
  ...furniture('PLANT_2', 'PLANT_2'),
  ...furniture('CACTUS', 'CACTUS'),
  ...furniture('CUSHIONED_BENCH', 'CUSHIONED_BENCH'),
  ...furniture('COFFEE', 'COFFEE'),
  ...furniture('BIN', 'BIN'),
]

const WIDTH = 336
let x = 0,
  y = 0,
  shelf = 0
const places = {},
  layers = []
for (const [name, file] of sources) {
  const { width, height } = await sharp(file).metadata()
  if (x + width > WIDTH) {
    x = 0
    y += shelf
    shelf = 0
  }
  places[name] = [x, y, width, height]
  layers.push({ input: file, left: x, top: y })
  x += width
  shelf = Math.max(shelf, height)
}
await sharp({
  create: {
    width: WIDTH,
    height: y + shelf,
    channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
})
  .composite(layers)
  .png({ compressionLevel: 9 })
  .toFile('public/office/atlas.png')
await writeFile('components/office/engine/atlas.json', JSON.stringify(places, null, 2) + '\n')
