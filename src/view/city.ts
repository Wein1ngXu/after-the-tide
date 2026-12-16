import * as T from 'three'
import { Parts } from './geometry.ts'
import { gate, type Dive } from '../core/explore.ts'
import { renderCity } from './world.ts'

function blocks() {
  const p = new Parts(),
    { box: b, beam: r, cyl: c } = p
  const dark = 0x0b3349,
    steel = 0x30657a,
    blue = 0x193f57
  let seed = 871
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // 多排建筑在纵深上错开，利用相机距离雾区分剪影。
  function tower(x: number, d: number, z: number, w: number, col: number) {
    b(x, -(32 + d) / 2, z, w, 32 - d, 4, col)
    b(x - 0.12 * w, -d - 0.04, z, w * 0.55, 1.46, 2, col)
    b(x, -d, z, w + 0.38, 0.37, 4.3, steel)
    b(x + w * 0.23, -d + 0.83, z, 0.105, 2.15, 0.15, dark)
    for (let y = d + 1; y < 31; y += 1.48) {
      for (let i = 0.71; i < w - 0.35; i += 1.03)
        b(x + i - w / 2, -y, z + 2.01, 0.68, 0.81, 0.05, rand() < 0.09 ? 0x387988 : dark)
    }
    for (const s of [-1, 1])
      b(x + s * (w * 0.5 - 0.14), -(32 + d) / 2, z + 2.12, 0.25, 32 - d, 0.23, steel)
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
  const { x, depth } = gate
  b(x, -depth, -1.6, 5.8, 4.5, 0.74, blue)
  b(x, -depth, -1, 2.8, 3.8, 0.5, dark)
  for (const s of [-1, 1]) b(x + s * 1.25, -depth, -0.67, 0.115, 3.64, 0.1, 0xffbc4a)
  b(x, -depth + 1.78, -0.67, 2.6, 0.12, 0.1, 0xffbc4a)
  b(x, -depth - 1.89, -0.52, 6.2, 0.34, 2, steel)
  // 高架桥、道路和管线
  for (let i = -50; i < 50; i += 10) {
    b(i, -20.85, 0, 10, 0.7, 1.5, blue)
    b(i, -20.39, 0, 10, 0.16, 1.62, steel)
    b(i, -25.4, 0, 0.75, 9, 1.36, dark)
    for (const s of [-1, 1]) {
      r([i, -24, 0], [i + 3 * s, -21, 0], 0.41, blue)
      if (i <= 0) r([i, -16.8, 0.3], [i + s * 4.95, -20.45, 0.3], 0.11, steel)
    }
    if (i <= 0) b(i, -19, 0.3, 0.32, 5, 0.42, steel)
    for (let j = 0; j < 10; j++) b(i + j, -20, 0, 0.082, 0.77, 0.096, steel)
    b(i, -19.59, 0, 10, 0.088, 0.096, steel)
    b(i, -27.4, 1, 10, 1.1, 3, steel)
    b(i, -27.4, 2.51, 10, 0.92, 0.04, dark)
    for (let j = 0; j < 5; j++) b(i + j * 2, -27.4, 2.56, 1, 0.12, 0.08, 0x91b8ad)
  }
  for (const i of [9, 12, 15, -11, -8]) {
    c(i, -25.4, 2, 2.29, 4, blue)
    c(i, -23.45, 2, 2.4, 0.28, steel)
    b(i, -22.87, 2, 0.35, 1.25, 0.32, steel)
  }
  for (let i = 0; i < 115; i++)
    b(rand() * 80 - 40, -30.7, 3, 3, 2 + rand() * 3, 1, dark, 0, rand() - 0.5)
  return p.geometry()
}
export function createCity() {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-30, 30, 6, -30, 0.1, 120)
  camera.position.set(0, 0, 40)
  scene.fog = new T.Fog(0x138096, 37, 78)
  scene.add(new T.Mesh(blocks(), new T.MeshLambertMaterial({ vertexColors: true })))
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
    points.push(Math.random() * 90 - 45, Math.random() * 32 - 32, Math.random() * 3)
  dustGeo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const dust = new T.Points(
    dustGeo,
    new T.PointsMaterial({ color: 0xc4ffff, transparent: true, opacity: 0.54, size: 2 }),
  )
  scene.add(dust)
  function layout() {
    const half = Math.max((innerWidth / innerHeight) * 18, 19)
    camera.left = -half
    camera.right = half
    camera.updateProjectionMatrix()
    document.body.style.setProperty('--gateX', 50 + (gate.x / half) * 50 + '%')
    document.body.style.setProperty('--gateY', ((gate.depth + 6) / 36) * 100 + '%')
  }
  function draw(d: Dive, t: number) {
    diver.position.set(d.x, -d.depth, 6)
    diver.rotation.y = d.facing === 1 ? 0 : Math.PI
    dust.position.y = Math.sin(t * 0.25) * 1.3
    dust.position.x = Math.sin(t * 0.15) * 1.8
    renderCity(scene, camera)
  }
  return { layout, draw }
}
