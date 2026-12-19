import * as T from 'three'
import { Parts } from './geometry.ts'
import type { Region } from '../core/regions.ts'

type Point = [number, number, number]

const abyss = 0x142d3d,
  shadow = 0x203d46,
  slate = 0x35565d,
  steel = 0x507575,
  edge = 0x70938c,
  rust = 0x825846,
  oxidized = 0xb47e51,
  silt = 0x2d4141

function industrialBackground(p: Parts) {
  const { box, beam, cyl } = p
  // Broken distillation towers and trestles in the far water, not another city skyline.
  for (const [x, z, h, width] of [
    [-59, -27, 22, 3.4],
    [-48, -25, 28, 2.8],
    [-14, -27, 19, 3.9],
    [10, -24, 27, 3.3],
    [21, -26, 20, 4.2],
    [49, -24, 25, 3.1],
    [64, -26, 31, 2.6],
  ]) {
    box(x, 0.45, z, width + 2, 0.9, 5.2, shadow)
    cyl(x, h / 2 + 0.75, z, width, h, shadow)
    cyl(x, h + 0.84, z, width * 1.12, 0.37, slate)
    for (let y = 4; y < h; y += 5.1) {
      cyl(x, y, z, width + 0.45, 0.28, slate)
      beam([x + width * 0.51, y, z], [x + width * 0.8, y + 2.5, z], 0.23, slate)
    }
    const arm: Point = [x + width * 1.25, h * 0.64, z + 0.7]
    beam([x, h * 0.72, z], arm, 0.51, slate)
    beam(arm, [arm[0] + 3.4, arm[1], arm[2]], 0.51, slate)
  }
  for (const x of [-69, -54, -33, -15, 3, 15, 29, 46, 64]) {
    box(x, 5.3, -18, 1.08, 10.6, 2.4, abyss)
    beam([x - 3.7, 1.05, -18], [x, 9.65, -18], 0.51, shadow)
    beam([x + 3.7, 1.05, -18], [x, 9.65, -18], 0.51, shadow)
  }
  for (const y of [9.3, 11]) box(-2, y, -18, 142, 0.52, 1.05, slate)
  box(-2, 10.1, -18, 144, 0.34, 2.4, shadow)
}

function gantry(p: Parts, left: number, right: number, height: number, z: number) {
  const { box, beam } = p
  for (const x of [left, right]) {
    box(x, 0.6, z, 5.4, 1.2, 5.4, shadow)
    box(x, 1.37, z, 4.2, 0.38, 4.5, steel)
    box(x, 2.05, z + 0.1, 3.3, 1.4, 3.65, slate)
    const half = 1.05
    for (const rail of [-half, half]) {
      box(x + rail, height * 0.52, z, 0.48, height * 0.96, 0.66, steel)
      box(x + rail, height * 0.52, z - 1.5, 0.33, height * 0.96, 0.44, shadow)
    }
    for (let lower = 2.4; lower + 3 < height - 1; lower += 3.08) {
      const upper = lower + 2.92
      const front = z + 0.27
      beam([x - half, lower, front], [x + half, upper, front], 0.26, rust)
      beam([x + half, lower, front], [x - half, upper, front], 0.22, slate)
      box(x, lower, front, 2.24, 0.2, 0.39, edge)
    }
    for (let y = height * 0.56; y < height - 1; y += 2.1) {
      box(x + 1.85, y, z + 0.2, 0.48, 0.105, 0.17, rust)
    }
    for (const dx of [1.61, 2.09]) {
      beam([x + dx, height * 0.53, z + 0.2], [x + dx, height - 0.8, z + 0.2], 0.095, edge)
    }
  }
  const min = left - 2.7, max = right + 4.6, mid = (min + max) / 2
  box(mid, height, z, max - min, 0.43, 1.8, steel)
  box(mid, height - 2.4, z, max - min, 0.46, 1.45, rust)
  for (let x = min; x + 2.8 <= max; x += 2.8) {
    beam([x, height - 2.37, z + 0.55], [x + 2.8, height - 0.09, z + 0.55], 0.29, oxidized)
    beam([x + 2.8, height - 2.37, z + 0.55], [x + 2.8, height - 0.09, z + 0.55], 0.18, steel)
    box(x + 0.4, height + 0.22, z + 0.7, 0.5, 0.14, 0.22, edge)
  }
  const carriage = left * 0.48 + right * 0.52
  box(carriage, height - 2.84, z + 0.43, 3.15, 0.85, 1.4, rust)
  box(carriage, height - 4.38, z + 0.58, 1.65, 1.45, 1.1, slate)
  box(carriage + 0.1, height - 4.17, z + 1.15, 1.1, 0.57, 0.038, 0x203b45)
  beam([carriage + 1.2, height - 3.35, z], [carriage + 1.45, height - 14, z + 0.2], 0.12, abyss)
  beam([carriage + 1.45, height - 14, z + 0.2], [carriage + 2.14, height - 14.7, z + 0.2], 0.15, oxidized)
  beam([carriage + 2.14, height - 14.7, z + 0.2], [carriage + 2.62, height - 14.0, z + 0.2], 0.15, oxidized)
}

function tank(p: Parts, x: number, z: number, diameter: number, height: number) {
  const { box, cyl, beam } = p
  box(x, 0.75, z, diameter + 2.3, 1.5, diameter + 1.4, shadow)
  cyl(x, height / 2 + 1.5, z, diameter, height, slate)
  cyl(x, height + 1.58, z, diameter + 0.42, 0.47, edge)
  cyl(x, height + 1.97, z, diameter * 0.73, 0.38, steel)
  cyl(x + 0.32, height + 2.3, z, 0.75, 0.49, rust)
  for (const f of [0.16, 0.44, 0.74]) {
    cyl(x, height * f + 1.5, z, diameter + 0.24, 0.21, steel)
  }
  for (const side of [-1, 1]) {
    const rail = x + side * 0.39 + diameter * 0.34
    beam([rail, 1.62, z + diameter * 0.46], [rail, height + 1.72, z + diameter * 0.46], 0.105, oxidized)
  }
  for (let y = 2; y < height + 1.5; y += 0.52) {
    box(x + diameter * 0.34, y, z + diameter * 0.46, 0.78, 0.095, 0.16, steel)
  }
  box(x - diameter * 0.08, height * 0.57, z + diameter / 2, 1.45, 0.6, 0.041, oxidized)
  box(x - diameter * 0.08, height * 0.57, z + diameter / 2 + 0.035, 0.67, 0.12, 0.035, shadow)
}

function pipeline(p: Parts, from: number, to: number, z: number, y: number) {
  const { box, beam } = p
  const end = to - 4.8
  beam([from, y, z], [end, y, z], 0.77, steel)
  beam([from, y + 0.26, z + 0.36], [end, y + 0.26, z + 0.36], 0.09, edge)
  beam([end, y, z], [end + 1.6, y - 1.55, z], 0.77, rust)
  beam([end + 1.6, y - 1.55, z], [to, y - 1.55, z], 0.77, steel)
  beam([to, y - 1.55, z], [to, 0.85, z], 0.75, slate)
  for (let x = from + 1; x < end; x += 4.2) {
    box(x, y, z, 0.24, 0.97, 0.98, rust)
  }
  for (let x = from + 2.6; x < end; x += 7.75) {
    box(x, 0.31, z, 2.18, 0.62, 2.05, shadow)
    box(x, (y - 0.28) / 2, z - 0.08, 0.53, y - 0.28, 0.84, slate)
    beam([x - 1.08, 0.65, z + 0.4], [x, y - 1.05, z + 0.4], 0.25, shadow)
  }
}

function powerCabinet(p: Parts, heightAboveBed: number) {
  const { box, beam, cyl } = p
  // The facility anchor is the same one used for Interaction. Heights here
  // are relative to the shared seabed, not a second hard-coded world position.
  const x = 0, y = 0, z = 2.15, deck = -1.76, bed = -heightAboveBed
  for (const sign of [-1, 1]) {
    const leg = x + sign * 2.07
    box(leg, bed + 0.36, z - 0.2, 1.58, 0.72, 2.23, shadow)
    box(leg, (bed + deck) / 2, z - 0.2, 0.61, deck - bed, 1.05, steel)
    beam([leg, bed + 0.68, z], [x - sign * 2.07, deck - 0.35, z], 0.28, rust)
  }
  box(x, deck - 0.18, z, 6.48, 0.36, 2.97, steel)
  for (let i = -3; i <= 3; i++) {
    box(x + i * 0.87, deck + 0.055, z + 1.35, 0.63, 0.085, 0.24, i % 2 ? shadow : oxidized)
  }
  box(x, y - 0.05, z, 2.58, 3.09, 1.17, 0x537b78)
  box(x, y + 1.59, z, 2.71, 0.22, 1.33, edge)
  box(x, y - 0.05, z + 0.621, 2.28, 2.8, 0.14, 0x2e5559)
  box(x - 0.02, y, z + 0.705, 0.065, 2.34, 0.045, rust)
  box(x + 0.43, y + 0.66, z + 0.711, 0.75, 0.36, 0.06, 0x142e3e)
  box(x + 0.39, y + 0.66, z + 0.749, 0.47, 0.10, 0.024, 0x9ddac7)
  box(x - 0.63, y + 0.52, z + 0.752, 0.29, 0.24, 0.063, 0xdfac59)
  for (const yy of [-0.37, -0.56, -0.74])
    box(x + 0.57, y + yy, z + 0.714, 0.59, 0.085, 0.073, shadow)
  cyl(x - 0.66, y - 0.23, z + 0.689, 0.22, 0.11, oxidized, Math.PI / 2)
  const spool: Point = [x - 2.47, y - 0.9, z - 0.23]
  beam([x - 0.69, y - 1.49, z], [x - 1.77, y - 1.60, z], 0.14, abyss)
  beam([x - 1.77, y - 1.60, z], spool, 0.14, abyss)
  cyl(...spool, 0.48, 1.29, rust)
}

export function addIndustry(scene: T.Scene, region: Region): void {
  const bedDepth = region.seabedDepth
  const site = new T.Group()
  site.name = 'deep-industrial-zone'
  site.position.y = -bedDepth
  const far = new Parts()
  industrialBackground(far)
  const farMesh = new T.Mesh(far.geometry(), new T.MeshLambertMaterial({ vertexColors: true }))
  farMesh.name = 'drowned-distillery-silhouettes'
  site.add(farMesh)

  const p = new Parts()
  gantry(p, -27, 3, 33.6, -7)
  for (const [x, z, diameter, height] of [
    [-47, -4, 7.5, 12.5],
    [-37, -7, 4.9, 15.8],
    [14, -6, 8.5, 16.3],
    [25, -3, 7.1, 12.1],
    [37, -7, 9.1, 21.5],
    [53, -5, 6.4, 13.8],
  ]) tank(p, x, z, diameter, height)
  pipeline(p, -73, -17, -1.5, 6.3)
  pipeline(p, 7.5, 71, -0.5, 5.4)
  pipeline(p, -69, 67, -10, 7.3)
  for (const facility of region.sites) {
    if (facility.kind !== 'cache') continue
    const cabinet = new Parts()
    const heightAboveBed = bedDepth - facility.depth
    powerCabinet(cabinet, heightAboveBed)
    const mesh = new T.Mesh(cabinet.geometry(), new T.MeshLambertMaterial({ vertexColors: true }))
    mesh.name = `industrial-facility:${facility.id}`
    mesh.position.set(facility.x, heightAboveBed, 0)
    site.add(mesh)
  }

  // A wrecked jib beyond the tank farm points into the intervening water.
  const { box, beam } = p
  box(48, 0.49, -13, 7.8, 0.98, 4.88, shadow)
  box(48, 9.4, -13, 2.1, 17.7, 3.0, slate)
  beam([48, 18.5, -13], [66, 27.8, -13], 0.63, rust)
  beam([48, 21.7, -13], [66, 27.8, -13], 0.25, oxidized)
  for (let x = 50; x < 63; x += 3.1) {
    beam([x, 18.5 + (x - 48) * 0.5167, -13],
      [x + 1, 21.7 + (x - 47) * 0.339, -13], 0.23, steel)
  }
  beam([66, 27.8, -13], [67.5, 15.5, -12], 0.12, abyss)
  let seed = 6031
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 65; i++) {
    const x = rand() * 154 - 77, z = rand() * 12 - 5
    const h = 0.16 + rand() * 0.8
    box(x, h * 0.5, z, 0.33 + rand() * 2.4, h, 0.27 + rand() * 1.51,
      rand() < 0.3 ? rust : silt, 0, (rand() - 0.5) * 0.27)
  }
  const stations = new T.Mesh(p.geometry(), new T.MeshLambertMaterial({ vertexColors: true }))
  stations.name = 'cranes-tanks-pipes-and-substation'
  site.add(stations)

  const bed = new T.Mesh(new T.BoxGeometry(186, 3.2, 55), new T.MeshLambertMaterial({ color: silt }))
  // y=0 in the translated site's coordinates is the exact shared seabed.
  bed.name = 'industrial-seabed'
  bed.position.set(0, -1.6, -11)
  site.add(bed)
  scene.add(site)
}
