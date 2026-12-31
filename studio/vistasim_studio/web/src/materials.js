import { bindWater } from './water.js'

// Bind once on the rest triangles. Transport the full material offset in
// the triangle's current frame, including any seam above the centre sheet.

function bindTextile(T, rest, hint, source) {
  const faces = hint.shell_faces?.slice() || []
  if (!faces.length && hint.sheet_grid) {
    const [n, m] = hint.sheet_grid
    if (n * m !== rest.length || Math.min(n, m) < 2) throw Error('布面物理拓扑不完整')
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < m - 1; j++) {
        const a = i * m + j
        faces.push([a, a + m, a + 1], [a + 1, a + m, a + m + 1])
      }
    }
  }
  if (!faces.length) throw Error('缺少布面三角形')
  const v = () => new T.Vector3()
  const rows = faces.map(() => ({ tri: new T.Triangle(), x: v(), y: v(), z: v() }))
  function updateFrame(nodes) {
    for (let i = 0; i < faces.length; i++) {
      const [a, b, c] = faces[i]
      const { tri, x, y, z } = rows[i]
      tri.set(nodes[a], nodes[b], nodes[c])
      x.subVectors(tri.b, tri.a)
      y.subVectors(tri.c, tri.a)
      z.crossVectors(x, y)
      if (z.lengthSq() < 1e-22) continue
      z.normalize()
      x.normalize()
      y.crossVectors(z, x)
    }
  }
  updateFrame(rest)
  const count = source.length / 3
  const index = new Uint32Array(count)
  const bary = new Float64Array(source.length)
  const offset = new Float64Array(source.length)
  const p = v(),
    q = v(),
    nearest = v()
  const byPoint = new Map()
  for (let i = 0; i < count; i++) {
    p.fromArray(source, 3 * i)
    const key = [p.x, p.y, p.z].join(',')
    if (byPoint.has(key)) {
      const j = byPoint.get(key)
      index[i] = index[j]
      bary.copyWithin(3 * i, 3 * j, 3 * j + 3)
      offset.copyWithin(3 * i, 3 * j, 3 * j + 3)
      continue
    }
    byPoint.set(key, i)
    let best = Infinity
    for (let j = 0; j < rows.length; j++) {
      rows[j].tri.closestPointToPoint(p, q)
      const dist = q.distanceToSquared(p)
      if (dist + 1e-14 < best) {
        best = dist
        index[i] = j
        nearest.copy(q)
      }
    }
    const { tri, x, y, z } = rows[index[i]]
    tri.getBarycoord(nearest, q).toArray(bary, 3 * i)
    p.sub(nearest)
    offset.set([p.dot(x), p.dot(y), p.dot(z)], 3 * i)
  }
  const apply = (nodes, attr) => {
    updateFrame(nodes)
    for (let i = 0; i < count; i++) {
      const { tri, x, y, z } = rows[index[i]]
      const j = 3 * i
      p.copy(tri.a).multiplyScalar(bary[j])
      p.addScaledVector(tri.b, bary[j + 1]).addScaledVector(tri.c, bary[j + 2])
      p.addScaledVector(x, offset[j]).addScaledVector(y, offset[j + 1]).addScaledVector(z, offset[j + 2])
      attr.setXYZ(i, p.x, p.y, p.z)
    }
  }
  apply.weights = (i) => faces[index[i]].map((node, j) => [node, bary[i * 3 + j]])
  return apply
}

// Resolve the pick on the *current* render triangle. Compose its barycentric
// coordinates with the rest material bindings, retaining the picked fold.
function materialHit(T, positions, weights) {
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), p = new T.Vector3()
  return (hit) => {
    const face = [hit.face.a, hit.face.b, hit.face.c]
    a.fromBufferAttribute(positions, face[0])
    b.fromBufferAttribute(positions, face[1])
    c.fromBufferAttribute(positions, face[2])
    if (!T.Triangle.getBarycoord(hit.point, a, b, c, p)) return null
    const values = new Map()
    face.forEach((i, j) => {
      for (const [node, w] of weights(i)) {
        const contribution = Math.max(0, p.getComponent(j)) * Math.max(0, w)
        values.set(node, (values.get(node) || 0) + contribution)
      }
    })
    const total = Array.from(values.values()).reduce((a, b) => a + b, 0)
    if (!(total > 0)) return null
    return Array.from(values, ([id, w]) => [id, w / total])
  }
}

// Triangle soup repeats vertices at UV seams. Share rest-frame normal groups
// across duplicates but keep creases and opposite sides of a sheet separate.
function softNormals(g, source) {
  const groups = new Map()
  const slots = new Uint32Array(source.length / 3)
  let count = 0
  g.computeVertexNormals()
  const array = g.getAttribute('normal').array
  for (let i = 0; i < slots.length; i++) {
    const j = i * 3
    const key = source[j] + ',' + source[j + 1] + ',' + source[j + 2]
    if (!groups.has(key)) groups.set(key, [])
    const normals = groups.get(key)
    let slot = normals.find(({ x, y, z }) => x * array[j] + y * array[j+1] + z * array[j+2] > 0.56)
    if (!slot) {
      slot = { x: array[j], y: array[j+1], z: array[j+2], index: count++ }
      normals.push(slot)
    }
    slots[i] = slot.index * 3
  }
  const sum = new Float32Array(count * 3)
  return () => {
    g.computeVertexNormals()
    sum.fill(0)
    for (let i = 0; i < slots.length; i++) {
      for (let k = 0; k < 3; k++) sum[slots[i] + k] += array[i * 3 + k]
    }
    for (let i = 0; i < sum.length; i += 3) {
      const factor = 1 / (Math.hypot(sum[i], sum[i+1], sum[i+2]) || 1)
      for (let k = 0; k < 3; k++) sum[i+k] *= factor
    }
    for (let i = 0; i < slots.length; i++) {
      for (let k = 0; k < 3; k++) array[3*i+k] = sum[slots[i]+k]
    }
    g.getAttribute('normal').needsUpdate = true
  }
}

// Same ordered material coordinate and end treatment as flex_binding.strand_weights.
function strandWeight(p, rest, start, end, indices, weights, base) {
  let best = Infinity, i = -1, t = 0
  for (let j = start; j < end - 1; j++) {
    const a = rest[j], b = rest[j+1]
    const x = b.x-a.x, y = b.y-a.y, z = b.z-a.z
    const u = p.x-a.x, v = p.y-a.y, w = p.z-a.z
    const scale = x*x + y*y + z*z
    if (!(scale >= 1e-16)) throw Error('退化线缆段')
    const s = Math.max(0, Math.min(1, (x*u+y*v+z*w)/scale))
    const gap = (u-s*x)**2 + (v-s*y)**2 + (w-s*z)**2
    if (gap < best) { best = gap; i = j; t = s }
  }
  if (i < 0) throw Error('缺少线缆节点')
  const u = 1-t
  const w = [u**3, 4-6*t*t+3*t**3, 4-6*u*u+3*u**3, t**3]
  if (i === start) { w[1] += 2*w[0]; w[2] -= w[0]; w[0] = 0 }
  if (i === end-2) { w[2] += 2*w[3]; w[1] -= w[3]; w[3] = 0 }
  for (let j=0; j<4; j++) {
    indices[base+j] = Math.max(start, Math.min(end-1, i-1+j))
    weights[base+j] = w[j] / 6
  }
}


export function bindMaterials(T, room, session) {
  const {scene, roots, surfaces} = room
  const {parts, plumbing, fixtures} = session
  const vector = a => new T.Vector3().fromArray(a)
  const soft = [], bound = new Set(), byOwner = new Map(), bindings = new Map()
  const movable = new Set(session.movable)
  let restFrame
  const models = Object.create(null)
  for (const mesh of surfaces) {
    const owner = mesh.userData.owner
    if (!byOwner.has(owner)) byOwner.set(owner, [])
    byOwner.get(owner).push(mesh)
    if (movable.has(mesh.userData.key)) models[owner] = {body:true}
  }
  // Keep the fitted renderer's original surface IDs, atlas UVs and lookup keys.
  for (const [key,item] of Object.entries(parts)) {
    const meshes = (byOwner.get(item.owner)||[]).filter(m=>!item.parts || item.parts.includes(m.userData.part))
    if (!meshes.length) continue
    if (item.root && roots[item.root]) roots[key] = roots[item.root]
    if (!roots[key]) {
      const group = roots[key] = new T.Group()
      scene.add(group)
      group.name = key
      group.position.fromArray(item.origin || room.doc.assets[item.owner].at)
      for (const m of meshes) group.attach(m)
    }
    for (const follower of item.followers || []) {
      for (const m of byOwner.get(follower)||[]) {
        roots[key].attach(m)
        m.userData.interactionKey = key
      }
    }
    if (item.model) bindings.set(key,meshes)
    models[item.owner] = {body:true}
    for (const mesh of meshes) mesh.userData.interactionKey = key
  }
  function bindFlex(mesh, name, strand, hint) {
    const nodes = restFrame[name]
    if (!nodes) return
    const sheet = hint && (hint.shell_faces?.length || hint.sheet_grid)
    const original = mesh.geometry, initial = mesh.position.clone()
    const g = (mesh.geometry = mesh.geometry.clone())
    const v = g.getAttribute('position'),
      source = new Float64Array(v.count * 3)
    const rest = nodes.map(vector),
      indices = new Uint16Array(v.count * 4),
      weights = new Float32Array(v.count * 4)
    const point = new T.Vector3()
    mesh.updateWorldMatrix(true, false)
    for (let i = 0; i < v.count; i++) {
      point.fromBufferAttribute(v, i).applyMatrix4(mesh.matrixWorld)
      point.toArray(source, 3 * i)
      if (sheet) continue
      if (parts[name].model === 'flexible') {
        strandWeight(point, rest, strand?.start ?? 0, strand?.end ?? rest.length, indices, weights, 4*i)
        continue
      }
      // Generic volumes use four material neighbours.
      const base = 4 * i
      for (let n = strand?.start ?? 0; n < (strand?.end ?? rest.length); n++) {
        const weight = 1 / (1e-7 + point.distanceToSquared(rest[n]))
        let j = base + 3
        if (weight <= weights[j]) continue
        while (j > base && weight > weights[j - 1]) {
          indices[j] = indices[j - 1]
          weights[j] = weights[j - 1]
          j--
        }
        weights[j] = weight
        indices[j] = n
      }
      const total = weights[base] + weights[base + 1] + weights[base + 2] + weights[base + 3]
      for (let j = 0; j < 4; j++) weights[base + j] /= total
    }
    const textile = sheet ? bindTextile(T, rest, hint, source) : null
    // Vertex positions below are in world space. Keep the original object root for picking.
    mesh.position.copy(roots[name].position).negate()
    mesh.quaternion.identity()
    mesh.scale.set(1, 1, 1)
    const attr = new T.BufferAttribute(new Float32Array(source), 3)
    g.setAttribute('position', attr)
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(v.count * 3), 3))
    if (hint) {
      const controls = textile?.weights || ((i) =>
        Array.from({length: Math.min(4, rest.length)}, (_, j) => [indices[4*i+j], weights[4*i+j]]))
      mesh.userData.materialHit = materialHit(T, attr, controls)
    }
    const pick = mesh.userData.materialHit
    const normals = softNormals(g, source)
    soft.push((state) => {
      // A reset restores the untouched atlas mesh, including its authored normals.
      mesh.geometry = state.flex[name] ? g : original
      if (!state.flex[name]) {
        mesh.position.copy(initial)
        delete mesh.userData.materialHit
        return
      }
      mesh.position.copy(roots[name].position).negate()
      if (pick) mesh.userData.materialHit = pick
      if (textile) textile(state.flex[name].map(vector), attr)
      else {
        const delta = state.flex[name].map((p, i) => vector(p).sub(rest[i]))
        for (let i = 0; i < v.count; i++) {
          point.fromArray(source, i * 3)
          for (let j = i * 4; j < i * 4 + 4; j++) point.addScaledVector(delta[indices[j]], weights[j])
          attr.setXYZ(i, point.x, point.y, point.z)
        }
      }
      attr.needsUpdate = true
      normals()
      // The old link-local bounds are invalid after scene.attach and skinning.
      // Raycaster checks the box as well as the sphere on every pick.
      g.computeBoundingBox()
      g.computeBoundingSphere()
    })
  }
  const water = bindWater(T, scene, surfaces, {plumbing,models})
  const lights = new Map()
  const folds = Object.entries(fixtures).flatMap(([key,a])=>{
    const node=roots[a.cloth]
    if (!node) return []
    const top=a.bounds[1][2], height=top-a.bounds[0][2], initial=node.position.z
    return [state=>{
      const scale=1+(state.opening[key]||0)*a.travel/Math.max(.01,height)
      node.scale.z=scale
      node.position.z=top+(initial-top)*scale
    }]
  })
  return state => {
    restFrame = state.rest
    for (const name of Object.keys(state.flex)) {
      if (bound.has(name)) continue
      const item = parts[name]
      const hint = item.model === 'cloth' ? item.sheet || {} : null
      for (const mesh of bindings.get(name)||[]) {
        bindFlex(mesh,name,item.strands.find(s=>s.parts.includes(mesh.userData.part)),hint)
      }
      bound.add(name)
    }
    for (const update of soft) update(state)
    for (const fold of folds) fold(state)
    for (const [key,on] of Object.entries(state.switches)) {
      if (fixtures[key].kind !== 'light' || !roots[key]) continue
      if (on && !lights.has(key)) {
        const lamp = new T.PointLight(0xffe1b0,1.25,3.2)
        roots[key].add(lamp)
        // A baked HD surface need not react to Three's native lights.
        // Add a warm emission layer without changing shared atlas materials.
        const emission=new T.MeshBasicMaterial({color:0xffdfa1,transparent:true,opacity:.32,
          blending:T.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
          polygonOffsetUnits:-1,toneMapped:false,side:T.DoubleSide})
        const glow=(byOwner.get(key)||[]).map(mesh=>{
          const layer=new T.Mesh(mesh.geometry,emission)
          layer.raycast=()=>{}
          mesh.add(layer)
          return layer
        })
        lights.set(key,[lamp,...glow])
      }
      for (const node of lights.get(key)||[]) node.visible=on
    }
    water(state)
  }
}

export function fixtureControls(session, t, select, send, focus) {
  const actions = session.fixtures, {outlets,vessels={}}=session.plumbing
  const labels = {valve:t('Valve','阀门'),flush:t('Flush','冲水'),coffee:t('Coffee','咖啡机'),
    blind:t('Blind','窗帘'),plug:t('Plug','插头'),switch:t('Switch','开关'),light:t('Light','灯光')}
  const order=Object.keys(labels)
  const names=Object.keys(actions).filter(k=>actions[k].buttons.length || actions[k].kind!=='valve')
  names.sort((a,b)=>order.indexOf(actions[a].kind)-order.indexOf(actions[b].kind))
  if (!names.length) return
  const row=document.createElement('div')
  row.className='fixture-controls'
  function add(tag,id,label) {
    const node=document.createElement(tag)
    node.id=id
    node.setAttribute('aria-label',label)
    node.title=label
    row.append(node)
    return node
  }
  const pick=add('select','fixtures',t('Scene fixtures','场景装置'))
  const locate=add('button','locateFixture',t('Focus','定位'))
  locate.textContent=locate.title
  const action=add('button','actuate',t('Operate','操作'))
  const reading=add('output','fixtureReading',t('Fixture state','装置状态'))
  const extra=add('div','fixtureOptions',t('Options','选项'))
  document.getElementById('stage').append(row)
  const byPart=new Map()
  for (const key of names) {
    const a=actions[key]
    pick.add(new Option(labels[a.kind]+' · '+key.replaceAll('_',' '),key))
    for (const b of [key,...a.buttons,a.body]) if (b) byPart.set(b,key)
  }
  let frame, last, meter, vessel, temp, route, lamp
  function choose(id,title,pairs) {
    const select=add('select',id,title)
    for(const [key,label] of pairs) select.add(new Option(label,key))
    extra.append(select)
    return select
  }
  function options(key,a) {
    extra.replaceChildren()
    meter=vessel=temp=route=lamp=null
    if (a.kind==='valve') {
      temp=add('input','mix',t('Estimated temperature','估算水温'))
      temp.type='range'
      temp.min=0
      temp.max=100
      temp.value=Math.round(frame.mix[key]*100)
      temp.onchange=()=>send({fixture:key,mix:+temp.value/100,
        value:frame.switches[key]?frame.opening[key]:0,configure:!frame.switches[key]})
      extra.append(t('Cold','冷'),temp,t('Hot','热'))
      if(a.shower) {
        route=choose('outlet',t('Outlet','喷头'),Object.keys(outlets).filter(k=>outlets[k].control===key)
          .map(k=>[k,outlets[k].moving?t('Hand shower','手持花洒'):t('Rain shower','顶喷')]))
        route.onchange=()=>send({fixture:key,outlet:route.value,configure:true})
      }
    }
    if(a.assignable) {
      lamp=choose('lamp',t('Assign a light for this session','为本次仿真指定灯具'),
        [['',t('Link a light','关联灯具')],...names.filter(k=>actions[k].kind==='light').map(k=>[k,k])])
      lamp.onchange=()=>send({fixture:key,lamp:lamp.value,configure:true})
    }
    if((a.kind==='valve'||a.kind==='coffee') && Object.keys(vessels).length) {
      vessel=choose('vessel',t('Monitor vessel','查看容器水量'),Object.keys(vessels).map(k=>[k,k.replaceAll('_',' ')]))
      if (a.kind==='coffee' && vessels.coffee_cup) vessel.value='coffee_cup'
      meter=add('output','volume',t('Estimated contents','估算容量'))
      extra.append(meter)
      vessel.onchange=()=>update(frame)
    }
  }
  function update(next) {
    frame=next
    const key=pick.value, a=actions[key], kind=a.kind, active=frame.switches[key]
    if(last!==key || frame.time===0) {options(key,a);last=key}
    if(route) route.value=frame.routes[key]
    if(lamp) lamp.value=frame.targets[key]||''
    if(meter) {
      const c=frame.hydraulics?.contents[vessel.value]
      meter.value=c?Math.round(1000*c.litres)+' mL'+(c.temperature_c!=null?' · '+Math.round(c.temperature_c)+'°C':''):'—'
    }
    action.textContent = kind==='valve' ? (active?t('Close','关闭'):t('Open','打开')) :
      kind==='flush'?labels.flush:kind==='plug'?(active?t('Unplug','拔出'):t('Insert','插入')):
      kind==='blind'?(active?t('Raise','升起'):t('Lower','放下')):
      kind==='coffee'?(active?t('Stop','停止'):a.virtual?t('Simulate brew','模拟冲泡'):t('Brew','冲泡')):
      (active?t('Turn off','关'):t('Turn on','开'))
    action.disabled=frame.powered[key]===false && kind!=='plug'
    const source=frame.water[frame.routes[key]||key]
    const rate=source?.flow_lpm||0
    const temperature=rate?source.temperature_c:15+40*frame.mix[key]
    const state=active?t('On','已开启'):t('Off','已关闭')
    const plug=action.disabled && names.find(n=>actions[n].kind==='plug' && actions[n].device===key)
    const check=plug && (frame.connected[plug]?actions[plug].outlet:plug)
    reading.value=action.disabled?t('No power','未供电')+(check?' · '+check:''):
      kind==='valve'?rate.toFixed(1)+' L/min · '+Math.round(temperature)+'°C':
      kind==='blind'?Math.round(100*(frame.opening[key]||0))+'%':
      kind==='flush' && source?source.litres.toFixed(2)+' L':
      kind==='plug'?(active?t('Connected','已连接'):t('Disconnected','已断开')):
      kind==='coffee'&&source?Math.round(source.litres*1000)+' mL':
      frame.targets[key]?state+' · '+frame.targets[key]:state
    reading.title=a.device||frame.targets[key]||reading.value
    if (action.disabled && check) action.title=t('Check ','请检查 ')+check
    else action.title=action.textContent
    if (kind==='plug' && a.device) {
      const status=frame.powered[a.device]?t('Powered','已供电'):t('No power','未供电')
      reading.title=reading.value+' · '+a.device+' · '+status
      reading.value=reading.value+' · '+a.device
    }
  }
  function follow(key) {
    if (byPart.has(key)) {pick.value=byPart.get(key);update(frame)}
  }
  select.addEventListener('change',()=>follow(select.value))
  pick.onchange=()=>{
    update(frame)
    const a=actions[pick.value],button=a.body||a.buttons[0]
    if (button) select.value=button
  }
  locate.onclick=()=>{
    pick.onchange()
    const a=actions[pick.value]
    focus(pick.value,a.body||a.buttons[0])
  }
  action.onclick=()=>send({fixture:pick.value,value:frame.switches[pick.value]?0:1})
  return {update,follow}
}
