import { doors, rooms } from '../core/explore.ts'

const bayNames = ['检修间', '值班室', '入口大厅', '设备间', '控制室']
export const sideviewOrder = bayNames.map((name) => rooms.indexOf(name))

// A continuous cutaway can represent the rules exactly only if each shared
// wall corresponds to one door, with no additional links in the rules.
export function validateSideviewLayout(
  order: readonly number[],
  roomNames: readonly string[],
  doorLinks: readonly (readonly number[])[],
  furnishedRooms: readonly string[],
) {
  if (
    order.length !== roomNames.length ||
    new Set(order).size !== order.length ||
    order.some((id) => !Number.isInteger(id) || id < 0 || id >= roomNames.length)
  ) {
    throw new Error('Sideview must place every room exactly once')
  }
  if (
    furnishedRooms.length !== roomNames.length ||
    new Set(furnishedRooms).size !== furnishedRooms.length ||
    roomNames.some((name) => !furnishedRooms.includes(name))
  ) {
    throw new Error('Sideview requires furnishings for each room')
  }
  const doorIndices = order.slice(1).map((right, col) =>
    doorLinks.findIndex(
      (link) => link.length === 2 && link.includes(order[col]) && link.includes(right),
    ),
  )
  if (doorIndices.includes(-1) || doorIndices.length !== doorLinks.length) {
    throw new Error('Sideview shared walls must match the door graph')
  }
  return doorIndices
}

export const sideviewDoors = (furnishedRooms: readonly string[]) =>
  validateSideviewLayout(sideviewOrder, rooms, doors, furnishedRooms)
