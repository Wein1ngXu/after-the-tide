import type { Salvage } from './salvage.ts'

export const floors = {
  lower: { name: '浮筒层', code: 'B1', w: 10, h: 7, y: -4.6, limit: 28 },
  deck: { name: '主甲板', code: '01', w: 10, h: 7, y: 0, limit: 54 },
  upper: { name: '上层甲板', code: '02', w: 5, h: 3, y: 3.2, limit: 18 },
}
export type Floor = keyof typeof floors
// 单元尺寸与重量是灰模参数，所有坐标都从该层左后角开始。
export const catalog = {
  cargo: { name: '集装箱', w: 2, h: 1, cost: 6, load: 3 },
  solar: { name: '太阳能板', w: 2, h: 1, cost: 8, load: 2 },
  home: { name: '生活舱', w: 2, h: 2, cost: 12, load: 6 },
  plant: { name: '设备舱', w: 1, h: 1, cost: 5, load: 4 },
  sounder: { name: '测深仪', w: 1, h: 1, cost: 6, load: 2 },
  float: { name: '浮筒', w: 3, h: 1, cost: 10, load: 1 },
  post: { name: '支撑柱', w: 1, h: 1, cost: 4, load: 2 },
  beam: { name: '支撑梁', w: 2, h: 1, cost: 5, load: 2 },
  crane: { name: '吊车', w: 2, h: 2, cost: 0, load: 10 },
  stairs: { name: '楼梯', w: 1, h: 3, cost: 0, load: 2 },
  frame: { name: '固定结构', w: 1, h: 1, cost: 0, load: 0 },
}
export type Kind = keyof typeof catalog
export const options = (floor: Floor): Kind[] =>
  floor === 'lower' ? ['float', 'post', 'beam'] : floor === 'deck'
    ? ['cargo', 'solar', 'home', 'plant', 'sounder'] : ['cargo', 'solar', 'home', 'plant']
export const sounderParts = Object.freeze({ electronics: 1 })
export type Unit = { floor: Floor; kind: Kind; x: number; z: number; turn: number; locked?: boolean }
export function size({ kind, turn }: Unit) {
  const { w, h } = catalog[kind]
  return turn % 2 ? [h, w] : [w, h]
}
function overlaps(a: Unit, b: Unit) {
  const [w, h] = size(a),
    [W, H] = size(b)
  return a.floor === b.floor && a.x < b.x + W && b.x < a.x + w && a.z < b.z + H && b.z < a.z + h
}
// 后续可将此接口接到基地库存。仅在校验通过后提交一次扣款。
export interface Materials {
  steel: number
  spend(amount: number): boolean
  refund(amount: number): void
}
export class Stock implements Materials {
  steel = 80
  spend(n: number) {
    if (this.steel < n) return false
    this.steel -= n
    return true
  }
  refund(n: number) {
    this.steel += n
  }
}
export class Base {
  units: Unit[] = []
  stock: Materials
  private readonly recovered?: Pick<Salvage, 'stock' | 'spend' | 'refund'>
  constructor(stock: Materials = new Stock(), recovered?: Pick<Salvage, 'stock' | 'spend' | 'refund'>) {
    this.stock = stock
    this.recovered = recovered
    const add = (floor: Floor, kind: Kind, x: number, z: number, turn = 0, locked = false) =>
      this.units.push({ floor, kind, x, z, turn, locked })
    for (const z of [1, 5]) for (const x of [0, 3, 6]) add('lower', 'float', x, z, 0, true)
    for (const x of [1, 5, 8]) for (const z of [2, 3, 4]) add('lower', 'frame', x, z, 0, true)
    for (const x of [0, 4]) for (const z of [0, 2]) add('deck', 'frame', x, z, 0, true)
    add('deck', 'stairs', 4, 3, 0, true)
    add('deck', 'crane', 8, 0, 0, true)
    add('deck', 'home', 1, 0)
    add('deck', 'cargo', 0, 4, 1)
    add('deck', 'cargo', 1, 5)
    add('deck', 'plant', 6, 0)
    add('deck', 'plant', 7, 0)
    add('deck', 'solar', 7, 5)
    add('deck', 'solar', 7, 6)
    add('upper', 'home', 0, 0)
    add('upper', 'solar', 2, 0)
    add('upper', 'plant', 4, 0)
    add('upper', 'frame', 4, 2, 0, true)
  }
  has(kind: Kind) {
    return this.units.some((u) => u.kind === kind)
  }
  at(floor: Floor, x: number, z: number) {
    return this.units.find((u) => overlaps(u, { floor, kind: 'frame', x, z, turn: 0 }))
  }
  load(floor: Floor) {
    return this.units.reduce((sum, u) => sum + (u.floor === floor ? catalog[u.kind].load : 0), 0)
  }
  // 主承重框架锁定。可拆构件提供增量承载，移除时反向校验。
  capacity(floor: Floor, except?: Unit) {
    return this.units.reduce(
      (n, u) =>
        n +
        (u !== except && u.floor === 'lower' && floor === 'deck'
          ? (({ float: 6, post: 4, beam: 2 } as Partial<Record<Kind, number>>)[u.kind] ?? 0)
          : 0),
      Number(floors[floor].limit),
    )
  }
  check(u: Unit) {
    const f = floors[u.floor],
      d = catalog[u.kind],
      [w, h] = size(u)
    if (!options(u.floor).includes(u.kind)) return '楼层不匹配'
    if (u.kind === 'sounder' && this.has('sounder')) return '最多建造 1 台测深仪'
    if (!Number.isInteger(u.x) || !Number.isInteger(u.z) || u.x < 0 || u.z < 0 || u.x + w > f.w || u.z + h > f.h) return '超出网格'
    if (this.units.some((v) => overlaps(u, v))) return '已有结构占用'
    if (this.load(u.floor) + d.load > this.capacity(u.floor)) return '楼层承载不足'
    if (this.stock.steel < d.cost) return '钢材不足'
    if (u.kind === 'sounder' && (this.recovered?.stock('electronics') ?? 0) < sounderParts.electronics) return '电子元件不足'
    return ''
  }
  place(u: Unit) {
    const err = this.check(u)
    if (err) return err
    const cost = catalog[u.kind].cost
    if (!this.stock.spend(cost)) return '钢材不足'
    // Both ledgers are committed synchronously. If the recovered ledger
    // rejects the debit, undo the steel debit before any model is placed.
    if (u.kind === 'sounder' && !this.recovered?.spend(sounderParts)) {
      this.stock.refund(cost)
      return '电子元件扣款失败，材料未扣除'
    }
    this.units.push({ ...u })
    return ''
  }
  remove(u: Unit) {
    if (!this.units.includes(u)) return '请选择建筑'
    if (u.locked) return '基础结构不可拆除'
    if (this.load('deck') > this.capacity('deck', u)) return '拆除后甲板超载'
    this.units.splice(this.units.indexOf(u), 1)
    this.stock.refund(catalog[u.kind].cost)
    if (u.kind === 'sounder') this.recovered?.refund(sounderParts)
    return ''
  }
}
