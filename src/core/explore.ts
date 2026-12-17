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

export const rooms = [
  '入口大厅',
  '值班室',
  '设备间',
  '检修间',
  '控制室',
  '一楼楼梯间',
  '二楼楼梯间',
]
export const doors = [
  [0, 1],
  [0, 5],
  [1, 3],
  [6, 2],
  [2, 4],
] as const
export const peekableDoors = new Set<number>([0, 1, 3])
export const stairs = [5, 6] as const

export function floorOf(room: number): 1 | 2 {
  if (!Number.isInteger(room) || room < 0 || room >= rooms.length) {
    throw new RangeError('Unknown pump station room')
  }
  return room === 2 || room === 4 || room === stairs[1] ? 2 : 1
}

export class Interior {
  current = 0
  visited = new Set([0])
  opened = new Set<number>()
  peeking: number | undefined
  motion: { from: number; to: number } | undefined

  get exit() {
    return this.current === 0
  }

  neighbor(index: number) {
    const link = doors[index]
    if (link?.[0] === this.current) return link[1]
    if (link?.[1] === this.current) return link[0]
    return undefined
  }

  canPeek(index: number) {
    const to = this.neighbor(index)
    return (
      !this.motion &&
      peekableDoors.has(index) &&
      !this.opened.has(index) &&
      to !== undefined &&
      !this.visited.has(to)
    )
  }

  peek(index: number) {
    if (this.peeking !== undefined || !this.canPeek(index)) return false
    this.peeking = index
    return true
  }

  clearPeek() {
    this.peeking = undefined
  }

  cross(index: number) {
    const to = this.neighbor(index)
    if (this.motion || to === undefined) return false
    this.clearPeek()
    this.opened.add(index)
    this.visited.add(to)
    this.current = to
    return true
  }

  beginStairs() {
    const [lower, upper] = stairs
    if (this.motion || (this.current !== lower && this.current !== upper)) return false
    this.clearPeek()
    this.motion = { from: this.current, to: this.current === lower ? upper : lower }
    return true
  }

  finishStairs() {
    if (!this.motion) return false
    this.current = this.motion.to
    this.visited.add(this.current)
    this.motion = undefined
    return true
  }
}
