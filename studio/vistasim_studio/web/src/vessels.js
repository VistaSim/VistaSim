// Open vessels use a cylindrical interior estimated from the collision base.
// Integrate vertical columns in the vessel's local frame. The free surface
// stays horizontal in the room even when a hand rotates the container.
export function makeVessels(T, scene, specs, water) {
  const up = new T.Vector3(0,0,1), vector = a => new T.Vector3().fromArray(a)
  const samples = Array.from({length:48},(_,i)=>2*(i+.5)/48-1)
  const weights = samples.map(x=>Math.sqrt(1-x*x)), area = weights.reduce((a,b)=>a+b)
  return Object.entries(specs || {}).map(([key,s])=>{
    const {radius:r,height:h} = s, capacity = Math.PI*r*r*h*1000
    const axis = up.clone(), rim = vector(s.rim), low = new T.Vector3()
    const offset = rim.clone().sub(vector(s.origin)), rotation = new T.Quaternion()
    const geo = new T.BufferGeometry()
    const vertices = new T.BufferAttribute(new Float32Array(48*18),3)
    geo.setAttribute('position',vertices)
    const mesh = new T.Mesh(geo,water.clone())
    mesh.name='contents/'+key
    mesh.visible=mesh.frustumCulled=false
    scene.add(mesh)
    let litres, heat, coffee, limit, cos, sin, lip
    function reset() { litres=heat=coffee=0; mesh.visible=false }
    function volume(z) {
      if (cos<=0) return 0
      let sum=0
      for (let i=0;i<samples.length;i++) {
        const depth = h + (z+samples[i]*r*sin)/cos
        sum += weights[i]*Math.min(h,Math.max(0,depth))
      }
      return capacity*sum/(area*h)
    }
    function pose(state) {
      const q=state.objects?.[s.body] || state.objects?.[key]
      if (q) {
        rotation.set(q[4],q[5],q[6],q[3]).normalize()
        rim.copy(offset).applyQuaternion(rotation).add(vector(q))
        axis.copy(up).applyQuaternion(rotation)
      } else {
        rim.fromArray(s.rim)
        axis.copy(up)
      }
      cos=axis.z
      sin=Math.sqrt(Math.max(0,1-cos*cos))
      low.copy(axis).multiplyScalar(cos).sub(up)
      if (sin<1e-6) low.set(1,0,0)
      else low.normalize()
      lip=rim.clone().addScaledVector(low,r)
      limit=volume(-r*sin)
    }
    function intersect(a,b) {
      if (cos<.05 || litres>=limit-1e-9) return null
      const da=a.clone().sub(rim).dot(axis), db=b.clone().sub(rim).dot(axis)
      if (da<0 || db>=0) return null
      const point=a.clone().lerp(b,da/(da-db))
      if (point.distanceToSquared(rim)>r*r) return null
      return {point,owner:key,normal:axis.clone(),vessel:true}
    }
    function fill(amount,packet) {
      const added=Math.min(amount,Math.max(0,limit-litres))
      heat+=packet.temperature*added
      coffee+=packet.coffee*added
      litres+=added
      return amount-added
    }
    function pour(dt) {
      if (litres<=limit+1e-10) return
      const amount=Math.min(litres-limit,dt*Math.max(.12,1.6*capacity))
      const packet={litres:amount,temperature:heat/litres,coffee:coffee/litres,
        point:lip.clone(),velocity:low.clone().setZ(0).normalize().multiplyScalar(.23),
        radius:Math.min(.009,Math.sqrt(amount/Math.max(dt,.001))*.012),age:0}
      packet.velocity.z=-.16
      heat-=packet.temperature*amount
      coffee-=packet.coffee*amount
      litres-=amount
      return packet
    }
    function display() {
      mesh.visible=litres>1e-8 && cos>.015 && limit>1e-8
      if (mesh.visible) {
        let bottom=-h*cos-r*sin, top=-r*sin
        for (let i=0;i<16;i++) {
          const z=(top+bottom)/2
          if (volume(z)<litres) bottom=z
          else top=z
        }
        const tangent=axis.clone().cross(low)
        const start=sin>1e-7 ? Math.max(-r,(-h*cos-top)/sin) : -r
        function edge(i,sign) {
          const x=start+(r-start)*i/48, y=Math.sqrt(Math.max(0,r*r-x*x))*sign
          return rim.clone().addScaledVector(low,x).addScaledVector(tangent,y)
            .addScaledVector(axis,(top+x*sin)/cos)
        }
        let index=0
        for(let i=0;i<48;i++) {
          const a=edge(i,-1), b=edge(i,1), c=edge(i+1,1), d=edge(i+1,-1)
          for (const v of [a,b,c,a,c,d]) vertices.setXYZ(index++,v.x,v.y,v.z)
        }
        vertices.needsUpdate=true
        mesh.material.color.set(coffee/litres>.1 ? 0x93502a : 0x8ee2fa)
      }
      return {litres,capacity_l:capacity,temperature_c:litres>1e-9?heat/litres:null,coffee_l:coffee}
    }
    reset()
    return {key,pose,fill,intersect,pour,display,reset}
  })
}
