// A scene package contains coefficients and texels only. Shader source lives here.
import * as T from 'three'
import { makeMaterials } from './material107.js'
import { makeProbes } from './probes107.js'
import { makeJoint } from './joint107.js'

function variant(source) {
  let material
  if (source.isRawShaderMaterial) {
    // Morning owns the sampler arrays and updates the uniforms each frame.
    material = new T.RawShaderMaterial()
    T.Material.prototype.copy.call(material, source)
    material.uniforms = { ...source.uniforms }
    material.map = source.map
    material.defines = { ...source.defines }
    material.vertexShader = source.vertexShader
    material.fragmentShader = source.fragmentShader
    material.glslVersion = source.glslVersion
  } else material = source.clone()
  const key = source.customProgramCacheKey()
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = source.onBeforeCompile.bind(source)
  return material
}

// Smooth confidence only modulates optional lighting and display adjustments.
// The original material and its atlas stay attached to the moving link.
function confidence(data, count) {
  if (!data) return { update() {}, values: {} }
  const { lo, hi, size, fields } = data
  if (![lo, hi, size].every(a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) ||
      size.some((n, i) => !Number.isInteger(n) || n < 2 || n > 40 || hi[i] <= lo[i]))
    throw Error('Invalid V107 confidence domain')
  const values = {}
  const entries = Object.entries(fields).map(([key, field]) => {
    if (!/^[1-9]\d*$/.test(key) || +key > count || !Array.isArray(field) ||
        field.length !== size[0] * size[1] * size[2] ||
        field.some(x => !Number.isInteger(x) || x < 0 || x > 255))
      throw Error('Invalid V107 confidence field')
    values[key] = { value: 1 }
    return [values[key], new Uint8Array(field)]
  })
  function update(camera) {
    const e = camera.matrixWorld.elements
    const at = [e[12], e[13], -e[10]].map((x, i) =>
      T.MathUtils.clamp((x - lo[i]) / (hi[i] - lo[i]), 0, 1) * (size[i] - 1))
    const [x,y,z] = at.map((v, i) => Math.min(Math.floor(v), size[i] - 2))
    for (const [gain, field] of entries) {
      let sum = 0
      for (let i = x; i <= x + 1; i++)
        for (let j = y; j <= y + 1; j++)
          for (let k = z; k <= z + 1; k++)
            sum += field[(i * size[1] + j) * size[2] + k] * (1 - Math.abs(i - at[0])) *
                (1 - Math.abs(j - at[1])) * (1 - Math.abs(k - at[2]))
      gain.value = sum / 255
    }
  }
  return { update, values }
}

export function make107(room, data) {
  const { binding, materials, stages } = data
  const { doc, roots } = room
  if (
    data.format !== 'simengine.render107/1' ||
    binding.room !== room.roomId ||
    binding.version !== room.version ||
    binding.geometry !== doc.geometry_sha256 ||
    binding.interiors !== (doc.interiors_sha256 || '') ||
    binding.keys.length !== Object.keys(roots).length ||
    binding.keys.some((key) => !Object.hasOwn(roots, key)) ||
    binding.parts !== room.surfaces.length
  )
    throw Error('Unmatched V107 scene')
  const ids = new Map(binding.keys.map((k, i) => [k, i + 1]))
  const trust = confidence(data.confidence, ids.size)
  const response = data.response || {}
  for (const [key, value] of Object.entries(response)) {
    if (!/^[1-9]\d*$/.test(key) || +key > ids.size || !Array.isArray(value) ||
        value.length !== 5 || !value.every(Number.isFinite) || value[0] < 0 || value[0] > 1 ||
        value[4] < 0.72 || value[4] > 1.12 || value.slice(1, 4).some(x => Math.abs(x) > 32)) throw Error('Invalid surface response')
  }
  const detail = makeMaterials(materials)
  const joint = makeJoint(stages)
  const probes = makeProbes(data.probes)
  const cached = new Map()
  function pass(current, camera, draw) {
    if (current.doc !== doc || current.roots !== roots) throw Error('Stale V107 program')
    joint.update(camera)
    trust.update(camera)
    if (data.probes.strength) probes.update(current)
    const saved = []
    try {
      for (const [index, mesh] of current.surfaces.entries()) {
        const src = mesh.material
        if (
          mesh.userData.optical ||
          src.transparent ||
          !(
            src.isMeshStandardMaterial ||
            src.isMeshPhongMaterial ||
            src.isMeshBasicMaterial ||
            (src.isRawShaderMaterial && src.uniforms.solidDepth)
          )
        )
          continue
        if (!data.probes.strength && !stages.length && !response[ids.get(mesh.userData.key)] &&
            (!materials.strength || !materials.parts[index]))
          continue
        let item = cached.get(index)
        if (item?.src !== src || item.version !== src.version || item.clone.map !== src.map) {
          item?.clone.dispose()
          const clone = variant(src)
          cached.set(index, (item = { src, clone, version: src.version }))
          if (materials.strength && materials.parts[index]) detail.apply(clone, index, mesh)
          const id = ids.get(mesh.userData.key)
          const local = response[id]
          probes.apply(clone, id, local?.[0], trust.values[id])
          if (stages.length || local) joint.apply(clone, id, local, trust.values[id])
        }
        if (src.color) item.clone.color.copy(src.color)
        saved.push([mesh, src])
        mesh.material = item.clone
      }
      return draw()
    } finally {
      for (const [mesh, src] of saved) mesh.material = src
    }
  }
  pass.dispose = () => {
    for (const { clone } of cached.values()) clone.dispose()
    cached.clear()
    probes.dispose()
    joint.dispose()
    detail.dispose()
  }
  return pass
}

async function digest(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}

export async function load107(room, pin, sceneBytes) {
  const response = await fetch(room.assetBase + 'render107.json')
  if (!response.ok) throw Error('Missing V107 package')
  const bytes = await response.arrayBuffer()
  if ((await digest(bytes)) !== pin) throw Error('V107 package changed')
  const data = JSON.parse(new TextDecoder().decode(bytes))
  if ((await digest(sceneBytes)) !== data.binding.scene) throw Error('V107 scene changed')
  return make107(room, data)
}
