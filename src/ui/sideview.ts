import { rooms, type Interior } from '../core/explore.ts'
import { icon } from './icons.ts'

import { sideviewDoors, sideviewOrder as order } from './sideview-layout.ts'
const width = 1040
const height = 410
const start = 55
const bay = 186
const edge = (column: number) => start + column * bay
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
   <path d="M91 260h45v7H91z" fill="#b6885f"/><path d="M96 267v24m35-24v24" stroke="#34484a" stroke-width="4"/>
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
const doorIndices = sideviewDoors(Object.keys(furnishings))

const skyline = [54, 113, 190, 241, 390, 456, 577, 630, 750, 810, 925, 987]
  .map((x, i) => {
    const h = 36 + ((i * 43) % 127)
    const w = 27 + ((i * 19) % 44)
    return `<path d="M${x} 346v-${h}h${w}v${h}z" fill="${i % 2 ? '#226074' : '#2c6d7b'}"/>
      <path d="M${x + 8} ${355 - h}h${w - 16}m-${w - 16} 11h${w - 16}" stroke="#73b2ab" stroke-opacity=".28" stroke-width="3" stroke-dasharray="4 5"/>`
  })
  .join('')
const particles = Array.from({ length: 65 }, (_, i) => {
  const x = (i * 137 + 13) % width
  const y = 15 + ((i * 83) % 365)
  return `<circle cx="${x}" cy="${y}" r="${i % 6 === 0 ? 2.3 : 1.1}" opacity="${0.17 + (i % 4) * 0.11}"/>`
}).join('')
const kelp = `<g fill="none" stroke-linecap="round"><path d="M0 0q-12-26 0-45t-2-42m2 87q11-22 5-37t12-34M0 0q-28-21-25-39" stroke="#318871" stroke-width="6"/><path d="M0 0q6-16 1-27m-1 27q-12-30-9-46" stroke="#60a48a" stroke-width="3"/></g>`

function structure(interior: Interior) {
  const roomsArt = order
    .map((id, col) => {
      const visited = interior.visited.has(id)
      const current = interior.current === id
      return `<g class="room-cutaway" data-room="${id}" data-light="${current ? 'active' : visited ? 'standby' : 'off'}" transform="translate(${edge(col)} 0)">
      <path d="M0 139h${bay}v153H0z" fill="url(#${visited ? 'room-wall' : 'room-wall-off'})"/>
      <path d="M1 240h184v52H1z" fill="#485e57" opacity=".48"/>
      <path d="M0 240h186m-186-15h186" stroke="#859285" opacity=".2" stroke-width="2"/>
      <path d="M16 155h15v82" fill="none" stroke="#687d78" stroke-width="4"/>
      <path class="room-lamp-beam" d="M74 153h38l42 137H32z" fill="url(#lamp-light)" opacity="${current ? 1 : visited ? 0.65 : 0}"/>
      <rect x="49" y="173" width="88" height="44" rx="5" fill="url(#window-water)" stroke="#435c63" stroke-width="6"/>
      <path d="M51 211h84v-12h-11v-7h-10v14h-9v-19h-13v17H81v-10H69v9H51z" fill="#286b79" opacity=".85"/>
      <path d="M54 177h78M93 175v39" stroke="#b4e5dc" stroke-opacity=".5" stroke-width="3"/>
      <path d="M55 183l15-7m45 37 17-9" stroke="#d9f9db" stroke-opacity=".46" stroke-width="2"/>
      <path class="room-lamp-fixture" d="M74 148h38l-3 7H77z" fill="${current ? '#ffefbd' : visited ? '#ffd394' : '#5e7880'}"/>
      ${visited ? '<ellipse cx="93" cy="286" rx="65" ry="5" fill="#ffd293" opacity=".24"/>' : ''}
      ${furnishings[rooms[id]]}
      ${visited ? '' : '<path d="M2 140h182v151H2z" fill="#0c3143" opacity=".50"/>'}
      ${current ? '<path d="M12 286v-7m0 7h35m92 0h35v-7" fill="none" stroke="#a9f7df" stroke-width="2" opacity=".75"/>' : ''}
     </g>`
    })
    .join('')
  const bulkheads = order
    .slice(1)
    .map(
      (_, col) => `<g transform="translate(${edge(col + 1)} 0)">
      <path d="M-7 139h14v153H-7z" fill="#526c70"/><path d="M-7 140v152m14-152v152" stroke="#9bb0a6" stroke-width="1.5"/>
      <path class="hatch-frame" d="M-17 289v-56q0-9 9-9H8q9 0 9 9v56z" fill="#223d44" stroke="#698687" stroke-width="4"/>
     </g>`,
    )
    .join('')
  const diverX = edge(order.indexOf(interior.current)) + bay / 2
  return `<svg class="elevation-art" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sea-haze" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#499eaa"/><stop offset=".56" stop-color="#245f77"/><stop offset="1" stop-color="#112e43"/></linearGradient>
      <linearGradient id="room-wall" x2="0" y2="1"><stop stop-color="#a59776"/><stop offset="1" stop-color="#87816a"/></linearGradient>
      <linearGradient id="room-wall-off" x2="0" y2="1"><stop stop-color="#577683"/><stop offset="1" stop-color="#4c5e66"/></linearGradient>
      <linearGradient id="window-water" x2="0" y2="1"><stop stop-color="#86d9cb"/><stop offset="1" stop-color="#387e94"/></linearGradient>
      <linearGradient id="lamp-light" x2="0" y2="1"><stop stop-color="#ffd69a" stop-opacity=".86"/><stop offset="1" stop-color="#ffd69a" stop-opacity="0"/></linearGradient>
    </defs>
    <path d="M0 0h1040v410H0z" fill="url(#sea-haze)"/>
    <path d="M40 0h33l153 322h-68zM363 0h24l123 291h-45zM852 0h42L782 307h-61z" fill="#c8f8df" opacity=".09"/>
    ${skyline}
    <path d="M0 366q75-25 164-12t170 0q205-35 378 3t328-9v62H0z" fill="#173c4c"/>
    <path d="M0 386q138-36 300-18t250 12q228-30 490 6v24H0z" fill="#102d3e"/>
    <g fill="#c2f6ea">${particles}</g>
    <g fill="none" stroke="#8ddacc" opacity=".65"><circle cx="38" cy="213" r="5"/><circle cx="28" cy="193" r="3"/><circle cx="43" cy="174" r="6"/><circle cx="1010" cy="212" r="4"/><circle cx="997" cy="187" r="6"/><circle cx="1016" cy="159" r="3"/></g>
    <ellipse cx="520" cy="352" rx="486" ry="28" fill="#092734" opacity=".68"/>
    <path d="M58 306h924v30l-934 5z" fill="#3e565d"/><path d="M75 335h34v32H75zm192 0h29v24h-29zm243 0h29v29h-29zm238 0h29v24h-29zm181 0h34v31h-34z" fill="#304951"/>
    <path d="M48 131h944v174H48z" fill="#425d63"/>
    ${roomsArt}${bulkheads}
    <path d="M40 130l22-19h258l11-15h378l11 15h258l22 19v10H40z" fill="#586f73" stroke="#acc3b5" stroke-width="2"/>
    <path d="M49 130h942M333 105h374M57 300h925" stroke="#b0c3b4" opacity=".76" stroke-width="3"/>
    <path d="M49 291h942v13H49z" fill="#425c64"/>
    <path d="M66 306h908" stroke="#78918c" stroke-width="3" stroke-dasharray="21 6"/>
    <path d="M493 307h54l-7 13h-40z" fill="#bf925a"/>
    <path d="M374 111v-26h33v26m240 0V83h32v28" fill="#526e73" stroke="#7d9b97" stroke-width="3"/>
    <path d="M388 86V69h35v9m240 5V66h24v9" fill="none" stroke="#7d9b97" stroke-width="5"/>
    <rect x="463" y="109" width="114" height="21" rx="3" fill="#354f59" stroke="#97aaa0"/>
    <text x="520" y="123" text-anchor="middle" fill="#c9ddcd" font-size="10" font-weight="700" letter-spacing="2.5">PUMP STATION</text>
    <g class="room-diver" data-room="${interior.current}" transform="translate(${diverX} 272)" stroke="#273d43" stroke-width="2">
      <ellipse cy="19" rx="14" ry="3" fill="#2d4547" stroke="none"/><rect x="-11" y="-3" width="7" height="18" rx="3" fill="#9eb7b1"/>
      <path d="M-5 4h11v10l3 4H1l-2-7-2 7h-7l4-6z" fill="#d78545"/><rect x="-8" y="-13" width="17" height="18" rx="7" fill="#f6bf70"/>
      <path d="M0-9h8v7H0z" fill="#80cfcb"/><path d="M-6 8h12" stroke="#f9d798"/>
    </g>
    <g transform="translate(34 367)">${kelp}</g><g transform="translate(163 382) scale(.53)">${kelp}</g>
    <g transform="translate(990 374) scale(-1.08 1.00)">${kelp}</g><g transform="translate(1024 381) scale(.58)">${kelp}</g>
    </svg>`
}

export function sideview(interior: Interior) {
  const labels = order
    .map((id, column) => {
      const visited = interior.visited.has(id)
      const current = interior.current === id
      return `<div class="bay-label${current ? ' here' : ''}" data-room="${id}" style="${position(edge(column) + bay / 2, 50)}" ${current ? 'aria-current="location"' : ''}>${visited ? rooms[id] : '未探索'}</div>`
    })
    .join('')
  const controls = doorIndices.map((index, column) => {
      const to = interior.neighbor(index)
      const opened = interior.opened.has(index)
      const leftward = interior.current === order[column + 1]
      const direction = leftward ? 'back' : 'arrow'
      const label = to === undefined
        ? '非相邻房门'
        : !interior.visited.has(to)
          ? `探索${leftward ? '左' : '右'}侧房间`
          : `${to === 0 ? '返回' : '前往'}${rooms[to]}`
      return `<button type="button" class="hatch${opened ? ' open' : ''}" data-id="door${index}"
      style="${position(edge(column + 1), 260)}" ${to === undefined ? 'disabled' : ''}
      aria-label="${label}"><span class="hatch-face" aria-hidden="true">${opened && to !== undefined ? icon(direction) : '门'}</span></button>`
    })
    .join('')
  return `<section class="elevation" aria-label="沿海泵站建筑侧面">${structure(interior)}${labels}${controls}</section>`
}
