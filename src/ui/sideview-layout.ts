import { doors, floorOf, rooms, stairs } from '../core/explore.ts'

type RoomRect = Readonly<{ id: number; x: number; y: number; w: number; h: number }>
type DoorLink = readonly [number, number]

export const sideviewWidth = 780
export const sideviewHeight = 470
export const sideviewRooms: readonly RoomRect[] = [
  { id: 3, x: 50, y: 232, w: 155, h: 153 },
  { id: 1, x: 205, y: 232, w: 158, h: 153 },
  { id: 0, x: 363, y: 232, w: 187, h: 153 },
  { id: 5, x: 550, y: 232, w: 180, h: 153 },
  { id: 4, x: 50, y: 74, w: 250, h: 149 },
  { id: 2, x: 300, y: 74, w: 250, h: 149 },
  { id: 6, x: 550, y: 74, w: 180, h: 149 },
]
export const sideviewOrder = sideviewRooms.map(({ id }) => id)

// Foot positions from the lower floor through the slab opening to the upper landing.
export const stairPath = [
  [700, 385],
  [660, 385],
  [570, 305],
  [570, 297],
  [705, 223],
  [711, 223],
] as const

function sharedWall(a: RoomRect, b: RoomRect) {
  if (floorOf(a.id) !== floorOf(b.id) || a.y !== b.y || a.h !== b.h) return undefined
  if (a.x + a.w === b.x) return b.x
  if (b.x + b.w === a.x) return a.x
  return undefined
}

function locateDoors(layout: readonly RoomRect[], links: readonly DoorLink[]) {
  const byId = new Map(layout.map((room) => [room.id, room]))
  const placedWalls = new Set<string>()
  const pair = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`
  const positions = links.map(([a, b]) => {
    const first = byId.get(a)
    const second = byId.get(b)
    const x = first && second ? sharedWall(first, second) : undefined
    const key = pair(a, b)
    if (!first || x === undefined || placedWalls.has(key)) {
      throw new Error('Sideview shared walls must match the door graph')
    }
    placedWalls.add(key)
    return { x, y: first.y + first.h - 32 }
  })
  for (const [i, first] of layout.entries()) {
    for (const second of layout.slice(i + 1)) {
      if (sharedWall(first, second) !== undefined && !placedWalls.has(pair(first.id, second.id))) {
        throw new Error('Sideview shared walls must match the door graph')
      }
    }
  }
  return positions
}

export const sideviewDoors: readonly Readonly<{ x: number; y: number }>[] = locateDoors(
  sideviewRooms,
  doors,
)

export function validateSideviewLayout(
  furnishedRooms: readonly string[],
  layout = sideviewRooms,
  links: readonly DoorLink[] = doors,
) {
  if (
    layout.length !== rooms.length ||
    new Set(layout.map(({ id }) => id)).size !== layout.length ||
    layout.some(({ id }) => !Number.isInteger(id) || id < 0 || id >= rooms.length)
  ) {
    throw new Error('Sideview must place every room exactly once')
  }
  if (
    furnishedRooms.length !== rooms.length ||
    new Set(furnishedRooms).size !== furnishedRooms.length ||
    rooms.some((name) => !furnishedRooms.includes(name))
  ) {
    throw new Error('Sideview requires furnishings for each room')
  }
  for (const [i, a] of layout.entries()) {
    if (
      [a.x, a.y, a.w, a.h].some((n) => !Number.isFinite(n)) ||
      a.x < 0 ||
      a.y < 0 ||
      a.w <= 0 ||
      a.h <= 0 ||
      a.x + a.w > sideviewWidth ||
      a.y + a.h > sideviewHeight ||
      layout.slice(i + 1).some((b) =>
        Math.max(a.x, b.x) < Math.min(a.x + a.w, b.x + b.w) &&
        Math.max(a.y, b.y) < Math.min(a.y + a.h, b.y + b.h),
      )
    ) {
      throw new Error('Sideview contains overlapping or invalid room geometry')
    }
  }
  const [lower, upper] = stairs.map((id) => layout.find((room) => room.id === id)!)
  const [lowerX, lowerY] = stairPath[0]
  const [upperX, upperY] = stairPath[stairPath.length - 1]
  if (
    lowerY !== lower.y + lower.h ||
    upperY !== upper.y + upper.h ||
    lower.y <= upperY ||
    lowerX < lower.x || lowerX > lower.x + lower.w ||
    upperX < upper.x || upperX > upper.x + upper.w ||
    stairPath.some(([x], i) =>
      x < Math.max(lower.x, upper.x) ||
      x > Math.min(lower.x + lower.w, upper.x + upper.w) ||
      (i > 0 && stairPath[i][1] > stairPath[i - 1][1]),
    )
  ) {
    throw new Error('Sideview stair path must connect both landings')
  }
  return locateDoors(layout, links)
}
