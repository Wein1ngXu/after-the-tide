import * as T from 'three'

// 所有模块复用基础体。仅在场景或建造数据变化时合并为带顶点色的一份几何。
const cube = new T.BoxGeometry(),
  drum = new T.CylinderGeometry(0.5, 0.5, 1, 12, 1, false)
const up = new T.Vector3(0, 1, 0)
type Point = [number, number, number]
export class Parts {
  private positions: number[] = []
  private indices: number[] = []
  private colors: number[] = []
  private origin = new T.Matrix4()
  set(x = 0, y = 0, z = 0, turn = 0) {
    this.origin.makeRotationY((-turn * Math.PI) / 2).setPosition(x, y, z)
  }
  private add(g: T.BufferGeometry, p: Point, s: Point, c: number, q = new T.Quaternion()) {
    const m = new T.Matrix4()
      .compose(new T.Vector3(...p), q, new T.Vector3(...s))
      .premultiply(this.origin)
    const col = new T.Color(c),
      v = new T.Vector3(),
      start = this.positions.length / 3
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m)
      this.positions.push(v.x, v.y, v.z)
      this.colors.push(col.r, col.g, col.b)
    }
    for (const i of g.index!.array) this.indices.push(i + start)
  }
  box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, rx = 0, rz = 0) =>
    this.add(cube, [x, y, z], [w, h, d], c, new T.Quaternion().setFromEuler(new T.Euler(rx, 0, rz)))
  cyl = (x: number, y: number, z: number, diameter: number, h: number, c: number, rx = 0) =>
    this.add(
      drum,
      [x, y, z],
      [diameter, h, diameter],
      c,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), rx),
    )
  beam = (a: Point, b: Point, t: number, c: number) => {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a))
    this.add(
      cube,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [t, v.length(), t],
      c,
      new T.Quaternion().setFromUnitVectors(up, v.normalize()),
    )
  }
  get triangles() {
    return this.indices.length / 3
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}
