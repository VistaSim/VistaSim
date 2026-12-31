import * as T from 'three'

// The room file identifies a flat panel and its front normal. No lighting or
// geometry from a previous frame is reused. Reflections are single-bounce.
export function planarMirror(room, panel) {
  const mesh = room.surfaces[panel.index] ?? room.surfaces.find(
    (m) => m.userData.owner === panel.owner && m.userData.part === panel.part,
  )
  if (!mesh) throw Error('Missing mirror panel')
  const normal = new T.Vector3(...panel.normal)
    .normalize()
    .applyAxisAngle(new T.Vector3(0, 0, 1), room.doc.assets[panel.owner].yaw || 0)
  const vertices = mesh.geometry.getAttribute('position')
  let front = -Infinity
  const corner = new T.Vector3()
  for (let i = 0; i < vertices.count; i++)
    front = Math.max(front, corner.fromBufferAttribute(vertices, i).dot(normal))
  const plane = new T.Plane(normal, -front)
  const camera = new T.PerspectiveCamera()
  const reflection = new T.Matrix4()
  // The same target is reused on redraws and allocated on the GPU only if visible.
  const target = new T.WebGLRenderTarget(768, 768, { depthBuffer: true })
  target.texture.colorSpace = T.SRGBColorSpace
  const material = new T.ShaderMaterial({
    uniforms: { mirror: { value: target.texture }, reflection: { value: reflection } },
    vertexShader: `
      uniform mat4 reflection;
      varying vec4 projected;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        projected = reflection * world;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform sampler2D mirror;
      varying vec4 projected;
      void main() {
        vec2 uv = .5 + .5 * projected.xy / projected.w;
        gl_FragColor = vec4(texture2D(mirror, uv).rgb * vec3(.86, .89, .87), 1.);
        #include <colorspace_fragment>
      }`,
  })
  return {
    capture(viewer, stylePass = null) {
      if (!mesh.parent.visible || !mesh.visible || mesh.material !== mesh.userData.original) return
      mesh.updateWorldMatrix(true, false)
      viewer.updateMatrixWorld()
      const check = new T.Matrix4().multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse)
      if (!new T.Frustum().setFromProjectionMatrix(check).intersectsObject(mesh)) return
      const wall = plane.clone().applyMatrix4(mesh.matrixWorld)
      const eye = viewer.getWorldPosition(new T.Vector3())
      const gap = wall.distanceToPoint(eye)
      if (gap <= viewer.near) return
      camera.position.copy(eye).addScaledVector(wall.normal, -2 * gap)
      camera.up.setFromMatrixColumn(viewer.matrixWorld, 1).reflect(wall.normal)
      const direction = viewer.getWorldDirection(new T.Vector3()).reflect(wall.normal)
      camera.lookAt(direction.add(camera.position))
      camera.updateMatrixWorld()
      camera.projectionMatrix.copy(viewer.projectionMatrix)
      const p = camera.projectionMatrix.elements
      // A reflected pinhole has its principal point mirrored horizontally.
      p[8] *= -1
      // Use the mirror itself as the near plane. The wall and the room behind
      // it must not occlude what the reflected camera sees in front of it.
      wall.applyMatrix4(camera.matrixWorldInverse)
      const { x, y, z } = wall.normal
      const clip = new T.Vector4(x, y, z, wall.constant)
      const far = new T.Vector4(Math.sign(x), Math.sign(y), 1, 1).applyMatrix4(
        camera.projectionMatrix.clone().invert(),
      )
      const span = clip.dot(far)
      if (span < 1e-6) return
      clip.multiplyScalar(2 / span)
      for (let i = 0; i < 4; i++) p[i * 4 + 2] = clip.getComponent(i) - p[i * 4 + 3]
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      reflection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      const renderer = room.renderer
      const previous = renderer.getRenderTarget()
      mesh.visible = false
      try {
        renderer.setRenderTarget(target)
        const draw = () => renderer.render(room.scene, camera)
        if (stylePass) stylePass(room, camera, draw)
        else draw()
      } finally {
        renderer.setRenderTarget(previous)
        mesh.visible = true
      }
      return { mesh, material }
    },
    dispose() {
      target.dispose()
      material.dispose()
    },
  }
}
