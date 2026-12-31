import * as T from 'three'
const fetchAsset = async (path, format) => {
  const r = await fetch(path)
  if (!r.ok) throw Error(path + ' ' + r.status)
  return r[format]()
}
// Compact offline assets preserve the vertex order. Decode the split-byte
// index stream, including negative and wrapping deltas.
function compactIndices(b, start, count, n) {
  const bytes = new Uint8Array(b, start, count * 2)
  const indices = new Uint16Array(count)
  let index = 0
  for (let i = 0; i < count; i++) {
    const code = bytes[i] | (bytes[i + count] << 8)
    index = (index + ((code >>> 1) ^ -(code & 1))) & 65535
    if (index >= n) throw Error('CAD index outside part')
    indices[i] = index
  }
  return indices
}
export async function cad(id) {
  const base = '/robot/' + id + '/'
  const [rig, b] = await Promise.all([
    fetchAsset(base + 'rig.json', 'json'),
    fetchAsset(base + 'cad.bin', 'arrayBuffer'),
  ])
  const root = new T.Group(),
    nodes = {},
    materials = {}
  for (let key of [rig.root, ...Object.keys(rig.joints)]) {
    let o = new T.Group()
    nodes[key] = o
    root.add(o)
    o.name = key
    o.userData.linkName = key
  }
  for (let [k, [color, metalness, roughness]] of Object.entries(rig.materials)) {
    const m = new T.MeshStandardMaterial({
      color: '#' + color,
      metalness,
      roughness,
      vertexColors: true,
    })
    if (k === 'status') {
      m.emissive.setHex(0x32c4c0)
      m.emissiveIntensity = 0.45
    }
    // Link-local microtexture stays fixed on moving actuators.
    m.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 cadPoint;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n cadPoint = position;',
        )
      shader.fragmentShader =
        'varying vec3 cadPoint;\n' +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
      float film=sin(dot(cadPoint.xyz,vec3(1312.,661.,524.)))*sin(dot(cadPoint.xyz,vec3(757.,987.,1441.)));
      float grain=fract(sin(dot(floor(cadPoint*1660.),vec3(12.9898,78.233,57.552)))*43758.545)-0.5;
      diffuseColor.rgb*=1.+.042*grain+.009*film;
      roughnessFactor=clamp(roughnessFactor+.055*grain+.012*film,.14,.9);`,
        )
    }
    materials[k] = m
  }
  for (let p of rig.parts) {
    const { n, offset: i, faces, link, mat } = p,
      g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(b, i, n * 3), 3))
    g.setAttribute('normal', new T.BufferAttribute(new Int16Array(b, i + 12 * n, 3 * n), 3, true))
    const compact = rig.encoding === 'cad-delta16-v1'
    const values = compact ? new Uint8Array(b, i + 18 * n, n) : new Uint16Array(b, i + 18 * n, n)
    const colors = new Uint8Array(3 * n)
    for (let j = 0; j < n; j++)
      colors.fill(compact ? values[j] : Math.round(values[j] / 257), 3 * j, 3 * j + 3)
    g.setAttribute('color', new T.BufferAttribute(colors, 3, true))
    const indices = compact
      ? compactIndices(b, i + 19 * n, faces * 3, n)
      : new Uint32Array(b, i + 20 * n, faces * 3)
    g.setIndex(new T.BufferAttribute(indices, 1))
    const m = new T.Mesh(g, materials[mat])
    m.castShadow = m.receiveShadow = true
    nodes[link].add(m)
  }
  return { root, nodes, rig }
}
export function studio(scene, renderer) {
  const lightStage = new T.Scene()
  lightStage.background = new T.Color(0.31, 0.35, 0.39)
  const card = (p, s, c) => {
    const m = new T.Mesh(
      new T.PlaneGeometry(...s),
      new T.MeshBasicMaterial({ color: new T.Color(...c), side: T.DoubleSide }),
    )
    m.position.fromArray(p)
    m.lookAt(0, 0, 0)
    lightStage.add(m)
  }
  card([0, 0, -3], [10, 10], [0.22, 0.17, 0.115])
  card([-2, 3, 2.2], [3.6, 2.5], [4.2, 4.5, 5.1])
  card([1, -3, 1], [0.75, 4], [2.3, 2.2, 1.95])
  card([2, 1, 3], [3.5, 1.1], [2.8, 2.7, 2.45])
  card([2, -0.4, 0.2], [0.6, 2], [0.04, 0.045, 0.06])
  const pm = new T.PMREMGenerator(renderer),
    env = pm.fromScene(lightStage, 0.018, 0.05, 12)
  scene.environment = env.texture
  scene.environmentIntensity = 0.84
  pm.dispose()
  lightStage.traverse((x) => {
    x.geometry?.dispose()
    x.material?.dispose()
  })
  const fill = new T.HemisphereLight(0xf6f9ff, 0xd4b999, 0.52)
  fill.position.set(0, 0, 1)
  scene.add(fill)
  const sun = new T.DirectionalLight(0xfff3e0, 1.68)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -1.1,
    right: 1.1,
    top: 1.1,
    bottom: -1.1,
    near: 0.1,
    far: 10,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.0015
  sun.shadow.radius = 2
  scene.add(sun, sun.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  let fixed = false
  return {
    env,
    // Anchor both the source and its shadow volume in the same world as the
    // compiled meshes. Cameras, robot poses and temporary overlays never enter it.
    fit(surfaces) {
      const bounds = new T.Box3()
      for (const mesh of surfaces) {
        mesh.updateWorldMatrix(true, false)
        bounds.expandByObject(mesh)
      }
      if (bounds.isEmpty()) throw Error('Empty lighting bounds')
      const center = bounds.getCenter(new T.Vector3())
      const half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5)
      const axis = new T.Vector3(1.6, -2.2, 3.18).normalize()
      const camera = sun.shadow.camera
      const right = camera.up.clone().cross(axis).normalize()
      const up = axis.clone().cross(right)
      const extent = (v) =>
        Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z + 0.25
      const x = extent(right), y = extent(up), z = extent(axis)
      if (!Number.isFinite(x + y + z)) throw Error('Invalid lighting bounds')
      sun.target.position.copy(center)
      sun.position.copy(center).addScaledVector(axis, z + 1)
      Object.assign(camera, { left: -x, right: x, top: y, bottom: -y, near: 0.1, far: 2 * z + 2 })
      camera.updateProjectionMatrix()
      // Aim for ~2 mm per texel across the room. Keep compact studios at
      // 2K; larger apartments otherwise lose thin contact shadows.
      const target = 2 * Math.max(x, y) > 4.096 ? 4096 : 2048
      const edge = Math.min(target, renderer.capabilities.maxTextureSize)
      if (sun.shadow.map && sun.shadow.map.width !== edge) {
        sun.shadow.map.dispose()
        sun.shadow.map = null
      }
      sun.shadow.mapSize.set(edge, edge)
      renderer.shadowMap.needsUpdate = true
      fixed = true
    },
    track(x, y) {
      if (fixed) {
        renderer.shadowMap.needsUpdate = true
        return
      }
      sun.target.position.set(x, y, 0.92)
      sun.position.set(x + 1.6, y - 2.2, 4.1)
      renderer.shadowMap.needsUpdate = true
    },
  }
}
