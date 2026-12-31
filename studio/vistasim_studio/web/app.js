import * as T from 'three'
import { bindMaterials, fixtureControls } from './src/materials.js'
import { Room } from './render/room.js'
import { cad } from './render/cad.js'
import { workbench } from './workbench.js'
import { walkingStart } from './src/starts.js'
import { handPreview } from './src/hand.js'
import { teleop } from './src/teleop.js'

const el = id => document.getElementById(id)
const studio = !!el('studioPanel')
const {t} = studio ? await import('./src/locale.js') : {t:en=>en}
const canvas = el('viewport')
let sensors
const vec = (...args) => new T.Vector3(...args)
const options = new URLSearchParams(location.search)
const high = options.get('light') === 'hd'
const reference = options.get('light') === 'fit'
const pressed = (id, state) => el(id).setAttribute('aria-pressed', String(state))
const api = async data => {
  const response = await fetch('/api/action', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}
function fail(error) {
  console.error(error)
  el('progress').hidden = false
  el('message').textContent = error.message || 'Unable to load this scene.'
  el('retry').hidden = false
  el('live').hidden = !(high || reference)
  el('health').textContent = 'Disconnected'
  el('health').className = ''
}
function switchView(light=null, key=location.hash.slice(1)) {
  const url = new URL(location.href)
  if (light) url.searchParams.set('light',light)
  else url.searchParams.delete('light')
  url.hash = key
  location.assign(url)
}
el('retry').onclick = () => location.reload()
el('live').onclick = () => switchView()
el('fit').onclick = () => switchView(reference ? null : 'fit')
window.addEventListener('hashchange', () => location.reload())

function moveNode(node, p) {
  node.position.fromArray(p)
  node.quaternion.set(p[4],p[5],p[6],p[3]).normalize()
}

function setupViews(room, session, demo) {
  const {orbit:camera, controls, renderer} = room
  controls.minDistance = .034
  controls.maxDistance = 40
  controls.maxPolarAngle = Math.PI-.01
  camera.far = 90
  renderer.setPixelRatio(Math.min(1.6, devicePixelRatio))
  const resize = () => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    camera.aspect = canvas.clientWidth / Math.max(1,canvas.clientHeight)
    camera.updateProjectionMatrix()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  const selector = el('camera')
  let views = session.views
  if (demo) {
    views = [
      {name:t('Workbench','工作台'), eye:[.65,-2.05,1.76],target:[.49,0,.60],fov:40},
      {name:t('Hands','手部'), eye:[1.05,-.64,1.16],target:[.48,-.19,.90],fov:36},
      {name:t('Overhead','俯视'), eye:[.70,-.01,2.6],target:[.66,0,.76],fov:54}
    ]
  } else if (!views.length) {
    const floor = Object.values(room.doc.assets).filter(a=>a.kind==='floor' && a.aabb)
      .sort((a,b) => b.size[0]*b.size[1] - a.size[0]*a.size[1])[0]
    const center = floor ? new T.Box3(vec(...floor.aabb[0]),vec(...floor.aabb[1])).getCenter(vec()) :
      new T.Box3().setFromObject(room.scene).getCenter(vec())
    const z = floor ? floor.aabb[1][2] : 0
    views = [[1,0],[0,1],[-1,0],[0,-1]].map(([x,y],i) => ({
      name:['Forward','Left','Reverse','Right'][i], fov:66, eye:[center.x,center.y,z+1.55],
      target:[center.x+x,center.y+y,z+1.29]
    }))
  }
  views.forEach((v,i) => selector.add(new Option(v.name ||
    (v.slot===session.start ? t('Main · ','主视角 · ') : t('View · ','机位 · ')) + v.slot, i)))
  selector.selectedIndex = Math.max(0,views.findIndex(v=>v.slot===session.start))
  function resetCamera() {
    sensors?.orbit()
    const v = views[selector.selectedIndex]
    camera.fov = v.fov || 56
    if (v.mat) {
      new T.Matrix4().set(...v.mat.flat()).decompose(camera.position,camera.quaternion,camera.scale)
      controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(vec()),1.35)
    } else {
      camera.position.fromArray(v.eye)
      controls.target.fromArray(v.target)
    }
    camera.updateProjectionMatrix()
    controls.update()
    camera.updateMatrixWorld(true)
    canvas.focus({preventScroll:true})
  }
  selector.onchange = resetCamera
  // Orbit also restores the selected camera. Compact has its own Recenter button.
  const recenter = el(studio ? 'free' : 'viewReset')
  recenter.onclick = resetCamera
  recenter.title = t('Restore camera · R','恢复所选机位 · R')
  resetCamera()
  const keys = new Set()
  const bindings = ['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
  window.addEventListener('keydown', e => {
    if (e.target.closest('select,textarea,dialog') || (e.target.matches('input,#xy') && e.code.startsWith('Arrow')) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code==='KeyR') return resetCamera()
    if (sensors?.driving() && !['KeyQ','KeyE'].includes(e.code)) return
    if (bindings.includes(e.code)) {
      e.preventDefault()
      keys.add(e.code)
    }
  })
  window.addEventListener('keyup',e => keys.delete(e.code))
  window.addEventListener('blur',() => keys.clear())
  const axis = (a,b) => Number(keys.has(a))-Number(keys.has(b))
  return dt => {
    if (!keys.size) return
    const z = vec(0,0,1)
    const forward = camera.getWorldDirection(vec())
    const right = forward.clone().cross(z).normalize()
    const step = forward.clone().setZ(0).normalize().multiplyScalar(axis('KeyW','KeyS'))
      .addScaledVector(right,axis('KeyD','KeyA')).addScaledVector(z,axis('KeyE','KeyQ'))
    camera.position.addScaledVector(step,dt*(demo ? .66 : 1.35))
    const pitch = axis('ArrowUp','ArrowDown')*dt*1.45
    const limit = Math.PI/2-.018
    const angle = Math.asin(T.MathUtils.clamp(forward.z,-1,1))
    forward.applyAxisAngle(right,T.MathUtils.clamp(angle+pitch,-limit,limit)-angle)
      .applyAxisAngle(z,axis('ArrowLeft','ArrowRight')*dt*1.45)
    controls.target.copy(camera.position).addScaledVector(forward,.8)
    controls.update()
  }
}

async function start() {
  const list = await (await fetch('/api/catalog')).json()
  const requested = location.hash.slice(1)
  const selected = list.find(s=>s.key===requested) ||
    list.find(s=>s.key==='scene_'+requested.padStart(6,'0')) || list[0]
  for (const s of list) {
    const id = s.key.startsWith('scene_') ? s.key.slice(6).replace(/^0+(?=\d{3})/,'') : s.key
    const label = s.kind==='demo' ? t('Demo · G1 workbench','示例 · G1 工作台') :
      s.title===s.key ? s.key : id+' · '+s.title
    el('scenes').add(new Option(label,s.key,false,selected===s))
  }
  el('scenes').onchange = e => switchView(high ? 'hd' : null,e.target.value)
  if (!studio) el('studioLink').href='/'+location.search+location.hash
  const demo = selected.kind==='demo'
  const room = new Room(canvas)
  const {orbit:camera,controls} = room
  const session = await api({op:'start',scene:selected.key})
  const fit = session.reference
  const preview = fit && reference
  const combined = fit && high
  if (fit) {
    const button = el('fit').cloneNode(false)
    button.id = 'quality'
    button.hidden = false
    button.textContent = combined ? t('Lightweight','轻量交互') : t('HD + G1','高清交互')
    button.onclick = () => switchView(combined ? null : 'hd')
    el('fit').after(button)
    if (combined && studio && !document.querySelector('.sensors').classList.contains('folded'))
      document.querySelector('.stripToggle').click()
  }
  el('fit').hidden = !fit
  if (preview) el('fit').textContent = t('Return to interaction','返回交互')
  window.addEventListener('pagehide',() => fetch('/api/action',{
    method:'POST', keepalive:true, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op:'end',token:session.token})
  }))
  el('message').textContent = 'Loading ' + selected.title + '…'
  if (demo) workbench(room)
  else await room.load(selected.key)
  const navigate = setupViews(room,session,demo)
  const center = () => new T.Box3().setFromObject(room.roots[object.value]).getCenter(vec())
  function focus(target,distance,view=null) {
    const dir = view || camera.position.clone().sub(controls.target).normalize()
    controls.target.copy(target)
    camera.position.copy(target).addScaledVector(dir,distance)
    controls.update()
    canvas.focus({preventScroll:true})
  }
  el('focus').onclick = () => {
    const bounds = new T.Box3().setFromObject(room.roots[object.value])
    const p = bounds.getCenter(vec()), size = bounds.getSize(vec())
    if (session.parts[object.value]?.model) {
      // A hanging cloth and a floor mat need different approach directions.
      const axis = ['x','y','z'].sort((a,b)=>size[a]-size[b])[0]
      const normal = vec(0,0,.18)
      normal[axis] = axis==='z' || camera.position[axis]>p[axis] ? 1 : -1
      if (axis==='z') normal.y = -.15
      normal.normalize()
      const distance = Math.max(.38,Math.min(1.5,size.length()*1.1))
      const test = new T.Raycaster(p,normal,.01,distance)
      const hit = test.intersectObjects(room.surfaces,false).find(h=>h.object.visible &&
        (h.object.userData.interactionKey || h.object.userData.key)!==object.value)
      focus(p,hit ? Math.max(.12,hit.distance-.05) : distance,normal)
    } else focus(p,Math.max(.43,size.length()*1.42))
  }
  let dirty = true, drawHand
  function redraw() { dirty = true; room.hd?.plan?.() }
  controls.addEventListener('change',redraw)
  new ResizeObserver(redraw).observe(canvas)
  if(studio) {
    if(preview) {
      el('sidebar').hidden=true
      el('stepInfo').hidden=true
      el('follow').hidden=el('top').hidden=true
      el('sensors').parentElement.hidden=el('pose').hidden=el('panel').hidden=true
      pressed('free',true)
    } else sensors = (await import('./src/cameras.js')).onboard(room,redraw)
  }
  let prev = performance.now()
  function animate(time) {
    navigate(Math.min(.05,(time-prev)/1000))
    prev = time
    if (dirty) {
      dirty = false
      drawHand?.()
      if (sensors) sensors.render()
      else room.render(camera)
    }
    requestAnimationFrame(animate)
  }
  if (preview || combined) {
    el('message').textContent = 'Loading fitted lighting…'
    const { fitted } = await import('./fitted.js')
    await fitted(room,selected.key,combined ? redraw : null)
  }
  const applyMaterials = !demo && !preview ? bindMaterials(T,room,session) : null
  const initial = Object.entries(room.roots).map(([key,node]) => [key,node.position.clone(),node.quaternion.clone()])
  const movable = new Set(session.movable.filter(key=>Object.hasOwn(room.roots,key)))
  const object = el('object')
  for (const key of movable) object.add(new Option(key.replaceAll('_',' '),key))
  el('count').textContent = movable.size+t(' movable',' 件可动')
  if (!movable.size) object.disabled = el('focus').disabled = el('place').disabled = true
  if (preview) {
    el('hint').textContent = t('Fitted light · Return to interaction to move objects and robots.','拟合光照 · 点击返回交互后可以移动物体、控制机器人。')
    el('placement').hidden=el('reset').hidden=true
    if (!studio) el('placement').parentElement.hidden=true
    if (!studio) el('help').firstElementChild.textContent = 'Drag to orbit'
    el('health').textContent = t('Reference','参考视图')
  } else {
    drawHand = await interaction(room,session,movable,demo,initial,center,focus,redraw,applyMaterials)
    el('health').textContent = combined ? 'HD · MuJoCo' : 'MuJoCo'
  }
  room.render(camera)
  el('progress').hidden = true
  el('health').className = 'ready'
  requestAnimationFrame(animate)
}

async function interaction(room,session,movable,demo,initial,center,focus,redraw,applyMaterials) {
  const {orbit:camera,controls} = room
  const object = el('object')

  const start = walkingStart(room.doc, movable)
  const recommended = el('recommended')
  let frame, bot, hold, drag, activeKey, busy=false, settle=0, queue=[], playback=[], played=false
  const panel = teleop({
    t, demo, redraw, wake:pump, cancel:cancelMotion, home:()=>restart('home'),
    action:()=> {
      if (demo) play()
      else {
        el('free')?.click()
        focus(vec(...frame.tips[panel.side]),.54)
      }
    }
  })
  const fixtures = fixtureControls(session,t,object,enqueue,(key,button)=>{
    sensors?.orbit()
    const node = room.roots[key] || room.roots[button]
    if (!node) return
    const box = new T.Box3().setFromObject(node)
    const target = box.getCenter(vec())
    const dir = camera.position.clone().sub(target).normalize()
    dir.z = Math.max(.25,dir.z)
    dir.normalize()
    focus(target,Math.max(.65,box.getSize(vec()).length()*1.8),dir)
  })
  async function display(f) {
    if (f.model!==frame?.model || !frame) {
      room.liveVisibility?.setRobot(null)
      if (room.robotRoot) room.robotRoot.removeFromParent()
      room.robotRoot = null
      if (f.robot) {
        bot ??= await cad(f.model)
        room.nodes = bot.nodes
        room.robotRoot = bot.root
        room.scene.add(bot.root)
        if (room.render107Enabled) {
          // Keep Studio's PMREM local to the robot. Room lighting remains fitted.
          bot.root.traverse(m => {
            if (!m.isMesh || m.material.envMap) return
            m.material.envMap = room.light.env.texture
            m.material.envMapIntensity = 1.12
            m.material.needsUpdate = true
          })
          room.liveVisibility.setRobot(bot.root)
        }
        el('joint').replaceChildren()
        for (const [i,name] of Object.entries(f.joints))
          el('joint').add(new Option(name.replaceAll('_',' '),i))
      }
      el('panel').hidden = !f.robot
      el('remove').hidden = !f.robot || demo
      if (!f.robot) el('note').textContent = movable.size ? t('Select an object to place G1 nearby.','选择一个物体，将 G1 放到它旁边。') : t('No movable objects.','当前场景没有可动物体。')
      el('placement').hidden = demo
      recommended.hidden = !start || !!f.robot
      el('place').textContent = f.robot?t('Reposition','重新放置'):t('Place near object','放到物体旁')
    }
    for (const [key,value] of Object.entries(f.objects)) {
      if (room.roots[key]) moveNode(room.roots[key],value)
    }
    if (f.robot) {
      for (const [key,value] of Object.entries(f.robot)) moveNode(room.nodes[key],value)
    }
    applyMaterials?.(f)
    fixtures?.update(f)
    if (room.render107Enabled && (frame || f.robot)) room.refreshAfterMotion()
    frame = f
    sensors?.update(f)
    panel.update(f)
    room.renderer.shadowMap.needsUpdate = true
    redraw()
  }
  function enqueue(cmd, ticks=18) {
    queue.push({side:panel.side,...cmd})
    settle = Math.max(settle,ticks)
    pump()
  }
  async function pump() {
    if (busy) return
    busy = true
    try {
      while (true) {
        const driver = hold
        const cmd = queue.shift() || (drag ? {drag:{key:drag.key,target:drag.target.toArray(),local:drag.local,tilt:drag.tilt,point:drag.origin.toArray(),material:drag.material}} :
          hold ? hold() : playback.shift() || panel.next())
        // A released key can leave a foot in the air beyond the object settling period.
        const flowing = Object.values(frame.water).some(w=>w.flow_lpm>0)
        if (flowing || frame.hydraulics?.spilling) settle = Math.max(settle,40)
        if (!cmd && settle<=0 && !frame.controls?.body.walking && !frame.actuating) break
        if (!cmd) settle=Math.max(0,settle-1)
        else if (!cmd.op) settle = Math.max(settle,10)
        const since = performance.now()
        const next = await api({token:session.token,op:'step',side:panel.side,...cmd})
        if (cmd?.walk && next.controls?.body.blocked && activeKey && hold===driver)
          cancelMotion()
        if (cmd?.op==='reset') {
          for (const [key,pos,rot] of initial) {
            room.roots[key].position.copy(pos)
            room.roots[key].quaternion.copy(rot)
          }
        }
        await display(next)
        if (cmd && next.limited && Object.keys(next.limited).length) {
          // Don't keep chasing an unreachable slider value after contact.
          panel.stop()
          if (hold===driver) cancelMotion()
        }
        if (demo && !playback.length) el('motion').textContent=played ? t('Play again','再次播放') : t('Pick & place','抓取与放置')
        if (cmd?.op==='place' && cmd.pose && !demo) {
          if (!next.robot) {
            settle=0
            el('note').textContent=t('No clear standing space. Choose another object or angle.','附近没有可安全站立的空间，请换个物体或视角。')
            continue
          }
          const p = center()
          const yaw = next.q[2]
          el('note').textContent = next.overlap ?
            t('G1 is farther away to avoid obstacles. Move closer or try another angle.','为避开障碍，G1 站位较远。请走近物体或换个角度放置。') :
            ''
          const pivot = vec(next.q[0],next.q[1],next.controls.body.floorZ+.94).lerp(p,.27)
          const offset = vec(-.32,-1,.49).normalize().applyAxisAngle(vec(0,0,1),yaw)
          // Find an unobstructed view from inside this room. Test from the
          // robot toward the eye so walls stop the view on their inner face.
          let bestDir=offset, distance=0
          for(const turn of [0,2.7,-.65,1.5,3.4,-1.35,.68]) {
            const dir=offset.clone().applyAxisAngle(vec(0,0,1),turn)
            const test = new T.Raycaster(pivot,dir,.10,1.95)
            const hit=test.intersectObjects(room.surfaces,false).find(i=>i.object.visible)
            const safe=hit ? Math.max(.15,hit.distance-.14) : 1.95
            if(safe>distance) { distance=safe;bestDir=dir }
            if(distance>1.86) break
          }
          focus(pivot,distance,bestDir)
        }
        await new Promise(done => setTimeout(done,Math.max(0,32-performance.now()+since)))
      }
    } catch (error) { queue=[]; fail(error) }
    finally { busy=false }
  }
  function cancelMotion() {
    if (playback.length) {
      playback=[]
      el('motion').textContent=t('Play again','再次播放')
    }
    hold=activeKey=null
    document.querySelectorAll('[data-key].pressed').forEach(b=>b.classList.remove('pressed'))
  }
  function stop() {
    cancelMotion()
    panel.stop()
    if (drag) {drag=null;controls.enabled=true;settle=36}
  }
  function restart(op) {
    stop()
    queue=[]
    settle=0
    enqueue({op},0)
  }
  function play() {
    if (playback.length) { stop();return }
    object.value=panel.side==='right' ? 'amber' : 'chalk'
    restart('reset')
    played=true
    el('motion').textContent=t('Stop demo','停止演示')
    playback=session.motion[panel.side].slice()
  }
  el('reset').onclick = () => restart('reset')
  el('remove').onclick = () => { stop();enqueue({op:'place',pose:null},0) }
  function place(pose) {
    stop()
    enqueue({op:'place',pose,model:'g1brainco',key:object.value,target:center().toArray()},14)
    el('note').textContent = t('Checking clearance…','检查放置空间…')
  }
  if (start) recommended.onclick = () => {
    object.value = start.key
    place(start.pose)
  }
  el('place').onclick = () => {
    const p = center(), dir = p.clone().sub(camera.position).setZ(0).normalize()
    const yaw = Math.atan2(dir.y,dir.x)
    const offset = vec(.44,panel.side==='right'?-.16:.16,0).applyAxisAngle(vec(0,0,1),yaw)
    const pose = [p.x-offset.x,p.y-offset.y,yaw]
    place(pose)
  }
  object.onchange = () => {
    if (frame.robot || session.parts[object.value]?.model) { stop();enqueue({op:'select',key:object.value},14) }
  }
  function button(parent,label,title,action) {
    const b = document.createElement('button')
    b.textContent = label
    b.title = title
    b.setAttribute('aria-label',title)
    b.addEventListener('pointerdown', e => {
      if (e.button!==0) return
      b.setPointerCapture(e.pointerId)
      stop()
      hold=action
      enqueue(action(),32)
    })
    b.onlostpointercapture = () => {hold=null}
    b.onclick = e => { if (!e.detail) {stop();enqueue(action(),32)} }
    el(parent).appendChild(b)
  }
  for (const [axis,letter] of ['X','Y','Z'].entries()) {
    for (const sign of [-1,1]) {
      if (sign===1) {
        const value = document.createElement('span')
        value.id='axis'+axis
        el('jog').appendChild(value)
      }
      const label = letter + (sign<0?' −':' +')
      button('jog',label,'Move '+label,()=>({move:vec().setComponent(axis,sign*.006).toArray()}))
    }
  }
  await display(session.frame)
  bindDrive()
  if (start && !frame.robot && options.get('sample') === '1') recommended.click()
  if (demo && options.get('mode')==='walk') {
    el('body').click()
    el('follow')?.click()
  }
  for (const sign of [-1,1])
    button('articulate',sign<0?'−':'+',sign<0?'Decrease':'Increase',
           ()=>({joint:Number(el('joint').value),angle:sign*.02}))
  function bindDrive() {
    const buttons = new Map([...document.querySelectorAll('[data-key]')].map(b=>[b.dataset.key,b]))
    const vectors={w:[1,0,0],s:[-1,0,0],a:[0,1,0],d:[0,-1,0],arrowleft:[0,0,2],arrowright:[0,0,-2]}
    function engage(key) {
      if (!frame.robot || hold) return
      stop()
      activeKey=key
      buttons.get(key)?.classList.add('pressed')
      const command = () => {
        const step=el('driveSpeed').valueAsNumber*.032/100
        if (key==='arrowup' || key==='arrowdown') {
          const [min,max]=frame.controls.limits.lean
          return {lean:T.MathUtils.clamp(frame.controls.body.lean+(key==='arrowup'?1:-1)*step*2,min,max)}
        }
        return {walk:vectors[key].map(v=>v*step)}
      }
      hold=command
      enqueue(command(),12)
    }
    function release(key) {
      if (activeKey!==key) return
      hold=activeKey=null
      buttons.get(key)?.classList.remove('pressed')
    }
    for(const [key,b] of buttons) {
      b.onpointerdown=e=>{if(e.button===0) {b.setPointerCapture(e.pointerId);engage(key)}}
      b.onlostpointercapture=()=>release(key)
      b.onclick=e=>{if(e.detail===0) {engage(key);release(key)}}
    }
    window.addEventListener('keydown',e=>{
      const key=e.key.toLowerCase()
      if (!sensors?.driving() || e.target.closest('select,textarea,dialog') || (e.target.matches('input,#xy') && key.startsWith('arrow')) || e.metaKey || e.ctrlKey || e.altKey) return
      if (!buttons.has(key) && key!=='arrowup' && key!=='arrowdown') return
      e.preventDefault()
      if (!e.repeat) engage(key)
    })
    window.addEventListener('keyup',e=>release(e.key.toLowerCase()))
  }
  window.addEventListener('blur',stop)
  const ray = new T.Raycaster()
  function pointer(event) {
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2(2*(event.clientX-r.left)/r.width-1,
                                   1-2*(event.clientY-r.top)/r.height),camera)
    return ray.ray
  }
  canvas.addEventListener('pointerdown',e => {
    if (e.button!==0 || e.shiftKey) return
    pointer(e)
    const hit = ray.intersectObjects(room.surfaces,false).find(h=>h.object.visible)
    const key = hit?.object.userData.interactionKey || hit?.object.userData.key
    if (!movable.has(key) || (sensors && !controls.enabled)) return
    e.stopImmediatePropagation()
    stop()
    canvas.setPointerCapture(e.pointerId)
    controls.enabled=false
    object.value=key
    fixtures?.follow(key)
    const target = hit.point.clone()
    drag={key,target,origin:hit.point,material:hit.object.userData.materialHit?.(hit),local:room.roots[key].worldToLocal(target.clone()).toArray(),
          normal:camera.getWorldDirection(vec()),depth:0}
    pump()
  },true)
  function dragTo(event) {
    if (!drag) return
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(drag.normal,
      drag.origin.clone().addScaledVector(drag.normal,drag.depth))
    const p = pointer(event).intersectPlane(plane,vec())
    if (p) drag.target.copy(p)
  }
  canvas.addEventListener('pointermove',dragTo)
  canvas.addEventListener('wheel',e=>{
    if (!drag) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.altKey && Object.values(session.plumbing.vessels||{}).some(v=>v.body===drag.key)) {
      drag.angle=T.MathUtils.clamp((drag.angle||0)+Math.sign(e.deltaY)*.15,-2.35,2.35)
      const axis=drag.normal.clone().setZ(0)
      if(axis.lengthSq()<.001) axis.set(0,1,0)
      drag.tilt=axis.normalize().multiplyScalar(drag.angle).toArray()
      return
    }
    drag.depth+=Math.sign(e.deltaY)*.03
    dragTo(e)
  },{capture:true,passive:false})
  for (const name of ['pointerup','pointercancel','lostpointercapture'])
    canvas.addEventListener(name,()=>{if (drag) stop()},true)
  const previewHand = handPreview(el('handView'),room.renderer)
  return () => {
    if (frame?.robot) previewHand(bot.nodes,panel.side,Object.values(frame.controls[panel.side].fingers).join(','))
  }
}

start().catch(fail)
