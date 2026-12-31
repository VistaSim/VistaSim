import * as T from 'three'

const field = `
varying vec3 p107World;
uniform highp sampler3D p107Light;
uniform vec3 p107Origin,p107Scale,p107Half[8];
uniform vec4 p107Box[8];
uniform float p107Cell,p107Blend,p107Self,p107Trust;
uniform int p107Count;
vec3 p107Diffuse(){
  vec3 g = cross(dFdx(p107World), dFdy(p107World));
  vec3 n = length(g)>0. ? normalize(g) : vec3(0.,0.,1.);
  vec3 uvw = (p107World - p107Origin + n*p107Cell*.90) * p107Scale;
  vec4 probe = texture(p107Light,uvw);
  float contact = 1.;
  for (int i=0; i<8; ++i) {
    if (i>=p107Count) break;
    if (p107Self == p107Box[i].w) continue;
    vec3 d = p107Box[i].xyz-p107World;
    float along = dot(d,n);
    if (along <= 0.) continue;
    vec3 gap = max(abs(d) - p107Half[i], vec3(0.));
    float reach = max(0.,along-dot(abs(n),p107Half[i]));
    float ao = exp(-length(gap)/(.012+.21*reach)-reach/.12);
    contact *= 1.-.47*ao;
  }
  vec3 bounce = (.42+.58*probe.rgb) * (1.-.30*probe.a);
  return mix(vec3(1.),bounce*max(.35,contact),p107Blend*p107Trust);
}
`

export function makeProbes(data) {
  const [nx, ny, nz] = data.size
  if (nx > 64 || ny > 64 || nz > 32 || data.grid.length > 700000) throw Error('Invalid probe grid')
  const bytes = Uint8Array.from(atob(data.grid), (c) => c.charCodeAt(0))
  if (bytes.length !== nx * ny * nz * 4) throw Error('Invalid probe payload')
  const tex = new T.Data3DTexture(bytes, nx, ny, nz)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const boxes = new Float32Array(32)
  const half = new Float32Array(24)
  const uniforms = {
    p107Light: { value: tex },
    p107Origin: { value: new T.Vector3(...data.lo) },
    p107Scale: { value: new T.Vector3(...data.size.map((n) => 1 / (n * data.cell))) },
    p107Cell: { value: data.cell },
    p107Count: { value: 0 },
    p107Box: { value: boxes },
    p107Half: { value: half },
  }
  const tmp = new T.Vector3()
  const bodies = Object.entries(data.bodies).map(([key, b]) => ({
    key,
    ...b,
    size: b.radius[0] * b.radius[1] * b.radius[2],
    motion: 0,
  }))
  function update(room) {
    // Give displaced items priority over stationary ones. Keep exactly eight
    // uniforms regardless of the number of movable objects in a large scene.
    for (const b of bodies) {
      const root = room.roots[b.key]
      root.updateWorldMatrix(true, false)
      const m = root.matrixWorld.elements
      b.motion =
        Math.hypot(m[12] - b.origin[0], m[13] - b.origin[1], m[14] - b.origin[2]) > 0.002 ||
        m[0] + m[5] + m[10] < 2.999
          ? 1
          : 0
    }
    bodies.sort((a, b) => b.motion - a.motion || b.size - a.size || a.id - b.id)
    uniforms.p107Count.value = Math.min(8, bodies.length)
    for (let i = 0; i < uniforms.p107Count.value; ++i) {
      const b = bodies[i]
      const mat = room.roots[b.key].matrixWorld
      const m = mat.elements
      tmp
        .fromArray(b.center)
        .applyMatrix4(mat)
        .toArray(boxes, i * 4)
      boxes[i * 4 + 3] = b.id
      const [x, y, z] = b.radius
      for (let j = 0; j < 3; ++j)
        half[i * 3 + j] = Math.abs(m[j]) * x + Math.abs(m[j + 4]) * y + Math.abs(m[j + 8]) * z
    }
  }
  function apply(material, id, scale = 1, trust = { value: 1 }) {
    // Morning already includes its own room-specific indirect lighting.
    if (material.isRawShaderMaterial || !data.strength) return
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':probes107'
    material.onBeforeCompile = function (shader, renderer) {
      previous.call(this, shader, renderer)
      Object.assign(shader.uniforms, uniforms, {
        p107Self: { value: id },
        p107Trust: trust,
        p107Blend: { value: scale * data.strength * (material.isMeshBasicMaterial ? 0.42 : 0.82) },
      })
      shader.vertexShader =
        'varying vec3 p107World;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\np107World=(modelMatrix*vec4(transformed,1.)).xyz;',
        )
      // Attenuate only diffuse light on lit materials. Specular highlights and
      // emission stay live; Basic has a baked RGB texture and gets a milder gain.
      const diffuse = material.isMeshBasicMaterial
        ? 'outgoingLight *= p107Diffuse();'
        : 'vec3 p107Gain=p107Diffuse(); reflectedLight.indirectDiffuse*=p107Gain; reflectedLight.directDiffuse*=mix(vec3(1.), p107Gain, .54);'
      const slot = material.isMeshBasicMaterial
        ? '#include <opaque_fragment>'
        : '#include <aomap_fragment>'
      shader.fragmentShader = field + shader.fragmentShader.replace(slot, diffuse + '\n' + slot)
    }
  }
  return { apply, update, dispose: () => tex.dispose() }
}
