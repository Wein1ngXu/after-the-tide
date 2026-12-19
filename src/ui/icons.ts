// 24 单位的线条图标，按标识集中管理。
const paths: Record<string, string> = {
  iso: 'M12 2 2 7.5 12 13l10-5.5Z M2 7.5v9L12 22l10-5.5v-9M12 13v9',
  section: 'M2 12h20M4 9V6h5V3h6v3h5v3M6 15v5h12v-5M10 16h4',
  floor: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  steel: 'M3 5h18v3H3zM9 8v8h6V8M3 16h18v3H3z',
  chip: 'M6 6h12v12H6zM9 9h6v6H9zM8 3v3m4-3v3m4-3v3M8 18v3m4-3v3m4-3v3M3 8h3m-3 4h3m-3 4h3m12-8h3m-3 4h3m-3 4h3',
  dive: 'M12 2v11m-5-5 5 5 5-5M2 16q2-2 5 0t5 0 5 0 5 0M2 21q2-2 5 0t5 0 5 0 5 0',
  rotate: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  remove: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M10 5 3 12l7 7M3 12h18',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  check: 'M3 12l6 6L21 6',
  logo: 'M2 13 Q5 9 10 12T22 12 M2 18 Q5 14 10 17T22 17 M6 8a6.6 6.6 0 0 1 12 0',
}
export const icon = (id: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`
// 货架缩略图与场景共用工业配色。
export function partIcon(id: string) {
  const sounder =
    '<path d="M7 29h35l-3 6H8z" fill="#718c9b"/><path d="M10 8h26v25H9z" fill="#3b566a"/><path d="M8 5h28l4 3H8z" fill="#7292a0"/><path d="M12 12h20v11H12z" fill="#123843"/><path d="m14 19 5-2 4 2 3-5 4 3" fill="none" stroke="#83ffdd" stroke-width="1.8"/><path d="M14 27h12m-12 3h7" stroke="#95b3b9" stroke-width="1.4"/><path d="M38 13v14m-4-13h8m-9 13h10" stroke="#eab75b" stroke-width="2.8"/><circle cx="29" cy="27" r="1.5" fill="#81eac5"/>'
  const tank =
    '<ellipse cx="24" cy="29" rx="12" ry="5" fill="#9fbdc7"/><path fill="#dce3da" d="M12 10h24v18q-12 10-24 0Z"/><path fill="#eb673d" d="M12 15q12 8 24 0v6q-12 8-24 0Z"/><ellipse cx="24" cy="10" rx="12" ry="5" fill="white"/><ellipse cx="24" cy="9" rx="6" ry="3" fill="#577387"/>'
  const solar =
    '<path d="M21 19v10l-8 3m12-8 9 4" fill="none" stroke="#adcdd4" stroke-width="3"/><g transform="matrix(1 -.24 .45 .74 3 14)" stroke="#afdafa"><rect width="33" height="24" fill="#236cb2" stroke-width="2"/><path d="M8 0v24m8-24v24m8-24v24M0 8h33M0 16h33"/></g>'
  const box = `<path d="m3 12 28-8 14 7-28 8Z" fill="currentColor"/><path d="M3 12l14 7v16L3 28Z" fill="currentColor"/><path d="M17 19l28-8v16l-28 8Z" fill="currentColor"/><path d="M3 12l14 7v16L3 28Z" opacity=".34"/><path d="M17 19l28-8v16l-28 8Z" opacity=".15"/>`
  return `<svg viewBox="0 0 48 38" style="color:${id === 'home' ? '#e4f1ee' : id === 'cargo' ? '#ff7643' : '#86bdcf'}">${id === 'sounder' ? sounder : id === 'solar' ? solar : id === 'plant' || id === 'post' ? tank : box + (id === 'home' ? '<path fill="#205365" d="M18 22l25-7v6l-25 7z"/><path fill="#f68443" d="M7 19l6 3v10l-6-3z"/>' : '<path d="M21 20v12m5-13v12m5-14v12m5-13v12m5-14v12" stroke="#213747" opacity=".54" stroke-width="1.7"/>')}</svg>`
}
