import { t } from './locale.js'
import { icon } from './icons.js'
import { header, footer, iconButton, cameraStrip, loading } from './shell.js'

// Use native selects so keyboard navigation and the platform menu still work.
function picker(id, label, symbol) {
  return `<div class="picker picker-${id}">
    ${symbol ? icon(symbol, 17) : ''}
    <select id="${id}" aria-label="${label}"></select>
    ${icon('down', 16)}
  </div>`
}

export function layout() {
  const focus = t('Focus', '定位')
  const reset = t('Reset scene', '复位场景')
  return `${header()}
 <main class="desk">
 <div class="scene-bar">
 ${picker('scenes', t('Scene', '场景'), 'cube')}
 <div class="scene-objects">
   <label for="object">${icon('layers', 17)}<span>${t('Objects', '场景物体')}</span><small id="count"></small></label>
   ${picker('object', t('Movable object','可动物体'))}
   <button class="outline" id="focus" aria-label="${focus}" title="${focus}">${icon('focus',16)}<span>${focus}</span></button>
 </div>
 <div class="scene-state">
   <small id="stepInfo">${t('Steps', '控制步')} <span id="step">0</span></small>
   <button class="outline" id="reset" aria-label="${reset}" title="${reset}">${icon('refresh',15)}<span>${reset}</span></button>
 </div>
 <div class="tools">
 <button class="outline" id="fit" hidden>${t('Fitted light','拟合光照')}</button>
 ${picker('camera', t('Camera','机位'))}
 <div class="selection" id="views">${[
   ['follow', 'eye', t('Follow', '跟随')],
   ['top', 'top', t('Top', '俯视')],
   ['free', 'orbit', t('Orbit', '全景')],
 ]
   .map(
     ([key, ic, s]) =>
       `<button id="${key}" title="${s}" aria-label="${s}">${icon(ic, 16)}<span>${s}</span></button>`,
   )
   .join('')}</div>
 ${iconButton('full', 'expand', t('Fullscreen · F', '全屏 · F'))}</div></div>
 <section class="workbench">
 <div class="stage" id="stage"><canvas id="viewport" tabindex="0" aria-label="${t('Interactive 3D simulation', '交互式 3D 仿真')}"></canvas>
 <div class="hud clock"><i></i><b id="hudName">${t('Simulation', '仿真')}</b><time id="simclock">00:00.0</time></div>
 <div class="hud" id="pose">X 0.00　Y 0.00　0°</div>
 <div class="viewport-help" id="hint"></div>
 <button class="hud" id="exitFull" aria-label="${t('Exit full screen', '退出全屏')}">${icon('expand')}</button>
 ${loading()}</div>
 ${cameraStrip()}
 </section>
 <aside id="sidebar">
 <div role="alert" id="error" hidden></div>
 <section id="studioPanel" class="mode">
 <div class="robot-summary">
 <div class="robot-line">
 <span class="portrait"><img id="portrait" src="/media/g1.png" alt=""></span>
 <div><b>Unitree G1</b><small>${t('BrainCo hands', 'BrainCo 灵巧手')}</small></div>
 <span class="state" role="status"><i id="led" class="dot"></i><b id="health"></b></span></div>
 <div id="placement" hidden>
 <button class="primary" id="place">${t('Place near object','放到物体旁')}</button>
 <button class="outline" id="recommended" hidden>${t('Walk start','推荐站位')}</button>
 <button class="outline" id="remove" hidden>${t('Remove','移除')}</button>
 </div>
 </div>
 <small id="note" role="status"></small>
 <div id="panel" hidden></div>
 </section></aside></main>
 ${footer()}`
}
