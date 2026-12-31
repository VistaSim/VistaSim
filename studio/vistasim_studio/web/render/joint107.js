import * as T from 'three'

// Pack the two lighting iterations in one 3D texture. Interpolate only between
// texel centres of the relevant subvolume, including at the room boundary.
function fields(lights, uniforms) {
  if (!lights.length) return null
  const width = Math.max(...lights.map((p) => p.size[0]))
  const height = Math.max(...lights.map((p) => p.size[1]))
  const depth = lights.reduce((sum, p) => sum + p.size[2], 0)
  if (width > 64 || height > 64 || depth > 32) throw Error('Invalid lighting field dimensions')
  const bytes = new Uint8Array(4 * width * height * depth)
  let offset = 0
  for (const p of lights) {
    const [nx, ny, nz] = p.size
    if (p.grid.length !== 4 * Math.ceil((nx * ny * nz * 4) / 3)) throw Error('Invalid lighting field')
    const raw = atob(p.grid)
    if (raw.length !== nx * ny * nz * 4) throw Error('Invalid lighting field')
    let k = 0
    for (let z = offset; z < offset + nz; ++z) {
      for (let y = 0; y < ny; ++y) {
        const start = 4 * (z * height + y) * width
        for (let x = 0; x < nx * 4; ++x) bytes[start + x] = raw.charCodeAt(k++)
      }
    }
    offset += nz
  }
  const tex = new T.Data3DTexture(bytes, width, height, depth)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  uniforms.j107Field = { value: tex }
  uniforms.j107Eye = { value: new T.Vector3() }
  return tex
}

// Evaluate the bilinear pose field once per frame, using the camera look vector.
function cameraResponse(p, camera, out) {
  const e = camera.matrixWorld.elements
  const look = [1, -e[8], -e[9], -e[10]]
  const at = (i) =>
    T.MathUtils.clamp((e[12 + i] - p.lo[i]) / (p.hi[i] - p.lo[i]), 0, 1) * (p.size[i] - 1)
  const x = at(0)
  const y = at(1)
  const ix = Math.min(Math.floor(x), p.size[0] - 2)
  const iy = Math.min(Math.floor(y), p.size[1] - 2)
  for (let c = 0; c < 3; ++c) {
    let value = 0
    for (let j = iy; j <= iy + 1; ++j) {
      for (let i = ix; i <= ix + 1; ++i) {
        const weight = (1 - Math.abs(x - i)) * (1 - Math.abs(y - j))
        for (let k = 0; k < 4; ++k) value += weight * look[k] * p.pose[j][i][k][c]
      }
    }
    out.setComponent(c, T.MathUtils.clamp(value, -18, 18))
  }
}

// Build variants by stage sequence only. Scene contents are numerical uniforms,
// never code, texture URLs, material identities or learned per-frame images.
export function makeJoint(stages) {
  if (!Array.isArray(stages) || stages.length > 4) throw Error('Invalid response stages')
  const uniforms = {}
  const lights = stages.filter((s) => s.stage === 'lighting').map((s) => s.params)
  const texture = fields(lights, uniforms)
  let header = ''
  let body = ''
  let z = 0
  let links, filter
  if (texture) {
    header += 'uniform highp sampler3D j107Field; uniform vec3 j107Eye;\n'
    body += `
      vec3 v = normalize(j107Eye - world);
      vec3 g = cross(dFdx(world), dFdy(world));
      vec3 n = length(g) > 0.0 ? normalize(g) : v;
      if (dot(n,v) < 0.0) n = -n;
      float f = 1.0 - clamp(dot(n,v),0.0,1.0);
    `
  }
  stages.forEach(({ stage, params: p, strength }, i) => {
    const u = 'j107s' + i
    uniforms[u] = { value: strength }
    header += 'uniform float ' + u + ';\n'
    body += `{
      float l = 2.0 * dot(c,vec3(.25,.60,.15)) - 1.0;
      vec3 d;
    `
    if (stage === 'lighting') {
      const { width, height, depth } = texture.image
      const [nx, ny, nz] = p.size
      uniforms[u + 'Lo'] = { value: new T.Vector3(...p.lo) }
      uniforms[u + 'Inv'] = { value: new T.Vector3(...p.hi.map((h, j) => 1 / (h - p.lo[j]))) }
      uniforms[u + 'Scale'] = {
        value: new T.Vector3((nx - 1) / width, (ny - 1) / height, (nz - 1) / depth),
      }
      uniforms[u + 'Bias'] = { value: new T.Vector3(0.5 / width, 0.5 / height, (z + 0.5) / depth) }
      uniforms[u + 'A'] = { value: new Float32Array(p.angles.flat()) }
      z += nz
      header += `uniform vec3 ${u}Lo, ${u}Inv, ${u}Scale, ${u}Bias, ${u}A[7];\n`
      body += `
        vec3 q = clamp((world - ${u}Lo) * ${u}Inv, 0., 1.);
        vec4 probe = texture(j107Field, q * ${u}Scale + ${u}Bias);
        probe = (probe * 255. - 128.) * (vec4(40.,40.,40.,12.) / 127.);
        d = probe.rgb + probe.a * l + mat3(${u}A[0],${u}A[1],${u}A[2]) * n
            + mat3(${u}A[3],${u}A[4],${u}A[5]) * v + ${u}A[6] * f*f;
      `
    } else if (stage === 'material') {
      links = p.links
      header += 'uniform vec3 j107Link;\n'
      body += 'd = j107Link;\n'
    } else if (stage === 'filter') {
      filter = p
      uniforms.j107Camera = { value: new T.Vector3() }
      uniforms.j107Tone = { value: new Float32Array(p.tone.flat()) }
      header += 'uniform vec3 j107Camera, j107Tone[5];\n'
      body += `
        d = j107Camera + j107Tone[0] + j107Tone[1]*l + j107Tone[2]*l*l
            + (j107Tone[3]*(c.r-c.g)+j107Tone[4]*(c.b-c.g)) * (255./80.);
      `
    } else throw Error('Unknown joint response stage')
    body += `
      c = clamp(c + ${u} * (1. - .66*l*l) * clamp(d,-44.,44.) / 255., 0.,1.);
    }\n`
  })
  const finish = `
    ${header}
    uniform vec4 j107Surface; uniform float j107Gain, j107Trust;
    vec3 j107Response(vec3 src,vec3 world) {
      vec3 c = clamp(src,0.,1.);
      ${body}
      // Only optional photometric corrections are attenuated. The incoming
      // surface already contains the full image atlas and procedural detail.
      vec3 response = (mix(src, c, j107Surface.x) - 128./255.) * j107Gain;
      return mix(src, clamp(response + (128. + j107Surface.yzw) / 255., 0., 1.), j107Trust);
    }
  `
  const variant = stages.map((s) => s.stage).join('-')
  return {
    apply(material, id, local = [1, 0, 0, 0, 1], trust = { value: 1 }) {
      const raw = material.isRawShaderMaterial
      if (raw && !material.uniforms.solidDepth) return
      const previous = material.onBeforeCompile
      const key = material.customProgramCacheKey()
      material.customProgramCacheKey = () => key + ':joint107:' + variant
      material.onBeforeCompile = function (shader, renderer) {
        previous.call(this, shader, renderer)
        Object.assign(shader.uniforms, uniforms)
        shader.uniforms.j107Trust = trust
        shader.uniforms.j107Surface = { value: new T.Vector4(...local.slice(0, 4)) }
        shader.uniforms.j107Gain = { value: local[4] }
        if (links) shader.uniforms.j107Link = { value: new T.Vector3(...(links[id] || [0, 0, 0])) }
        const output = raw ? 'outColor.rgb' : 'gl_FragColor.rgb'
        const main = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/
        if (!main.test(shader.fragmentShader)) throw Error('Unknown joint shader output')
        if (raw) {
          // Morning supplies the same zero texture to both inactive inputs.
          if (texture && shader.uniforms.solidRGB.value === shader.uniforms.solidDepth.value)
            shader.fragmentShader = shader.fragmentShader.replace(
              'uniform sampler2D solidDepth;',
              '#define solidDepth solidRGB\n',
            )
        } else {
          shader.vertexShader =
            'varying vec3 j107World;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              '#include <project_vertex>\nj107World = (modelMatrix * vec4(transformed, 1.)).xyz;',
            )
          shader.fragmentShader = 'varying vec3 j107World;\n' + shader.fragmentShader
        }
        shader.fragmentShader =
          shader.fragmentShader.replace(main, 'void j107Prior(){') +
          finish +
          `void main(){j107Prior(); ${output} = j107Response(${output}, ${raw ? 'wp' : 'j107World'});}`
      }
    },
    update(camera) {
      camera.updateWorldMatrix(true, false)
      if (texture) uniforms.j107Eye.value.setFromMatrixPosition(camera.matrixWorld)
      if (filter) cameraResponse(filter, camera, uniforms.j107Camera.value)
    },
    dispose() {
      texture?.dispose()
    },
  }
}
