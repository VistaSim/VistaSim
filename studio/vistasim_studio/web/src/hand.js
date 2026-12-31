import * as T from 'three'

// Reuse the live CAD geometry and renderer. Only redraw the inset when the
// selected hand or its articulation changes, independently of the room camera.
export function handPreview(canvas, renderer) {
  const scene = new T.Scene()
  scene.background = new T.Color(0)
  const camera = new T.OrthographicCamera(-.099,.099,.11,-.11,.01,2)
  camera.up.set(0,0,1)
  const key = new T.DirectionalLight(0xffffff,2.3)
  key.position.set(2,-1,3)
  scene.add(key,new T.HemisphereLight(0xffffff,0x8691ac,1.5))
  const group = new T.Group()
  scene.add(group)
  const ctx = canvas.getContext('2d')
  const viewport = new T.Vector4()
  const material = new T.MeshPhongMaterial({color:0xd6d9de,vertexColors:true})
  let current, pose
  return (nodes,side,angles) => {
    if (!nodes || !canvas.clientWidth) return
    if (side !== current) {
      current = side
      pose = null
      group.clear()
      for (const [name,node] of Object.entries(nodes)) {
        if (!name.startsWith(side+'_') || !/_(base2?|thumb|index|middle|ring|pinky)_/.test(name)) continue
        const copy = node.clone()
        for (const part of copy.children) {
          part.material = material
          part.castShadow = part.receiveShadow = false
        }
        group.add(copy)
      }
      const sign = side==='left' ? 1 : -1
      camera.position.set(.45,sign*.22,.11)
      camera.lookAt(0,-sign*.033,.078)
    }
    if (pose === angles) return
    pose = angles
    const base = nodes[side+'_base_link']
    group.quaternion.copy(base.quaternion).invert()
    group.position.copy(base.position).negate().applyQuaternion(group.quaternion)
    for (const link of group.children) {
      link.position.copy(nodes[link.name].position)
      link.quaternion.copy(nodes[link.name].quaternion)
    }
    const {width,height} = canvas, ratio = renderer.getPixelRatio()
    renderer.getViewport(viewport)
    const shadows = renderer.shadowMap.needsUpdate
    try {
      renderer.setViewport(0,0,width/ratio,height/ratio)
      renderer.render(scene,camera)
      const source = renderer.domElement
      ctx.drawImage(source,0,source.height-height,width,height,0,0,width,height)
    } finally {
      renderer.setViewport(viewport)
      renderer.shadowMap.needsUpdate = shadows
    }
  }
}
