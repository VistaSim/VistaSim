import * as T from 'three'
import { studio } from './render/cad.js'

// Chamfered visual shells share the outer dimensions of the MJCF primitives.
function box(x, y, z, edge = .003) {
  const mesh = new T.BoxGeometry(x, y, z, 12, 12, 12)
  const p = mesh.attributes.position, n = mesh.attributes.normal
  const half = new T.Vector3(x/2-edge, y/2-edge, z/2-edge)
  const min = half.clone().negate(), point = new T.Vector3()
  for (let i=0; i<p.count; i++) {
    point.fromBufferAttribute(p, i)
    const inner = point.clone().clamp(min, half)
    point.sub(inner).normalize()
    n.setXYZ(i, point.x, point.y, point.z)
    point.multiplyScalar(edge).add(inner)
    p.setXYZ(i, point.x, point.y, point.z)
  }
  return mesh
}

export function workbench(room) {
  const {scene, renderer} = room
  room.light = studio(scene, renderer)
  scene.background = new T.Color(0x253240)
  scene.fog = new T.FogExp2(0x253240, .115)
  room.roots = {}
  room.surfaces = []
  room.mirrors = []
  const add = (geometry, pos, color, metalness=.08, roughness=.46) => {
    const m = new T.Mesh(geometry, new T.MeshStandardMaterial({color, metalness, roughness}))
    m.position.fromArray(pos)
    m.castShadow = m.receiveShadow = true
    scene.add(m)
    return m
  }
  const floor = add(new T.PlaneGeometry(60,60),[0,0,0],0x303d4e,0,.9)
  floor.castShadow = false
  const grid = new T.GridHelper(32,128,0x667782,0x50606d)
  grid.rotation.x = Math.PI/2
  grid.position.z = .0005
  grid.material.transparent = true
  grid.material.opacity = .38
  scene.add(grid)
  const table = add(box(.78,1.58,.064,.008),[.78,0,.738],0x9da9b6,.25)
  add(box(.784,1.584,.012),[.78,0,.719],0x475767,.56)
  for(const x of [.46,1.1]) for(const y of [-.716,.716]) {
    add(box(.068,.068,.706),[x,y,.353],0x526476,.57)
    add(box(.082,.082,.05),[x,y,.025],0x202b37)
    add(new T.CylinderGeometry(.008,.008,.001,24).rotateX(Math.PI/2),[x,y,.7702],0x4f5c64,.72)
  }
  const inset = add(box(.60,1.29,.001,.0003),[.78,0,.7698],0x384b57,0,.74)
  inset.castShadow = false
  table.castShadow = true
  for (const y of [-.235,.235]) {
    const target = add(new T.RingGeometry(.057,.059,64),[.56,y,.7705],0x9fb4c2)
    target.castShadow = false
  }
  const solids = {
    amber: add(box(.058,.066,.07,.004),[.56,-.235,.805],0xff951f),
    chalk: add(box(.058,.066,.07,.004),[.56,.235,.805],0xeeeadd),
    sea: add(new T.CylinderGeometry(.036,.036,.06,48).rotateX(Math.PI/2),[.68,.02,.8],0x31d6ba),
    coral: add(new T.SphereGeometry(.039,48,32),[.86,.31,.809],0xe95c57)
  }
  for (const [key, mesh] of Object.entries(solids)) {
    mesh.userData = {key, owner:key}
    room.roots[key] = mesh
    room.surfaces.push(mesh)
  }
  scene.environmentIntensity = .70
  room.light.fit([table, new T.Mesh(new T.BoxGeometry(1,1,1.9).translate(0,0,.95))])
}
