;(()=>{
"use strict";
const exteriorFactory=T=>{

const V=(...x)=>new T.Vector3(...x)
const vert=`varying vec2 coord; varying vec3 place;
void main(){coord=uv;place=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const shades={
horizon:`
 float high=smoothstep(.88,1.18,coord.y);
 float sky=smoothstep(.38,.75,rgb.b)*smoothstep(.34,.61,rgb.g);
 rgb=mix(rgb,vec3(dot(rgb,vec3(.21,.72,.07))),.085);
 rgb=rgb*mix(1.40,1.02,sky)+vec3(.028,.041,.055)*mix(1.,.09,night);
 rgb=mix(rgb,zenith,high);
 rgb=mix(rgb,earth,smoothstep(.0,.23,-coord.y));
`,
lawn:`
 vec2 q=place.xy;
 vec3 other=texture2D(tex,coord*.513+sin(q.yx*.42)*.045).rgb;
 rgb=mix(rgb,other,.32);
 float mottled=.92+.08*sin(q.x*.6+cos(q.y*1.7))+.055*cos(q.y*1.7+sin(q.x));
 rgb=(rgb*1.22+vec3(.018,.024,.038))*mottled;
`,
ground:`
 vec2 q=place.xy;
 vec2 loc=.5+.45*sin(q*1.6+.74*sin(q.yx*1.71));
 vec3 grass=texture2D(tex,vec2(.45,.015)+loc*vec2(.052,.039)).rgb;
 rgb=mix(earth,grass,.23)*(.9+.04*cos(q.x*.1)+.08*sin(q.y*.75));
`,
tree:`
 if(texel.a<.44)discard;
 rgb=mix(rgb,vec3(dot(rgb,vec3(.22,.7,.08))),.22)*1.24;
 rgb=(rgb*vec3(.92,1.,1.06)+vec3(.016,.027,.045))*mix(vec3(1.),vec3(.065,.10,.145),night);
`,
brick:`
 rgb=(rgb*vec3(1.02,1.08,1.12)+vec3(.03,.041,.055))*mix(vec3(1.),vec3(.07,.10,.175),night);
`,
paint:`rgb*=mix(vec3(1.),vec3(.11,.17,.27),night);`
}
shades.row=`
    float sky=smoothstep(.5,.76,rgb.b)*smoothstep(.40,.68,rgb.g);
    rgb=mix(rgb,vec3(dot(rgb,vec3(.21,.72,.07))),.17);
    rgb=rgb*mix(1.48,1.01,sky)+vec3(.042,.059,.077);
    rgb=mix(rgb,vec3(.62,.757,.965),smoothstep(.88,1.22,coord.y));
 `
shades.turf=`
   vec2 q=place.xy;
   vec2 loc=.5+.46*sin(q*2.1+.8*sin(q.yx*1.6));
   vec3 grass=texture2D(tex,vec2(.500,.154)+loc*vec2(.031,.046)).rgb;
   float ao=.78-.16*exp(-.8*abs(q.y-7.3))-.14*exp(-1.5*abs(q.x-4.8));
   rgb=mix(grass,vec3(.23,.32,.069),.4)*ao+vec3(.014,.027,.038);
 `
shades.brick37=`
   float line=3.39-abs(place.x+2.17)*.785;
   float gap=max(0.,line-place.z);
   float ao=1.-.72*exp(-3.6*gap)-.12*exp(-4.*abs(.82-place.x));
   vec3 c=mix(rgb,vec3(dot(rgb,vec3(.22,.70,.08))),.23);
   rgb=c*vec3(1.00,1.10,1.12)*ao+vec3(.017,.024,.032);
   rgb*=mix(.71,1.,smoothstep(-2.,1.9,place.z));
   rgb*=.95+.035*cos(place.z*2.+place.x*.8)+.018*sin(3.4*place.x+1.2*place.z);
   rgb*=1.-.39*exp(-19.*abs(.78-place.x));
   float shadow=length((place.xz-vec2(-2.15,1.95))*vec2(2.35,5.));
   rgb*=.96-.33*exp(-1.5*shadow);
 `
shades.slate=`
      float course=(place.z-.6)/.157;
      float tile=(place.y+12.)/.245+.5*mod(floor(course),2.);
      float h=fract(sin(dot(floor(vec2(tile,course)),vec2(5.684,57.02)))*4375.);
      float a=fract(course),b=fract(tile);
      float seam=1.-smoothstep(.012,.07+min(.3,fwidth(course)*.4),min(a,b));
      seam*=1.-smoothstep(.28,1.1,max(fwidth(course),fwidth(tile)));
      float light=.105+.024*h-.023*seam+.019*(1.-a);
      rgb=vec3(.90,.98,1.13)*light*(.90+.25*rgb.r);
   `
async function decode(buf,meta){
 const v=new DataView(buf)
 if(v.getUint32(0,true)!==0x46546c67||v.getUint32(8,true)!==buf.byteLength)throw Error('Exterior length')
 const n=v.getUint32(12,true),g=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,n))),start=n+28
 const view=id=>{const x=g.bufferViews[id];return new Uint8Array(buf,start+x.byteOffset,x.byteLength)}
 const tex=await Promise.all(g.textures.map(async t=>{
   const u=URL.createObjectURL(new Blob([view(g.images[t.source].bufferView)],{type:'image/png'}))
   try{const m=await new T.TextureLoader(new T.LoadingManager()).loadAsync(u);m.colorSpace=T.SRGBColorSpace;m.anisotropy=6
    m.wrapS=m.wrapT=t.sampler?T.RepeatWrapping:T.MirroredRepeatWrapping;return m}
   finally{URL.revokeObjectURL(u)}
 }))
 const array=(i,type)=>{let a=view(g.accessors[i].bufferView);return new type(a.buffer,a.byteOffset,a.byteLength/4)}
 const w=new T.Scene(),night=+(meta.environment==='dusk')
 w.background=new T.Color(...meta.sky)
 for(const prim of g.meshes[0].primitives){
  const geo=new T.BufferGeometry(),a=prim.attributes,m=g.materials[prim.material],p=m.pbrMetallicRoughness,role=m.name
  const v=array(a.POSITION,Float32Array).slice(),uv=array(a.TEXCOORD_0,Float32Array).slice()
  for(let i=0;i<v.length;i+=3){let y=v[i+1];v[i+1]=-v[i+2];v[i+2]=y}
  for(let i=1;i<uv.length;i+=2)uv[i]=1-uv[i]
  geo.setAttribute('position',new T.BufferAttribute(v,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(new T.BufferAttribute(array(prim.indices,Uint32Array),1))
  const map=tex[p.baseColorTexture?.index]
  if(!Object.hasOwn(shades,role))throw Error('Unknown outdoor surface')
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{tex:{value:map||null},tint:{value:V(...p.baseColorFactor)},zenith:{value:V(...meta.sky)},earth:{value:V(...meta.earth)},night:{value:night}},vertexShader:vert,
   fragmentShader:`varying vec3 place; varying vec2 coord; uniform sampler2D tex; uniform vec3 tint,zenith,earth;uniform float night;
    void main(){vec4 texel=${map?'texture2D(tex,coord)':'vec4(1.)'};vec3 rgb=texel.rgb*tint;
    ${shades[role]}
    gl_FragColor=vec4(rgb,1.);
    #include <colorspace_fragment>
    }`})
   const o=new T.Mesh(geo,mat);o.name=role;w.add(o)
 }
 return w
}
function capture(outdoor,renderer,meta){
 const eye=new T.PerspectiveCamera(152,1,.03,200);eye.up.set(0,0,1);eye.position.fromArray(meta.center)
 eye.lookAt(eye.position.clone().add(V(...meta.out)))
 const n=1024
 const target=new T.WebGLRenderTarget(n,n,{type:T.HalfFloatType,format:T.RGBAFormat,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,depthBuffer:true})
 const previous=renderer.getRenderTarget()
 renderer.setRenderTarget(target);renderer.clear();renderer.render(outdoor,eye);renderer.setRenderTarget(previous)
 const values=new Uint16Array(n*n*4)
 renderer.readRenderTargetPixels(target,0,0,n,n,values)
 const tan=Math.tan(76*Math.PI/180)
 function integrate(test){
   const sums=[0,0,0];let total=0
   for(let j=0;j<n;j+=3)for(let i=0;i<n;i+=3){
     const x=(2*(i+.5)/n-1)*tan,y=(2*(j+.5)/n-1)*tan
     if(!test(x,y))continue
     const k=1/(1+x*x+y*y)**2;total+=k
     for(let c=0;c<3;c++)sums[c]+=T.DataUtils.fromHalfFloat(values[(j*n+i)*4+c])*k
   }
   return sums.map(x=>x/total)
 }
 const mean=integrate(()=>true), sky=integrate((x,y)=>y>.31), lower=integrate((x,y)=>y<-.15)
 if(mean.some(a=>a<=.0001||!isFinite(a)))throw Error('Invalid radiance probe')
 eye.updateMatrixWorld(true)
 const right=V().setFromMatrixColumn(eye.matrixWorld,0),up=V().setFromMatrixColumn(eye.matrixWorld,1),forward=V().setFromMatrixColumn(eye.matrixWorld,2).negate()
 const samples=[]
 for(let j=0;j<n;j+=32)for(let i=0;i<n;i+=32){
   for(let c=0;c<3;c++){let sum=0;for(let y=0;y<32;y+=4)for(let x=0;x<32;x+=4)sum+=T.DataUtils.fromHalfFloat(values[((j+y)*n+i+x)*4+c]);samples.push(+((sum/64).toFixed(5)))}
 }
 return {tex:target.texture,mean:V(...mean),sky,lower,tan,right,up,forward,samples,dispose:()=>target.dispose()}
}
// Project a second render of the very same camera only at the original glass fragments.
// This leaves exterior occlusion to the outdoor depth buffer and mullions to the indoor one.
// The outside pass temporarily replaces the indoor mesh material. Reuse the
// corresponding local-space relief and finish here, while keeping the view through the pane.
function finishPane(mat,id,data,maps) {
 const b=maps?.index.imagegenBindings?.[id]
 if(!b?.exterior)return
 const row=data.materials.parts[id], field=maps.index.maps[b.key], im=data.materials.images[b.key]
 if(!row||!field||!im||row.image!==b.key||field.source!==b.rgb||im.width!==field.w||im.height!==field.h)return
 const raw=atob(im.bytes), rgba=new Uint8Array(field.w*field.h*4)
 for(let j=0,k=0;j<raw.length;){
  rgba[k++]=raw.charCodeAt(j++);rgba[k++]=raw.charCodeAt(j++);rgba[k++]=raw.charCodeAt(j++);rgba[k++]=255
 }
 const make=bytes=>{
  const tex=new T.DataTexture(bytes,field.w,field.h,T.RGBAFormat)
  tex.generateMipmaps=true;tex.anisotropy=4;tex.minFilter=T.LinearMipmapLinearFilter
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;tex.needsUpdate=true
  return tex
 }
 const rgb=make(rgba), nrh=make(new Uint8Array(maps.body,field.start,rgba.length))
 mat.addEventListener('dispose',()=>{rgb.dispose();nrh.dispose()})
 const axes=[0,1,2].sort((a,b)=>row.size[b]-row.size[a])
 const c=Math.cos(row.yaw),s=Math.sin(row.yaw)
 const basis=[V(c,s,0),V(-s,c,0),V(0,0,1)]
 const axis=i=>new T.Vector4(...basis[i].toArray(),-row.center[i]).multiplyScalar(1/Math.max(.001,row.size[i]))
 Object.assign(mat.uniforms,{paneU:{value:axis(axes[0])},paneV:{value:axis(axes[1])},
  finishAlbedo:{value:rgb},finishNRH:{value:nrh}})
 mat.vertexShader='uniform vec4 paneU,paneV; varying vec2 finishUV;\n'+mat.vertexShader.replace('void main(){',
  'void main(){vec4 localPos=vec4(position,1.);finishUV=.5+vec2(dot(localPos,paneU),dot(localPos,paneV));')
 mat.fragmentShader='varying vec2 finishUV; uniform sampler2D finishAlbedo,finishNRH;\n'+mat.fragmentShader
  .replace('vec3 refl=textureLod(room,reflect(eye,N),1.85).rgb;',`
   vec4 nrh=texture2D(finishNRH,finishUV);
   vec3 finish=texture2D(finishAlbedo,finishUV).rgb;
   float micro=clamp(nrh.w-.53,-.12,.12);
   vec3 refl=textureLod(room,reflect(eye,N),clamp(1.85+3.*(nrh.z-.155),.85,3.)).rgb;`)
  .replace('gl_FragColor=vec4(mix(farColor,',`
   fr=clamp(fr+.025*micro,.04,.98);
   farColor*=1.+.038*(finish-vec3(.62))+.044*micro;
   gl_FragColor=vec4(mix(farColor,`)
 mat.userData.finish=b.key
}
async function prepare(room,bytes,meta,data,maps){
 const world=await decode(bytes,meta),renderer=room.renderer
 const probe=room.s3Probe=capture(world,renderer,meta)
 const target=new T.WebGLRenderTarget(16,16,{type:T.HalfFloatType,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
 const glass=meta.panes.map(p=>{
  const mesh=room.surfaces[p.id]
  if(!mesh||mesh.userData.part!==p.name)throw Error('Exterior geometry mismatch')
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{image:{value:target.texture},room:{value:null},mist:{value:p.mist},windowGain:{value:meta.windowGain||1}},
    vertexShader:`varying vec3 pos; varying vec3 norm; varying vec4 clip;
     void main(){vec4 p=modelMatrix*vec4(position,1.);pos=p.xyz;norm=mat3(modelMatrix)*normal;gl_Position=clip=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec3 pos;varying vec3 norm;varying vec4 clip;
    uniform samplerCube room;uniform sampler2D image;uniform float mist,windowGain;
    void main(){
     vec3 eye=normalize(pos-cameraPosition),N=normalize(norm);
     vec3 refl=textureLod(room,reflect(eye,N),1.85).rgb;
     vec2 st=clip.xy/clip.w*.5+.5;
     float fr=.056+.88*pow(1.-abs(dot(eye,N)),5.);
     vec3 farColor=textureLod(image,st,mist*7.5).rgb*windowGain;
     farColor=mix(farColor,vec3(.76,.81,.88),mist*.69);
     gl_FragColor=vec4(mix(farColor,refl*vec3(.96,.995,1.)+vec3(.031,.043,.057),fr),1.);
     #include <colorspace_fragment>
    }`})
  finishPane(mat,p.id,data,maps)
  return {mesh,mat}
 })
 return function link(pass){
  let visible=true
  const cam=new T.PerspectiveCamera()
  function walk(r,c,draw){
   return pass(r,c,()=>{
    if(!visible)return draw()
    const old=renderer.getRenderTarget(),sz=old?{x:old.width,y:old.height}:renderer.getDrawingBufferSize(new T.Vector2())
    const viewport=renderer.getViewport(new T.Vector4()),clip=renderer.getScissor(new T.Vector4()),test=renderer.getScissorTest()
    target.setSize(sz.x,sz.y)
    cam.copy(c,false);cam.matrixAutoUpdate=false;cam.matrix.copy(c.matrixWorld);cam.matrixWorld.copy(c.matrixWorld)
    // Retain camera intrinsics but ignore the oblique near clip plane of mirrors.
    cam.projectionMatrix.copy(c.projectionMatrix);cam.projectionMatrix.elements[2]=0;cam.projectionMatrix.elements[6]=0
    cam.projectionMatrix.elements[10]=-1.00016;cam.projectionMatrix.elements[14]=-.024002
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    try{
      renderer.setScissorTest(false);renderer.setRenderTarget(target);renderer.clear();renderer.render(world,cam)
    }finally{
      renderer.setRenderTarget(old);if(!old){renderer.setViewport(viewport);renderer.setScissor(clip);renderer.setScissorTest(test)}
    }
    for(const x of glass){x.prev=x.mesh.material;x.mat.uniforms.room.value=pass.reflection;x.mesh.material=x.mat}
    const curtains=[]
    for(const i of meta.sheers||[]){
      const mesh=room.surfaces[i],mat=mesh.material
      if(!mat.isMeshStandardMaterial) continue
      curtains.push([mat,mat.transparent,mat.opacity,mat.depthWrite,mat.forceSinglePass])
      mat.transparent=true;mat.opacity=.61;mat.depthWrite=false;mat.forceSinglePass=true;mat.needsUpdate=true
    }
    try{return draw()}finally{
      for(const x of glass)x.mesh.material=x.prev
      for(const [mat,transparent,opacity,depthWrite,forceSinglePass]of curtains){
        Object.assign(mat,{transparent,opacity,depthWrite,forceSinglePass});mat.needsUpdate=true
      }
    }
   })
  }
  walk.paneFinishes=glass.map(x=>x.mat.userData.finish).filter(Boolean)
  walk.mode=(i,k=meta.gain,w=meta.warmth,refresh=false,weight=meta.weight)=>{
    visible=i>0;pass.controls(i===2?weight:0,k,w)
    if(refresh)pass.reprobe()
  }
  walk.dispose=()=>{target.dispose();pass.dispose();probe.dispose()
    for(const x of glass)x.mat.dispose()
    for(const m of world.children){m.geometry.dispose();m.material.uniforms.tex.value?.dispose();m.material.dispose()}}
  walk.mode(2,meta.gain,meta.warmth,true)
  return walk
 }
}

return prepare
}
// Installed by the local viewer between Room.load and daylight(). Shader variants
// belong to the renderer. Attach only after the active pass has selected its
// material so live mirrors and exterior panes also sample their own texture.
function prepareOptics(room, T, config, bind, surface) {
  if (config.geometry !== room.doc.geometry_sha256) throw Error('光学部件与几何版本不匹配');
  const ids = new Set(), patched = new WeakMap(), routes = new Map();
  const glass = [], hooks = [];
  const vertex = `
    varying vec3 ofPoint, ofAxis;
    uniform vec2 ofRotation;
    uniform vec4 ofFrame;
    vec3 ofLocal(vec3 v) {
      return vec3(dot(ofRotation,v.xy), dot(vec2(-ofRotation.y,ofRotation.x),v.xy), v.z);
    }`;
  // Many atlas=-1 parts have no useful UVs. Triplanar projection is in metres,
  // fixed to the moving link. Mirror wrapping avoids hard tile boundaries.
  const fragment = `
    varying vec3 ofPoint, ofAxis;
    uniform sampler2D ofMap;
    uniform bool ofEnabled;
    uniform vec3 ofMean;
    vec3 ofSample() {
      vec3 w=ofAxis*ofAxis;
      w=w*w; w=w*w;
      w=(w+vec3(.000001))/(dot(w,vec3(1.))+.000003);
      vec3 p=1.-abs(2.*fract(.25+.5*ofPoint)-1.);
      return w.x*texture2D(ofMap,p.yz).rgb
           + w.y*texture2D(ofMap,p.xz).rgb
           + w.z*texture2D(ofMap,p.xy).rgb;
    }
    float ofMono() { return clamp((ofSample().r-128./255.)*5.,-1.,1.); }
    float ofRGBDetail() {
      vec3 delta=ofSample()-textureLod(ofMap,vec2(.5),12.).rgb;
      return clamp(6.*dot(delta,vec3(.2126,.7152,.0722)),-1.,1.);
    }
  `;
  const main = /void\s+main\s*\(\s*\)\s*\{/;
  function splice(text, marker, replacement) {
    const altered = text.replace(marker, replacement);
    if (altered === text) throw Error('无法定位 V107 材质接口 ' + marker);
    return altered;
  }
  function inject(shader, uniforms, route) {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vertex + '\n' + splice(shader.vertexShader, main, `
      void main() {
        ofPoint=(ofLocal(position)-ofFrame.xyz)*ofFrame.w;
        ofAxis=ofLocal(normal);
    `);
    const map = '#include <map_fragment>';
    const roughness = '#include <roughnessmap_fragment>';
    const out = '#include <colorspace_fragment>';
    let fs = shader.fragmentShader;
    if (route === 'glass') {
      // The single-light path disables Studio lamps. On the resulting dark
      // Phong shell, transmission still responds to the film via coverage.
      fs = splice(fs,map,map+`
        if(ofEnabled) diffuseColor.a=clamp(diffuseColor.a*(1.+.18*ofMono()),.001,.999);
      `);
    } else if (route === 'surface') {
      // The maps are encoded like m107Map. Express their local RGB variation
      // relative to the baked mean, keeping the signed linear PBR colour.
      fs = splice(fs,map,map+`
        float ofRough=0.;
        if(ofEnabled) {
          vec3 ofTexel=ofSample();
          vec3 ofRelative=(ofTexel+.035)/(ofMean+.035);
          vec3 ofGain=pow(clamp(ofRelative,vec3(.72),vec3(1.32)),vec3(2.2));
          diffuseColor.rgb=clamp(diffuseColor.rgb*mix(vec3(1.),ofGain,.72),0.,1.);
          ofRough=clamp(dot(ofTexel-ofMean,vec3(.2126,.7152,.0722))*-.36,-.055,.055);
        }
      `);
      fs = splice(fs,roughness,roughness+`
        if(ofEnabled) roughnessFactor=clamp(roughnessFactor+ofRough,.008,1.);
      `);
    } else if (route === 'panel-back') {
      // singleWindow's rear branch uses the substrate colour directly.
      fs = splice(fs,map,map+`
        float ofFilm=ofEnabled ? ofMono() : 0.;
        diffuseColor.rgb*=1.-.042*ofFilm;
      `);
      fs = splice(fs,roughness,roughness+`
        if(ofEnabled) roughnessFactor=clamp(roughnessFactor+.018*ofFilm,.008,1.);
      `);
    } else if (route === 'mirror') {
      // Keep the camera projection and the live reflection texture intact.
      fs = splice(fs,out,`
        if(ofEnabled) gl_FragColor.rgb*=1.-.068*ofMono();
      `+out);
    } else {
      // The view outside is an independent render. Retain its reflection,
      // occlusion and mist. Modulate their mix before display conversion.
      const detail = route === 'window-mono' ? 'ofMono()' : 'ofRGBDetail()';
      fs = splice(fs,out,`
        if(ofEnabled) gl_FragColor.rgb*=1.-.074*${detail};
      `+out);
    }
    shader.fragmentShader=fragment+fs;
  }

  function install(row, existing) {
    const {id, owner, name, link, path, center, extent, yaw} = row;
    const mesh = room.surfaces[id], part = room.doc.geom[id];
    if (ids.has(id) || !part || part.owner !== owner || part.link !== link || part.name !== name ||
        mesh?.userData.owner !== owner || mesh.userData.part !== name)
      throw Error('光学部件编号不匹配 ' + id);
    ids.add(id);
    const mat = mesh.material;
    if (!existing) {
      const expected = mesh.userData.optical === 'mirror' ? 'panel' :
                       mat.transparent ? 'transmissive' : 'surface';
      if (path !== expected || (path==='transmissive' ?
          (!mat.isMeshPhongMaterial || mat.depthWrite || !(mat.opacity>0 && mat.opacity<1)) :
          !mat.isMeshStandardMaterial)) return; // New mesh has a different material class.
      if (path === 'transmissive') {
        // Room.load shares one Phong material across all transparent pieces.
        // Separate its uniform storage. Keep the native depth, side and alpha.
        const copy = mat.clone();
        copy.onBeforeCompile = mat.onBeforeCompile;
        glass.push([mesh, mat, copy]);
        mesh.material = copy;
      }
    }
    const texture = existing ? {
      // V107 may rebuild a material variant, so resolve the latest binding
      // also when this exterior pane is reused after toggling comparison.
      get value() {
        const p = surface(id);
        return p && p.uniform.value !== p.original ? p.uniform.value : null;
      }
    } : {value:null};
    if (!existing) bind(id,row.key,mesh,texture);
    const mean = row.rgb || row.pbr?.base_color_factor?.map(x=>255*x**(1/2.2)) || [128,128,128];
    const span = Math.min(.68,Math.max(.016,...extent));
    const uniforms = {
      ofMap:texture, ofEnabled:{get value(){return !!room.render107Enabled && !!texture.value;}},
      ofMean:{value:new T.Vector3(...mean).multiplyScalar(1/255)},
      ofRotation:{value:new T.Vector2(Math.cos(yaw),Math.sin(yaw))},
      ofFrame:{value:new T.Vector4(...center,1/span)}
    };
    const previous = mesh.onBeforeRender;
    function decorate(renderer,scene,camera,geometry,material,group) {
      previous.call(this,renderer,scene,camera,geometry,material,group);
      // Plain SDK rendering reuses the same panel backing across mirrors.
      // Only decorate the fitted pass and its per-panel material variants.
      if(!room.render107Enabled || (path==='panel' && material===mesh.userData.original))return;
      let route;
      if (material.isShaderMaterial && material.uniforms.image && material.uniforms.room) {
        route = path === 'transmissive' ? 'window-mono' : 'window-rgb';
      } else if (existing) {
        return; // The underlying V107 surface uses m107Map as usual.
      } else if (material.isShaderMaterial && material.uniforms.mirror) {
        route = 'mirror';
      } else if (material.isMeshPhongMaterial && material.transparent) {
        route = 'glass';
      } else if (material.isMeshStandardMaterial) {
        route = path === 'panel' ? 'panel-back' : 'surface';
      } else {
        throw Error('不支持的光学材质 ' + id);
      }
      if (patched.has(material)) {
        if (patched.get(material)!==id) throw Error('光学部件共用了着色器参数 ' + id);
        return;
      }
      patched.set(material,id);
      if (!routes.has(route)) routes.set(route,new Set());
      const key = material.customProgramCacheKey(), compile = material.onBeforeCompile;
      material.customProgramCacheKey = () => key+':all73-optics-v1:'+route;
      material.onBeforeCompile = function(shader,r) {
        compile.call(this,shader,r);
        inject(shader,uniforms,route);
        routes.get(route).add(id);
      };
      material.needsUpdate = true;
    }
    hooks.push([mesh,previous,decorate]);
    mesh.onBeforeRender = decorate;
  }
  for (const row of config.parts) install(row,false);
  for (const row of config.exterior_rgb) install(row,true);
  function stats() {
    return {
      parts:config.parts.length, additionalPanes:config.exterior_rgb.length,
      compiled:Object.fromEntries([...routes].map(([key,set])=>[key,set.size]))
    };
  }
  function dispose() {
    for (const [mesh,previous,decorate] of hooks)
      if (mesh.onBeforeRender===decorate) mesh.onBeforeRender=previous;
    for (const [mesh,original,copy] of glass) {
      if (mesh.material===copy) mesh.material=original;
      copy.dispose();
    }
    hooks.length=glass.length=0;
  }
  if (typeof window!=='undefined') window.addEventListener('pagehide',dispose,{once:true});
  return {stats,dispose};
}

// Visible and selected surfaces get first access to the full source. The V107
// albedo and the baked transport stay resident when a texture is evicted.
async function loadS3Details(T,room,camera,renderer,config,fetchBytes){
 if(room.doc.geometry_sha256!==config.geometry||room.surfaces.length!==config.total)
   throw Error('高清细节与场景不一致')
 const frustum=new T.Frustum(),pv=new T.Matrix4(),bs=new T.Sphere()
 const slots=[],parts=[],styles=config.styles, n=room.surfaces.length
 const compact=matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4
 const limit=compact?15:42, max=compact?2:4
 let selected='',index=-1,active=true,killed=false,running=0,pending=[],cooldown,last=0
 const failures=[],waiting=new Set(),art=[]
 const empty=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1)
 empty.needsUpdate=true
 const fallback={value:empty}
 async function image(k) {
   const payload=await fetchBytes(k)
   const bm=await createImageBitmap(new Blob([payload]),{premultiplyAlpha:'none',colorSpaceConversion:'none'})
   if(k.endsWith('.png')&&(bm.width!==1254||bm.height!==1254)){bm.close();throw Error('印刷图尺寸不符')}
   if(!k.endsWith('.png')&&(bm.width!==1024||bm.height!==1024)){bm.close();throw Error('高清纹理尺寸有误 '+k)}
   const tex=new T.Texture(bm)
   tex.name=k;tex.flipY=false;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
   tex.minFilter=T.LinearMipmapLinearFilter;tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
   tex.generateMipmaps=true;tex.needsUpdate=true
   return tex
 }
 function clear(tex){if(tex&&tex!==empty){tex.dispose();tex.image.close()}}
 for(const [key,owner,hash,ids,group,material] of config.maps){
   const slot={key,owner,ids,group,material,tex:{value:empty},on:{value:0},score:0,at:0,target:false}
   slots.push(slot)
   for(const i of ids) {
    const mesh=room.surfaces[i]
    if(!mesh||parts[i]||mesh.userData.owner!==owner)throw Error('高清绑定错误 '+i)
    parts[i]={slot,mesh}
   }
 }
 const covered=parts.filter(Boolean).length
 const inks=new Map();room.s3FittedInks=new Map()
 for(const [i,[key,owner,mode]] of Object.entries(config.inks||{})){
  if(!inks.has(key)){
   const t=await image('hd/'+key+'.jpg')
   t.wrapS=t.wrapT=T.ClampToEdgeWrapping
   inks.set(key,t)
  }
  room.s3FittedInks.set(+i,{owner,mode,texture:inks.get(key)})
 }
 for(const panel of config.art||[])art.push({value:await image(panel)})
 function use(slot){
  for(const i of slot.ids){
    const part=parts[i]
    if(part.optical)part.optical.value=active&&slot.on.value?slot.tex.value:null
  }
 }
 function bind(i,shader){
   if(!parts[i]){
    Object.assign(shader.uniforms,{detailPattern:fallback,detailImage:fallback,detailOn:{value:0},
     detailMode:{value:-1},detailAngle:{value:0},detailRect:{value:new T.Vector4(0,0,1,1)}})
    return
   }
   const {slot}=parts[i], [tile,method,angle]=styles[i]||[-1,0], page=tile<0?-1:config.layout[tile][0]
   const ann=page>=0, u=shader.uniforms, ref=config.layout?.[tile]
   u.detailPattern=ann?art[page]:fallback
   u.detailImage=slot.tex
   u.detailOn=ann?{get value(){return +active}}:slot.on
   u.detailMode={value:method}
   u.detailRect={value:ref?new T.Vector4(...ref.slice(1)):new T.Vector4(0,0,1,1)}
   u.detailAngle={value:angle??(room.doc.assets[slot.owner]?.yaw||0)}
   parts[i].compiled=true
 }
 function optical(i,key,mesh,u){
   const part=parts[i]
   if(part.slot.key!==key||mesh!==part.mesh)throw Error('光学绑定错误 '+i)
   part.optical=u;use(part.slot)
 }
 const finish=i=>!parts[i]?null:({uniform:{get value(){const s=parts[i].slot;return active&&s.on.value?s.tex.value:null}},original:null})
 function evict(s){
   s.on.value=0;clear(s.tex.value);s.tex.value=empty;use(s)
 }
 const stats=()=>({total:n,covered,slots:slots.length,limit,running,pending:pending.length,failed:failures.slice(),active,
  bound:parts.filter(p=>p.compiled||p.optical).length,full:slots.filter(s=>s.on.value).length,
  selected,ready:slots.filter(s=>s.owner===selected&&s.on.value).length,
  count:slots.filter(s=>s.owner===selected).length,art:art.length})
 async function load(s){
   running++;waiting.add(s)
   try{
    const tex=await image('hd/'+s.key+'.jpg')
    if(killed||!s.target||!active){clear(tex);return}
    s.tex.value=tex;s.on.value=1;s.at=performance.now();use(s);api.invalidate?.()
   }catch(e){if(!killed){s.failed=true;failures.push(s.key);console.warn(e)}}
   finally{running--;waiting.delete(s);pump()}
 }
 function pump(){
  while(!killed&&active&&!document.hidden&&running<max&&pending.length){
   const s=pending.shift()
   if(!s.failed&&s.target&&!s.on.value&&!waiting.has(s))load(s)
  }
 }
 function plan(){
  if(killed||!active||document.hidden)return
  camera.updateMatrixWorld()
  pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(pv)
  const focal=renderer.domElement.height*camera.projectionMatrix.elements[5]
  for(const s of slots)s.score=0
  for(let i=0;i<n;i++){
   if(!parts[i])continue
   const {slot:s,mesh:m}=parts[i]
   if(!m.visible||!m.geometry)continue
   if(s.owner===selected)s.score=Math.max(s.score,1e5+(index===i?1e6:0))
   if(!m.geometry.boundingSphere)m.geometry.computeBoundingSphere()
   bs.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld)
   if(!frustum.intersectsSphere(bs))continue
   const d=Math.max(.025,bs.center.distanceTo(camera.position)), pixels=focal*bs.radius/d
   if(pixels<42&&d>1.2)continue
   const pri=['artwork','ink','spine'].includes(s.group)?1.4:1
   const score=Math.min(1450,pixels)*pri+360/Math.max(.16,d)
   s.score=Math.max(s.score,score*(s.on.value?1.13:1))
  }
  const order=slots.filter(s=>s.score>0&&!s.failed).sort((a,b)=>b.score-a.score).slice(0,limit)
  const chosen=new Set(order)
  for(const s of slots){
   s.target=chosen.has(s)
   if(!s.target&&s.on.value)evict(s)
  }
  pending=order.filter(s=>!s.on.value&&!waiting.has(s));pump()
 }
 const api={bind,optical,finish,stats,plan,select(o,m){selected=o;index=m?room.surfaces.indexOf(m):-1;plan()},
   toggle(v){active=!!v;if(!v){pending=[];for(const s of slots){s.target=false;if(s.on.value)evict(s)}}else plan()},
   dispose(){if(killed)return;killed=true;clearInterval(cooldown);for(const s of slots)evict(s);for(const a of art)clear(a.value);for(const t of inks.values())clear(t);empty.dispose()}}
 room.hd=api
 const optics=prepareOptics(room,T,config.optics,optical,finish)
 api.optics=optics
 window.addEventListener('pagehide',api.dispose,{once:true})
 cooldown=setInterval(plan,320)
 return api
}

// Local optical pass. Render the original room once, then resolve transparent
// layers directly over its MSAA colour and depth. All dimensions are in metres
// except for the ray tracer, which uses millimetres for near-surface accuracy.
function installTransmission({room,three:T,renderer:r,scene,camera},config) {
  if (room.doc.geometry_sha256!==config.sha)throw Error('透明材质与当前几何版本不符')
  const hdLookup=room.hd?.finish
  const V=(...a)=>new T.Vector3(...a), main=room.render, base=room.render107
  const glassScene=new T.Scene(), pool=[], excluded=[], custom=[]
  const cube=new T.WebGLCubeRenderTarget(512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const fallback=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1)
  fallback.needsUpdate=true
  const bg={value:null}, pixels={value:new T.Vector2()}, shared={
    under:bg, invSize:pixels, probe:{value:cube.texture},
    portal:{value:V(...config.lamp[0])},horizontal:{value:V(...config.lamp[1])},
    vertical:{value:V(...config.lamp[2])}
  }
  const planar=new T.WebGLRenderTarget(768,512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const reflectedCam=new T.PerspectiveCamera()
  const planeMap={value:new T.Matrix4()}
  const vertex=`
    varying vec3 worldP, worldN, objP, objN;
    void main(){
      objP=position; objN=normal;
      vec4 w=modelMatrix*vec4(position,1.);
      worldP=w.xyz; worldN=mat3(modelMatrix)*normal;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`
  const common=`
    varying vec3 worldP,worldN,objP,objN;
    uniform sampler2D under,film;
    uniform samplerCube probe;
    uniform vec3 portal,horizontal,vertical,absorb;
    uniform vec2 invSize;
    uniform float indexOfRefraction,rough,wall,finishScale;
    uniform mat3 basis;
    uniform mat4 clip;
    float F(float nv,float eta){
      float f0=(eta-1.)/(eta+1.);
      return f0*f0+(1.-f0*f0)*pow(1.-clamp(nv,0.,1.),5.);
    }
    // Filter actual room radiance and restore the one bright aperture clipped
    // by the LDR environment capture. No lights are added to the room.
    vec3 environment(vec3 origin,vec3 ray,float r){
      vec3 env=textureLod(probe,ray,clamp(.8+14.*r,1.,6.)).rgb;
      vec3 n=normalize(cross(horizontal,vertical));
      float facing=-dot(ray,n);
      float d=dot(origin-portal,n)/max(.001,facing);
      vec3 hit=origin+d*ray-portal;
      vec2 q=vec2(dot(hit,horizontal)/dot(horizontal,horizontal),dot(hit,vertical)/dot(vertical,vertical));
      float blur=.024+2.9*r*r+min(.13,d*.008);
      vec2 a=1.-smoothstep(vec2(1.-blur),vec2(1.+blur),abs(q));
      float bars=smoothstep(.017,.045+blur,abs(abs(q.x)-.33));
      float source=a.x*a.y*smoothstep(.03,.2,facing)*step(0.,d)*mix(.39,1.,bars);
      return env+source*vec3(4.8,5.18,5.45)/(1.+25.*r*r);
    }
    vec3 decode(vec2 uv){
      vec3 v=texture2D(under,uv).rgb;
      return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(vec3(.04045),v));
    }
    // Sample the image of the surfaces behind this object, not its own colour.
    vec3 through(vec3 start,vec3 ray,float blur){
      vec4 xy=clip*vec4(start,1.);
      vec2 uv=.5+.5*xy.xy/max(.0001,xy.w);
      vec2 border=min(uv,1.-uv);
      float w=smoothstep(.0,.036,min(border.x,border.y))*step(.001,xy.w);
      vec2 p=clamp(uv,0.,1.);
      vec3 col=decode(p);
      if(blur>.62){
        vec2 k=invSize*blur;
        col=col*.2;
        for(int i=0;i<12;i++){
          float a=float(i)*2.399963, h=sqrt((float(i)+.5)/12.);
          col+=decode(p+h*k*vec2(cos(a),sin(a)))*(.8/12.);
        }
      }
      return mix(decode(gl_FragCoord.xy*invSize),col,w);
    }
    float finish(){
      vec3 p=objP*finishScale;
      vec3 q=abs(objN);q*=q;q*=q;q/=max(dot(q,vec3(1.)),.001);
      vec3 f=vec3(texture2D(film,p.yz).r,texture2D(film,p.xz).r,texture2D(film,p.xy).r);
      return clamp((dot(q,f)-128./255.)*4.,-1.,1.);
    }
    vec3 display(vec3 c){
      float x=max(c.r,max(c.g,c.b));
      if(x>.84)c*= (.84+.16*(1.-exp(-6.25*(x-.84))))/x;
      return max(vec3(0.),c);
    }`
  // Intersection of a ray and the annular frusta of the revolved wall.
  // A ring holds radius, height, radial normal and vertical normal. The profile
  // runs outwards across the bottom, up, around the lip and down the interior.
  const volume=common+`
    uniform vec4 ring[128], slab[16];
    uniform int count;
    uniform float footZ,bodyR;
    void candidate(vec3 p,vec3 d,vec4 s,vec4 e,float t,inout float tMin,inout vec3 N){
      if(t<.034||t>=tMin)return;
      vec3 q=p+t*d;
      float k=abs(e.y-s.y)<.0001?(length(q.xy)-s.x)/(e.x-s.x):(q.z-s.y)/(e.y-s.y);
      if(k<-.0001||k>1.0001)return;
      vec2 a=mix(s.zw,e.zw,clamp(k,0.,1.));
      N=normalize(vec3(q.xy*(a.x/max(.0001,length(q.xy))),a.y));
      tMin=t;
    }
    float hit(vec3 p,vec3 d,out vec3 N){
      float t=1.e4;N=vec3(0.);
      float b0=dot(p.xy,d.xy),c0=dot(p.xy,p.xy),a0=dot(d.xy,d.xy);
      // Reject groups of profile segments against their annular bounds.
      float dz=sign(d.z)/max(1.e-7,abs(d.z));
      float nearest=-b0/max(.000001,a0);
      for(int k=0;k<16;k++){
        if(k*8+1>=count)break;
        vec4 bounds=slab[k];
        vec2 qz=(bounds.xy-p.z)*dz;
        float enter=max(min(qz.x,qz.y),.033), leave=min(max(qz.x,qz.y),t);
        if(abs(d.z)<1.e-6){enter=.033;leave=t;}
        if(enter>leave)continue;
        float tm=clamp(nearest,enter,leave);
        vec2 v=p.xy+d.xy*tm;
        if(dot(v,v)>bounds.w)continue;
        vec2 m=p.xy+d.xy*enter,l=p.xy+d.xy*leave;
        if(max(dot(m,m),dot(l,l))<bounds.z)continue;
        vec4 e=ring[k*8];
        for(int j=1;j<=8;j++){
        int i=k*8+j;
        if(i>=count)break;
        vec4 s=e; e=ring[i];
        float lo=min(s.y,e.y)-.001, hi=max(s.y,e.y)+.001;
        if((p.z<lo && p.z+t*d.z<lo)||(p.z>hi && p.z+t*d.z>hi))continue;
        if(abs(e.y-s.y)<.0001){
          if(abs(d.z)>.00001)candidate(p,d,s,e,(s.y-p.z)/d.z,t,N);
        }else{
          float slope=(e.x-s.x)/(e.y-s.y);
          float r=s.x+slope*(p.z-s.y), dr=slope*d.z;
          float a=a0-dr*dr, b=b0-r*dr, c=c0-r*r;
          float det=b*b-a*c;
          if(det<0.)continue;
          float q=-b-(b>=0.?1.:-1.)*sqrt(det);
          if(abs(a)>.000001)candidate(p,d,s,e,q/a,t,N);
          if(abs(q)>.000001)candidate(p,d,s,e,c/q,t,N);
        }
        }
      }
      return t;
    }
    void main(){
      vec3 I=normalize(worldP-cameraPosition);
      vec3 d=I*basis, p=objP*1000., N=normalize(objN);
      float eta=indexOfRefraction, f=finish(), r=rough*(1.+.23*f);
      vec3 reflection=vec3(0.), weight=vec3(1.);
      bool inside=false;
      float haze=0.;
      #ifdef BOUQUET
        // Interior flowers are already in the opaque pass. Once the ray has
        // crossed the front wall, sample them at the bundle, not at the
        // distant table refracted through the opposite wall as well.
        bool enteringCavity=false;
        float receiver=-1.;
      #endif
      for(int j=0;j<6;j++){
        if(j!=0){
          float t=hit(p,d,N);
          #ifdef BOUQUET
            if(j==2 && enteringCavity && !inside){
              receiver=clamp(-dot(p.xy,d.xy)/max(dot(d.xy,d.xy),.00001),0.,min(2.*bodyR,t))*.001;
              break;
            }
          #endif
          if(t>9999.)break;
          p+=t*d;
          if(inside)weight*=exp(-absorb*t);
        }
        #ifdef BOUQUET
          if(j==1)enteringCavity=dot(N.xy,p.xy)<0.;
        #endif
        if(dot(N,d)>0.)N=-N;
        vec3 T=refract(d,N,inside?eta:1./eta);
        bool tir=dot(T,T)<.01;
        float fr=tir?1.:F(inside?dot(-N,T):-dot(d,N),eta);
        haze+=tir?.2:.025;
        vec3 reflected=basis*reflect(d,N);
        vec3 wp=worldP+basis*(p*.001-objP);
        if(!tir){
          reflection+=weight*fr*environment(wp,reflected,r+.032*float(j)+haze*.16);
          weight*=1.-fr;
          d=T; inside=!inside;
        }else d=reflect(d,N);

      }
      vec3 ray=basis*d;
      vec3 exitP=worldP+basis*(p*.001-objP);
      // Estimate distance to the next receiver. At downward angles this is
      // usually the table. At shallow angles it is the room beyond the vessel.
      float h=max(0.,(p.z-footZ)*.001);
      float travel=clamp(h/max(.035,-ray.z),.048,.86);
      #ifdef BOUQUET
        if(receiver>=0.)travel=receiver;
      #endif
      vec3 point=exitP+ray*travel;
      vec2 sz=vec2(1.)/invSize;
      vec4 project=clip*vec4(point,1.);
      vec2 bend=project.xy/max(project.w,.02)*.5+.5;
      float filterSize=clamp(max(length(dFdx(bend)*sz),length(dFdy(bend)*sz))*.49,.4,3.2);
      vec3 back=through(point,ray,filterSize);
      float outside=dot(ray,I);
      float accept=smoothstep(.38,.93,outside)*(inside?.0:1.);
      back=mix(environment(exitP,ray,r+.034+haze),back,accept);
      vec3 lit=reflection+weight*back;
      // When the pixel spans many normal directions, integrate the unresolved
      // secondary directions against a rough room lobe rather than aliasing.
      vec3 first=normalize(worldN);
      float cone=max(length(dFdx(first)),length(dFdy(first)));
      float grazing=1.-abs(dot(I,first));
      float variance=smoothstep(.055,.41,cone+.12*pow(grazing,5.));
      vec3 lobe=textureLod(probe,reflect(I,first),5.1).rgb;
      vec3 tint=exp(-absorb*(wall*3.8));
      lit=mix(lit,lobe*tint+.02,clamp(variance*.54+haze*.14,0.,.68));
      float z=objP.z*1000.-footZ;
      lit*=.77+.23*smoothstep(0.,bodyR*.18,z);
      gl_FragColor=vec4(display(lit),1.);
      #include <colorspace_fragment>
    }`
  const sheet=common+`
    uniform float style,hasPlane;
    uniform mat4 planeMap;
    uniform sampler2D tableView;
    void main(){
      vec3 I=normalize(worldP-cameraPosition),N=normalize(worldN);
      if(dot(I,N)>0.)N=-N;
      float f=finish(), eta=indexOfRefraction;
      float nv=clamp(-dot(I,N),0.,1.);
      vec3 D=refract(I,N,1./eta);
      float thick=wall/max(.22,-dot(D,N));
      vec3 R=reflect(I,N);
      vec3 reflected=environment(worldP,R,rough);
      float edge=1.-abs(objN.z);
      float fr=F(nv,eta);fr=2.*fr/(1.+fr);
      if(style==3. && abs(objN.z)>.75 && hasPlane>.5){
        vec4 proj=planeMap*vec4(worldP,1.);
        vec2 uv=.5+.5*proj.xy/proj.w;
        vec3 real=textureLod(tableView,uv,.58).rgb;
        vec3 hdr=max(reflected-vec3(.82),vec3(0.));
        reflected=real+.065*hdr*clamp(real*2.6,0.,1.);
        fr=clamp(fr*.86,.06,.92);
      }
      vec3 transmitted=through(worldP+D*thick*.001,I,rough*rough*55.);
      vec3 colour=transmitted*exp(-absorb*thick*(1.+.055*f));
      if(style==1.)colour=mix(colour,vec3(.52,.56,.56),.21+.045*f);
      if(style==2.)colour=mix(colour,vec3(.12,.14,.15),.18);
      if(style==3.)colour*=mix(vec3(1.),vec3(.32,.76,.64),smoothstep(.05,.9,edge));
      gl_FragColor=vec4(display(mix(colour,reflected,fr)),1.);
      #include <colorspace_fragment>
    }`
  // Smooth only in profile space. Do not subdivide or round hard horizontal
  // faces in the source data. The same rings drive geometry and the ray test.
  function rounded(nodes) {
    let p=[nodes[0].slice(0,2)]
    for(let i=1;i<nodes.length-1;i++) {
      const b=nodes[i],a=nodes[i-1],c=nodes[i+1]
      const step=(x,y,k)=>[x[0]+(y[0]-x[0])*k,x[1]+(y[1]-x[1])*k]
      const toward=x=>step(b,x,Math.min(.48,b[2]/Math.hypot(x[0]-b[0],x[1]-b[1])))
      if(!b[2]){p.push(b.slice(0,2));continue}
      const s=toward(a),e=toward(c),n=b[3]||3
      for(let j=0;j<=n;j++){const t=j/n;p.push(step(step(s,b,t),step(b,e,t),t))}
    }
    p.push(nodes.at(-1).slice(0,2))
    return p
  }
  // Adapted from the working85 viewer (site/section.js).
  // Both mesh and refraction use the same 128-entry ring buffer. On dense
  // measured sections keep the greatest deviations first, in millimetres.
  function fitSection(p){
    if(p.length<=128)return p
    const ends=[0,p.length-1]
    while(ends.length<128){
      let err=-1,at=-1,idx=-1
      for(let k=1;k<ends.length;k++){
        const a=ends[k-1],b=ends[k],x=p[a][0],y=p[a][1]
        const dx=p[b][0]-x,dy=p[b][1]-y,d2=dx*dx+dy*dy
        for(let j=a+1;j<b;j++){
          const u=p[j][0]-x,v=p[j][1]-y
          const t=d2?Math.max(0,Math.min(1,(u*dx+v*dy)/d2)):0
          const d=(u-t*dx)**2+(v-t*dy)**2
          if(d>err){err=d;at=k;idx=j}
        }
      }
      if(err<1e-12)break
      ends.splice(at,0,idx)
    }
    return ends.map(j=>p[j])
  }
  function lathe(raw){
    const path=fitSection(rounded(raw)), n=path.length, slices=192, positions=[],normals=[],indices=[]
    if(n>128)throw Error('Profile too large '+n)
    const rings=path.map(([x,y],j)=>{
      const tangent=i=>{let dx=path[i+1][0]-path[i][0],dy=path[i+1][1]-path[i][1]
        const len=Math.hypot(dx,dy);if(len<1e-5)throw Error('Null segment')
        return new T.Vector2(dx/len,dy/len)}
      const t=tangent(Math.max(j-1,0)).add(tangent(Math.min(j,n-2))).normalize()
      return new T.Vector4(x,y,t.y,-t.x)
    })
    for(let i=0;i<slices;i++){
      const x=Math.cos(i*Math.PI*2/slices),y=Math.sin(i*Math.PI*2/slices)
      rings.forEach((p,j)=>{
        positions.push(x*p.x*.001,y*p.x*.001,p.y*.001);normals.push(x*p.z,y*p.z,p.w)
        if(j+1<n){
          const a=i*n+j,b=((i+1)%slices)*n+j
          if(p.x>0)indices.push(a,b,b+1)
          if(rings[j+1].x>0)indices.push(a,b+1,a+1)
        }
      })
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    geo.setIndex(indices);geo.computeBoundingSphere();custom.push(geo)
    const slab=Array.from({length:16},(_,k)=>{
      const group=rings.slice(8*k,8*k+9)
      if(!group.length)return new T.Vector4()
      const z=group.map(p=>p.y),r=group.map(p=>p.x)
      return new T.Vector4(Math.min(...z)-.01,Math.max(...z)+.01,
        Math.max(0,Math.min(...r)-.02)**2,(Math.max(...r)+.02)**2)
    })
    const uniform=rings.slice()
    while(uniform.length<128)uniform.push(rings[0])
    return {geo,slab,ring:uniform,count:n,footZ:Math.min(...path.map(p=>p[1])),bodyR:Math.max(...path.map(p=>p[0]))}
  }
  // The photographed silhouettes are preserved, the caps spanning the cup
  // opening are removed and a real return wall and thicker foot are added.
  // A tangent-continuous flare, with matched radii on the return wall.
  const flare=Array.from({length:25},(_,i)=>{
    const t=i/24
    return [34+3.7*(t*t*t*(10+t*(6*t-15))),5+38*t]
  })
  const cup=()=>lathe([[0,-61.6888],[26.8,-61.6888,2],[31,-57.6,1.8],[34,-53.2,2.2],
    ...flare,[37.7,55.6,1.5],
    [39.9,58.7,1.15],[39.9,60.7,.9],[38.6,61.69,.79],[36.8,61.69,.85],[35.5,60.5,.8],
    [35.25,56,1.6],...flare.map(([x,y])=>[x-2.45,y]).reverse(),
    [31.5,-51.5,2.8],[28.8,-54.2,2.1],[0,-54.2]])
  const pet=()=>lathe([[0,-163],[23,-163,3],[35,-168.5,2],[41,-168.5,3],[47,-153.5,6],
    [49,-128.5,6],[45,-111.5,4],[46,3.5,7],[36,43.5,13],[42,79.5,11],[40,103.5,8],
    [17,139.5,3],[17,142,.28],[20.6,142.6,.42],[20.6,144.05,.45],[17,144.5,.38],[17,150.5,.25],[16.1,150.5,.25],[16.1,139.4,5],[39.22,103.1,8],
    [41.22,79.5,11],[35.22,43.5,13],[45.22,3.5,7],[44.22,-111.5,4],[48.22,-128.5,6],
    [46.1,-153.2,6],[40,-167.1,3],[35,-167.1,2],[23,-161.6,3],[0,-161.6]])
  // Generic open vessels use measured radii and heights from the section.
  function jar(id,thick){
    const pos=room.surfaces[id].geometry.attributes.position, byZ=new Map()
    for(let j=0;j<pos.count;j++){
      const z=Math.round(pos.getZ(j)*10000)/10
      byZ.set(z,Math.max(byZ.get(z)||0,Math.hypot(pos.getX(j),pos.getY(j))*1000))
    }
    const z=[...byZ.keys()].sort((a,b)=>a-b).filter((x,i,l)=>!i||x-l[i-1]>.2)
    const floor=z[0],top=z.at(-1), lip=byZ.get(top)
    const body=z.slice(0,-1).map(h=>[byZ.get(h),h,2.5,2])
    const back=body.filter(p=>p[1]>floor+5).reverse().map(([r,h])=>[r-thick,h,2.5,2])
    return lathe([[0,floor],...body,[lip+.5,top,1.3],[lip,top+1.65,.8],
      [lip-thick,top+1.65,.8],[lip-thick-.6,top,1.1],...back,[body[0][0]-.7,floor+4.8,2],[0,floor+4.8]])
  }
  const clip={value:new T.Matrix4()}
  function source(id,coated=false){
    const m=room.surfaces[id]
    if(!m || m.userData.optical==='mirror' || m.userData.fluidProxy || (!coated && !m.material.transparent))throw Error('Unexpected input '+id)
    excluded.push(m);return m
  }
  function add(spec,profile,style,eta,rough,depth,extinction) {
    const {id}=spec,hasPlane={value:0}
    const m=source(id,spec.coated),u={...shared,clip,planeMap,hasPlane,tableView:{value:planar.texture},style:{value:style},indexOfRefraction:{value:eta},rough:{value:rough},
      wall:{value:depth},absorb:{value:V(...extinction)},basis:{value:new T.Matrix3()},finishScale:{value:5},
      film:{value:fallback}}
    if(profile)for(const k of ['ring','slab','count','footZ','bodyR'])u[k]={value:profile[k]}
    const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:profile?volume:sheet,uniforms:u,side:profile?T.FrontSide:T.DoubleSide})
    if(profile&&config.bouquet?.some(row=>row.jar===id))material.defines.BOUQUET=1
    const proxy=new T.Mesh(profile?.geo||m.geometry,material)
    proxy.matrixAutoUpdate=false;proxy.name=m.userData.part
    glassScene.add(proxy)
    pool.push({id,m,spec,proxy,profile,u,texture:hdLookup?.(id),sphere:new T.Sphere(),
      shift:spec.center?new T.Matrix4().makeTranslation(...spec.center,0):null})
  }
  // Style, refractive index, linear roughness, absorption per mm (linear RGB).
  const modes={
    clear:[0,1.51,.052,[.014,.005,.007]],crystal:[0,1.53,.074,[.014,.005,.007]],
    frost:[1,1.49,.41,[.014,.005,.007]],smoke:[2,1.52,.092,[.12,.134,.145]],
    pet:[0,1.57,.062,[.074,.026,.007]],blue:[0,1.51,.065,[.102,.042,.012]],
    amber:[0,1.52,.068,[.038,.15,.33]],green:[0,1.52,.064,[.165,.056,.151]],
    polymer:[0,1.49,.115,[.02,.009,.011]]
  }
  const profiles=new Map()
  function cached(k,make){if(!profiles.has(k))profiles.set(k,make());return profiles.get(k)}
  for(const spec of config.parts){
    const {id,path,preset,mat,wall,plane}=spec
    let model=null,[style,eta,rough,tint]=modes[mat]
    if(preset==='pet')model=cached(preset,pet)
    if(preset==='cup'){
      model=cached(preset,cup);rough=.032;tint=[.016,.008,.009]
    }
    if(preset==='jar'){model=jar(id,wall);rough=.042;eta=1.51}
    if(path){
      model=cached(JSON.stringify(path),()=>lathe(path))
      if(mat==='clear')rough=.038
    }
    if(plane!=null){
      style=3;eta=1.52;rough=.047
      tint=mat==='smoke'?[.044,.049,.054]:[.009,.003,.005]
    }
    if(mat==='frost'&&wall>10){eta=1.52;rough=.34;tint=[.013,.006,.007]}
    add(spec,model,style,eta,rough,wall,tint)
    for(const j of spec.join||[])source(j,spec.coated)
  }
  // A label's printed sides use the original UVs. Remove only horizontal
  // closures of reviewed cylindrical labels while the optical pass runs.
  const replacements=config.labels.map(id=>{
    const label=room.surfaces[id],full=label.geometry,band=full.clone()
    const p=band.attributes.position, index=[]
    for(let j=0;j<p.count;j+=3){
      const z=p.getZ(j)
      if(Math.abs(z-p.getZ(j+1))+Math.abs(z-p.getZ(j+2))>1.e-6)index.push(j,j+1,j+2)
    }
    if(!index.length){band.dispose();return {label,full,band:full}}
    band.setIndex(index);custom.push(band)
    return {label,full,band}
  })
  // Sweep the original cross sections along two tangent-matched cubics.
  // A straight stem can have only its two end rings, so moving its existing
  // vertices alone cannot constrain where it passes through a narrow lip.
  function bendStem(full,spec){
    const src=full.attributes, pos=src.position
    const [lo,hi]=spec.axis.map(a=>V(...a).multiplyScalar(.001))
    const axis=hi.clone().sub(lo), len=axis.length()
    axis.normalize()
    const knots=spec.curve.map(a=>V(...a).multiplyScalar(.001))
    const arcs=[0,3].map(i=>new T.CubicBezierCurve3(...knots.slice(i,i+4)))
    const n=24, frames=[]
    for(let k=0;k<=2*n;k++){
      const arc=arcs[k<n?0:1],t=k<n?k/n:(k-n)/n
      frames.push({origin:arc.getPoint(t),q:new T.Quaternion().setFromUnitVectors(axis,arc.getTangent(t))})
    }
    // Side triangles may span two or three original rings.
    // Interpolate its attributes along the two edges of each new strip.
    const ring=[],offset=[],normal=[]
    for(let i=0;i<pos.count;i++){
      const d=V().fromBufferAttribute(pos,i).sub(lo),h=d.dot(axis)
      const k=Math.round(h/len*2)*n
      if(!frames[k]||Math.abs(h-len*k/(2*n))>.00001)throw Error('花茎截面有误 '+spec.id)
      ring.push(k);offset.push(d.addScaledVector(axis,-h))
      normal.push(V().fromBufferAttribute(src.normal,i))
    }
    const attrs=Object.entries(src).map(([name,a])=>({name,a,values:[]}))
    const p=V(),v=V()
    function emit(i,j,k){
      const t=ring[i]===ring[j]?0:(k-ring[i])/(ring[j]-ring[i])
      const {origin,q}=frames[k]
      p.lerpVectors(offset[i],offset[j],t).applyQuaternion(q).add(origin)
      v.lerpVectors(normal[i],normal[j],t).applyQuaternion(q).normalize()
      for(const {name,a,values} of attrs){
        if(name==='position')values.push(p.x,p.y,p.z)
        else if(name==='normal')values.push(v.x,v.y,v.z)
        else{
          // Packed texelFetch addresses are discrete, unlike atlas UVs.
          const s=name==='dayCoord'&&(a.getX(i)>=32768||a.getX(j)>=32768)?Math.round(t):t
          for(let u=0;u<a.itemSize;u++)values.push((1-s)*a.getComponent(i,u)+s*a.getComponent(j,u))
        }
      }
    }
    if(full.index||pos.count%3)throw Error('花茎拓扑有误 '+spec.id)
    for(let i=0;i<pos.count;i+=3){
      let a=i,b=i+1,c=i+2
      if(ring[a]===ring[b]&&ring[a]===ring[c]){
        for(let j=i;j<i+3;j++)emit(j,j,ring[j])
        continue
      }
      // Start at the lowest corner in cyclic order. If an edge spans
      // three rings, split its opposite chain at the middle corner.
      if(ring[b]<ring[a]&&ring[b]<=ring[c])[a,b,c]=[b,c,a]
      else if(ring[c]<ring[a])[a,b,c]=[c,a,b]
      const flip=ring[b]>ring[c]
      if(flip)[b,c]=[c,b]
      for(let k=ring[a];k<ring[c];k++){
        const u=k<ring[b]?a:b,w=k<ring[b]?b:c
        const left=h=>flip?emit(a,c,h):emit(u,w,h)
        const right=h=>flip?emit(u,w,h):emit(a,c,h)
        if(k+1!==ring[c]||ring[b]===ring[c]){left(k);left(k+1);right(k+1)}
        if(k!==ring[a]||ring[a]===ring[b]){left(k);right(k+1);right(k)}
      }
    }
    const g=new T.BufferGeometry()
    for(const {name,a,values} of attrs)g.setAttribute(name,new T.Float32BufferAttribute(values,a.itemSize))
    return g
  }
  for(const row of config.bouquet||[]){
    const label=room.surfaces[row.id],full=label.geometry
    if(label.userData.owner!==room.surfaces[row.jar].userData.owner)throw Error('花材归属有误 '+row.id)
    let band;try{band=row.curve?bendStem(full,row):full.clone()}catch{continue}
    if(row.move)band.translate(...row.move.map(x=>x*.001))
    if(row.shift){
      const {position:p,normal:n}=band.attributes
      const [x,y]=row.shift.map(a=>a*.001)
      for(let i=0;i<p.count;i++){
        const t=Math.max(-1,Math.min(1,(p.getZ(i)+.02)/.09))
        const a=.5+.5*Math.cos(Math.PI*t),da=-.5*Math.PI*Math.sin(Math.PI*t)/.09
        p.setXY(i,p.getX(i)+a*x,p.getY(i)+a*y)
        const v=V().fromBufferAttribute(n,i)
        v.z-=da*(v.x*x+v.y*y)
        // Extend the cut ends to the inside floor. Blend into the
        // unmodified upper stem before the neck, with a matching normal.
        const u=Math.max(0,-(p.getZ(i)+.02)/.106)
        p.setZ(i,p.getZ(i)-row.extend*.001*u*u)
        v.z/=1+2*row.extend*u/106
        n.setXYZ(i,...v.normalize().toArray())
      }
    }
    band.computeBoundingSphere()
    custom.push(band)
    replacements.push({label,full,band})
  }
  let ready=false,on=true,copies=0
  const size=new T.Vector2(),frustum=new T.Frustum()
  // A full-room capture from just above the table, with the upgraded parts
  // absent. Preserve the existing outdoor renderer and baked lighting per face.
  function capture(){
    const viewer=new T.CubeCamera(.024,32,cube)
    viewer.position.fromArray(config.probe)
    const old=r.getRenderTarget()
    const hidden=[...config.labels,...(config.hide||[])].map(i=>room.surfaces[i]).map(m=>[m,m.visible])
    try{
      for(const [m] of hidden)m.visible=false
      viewer.update(r,new T.Scene())
      cube.texture.generateMipmaps=false
      for(let face=0;face<6;face++){
        const c=viewer.children[face]
        c.updateMatrixWorld(true)
        if(face===5)cube.texture.generateMipmaps=true
        base(room,c,()=>{r.setRenderTarget(cube,face);r.clear();r.render(scene,c)})
        r.setRenderTarget(old)
      }
      ready=true
    }finally{
      cube.texture.generateMipmaps=true;r.setRenderTarget(old)
      for(const [m,v] of hidden)m.visible=v
    }
  }
  function sync(){
    r.getDrawingBufferSize(size)
    if(!bg.value||bg.value.image.width!==size.x||bg.value.image.height!==size.y){
      bg.value?.dispose()
      const tex=bg.value=new T.FramebufferTexture(size.x,size.y)
      tex.colorSpace=T.LinearSRGBColorSpace;tex.type=T.UnsignedByteType;tex.format=T.RGBAFormat;tex.minFilter=tex.magFilter=T.LinearFilter
      pixels.value.set(1/size.x,1/size.y)
    }
    // copyTexSubImage2D operates on the active unit even when the texture
    // is already cached on unit 0 by the previous transparency layer.
    r.state.activeTexture(r.getContext().TEXTURE0)
    r.copyFramebufferToTexture(bg.value)

    copies++
  }
  // A horizontally reflected, obliquely clipped camera for the upper plate.
  // This captures the actual aperture, woodwork and objects above the table.
  function reflectTable(c,x){
    const top=x.proxy
    const cam=reflectedCam
    const normal=V(0,0,1).transformDirection(top.matrix)
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,V(0,0,x.spec.plane).applyMatrix4(top.matrix))
    const gap=plane.distanceToPoint(c.position)
    if(gap<=.012)return
    cam.position.copy(c.position).addScaledVector(normal,-2*gap)
    cam.up.setFromMatrixColumn(c.matrixWorld,1).reflect(normal)
    cam.lookAt(c.getWorldDirection(V()).reflect(normal).add(cam.position))
    cam.updateMatrixWorld(true)
    cam.projectionMatrix.copy(c.projectionMatrix)
    const e=cam.projectionMatrix.elements
    e[8]*=-1
    plane.applyMatrix4(cam.matrixWorldInverse)
    const v=new T.Vector4(...plane.normal.toArray(),plane.constant)
    const far=new T.Vector4(Math.sign(v.x),Math.sign(v.y),1,1).applyMatrix4(cam.projectionMatrix.clone().invert())
    if(v.dot(far)<1e-5)return
    v.multiplyScalar(2/v.dot(far))
    for(let i=0;i<4;i++)e[4*i+2]=v.getComponent(i)-e[4*i+3]
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    planeMap.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    const saved=r.getRenderTarget()
    try{
      r.setRenderTarget(planar)
      base(room,cam,()=>r.render(scene,cam))
      x.u.hasPlane.value=1
    }finally{r.setRenderTarget(saved)}
  }
  // Small contact footprints follow each upright vessel. Fade on lifting,
  // tilting or moving the object outside its original support.
  const shadows=new T.Scene(), disk=new T.PlaneGeometry(1,1)
  custom.push(disk)
  for(const x of pool.filter(x=>x.profile)){
    const pr=x.profile
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,
      uniforms:{strength:{value:1}},
      vertexShader:`varying vec2 p;void main(){
        p=position.xy*3.6;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 p;uniform float strength;
        void main(){
          float d=length(p);
          float ring=exp(-43.*(d-.84)*(d-.84));
          float footprint=1.-smoothstep(.72,1.48,d);
          float a=footprint*.16+.19*ring;
          gl_FragColor=vec4(.04,.033,.026,a*strength);
          #include <colorspace_fragment>
        }`})
    const mesh=new T.Mesh(disk,mat)
    mesh.scale.setScalar(pr.bodyR*.0036)
    x.contact=mesh;shadows.add(mesh)
    x.m.updateWorldMatrix(true,false)
    x.origin=V(...(x.spec.center||[0,0]),pr.footZ*.001).applyMatrix4(x.m.matrixWorld)
  }
  function overlay(c,flags){
    clip.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip.value)
    const active=[]
    for(const x of pool){
      const m=x.m,o=x.proxy
      o.visible=false
      if(x.contact)x.contact.visible=false
      if(!flags.get(m))continue
      let parent=m.parent
      while(parent&&parent.visible)parent=parent.parent
      if(parent)continue
      o.matrix.copy(m.matrixWorld);if(x.shift)o.matrix.multiply(x.shift)
      o.matrixWorldNeedsUpdate=true;x.u.hasPlane.value=0
      x.u.basis.value.setFromMatrix4(o.matrix)
      x.u.film.value=x.texture?.uniform.value||fallback
      if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere()
      x.sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrix)
      if(!frustum.intersectsSphere(x.sphere))continue
      x.z=x.sphere.center.distanceTo(c.position)
      if(x.contact){
        const sh=x.contact
        const low=V(0,0,x.profile.footZ*.001).applyMatrix4(o.matrix)
        const gap=Math.abs(low.z-x.origin.z)
        const dist=Math.hypot(low.x-x.origin.x,low.y-x.origin.y)
        sh.position.copy(low);sh.position.z=x.origin.z+.00061
        sh.visible=c.position.z>sh.position.z&&gap<.018&&dist<.085&&o.matrix.elements[10]>.978
        sh.material.uniforms.strength.value=Math.max(0,Math.min(1,1.13-gap*64,2.2-dist*26))
      }
      active.push(x)
    }
    const tops=active.filter(x=>x.spec.plane!=null).sort((a,b)=>b.sphere.radius/b.z-a.sphere.radius/a.z)
    // Only the dominant tabletop requires an additional full room render.
    if(tops.length)reflectTable(c,tops[0])
    const before=r.autoClear
    try{
      r.autoClear=false;copies=0
      // Glass plates and distant panes resolve first. For each vessel the
      // screen buffer already includes any farther vessel under that pixel.
      const bulk=active.filter(x=>!x.profile)
      const vessels=active.filter(x=>x.profile).sort((a,b)=>b.z-a.z)
      const render=group=>{
        if(!group.length)return
        sync()
        for(const x of group)x.proxy.visible=true
        r.render(glassScene,c)
        for(const x of group)x.proxy.visible=false
      }
      // A pane in front of a glass vessel must not pre-fill its depth.
      // Test in local space so opening/closing a hinged door reorders it.
      const foreground=new Set()
      if(vessels.length&&bulk.length){
        const inv=new T.Matrix4(),ray=new T.Ray(),target=V(),hit=V()
        for(const x of bulk){
          const geo=x.proxy.geometry
          if(!geo.boundingBox)geo.computeBoundingBox()
          inv.copy(x.proxy.matrix).invert()
          ray.origin.copy(c.position).applyMatrix4(inv)
          for(const vessel of vessels){
            target.copy(vessel.sphere.center).applyMatrix4(inv)
            ray.direction.subVectors(target,ray.origin).normalize()
            if(ray.intersectBox(geo.boundingBox,hit)&&
               hit.distanceTo(ray.origin)+.0005<target.distanceTo(ray.origin)){
              foreground.add(x);break
            }
          }
        }
      }
      render(bulk.filter(x=>x.spec.plane==null&&!foreground.has(x)))
      render(tops.filter(x=>!foreground.has(x)))
      if(vessels.length)r.render(shadows,c)
      // Reuse a background copy for nonoverlapping projected bounds. Two
      // vessels in the same line of sight are still resolved back to front.
      let batch=[]
      for(const x of vessels){
        const center=x.sphere.center.clone().applyMatrix4(c.matrixWorldInverse)
        const radius=x.sphere.radius
        const z=Math.max(.001,-center.z), k=radius/Math.max(.001,z-radius)
        x.rect=[center.x/z,center.y/z,k*(1+Math.abs(center.x/z)),k*(1+Math.abs(center.y/z))]
        const [cx,cy,w,h]=x.rect
        if(batch.some(y=>Math.abs(y.rect[0]-cx)<w+y.rect[2]&&Math.abs(y.rect[1]-cy)<h+y.rect[3])){
          render(batch);batch=[]
        }
        batch.push(x)
      }
      render(batch)
      render(tops.filter(x=>foreground.has(x)))
      render(bulk.filter(x=>x.spec.plane==null&&foreground.has(x)))
    }finally{r.autoClear=before}
  }
  function run(c,override){
    if(!on||!room.render107Enabled||room.render107!==base||c!==camera||override||r.getRenderTarget())
      return main.call(room,c,override)
    const flags=new Map(excluded.map(m=>[m,m.visible]))
    try{
      for(const m of excluded)m.visible=false
      for(const {label,band} of replacements)label.geometry=band
      if(!ready)capture()
      main.call(room,c)
      overlay(c,flags)
    }finally{
      for(const {label,full} of replacements)label.geometry=full
      for(const [m,v] of flags)m.visible=v
    }
  }
  room.render=run
  function dispose(){
    if(room.render===run)room.render=main
    for(const x of pool){x.proxy.material.dispose();x.contact?.material.dispose()}
    planar.dispose()
    for(const g of custom)g.dispose()
    bg.value?.dispose();cube.dispose();fallback.dispose()
  }
  return {get enabled(){return on},set enabled(v){on=!!v},dispose,refresh(){ready=false},
    stats(){return {updated:excluded.length,meshes:pool.length,profiles:pool.filter(x=>x.profile).length,ready,copies,planar:pool.filter(x=>x.spec.plane!=null).length,retained:config.retained,ids:config.parts.flatMap(x=>[x.id,...(x.join||[])])}}}
}


window.fitHD={
 async prepare(q,h,read,data,maps){
  if(h?.detail)await loadS3Details(q.three,q.room,q.camera,q.renderer,h.detail,read)
  if(h?.outside){
   const link=await exteriorFactory(q.three)(q.room,await read('hd/exterior.glb'),h.outside,data,maps)
   return p=>{
    const w=link(p)
    for(const k of Object.keys(p))if(!(k in w))w[k]=p[k]
    return w
   }
  }
  return pass=>pass
 },
 attach(q,h){
  const {room,camera}=q,hd=room.hd
  if(h?.transmission){
   const t=h.transmission,ok=(id,coated)=>{
    const m=room.surfaces[id]
    return m&&m.userData.optical!=='mirror'&&!m.userData.fluidProxy&&(coated||m.material.transparent)
   }
   const parts=t.parts.filter(x=>[x.id,...(x.join||[])].every(id=>ok(id,x.coated)))
   const owners=new Set(parts.map(x=>room.surfaces[x.id].userData.owner))
   const labels=t.labels.filter(id=>owners.has(room.surfaces[id].userData.owner))
   const bouquet=(t.bouquet||[]).filter(x=>parts.some(s=>s.id===x.jar))
   if(parts.length){
    const glass=window.s3Glass=installTransmission(q,{...t,parts,labels,bouquet})
    window.addEventListener('pagehide',glass.dispose,{once:true})
   }
  }
  if(hd){
   let frame=0
   hd.invalidate=()=>{
    if(!frame)frame=requestAnimationFrame(()=>{
     frame=0
     if(!document.hidden&&room.render107Enabled){
      if(q.lighting?.render)q.lighting.render(camera)
      else room.render(camera)
     }
    })
   }
   window.addEventListener('pagehide',()=>{if(frame)cancelAnimationFrame(frame)},{once:true})
   hd.plan()
  }
 }
}

})();
