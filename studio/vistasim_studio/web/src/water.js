// Ballistic parcels carry differences of the native cumulative volume meters.
// This model approximates free-surface storage and gravity drainage. Decorative
// highlights, ripples and spray never act as secondary sources of water.
import { makeVessels } from './vessels.js'

export function bindWater(T, scene, surfaces, init) {
  const config = init.plumbing
  const outlets = {...config.outlets, ...config.flush}
  if (!Object.keys(outlets).length) return () => {}
  const vector = a => new T.Vector3().fromArray(a)
  const gravity = vector(config.gravity), up = new T.Vector3(0,0,1)
  const cast = new T.Raycaster(), bounds = new T.Box3()
  const axis = new T.Vector3(0,1,0), direction = new T.Vector3(), center = new T.Vector3()
  const matrix = new T.Matrix4(), rotation = new T.Quaternion(), size = new T.Vector3()
  const sheet = new T.PlaneGeometry(1,1)
  const glass = (color, opacity) => new T.MeshBasicMaterial({
    color, toneMapped:false, opacity, transparent:true, depthWrite:false, side:T.DoubleSide,
  })
  const shine = new T.MeshBasicMaterial({
    color:0xe6fcff, opacity:.72, transparent:true, depthWrite:false, toneMapped:false,
  })
  const water = glass(0x52c6e7,.54)
  const vessels = makeVessels(T,scene,config.vessels,water)
  const cups = new Map(vessels.map(v=>[v.key,v]))
  const pools = new Map(), streams = [], patches = [], effects = []
  function instances(name, geometry, material, capacity) {
    const mesh = new T.InstancedMesh(geometry, material, capacity)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.visible = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }
  function commit(mesh) {
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
  }
  function draw(mesh, m) {
    if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++,m)
  }
  const droplets = instances('water-splash',new T.SphereGeometry(1,6,4),shine,720)
  const rings = instances('water-ripples',new T.RingGeometry(.91,1,28),shine,240)
  const films = instances('water-film',sheet,water,1024)
  for (const [key,b] of Object.entries(config.basins || {})) {
    const cells = b.heights.flatMap((z,i) => z == null ? [] : [{
      x:b.origin[0]+(i%b.nx+.5)*b.dx, y:b.origin[1]+(Math.floor(i/b.nx)+.5)*b.dy, z,
    }]).sort((a,b) => a.z-b.z)
    const mesh = instances('water-level/'+key, sheet, water, cells.length)
    pools.set(key,{key,b,cells,mesh})
  }
  for (const [key,outlet] of Object.entries(outlets)) {
    const offsets = outlet.jets.map(p=>vector(p).sub(vector(outlet.origin)))
    const mist = outlet.kind === 'shower'
    const count = Math.max(128,128*offsets.length)
    const geo = new T.CylinderGeometry(.94,1,1,mist ? 5 : 9)
    const mesh = instances('water/'+key,geo,glass(outlet.kind==='coffee'?0x98491e:0x9ce5fb,mist ? .45 : .49),count)
    const light = instances('water-light/'+key,geo,shine,count)
    light.renderOrder = 1
    streams.push({key,outlet,offsets,mist,mesh,light,packets:[]})
  }
  for (const v of vessels) {
    const geo = new T.CylinderGeometry(.9,1,1,8)
    streams.push({key:v.key,vessel:v,offsets:[up],packets:[],
      mesh:instances('pour/'+v.key,geo,glass(0x9ce5fb,.58),128),
      light:instances('pour-shine/'+v.key,geo,shine,128)})
  }
  // Transform the actual moving meshes before every collision pass. Bounding
  // boxes only cull triangles; a box intersection never counts as an impact.
  const targets = surfaces.map(mesh => ({mesh,box:new T.Box3()}))
  let lastTime = 0, ledger
  function reset() {
    ledger = {
      initial_l:0, supplied_l:0, drained_l:0, runoff_l:0, escaped_l:0,
      hits:0, splashes:0, impacts:{}, received_l:{},
    }
    for (const v of vessels) v.reset()
    effects.length = patches.length = 0
    for (const pool of pools.values()) {
      Object.assign(pool,{litres:pool.b.initial_l, drained:0, level:pool.b.bottom, siphon:false, last:null})
      ledger.initial_l += pool.litres
      surface(pool)
    }
    for (const s of streams) {
      s.packets.length = 0
      s.delivered = 0
      s.lastHit = null
    }
  }
  function tile(mesh,x,y,z,w,h) {
    draw(mesh,matrix.makeScale(w,h,1).setPosition(x,y,z))
  }
  function surface(pool) {
    const {b,cells,mesh,litres} = pool
    if (pool.last === litres) return
    pool.last = litres
    mesh.count = 0
    // Invert V(h)=sum(max(h-z,0)*cellArea) on the measured height grid.
    let volume = litres/(1000*b.dx*b.dy), wet = 0
    while (wet < cells.length && (!wet || cells[wet].z*wet < volume)) {
      volume += cells[wet++].z
    }
    pool.level = Math.min(b.rim, volume/wet)
    if (litres > 1e-9) for (let i=0;i<wet;i++) {
      const {x,y} = cells[i]
      tile(mesh,x,y,pool.level+.00035,b.dx,b.dy)
    }
    commit(mesh)
  }
  function cell(b,p) {
    const x = Math.floor((p.x-b.origin[0])/b.dx), y = Math.floor((p.y-b.origin[1])/b.dy)
    return x>=0 && x<b.nx && y>=0 && y<b.ny ? b.heights[y*b.nx+x] : null
  }
  function impact(s,a,b) {
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b)
    const length = direction.subVectors(b,a).length()
    if (length < 1e-9) return null
    cast.set(a,direction.normalize())
    cast.near = .000001
    cast.far = length
    let found = null
    for (const v of vessels) {
      if (v.key===s.key) continue
      const entry=v.intersect(a,b)
      if (!entry) continue
      const dist=entry.point.distanceTo(a)
      if (dist<=cast.far) {cast.far=dist; found=entry}
    }
    for (const p of pools.values()) {
      if (!p.litres || a.z < p.level || b.z >= p.level) continue
      const point = a.clone().lerp(b,(a.z-p.level)/(a.z-b.z))
      const z = cell(p.b,point)
      if (z == null || z >= p.level) continue
      const distance = point.distanceTo(a)
      if (distance <= cast.far) {
        cast.far = distance
        found = {point, owner:p.key, normal:up, pool:p}
      }
    }
    for (const {mesh,box} of targets) {
      if (mesh.userData.owner === s.key || !box.intersectsBox(bounds) || !cast.ray.intersectsBox(box)) continue
      const hit = cast.intersectObject(mesh,false)[0]
      if (!hit) continue
      cast.far = hit.distance
      const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld)
      if (normal.dot(cast.ray.direction)>0) normal.negate()
      found = {owner:mesh.userData.owner,point:hit.point,mesh,normal}
    }
    return found
  }
  // A film can spread only onto connected horizontal samples on the same
  // stationary mesh. Uncontained water goes to the explicit runoff account.
  function film(hit,litres) {
    const {point,mesh,normal,owner} = hit
    const row = init.models[owner]
    if (!mesh || normal.z < .999 || row?.body || row?.links?.length || row?.flex) return litres
    const pitch = .024, cellVolume = pitch*pitch*1.8
    let patch = patches.find(p=>p.mesh===mesh && p.start.distanceTo(point)<.075)
    if (!patch) {
      if (patches.length>=24) return litres
      patch={mesh,start:point.clone(),cells:[],front:[[0,0]],visited:new Set(),litres:0}
      patches.push(patch)
    }
    patch.litres += litres
    const {cells,front,start,visited} = patch
    while (cells.length*cellVolume < patch.litres && front.length && cells.length<256 && films.used<1024) {
      const [x,y] = front.shift(), id=x+','+y
      if (visited.has(id)) continue
      visited.add(id)
      const pos = new T.Vector3(start.x+x*pitch,start.y+y*pitch,start.z+.002)
      cast.near=0
      cast.far=.004
      const supported = [[0,0],[1,1],[-1,-1],[1,-1],[-1,1]].every(([u,v])=>{
        cast.set(new T.Vector3(pos.x+u*pitch/2,pos.y+v*pitch/2,pos.z),direction.set(0,0,-1))
        const hit=cast.intersectObject(mesh,false)[0]
        return hit && Math.abs(hit.point.z-start.z)<.0006
      })
      if (!supported) continue
      cells.push(pos)
      films.used++
      front.push([x+1,y],[x-1,y],[x,y+1],[x,y-1])
    }
    const excess = Math.max(0,patch.litres-cells.length*cellVolume)
    patch.litres -= excess
    return excess
  }
  function land(s,hit,packet) {
    const {litres}=packet
    const {point,owner,normal} = hit
    s.lastHit = owner
    ledger.hits++
    ledger.impacts[owner] = (ledger.impacts[owner] || 0) + 1
    ledger.received_l[owner] = (ledger.received_l[owner] || 0) + litres
    const pool = hit.pool || [...pools.values()].find(({key,b}) =>
      (key===owner || b.owner===owner || b.drains.includes(owner)) && point.z<=b.rim && cell(b,point)!=null)
    if (hit.vessel) {
      ledger.runoff_l+=cups.get(owner).fill(litres,packet)
    } else if (pool) {
      s.lastHit = pool.key
      pool.litres += litres
      ledger.runoff_l += Math.max(0,pool.litres-pool.b.capacity_l)
      pool.litres = Math.min(pool.litres,pool.b.capacity_l)
    } else ledger.runoff_l += film(hit,litres)
    // A bounded sample of the measured impacts drives spray and ripples.
    if (ledger.hits % Math.max(1,Math.ceil(s.offsets.length/4))===0) {
      if (effects.length>176) effects.shift()
      effects.push({point,normal,pool,age:0,seed:ledger.hits*2.4})
      ledger.splashes++
    }
  }
  function spray(dt) {
    droplets.count = rings.count = 0
    for (let i=effects.length-1;i>=0;i--) {
      const e=effects[i], {point,normal,pool,seed}=e
      const age = e.age += dt
      if (age>.28) { effects.splice(i,1); continue }
      if (pool && pool.litres>.0001) {
        const r=.004+.085*age
        if ([-1,1].every(u=>[-1,1].every(v=>{
          const z=cell(pool.b,{x:point.x+u*r,y:point.y+v*r})
          return z!=null && z<pool.level
        }))) tile(rings,point.x,point.y,pool.level+.001,r,r)
      }
      for (let j=0;j<4;j++) {
        const angle=seed+j*1.57
        center.copy(point).addScaledVector(normal,age*(.47+.18*Math.sin(angle)))
        center.x+=age*.25*Math.cos(angle)
        center.y+=age*.25*Math.sin(angle)
        center.z+=age*(.16-4.905*age)
        if (center.z < (pool?.level ?? point.z)-.002) continue
        draw(droplets,matrix.makeScale(.0016,.0016,.0024).setPosition(center))
      }
    }
    commit(droplets)
    commit(rings)
  }
  function segment(s,a,b,r) {
    const length = direction.subVectors(b,a).length()
    if (length < 1e-6) return
    rotation.setFromUnitVectors(axis,direction.normalize())
    center.lerpVectors(a,b,.5)
    draw(s.mesh,matrix.compose(center,rotation,size.set(r, length*1.02, r)))
    center.x += r*.46
    draw(s.light,matrix.compose(center,rotation,size.set(.22*r,length,.22*r)))
  }
  function emit(s,w,volume,dt) {
    const {outlet:o,offsets,mist} = s
    const scale = Math.sqrt(Math.min(1,volume*60/(o.capacity*dt)))
    const orient = w.rotation && new T.Matrix3().set(...w.rotation)
    const radius = (mist ? offsets.length===1 ? .004 : .0012 : o.kind==='flush' ? .0075 : o.kind==='coffee' ? .002 : .005)*Math.sqrt(scale)
    for (let i=0;i<offsets.length;i++) {
      const off=offsets[i].clone()
      if (orient) off.applyMatrix3(orient)
      const velocity=vector(o.directions?.[i] || w.direction).multiplyScalar(o.speed*scale)
      if (mist) velocity.addScaledVector(off,.35)
      s.packets.push({point:vector(w.origin).add(off),velocity,age:0,radius,litres:volume/offsets.length,
        temperature:w.temperature_c??20, coffee:o.kind==='coffee'?1:0})
    }
  }
  reset()
  return state => {
    const dt = state.time>=lastTime ? state.time-lastTime : state.time
    if (state.time<lastTime || state.time===0) reset()
    lastTime=state.time
    films.used = patches.reduce((n,p)=>n+p.cells.length,0)
    let airborne = 0, filmLitres = 0, stored = 0, refreshed = false
    const basins = {}, last_hit = {}
    for (const v of vessels) v.pose(state)
    for (const s of streams) {
      if (s.vessel) {
        const spill=s.vessel.pour(dt)
        if (spill) {
          s.packets.push(spill)
          s.mesh.material.color.set(spill.coffee>.1 ? 0x93502a : 0x9ce5fb)
        }
      } else {
        const w = state.water[s.key]
        if (!w) throw Error('Missing outlet '+s.key)
        const volume=w.litres-s.delivered
        if (!Number.isFinite(volume) || volume<0) throw Error('Invalid meter '+s.key)
        s.delivered=w.litres
        ledger.supplied_l+=volume
        if (volume>0) emit(s,w,volume,dt)
      }
      if (s.packets.length && !refreshed) {
        scene.updateMatrixWorld(true)
        for (const target of targets) {
          const {mesh,box} = target
          const version = mesh.geometry.getAttribute("position").version ?? mesh.geometry.getAttribute("position").data.version
          if (target.version !== version) {
            mesh.geometry.computeBoundingBox()
            target.version = version
          }
          box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld)
        }
        refreshed=true
      }
      s.mesh.count = s.light.count = 0
      s.packets=s.packets.filter(p=>{
        const a=p.point, b=a.clone().addScaledVector(p.velocity,dt).addScaledVector(gravity,.5*dt*dt)
        const hit=impact(s,a,b)
        if (hit) b.copy(hit.point)
        if (s.mist && s.offsets.length>1) a.lerp(b,.12+.22*Math.abs(Math.sin(p.age*29+a.x*170)))
        segment(s,a,b,p.radius)
        if (hit) { land(s,hit,p); return false }
        if ((p.age+=dt)>2.0) { ledger.escaped_l+=p.litres; return false }
        p.point=b
        p.velocity.addScaledVector(gravity,dt)
        airborne+=p.litres
        return true
      })
      commit(s.mesh)
      commit(s.light)
      last_hit[s.key]=s.lastHit
    }
    for (const [key,pool] of pools) {
      const {b}=pool
      let rate=b.drain_lps*Math.sqrt(Math.max(0,(pool.level-b.bottom)/.10))
      for (const [k,item] of Object.entries(config.flush||{})) {
        if (item.basin!==key) continue
        const w=state.water[k]
        if (w.cycles && w.elapsed>=.55 && w.elapsed<item.cooldown) rate=item.litres_per_cycle/.94
      }
      const drained = Math.min(Math.max(0,pool.litres-b.initial_l),rate*dt)
      pool.litres-=drained
      pool.drained+=drained
      ledger.drained_l+=drained
      stored+=pool.litres
      surface(pool)
      basins[key]={litres:pool.litres, level_m:pool.level, depth_m:pool.level-b.bottom,
        drained_l:pool.drained, draining:drained>1e-9, wet_cells:pool.mesh.count}
    }
    films.count=0
    for (const {cells,litres} of patches) {
      filmLitres+=litres
      const r = Math.min(.024,Math.sqrt(litres/(cells.length*1.8)))
      for (const p of cells) tile(films,p.x,p.y,p.z-.0012,r,r)
    }
    commit(films)
    spray(dt)
    const contents={}
    let spilling=false
    for(const v of vessels) {
      contents[v.key]=v.display()
      stored+=contents[v.key].litres
    }
    for (const s of streams) if (s.vessel && s.packets.length) spilling=true
    const retained=stored+filmLitres
    const error=ledger.initial_l+ledger.supplied_l-retained-airborne-ledger.drained_l-ledger.runoff_l-ledger.escaped_l
    state.hydraulics={...ledger,contents,spilling,basins,last_hit,airborne_l:airborne,retained_l:retained,film_l:filmLitres,error_l:error}
    if (!Number.isFinite(error) || Math.abs(error)>1e-7) throw Error('水量不守恒')
  }
}
