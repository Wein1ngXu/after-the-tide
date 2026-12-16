import { Base, floors, size, type Floor, type Unit } from '../core/base.ts'
import { Parts } from './geometry.ts'
import { ink, gray, gold, pale, red, moduleShape } from './modules.ts'
export type Mode = 'iso' | 'section' | 'floor'
export function center(u: Unit) {
  const [w, h] = size(u)
  return [u.x * 2 + w - 10, floors[u.floor].y, u.z * 2 + h - 7] as const
}
export function platform(base: Base, mode: Mode, layer: Floor) {
  const p = new Parts(),
    { box: b, cyl: c, beam: r } = p
  const show = (f: Floor) => mode !== 'floor' || layer === f
  for (const f of ['deck', 'upper', 'lower'] as const) {
    if (!show(f)) continue
    const { w, h, y } = floors[f]
    p.set(-10, y, -7)
    if (f !== 'lower') {
      b(w, -0.37, h, w * 2, 0.48, h * 2, ink)
      for (let i = 0; i < w; i++)
        for (let j = 0; j < h; j++) {
          b(1 + i * 2, -0.09, 1 + j * 2, 1.968, 0.2, 1.968, (i + j) % 3 ? 0x90a9b3 : 0x9cb3bc)
        }
      for (const z of [0.08, 2 * h - 0.08]) {
        b(w, -0.22, z, 2 * w, 0.17, 0.25, gray)
        for (let x = 0.5; x < 2 * w; x += 1) {
          if (f === 'upper' && x > 8 && z > 2) continue
          b(x, 0.42, z, 0.055, 0.85, 0.055, gold)
          for (const height of [0.45, 0.83]) b(x, height, z, 1.02, 0.047, 0.047, gold)
          b(x, -0.4, z, 0.16, 0.53, 0.32, gray)
        }
      }
      for (const x of [0.14, 2 * w - 0.14]) {
        b(x, 0.018, h, 0.072, 0.026, 2 * h, gold)
        for (let z = 0.5; z < 2 * h; z++) {
          b(x, -0.34, z, 0.39, 0.53, 0.14, gray)
          if (z < 2 * h - 4) {
            b(x, 0.41, z, 0.055, 0.82, 0.055, gold)
            for (const height of [0.4, 0.82]) b(x, height, z, 0.048, 0.05, 1.04, gold)
          }
        }
      }
    } else if (mode === 'floor') {
      for (let i = 0; i <= w; i++) b(i * 2, 0, h, 0.035, 0.025, h * 2, pale)
      for (let i = 0; i <= h; i++) b(w, 0, i * 2, w * 2, 0.025, 0.035, pale)
    }
  }
  p.set()
  if (show('lower')) {
    for (const x of [-7, 1, 7]) {
      b(x, -3.92, 0, 0.87, 0.68, 9, gray)
      for (const z of [-4, 4]) {
        c(x, -2.36, z, 1.74, 3.84, gray)
        for (const y of [-0.8, -2, -3.72]) c(x, y, z, 1.98, 0.34, ink)
        c(x, -1.5, z, 1.78, 0.58, red)
      }
      for (const s of [-1, 1]) r([x, -0.66, 0], [x, -3.95, s * 4], 0.29, gray)
    }
    for (const z of [-4, 4])
      for (const [x, end] of [
        [-7, 1],
        [1, 7],
      ])
        for (const t of [x, end]) r([t, -3.98, z], [(x + end) / 2, -0.65, z], 0.24, gray)
  }
  if (show('deck')) {
    for (const x of [-9, -1])
      for (const z of [-6, -2]) {
        b(x, 1.45, z, 0.46, 2.9, 0.46, gray)
        b(x, 0.19, z, 0.78, 0.38, 0.78, ink)
        r([x, 1.31, z], [x + (x === -9 ? 1.53 : -1.53), 2.78, z], 0.22, gray)
      }
    for (let i = 0; i < 12; i++) b(-8.8 + 1.6 * i, 0.03, 0.36, 0.94, 0.025, 0.103, pale)
    for (let i = 0; i < 7; i++) b(1.7, 0.03, 1.12 + 0.83 * i, 0.108, 0.025, 0.51, gold)
    for (const x of [-9.66, 9.66]) {
      c(x, 1.05, 6.71, 0.108, 2.1, ink)
      c(x, 2.18, 6.71, 0.245, 0.23, red)
    }
  }
  const ranges: { start: number; end: number; unit: Unit }[] = []
  for (const u of base.units)
    if (show(u.floor)) {
      const start = p.triangles
      p.set(...center(u), u.turn)
      moduleShape(p, u.kind, u.kind === 'home' && u.floor === 'deck' ? 1 : u.x)
      ranges.push({ start, end: p.triangles, unit: u })
    }
  if (mode === 'iso') {
    for (const [x, z] of [
      [-14, 1],
      [15, 4],
      [-7, -13],
      [5, 13],
    ]) {
      p.set(x, -2.22, z)
      for (const [y, d, h, col] of [
        [0, 1.12, 0.35, red],
        [0.35, 0.55, 0.55, pale],
        [0.86, 0.32, 0.62, red],
        [1.25, 0.18, 0.18, gold],
      ])
        c(0, y, 0, d, h, col)
    }
  }
  return { geometry: p.geometry(), ranges }
}
