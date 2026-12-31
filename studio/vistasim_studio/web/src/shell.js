import { icon } from './icons.js'
import { t, changeLanguage, cameraNames } from './locale.js'
export const $ = (id) => document.getElementById(id)
export const all = (q, node = document) => Array.from(node.querySelectorAll(q))
export const text = (id, s) => {
  const a = $(id)
  if (a && a.textContent !== String(s)) a.textContent = s
}
export const element = (tag, cls = '', value = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = value
  return e
}
export const iconButton = (id, name, title) =>
  `<button type="button" id="${id}" aria-label="${title}" title="${title}" class="icon">${icon(name)}</button>`
export const withIcon = (id, name, label) => {
  $(id).replaceChildren()
  $(id).insertAdjacentHTML('afterbegin', icon(name, 16))
  $(id).append(document.createTextNode(label))
}
export function header(lab = false) {
  const links = [
    ['collect', 'capture', t('Studio', '操作台'), '/'],
    ['simple', 'cube', t('Compact', '精简界面'), '/simple.html'],
  ]
  return `<header class="mast">
 <a class="brand" href="/" title="${t('Explore scenes', '浏览场景库')}" aria-label="VistaSim Studio">VistaSim<span>Studio</span><small>An Agentic World Compiler for Physical AI</small></a>
 <nav aria-label="${t('Workspace', '工作区')}">${links.map(([id, i, label, url]) => `<a href="${url}" id="${id}" ${id === (typeof lab === 'string' ? lab : lab ? 'lab' : 'collect') ? 'aria-current="page"' : ''}>${icon(i, 17)}${label}</a>`).join('')}</nav>
 <div class="utilities">
 <span class="connection" id="network"><i class="dot"></i><span id="connection">${t('Local', '本机')}</span></span>
 <button id="locale" title="${t('切换为中文', 'Switch to English')}" lang="${t('zh', 'en')}">${icon('language', 17)}${t('中文', 'EN')}</button>
 ${iconButton('theme', 'moon', t('Change theme', '切换主题'))}
 ${iconButton('help', 'help', t('Help & shortcuts', '帮助与快捷键'))}
 </div></header>`
}
export const close = () =>
  `<button class="icon close" aria-label="${t('Close', '关闭')}" data-close>${icon('close')}</button>`
export const footer = () => `<footer>
 <span id="physicsTag">MuJoCo　/　Physics 2.1</span>
 <span class="credit">Zip-NeRF &amp; SMERF　·　KevinXu02　·　CC BY 4.0</span>
 <span>VistaSim Studio　·　0.1 RC1</span></footer>`
export function bindShell(lab = false, guide) {
  const dlg = element('dialog', 'guide')
  const rows = guide.rows
  dlg.innerHTML = `<div class="row"><h2>${t('Studio guide', '使用指南')}</h2>${close()}</div>${rows.map(([a, b]) => `<div class="guide-row"><b>${a}</b><span>${b}</span></div>`).join('')}
 <p class="muted">${guide.note}</p>`
  document.body.append(dlg)
  for (const dlg of all('dialog')) {
    const h = dlg.querySelector('h2')
    if (!h) continue
    h.id = (dlg.id || 'guide') + '-title'
    dlg.setAttribute('aria-labelledby', h.id)
  }
  for (const b of all('.stripToggle'))
    b.onclick = () => {
      const hidden = b.closest('.sensors').classList.toggle('folded')
      b.setAttribute('aria-expanded', String(!hidden))
    }
  $('locale').onclick = changeLanguage
  $('help').onclick = () => dlg.showModal()
  function theme(mode) {
    document.documentElement.dataset.theme = mode
    $('theme').innerHTML = icon(mode === 'dark' ? 'sun' : 'moon')
    localStorage.setItem('vistasim.theme', mode)
  }
  theme(localStorage.getItem('vistasim.theme') || localStorage.getItem('simengine.theme') || 'light')
  $('theme').onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')
  addEventListener('keydown', (e) => {
    if (
      e.key === '?' &&
      !e.target.matches('input,textarea,select') &&
      !document.querySelector('dialog[open]')
    )
      dlg.showModal()
  })
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-close]')
    if (btn) btn.closest('dialog')?.close()
  })
}
export function cameraStrip(id = 'sensors') {
  return `<section class="sensors">
 <div class="row sensor-label"><h3>${icon('camera', 17)}${t('Onboard cameras', '机载相机')}</h3>
 <span class="sensor-meta"><button class="stripToggle" type="button" aria-expanded="true" title="${t('Toggle camera strip', '收起或展开机载相机')}">${icon('down', 14)}</button>RGB <i></i> 640 × 480 <i></i> <span id="sync">${t('3 views', '三路视角')}</span></span></div>
 <div id="${id}" class="views">${cameraNames.map((s, i) => `<button class="cam" aria-pressed="false" aria-label="${s}"><span class="cam-id"><b>0${i + 1}</b>${s}</span>${icon('expand', 15)}</button>`).join('')}</div></section>`
}
export function cameraImage(btn, img) {
  btn.querySelector('img')?.remove()
  btn.prepend(img)
}
export function loading() {
  return `<div id="progress" class="veil"><span class="brand-mark" aria-hidden="true"></span><b id="message">${t('Preparing the simulation', '正在准备仿真环境')}</b><i></i><button class="outline" id="live" hidden>Studio</button><button class="outline" hidden id="retry">${t('Retry', '重试')}</button></div>`
}
export async function fullscreen() {
  if (document.fullscreenElement) return document.exitFullscreen()
  const desk = $('stage').closest('.desk')
  const target = desk?.querySelector('#panel:not([hidden])') && matchMedia('(min-width:901px)').matches ? desk : $('stage')
  if (target.requestFullscreen) return target.requestFullscreen()
  const theater = document.querySelector('.theater')
  if (theater) theater.classList.remove('theater')
  else target.classList.add('theater')
}
