export const gate = { x: 4, depth: 14, radius: 2.5 }
export const maxDepth = 26
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b))
export class Dive {
  x = -8
  depth = 3
  oxygen = 100
  facing = 1
  get distance() {
    return Math.hypot(this.x - gate.x, this.depth - gate.depth)
  }
  get near() {
    return this.distance <= gate.radius
  }
  get zone() {
    return this.depth < 8 ? '浅水区' : this.depth < 19 ? '楼群区' : '深水区'
  }
  // 侧视平面以米计，斜向速度归一化。耗尽时返回平台，不引入死亡惩罚。
  step(seconds: number, dx: number, dy: number) {
    const s = (seconds * 6) / Math.max(1, Math.hypot(dx, dy))
    this.x = clamp(this.x + dx * s, -17, 17)
    this.depth = clamp(this.depth + dy * s, 0, maxDepth)
    if (dx) this.facing = Math.sign(dx)
    this.oxygen = clamp(
      this.oxygen + seconds * (this.depth <= 0.2 ? 16 : -(0.65 + this.depth * 0.043)),
      0,
      100,
    )
    return this.oxygen === 0
  }
}

export const rooms = ['入口大厅', '值班室', '设备间', '检修间', '控制室']
export const doors = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
]
export class Interior {
  current = 0
  visited = new Set([0])
  opened = new Set<number>()
  get exit() {
    return this.current === 0
  }
  neighbor(index: number) {
    const link = doors[index]
    return link?.includes(this.current) ? link.find((n) => n !== this.current) : undefined
  }
  cross(index: number) {
    const to = this.neighbor(index)
    if (to === undefined) return false
    this.opened.add(index)
    this.visited.add(to)
    this.current = to
    return true
  }
}
