import * as T from 'three'
import { sea } from './sea.ts'
import { center, platform, type Mode } from './platform.ts'
import { size, floors, type Unit, type Floor, type Base } from '../core/base.ts'
export const canvas = document.querySelector('canvas')!
const engine = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
engine.shadowMap.enabled = true
engine.shadowMap.type = T.PCFShadowMap
engine.shadowMap.autoUpdate = false
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 250)
const light = new T.DirectionalLight(0xfff3dc, 2.15)
light.position.set(-14, 26, 13)
Object.assign(light.shadow.camera, { left: -21, right: 21, bottom: -18, top: 18, near: 1, far: 75 })
light.shadow.mapSize.set(1536, 1536)
light.shadow.normalBias = 0.034
light.shadow.bias = -0.00017
light.castShadow = true
const mesh = new T.Mesh(
  new T.BufferGeometry(),
  new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
)
mesh.castShadow = mesh.receiveShadow = true
const ocean = sea()
const pointer = new T.Mesh(
  new T.BoxGeometry(),
  new T.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthTest: false }),
)
pointer.renderOrder = 5
pointer.visible = false
scene.add(light, new T.HemisphereLight(0xe6f6ff, 0x9bbdda, 1.78), mesh, ocean, pointer)
export function resize() {
  engine.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  engine.setSize(innerWidth, innerHeight, false)
}
let ranges: ReturnType<typeof platform>['ranges'] = []
export function refresh(base: Base, mode: Mode, floor: Floor) {
  mesh.geometry.dispose()
  const model = platform(base, mode, floor)
  mesh.geometry = model.geometry
  ranges = model.ranges
  ocean.visible = mode !== 'section'
  ocean.material.uniforms.foam.value = mode === 'iso' ? 1 : 0
  ocean.position.y = mode === 'floor' && floor === 'lower' ? -6 : -2.22
  engine.shadowMap.needsUpdate = true
}
let fittedViewport = { width: 0, height: 0 }
export function fit(mode: Mode, floor: Floor, workArea?: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) {
  const side = mode === 'section',
    top = mode === 'floor' && floor === 'upper'
  const focus = top
    ? new T.Vector3(-5, 3.3, -4)
    : new T.Vector3(0.4, side ? 1.4 : mode === 'iso' ? 1.95 : floor === 'lower' ? -5.5 : -0.45, -0.3)
  const ratio = innerWidth / innerHeight
  const small = innerHeight < 540
  const span = Math.max(
    side ? 33 : top ? 17 : 36,
    (side ? 18 : top ? 17.5 : mode === 'iso' ? 30.3 : 31) * ratio * (small ? 1.13 : 1),
  )
  const waterline = (0.5 + ((focus.y + 2.22) * ratio) / span) * 100
  document.body.style.setProperty('--sea', waterline + '%')
  camera.left = -span / 2
  camera.right = span / 2
  camera.top = span / ratio / 2
  camera.bottom = -camera.top
  camera.position
    .copy(focus)
    .add(
      side
        ? new T.Vector3(0, 0, 55)
        : mode === 'floor'
          ? new T.Vector3(24, 59, 36)
          : new T.Vector3(32, 32, 32),
    )
  camera.lookAt(focus)
  camera.updateMatrixWorld()
  if (mode === 'floor' && workArea) fitFloor(floor, workArea)
  camera.updateProjectionMatrix()
  fittedViewport = { width: innerWidth, height: innerHeight }
}

// Fit the grid plane into the clear HUD region, not the canvas bounds.
// Asymmetric frustum preserves the current view direction and keeps the
// renderer and raycaster on the same full-viewport coordinates.
function fitFloor(floor: Floor, area: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) {
  const points = floorCorners(floor).map(point => point.applyMatrix4(camera.matrixWorldInverse))
  const [x0, x1] = extent(points.map(p => p.x))
  const [y0, y1] = extent(points.map(p => p.y))
  const unitsPerPixel = Math.max(
    (x1 - x0) / Math.max(1, area.right - area.left),
    (y1 - y0) / Math.max(1, area.bottom - area.top),
    1 / (innerHeight * 0.053),
  )
  const left = (x1 + x0) / 2 - (area.left + area.right) / 2 * unitsPerPixel
  const top = (y1 + y0) / 2 + (area.top + area.bottom) / 2 * unitsPerPixel
  camera.left = left
  camera.right = left + innerWidth * unitsPerPixel
  camera.top = top
  camera.bottom = top - innerHeight * unitsPerPixel
}

const extent = (values: number[]) => [Math.min(...values), Math.max(...values)]
function floorCorners(floor: Floor) {
  const { w, h, y } = floors[floor]
  return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, z]) =>
    new T.Vector3(x * 2 - 10, y, z * 2 - 7))
}
export function floorProjection(floor: Floor) {
  const project = (p: T.Vector3) => {
    const ndc = p.project(camera)
    return { x: (ndc.x + 1) * innerWidth / 2, y: (1 - ndc.y) * innerHeight / 2 }
  }
  const { w, h, y } = floors[floor]
  return {
    viewport: { ...fittedViewport },
    corners: floorCorners(floor).map(project),
    cells: Array.from({ length: w * h }, (_, i) => {
      const cellX = i % w, cellZ = Math.floor(i / w)
      return { cellX, cellZ, ...project(new T.Vector3(2 * cellX - 9, y, 2 * cellZ - 6)) }
    }),
  }
}
export function drawBase(t: number, position: { east: number; north: number }) {
  ocean.material.uniforms.time.value = t
  ocean.material.uniforms.currentOffset.value.set(position.east, -position.north)
  engine.render(scene, camera)
}
const ray = new T.Raycaster()
// 合批后仍按三角形区间拾取建筑，让拆除工具能点中屋顶和侧壁。
export function pickUnit(x: number, y: number) {
  ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
  const face = ray.intersectObject(mesh, false)[0]?.faceIndex
  if (face == null) return
  return ranges.find((r) => face >= r.start && face < r.end)?.unit
}
export function cell(x: number, y: number, floor: Floor) {
  ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
  const hit = ray.ray.intersectPlane(
    new T.Plane(new T.Vector3(0, 1, 0), -floors[floor].y),
    new T.Vector3(),
  )
  if (!hit) return
  const i = Math.floor((hit.x + 10) / 2),
    j = Math.floor((hit.z + 7) / 2)
  if (i >= 0 && i < floors[floor].w && j >= 0 && j < floors[floor].h) return { x: i, z: j }
}
export function highlight(u?: Unit, valid = true) {
  pointer.visible = !!u
  if (!u) return
  const [x, y, z] = center(u),
    [w, h] = size(u)
  pointer.position.set(x, y + 0.1, z)
  pointer.scale.set(2 * w - 0.066, 0.12, 2 * h - 0.066)
  pointer.material.color.setHex(valid ? 0x44ffb6 : 0xff462a)
}
export function renderCity(city: T.Scene, cam: T.Camera) {
  engine.render(city, cam)
}
