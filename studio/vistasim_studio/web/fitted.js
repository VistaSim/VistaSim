// Read reference lighting from the scene. All shaders ship with the viewer.
import * as T from 'three'
import { daylight } from './render/daylight.js'
import './render/hd.js'

export async function fitted(room, key, invalidate = null) {
  const {scene, orbit:camera, renderer, controls} = room
  const get = async file => {
    const r = await fetch('/designs/' + key + '/fit/' + file)
    if (!r.ok) throw Error('Missing reference lighting: ' + file)
    return r
  }
  const json = async file => (await get(file)).json()
  const read = async file => (await get(file)).arrayBuffer()
  const inflate = async key => new Response((await get(key+'.deflate')).body
    .pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
  const [cfg,data,index,body,foot,rgb,uv,field] = await Promise.all([
    json('settings.json'),json('render107.json'),json('surface.json'),
    ...['surface','foot','rgb','uv','transfer'].map(inflate)
  ])
  for (const entry of Object.values(data.materials.images)) {
    const bytes = new Uint8Array(rgb, entry.start, entry.length)
    let encoded = ''
    for (let i=0;i<bytes.length;i+=24576)
      encoded += String.fromCharCode(...bytes.subarray(i,i+24576))
    entry.bytes = btoa(encoded)
  }
  const maps = {index,body,foot}
  const draw = invalidate || (() => room.render(camera))
  const q = {room,cfg,camera,scene,renderer,controls,three:T,draw,lighting:{render:draw}}
  scene.updateMatrixWorld(true)
  const wrap = await window.fitHD.prepare(q,cfg.hd,read,data,maps)
  room.render107 = wrap(daylight(room,data,cfg.transport,uv,field,cfg.profile,maps))
  room.render107Enabled = true
  window.fitHD.attach(q,cfg.hd)
  if (invalidate) {
    // Refresh the six reflection faces once after movement, never for each tick.
    let idle
    room.refreshAfterMotion = () => {
      clearTimeout(idle)
      idle = setTimeout(() => {
        window.s3Glass?.refresh()
        room.render107.reprobe()
        invalidate()
      }, 650)
    }
    window.addEventListener('pagehide', () => clearTimeout(idle), {once:true})
  }
}
