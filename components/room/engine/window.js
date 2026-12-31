// The parts of the window that move: the blinds go up for the sunset, the balcony door opens.
import * as THREE from 'three'
import { at } from './baked.js'

const LIP = 0.04 // the roll above the cloth

export class Window {
  constructor({ scene, groups, look }) {
    const group = (parent = scene) => {
      const one = new THREE.Group()
      parent.add(one)
      return one
    }
    const take = (parent, ...names) => {
      for (const name of names) for (const mesh of groups[name] ?? []) parent.attach(mesh)
    }
    const [hx, hy] = look.hinge
    this.sash = group()
    this.sash.position.copy(at(hx, hy, 0))
    this.sash.updateMatrixWorld()
    take(this.sash, 'lm_w_dsh_W', 'fx_dsh_W')
    this.blinds = look.blinds.map(([top, drop, onSash], i) => {
      const parent = onSash ? this.sash : scene,
        [cloth, bar] = [group(parent), group(parent)]
      // the sash has its own origin: its blind must still be told in the room's
      if (onSash) for (const one of [cloth, bar]) one.position.copy(this.sash.position).negate()
      parent.updateMatrixWorld(true)
      take(cloth, `lm_w_blf${i}_W`)
      take(bar, `lm_w_blb${i}_W`)
      return { cloth, bar, top, drop }
    })
    this.short = look.up
    this.up = 0
    this.open = 0
  }

  /** 0: the blinds as they hang in the daytime, 1: rolled up. */
  setBlinds(up) {
    this.up = up
    for (const { cloth, bar, top, drop } of this.blinds) {
      const now = drop + (this.short - drop) * up,
        k = (now - LIP) / (drop - LIP)
      cloth.scale.y = k
      cloth.position.y = (top - LIP) * (1 - k)
      bar.position.y = drop - now
    }
  }

  /** 0: shut, 1: the door to the balcony is open into the room. */
  setDoor(open) {
    this.open = open
    this.sash.rotation.y = -open * 1.42
  }
}
