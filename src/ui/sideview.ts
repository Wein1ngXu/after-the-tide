import { paintSalvage, salvageHotspot } from './salvage-art.ts'
import { doors, peekableDoors, rooms, stairs, type Interior } from '../core/explore.ts'
import { sideviewDoors, sideviewRooms, sideviewWidth as width, sideviewHeight as height, stairPath, validateSideviewLayout } from './sideview-layout.ts'

const position = (x: number, y: number) => `--x:${(100 * x) / width}%;--y:${(100 * y) / height}%`

const furnishings: Record<string, string> = {
  // Airlock: pressure hatch, locker, wayfinding, and a bench.
  '入口大厅': `<path d="M55 239h28v52H55z" fill="#769c9e"/><path d="M60 247h18m-18 8h18m-18 8h18" stroke="#afd0c4" stroke-width="2"/>
   <path d="M148 291v-46q0-8 8-8h14q8 0 8 8v46z" fill="#283f46" stroke="#93a19a" stroke-width="3"/>
   <circle cx="163" cy="261" r="8" fill="#496d70" stroke="#c0ccc0" stroke-width="2"/><path d="M163 254v14m-7-7h14" stroke="#cfaa70" stroke-width="2"/>
   <path d="M146 223h33v10h-33z" fill="#416b64"/><path d="M152 228h18m-4-3 4 3-4 3" stroke="#c2e7ce" stroke-width="1.5" fill="none"/>
   <circle cx="124" cy="211" r="16" fill="#df815e"/><circle cx="124" cy="211" r="8" fill="#576e68"/><path d="M123 196v7m0 16v7m-15-15h7m17 0h7" stroke="#ffe0a7" stroke-width="4"/>
   <path d="M109 268h29v8h-29z" fill="#af815d"/><path d="M112 276v15m23-15v15" stroke="#34484a" stroke-width="4"/>`,
  // Duty room: filing drawers, desk, computer and chair.
  '值班室': `<path d="M52 215h31v76H52z" fill="#765846"/><path d="M51 215h33m-33 24h33m-33 24h33m-33 28h33" stroke="#ba956a" stroke-width="4"/>
   <path d="M57 221h5v15h-5zm9-2h5v17h-5zm8 3h4v14h-4zm-17 23h6v15h-6zm10 4h11v11H67z" fill="#cbb774"/>
   <path d="M76 249h29v4H76zM91 260h45v7H91z" fill="#b6885f"/><path d="M83 253v6m14-6v6" stroke="#4a6060" stroke-width="2"/><path d="M96 267v24m35-24v24" stroke="#34484a" stroke-width="4"/>
   <rect x="103" y="239" width="23" height="15" rx="2" fill="#293f49" stroke="#93aaa2" stroke-width="2"/>
   <path d="M107 244h13m-13 4h8" stroke="#91d4bb" stroke-width="1.5"/><path d="M115 254v5m-5 0h10" stroke="#39535b" stroke-width="2"/>
   <path d="M52 270h31m-31 11h31m-20-6h9m-9 10h9" stroke="#ccb596" stroke-width="2"/>
   <path d="M152 265v10h-13m4 2v13m-6 0h12" stroke="#354c55" stroke-width="4" fill="none"/><path d="M149 259h6v13h-6zM137 274h15v4h-15z" fill="#be8b62"/>`,
  // Equipment: twin pump cylinders, isolation valve and electrical controls.
  '设备间': `<path d="M62 249v-22h58v22" fill="none" stroke="#b0845b" stroke-width="7"/><circle cx="90" cy="227" r="7" fill="#d8c58a"/>
   <rect x="51" y="247" width="34" height="44" rx="8" fill="#6d9e94"/><rect x="98" y="247" width="34" height="44" rx="8" fill="#739c91"/>
   <circle cx="90" cy="227" r="6" fill="none" stroke="#ad553e" stroke-width="2"/><path d="M84 227h12m-6-6v12" stroke="#ad553e" stroke-width="2"/>
   <path d="M150 238h24v22h-24z" fill="#344b53" stroke="#9ab2ab" stroke-width="2"/><path d="M154 242h16v6h-16z" fill="#82cbaa"/><path d="M154 254h4m3 0h4m3 0h2" stroke="#dfae71" stroke-width="2"/>
   <path d="M53 260h30m-30 17h30m17-17h30m-30 17h30" stroke="#3e696b" stroke-width="5"/><path d="M48 286h88v5H48z" fill="#2c474c"/>`,
  // Workshop: pegboard, tool silhouettes and a lit workbench.
  '检修间': `<path d="M56 218h72v34H56z" fill="#647a71" stroke="#a5a58a" stroke-width="2"/>
   <path d="M69 225v17m17 1l8-14m15-2v15m-31-16h-17" stroke="#d9b879" stroke-width="3" stroke-linecap="round"/>
   <path d="M47 258h93v8H47z" fill="#bb8e62"/><path d="M52 266h31v25H52zm57 0h26v25h-26z" fill="#48676a"/>
   <path d="M58 274h18m39 0h14" stroke="#92b0a7" stroke-width="2"/>
   <path d="M101 258v-10h21v10z" fill="#b86c48"/><path d="M107 248v-4h9v4m-14 4h19" fill="none" stroke="#f1c587" stroke-width="2"/>
   <path d="M145 291v-26h24v26z" fill="#446169" stroke="#92b0a7" stroke-width="2"/><path d="M150 273h14m-14 8h14" stroke="#c9b285" stroke-width="2"/>
   <path d="M85 256h9m-4-5v10" stroke="#bac5b7" stroke-width="3"/>`,
  // Control room: a bank of displays, status lights and a stool.
  '控制室': `<path d="M53 252h80l8 12H46zM53 264h81v27H53z" fill="#48656d"/>
   <path d="M59 227h33v22H59zm39 0h29v22H98z" fill="#203e48" stroke="#a3b5a5" stroke-width="3"/>
   <path d="M64 241l7-5 6 4 10-6m16 5 6-3 4 5 9-8" stroke="#8fe8cb" stroke-width="2" fill="none"/>
   <path d="M144 231h23v29h-23z" fill="#324a51" stroke="#a3b5a5" stroke-width="2"/>
   <path d="M160 231l7-13m-17 20h11m-11 5h11m-11 5h6" stroke="#87b7ad" stroke-width="2"/>
   <circle cx="161" cy="253" r="2" fill="#ffcc81"/>
   <path d="M65 256h11m7 0h11m7 0h11" stroke="#ffc981" stroke-width="3"/><path d="M92 271h12m-6 0v19" stroke="#b39578" stroke-width="5"/>`,
}
const stairLine = stairPath.map(([x, y]) => `${x},${y}`).join(' ')
const stairArt = `<g fill="none">
  <polyline points="${stairLine}" stroke="#152630" stroke-width="13"/>
  <polyline points="${stairLine}" stroke="#678482" stroke-width="7" stroke-linejoin="round"/>
  <polyline points="${stairLine}" stroke="#b4b59d" stroke-width="2"/>
  <g stroke="#c0ae83" stroke-width="2" opacity=".65">
  ${stairPath.slice(1).map(([x,y], i) => {
    const [a,b] = stairPath[i]
    return Array.from({length: Math.max(1,Math.round(Math.abs(x-a)/10))}, (_,n) => {
      const t = n / Math.max(1,Math.round(Math.abs(x-a)/10))
      return `<path d="M${a+(x-a)*t-4} ${b+(y-b)*t}h8"/>`
    }).join('')
  }).join('')}
  </g>
  <polyline points="${stairPath.map(([x,y]) => `${x},${y-30}`).join(' ')}" stroke="#93b1a8" stroke-width="3"/>
  ${stairPath.map(([x,y]) => `<path d="M${x} ${y}v-30" stroke="#85a29a" stroke-width="2"/>`).join('')}
  <path d="M714 266v65h-12m-143-75v91" stroke="#557674" stroke-width="3"/><path d="M702 330v-13h-8v13z" fill="#edac65"/>
</g>`
furnishings['一楼楼梯间'] = `<path d="M22 227h84v12H22z" fill="#405254"/><path d="M34 222h37v8H34z" fill="#eb9c58"/>
  <rect x="58" y="249" width="36" height="25" rx="2" fill="#657f80" stroke="#b4c1af" stroke-width="2"/>
  <path d="M63 256h24m-18 7h8" stroke="#c3dac9" stroke-width="2"/><path d="M76 249v-11h27v-22" fill="none" stroke="#7b966e" stroke-width="3"/>`
furnishings['二楼楼梯间'] = `<path d="M32 208h65v13H32zM29 281h44v10H29z" fill="#597274"/><path d="M72 210h17v5H72z" fill="#d59560"/><path d="M25 261v-41h15" stroke="#99ad98" fill="none" stroke-width="4"/>`
validateSideviewLayout(Object.keys(furnishings))

const byId = (id: number) => sideviewRooms.find((r) => r.id === id)!
const staircase = (id: number) => stairs.some((landing) => landing === id)
const center = (r: ReturnType<typeof byId>) => r.x + r.w / 2
export const dock = (id: number): readonly [number, number] => {
  if (id === stairs[0]) return stairPath[0]
  if (id === stairs[1]) return stairPath[stairPath.length - 1]
  const r = byId(id)
  return [center(r), r.y + r.h]
}

export function peekDirection(door: number, from: number): 'left' | 'right' {
  return center(byId(from)) > sideviewDoors[door].x ? 'left' : 'right'
}
export function peekPose(door: number, from: number): readonly [number, number] {
  const {x,y} = sideviewDoors[door]
  return [x + (peekDirection(door, from) === 'left' ? 27 : -27), y+32]
}

const skyline = Array.from({ length: 25 }, (_, i) => {
  const x = i * 33 - 22
  const h = 55 + ((i * 37) % 170)
  const w = 18 + ((i * 19) % 37)
  const y = 414 - h
  return `<path d="M${x} 418V${y+12}h8v-12h${w-8}v${h+4}Z" fill="${i % 3 ? '#24566a' : '#4a7f89'}" opacity="${i%3 ? .76 : .44}"/>
    <path d="M${x+6} ${y+23}h${w-10}m${10-w} 12h${w-10}m${10-w} 12h${w-10}" stroke="#84c5c3" stroke-opacity=".22" stroke-width="3" stroke-dasharray="3 5"/>`
}).join('')
const particles = Array.from({ length: 58 }, (_, i) =>
  `<circle cx="${(i * 137 + 13) % width}" cy="${(i * 83) % height}" r="${i % 6 === 0 ? 1.9 : .8}" opacity="${.18+(i%4)*.09}"/>`).join('')
const kelp = `<g fill="none" stroke-linecap="round"><path d="M0 0q-12-26 0-45t-2-42m2 87q11-22 5-37t12-34M0 0q-28-21-25-39" stroke="#2b6b61" stroke-width="6"/><path d="M0 0q6-16 1-27m-1 27q-12-30-9-46" stroke="#579786" stroke-width="3"/></g>`
const silt = Array.from({length: 48}, (_,i) => `<path d="M${i*17} ${420+(i*13)%45}l6 -3 8 1 2 4z" fill="${i%2?'#2f555f':'#1c3946'}"/>`).join('')

function roomArt(r: ReturnType<typeof byId>, interior: Interior) {
  const {id,x,y,w,h} = r
  const wx = w*.35
  const ww = Math.min(w*.52,112)
  const steps = staircase(id)
  return `<g transform="translate(${x} ${y})">
    <rect width="${w}" height="${h}" fill="url(#room-wall)"/>
    <path d="M0 ${h-50}h${w}v50H0Z" fill="#3e5955" opacity=".51"/>
    <path d="M0 ${h-50}h${w}M0 24h${w}M${w-18} 24v${h-24}" stroke="#93a296" stroke-opacity=".33" stroke-width="2"/>
    <path d="M14 ${h-15}v-${h-40}h${w-34}" fill="none" stroke="#475f60" stroke-width="4"/>
    ${steps ? '' : `<g transform="translate(0 10)" class="room-window"><rect x="${wx}" y="33" width="${ww}" height="42" rx="4" fill="url(#window-water)" stroke="#54747c" stroke-width="5"/>
    <path d="M${wx+3} 72v-11h10v-9h13v11h10v-20h15v14h13v-8h7v23z" fill="#2f7687"/>
    <path d="M${wx+4} 38h${ww-8}m-${ww/2} 0v34" stroke="#aee5d6" stroke-opacity=".58" stroke-width="2"/></g>
    <g transform="translate(${w*.38} 25)">
    <path class="room-lamp-beam" d="M0 15h38l49 ${h-40}H-41z" fill="url(#lamp-light)"/>
    <path class="room-lamp-fixture" d="M0 7h38l-3 8H3z" fill="#ffdea1"/>
    </g>`}
    <g transform="translate(${(w-180)/2} ${h-291})" class="room-furnishings">${furnishings[rooms[id]]}</g>
    </g>${paintSalvage(interior, id)}`
}

function optics(interior: Interior) {
  return [...peekableDoors].flatMap((door) => doors[door].map((target) => {
    const r = byId(target)
    const {x,y} = sideviewDoors[door]
    const at = y-10
    const sign = center(r) > x ? 1 : -1
    const end = x+sign*r.w*.82
    const polygon = `${x},${at-3} ${end},${at-70} ${end},${at+53} ${x},${at+3}`
    const id = `p${door}-${target}`
    return {
      defs:`<clipPath id="${id}-room"><rect x="${r.x+6}" y="${r.y+2}" width="${r.w-12}" height="${r.h-3}"/></clipPath>
      <linearGradient id="${id}-far" gradientUnits="userSpaceOnUse" x1="${x}" y1="${at}" x2="${end}" y2="${at}"><stop stop-color="#fff"/><stop offset=".57" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <mask id="${id}-fade" x="0" y="0" width="780" height="470" maskUnits="userSpaceOnUse" mask-type="alpha"><polygon points="${polygon}" fill="url(#${id}-far)" filter="url(#optical-edge)"/></mask>`,
      markup: interior.neighbor(door) === target && !interior.visited.has(target)
        ? `<g class="peek-ray" data-direction="${sign > 0 ? 'right' : 'left'}" data-port="${door}" data-room="${target}" clip-path="url(#${id}-room)">
         <g mask="url(#${id}-fade)">
          <use href="#room-content-${target}"/>
          <rect width="780" height="470" fill="#91e3ec" opacity=".2"/>
          <g fill="#d7fff4">${Array.from({length: 10}, (_,i) => `<circle cx="${x+sign*(16+(i*15)%110)}" cy="${at-40+(i*17)%65}" r="${i%2?.8:1.5}" opacity=".75"/>`).join('')}</g>
         </g></g>` : '',
    }
  }))
}

function structure(interior: Interior, revealing?: number) {
  const rays = optics(interior)
  const roomsArt = sideviewRooms.map((r) => {
    const visited = interior.visited.has(r.id)
    const active = interior.current === r.id
    return `<g class="room-cutaway${revealing === r.id?' discovering':''}" data-room="${r.id}" data-light="${active ? 'active' : visited ? 'standby' : 'off'}">
    <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="url(#unseen)"/>
    <path d="M${r.x+6} ${r.y+9}h${r.w-12}m0 0v${r.h-17}" stroke="#2d4a58" opacity=".55" fill="none" stroke-width="2"/>
    ${visited ? `<g class="room-reveal">${roomArt(r, interior)}${active?'':`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="#10212c" opacity=".49"/>`}</g>` : ''}
    </g>`
  }).join('')
  const bulkheads = sideviewDoors.map(({x,y},id) => {
    const r=byId(doors[id][0])
    return `<g transform="translate(${x} ${y})">
      <path d="M-6 ${r.y-y}h12v${r.h}H-6z" fill="#587177"/><path d="M-6 ${r.y-y}v${r.h}" stroke="#889892" opacity=".6"/>
      <path class="hatch-frame" data-door="${id}" d="M-14 31v-49q0-8 8-8H6q8 0 8 8v49z" fill="#172e38" stroke="#718b88" stroke-width="3"/>
      ${interior.opened.has(id)
        ? '<path d="M-11 29v-47l8-4v51zm22 0v-47l-8-4v51z" fill="#4f7e76"/><path d="M-2 28h4" stroke="#abdbbb" stroke-width="1.5"/>'
        : '<path d="M-10 28v-42q0-7 6-7h8q6 0 6 7v42z" fill="#37525b"/><path d="M0 -17v42" stroke="#152a32" stroke-width="1.5"/>'}
      ${peekableDoors.has(id)&&!interior.opened.has(id)?'<path d="M-9 -11h18" stroke="#99d0cc" stroke-width="3"/>':''}
    </g>`
  }).join('')
  const [dx,dy]=dock(interior.current)
  return `<svg class="elevation-art" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sea-haze" x2="0" y2="1"><stop stop-color="#377b8c"/><stop offset=".57" stop-color="#24596e"/><stop offset="1" stop-color="#0d2a3b"/></linearGradient>
      <linearGradient id="room-wall" x2="0" y2="1"><stop stop-color="#a29376"/><stop offset="1" stop-color="#698378"/></linearGradient>
      <linearGradient id="unseen" x2="0" y2="1"><stop stop-color="#0a1d2a"/><stop offset="1" stop-color="#102938"/></linearGradient>
      <linearGradient id="window-water" x2="0" y2="1"><stop stop-color="#83cbbe"/><stop offset="1" stop-color="#376c84"/></linearGradient>
      <linearGradient id="lamp-light" x2="0" y2="1"><stop stop-color="#ffe1a4" stop-opacity=".82"/><stop offset="1" stop-color="#ffd69a" stop-opacity="0"/></linearGradient>
      <filter id="optical-edge"><feGaussianBlur stdDeviation="3.5"/></filter>
      ${sideviewRooms.map(r=>`<g id="room-content-${r.id}">${roomArt(r, interior)}</g>`).join('')}
      <clipPath id="stair-established"><path d="M550 75h180v148H550z M550 223h180v162H550z"/></clipPath>
      <clipPath id="stair-bottom"><rect x="550" y="232" width="180" height="153"/></clipPath>
      ${rays.map(r=>r.defs).join('')}
    </defs>
    <rect width="780" height="470" fill="url(#sea-haze)"/>
    <path d="M27 0h62l172 411H150zM307 0h31l111 371h-51zM658 0h41L566 405h-62z" fill="#b5e9d9" opacity=".12"/>
    ${skyline}
    <path d="M0 411q139-27 215-11t216 3q218-33 349 10v57H0z" fill="#244955"/>
    <path d="M0 438q138-26 287-10t231 5q130-27 262 5v32H0z" fill="#142d3c"/>
    ${silt}<g fill="#b9e9e3" class="water-dust">${particles}</g>
    <g class="water-bubbles" fill="none" stroke="#88cdcb" opacity=".64"><circle cx="26" cy="237" r="5"/><circle cx="15" cy="213" r="3"/><circle cx="33" cy="194" r="6"/><circle cx="750" cy="287" r="4"/><circle cx="759" cy="259" r="6"/><circle cx="744" cy="230" r="3"/></g>
    <ellipse cx="388" cy="415" rx="359" ry="21" fill="#102b38"/>
    <path d="M46 386h687v25H46zM82 409h28v24H82zm190 0h22v19h-22zm283 0h24v23h-24zm127 0h26v25h-26z" fill="#415e64"/>
    <path d="M43 69h694v320H43z" fill="#5a7073"/>
    ${roomsArt}${rays.map(r=>r.markup).join('')}${bulkheads}
    <path d="M44 222h514v12H44zM705 223h31v11h-31zM44 385h693v9H44z" fill="#738882"/>
    <path d="M48 227h505m157 0h21M55 391h672" stroke="#304b55" stroke-dasharray="13 4" stroke-width="2"/>
    ${interior.visited.has(stairs[0]) ? `<g clip-path="url(#${interior.visited.has(stairs[1]) || interior.motion ? 'stair-established':'stair-bottom'})">${stairArt}</g>` : ''}
    <path d="M35 67l27-19h155l15-13h259l16 13h210l29 19v8H35z" fill="#607779" stroke="#a8b7aa" stroke-width="2"/>
    <path d="M38 66h704M230 45h263" stroke="#a7bbaa" stroke-width="2"/>
    <path d="M268 48V24h34v24m168 0V16h34v39" fill="#59757a" stroke="#7a9b99" stroke-width="4"/>
    <path d="M286 24V14h37v14m165-12h36v13M737 160h15v165h-15m-698-84H26V363h22" fill="none" stroke="#537a7b" stroke-width="6"/>
    <path d="M49 111l9 5-9 12m682 197-8 8 6 10m-456 53 9-4 7 11 10 2M147 410l9-10 7 7" fill="none" stroke="#b38164" stroke-width="2" opacity=".86"/>
    <text x="390" y="61" text-anchor="middle" fill="#e0e8d4" font-size="11" font-weight="700" letter-spacing="3.4">COASTAL PUMP STATION / 07</text>
    <path d="M478 386h48l-6 14h-37z" fill="#a97f55" stroke="#e7bc84" stroke-width="2"/>
    <path d="M502 423v-17m-7 7 7-7 7 7" stroke="#dfc484" fill="none" stroke-width="2"/>
    <text x="502" y="439" text-anchor="middle" fill="#b5c6b6" font-size="13" letter-spacing="2">入口</text>
    <g class="room-diver" data-room="${interior.current}" transform="translate(${dx} ${dy})" stroke="#1a3137" stroke-width="2">
      <ellipse cy="-1" rx="15" ry="2.5" fill="#173941" stroke="none"/><rect x="-12" y="-28" width="8" height="23" rx="3" fill="#a3bfad"/>
      <path d="M-6-13H7v8l5 4H1l-3-8-2 8H-13l5-6z" fill="#dd934e"/>
      <rect x="-9" y="-38" width="20" height="25" rx="9" fill="#ffc37b"/><path d="M-1-34h10v11H-1z" fill="#85d9d4"/><path d="M-8-17h15" stroke="#ffe2aa"/>
    </g>
    <g transform="translate(36 423)">${kelp}</g><g transform="translate(139 455) scale(.52)">${kelp}</g>
    <g transform="translate(751 429) scale(-.93 .91)">${kelp}</g><g transform="translate(770 465) scale(.58)">${kelp}</g>
    </svg>`
}

export function sideview(interior: Interior, revealing?: number) {
  const labels = sideviewRooms.map(({id,x,y,w}) => {
    const visited=interior.visited.has(id)
    const current=interior.current===id
    return `<div class="bay-label${current?' here':''}" data-room="${id}" ${visited?'':'data-unknown aria-label="未探索"'} style="${position(x+w*.47,y+9)}" ${current?'aria-current="location"':''}>${visited?rooms[id]:'·'}</div>`
  }).join('')
  const hatches = sideviewDoors.map(({x,y},id) => {
    const to=interior.neighbor(id)
    const direction=to!==undefined && center(byId(to))<x?'左':'右'
    const label=to===undefined?'非相邻房门':interior.visited.has(to)?`${to===0?'返回':'前往'}${rooms[to]}`:`探索${direction}侧房间`
    return `<button type="button" class="hatch${interior.opened.has(id)?' open':''}" data-id="door${id}" style="${position(x,y)}" ${to===undefined||interior.motion?'disabled':''}
      aria-label="${label}"><span class="hatch-face" aria-hidden="true">${interior.opened.has(id)?(to===undefined?'·':direction==='左'?'‹':'›'):'门'}</span></button>`
  }).join('')
  return `<section class="elevation" aria-label="沿海泵站两层建筑侧面" ${interior.motion?'data-moving':''}>
    ${structure(interior, revealing)}${labels}${hatches}${salvageHotspot(interior)}
    </section>`
}
