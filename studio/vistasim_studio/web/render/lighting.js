import * as T from 'three'

// Intensity and colour are stored on the scene. Camera intrinsics never change.
const presets = {
  original: [0xfff3e0, 1.68, 0xf6f9ff, 0.52, 0.84, 0xffffff, 1],
  daylight: [0xfff5e4, 2.02, 0xddefff, 0.64, 0.84, 0xfff9f2, 1.07],
  dusk: [0xffb16c, 1.18, 0xd9d8ff, 0.36, 0.43, 0xffc996, 0.86],
  overcast: [0xdeeeff, 0.73, 0xf0f7ff, 1.18, 0.94, 0xe0f0ff, 1],
  night: [0xffbe78, 0.82, 0x8cacf2, 0.24, 0.26, 0x91acdf, 0.65],
}
export function lighting(room, style = {}) {
  const { scene, renderer } = room
  if (room.roomId === 'workspace') {
    scene.background = new T.Color(0xe2e5e6)
    renderer.toneMappingExposure = 1
  }
  const [sun, key, sky, fill, env, tint, mult] = presets[style.preset] || presets.original
  room.liveLight = style
  const gain = style.gain ?? 1
  for (const light of scene.children) {
    if (light.isDirectionalLight) {
      light.color.setHex(sun)
      light.intensity = key * gain
    }
    if (light.isHemisphereLight) {
      light.color.setHex(sky)
      light.intensity = fill * gain
    }
  }
  scene.environmentIntensity = env * gain
  const unlit = new Set(room.surfaces.map((m) => m.material).filter((m) => m.isMeshBasicMaterial))
  for (const mat of unlit) mat.color.setHex(tint).multiplyScalar(gain * mult)
  renderer.shadowMap.needsUpdate = true
}

const wraps = { 10497: T.RepeatWrapping, 33071: T.ClampToEdgeWrapping, 33648: T.MirroredRepeatWrapping }
export function appearance(mesh, style, texture) {
  if (mesh.userData.optical) return
  const orig = mesh.userData.original
  const map = style?.solid ? null : texture || orig.map
  // Only dedicated imported textures may repeat. Captured atlases pack unrelated surfaces.
  if (map && (texture || style?.texture_sha256)) {
    const [s, t] = (texture ? null : style?.wrap) || [10497, 10497]
    if (map.wrapS !== wraps[s] || map.wrapT !== wraps[t]) {
      map.wrapS = wraps[s]
      map.wrapT = wraps[t]
      map.needsUpdate = true
    }
  }
  if (mesh.material !== orig) mesh.material.dispose()
  mesh.material = style
    ? new T.MeshStandardMaterial({
        color: style.base_color_factor
          ? new T.Color(...style.base_color_factor)
          : style.color || '#ffffff',
        roughness: style.roughness ?? 0.78,
        metalness: style.metalness ?? 0.02,
        map,
        side: T.DoubleSide,
        envMapIntensity: 0.55,
      })
    : orig
}
