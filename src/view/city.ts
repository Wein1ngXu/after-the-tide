import * as T from 'three'
import { Parts } from './geometry.ts'
import type { Dive } from '../core/explore.ts'
import { diveMarkerSite, type Region } from '../core/regions.ts'
import { addIndustry } from './industry.ts'
import { depthPercent, skyMeters, viewMeters, viewShift } from './dive-projection.ts'
import { renderCity } from './world.ts'

function blocks(region: Region) {
  const p = new Parts(),
    { box: b, beam: r, cyl: c } = p
  const dark = 0x0b3349,
    steel = 0x30657a,
    blue = 0x193f57
  const bed = region.seabedDepth
  let seed = 871
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // 多排建筑在纵深上错开，利用相机距离雾区分剪影。
  function tower(x: number, d: number, z: number, w: number, col: number) {
    b(x, -(bed + d) / 2, z, w, bed - d, 4, col)
    b(x - 0.12 * w, -d - 0.04, z, w * 0.55, 1.46, 2, col)
    b(x, -d, z, w + 0.38, 0.37, 4.3, steel)
    b(x + w * 0.23, -d + 0.83, z, 0.105, 2.15, 0.15, dark)
    for (let y = d + 1; y < bed - 0.8; y += 1.48) {
      for (let i = 0.71; i < w - 0.35; i += 1.03)
        b(x + i - w / 2, -y, z + 2.01, 0.68, 0.81, 0.05, rand() < 0.09 ? 0x387988 : dark)
    }
    for (const s of [-1, 1])
      b(x + s * (w * 0.5 - 0.14), -(bed + d) / 2, z + 2.12, 0.25, bed - d, 0.23, steel)
  }
  for (let x = -54; x < 55; x += 5) tower(x, 3 + rand() * 13, -21 - rand() * 14, 4 + rand() * 3, blue)
  for (let x = -50; x < 50; x += 8) tower(x, 5 + rand() * 12, -11, 4 + rand() * 3, steel)
  for (const [x, d, w] of [
    [-32, 6, 7],
    [-23, 13, 6],
    [-14, 5, 6],
    [-7, 18, 5],
    [4, 9, 7],
    [13, 15, 6],
    [20, 4, 5],
    [27, 12, 5],
    [36, 9, 8],
  ])
    tower(x, d, -4, w, 0x285369)
  // 中央泵站的气闸与交互坐标一致。
  const { x, depth } = region.sites[0]
  b(x, -depth, -1.6, 5.8, 4.5, 0.74, blue)
  b(x, -depth, -1, 2.8, 3.8, 0.5, dark)
  for (const s of [-1, 1]) b(x + s * 1.25, -depth, -0.67, 0.115, 3.64, 0.1, 0xffbc4a)
  b(x, -depth + 1.78, -0.67, 2.6, 0.12, 0.1, 0xffbc4a)
  b(x, -depth - 1.89, -0.52, 6.2, 0.34, 2, steel)
  // 高架桥、道路和管线
  for (let i = -50; i < 50; i += 10) {
    b(i, -20.85, 0, 10, 0.7, 1.5, blue)
    b(i, -20.39, 0, 10, 0.16, 1.62, steel)
    b(i, -23.5, 0, 0.75, 5, 1.36, dark)
    for (const s of [-1, 1]) {
      r([i, -24, 0], [i + 3 * s, -21, 0], 0.41, blue)
      if (i <= 0) r([i, -16.8, 0.3], [i + s * 4.95, -20.45, 0.3], 0.11, steel)
    }
    if (i <= 0) b(i, -19, 0.3, 0.32, 5, 0.42, steel)
    for (let j = 0; j < 10; j++) b(i + j, -20, 0, 0.082, 0.77, 0.096, steel)
    b(i, -19.59, 0, 10, 0.088, 0.096, steel)
    b(i, -25.55, 1, 10, 1.1, 3, steel)
    b(i, -25.55, 2.51, 10, 0.92, 0.04, dark)
    for (let j = 0; j < 5; j++) b(i + j * 2, -25.55, 2.56, 1, 0.12, 0.08, 0x91b8ad)
  }
  for (const i of [9, 12, 15, -11, -8]) {
    c(i, -24, 2, 2.29, 4, blue)
    c(i, -22.05, 2, 2.4, 0.28, steel)
    b(i, -21.47, 2, 0.35, 1.25, 0.32, steel)
  }
  b(0, -bed - 0.5, -10, 130, 1, 60, dark)
  for (let i = 0; i < 48; i++) {
    const h = 0.16 + rand() * 0.38
    b(rand() * 80 - 40, -bed + h / 2, 3, 1.6, h, 1, dark, 0, rand() - 0.5)
  }
  return p.geometry()
}
function addShallowCaches(scene: T.Scene, region: Region) {
  for (const site of region.sites) {
    if (site.kind !== 'cache') continue
    // Local (0, 0) is the configured swim target; support and cable descend to the real bed.
    const parts = new Parts()
    const { box, beam, cyl } = parts
    const bed = site.depth - region.seabedDepth
    const steel = 0x597f7e, dark = 0x234d57, rust = 0x98755d, warning = 0xe3af59
    box(0, bed + 0.21, -1.15, 2.7, 0.42, 1.94, dark)
    beam([0, bed + 0.42, -1.15], [0, -0.84, -1.15], 0.35, steel)
    beam([-1.4, bed + 0.22, -1.12], [0, bed + 2.4, -1.15], 0.14, rust)
    beam([1.4, bed + 0.22, -1.12], [0, bed + 2.4, -1.15], 0.14, rust)
    beam([-2.1, -1.23, -1.1], [1.7, -1.23, -1.1], 0.27, steel)
    box(0, 0, -0.92, 2.02, 1.83, 1.17, steel)
    box(0, 0.99, -0.91, 2.2, 0.22, 1.24, rust)
    box(0, -0.03, -0.29, 1.74, 1.58, 0.1, dark)
    box(-0.22, 0.37, -0.229, 0.8, 0.36, 0.045, 0x0b333d)
    box(-0.24, 0.39, -0.198, 0.54, 0.08, 0.024, 0x89e2c2)
    for (const x of [-0.66, -0.38, -0.1]) box(x, -0.56, -0.223, 0.17, 0.18, 0.035, warning)
    cyl(0.62, -0.15, -0.235, 0.21, 0.09, warning, Math.PI / 2)
    beam([0.7, -0.94, -0.78], [1.45, -2.01, -1.17], 0.1, dark)
    beam([1.45, -2.01, -1.17], [0.42, -3.12, -1.14], 0.1, dark)
    beam([0.42, -3.12, -1.14], [0.38, bed + 0.22, -1.13], 0.09, dark)
    const cabinet = new T.Mesh(parts.geometry(), new T.MeshLambertMaterial({ vertexColors: true }))
    cabinet.name = `shallow-facility:${site.id}`
    cabinet.position.set(site.x, -site.depth, 3.25)
    scene.add(cabinet)
  }
}
export function createCity(region: Region) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-30, 30, skyMeters, skyMeters - viewMeters, 0.1, 120)
  camera.position.set(0, 0, 40)
  scene.fog = new T.Fog(0x138096, 37, 78)
  if (region.id === 'city') {
    scene.add(new T.Mesh(blocks(region), new T.MeshLambertMaterial({ vertexColors: true })))
    addShallowCaches(scene, region)
  } else addIndustry(scene, region)
  const fog = scene.fog
  const shallowColor = new T.Color(0x148696), deepColor = new T.Color(0x09213c)
  const light = new T.DirectionalLight(0xcafffa, 2.1)
  light.position.set(-5, 16, 8)
  scene.add(new T.AmbientLight(0x97e9ff, 1.35), light)
  const diver = new T.Group()
  const shell = new T.Mesh(
    new T.CapsuleGeometry(0.43, 0.98, 5, 10),
    new T.MeshBasicMaterial({ color: 0xffac31 }),
  )
  shell.rotation.z = Math.PI / 2
  const p = new Parts()
  p.box(0.55, 0.02, 0, 0.42, 0.57, 0.86, 0x123349)
  p.box(0.54, 0.095, 0.42, 0.34, 0.26, 0.07, 0x7dfaff)
  p.box(-0.18, 0.43, 0, 1, 0.25, 0.6, 0xb8dfeb)
  for (const i of [-1, 1]) p.box(-1, i * 0.19, 0, 0.66, 0.14, 0.22, 0xff9842, 0, -i * 0.31)
  diver.add(shell, new T.Mesh(p.geometry(), new T.MeshBasicMaterial({ vertexColors: true })))
  scene.add(diver)
  const dustGeo = new T.BufferGeometry(),
    points = []
  for (let i = 0; i < 500; i++)
    points.push(Math.random() * 90 - 45, -Math.random() * region.seabedDepth, Math.random() * 3)
  dustGeo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const dust = new T.Points(
    dustGeo,
    new T.PointsMaterial({ color: 0xc4ffff, transparent: true, opacity: 0.54, size: 2 }),
  )
  scene.add(dust)
  let half = 19
  function layout(d: Dive) {
    half = Math.max((innerWidth / innerHeight) * 18, 19)
    camera.left = -half
    camera.right = half
    camera.updateProjectionMatrix()
    align(d)
  }
  function align(d: Dive) {
    const shift = viewShift(d)
    camera.position.y = -shift
    document.body.style.setProperty('--diverX', 50 + (d.x / half) * 50 + '%')
    document.body.style.setProperty('--diverY', depthPercent(d.depth, shift) + '%')
    const site = diveMarkerSite(d.region, d.site, d.x, d.depth)
    if (site) {
      document.body.style.setProperty('--gateX', 50 + (site.x / half) * 50 + '%')
      document.body.style.setProperty('--gateY', depthPercent(site.depth, shift) + '%')
    }
    document.body.style.setProperty('--water-cut', Math.max(0, depthPercent(0, shift)) + '%')
    if (region.id === 'industry') {
      const deep = Math.min(1, shift / 22)
      fog.color.copy(shallowColor).lerp(deepColor, deep)
      fog.near = 34
      fog.far = 73 - deep * 20
      light.intensity = 1.8 - deep
    }
  }
  function draw(d: Dive, t: number) {
    align(d)
    diver.position.set(d.x, -d.depth, 6)
    diver.rotation.y = d.facing === 1 ? 0 : Math.PI
    dust.position.y = Math.sin(t * 0.25) * 1.3
    dust.position.x = Math.sin(t * 0.15) * 1.8
    renderCity(scene, camera)
  }
  return { layout, draw }
}
