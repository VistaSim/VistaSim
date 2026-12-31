import * as T from 'three'

// Geometry is link-local even when a parent drawer or book rotates. Align its
// original horizontal axes once and use physical metres for repeated finishes.
const families = [
  'wood',
  'metal',
  'fabric',
  'leather',
  'ceramic',
  'stone',
  'print',
  'paper',
  'paint',
  'book',
]
const detail = `
uniform vec3 m107Size;
uniform vec4 m107Recipe; // family, strength, reserved, seed
uniform float m107Artwork, m107Floor;
uniform vec4 m107Tile; // sRGB swatch mean and physical repeat in metres
float m107Relief=0.;
#ifndef M107_DRY
uniform sampler2D m107Map;
#endif
float m107Grain(vec2 x) {
  vec2 i = floor(x), f = smoothstep(vec2(0.), vec2(1.), fract(x));
  vec4 h = fract(vec4(i.x, i.x + 1., i.x, i.x + 1.) * .1031
               + vec4(i.y, i.y, i.y + 1., i.y + 1.) * .11369);
  h *= h + 33.33;
  h = fract(h * h);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y) - .5;
}
vec3 m107Finish(vec3 base, vec3 p) {
  vec3 dx=dFdx(p), dy=dFdy(p), n=normalize(cross(dx,dy)), a=abs(n);
  float footprint=max(length(dx),length(dy));
  float micro=1.-smoothstep(.00045,.003,footprint);
  vec3 f=p/m107Size;
  vec2 uv = a.z > max(a.x,a.y) ? p.xy : (a.x > a.y ? p.yz : p.xz);
  vec2 face = a.z > max(a.x,a.y) ? vec2(f.x,-f.y)
    : (a.x > a.y ? vec2(sign(n.x)*f.y,-f.z) : vec2(-sign(n.y)*f.x,-f.z));
  float seed=m107Recipe.w;
  vec2 stripe=uv + vec2(seed, seed*.618);
  float grain=m107Grain(stripe*vec2(178.,320.))*micro;
  int family=int(m107Recipe.x);
  vec3 c=base;
  float lum=dot(base,vec3(.24,.66,.10));
  float mask=1.;
  if(family==0) {
    // Shared grain phase for pieces of a link, with smaller pores up close.
    if (m107Floor>.5 && a.z>.8) {
      float band = uv.y/.09;
      float edge = abs(fract(band+.5)-.5);
      float r = max(fwidth(band), .002);
      float line = (1.-smoothstep(.0,.014+r,edge)) * (1.-smoothstep(.012,.11,r));
      c *= 1. + .045*m107Grain(vec2(floor(band),.5)) - .22*line;
    }
    float bend=m107Grain(stripe*vec2(4.,17.));
    float rings=sin(310.*uv.y+9.*bend+seed);
    float fibres=m107Grain(stripe*vec2(14.,430.)+bend);
    c*=1.+.11*bend+.052*rings*(1.-smoothstep(.004,.012,footprint))+.28*micro*fibres;
  } else if(family==1) {
    c*=1.+.22*micro*m107Grain(stripe*vec2(18.,995.));
  } else if(family==2) {
    float warp=sin(2900.*uv.x)*sin(2520.*uv.y);
    c*=1.+.14*micro*warp+.22*grain;
  } else if(family==3) {
    c*=1.+.30*grain+.08*m107Grain(stripe*68.);
  } else if(family==4) {
    c*=1.+.045*grain;
  } else if(family==5) {
    float vein=m107Grain(uv*4.+m107Grain(uv*12.)*.34);
    c*=1.+.13*grain-.17*(1.-smoothstep(.01,.055,abs(vein)));
  } else if(family==7) {
    c*=1.+.12*grain+.08*micro*sin(4400.*uv.y);
  } else if(family==8) {
    c*=1.+.047*grain+.021*m107Grain(stripe*54.);
  } else {
    // Keep local Z upright even on short, wide books. For a horizontal stack
    // Z is thickness and the title runs along the longer horizontal axis.
    // Use the signed face normal to preserve reading order on opposite sides.
    if(family==9) {
      bool stacked=m107Size.z<min(m107Size.x,m107Size.y);
      bool longX=m107Size.x>m107Size.y;
      vec3 q=longX?f.yxz:f, b=longX?n.yxz:n;
      if(stacked) {
        q=q.zxy;
        b=b.zxy;
        face=vec2(q.x,(longX?-1.:1.)*q.z*sign(b.y));
      } else {
        face=vec2((longX?1.:-1.)*q.x*sign(b.y),-q.z);
      }
      mask=smoothstep(.42,.83,abs(b.y));
      float cloth=.12*grain+.07*micro*sin(2300.*uv.x)*sin(2100.*uv.y);
      float trim=abs(max(abs(q.y),abs(q.z))-.451);
      float border=1.-smoothstep(.002,.006+fwidth(trim),trim);
      c=c*(1.+cloth)+vec3(.16,.106,.036)*border*abs(b.x);
      c*=1.+.085*micro*sin(190.*q.x)*abs(b.z);
    } else {
      mask=1.-smoothstep(.39,.49,max(abs(face.x),abs(face.y)));
    }
    #ifndef M107_DRY
    if(m107Artwork<0.){
      vec2 coord=clamp(face+.5,.018,.982);
      float count=family==6?8.:16.;
      coord.x=(coord.x+mod(seed,count))/count;
      float foil=texture(m107Map,coord).r;
      vec3 ink=mix(vec3(.85,.65,.32),vec3(.036,.022,.012),smoothstep(.18,.41,lum));
      c=mix(c,ink,.90*mask*foil);
    }
    #endif
  }
  #ifndef M107_DRY
  if(m107Artwork>0.) {
    vec2 sampleUV=m107Floor>.5?fract(uv/vec2(1.20,.54)):clamp(face+.5,.002,.998);
    // Keep texture coordinates continuous across tile boundaries. Wrapping
    // in the sampler (not fract) avoids broad, blurry mip bands at each seam.
    if(m107Tile.w>0.) {
      vec2 dims=vec2(textureSize(m107Map,0));
      vec2 phase=m107Floor>.5?vec2(0.):fract(vec2(seed*.618,seed*.347));
      sampleUV=uv*max(dims.x,dims.y)/(m107Tile.w*dims)+phase;
    }
    vec3 texel=texture(m107Map,sampleUV).rgb;
    vec3 albedo=pow(texel,vec3(2.2));
    if(m107Tile.w>0.) {
      // Transfer fine contrast, not the swatch's absolute colour. A cream
      // fabric can supply the weave of dark upholstery without bleaching it.
      vec3 luma=vec3(.2126,.7152,.0722);
      float ratio=dot(texel,luma)/max(.015,dot(m107Tile.rgb,luma));
      float detail=pow(clamp(ratio,.45,1.65),2.2);
      albedo=c*detail;
      // A small, bounded estimate of weave/grain relief for grazing light.
      // It changes only shading, never depth or physical geometry.
      float height=family==2?.00011:(family==0?.00006:0.);
      m107Relief=height*(detail-1.)*m107Artwork*m107Recipe.y;
    }
    c=mix(c,albedo,mask*m107Artwork);
  }
  #endif
  return mix(base, max(c,vec3(0.)),m107Recipe.y);
}
`

// Approximate the local surface gradient using view-space derivatives.
// The scale cap prevents high-contrast texels from producing specular spikes.
const relief = `
  if(m107Tile.w>0.) {
    vec3 dpX=-dFdx(vViewPosition), dpY=-dFdy(vViewPosition);
    vec3 r1=cross(dpY,normal), r2=cross(normal,dpX);
    float det=dot(dpX,r1);
    vec3 slope=(dFdx(m107Relief)*r1+dFdy(m107Relief)*r2)*sign(det)/max(1.e-12,abs(det));
    normal=normalize(normal-slope*min(1.,.14/max(1.e-6,length(slope))));
  }
`

function texture({ bytes, width, height, channels }, tiled) {
  const raw = atob(bytes)
  if (
    ![1, 3].includes(channels) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    Math.max(width, height) > 2048 ||
    raw.length !== width * height * channels
  )
    throw Error('Invalid material artwork')
  const mono = channels === 1
  const pixels = new Uint8Array(width * height * (mono ? 1 : 4))
  for (let i = 0, j = 0; i < raw.length; i++) {
    pixels[j++] = raw.charCodeAt(i)
    if (!mono && j % 4 === 3) pixels[j++] = 255
  }
  const tex = new T.DataTexture(pixels, width, height, mono ? T.RedFormat : T.RGBAFormat)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  if (tiled) tex.wrapS = tex.wrapT = T.MirroredRepeatWrapping
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

const coords = `
uniform vec3 m107Center;
uniform float m107Floor;
uniform vec2 m107Rot;
vec3 m107Align(vec3 p){
  if (m107Floor>.5) return (modelMatrix * vec4(p, 1.)).xyz;
  return vec3(dot(m107Rot,p.xy),dot(vec2(-m107Rot.y,m107Rot.x),p.xy),p.z)-m107Center;
}
`

export function makeMaterials(data) {
  const textures = new Map()
  const hd = data.profile === 'simengine.material-hd/1'
  function apply(material, index, mesh) {
    const row = data.parts[index]
    if (!row || material.transparent || !data.strength) return
    const family = families.indexOf(row.family)
    if (family < 0) throw Error('Unsupported material program')
    const morning =
      material.isRawShaderMaterial && material.fragmentShader.includes('void shadeMorning(){')
    if (
      !morning &&
      !material.isMeshStandardMaterial &&
      !material.isMeshBasicMaterial &&
      !material.isMeshPhongMaterial
    )
      return
    const tile = new T.Vector4(0, 0, 0, 0)
    if (row.tile_m != null) {
      const mean = row.tile_mean
      if (!Number.isFinite(row.tile_m) || row.tile_m < 0.01 || row.tile_m > 10 ||
          !Array.isArray(mean) || mean.length !== 3 ||
          !mean.every(x => Number.isFinite(x) && x >= 0 && x <= 1))
        throw Error('Invalid metric texture')
      tile.set(...mean, row.tile_m)
    }
    // Preserve the explicit zero used by the no-art control. A fit must not
    // silently multiply a positive 0.5 amount down by another global gain.
    const active = hd && row.image != null && row.amount > 0
    const uniforms = {
      m107Tile: { value: tile },
      m107Center: { value: new T.Vector3(...row.center) },
      m107Size: { value: new T.Vector3(...row.size) },
      m107Rot: { value: new T.Vector2(Math.cos(row.yaw), Math.sin(row.yaw)) },
      m107Recipe: {
        value: new T.Vector4(family, active ? 1 : data.strength, 0, row.seed % 251),
      },
      m107Floor: { value: row.floor ? 1 : 0 },
      m107Artwork: { value: active ? Math.max(0.5, row.amount) : row.amount ?? -1 },
    }
    const id = row.image ?? (family === 9 ? 'foil' : family === 6 ? 'labels' : null)
    // Morning's original dry path is retained for existing recordings.
    // Its joint stage aliases the two inactive solid samplers when necessary.
    const dry = (morning && !hd) || id === null
    if (!dry) {
      const tileKey = tile.w > 0 ? 'repeat:' + id : 'clamp:' + id
      if (!textures.has(tileKey)) textures.set(tileKey, texture(data.images[id], tile.w > 0))
      uniforms.m107Map = { value: textures.get(tileKey) }
    }
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => 'materials107:' + (dry ? 'surface:' : 'print:') + key
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      Object.assign(shader.uniforms, uniforms)
      const code = (dry ? '#define M107_DRY\n' : '') + detail
      if (morning) {
        shader.vertexShader = shader.vertexShader.replace(
          'void main(){',
          coords + 'out vec3 m107Point;\nvoid main(){m107Point=m107Align(position);',
        )
        shader.fragmentShader = shader.fragmentShader
          .replace('void shadeMorning(){', 'in vec3 m107Point;\n' + code + 'void shadeMorning(){')
          .replace(
            'shadeMorning();outColor.rgb*=grade;',
            'shadeMorning();outColor.rgb=pow(m107Finish(pow(max(outColor.rgb,vec3(0.)),vec3(2.2)),m107Point),vec3(1./2.2))*grade;',
          )
        return
      }
      shader.vertexShader =
        coords +
        'varying vec3 m107Point;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nm107Point=m107Align(transformed);',
        )
      shader.fragmentShader =
        'varying vec3 m107Point;\n' +
        code +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            '#include <map_fragment>\ndiffuseColor.rgb=m107Finish(diffuseColor.rgb,m107Point);',
          )
          .replace(
            '#include <normal_fragment_maps>',
            '#include <normal_fragment_maps>\n' + (material.isMeshBasicMaterial ? '' : relief),
          )
    }
  }
  return {
    apply,
    dispose() {
      for (const value of textures.values()) value.dispose()
      textures.clear()
    },
  }
}
