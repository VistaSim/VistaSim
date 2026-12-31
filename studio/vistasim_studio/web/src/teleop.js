import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const digits = ['thumb','index','middle','ring','pinky']
const deg = 180 / Math.PI
const axes = ['roll','pitch','yaw']
// Slider ID, body command, display units per SI unit, maximum change per tick.
const posture = [
  ['lean','lean',deg,.025],
  ['twist','twist',deg,.045],
  ['waistRoll','roll',deg,.025],
  ['crouch','crouch',100,.004],
]

function markup(t, demo) {
  const range = (id, label, min, max, value) => `
    <label class="control-line"><span>${label}<output id="${id}Value" for="${id}"></output></span>
    <input id="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" value="${value}"></label>`
  const names = [t('Thumb','拇指'), t('Index finger','食指'), t('Middle finger','中指'), t('Ring finger','无名指'), t('Little finger','小指')]
  const drive = [
    ['arrowleft','←',t('Turn left','左转')],['w','W',t('Forward','前进')],['arrowright','→',t('Turn right','右转')],
    ['a','A',t('Step left','左跨')],['s','S',t('Back','后退')],['d','D',t('Step right','右跨')],
  ]
  const home = t('Return G1 to its starting pose','机器人归位，保留场景物体位置')
  const pad = t('Hand position. Drag or use arrows to move in X and Y.','手部位置。拖动或用方向键调整 X 和 Y。')
  return `
    <div class="tele-head">
      <h2><button id="foldTeleop" aria-expanded="true" title="${t('Collapse or expand controls','收起或展开控制面板')}">${icon('cube',21)}${t('Teleoperation','遥操作')}</button></h2>
      <div class="tele-tabs" role="group" aria-label="${t('Robot part','控制部位')}">
        <button id="body">${t('Body','身体')}</button>
        <button id="left">${t('Left arm','左臂')}</button>
        <button id="right">${t('Right arm','右臂')}</button>
      </div>
      <button id="home" title="${home}" aria-label="${home}">${icon('refresh',17)}</button>
    </div>
    <div id="armControls">
      <div class="arm-grid">
        <div class="position-control">
          <div class="tele-label">${t('Position','位置')}<span>Z</span></div>
          <div class="pad-row">
            <div id="xy" tabindex="0" role="group" aria-label="${pad}" title="${pad}">
              <span class="grid-y">Y</span><span class="grid-x">X</span>
              <i id="xyTarget" hidden></i><i id="xyActual"></i>
            </div>
            <input id="height" type="range" min="480" max="1540" value="930" step="5"
                   aria-label="${t('Hand height','手部高度')}" aria-orientation="vertical">
          </div>
        </div>
        <div class="wrist-control">
          <div class="tele-label">${t('Wrist','手腕')}</div>
          ${range('roll', t('Roll','滚转'),-113,113,0)}
          ${range('pitch', t('Pitch','俯仰'),-92,92,0)}
          ${range('yaw', t('Yaw','偏航'),-92,92,0)}
        </div>
        <div class="finger-control">
          <div class="tele-label">${t('Fingers','手指')}</div>
          <div class="finger-row">
            <canvas id="handView" width="180" height="200" aria-hidden="true"></canvas>
            <div class="digits">${digits.map((id,i)=>`
              <label title="${names[i]}">
                <span aria-hidden="true">${'TIMRL'[i]}</span>
                <input id="${id}" aria-label="${names[i]}" type="range" min="0" max="100" value="0">
              </label>`).join('')}
            </div>
          </div>
        </div>
      </div>
      <div class="closure">${range('closure', t('Hand closure','手指闭合度'),0,100,0)}</div>
    </div>
    <div id="bodyControls" hidden>
      <div class="tele-label">${t('Walk & turn','行走与转向')}<small id="gaitStatus" role="status"></small></div>
      <div class="tele-drive">${drive.map(([key, glyph, action]) => `
        <button data-key="${key}" aria-label="${action}"><kbd>${glyph}</kbd>${action}</button>`).join('')}</div>
      <small class="walk-hint">${$('follow') ? t('Hold to walk · Use keys in Follow view','长按连续行走 · 跟随视角可用键盘') : t('Hold a button to walk','长按按钮连续行走')}</small>
      ${range('driveSpeed', t('Walking speed','行走速度'),5,40,20)}
      <div class="tele-label posture-head">${t('Posture','身体姿态')}
        <button id="upright" title="${t('Stand upright here','保持当前位置，恢复直立')}">${icon('refresh',14)}${t('Stand upright','恢复站姿')}</button>
      </div>
      <div class="posture-grid">
        ${range('lean', t('Waist pitch','腰部俯仰'),-29,29,0)}
        ${range('twist', t('Waist yaw','腰部旋转'),-90,90,0)}
        ${range('waistRoll', t('Waist roll','腰部侧倾'),-29,29,0)}
        ${range('crouch', t('Crouch','下蹲深度'),0,10,0)}
      </div>
    </div>
    <div id="contacts" role="status" hidden></div>
    <div class="tele-footer">
      <div class="tele-actions">
        <button id="motion">${demo ? t('Pick & place','抓取与放置') : t('Focus hand','定位手部')}</button>
        <button id="toggleHand"></button>
      </div>
      <details name="tele-adjust" class="fine"><summary>${t('Fine adjustment','精细调节')}<span id="coordinates"></span></summary>
        <div class="jog" id="jog"></div>
      </details>
      <details name="tele-adjust" class="joints"><summary>${t('Joint control','关节控制')}</summary>
        <div class="joint-row">
          <select id="joint" aria-label="${t('Robot joint','机器人关节')}"></select>
          <div id="articulate"></div>
        </div>
      </details>
    </div>`
}

// Coordinates are measured from the robot base, even after translation or yaw.
function localTip(f, side) {
  const [x,y,angle] = f.q, [px,py,z] = f.tips[side]
  const c = Math.cos(angle), s = Math.sin(angle)
  return [c*(px-x)+s*(py-y), c*(py-y)-s*(px-x), z-f.controls.body.floorZ]
}

export function teleop({t, demo, wake, cancel, home, action, redraw}) {
  $('panel').innerHTML = markup(t, demo)
  let frame, side = 'right', tab = side, pointer, target = {}
  const support = {
    both:t('Both feet','双脚支撑'), left:t('Left foot','左脚支撑'),
    right:t('Right foot','右脚支撑'), none:t('No support','双脚离地')
  }
  const blocked = {
    obstacle:t('Path blocked','遇到障碍物'), floor:t('No foothold','无落脚点'),
    limit:t('Joint limit','达到关节限位')
  }
  const pad = $('xy')
  const bounds = () => [[.04,.68],side==='right' ? [-.52,.12] : [-.12,.52]]
  const toGrid = p => bounds().map(([lo,hi],i) => clamp((p[i]-lo)/(hi-lo),0,1))
  function dot(node,p) {
    const [u,v] = toGrid(p)
    node.style.left = (u*100)+'%'
    node.style.top = ((1-v)*100)+'%'
  }
  function paint(id, value, suffix='°') {
    const input = $(id)
    input.value = Math.round(value)
    const label = id==='driveSpeed' ? (value/100).toFixed(2)+' m/s' : input.value+suffix
    const output = $(id+'Value')
    if (output) output.textContent = label
    input.style.setProperty('--fill', ((input.value-input.min)/(input.max-input.min)*100)+'%')
    input.setAttribute('aria-valuetext',label)
  }
  function update(f) {
    frame=f
    if (!f?.robot) return
    const {limits,body} = f.controls, hand = f.controls[side]
    const messages=[]
    for (const arm of [side,side==='left'?'right':'left']) {
      const label=arm==='left' ? t('Left','左手') : t('Right','右手')
      const grip=f.controls[arm].contacts
      const limit=f.limited?.[arm], touch=f.touch?.[arm]
      if (grip.length) messages.push(label+t(' finger contact','指间接触')+' · '+grip.join(', '))
      else if (limit) messages.push(label+t(' blocked','受阻')+' · '+limit)
      else if (touch) messages.push(label+t(' touching','接触')+' · '+touch)
    }
    const status=$('contacts'), messageText=messages.join('  /  ')
    status.hidden=!messageText
    if (status.textContent!==messageText) status.title=status.textContent=messageText
    const p = localTip(f,side)
    dot($('xyActual'),p)
    $('xyTarget').hidden=!target.xy
    if (target.xy) dot($('xyTarget'),target.xy)
    $('height').value = 1000*(target.z ?? p[2])
    $('height').style.setProperty('--fill',(($('height').value-480)/1060*100)+'%')
    $('height').title = (p[2]*100).toFixed(1)+' cm'
    $('height').setAttribute('aria-valuetext',$('height').title)
    $('coordinates').textContent=p.map(v=>Math.round(v*100)).join(' / ')+' cm'
    p.forEach((n,i)=>$('axis'+i).textContent=n.toFixed(3)+' m')
    const slider = (id,value,lim,scale=deg) => {
      $(id).min=Math.ceil(lim[0]*scale)
      $(id).max=Math.floor(lim[1]*scale)
      paint(id,(target[id] ?? value)*scale,id==='crouch'?' cm':'°')
    }
    axes.forEach((id,i)=>slider(id,hand.wrist[i],limits[side][i]))
    for (const [id,key,scale] of posture) slider(id,body[key],limits[key],scale)
    const gait=$('gaitStatus')
    const message=blocked[body.blocked] || support[body.support]
    if (gait.textContent!==message) gait.textContent=message
    gait.classList.toggle('moving',body.walking)
    gait.classList.toggle('blocked',!!body.blocked || body.support==='none')
    for (const id of digits) paint(id,100*(target[id] ?? hand.fingers[id]),'%')
    const closure=target.closure ?? hand.closure
    paint('closure',100*closure,'%')
    $('toggleHand').textContent=hand.contacts.length ? t('Release','松手') :
      shouldOpen() ? t('Open hand','张开手') : t('Close hand','合拢手')
  }

  // Keep one latest goal per control. Each step starts from MuJoCo feedback.
  // Bound unsuccessful IK attempts at the edge of the workspace.
  function aim(values) {
    cancel()
    if ('closure' in values) {
      for (const id of digits) delete target[id]
    } else if (digits.some(id=>id in values)) delete target.closure
    Object.assign(target,values)
    if (values.xy || values.z!==undefined) {
      target.budget=55
      target.stalled=0
      target.distance=Infinity
    }
    if (posture.some(([id])=>id in values)) target.lastPosture={}
    update(frame)
    wake()
  }
  function next() {
    if (!frame?.robot) return null
    const hand=frame.controls[side], cmd={}
    function approach(id, current, step) {
      const d=target[id]-current
      if (Math.abs(d)<=step) {
        const end=target[id]
        delete target[id]
        return end
      }
      return current+Math.sign(d)*step
    }
    if (target.xy || target.z!==undefined) {
      const p=localTip(frame,side)
      const diff=[...(target.xy || p.slice(0,2)),target.z ?? p[2]].map((v,i)=>v-p[i])
      const distance=Math.hypot(...diff)
      target.stalled=distance>target.distance-.0004 ? target.stalled+1 : 0
      target.distance=distance
      if (distance<.0015 || target.stalled>=4 || --target.budget<=0) {
        delete target.xy
        delete target.z
        update(frame)
      } else cmd.move=diff.map(v=>v*Math.min(1,.012/distance))
    }
    if (axes.some(id=>id in target))
      cmd.wrist=axes.map((id,i)=>id in target ? approach(id,hand.wrist[i],.10) : hand.wrist[i])
    if ('closure' in target) cmd.grip=1-approach('closure',hand.closure,.12)
    for (const id of digits) {
      if (id in target) {
        cmd.fingers ??= {}
        cmd.fingers[id]=approach(id,hand.fingers[id],.12)
      }
    }
    for (const [id,key,,step] of posture) {
      if (!(id in target)) continue
      const current=frame.controls.body[key]
      // Stop requesting a pose when a collision or a joint limit rejects it.
      if (target.lastPosture[id]===current) delete target[id]
      else {
        target.lastPosture[id]=current
        cmd[key]=approach(id,current,step)
      }
    }
    return Object.keys(cmd).length ? {...cmd,side} : null
  }
  function stop() {
    pointer=null
    target={}
    update(frame)
  }
  function select(name) {
    cancel()
    stop()
    tab=name
    $('foldTeleop').setAttribute('aria-expanded','true')
    if (tab!=='body') side=tab
    for (const key of ['body','left','right'])
      $(key).setAttribute('aria-pressed',String(key===tab))
    if (tab==='body') $('panel').querySelector('.fine').open=false
    $('armControls').hidden=tab==='body'
    $('bodyControls').hidden=tab!=='body'
    $('panel').querySelector('.tele-actions').hidden=tab==='body'
    update(frame)
    redraw()
  }
  function xyAt(e) {
    const rect=pad.getBoundingClientRect()
    return [(e.clientX-rect.left)/rect.width,1-(e.clientY-rect.top)/rect.height]
  }
  function drag(e) {
    if (pointer?.id!==e.pointerId) return
    const p=xyAt(e)
    aim({xy:bounds().map(([lo,hi],i)=>lo+clamp(p[i]+pointer.offset[i],0,1)*(hi-lo))})
  }
  pad.onpointerdown=e=>{
    if (e.button!==0 || pointer) return
    pad.setPointerCapture(e.pointerId)
    const pos=xyAt(e), current=toGrid(localTip(frame,side))
    const offset=current.map((n,i)=>n-pos[i])
    pointer={id:e.pointerId,offset:Math.hypot(...offset)*pad.clientWidth<12 ? offset : [0,0]}
    drag(e)
  }
  pad.onpointermove=drag
  pad.onlostpointercapture=()=>{pointer=null}
  pad.onkeydown=e=>{
    const delta={ArrowUp:[0,1], ArrowDown:[0,-1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[e.key]
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    const p=target.xy || localTip(frame,side)
    aim({xy:delta.map((d,i)=>p[i]+d*.005)})
  }
  for(const id of ['body','left','right']) $(id).onclick=()=>select(id)
  for(const id of axes) $(id).oninput=()=>aim({[id]:$(id).valueAsNumber/deg})
  for(const [id,,scale] of posture) $(id).oninput=()=>aim({[id]:$(id).valueAsNumber/scale})
  $('height').oninput=()=>aim({z:$('height').valueAsNumber/1000})
  for (const id of ['closure',...digits]) $(id).oninput=()=>aim({[id]:$(id).valueAsNumber/100})
  function shouldOpen() {
    return frame.controls[side].contacts.length || $('closure').valueAsNumber>50 ||
      (frame.limited?.[side] && $('closure').valueAsNumber>0)
  }
  $('toggleHand').onclick=()=>aim({closure:shouldOpen() ? 0 : 1})
  $('upright').onclick=()=>aim({lean:0,twist:0,waistRoll:0,crouch:0})
  $('driveSpeed').oninput=()=>paint('driveSpeed',$('driveSpeed').valueAsNumber)
  $('driveSpeed').oninput()
  $('foldTeleop').onclick=()=>{
    const expanded=$('foldTeleop').getAttribute('aria-expanded')==='true'
    $('foldTeleop').setAttribute('aria-expanded',String(!expanded))
    redraw()
  }
  $('home').onclick=home
  $('motion').onclick=action
  select(tab)
  return {update,next,stop,get side(){return side}}
}
