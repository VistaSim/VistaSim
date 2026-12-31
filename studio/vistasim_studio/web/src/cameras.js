import * as T from 'three'
import { $, all } from './shell.js'
import { t } from './locale.js'

export function onboard(room,redraw) {
  const buttons = all('.cam')
  const cameras = buttons.map(b=>{
    const image = document.createElement('canvas')
    image.width=640
    image.height=480
    b.prepend(image)
    return {eye:room.eye.clone(),ctx:image.getContext('2d')}
  })
  const {renderer,orbit:camera,controls} = room
  const flip = new T.Quaternion(1,0,0,0)
  const orbitHint=$('hint').textContent
  const followHint=t('WASD walks · ← → turn · ↑ ↓ lean · ? for help','WASD 行走 · ← → 转向 · ↑ ↓ 俯仰 · ? 帮助')
  let mode='free',frame,refresh=false,last=-Infinity,deferred
  function view(name) {
    mode=name
    $('hint').textContent=mode==='follow'?followHint:orbitHint
    for(const id of ['follow','top','free']) $(id).setAttribute('aria-pressed',String(mode===id))
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)))
    controls.enabled=typeof mode==='string'
    if (frame) align()
    redraw()
  }
  function align() {
    if(!frame?.robot || mode==='free') return
    const [x,y,yaw] = frame.q
    const ground = frame.controls.body.floorZ
    const point = new T.Vector3(x,y,ground+.82)
    if(mode==='follow') {
      // Keep the feet in frame on the workbench. Indoors, start the wall
      // clearance ray above the tabletop to avoid moving inside furniture.
      if (!room.doc) point.z=.43
      const offset=room.doc ? [-1.27,-.99,.94] : [-1.4,-1.54,1.27]
      camera.position.set(...offset).applyAxisAngle(new T.Vector3(0,0,1),yaw).add(point)
      point.x+=.44*Math.cos(yaw)
      point.y+=.44*Math.sin(yaw)
    } else if(mode==='top') {
      camera.position.copy(point).add(new T.Vector3(.05,0,1.66))
      point.z=ground+.05
    } else return
    controls.target.copy(point)
    if(room.doc) {
      const delta=camera.position.clone().sub(point)
      const ray=new T.Raycaster(point,delta.clone().normalize(),.08,delta.length())
      const hit=ray.intersectObjects(room.surfaces,false).find(i=>i.object.visible)
      if(hit) camera.position.copy(point).addScaledVector(delta.normalize(),Math.max(.20,hit.distance-.10))
    }
    controls.update()
  }
  for(const name of ['follow','top']) $(name).onclick=()=>view(name)
  buttons.forEach((b,i)=>b.onclick=()=>view(mode===i?'free':i))
  $('focus').addEventListener('click',()=>view('free'))
  document.querySelector('.stripToggle').addEventListener('click',()=>{ refresh=true;redraw() })
  view('free')
  return {
    orbit:()=>view('free'),
    driving:()=>mode==='follow' && !!frame?.robot,
    update(f) {
      frame=f
      const active=!!f.robot
      $('sensors').parentElement.hidden=!active
      $('follow').disabled=$('top').disabled=!active
      $('pose').hidden=!active
      $('step').textContent = Math.round(f.time/.032)
      $('simclock').textContent = String(Math.floor(f.time/60)).padStart(2,'0')+':'+(f.time%60).toFixed(1).padStart(4,'0')
      if (!active) { view('free');return }
      const [x,y,yaw] = f.q
      $('pose').textContent = 'X '+x.toFixed(2)+'   Y '+y.toFixed(2)+'   '+Math.round(yaw*180/Math.PI)+'°'
      const names=['head','left_wrist','right_wrist']
      cameras.forEach(({eye},i)=>{
        const p=f.camera[names[i]]
        eye.position.fromArray(p)
        eye.quaternion.set(p[4],p[5],p[6],p[3]).multiply(flip)
      })
      align()
      refresh=true
    },
    render() {
      if (frame?.robot && refresh && !document.querySelector('.sensors').classList.contains('folded')) {
        const now=performance.now()
        if(now-last>170) {
          refresh=false
          last=now
          const cv=renderer.domElement, ratio=renderer.getPixelRatio()
          const width=Math.min(cv.width,cv.height*4/3,640), height=width*.75
          renderer.setViewport(0,0,width/ratio,height/ratio)
          for(const {eye,ctx} of cameras) {
            room.render(eye)
            ctx.drawImage(cv,0,cv.height-height,width,height,0,0,640,480)
          }
          renderer.setViewport(0,0,cv.width/ratio,cv.height/ratio)
        } else {
          clearTimeout(deferred)
          deferred=setTimeout(redraw,180)
        }
      }
      if(typeof mode==='number') {
        const eye=cameras[mode].eye.clone()
        eye.aspect=camera.aspect
        eye.updateProjectionMatrix()
        room.render(eye)
      } else room.render(camera)
    }
  }
}
