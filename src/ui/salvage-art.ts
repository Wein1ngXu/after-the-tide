import { salvageItems, type SalvageId } from '../core/salvage.ts'
import type { Interior } from '../core/explore.ts'
import { salvage } from './salvage.ts'
import { sideviewRooms, sideviewWidth, sideviewHeight } from './sideview-layout.ts'

// Each point sits on existing furniture. Same geometry drives the painted item
// and the hit area; the echo of the drawing in an optical clip is never a button.
const art: Record<SalvageId, { x: number; lift: number; shape: string }> = {
  'metal-parts': { x: 58, lift: 41, shape: `<path d="M-14 4h28v6h-28z" fill="#a36d3f"/>
    <path d="M-12 4v-7l5-5h7l5 5v7zM3 4v-5l5-4h4l4 4v5z" fill="#f3ba71" stroke="#523e32" stroke-width="1.6"/>
    <circle cx="-4" cy="-2" r="2.5" fill="#654c42"/><circle cx="10" cy="1" r="1.6" fill="#654c42"/>` },
  'sealed-supplies': { x: 79, lift: 52, shape: `<rect x="-14" y="-10" width="28" height="20" rx="3" fill="#8ac7b9" stroke="#254e53" stroke-width="2"/>
    <path d="M-14-5h28m-22 0v14m16-14v14" stroke="#e3d2a1" stroke-width="2"/><path d="M-3 1h6v4h-6z" fill="#45675d"/>` },
  'electronics': { x: 110, lift: 52, shape: `<path d="M-15 9v-20h30V9z" fill="#3e716b" stroke="#b8deae" stroke-width="2"/>
    <rect x="-5" y="-6" width="12" height="10" fill="#223442"/>
    <path d="M-13-7h4v5h5m11-3h6m-6 8h5m-25 3h6v-2h3" fill="none" stroke="#efd080" stroke-width="1.6"/>
    <circle cx="11" cy="-7" r="1.6" fill="#f5df9b"/>` },
}
const recoveredMetalArt = `<path d="M-14 4h28v6h-28z" fill="#a36d3f"/>
 <path d="M-6 4v-7l5-5h7l5 5v7z" fill="#f3ba71" stroke="#523e32" stroke-width="1.6"/>
 <circle cx="2" cy="-2" r="2.5" fill="#654c42"/>`
const inRoom = (room: number) => salvageItems.find(item => item.room === room && !salvage.taken(item.id))
function anchor(room: number, id: SalvageId) {
  const rect = sideviewRooms.find(r => r.id === room)!
  const { x, lift } = art[id]
  return [rect.x + x, rect.y + rect.h - lift]
}
export function paintSalvage(room: number) {
  const item = inRoom(room)
  if (!item) return ''
  const [x, y] = anchor(room, item.id)
  return `<g class="salvage-prop" data-prop="${item.id}" transform="translate(${x} ${y})">${item.id === 'metal-parts' && salvage.available(item.id) === 1 ? recoveredMetalArt : art[item.id].shape}</g>`
}
export function eligibleSalvage(interior: Interior) {
  const item = inRoom(interior.current)
  return item && salvage.inspect(item.id, interior)
}
export function salvageHotspot(interior: Interior) {
  const item = eligibleSalvage(interior)
  if (!item) return ''
  const [x,y] = anchor(interior.current, item.id)
  return `<button type="button" class="salvage-pickup" data-id="loot-${item.id}" style="--x:${100*x/sideviewWidth}%;--y:${100*y/sideviewHeight}%"
    aria-label="查看${item.name}"><span aria-hidden="true"></span></button>`
}
