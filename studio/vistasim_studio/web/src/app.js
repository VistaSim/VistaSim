import { layout } from './panels.js'
import { $, bindShell, fullscreen } from './shell.js'
import { t } from './locale.js'

$('app').innerHTML = layout()
bindShell(false, {
  rows:[
    [t('Drag', '拖动'),t('Drag an object to move it. Hold Shift to orbit over an object.', '拖动物体可移动它。按住 Shift 在物体上拖动可旋转视角。')],
    [t('Materials','柔性物体'),t('Choose a towel, sponge or cable and click Focus. Drag the surface and scroll to change depth.', '选择毛巾、海绵或线缆并点击定位。拖动表面，滚轮调整深度。')],
    [t('Fixtures','场景装置'),t('Choose a fixture in the viewport, then focus or operate it. Estimated water flow follows valve travel.', '在视窗里选择装置，定位并操作。水流量由阀门行程估算。')],
    [t('Pour','倒水'),t('Hold Alt / Option and scroll while dragging an open cup or bowl to tilt it. Select a vessel to monitor its estimated contents.', '拖动杯或碗时，按住 Alt / Option 滚动滚轮使其倾斜。可在装置栏选择容器查看估算水量。')],
    ['W A S D', t('Walk or sidestep in Follow view. Move the camera in Orbit view.', '跟随视角下前后行走或侧步，全景视角下移动相机。')],
    ['↑ ↓ ← →', t('Lean or turn in Follow view. Look around in Orbit view.', '跟随视角下弯腰或转向，全景视角下转动相机。')],
    ['Q / E · R · F',t('Lower or raise camera, reset view, toggle fullscreen.', '下降或升高相机、重置视角、切换全屏。')],
    [t('Body','身体'),t('Hold a button to walk in any view. Release to finish stepping. Stand upright resets the waist and crouch in place.', '任意视角下长按面板按钮行走，松开后双脚落地。点击“恢复站姿”在原地站直并将腰部回正。')],
    [t('Cameras','机载相机'),t('Select a camera to enlarge it. Click again to exit.', '点击相机查看大图，再点一次返回。')],
    [t('Robot','机器人'),t('Select a prop and place G1 nearby. Drag the XY pad, adjust height with Z, then rotate the wrist or close the hand.', '选好物体后将 G1 放到旁边。拖动 XY 网格调整手的位置，Z 控制高度，再转动手腕或合拢手指。')]
  ],
  note:t('Simulated kinematic walking. Check the floor and clearance before stepping.','仿真采用运动学步态。行走前请检查地面和周围空间。')
})
$('simple').href = '/simple.html'+location.search+location.hash
$('help').setAttribute('aria-label',t('Help','帮助'))
$('full').onclick = $('exitFull').onclick = fullscreen
window.addEventListener('keydown',e=>{
  if (e.target.closest('select,textarea,dialog,input')) return
  if (e.code==='KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) fullscreen()
})
$('hint').textContent = t('Drag to orbit or move objects · WASD moves camera · ? for help','拖动环视或移动物体 · WASD 移动相机 · ? 帮助')
await import('../app.js')
