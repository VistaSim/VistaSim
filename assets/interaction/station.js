function showFailure(text) {
  const message=document.querySelector('.message');
  const retry=document.createElement('a');
  retry.href=location.href;
  retry.textContent='Try again';
  message.replaceChildren(text,retry);
  message.hidden=false;
}

(async()=>{
  // Use the controls' intrinsic height, even when the panel stacks on narrow screens.
  const host=window.frameElement;
  const root=document.getElementById('vistasim-espresso');
  // The iframe follows the controls' height, so watch the enclosing screen.
  const compact=(host?parent:window).matchMedia('(min-width:560px) and (max-height:500px)');
  const fitStation=()=>root.classList.toggle('compact',compact.matches);
  compact.addEventListener('change',fitStation);
  fitStation();
  if(host) {
    document.documentElement.style.overflow='hidden';
    new ResizeObserver(([entry])=>{
      host.style.height=Math.ceil(entry.contentRect.height)+'px';
    }).observe(root);
  }
  const $=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s)),canvas=$('canvas'),gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:true});
  if(!gl)return showFailure('Enable WebGL to use the espresso station.');
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    showFailure('The graphics context was lost.');
  });
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  root.addEventListener('pointerdown',()=>window.focus(),true);
  const vert=`
  attribute vec3 p,n;
  attribute vec2 ambient;
  uniform float closure,bakeShadow;
  varying float obscurance;
  uniform mat3 basis,view;
  uniform vec3 offset,size,eye;
  uniform vec2 focal;
  varying vec3 pos,nor,local;
  void main(){
    local=p*size;
    obscurance=mix(ambient.x,ambient.y,closure);
    pos=offset+basis*local;
    nor=basis*(n/size);
    vec3 cam=view*(pos-eye);
    gl_Position=vec4(cam.xy*focal,-cam.z*1.002-.025,-cam.z);
    if(bakeShadow>.5)gl_Position=vec4((pos.xz-pos.y*vec2(.46,.62))*vec2(2.05,2.24),.94-5.5*pos.y,1.);
  }`;
  const frag=`
  precision highp float;
  varying vec3 pos,nor,local;
  uniform vec3 tint,eye;
  uniform float mode,gloss;
  uniform vec4 occ[9];
  uniform vec4 stainMap[16];
  uniform int stainCount;
  uniform float time,brewing;
  uniform sampler2D radiance,depthAtlas,shadeMap;
  uniform vec4 viewport;
  uniform float radius,bakeShadow;
  varying float obscurance;
  uniform vec2 goal;
  float hash(vec2 p){vec3 f=fract(vec3(p.xyx)*.1031);f+=dot(f,f.yzx+33.33);return fract((f.x+f.y)*f.z);}
  float noise(vec2 x){
    vec2 a=floor(x),b=fract(x); b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+vec2(1,1)),b.x),b.y);
  }
  float band(float x,float w,float f){return 1.-smoothstep(w-f,w+f,abs(x));}
  float castLight(vec3 p,float softness){
    vec2 at=.5+(p.xz-vec2(.46,.62)*p.y)*vec2(1.025,1.12);
    if(any(lessThan(at,vec2(.0)))||any(greaterThan(at,vec2(1.))))return 0.;
    float d=0.;
    for(int j=0;j<5;j++){
      vec2 k=vec2(cos(float(j)*2.4),sin(float(j)*2.4))*float(j)*.004;
      d=max(d,texture2D(shadeMap,at+k).r/2.8-p.y);
    }
    float spread=.0013+min(.041,d*.285)*softness;
    float z=0.;
    float phase=hash(gl_FragCoord.xy)*6.28318;
    vec2 direction=vec2(cos(phase),sin(phase));
    for(int j=0;j<15;j++){
      vec2 ds=direction*spread*sqrt((float(j)+.3)/15.);
      float h=texture2D(shadeMap,at+ds).r/2.8;
      z+=smoothstep(.0019,.0055,h-p.y);
      direction=mat2(-.7374,.6755,-.6755,-.7374)*direction;
    }
    return z/15.;
  }
  float foam(vec2 p){
    vec2 q=fract(p)-.5,i=floor(p);
    float r=.032+.17*pow(hash(i),4.);
    float l=length(q+(vec2(hash(i+37.),hash(i+12.))-.5)*.52);
    return (1.-smoothstep(r-.022,r+.025,l))*(-.205+.29*band(l-r+.023,.035,.016));
  }
  vec3 roomReflection(vec3 v){
    vec3 sky=mix(vec3(.221,.162,.103),vec3(.61,.55,.488),smoothstep(-.37,.82,v.y));
    sky=mix(sky,vec3(.82,.68,.51),.84*smoothstep(.17,.89,-v.y));
    sky+=vec3(1.1,.89,.63)*band(v.x-.52,.122,.042)*band(v.z-.45,.23,.045)*smoothstep(.05,.2,v.y);
    sky+=vec3(.75,.78,.834)*band(v.x+.61,.056,.024)*band(v.y-.285,.453,.05)*smoothstep(.05,.53,v.z);
    sky+=vec3(.235,.236,.254)*band(v.x+.73,.024,.014)*band(v.y-.225,.45,.055);
    sky*=1.-.48*band(v.x+.022,.175,.085)*band(v.y,.48,.13);
    return sky;
  }
  void main(){
    if(bakeShadow>.5){gl_FragColor=vec4(pos.y*2.8,0.,0.,1.);return;}
    if(radius>0.){
      vec2 q=abs(gl_FragCoord.xy-viewport.xy)-viewport.zw+radius;
      if(length(max(q,0.))>radius)discard;
    }
    vec3 N=normalize(nor),L=normalize(vec3(-.75,1.,-.3)),V=normalize(eye-pos),R=reflect(-V,N);
    float edge=clamp(1.-abs(dot(N,V)),0.,1.),rim=pow(edge,3.);
    vec3 col=tint;
    float shadow=0.,ao=1.;
    if(mode>=20.){
      vec3 f=pos-vec3(0.,.392,.443);
      vec3 c=vec3(f.x,.8829476*f.y-.46947156*f.z,.46947156*f.y+.8829476*f.z);
      float d=-c.z;
      if(mode==40.){
        float k=floor(clamp(d*.25,0.,.9999)*65535.);
        gl_FragColor=vec4(floor(k/256.),mod(k,256.),0.,255.)/255.;return;
      }
      vec2 uv=.5+c.xy/(d*vec2(2.52,1.52));
      vec3 lit=texture2D(radiance,vec2(uv.x,1.-uv.y)).rgb;
      float z=dot(texture2D(depthAtlas,uv).rg,vec2(256.,1.))*(4./257.);
      float baseline=distance(eye,vec3(0.,.392,.443));
      float reject=smoothstep(.004,.026,abs(z-d))*smoothstep(.00001,.022,baseline);
      if(uv.x<.001||uv.y<.001||uv.x>.999||uv.y>.999)reject=1.;
      vec3 approx=col*(.70+.13*N.y+.20*max(dot(N,normalize(vec3(.43,.92,.5))),0.))*vec3(1.066,.945,.824);
      if(mode==22.)approx=approx*.91+roomReflection(R)*(.042+rim*.14);
      if(mode==21.)approx=approx*.98+roomReflection(R)*(.066+rim*.18);
      if(mode==23.)approx=approx*.49+roomReflection(R)*(.19+.38*rim);
      if(mode==20.)approx*=.855+.145*smoothstep(.045,.159,length(pos.xz-vec2(-.075,-.195)));
      lit=mix(lit,approx,reject);
      if(pos.y<.26&&abs(pos.x)<.55&&pos.z>-.34){
        for(int i=0;i<7;i++){
          vec3 a=occ[i].xyz-pos;
          float h=max(0.,a.y),r=occ[i].w;
          float dist=length(a.xz);
          float contact=(1.-smoothstep(.45*r,1.6*r,dist))*clamp(1.-h/(1.61*r),0.,1.);
          ao*=1.-contact*(i==6?.54:.18)*max(0.,N.y)*smoothstep(-.006,.001,a.y);
        }
        shadow=castLight(pos,1.)*(.195+.205*max(0.,N.y));
      }
      if(mode==23.){
        float glint=band(R.x-.632,.012,.018)*band(R.y-.29,.43,.07);
        lit+=.060*glint+.054*roomReflection(R)*smoothstep(.02,.34,baseline);
        vec3 h=reflect(-V,N);
        vec3 v=occ[6].xyz+vec3(0.,.036,0.)-pos;
        float d2=length(v-h*max(0.,dot(v,h)));
        lit=mix(lit,vec3(.09,.235,.21),(.20+.19*rim)*(1.-smoothstep(.028,.044,d2)));
      }
      if(mode==20.)lit+=.016*(noise(pos.xz*1346.)-.5)+.013*(noise(pos.xz*276.)-.5);
      if(stainCount>0&&pos.y<.042&&N.y>.16){
        float ink=0.;
        for(int k=0;k<16;k++){
          if(k>=stainCount)break;
          vec4 spot=stainMap[k];
          vec2 q=(pos.xz-spot.xy)/spot.z;
          float dd=dot(q,q);
          if(dd<2.&&abs(pos.y-spot.w)<.008){
            float edge=sqrt(dd)+.14*(noise(pos.xz*93.)-.5)+.038*(noise(pos.xz*377.)-.5);
            ink+=1.-smoothstep(.64,1.04,edge);
          }
        }
        if(ink>.001){
          float wet=clamp(ink,0.,1.);
          float speck=noise(pos.xz*1298.);
          vec3 espresso=mix(vec3(.53,.258,.071),vec3(.20,.083,.024),min(1.,ink*.79));
          espresso+=.058*speck+roomReflection(R)*(.13+.21*rim);
          espresso+=vec3(.49,.382,.21)*band(wet-.29,.068,.048)*(.38+.62*speck);
          float film=smoothstep(.03,.25,ink);
          espresso+=vec3(.12,.103,.073)*smoothstep(.58,.87,noise(pos.xz*vec2(54.,34.)));
          espresso+=.14*band(R.x-.042,.05,.017)*smoothstep(.31,.79,R.y);
          lit=mix(lit,espresso,film*.93);
        }
      }
      lit+=.003*(hash(gl_FragCoord.xy)-.5);
      gl_FragColor=vec4(lit*ao*(1.-shadow*vec3(1.,.92,.81)),1.);return;
    }else if(mode==5.){
      float r=length(local.xz);
      float a=atan(local.x,local.z)+.21*sin(260.*r+time*4.)-time*.6;
      vec2 swirl=r*vec2(sin(a),cos(a));
      vec2 uv=swirl*135.;
      uv+=.97*vec2(noise(uv*1.23+vec2(time*.17,0.)),noise(uv*1.3+.4));
      float grain=noise(uv)*.56+.27*noise(uv*2.7)+.17*noise(uv*6.2);
      float crema=smoothstep(.19,.86,grain+.07*sin(a*3.+18.*r)+.23*smoothstep(.020,.029,r));
      col=mix(vec3(.247,.091,.042),vec3(1.,.746,.41),crema);
      col+=foam(local.xz*650.)+.52*foam(local.xz*1195.)+.043*(noise(local.xz*3500.)-.5);
      if(brewing>0.)col*=.53+.47*smoothstep(.001,.006,r);
      float dist=r-.027;
      col*=.96-.15*smoothstep(-.001,.003,dist);
      col+=vec3(.31,.251,.195)*band(dist,.00042,.00024)*smoothstep(-1.,.7,sin(a*3.2));
      col+=.052*roomReflection(R)+.28*pow(max(0.,dot(R,normalize(vec3(.06,1.,-.67)))),122.);
      gl_FragColor=vec4(col*(1.-.2*castLight(pos,.64)),1.);return;
    }else if(mode==6.){
      gl_FragColor=vec4(brewing>0.?vec3(.5,1.,.63):vec3(1.,.5,.09),1.);return;
    }else if(mode==7.){
      col*=.992+.016*noise((local.xy+local.z*.43)*1880.);
      ao*=.41+.59*obscurance;
      ao*=.69+.31*smoothstep(.022,.084,length(pos-(occ[6].xyz+vec3(0.,.038,0.))));
      col*=mix(vec3(.91,.77,.627),vec3(1.,.986,.954),smoothstep(-1.,.52,N.y));
      ao*=.88+.12*smoothstep(.012,.118,pos.y);
    }else if(mode==8.){
      float m=sin(pos.x*1050.)*sin(pos.y*1050.);
      col+=.086*m;
    }else if(mode==9.){
      float grain=hash(floor(pos.xz*1780.));
      col+=.12*grain+.07*noise(pos.xz*420.);
    }else if(mode==10.){
      ao*=.68+.32*smoothstep(.002,.036,local.y);
      float u=atan(local.x,local.z);
      float micro=noise(vec2(u*37.,local.y*1240.));
      col*=.948+.043*micro+.026*noise(vec2(u*123.,local.y*2820.));
      if(tint.r<.5){
        col+=.064*noise(vec2(u*2.5,local.y*164.))-.032;
        col*=1.-.24*smoothstep(.962,.991,noise(vec2(u*80.,local.y*2560.)));
        if(local.y<.0033)col=vec3(.808,.67,.50);
        if(abs(local.y-.062)<.0006)col=vec3(.625,.70,.562);
      }else{
        ao*=.55+.45*smoothstep(.005,.068,local.y);
      }
    }else if(mode==11.){
      float phi=atan(local.z,local.x);
      float y=local.y;
      col*=.946+.045*noise(vec2(phi*106.,y*2350.));
      if(abs(phi-1.575)<.013||abs(phi+1.575)<.013)col*=.36;
      if(y>.052&&y<.089&&abs(phi-.058)<.16){
        float stripe=mod(y-.052,.005);
        if(stripe<.00175)col*=.18;
      }
    }
    L=normalize(vec3(.49,1.,.6));
    float ndl=max(0.,dot(N,L));
    float shade=castLight(pos,.29)*smoothstep(.16,.68,ndl);
    float diffuse=.49+.37*ndl*(1.-.62*shade)+.12*N.y;
    vec3 irr=vec3(1.045,.994,.933)*diffuse+vec3(.086,.097,.114)*max(0.,-N.x)+vec3(.275,.18,.107)*max(0.,-N.y);
    vec3 env=roomReflection(R);
    float smoothness=mode==10.?.79:gloss;
    float spec=pow(max(0.,dot(N,normalize(L+V))),mix(30.,188.,smoothness))*.63;
    vec3 shine=gloss*(vec3(.95,.88,.78)*spec+(.13+.38*rim)*env+max(env-.665,vec3(0.))*.61);
    if(mode==7.&&tint.r<.1)shine*=.53;
    if(mode==0.&&tint.r>.24&&tint.r<.8)shine+=env*.12;
    shine*=1.-.65*shade;
    if(mode==10.){
      vec3 v=pos-occ[0].xyz,w=pos-occ[3].xyz;
      ao*=.68+.32*smoothstep(.009,.064,min(length(v),length(w)));
    }
    vec3 finalColor=(col*irr+shine)*ao;
    finalColor-=.38*max(finalColor-.88,vec3(0.));
    gl_FragColor=vec4(finalColor,1.);
  }`;
    let program=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    const loc={}, attrs=['p','n'].map(a=>gl.getAttribLocation(program,a)),amb=gl.getAttribLocation(program,'ambient');
    attrs.forEach(a=>gl.enableVertexAttribArray(a));
    for(const k of ['viewport','radius','bakeShadow','closure','stainMap[0]','stainCount'])loc[k]=gl.getUniformLocation(program,k);
    for(const key of ['basis','offset','size','view','focal','eye','tint','gloss','mode','occ[0]','goal','time','brewing'])loc[key]=gl.getUniformLocation(program,key);
    const {sin,cos,sqrt,hypot,atan2,acos,PI}=Math,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),plus=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,k)=>a.map(x=>x*k),norm=a=>mul(a,1/(hypot(...a)||1)),cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x], along=(a,b,t)=>plus(a,mul(sub(b,a),t));
    const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],up=[...X,...Y,...Z];
    function frame(axis,hint){
      const v=norm(axis),w=norm(cross(hint||(Math.abs(v[0])>.9?Z:X),v));
      return [...cross(v,w),...v,...w]
    }
    function mesh(data){
      const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      return [buf,data.length/6];
    }
    function turn(points,count=48){
      let data=[];
      for(let i=1;i<points.length;i++){
        let a=points[i-1],b=points[i],dy=b[1]-a[1],dr=b[0]-a[0],l=hypot(dy,dr);
        function vertex(p,j){
          const u=2*PI*j/count,h=cos(u),k=sin(u);
          data.push(h*p[0],p[1],k*p[0],h*(p[2]??dy/l),p[3]??-dr/l,k*(p[2]??dy/l));
        }
        for(let j=0;j<count;j++){vertex(a,j);vertex(b,j);vertex(b,j+1);vertex(a,j);vertex(b,j+1);vertex(a,j+1)}
      }
      return mesh(data);
    }
    const drum=turn([[0,-.5],[.89,-.5],[.965,-.484],[1,-.448],[1,.448],[.965,.484],[.89,.5],[0,.5]]);
    const sleeve=turn([[0,-.5],[.95,-.5],[1,-.48],[1,-.37],[.83,.31],[.83,.47],[.78,.5],[0,.5]]);
    const sphere=turn(Array.from({length:25},(_,i)=>{let a=PI*(i/24-.5);return [cos(a),sin(a),cos(a),sin(a)]}),42);
    const plate=turn([[0,0],[.61,0],[.65,.02],[.68,.054],[.91,.103],[1.08,.167],[1.14,.205],[1.15,.23],[1.14,.248],[1.10,.254],[1.02,.226],[.91,.166],[.73,.115],[.55,.094],[0,.094]],84);
    const cube=(()=>{let data=[];for(let n of [X,Y,Z])for(let s of [1,-1]){
      let v=mul(n,s),a=n===X?Y:X,b=cross(n,a);
      for(let [x,y] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]])data.push(...mul(plus(v,plus(mul(a,x),mul(b,y))),.5),...v)
    }return mesh(data)})();
    const porcelain=[.95,.956,.95],cap=[.78,.82,.84],iron=[.186,.204,.223],rubber=[.075,.086,.096],metal=[.42,.47,.5],amber=[1,.392,.074];
    function draw(m,pos,sz,color,gloss=.24,mode=0,rot=up){
      gl.bindBuffer(gl.ARRAY_BUFFER,m[0]);attrs.forEach((a,j)=>gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,j*12));
      if(m[2]){
        gl.bindBuffer(gl.ARRAY_BUFFER,m[2]);gl.enableVertexAttribArray(amb);gl.vertexAttribPointer(amb,2,gl.UNSIGNED_BYTE,true,2,0);
      }else{gl.disableVertexAttribArray(amb);gl.vertexAttrib2f(amb,1,1)}
      gl.uniformMatrix3fv(loc.basis,false,rot);gl.uniform3fv(loc.size,sz);gl.uniform3fv(loc.offset,pos);
      gl.uniform3fv(loc.tint,color);gl.uniform1f(loc.gloss,gloss);gl.uniform1f(loc.mode,mode);gl.drawArrays(gl.TRIANGLES,0,m[1])
    }
    function rod(a,b,r,color,g=.3,m=drum){
      let v=sub(b,a);draw(m,along(a,b,.5),[r,hypot(...v),r],color,g,m===sleeve?11:0,frame(v))
    }

  const rad=PI/180,one=[1,1,1];
  const rx=a=>[1,0,0,0,cos(a),sin(a),0,-sin(a),cos(a)];
  const ry=a=>[cos(a),0,-sin(a),0,1,0,sin(a),0,cos(a)];
  const rz=a=>[cos(a),sin(a),0,-sin(a),cos(a),0,0,0,1];
  const transpose=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
  const mv=(m,[x,y,z])=>[0,1,2].map(i=>m[i]*x+m[i+3]*y+m[i+6]*z);
  const mm=(a,b)=>[...mv(a,b.slice(0,3)),...mv(a,b.slice(3,6)),...mv(a,b.slice(6))];
  function quat(q){
    let [x,y,z,w]=norm(q);
    return [1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)];
  }
  const twist=r=>mm(ry(r[2]*rad),mm(rx(r[1]*rad),rz(-r[0]*rad)));
  async function loadAsset(path) {
    const response=await fetch(path);
    if(!response.ok)throw new Error(path+' returned '+response.status);
    return response;
  }
  const radiance=new Image();
  radiance.src='lighting.webp';
  const [{cad,groups:[num,groups]},handData,buf]=await Promise.all([
    loadAsset('geometry.json').then(r=>r.json()),
    loadAsset('hand.bin').then(r=>r.arrayBuffer()),
    loadAsset('station.bin').then(r=>r.arrayBuffer()),
    radiance.decode()
  ]);
  let cursor=0;
  function take(T,length){
    const bytes=length*T.BYTES_PER_ELEMENT;
    const values=new T(handData.slice(cursor,cursor+bytes));cursor+=bytes;return values;
  }
  const parts=cad.parts.map(part=>{
    const p=take(Int16Array,part.nv*3),n=take(Int8Array,part.nv*3),ao=take(Uint8Array,part.nv*2),ids=take(Uint16Array,part.ni);
    let last=0;
    ids.forEach((num,i)=>{last+=((num>>>1)^-(num&1));ids[i]=last});
    const geom=new Float32Array(ids.length*6);
    ids.forEach((k,j)=>{for(let l=0;l<3;l++){geom[j*6+l]=p[k*3+l]/100000;geom[j*6+l+3]=n[k*3+l]/127}});
    const [color,g]=({porcelain:[porcelain,.38],metal:[metal,.55],rubber:[rubber,.095]})[part.mat];
    const points=[],bins=new Set();
    for(let j=0;j<p.length;j+=3){
      const x=p[j]/1e5,y=p[j+1]/1e5,z=p[j+2]/1e5;
      const cell=Math.floor(x*500)+256*Math.floor(y*500)+65536*Math.floor(z*500);
      // Keep the entire rubber pad at the lip. The 2 mm sample grid is
      // adequate for the shell but can discard a fingertip silhouette.
      if(part.mat==='rubber'||!bins.has(cell)){bins.add(cell);points.push(x,y,z)}
    }
    const shade=new Uint8Array(ids.length*2);
    ids.forEach((id,j)=>{shade[2*j]=ao[2*id];shade[2*j+1]=ao[2*id+1]});
    const m=mesh(geom);m[2]=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,m[2]);gl.bufferData(gl.ARRAY_BUFFER,shade,gl.STATIC_DRAW);
    return {m,color,g,poses:part.poses,points:new Float32Array(points)};
  });
  const origin=[0,0,0];
  const point=new Int16Array(buf,0,3*num),normal=new Int8Array(buf,num*6,3*num);
  const faces=new Uint16Array(buf.slice(9*num));
  const binned=new Map();
  let begin=0;
  for(const [name,color,count] of groups){
    if(!binned.has(name))binned.set(name,{d:[],color});
    const dst=binned.get(name).d;
    for(let k=0;k<count;k++){
      const id=faces[begin++]*3;
      dst.push(point[id]/1e4,point[id+1]/1e4,point[id+2]/1e4,normal[id]/127,normal[id+1]/127,normal[id+2]/127);
    }
  }
  const station=Array.from(binned,([n,o])=>({m:mesh(o.d),color:o.color,type:n==='limestone'?20:n==='ceramic'?21:['steel','satin','milk','rubber'].includes(n)?22:n==='polished black enamel'?23:24}));
  binned.clear();
  const saucer=[.082,.0004,.032],gripH=.053,spout=[-.0755,.0897,-.13];
  const low=.053,high=.184,far=-.15,near=.152,side=.215;
  const blank=(s)=>({p:[s*.15,s>0?.107:.099,s>0?.038:.027],r:[0,0,0],g:0});
  const newView=()=>({x:0,z:0,yaw:0,tilt:28,speed:20});
  const fresh=()=>({mode:1,lens:-1,base:newView(),arms:[blank(-1),blank(1)],b:spout.slice(),owner:-1,brewed:false,handle:1,orient:up.slice(),spills:[],fraction:0});
  const copy=o=>JSON.parse(JSON.stringify(o));
  const dist=(a,b)=>hypot(a[0]-b[0],a[2]-b[2]);
  // Upright support under the annular foot, including the dished rim.
  function seat(p){
    const tray=dist(p,spout),d=dist(p,saucer);
    if(tray<.077)return gripH+.0367;
    if(tray<.082)return gripH+.033;
    if(d>.099)return gripH;
    const r=d+.023;
    return gripH+(r<.035?.0072:r<.05?.0072+(r-.035)*.068:r<.074?.00822+(r-.05)*.31:.0158);
  }
  let pourStart=null,fill=0,drops=[],wet=false,ripple=[0,0],osc=[0,0],lastV=[0,0,0],noiseSeed=313;
  const tipped=()=>s.orient[4]<.94&&!drop&&s.owner<0;
  // Invert twist() so closing fingers follow the cup's axis on uneven support.
  function graspAngles(){
    const R=s.orient;
    return [atan2(-R[1],R[4])/rad,atan2(-R[7],hypot(R[1],R[4]))/rad,atan2(R[6],R[8])/rad];
  }
  // An inclined grasp can put the lower fingers below the counter. Check
  // the static scene once for each settled cup pose and selected arm.
  let graspCache=null;
  function obstructedGrasp(){
    if(s.orient[4]>.99999||s.mode<0)return false;
    if(graspCache?.at===b&&graspCache.angle===s.orient&&graspCache.arm===s.mode)return graspCache.blocked;
    const r=graspAngles();
    const blocked=[0,.25,.5,.75,1].some(g=>sampleHand(atPose(b,g,r),s.mode,(x,y,z)=>y<.0012||solid[cell(x,y,z)]));
    graspCache={at:b,angle:s.orient,arm:s.mode,blocked};
    return blocked;
  }
  function displaced(){
    if(s.owner>=0||drop)return false;
    if(!s.brewed&&(dist(b,spout)>.019||Math.abs(b[1]-spout[1])>.004||tipped()))return true;
    return graspAngles().some((v,k)=>Math.abs(v)>(k===2?60:30))||obstructedGrasp();
  }
  const handsBusy=()=>!!drop&&!drop.pushed;
  const cupAxis=()=>s.owner>=0?twist(level):s.orient;
  const pouring=()=>pourStart!==null;
  function brew(){
    if(s.brewed||pouring()||s.owner>=0||drop||displaced())return;
    pourStart=performance.now();fill=0;
    sync();wake();
  }
  let s=fresh(),arms=copy(s.arms),b=s.b.slice(),viewBase=copy(s.base),drop=null,level=[0,0,0];
  let servo=null,velocity=[0,0,0],lastHandSpeed=[0,0,0],lastMoved=-1e4,contact=null;
  let finger=null,gesture=null,touchTime=0;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  let eye,view,fx,fy,raf=0,stamp=0;
  function armPose(a,i){
    const sign=i?1:-1, mat=mm(twist(a.r),[sign,0,0,0,1,0,0,0,1]);
    const openness=1-a.g;
    const origin=plus(a.p,mv(mat,[openness*.032,0,openness*.025-.00015]));
    const wrist=plus(origin,mv(mat,cad.wrist));
    const elbow=[sign*.335,.105,.466];
    const palm=plus(origin,mv(mat,[.055,0,.03]));
    return {sign,mat,origin,wrist,elbow,palm,t:a.g*8};
  }
  const ceramicProfile=[[0,.001],[.019,.001],[.021,0],[.023,.0004],[.023,.003],[.025,.005],[.028,.009],[.029,.013],[.030,.018],[.031,.028],[.032,.043],[.033,.064],[.034,.067],[.0335,.068]];
  // The exterior profile is shared with the ceramic mesh. Cap the opening for
  // fingertip contact so a top-down press cannot drift inside the rim.
  function cupRadius(h){
    for(let k=ceramicProfile.length-2;k>=3;k--){
      const a=ceramicProfile[k];
      if(h<a[1])continue;
      const z=ceramicProfile[k+1];
      return a[0]+(z[0]-a[0])*Math.min(1,(h-a[1])/(z[1]-a[1]));
    }
    return .023;
  }
  function hand({mat,origin,wrist,elbow,t}){
    gl.uniform1f(loc.closure,t/8);
    const idx=Math.min(7,Math.floor(t)),f=t-idx;
    for(let part of parts){
      let a=part.poses[idx],z=part.poses[idx+1],q=z.slice(3);
      if(q.reduce((v,k,i)=>v+k*a[i+3],0)<0)q=mul(q,-1);
      let vec=along(a.slice(0,3),z.slice(0,3),f);
      const j=parts.indexOf(part),extra=(j===9?.13:j===11?.175:0)*(t/8)**2;
      draw(part.m,plus(origin,mv(mat,vec)),one,part.color,part.g,7,mm(mat,mm(ry(extra),quat(along(a.slice(3),q,f)))));
    }
    const axis=norm(sub(elbow,wrist)),at=d=>plus(wrist,mul(axis,d));
    draw(sphere,wrist,[.024,.024,.024],iron,.46);
    rod(at(.005),at(.042),.025,metal,.5);
    rod(at(.014),at(.023),.0265,rubber,.16);
    rod(at(.019),at(.020),.02655,cap,.67);
    rod(at(.03),at(.056),.031,porcelain,.37);
    rod(at(.054),at(.065),.032,iron,.52);
    rod(at(.055),at(.0568),.03205,metal,.66);
    rod(at(.063),at(.07),.0325,rubber,.21);
    rod(elbow,at(.068),.041,porcelain,.32,sleeve);
    rod(at(.074),at(.078),.0341,iron,.275);
    rod(at(.075),at(.07585),.03416,cap,.58);
  }
  function glazed(rows){
    return turn(rows.map(([r,y],i)=>{
      const l=rows[Math.max(0,i-1)],h=rows[Math.min(rows.length-1,i+1)];
      return [r,y,...norm([h[1]-l[1],l[0]-h[0]])];
    }),112)
  }
  const outside=glazed(ceramicProfile);
  const inside=glazed([[.0335,.068],[.0328,.0687],[.031,.0687],[.0302,.068],[.030,.064],[.029,.038],[.027,.02],[.025,.014],[.022,.01],[.015,.008],[0,.008]]);
  const saucerMesh=turn([[0,.001],[.032,0],[.037,.001],[.043,.003],[.06,.006],[.073,.011],[.076,.014],[.076,.016],[.074,.017],[.072,.017],[.06,.012],[.042,.008],[.034,.007],[0,.007]],72);
  const handle=(()=>{
    const data=[];
    function v(i,k){
      const a=(i/32-.5)*3.88,b=k*PI/6,l=.0047*cos(b);
      const outer=Math.max(a>0?.0309:.0278,.035+(.020+l)*cos(a));
      data.push(-outer,.035+(.017+l)*sin(a),.0047*sin(b),-cos(a)*cos(b),sin(a)*cos(b),sin(b));
    }
    for(let i=0;i<32;i++)for(let j=0;j<12;j++){
      v(i,j);v(i,j+1);v(i+1,j+1);v(i,j);v(i+1,j+1);v(i+1,j);
    }
    return mesh(data);
  })();
  const jade=[.102,.523,.501],cream=[1,.969,.892];
  const globule=turn(Array.from({length:7},(_,i)=>{const t=PI*(i/6-.5);return [cos(t),sin(t),cos(t),sin(t)]}),9);
  function espresso(){
    const axis=cupAxis(),at=h=>plus(b,mv(axis,[0,h-gripH,0]));
    draw(outside,at(0),one,jade,.54,10,axis);
    draw(handle,at(0),one,jade,.53,10,s.handle===0?mm(axis,ry(PI)):axis);
    draw(inside,at(0),one,cream,.36,10,axis);
    for(const bead of drops){
      const r=clamp(bead.r*.16,.0007,.0031);
      draw(globule,bead.p,[r,r*(1.15+.67*hypot(...bead.v)),r],[.38,.157,.047],.58);
    }
    if(fill>0&&axis[4]>.21){
      const lean=capVec([-axis[1]/axis[4]+ripple[0],0,-axis[7]/axis[4]+ripple[1]],.94);
      const surface=mm(axis,[1,lean[0],0,0,1,0,0,lean[2],1]);
      const height=Math.min(.011+.047*fill,.0677-.0296*hypot(...lean));
      const r=.022+.0078*(1-Math.exp(-fill*6.3));
      draw(drum,at(height),[r,.0017,r],[.54,.26,.10],.15,5,surface);
      if(pouring()){
        const h=.0367+height,x=spout[0],z=spout[2];
        const ripple=sin(fill*70);
        rod([x,.141,z],[x+.001*ripple,h,z+.001],.0026+ripple*.00032,[.61,.284,.082],.34);
        draw(sphere,[x,h,z+.001],[.005,.002,.005],[.88,.568,.266],.22);
      }
    }
  }
  function sampler(name,unit,filter){
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,f,filter);
    gl.uniform1i(gl.getUniformLocation(program,name),unit);
    return texture;
  }
  sampler('radiance',0,gl.LINEAR);
  const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let lighting=radiance;
  if(radiance.width>limit) {
    lighting=document.createElement('canvas');
    lighting.width=limit;
    lighting.height=Math.round(radiance.height*limit/radiance.width);
    lighting.getContext('2d').drawImage(radiance,0,0,lighting.width,lighting.height);
  }
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,lighting);
  function stage(depth=false){for(const a of station)draw(a.m,origin,one,a.color,0,depth?40:a.type)}
  const zTex=sampler('depthAtlas',1,gl.NEAREST),fb=gl.createFramebuffer(),rb=gl.createRenderbuffer();
  const zw=2016,zh=1216;
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,zw,zh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,zTex,0);
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,zw,zh);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  gl.bindTexture(gl.TEXTURE_2D,null);
  gl.uniform1i(gl.getUniformLocation(program,'depthAtlas'),0);
  gl.viewport(0,0,zw,zh);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform3fv(loc.eye,[0,.392,.443]);gl.uniformMatrix3fv(loc.view,false,rx(28*rad));
  gl.uniform2f(loc.focal,2/2.52,2/1.52);
  gl.disable(gl.DITHER);stage(true);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.DITHER);
  gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);
  gl.bindTexture(gl.TEXTURE_2D,zTex);gl.uniform1i(gl.getUniformLocation(program,'depthAtlas'),1);
  const mapSize=768,shadowFrame=gl.createFramebuffer(),shadowRb=gl.createRenderbuffer();
  const shadowTexture=sampler('shadeMap',2,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,mapSize,mapSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFrame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,shadowTexture,0);
  gl.bindRenderbuffer(gl.RENDERBUFFER,shadowRb);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,mapSize,mapSize);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,shadowRb);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const lightMap=gl.getUniformLocation(program,'shadeMap');
  function castShadows(poses){
    gl.uniform1i(lightMap,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFrame);
    gl.viewport(0,0,mapSize,mapSize);gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(loc.bakeShadow,1);
    gl.disable(gl.DITHER);
    poses.forEach(hand);espresso();
    gl.enable(gl.DITHER);
    gl.uniform1f(loc.bakeShadow,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.uniform1i(lightMap,2);
  }
  const lenses=all('.lens');
  const caption=['Left wrist','Right wrist'];
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const expandPath=lenses[0].querySelector('path').getAttribute('d');
  const restorePath='M21 3l-7 7m0-6v6h6M3 21l7-7m-6 0h6v6';
  const lensSizes=main=>[Number(main===0),Number(main===1)];
  const easeLens=t=>t*t*(3-2*t);
  let zoom=null;
  // A second click starts at the last displayed camera rectangles.
  const selectLens=i=>{
    const old=s.lens,main=old===i?-1:i;
    const current=zoom?.revision===revision?zoom.sizes:lensSizes(old);
    const target=lensSizes(main);
    const distance=Math.max(...current.map((k,j)=>Math.abs(k-target[j])));
    const crossing=main>=0&&current[1-main]>0;
    s.lens=main;
    zoom=!reducedMotion.matches&&distance>.001?{
      revision,start:performance.now(),duration:Math.max(110,(crossing?360:main<0?245:290)*Math.sqrt(distance)),
      from:current,sizes:current,target,crossing,front:main<0?old:main
    }:null;
    wake();
  };
  function cameraSizes(now){
    if(!zoom)return lensSizes(s.lens);
    const t=clamp((now-zoom.start)/zoom.duration,0,1);
    if(t>=1||zoom.revision!==revision||reducedMotion.matches){
      zoom=null;return lensSizes(s.lens);
    }
    // Stagger a wrist-to-wrist handoff so neither moving viewport can
    // cover the other corner after its label has come back.
    zoom.sizes=zoom.from.map((start,i)=>{
      const end=zoom.target[i];
      const phase=zoom.crossing?clamp((t-(end ? .35 : 0))/.65,0,1):t;
      return start+(end-start)*easeLens(phase);
    });
    wake();
    return zoom.sizes;
  }
  lenses.forEach((el,i)=>el.onclick=()=>selectLens(i));
  function sensor(index,poses,w,h){
    if(index===-1){
      // Trim the vertical field on wide views while keeping square pixels.
      const aspect=w/h,f=Math.min(2.17,1.56*aspect,Math.max(2.03,1.24*aspect));
      return [[viewBase.x,.392,.443+viewBase.z],mm(rx(viewBase.tilt*rad),ry(viewBase.yaw*rad)),f*h/w,f];
    }
    const a=poses[index];
    const pos=plus(a.wrist,mv(a.mat,[-.020,.090,.004]));
    const forward=norm(mv(a.mat,[-.024+.020-cad.wrist[0],.011-.090-cad.wrist[1],.003-.004-cad.wrist[2]]));
    const right=norm(cross(forward,mv(a.mat,Y))),upward=cross(right,forward);
    const orient=transpose([...right,...upward,...mul(forward,-1)]);
    const f=Math.min(1.665,1.34*w/h);
    return [pos,orient,f*h/w,f];
  }
  function renderView(i,poses,x,y,w,h,r){
    const projection=sensor(i,poses,w,h),[pos,camera,hf,vf]=projection;
    gl.viewport(x,y,w,h);gl.scissor(x,y,w,h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(loc.eye,pos);
    gl.uniformMatrix3fv(loc.view,false,camera);
    gl.uniform2f(loc.focal,hf,vf);
    gl.uniform4f(loc.viewport,x+w*.5,y+h*.5,w*.5,h*.5);
    gl.uniform1f(loc.radius,r);
    stage();poses.forEach(hand);espresso();
    return projection;
  }
  function paint(now=performance.now()){
    let w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(Math.max(devicePixelRatio||1,1.45),2.5,1810/w);
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    }
    gl.uniform2f(loc.goal,saucer[0],saucer[2]);
    gl.uniform1i(loc.stainCount,s.spills.length);
    if(s.spills.length)gl.uniform4fv(loc['stainMap[0]'],s.spills.flat());
    gl.uniform1f(loc.time,pouring()?fill*2.8:0);
    gl.uniform1f(loc.brewing,pouring()?1:0);
    const poses=arms.map(armPose),oc=[];
    for(let a of poses)oc.push(...a.palm,.064,...a.wrist,.047,...along(a.wrist,a.elbow,.45),.052);
    oc.push(b[0],b[1]-.048,b[2],.028,...saucer,.060,.149,.004,-.115,.038);
    gl.uniform4fv(loc['occ[0]'],oc);
    castShadows(poses);
    gl.clearColor(.485,.39,.29,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    const W=canvas.width,H=canvas.height,main=s.lens??-1;
    const parent=canvas.getBoundingClientRect(),sx=W/parent.width,sy=H/parent.height;
    const slots=lenses.map(el=>{
      const r=el.getBoundingClientRect();
      return {x:(r.left-parent.left)*sx,y:(parent.bottom-r.bottom)*sy,w:r.width*sx,h:r.height*sy,
              radius:parseFloat(getComputedStyle(el).borderRadius)*sx};
    });
    const sizes=cameraSizes(now);
    // Reproject each live wrist as its viewport grows. Render only three
    // views when idle, with no framebuffer copies or frozen camera frames.
    if(!zoom){
      [eye,view,fx,fy]=renderView(main,poses,0,0,W,H,0);
    }else{
      [eye,view,fx,fy]=sensor(main,poses,W,H);
      renderView(-1,poses,0,0,W,H,0);
      for(const i of [1-zoom.front,zoom.front]){
        const p=sizes[i],r=slots[i],q=1-p;
        if(p<=0)continue;
        renderView(i,poses,Math.round(r.x*q),Math.round(r.y*q),
          Math.round(r.w*q+W*p),Math.round(r.h*q+H*p),r.radius*q);
      }
    }
    lenses.forEach((el,i)=>{
      const r=slots[i],p=sizes[i],isEgo=p>.32;
      // Slide the return feed in from the top at its native scale.
      const k=isEgo?easeLens(clamp((p-.32)/.63,0,1)):1;
      if(p===0||isEgo&&k>0){
        renderView(isEgo?-1:i,poses,Math.round(r.x),Math.round(r.y+(H-r.y)*(1-k)),
          Math.round(r.w),Math.round(r.h),r.radius);
      }
      const opacity=isEgo?easeLens(clamp((k-.84)/.16,0,1)):1-easeLens(Math.min(1,p*8));
      const alpha=opacity===1?'':opacity.toFixed(3);
      if(el.style.opacity!==alpha)el.style.opacity=alpha;
      const label=isEgo?'Ego':caption[i];
      if(el.firstElementChild.textContent!==label){
        el.firstElementChild.textContent=label;
        el.querySelector('path').setAttribute('d',isEgo?restorePath:expandPath);
      }
      if(el.hasAttribute('data-return')!==(main===i)){
        el.toggleAttribute('data-return',main===i);
        el.setAttribute('aria-label',main===i?'Return to ego view':'Enlarge '+caption[i].toLowerCase()+' view');
      }
    });
    gl.disable(gl.SCISSOR_TEST);
  }
  const tabs=all('.tabs button'),baseButtons=all('.keys button'),action=$('.go'),toggle=$('.toggle'),pad=$('.xy'),mark=$('.mark');
  const angles=all('.angles input'),zControl=$('.z input'),closure=$('.grip input'),tilt=$('.tilt'),speed=$('.speed');
  const keys=new Set(),active=()=>s.arms[s.mode],owned=()=>s.owner>=0&&s.owner===s.mode;
  const resting=()=>!drop&&!tipped()&&s.owner<0&&dist(s.b,saucer)<.0115&&Math.abs(s.b[1]-.0602)<.0005;
  const canGrasp=()=>s.brewed&&s.mode>=0&&s.owner<0&&!drop&&s.handle===s.mode&&!tipped()&&!displaced();
  const ready=()=>canGrasp()&&hypot(...sub(active().p,s.b))<.008&&hypot(...sub(active().r,graspAngles()))<3&&active().g<.73;
  const above=()=>owned()&&dist(active().p,saucer)<.028;
  let anim=null,guard='',blockedTimer;
  let revision=0;
  function instant(){
    revision++;
    anim=gesture=finger=null;guard='';touchTime=0;
    pourStart=null;fill=s.brewed?clamp(s.fraction||0,0,1):0;
    drops=[];wet=false;ripple=[0,0];osc=[0,0];lastV=[0,0,0];noiseSeed=313;
    keys.clear();arms=copy(s.arms);viewBase=copy(s.base);
    b=s.owner<0?s.b.slice():arms[s.owner].p.slice();
    level=s.owner<0?[0,0,0]:arms[s.owner].r.slice();drop=servo=null;
    velocity=[0,0,0];lastMoved=-1e4;lastHandSpeed=[0,0,0];clearTimeout(blockedTimer);
    sync();wake();
  }
  function range(el,v,out){
    v=Math.round(v);
    if(el.valueAsNumber!==v)el.value=v;
    el.style.setProperty('--at',100*(v-Number(el.min))/(Number(el.max)-Number(el.min))+'%');
    if(out!==undefined)el.closest('label').querySelector('output').value=out;
  }
  function sync(){
    let body=s.mode<0,done=resting(),other=s.owner>=0&&!owned();
    tabs.forEach((t,i)=>t.setAttribute('aria-pressed',String(s.mode===i-1)));
    $('.arm').hidden=body;$('.bodyctrl').hidden=!body;
    for(const btn of baseButtons){
      if(btn.dataset.held==='yes'&&(!body||!keys.has(btn.dataset.key)))delete btn.dataset.held;
    }
    const description=guard||anim?.text||(tipped()?'Cup on its side':done?'Espresso served':owned()?'Holding the cup':'');
    canvas.setAttribute('aria-description',description+(s.spills.length?' Coffee spilled.':''));
    if(body){
      range(tilt,s.base.tilt,Math.round(s.base.tilt)+'°');
      range(speed,s.base.speed,(s.base.speed/100).toFixed(2)+' m/s');
    }else{
      const a=active(),actual=armPose(a,s.mode).palm,next=handGoal(s.mode);
      const [x,y]=padPoint(actual);
      pad.style.setProperty('--x',100*x+'%');pad.style.setProperty('--y',100*y+'%');
      mark.hidden=!next;
      let gap=Infinity;
      if(next){
        const target=armPose(next,s.mode).palm,[u,v]=padPoint(target);
        mark.style.left=100*u+'%';mark.style.top=100*v+'%';
        gap=dist(actual,target);
      }
      pad.toggleAttribute('data-near',gap<.055);
      pad.toggleAttribute('data-aligned',gap<.008);
      range(zControl,100*(a.p[1]-low)/(high-low));
      angles.forEach((el,i)=>range(el,a.r[i],Math.round(a.r[i])+'°'));
      range(closure,a.g*100,Math.round(a.g*100)+'%');
      const label=done||tipped()?'Play again':displaced()?'Reset cup':pouring()?'Brewing…':!s.brewed?'Brew espresso':other?'Switch arm':above()?'Serve cup':owned()?'To saucer':ready()?'Grasp & lift':'Reach cup';
      if(action.textContent!==label)action.textContent=label;
      action.disabled=pouring()||!!anim||!!drop||!!gesture;
      toggle.disabled=handsBusy()||!!gesture||!!anim&&(!owned()||a.g<.99);
      for(let el of [zControl,...angles,closure])el.disabled=!!anim||handsBusy();
      toggle.textContent=owned()?'Release':a.g>.5?'Open hand':'Close hand';
    }
  }
  function change(){sync();wake()}
  function reset(){s=fresh();instant()}
  function select(i){
    if(anim||handsBusy())return;
    gesture=null;
    stopServo();
    if(i>=0&&s.owner<0&&dist(s.b,spout)<.013&&!pouring()&&!s.brewed)s.handle=i;
    s.mode=i;keys.clear();change();
  }
  // The solver uses the centre of a grasp. The pad uses the rendered palm
  // in a fixed world frame shared by both hands, including rotated wrists.
  const padHalf=side+.105,padSpan=2*padHalf,padBack=(near+far-padSpan)/2;
  function padPoint(p){return [.5+p[0]/padSpan,(p[2]-padBack)/padSpan]}
  function padCommand(u,v,a,i){
    const offset=sub(armPose(a,i).palm,a.p);
    return [(u-.5)*padSpan-offset[0],a.p[1],padBack+v*padSpan-offset[2]];
  }
  function openGrasp(){return atPose(b,0,graspAngles())}
  function carryGoal(){return atPose([saucer[0],.126,saucer[2]],1)}
  // The diamond is a task waypoint in palm coordinates, independent of
  // pointer commands, contact limits and intermediate animation poses.
  function handGoal(i){
    if(i<0||i!==s.mode||resting()||tipped()||displaced())return null;
    if(s.owner>=0 && s.owner!==i)return null;
    // Keep the last stable goal while the cup settles after a push or release.
    const goal=owned()||handsBusy()?carryGoal():drop?atPose(drop.start,0,drop.startAngles):openGrasp();
    const [x,h,z]=goal.p;
    return Math.abs(x)<=side&&z>=far&&z<=near&&h>=low-.001&&h<=high?goal:null;
  }
  // Static collision volume from the visible triangle mesh, at a 3 mm pitch.
  const nx=309,ny=124,nz=213,pitch=.003,solid=new Uint8Array(nx*ny*nz);
  function cell(x,y,z){
    const i=Math.floor((x+.471)/pitch),j=Math.floor(y/pitch),k=Math.floor((z+.325)/pitch);
    return i<0||i>=nx||j<0||j>=ny||k<0||k>=nz?-1:i+nx*(j+ny*k);
  }
  function bakeTriangle(a,b,c){
    if(Math.max(a[1],b[1],c[1])<.0002||Math.min(a[1],b[1],c[1])>.304||Math.max(a[2],b[2],c[2])<-.30||Math.min(a[2],b[2],c[2])>.265||Math.min(a[0],b[0],c[0])>.42||Math.max(a[0],b[0],c[0])<-.44)return;
    const u=sub(b,a),v=sub(c,a),pieces=Math.ceil(Math.max(hypot(...u),hypot(...v),hypot(...sub(c,b)))/.0019)||1;
    const n=norm(cross(u,v));
    const code=1+16*Math.round(14*acos(clamp(n[1],-1,1))/PI)+(Math.round(8*atan2(n[2],n[0])/PI)+16)%16;
    for(let i=0;i<=pieces;i++){
      const ax=a[0]+u[0]*i/pieces,ay=a[1]+u[1]*i/pieces,az=a[2]+u[2]*i/pieces;
      for(let j=0;j<=pieces-i;j++){
        const k=cell(ax+v[0]*j/pieces,ay+v[1]*j/pieces,az+v[2]*j/pieces);
        if(k>=0)solid[k]=code;
      }
    }
  }
  function vertex(k){return [point[k*3]/1e4,point[k*3+1]/1e4,point[k*3+2]/1e4]}
  for(let i=0;i<faces.length;i+=3)bakeTriangle(vertex(faces[i]),vertex(faces[i+1]),vertex(faces[i+2]));
  // Finger articulation and offsets match the rendering transforms.
  function sampleHand(a,i,visit){
    const {mat,origin,t,wrist,elbow}=armPose(a,i),idx=Math.min(7,Math.floor(t)),f=t-idx;
    for(let j=0;j<parts.length;j++){
      const part=parts[j],u=part.poses[idx],v=part.poses[idx+1],p=part.points;
      let q=v.slice(3);
      if(q.reduce((x,k,d)=>x+k*u[d+3],0)<0)q=mul(q,-1);
      const m=mm(mat,mm(ry((j===9?.13:j===11?.175:0)*(t/8)**2),quat(along(u.slice(3),q,f))));
      const r=plus(origin,mv(mat,along(u.slice(0,3),v.slice(0,3),f)));
      for(let n=0;n<p.length;n+=3){
        let x=p[n],y=p[n+1],z=p[n+2];
        if(visit(r[0]+m[0]*x+m[3]*y+m[6]*z,r[1]+m[1]*x+m[4]*y+m[7]*z,r[2]+m[2]*x+m[5]*y+m[8]*z,j,n))return true;
      }
    }
    const axis=sub(elbow,wrist),m=frame(axis),len=hypot(...axis);
    for(let h=0;h<len;h+=.006){
      let k=h/len,x=wrist[0]+axis[0]*k,y=wrist[1]+axis[1]*k,z=wrist[2]+axis[2]*k;
      const r=h<.029?.0265:h<.063?.032:.034+.007*k;
      for(let j=0;j<24;j++){
        let u=cos(j*PI/12)*r,v=sin(j*PI/12)*r;
        if(visit(x+m[0]*u+m[6]*v,y+m[1]*u+m[7]*v,z+m[2]*u+m[8]*v))return true;
      }
    }
    return false;
  }
  // Narrow phase with a cached occupancy map of the other hand and sleeve.
  const cluster=new Uint8Array(128*64*128),occupied=[];
  let signature='',extent=[];
  function otherCell(x,y,z){
    const a=Math.floor(x*115)+64,d=Math.floor(y*115)+12,c=Math.floor(z*115)+53;
    return (a<1||a>126||d<1||d>62||c<1||c>126)?-1:a+(d<<7)+(c<<13);
  }
  function otherArm(i){
    const o=arms[1-i],key=[i,...o.p,...o.r,o.g].join(',');
    if(key===signature)return;
    signature=key;
    for(let j of occupied)cluster[j]=0;
    occupied.length=0;
    let x0=1,x1=-1,y0=1,y1=-1,z0=1,z1=-1;
    const saveCell=j=>{if(!cluster[j]){occupied.push(j);cluster[j]=1}};
    sampleHand(o,1-i,(x,y,z)=>{
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);z0=Math.min(z0,z);z1=Math.max(z1,z);
      const q=otherCell(x,y,z);if(q<0)return;
      saveCell(q);saveCell(q-1);saveCell(q+1);saveCell(q-128);saveCell(q+128);saveCell(q-8192);saveCell(q+8192);
    });
    extent=[x0-.018,x1+.018,y0-.018,y1+.018,z0-.018,z1+.018];
  }
  const nearOther=(x,y,z)=>x>=extent[0]&&x<=extent[1]&&y>=extent[2]&&y<=extent[3]&&z>=extent[4]&&z<=extent[5]&&cluster[otherCell(x,y,z)];
  const planes=Array.from({length:240},(_,i)=>{
    const t=(i%16)*PI/8,u=Math.floor(i/16)*PI/14;
    return [cos(t)*sin(u),cos(u),sin(t)*sin(u)];
  });
  const touch=(reason,n)=>{contact=n;return reason};
  function obstacle(x,y,z,i,foot=false){
    if(y<-.00001)return touch('Counter',Y);
    const k=solid[cell(x,y,z)];
    if(k&&!foot)return touch('Surface',planes[k-1]);
    if(nearOther(x,y,z))return touch('Other arm',norm(sub([x,y,z],arms[1-i].p)));
    return '';
  }
  const shell=[];
  for(let j=0;j<=12;j++){
    const h=.068*j/12,r=j===0?.023:j===1?.027:.03+.004*j/12;
    for(let k=0;k<34;k++)shell.push(r*cos(PI*k/17),h-gripH,r*sin(PI*k/17));
  }
  for(let j=0;j<=24;j++){
    const t=(j/24-.5)*3.88;
    for(let k=0;k<6;k++){
      const a=k*PI/3,d=.0047*cos(a);
      shell.push(.035+(.02+d)*cos(t),.035+(.017+d)*sin(t)-gripH,.0047*sin(a));
    }
  }
  const bodyEnd=13*34*3;
  function cupHit(p,rot,i){
    const h=seat(p)-gripH;
    if(p[1]-gripH<h-.00002&&rot[4]>.99999)return touch('Support',Y);
    const handleSign=s.handle===0?1:-1;
    for(let j=0;j<shell.length;j+=3){
      const u=shell[j]*(j<bodyEnd?1:handleSign),v=shell[j+1],w=shell[j+2];
      const x=p[0]+rot[0]*u+rot[3]*v+rot[6]*w,y=p[1]+rot[1]*u+rot[4]*v+rot[7]*w,z=p[2]+rot[2]*u+rot[5]*v+rot[8]*w;
      const foot=j<102&&h>0&&y>=h-.00002&&y<h+.004;
      const hit=obstacle(x,y,z,i,foot);
      if(hit)return hit;
    }
    return '';
  }
  function conflict(a,i,carrying,cup,manual=false,cupOnly=false){
    if(!cupOnly)otherArm(i);
    contact=finger=null;
    const calibrated=!drop&&s.handle===i&&hypot(...sub(a.p,cup))<.00015&&hypot(...sub(a.r,graspAngles()))<.1;
    let reason='',checkCup=!carrying&&(manual||!calibrated);
    const cx=cup[0],cy=cup[1]-gripH,cz=cup[2];
    const rot=checkCup?cupAxis():up,tilted=rot[4]<.99999||Math.abs(rot[2])>.001;
    const hit=sampleHand(a,i,(x,y,z,j,id)=>{
      if(!cupOnly){
        if(y<.0012){reason=touch('Counter',Y);return true}
        if((reason=obstacle(x,y,z,i)))return true;
      }
      if(!checkCup)return false;
      let l=y-cy,dx=x-cx,dz=z-cz;
      if(tilted){
        if(Math.abs(dx)>.084||Math.abs(dz)>.084||Math.abs(l-gripH)>.084)return false;
        const dy=l-gripH;
        l=gripH+dx*rot[3]+dy*rot[4]+dz*rot[5];
        const u=dx*rot[0]+dy*rot[1]+dz*rot[2];
        dz=dx*rot[6]+dy*rot[7]+dz*rot[8];dx=u;
      }
      if(l<-.001||l>.07||Math.abs(dz)>.035)return false;
      if(manual){
        const d=dx*dx+dz*dz;
        if(d<.035*.035){
          const u=Math.sqrt(d),gap=cupRadius(l)+.00085-u;
          if(gap>0){
            let depth=gap,axis=[dx/(u||1),0,dz/(u||1)];
            if(.06955-l<depth){depth=.06955-l;axis=Y}
            if(l+.00055<depth){depth=l+.00055;axis=[0,-1,0]}
            if(depth>0&&(!finger||depth>finger.depth))finger={point:[x,y,z],n:mv(rot,axis),depth,j,id};
          }
        }
        const sign=s.handle===0?1:-1,tx=sign*dx-.035,ty=l-.035;
        if(tx>-.009&&Math.abs(dz)<.0055&&Math.abs(ty)<.023){
          const theta=clamp(atan2(ty/.017,tx/.020),-1.94,1.94);
          const n=[sign*(tx-.020*cos(theta)),ty-.017*sin(theta),dz],depth=.0052-hypot(...n);
          if(depth>0&&(!finger||depth>finger.depth))finger={point:[x,y,z],n:mv(rot,norm(n)),depth,j,id};
        }
        return false;
      }
      const r=l<.008?.026:l<.022?.0305:l<.045?.032:.0341;
      if(dx*dx+dz*dz<(r+.0008)**2||((s.handle===1?-dx:dx)>.029&&(s.handle===1?-dx:dx)<.061&&Math.abs(dz)<.006&&l>.011&&l<.059)){
        reason=touch('Cup',mv(rot,l>.068?Y:norm([dx,0,dz])));return true
      }
      return false;
    });
    if(hit)return reason;
    if(manual&&finger)return touch('Cup',finger.n);
    return carrying?cupHit(a.p,twist(a.r),i):'';
  }
  const blendArm=(a,d,f)=>({p:along(a.p,d.p,f),r:along(a.r,d.r,f),g:a.g+(d.g-a.g)*f});
  function updateArm(i,to){
    arms[i]=copy(to);s.arms[i]=copy(to);
    if(s.owner===i){b=to.p.slice();level=to.r.slice();s.b=b.slice()}
  }
  function notice(msg){
    guard=msg;clearTimeout(blockedTimer);blockedTimer=setTimeout(()=>{guard='';sync()},1350);sync();
  }
  // Damped end-effector servo in SI units. Split motion by swept distance,
  // not by the pointer event frequency. Contact removes the normal velocity.
  const cost=(a,q)=>hypot(...sub(a.p,q.p))+.0035*hypot(...sub(a.r,q.r))+.106*Math.abs(a.g-q.g);
  const capVec=(d,m)=>mul(d,Math.min(1,m/Math.max(1e-9,hypot(...d))));
  const tangent=(d,n)=>n?sub(d,mul(n,dot(d,n))):d;
  function stopServo(){servo=null;velocity=[0,0,0]}
  function attempt(to,rate){
    if(anim||handsBusy()||s.mode<0)return;
    if(owned())to.g=1;
    guard='';
    servo={to,i:s.mode,stall:0,age:0,best:Infinity,idle:0,rate};
    wake();
  }
  function position(p,aid=false,angles=null){
    if(anim||handsBusy()||s.mode<0)return;
    gesture=null;
    const a=copy(servo?.to||active());
    a.p=[clamp(p[0],-side,side),clamp(p[1],low,high),clamp(p[2],far,near)];
    if(angles)a.r=angles;
    if(aid&&!drop&&!owned()&&s.owner<0&&s.brewed&&dist(a.p,b)<.022&&a.g<.3){reach();return}
    attempt(a);
  }
  function limitPose(q,holding){
    if(!holding)return q;
    const p=q.p,r=twist(q.r);
    // A tilted foot touches first on its lower edge.
    const foot=seat(p)+gripH*(r[4]-1)+.023*hypot(r[1],r[7]);
    p[1]=Math.max(p[1],foot);
    return q;
  }
  // The gesture commands the robot only. Displacement, rotation and spills
  // all come from the same contact solver as keyboard and pad motion.
  function sweep(i,strong=true){
    if(anim||drop||gesture||s.owner>=0||pouring()||tipped()||i<0)return;
    const sign=i?1:-1,base=b[1]-gripH;
    const tray=dist(b,spout)<.052;
    const y=base+(tray?.0723:.093),z=clamp(b[2]+(tray&&strong?.040:.049),far,near);
    const lead=atPose([clamp(b[0]+sign*.09,-side,side),y,z]);
    const end=atPose([clamp(b[0]-sign*(strong?(tray?.070:.097):.014),-side,side),y,z]);
    const path=[];
    const home=blank(sign);
    if(cost(arms[i],home)>.008&&dist(arms[i].p,b)<.065)path.push([home,.48]);
    path.push([lead,.54],[end,strong?(tray?.71:1.06):.15]);
    if(strong)path.push([home,.51]);
    stopServo();keys.clear();guard='';s.mode=i;
    gesture=path;
    nextStroke();sync();wake();
  }
  function nextStroke(){
    if(!gesture?.length){gesture=null;return false}
    const [pose,rate]=gesture.shift();
    attempt(pose,rate);
    return true;
  }
  function drive(dt){
    if(anim||s.owner>=0||handsBusy()||!servo&&!drop){
      touchTime=0;
      return driveStep(dt);
    }
    // Integrate both sides of a fingertip contact on the same fixed clock.
    // A slow render frame must not give the cup extra time to escape.
    const quantum=1/120;
    touchTime+=dt;
    while(touchTime+1e-10>=quantum){
      touchTime-=quantum;
      if(servo)driveStep(quantum);
      if(drop?.pushed){
        otherArm(drop.i);
        const remain=quantum-(drop.advanced||0);
        drop.advanced=0;
        if(remain>1e-7)simulate(drop,remain);
      }
      if(drop?.pushed)preventReentry(drop);
      if(!servo&&!drop){touchTime=0;break}
    }
    return !!servo||!!drop;
  }
  function servoGoal(v,init){
    const holding=s.owner===v.i,target=limitPose(copy(v.to),holding),a=init.p;
    // The index finger travels directly beneath the nozzle as the cup exits.
    // Guide the first few centimetres out of this slot before translating.
    if(holding&&Math.abs(a[0]-spout[0])<.020&&a[2]<-.058&&a[1]<.11){
      if(dist(target.p,spout)>.041||target.p[1]>.102){
        target.p=[spout[0],.095,-.042];target.r=[0,0,0];
      }else target.p[1]=Math.min(.099,target.p[1]);
    }
    return target;
  }
  function driveStep(dt){
    if(!servo||anim||handsBusy())return false;
    const v=servo,i=v.i,holding=s.owner===i;
    if(i!==s.mode){stopServo();return false}
    const init=arms[i],a=init.p,target=servoGoal(v,init);
    v.age+=dt;
    const steps=Math.ceil(dt*120),h=dt/steps;
    let q=init,reason='',contacts=0;
    for(let j=0;j<steps;j++){
      const dp=sub(target.p,q.p),omega=holding?36:44;
      const command=capVec(mul(dp,omega),v.rate||(holding?.49:.91));
      velocity=along(velocity,command,1-Math.exp(-h*omega*1.8));
      let dp1=mul(velocity,h);
      if(hypot(...dp)<.00028||dot(dp1,dp)>dot(dp,dp)){dp1=dp;velocity=[0,0,0]}
      let desired={p:plus(q.p,dp1),r:plus(q.r,capVec(sub(target.r,q.r),h*200)),g:clamp(target.g,q.g-h*3.4,q.g+h*3.4)};
      desired=limitPose(desired,holding);
      const n=Math.max(1,Math.ceil(cost(q,desired)/.00225));
      const start=q;
      for(let k=1;k<=n;k++){
        const candidate=blendArm(start,desired,k/n);
        const free=s.owner<0;
        const hit=conflict(candidate,i,holding,b,free);
        if(!hit){
          q=candidate;
          if(drop?.pushed)integrateTouch(h/n);
          continue;
        }
        if(free&&hit==='Cup'&&finger){
          const f=finger;
          const progress=pushCup(i,q,candidate,f,h/n);
          if(progress){q=candidate;continue}
        }
        reason=hit;contacts++;
        const delta=sub(candidate.p,q.p),normal=contact;
        const slip=tangent(delta,normal),partials=[];
        if(hypot(...slip)>.000025&&dot(slip,dp)>0)partials.push(slip);
        for(let l=0;l<3;l++){
          if(Math.abs(delta[l])<.00001)continue;
          const part=[0,0,0];part[l]=delta[l];partials.push(part);
        }
        // Handle voxel edges, corners and a moving tangential target.
        partials.sort((u,w)=>dot(w,dp)-dot(u,dp));
        let advanced=false;
        for(const part of partials){
          const test=limitPose({...q,p:plus(q.p,part)},holding);
          if(!conflict(test,i,holding,b)&&cost(q,test)>.000005){
            q=test;advanced=true;break
          }
        }
        if(!advanced&&hypot(...sub(candidate.r,q.r))>.001){
          const test={...q,r:candidate.r};
          if(!conflict(test,i,holding,b)){q=test;advanced=true}
        }
        if(!advanced){
          let lo=0,hi=1;
          for(let l=0;l<3;l++){
            let t=(lo+hi)/2;
            if(conflict(blendArm(q,candidate,t),i,holding,b))hi=t;else lo=t;
          }
          if(lo>0)q=blendArm(q,candidate,lo);
        }
        velocity=mul(tangent(velocity,normal),.86);
        break;
      }
      if(contacts>=2||cost(q,target)<.000002)break;
    }
    const shift=cost(q,init);
    if(shift>0){
      lastHandSpeed=capVec(mul(sub(q.p,a),1/Math.max(.003,dt)),.52);
      lastMoved=performance.now();
      updateArm(i,q);
    }
    v.stall=shift<.00006?v.stall+1:0;
    const err=cost(q,v.to);
    if(err<v.best-.00008){v.best=err;v.idle=0}else v.idle+=dt;
    if(err<.000008||v.stall>=2||v.idle>.14||v.age>1.75||cost(q,target)<.000008&&cost(target,v.to)>.000008&&dist(q.p,spout)<.041){
      stopServo();lastHandSpeed=[0,0,0];
      if(gesture&&nextStroke()){sync();return true}
      change();
      if(reason&&reason!=='Cup'&&v.stall>=2&&!drop)notice(reason==='Other arm'?'Arms in contact':reason==='Surface'?'Surface contact':'Supported');
      return false;
    }
    sync();return true;
  }
  // Each waypoint completes before the next begins, even on a slow device.
  const atPose=(p,g=0,r=[0,0,0])=>({p:p.slice(),g,r:r.slice()});
  function run(text,sequence){
    if(anim||drop||s.mode<0||!sequence.length)return;
    stopServo();gesture=null;guard='';keys.clear();
    anim={text,sequence,index:0,t:0,start:null,i:s.mode};
    sync();wake();
  }
  function safeSegment(from,to,i,holding,step=.00225){
    const n=Math.max(1,Math.ceil(cost(from,to)/step));
    for(let k=1;k<=n;k++)if(conflict(blendArm(from,to,k/n),i,holding,b))return false;
    return true;
  }
  const parked=i=>atPose([i?.210:-.201,.145,.107]);
  function clearArm(sequence,i){
    if(s.owner===i)return;
    const o=arms[i],out=parked(i);
    if(cost(o,out)<.003)return;
    const close=dist(o.p,b)<.035;
    if(close&&o.g>.001)sequence.push({arm:i,a:atPose(o.p),d:.26});
    if(close||dist(o.p,spout)<.07)sequence.push({arm:i,a:blank(i?1:-1),d:.38});
    sequence.push({arm:i,a:out,d:clamp(cost(o,out)/.51,.22,.62)});
  }
  function bypass(v,st,i,hit){
    if(st.rerouted)return false;
    const start=arms[i],to=st.a,carry=s.owner===i;
    if(hit==='Other arm'&&s.owner!==1-i){
      const seq=[];clearArm(seq,1-i);
      if(seq.length){
        st.rerouted=true;v.sequence.splice(v.index,0,...seq);
        v.t=0;v.start=null;return true;
      }
    }
    const g=carry?1:0,h=carry?.15:.149;
    const p=start.p,d=to.p;
    const lift=atPose([p[0],h,p[2]],g),front=atPose([p[0],h,Math.max(p[2],-.042)],g);
    const mid=atPose([.02,h,-.042],g),over=atPose([d[0],h,d[2]],g);
    const back=atPose([p[0],p[1],Math.max(p[2],-.042)],g);
    const routes=carry?[[front,mid],[back,front,mid],[lift,front,mid,over],[lift,over],[over],[front],[mid]]:[[lift,over],[lift,blank(i?1:-1)],[front,mid,blank(i?1:-1)],[parked(i),blank(i?1:-1)],[over],[blank(i?1:-1)]];
    for(const path of routes){
      let a=start,valid=true;
      const route=[];
      for(const q of [...path,to]){
        if(!safeSegment(a,q,i,carry,.006)){valid=false;break}
        if(q!==to&&cost(a,q)>.00001)route.push({a:q,arm:i,d:clamp(cost(a,q)/.4,.13,.55),rerouted:true});
        a=q;
      }
      if(!valid||!route.length)continue;
      st.rerouted=true;
      v.sequence.splice(v.index,0,...route);v.t=0;v.start=null;
      return true;
    }
    return false;
  }
  function advance(dt){
    if(drop)return;
    const v=anim,st=v.sequence[v.index],i=st.arm??v.i;
    if(!v.start)v.start=copy(arms[i]);
    v.t=Math.min(1,v.t+dt/st.d);
    const q=blendArm(v.start,st.a,v.t*v.t*(3-2*v.t));
    const prev=arms[i],count=Math.max(1,Math.ceil(cost(q,prev)/.00225));
    for(let step=1;step<=count;step++){
      const candidate=blendArm(prev,q,step/count),hit=conflict(candidate,i,s.owner===i,b);
      if(hit){
        if(bypass(v,st,i,hit))return;
        if(st.optional){v.t=1;break}
        anim=null;change();notice(hit==='Other arm'?'Separate the hands':'Contact · adjust position');return;
      }
      updateArm(i,candidate);
    }
    if(s.owner===i){
      lastHandSpeed=capVec(mul(sub(arms[i].p,prev.p),1/Math.max(dt,.003)),.52);
      lastMoved=performance.now();
    }
    if(v.t>=1){
      if(st.attach){s.owner=i;b=q.p.slice();s.b=b.slice();level=q.r.slice();lastMoved=-1e4}
      if(st.detach){
        detach(i,st.speed);
      }
      v.index++;v.t=0;v.start=null;
      if(v.index>=v.sequence.length){anim=null;lastHandSpeed=[0,0,0];change();return}
    }
    sync();
  }
  function reach(){
    if(anim||drop||s.mode<0||s.owner>=0||!s.brewed||tipped()||displaced())return;
    const i=s.mode,sequence=[];
    if(ready())return;
    if(s.handle!==i)s.handle=i;
    const o=arms[1-i];
    if(dist(o.p,b)<.135||dist(o.p,saucer)<.128&&dist(o.p,blank(i?-1:1).p)>.018)clearArm(sequence,1-i);
    const start=arms[i],home=blank(i?1:-1);
    if(start.g>.001)sequence.push({a:atPose(start.p,0,start.r),d:.24});
    if(dist(b,spout)<.03){
      if(cost(start,home)>.025)sequence.push({a:home,d:.39});
    }else{
      sequence.push({a:atPose([b[0],.146,b[2]]),d:.43});
    }
    sequence.push({a:openGrasp(),d:dist(b,spout)<.03?.62:.4});
    run('Reaching for cup',sequence);
  }
  function grip(g,lift=false){
    if(handsBusy()||s.mode<0)return;
    if(owned()){
      if(g<.48)release();
      else sync();
      return;
    }
    if(anim)return;
    if(ready()||canGrasp()&&hypot(...sub(active().p,b))<.001&&hypot(...sub(active().r,graspAngles()))<3){
      const r=graspAngles();
      if(g<.72){attempt(atPose(b,g,r));return}
      const seq=[];
      if(hypot(...sub(active().p,b))>.0001||hypot(...sub(active().r,r))>.09)seq.push({a:openGrasp(),d:.16});
      seq.push({a:atPose(b,1,r),d:.43,attach:true});
      if(lift&&dist(b,spout)<.04)seq.push({a:atPose([spout[0],.094,spout[2]],1),d:.10},{a:atPose([spout[0],.094,-.043],1),d:.35},{a:atPose([spout[0],.13,-.043],1),d:.19});
      else if(lift)seq.push({a:atPose([b[0],.13,b[2]],1),d:.34});
      const reserve=1-s.mode;
      if(cost(arms[reserve],parked(reserve))>.006)clearArm(seq,reserve);
      if(lift&&dist(b,spout)<.04)seq.push({a:atPose([-.099,.13,.012],1),d:.22});
      run('Closing fingers',seq);
    }else attempt({...copy(active()),g});
  }
  function transfer(){
    if(!owned()||anim||drop)return;
    const seq=[];
    if(s.mode===0&&cost(arms[1],parked(1))>.005)clearArm(seq,1);
    if(dist(b,spout)<.075&&b[1]<.110){
      seq.push({a:atPose([b[0],.094,b[2]],1),d:.16},{a:atPose([b[0],.094,-.043],1),d:.32});
    }else if(b[2]<-.043){
      seq.push({a:atPose([b[0],.15,-.043],1),d:.35},{a:atPose([.02,.15,-.043],1),d:.35});
    }else if(b[1]<.12||hypot(...level)>.01)seq.push({a:atPose([b[0],.13,b[2]],1),d:.24});
    seq.push({a:carryGoal(),d:clamp(dist(b,saucer)/.33,.24,.74)});
    run('Moving to saucer',seq);
  }
  // Contact dynamics in world coordinates (metres, kg, seconds).
  // The dry porcelain and the remaining espresso share a centre of mass.
  function desk(x,z){
    const d=hypot(x-.082,z-.032),r=hypot(x+.0755,z+.13);
    if(r<.054)return .0367;
    if(r<.059)return .033;
    if(d<.035)return .0072;
    if(d<.05)return .0072+(d-.035)*.068;
    if(d<.074)return .00822+(d-.05)*.31;
    return d<.076?.0158:0;
  }
  function groundNormal(x,z){
    const d=hypot(x-.082,z-.032);
    if(d<.035||d>.074)return Y;
    const u=d<.05?.068:.31;
    return norm([-u*(x-.082)/d,1,-u*(z-.032)/d]);
  }
  const random=()=>((noiseSeed=(Math.imul(noiseSeed,1664525)+1013904223)>>>0)/4294967296);
  function stain(x,z,size){
    let q=s.spills.find(p=>hypot(p[0]-x,p[1]-z)<.010);
    if(q){q[2]=Math.min(.065,sqrt(q[2]*q[2]+size*size));return}
    if(s.spills.length>=16){
      q=s.spills.reduce((a,p)=>a[2]<p[2]?a:p);
      if(q[2]>=size)return;
      s.spills.splice(s.spills.indexOf(q),1);
    }
    s.spills.push([x,z,size,desk(x,z)]);
  }
  function splash(amount,force,v){
    if(fill<.00001||amount<.00001)return;
    amount=Math.min(fill,amount);fill-=amount;s.fraction=fill;
    const R=cupAxis(),rim=plus(b,mv(R,[0,.0157,0]));
    const axis=[R[3],R[4],R[5]],angle=atan2(axis[2]+.25*v[2],axis[0]+.25*v[0]);
    const n=Math.max(2,Math.min(19,Math.ceil(amount*65)));
    for(let j=0;j<n;j++){
      const sheet=j<Math.ceil(n*.48);
      const t=angle+(random()-.5)*(sheet?.99:R[4]>.965?6.283:1.8)+(sheet&&R[4]>.965?1.78:0);
      const d=[cos(t),0,sin(t)],out=norm(tangent(d,axis)),p=plus(rim,mul(out,.0305));
      const speed=(sheet?.10+.115*random():.13+.44*random())*force;
      const w=plus(mul(v,.33),[speed*d[0],(.12+.43*random())*force,speed*d[2]]);
      const size=(sheet?1.3+random()*.9:.18+random()*.72)*sqrt(amount/n)*.121;
      if(drops.length<65)drops.push({p,v:w,r:size,age:0});
    }
    wet=true;
  }
  function fluid(dt){
    let alive=false;
    if(!pouring()&&s.brewed){
      const speed=servo&&owned()?lastHandSpeed:[0,0,0];
      for(let j=0;j<2;j++){
        const k=j*2;
        osc[j]-=clamp(speed[k]-lastV[k],-.32,.32)*2.4;
        osc[j]+=(-340*ripple[j]-6.8*osc[j])*dt;
        ripple[j]=clamp(ripple[j]+osc[j]*dt,-.122,.122);
        if(Math.abs(ripple[j])+.04*Math.abs(osc[j])>.0005)alive=true;
        else ripple[j]=osc[j]=0;
      }
      lastV=speed.slice();
      const R=cupAxis(),u=clamp(R[4],-1,1),slope=sqrt(Math.max(0,1-u*u))/Math.max(.24,u);
      const capacity=clamp((.067-.011-.029*slope)/.047,0,1);
      if(fill>capacity+.0001){
        splash(Math.min(fill-capacity,dt*(u<.65?3.9:1.15)),.53,drop?.v||speed);
        alive=true;
      }
    }
    if(drops.length){
      drops=drops.filter(t=>{
        t.age+=dt;t.v[1]-=9.81*dt;
        t.p=plus(t.p,mul(t.v,dt));
        if(t.p[1]>desk(t.p[0],t.p[2])&&t.age<.75)return true;
        stain(t.p[0],t.p[2],t.r);return false;
      });
      alive=true;
    }
    if(wet&&!drop&&!drops.length&&!anim&&!servo){wet=false;change()}
    return alive;
  }
  function detach(i,speed=[0,0,0]){
    s.orient=twist(level);
    level=[0,0,0];s.owner=-1;s.b=b.slice();
    activateCup(i,speed);
  }
  function activateCup(i,speed){
    const weight=.139+.078*fill,offset=[0,-.021,0];
    const points=[];
    for(let j=0;j<=32;j++){
      const t=(j/32-.5)*3.88;
      for(let k=0;k<16;k++){
        const a=k*PI/8,d=.0047*cos(a);
        points.push([(s.handle===0?1:-1)*(.035+(.02+d)*cos(t)),.035+(.017+d)*sin(t)-gripH-offset[1],.0047*sin(a)]);
      }
    }
    // Sample the exact rolled lip and foot in addition to the grip proxy.
    for(let j=0;j<64;j++){
      const t=j*PI/32;
      for(let [r,h] of [[.034,.067],[.0328,.0687],[.023,.0004],[.021,0],[.028,.009],[.030,.018],[.031,.028],[.032,.043]])
        points.push([r*cos(t),h-gripH-offset[1],r*sin(t)]);
    }
    drop={start:b.slice(),startAngles:graspAngles(),v:speed.slice(),w:[0,0,0],i,age:0,offset,weight,points,quiet:0,peak:0};
    drop.c=plus(b,mv(s.orient,offset));
    wake();
  }
  // Follow the same CAD vertex through the last two poses. The hand has
  // prescribed motion, so it can deliver an impulse without a grasp joint.
  function vertexBefore(a,i,f){
    if(f.j===undefined)return null;
    const {mat,origin,t}=armPose(a,i),part=parts[f.j],j=Math.min(7,Math.floor(t));
    const u=part.poses[j],v=part.poses[j+1],k=t-j;
    let q=v.slice(3);
    if(q.reduce((x,w,d)=>x+w*u[d+3],0)<0)q=mul(q,-1);
    const R=mm(ry((f.j===9?.13:f.j===11?.175:0)*(t/8)**2),quat(along(u.slice(3),q,k)));
    const p=mv(R,part.points.subarray(f.id,f.id+3));
    return plus(origin,mv(mat,plus(along(u.slice(0,3),v.slice(0,3),k),p)));
  }
  function integrateTouch(h){
    const body=drop;
    if(!body?.pushed)return;
    body.advanced=(body.advanced||0)+h;
    simulate(body,h);
  }
  function pushCup(i,from,to,f,h){
    const translating=from.g===to.g&&from.r.every((x,j)=>x===to.r[j]);
    const was=translating?null:vertexBefore(from,i,f);
    const vhand=capVec(mul(was?sub(f.point,was):sub(to.p,from.p),1/h),1.6);
    const n=mul(f.n,-1),incoming=dot(vhand,n);
    if(!drop){
      if(incoming<.001)return f.depth<.00025;
      activateCup(i,[0,0,0]);drop.pushed=true;
    }
    const body=drop;
    body.i=i;
    const r=sub(f.point,body.c);
    const relative=sub(vhand,plus(body.v,cross(body.w,r)));
    const closing=dot(relative,n),mass=body.weight,I=mass*.000858;
    const invEff=d=>1/mass+dot(cross(r,d),cross(r,d))/I;
    const impulseSpeed=closing+.095*Math.max(0,closing)+Math.min(.18,.19*Math.max(0,f.depth-.0006)/h);
    if(impulseSpeed>.0001&&incoming>-.001){
      const jn=Math.min(.26,impulseSpeed/invEff(n));
      const slip=tangent(relative,n),t=norm(slip);
      const jt=Math.min(.32*jn,hypot(...slip)/invEff(t));
      const J=plus(mul(n,jn),mul(t,jt));
      body.v=capVec(plus(body.v,mul(J,1/mass)),1.8);
      body.w=capVec(plus(body.w,mul(cross(r,J),1/I)),33);
      body.quiet=0;body.age=0;
      osc[0]-=J[0]*13;osc[1]-=J[2]*13;
    }
    integrateTouch(h);
    // Accept a step only if the cup actually cleared the moving fingertip.
    // A thin two-sided shell can be crossed even by a small allowed depth.
    if(!drop)return false;
    conflict(to,i,false,b,true,true);
    return !finger||finger.depth<=.00025;
  }
  // Rocking can bring a cup back to a stationary hand. Resolve the relative
  // velocity at that contact using the same inertia as the initial push.
  function preventReentry(body){
    const i=body.i,arm=arms[i];
    if(dist(arm.p,b)>.225)return;
    for(let iter=0;iter<3;iter++){
      conflict(arm,i,false,b,true,true);
      if(!finger||finger.depth<=.00025)break;
      const n=mul(finger.n,-1),r=sub(finger.point,body.c),lever=cross(r,n);
      const inertia=.000858,den=1+dot(lever,lever)/inertia;
      const vn=dot(body.v,n)+dot(body.w,lever);
      if(vn<0){
        body.v=plus(body.v,mul(n,-vn/den));
        body.w=plus(body.w,mul(lever,-vn/(den*inertia)));
      }
      const correction=Math.min(.003,finger.depth-.00015)/den;
      body.c=plus(body.c,mul(n,correction));
      s.orient=mm(quat([...mul(lever,.5*correction/inertia),1]),s.orient);
      contacts(body,false);
      b=sub(body.c,mv(s.orient,body.offset));s.b=b.slice();
    }
  }
  function release(){
    if(!owned()||drop||active().g<.99)return;
    anim=null;
    const i=s.mode,speed=performance.now()-lastMoved<135?lastHandSpeed.slice():[0,0,0];
    stopServo();keys.clear();guard='';
    detach(i,speed);drop.open=true;
    sync();
  }
  function contacts(body,integrate){
    const R=s.orient,c=body.c;
    let deepest=-1,point=null,n=Y;
    for(const p of body.points){
      const x=R[0]*p[0]+R[3]*p[1]+R[6]*p[2],y=R[1]*p[0]+R[4]*p[1]+R[7]*p[2],z=R[2]*p[0]+R[5]*p[1]+R[8]*p[2];
      const u=c[0]+x,h=c[1]+y,w=c[2]+z;
      const floor=desk(u,w),depth=floor-h;
      if(depth>deepest){deepest=depth;point=[x,y,z];n=groundNormal(u,w)}
      if(!integrate||h<floor+.0031)continue;
      const code=solid[cell(u,h,w)];
      if(code||nearOther(u,h,w)){
        let f=code?planes[code-1]:norm(sub([u,h,w],arms[1-body.i].p));
        if(x*f[0]+y*f[1]+z*f[2]>0)f=mul(f,-1);
        if(deepest<.00035){n=f;point=[x,y,z];deepest=.00035}
      }
    }
    if(deepest<0)return false;
    body.c=plus(c,mul(n,Math.min(.004,deepest+.000003)));
    if(!integrate)return true;
    // Centre the impulse for a flat, fully supported foot.
    const ds=dist(c,saucer),dt=dist(c,spout);
    const flat=R[4]>.9998&&(ds<.011||ds>.1)&&(dt<.029||dt>.083)&&n[1]>.999;
    if(flat)point=[0,-.032,0];
    const v=plus(body.v,cross(body.w,point)),vn=dot(v,n);
    if(vn>=0)return true;
    const mass=body.weight,I=mass*.000858;
    const apply=(imp)=>{
      body.v=plus(body.v,mul(imp,1/mass));
      body.w=capVec(plus(body.w,mul(cross(point,imp),1/I)),28);
    };
    const effective=d=>1/(1/mass+hypot(...cross(point,d))**2/I);
    const normalImpulse=-(1+(vn<-.32?.092:0))*vn*effective(n);
    apply(mul(n,normalImpulse));
    const slide=tangent(plus(body.v,cross(body.w,point)),n);
    const direction=norm(slide);
    apply(mul(direction,-Math.min(.47*normalImpulse,hypot(...slide)*effective(direction))));
    if(-vn>.59&&-vn>body.peak+.1){
      body.peak=-vn;
      splash(Math.min(.72,(-vn-.54)*.32),Math.min(1.65,-vn),body.v);
      osc[0]+=.72;osc[1]-=1.1;
    }
    return true;
  }
  function fall(dt){
    if(!drop)return false;
    const body=drop,i=body.i;
    if(body.pushed){sync();return true}
    if(body.open&&arms[i].g>0){
      const from=arms[i],to={...from,g:Math.max(0,from.g-dt*11)};
      const n=Math.ceil(cost(from,to)/.00225);
      for(let j=1;j<=n;j++){
        const part=blendArm(from,to,j/n);
        if(conflict(part,i,true,b)&&conflict(part,i,false,b))break;
        updateArm(i,part);
      }
    }
    otherArm(i);
    simulate(body,dt);
    sync();return !!drop;
  }
  function simulate(body,dt){
    let left=dt;
    while(left>1e-7){
      const h=Math.min(left,1/300,.00145/(hypot(...body.v)+.075*hypot(...body.w)+.05));
      left-=h;body.age+=h;
      body.v[1]-=9.81*h;
      body.c=plus(body.c,mul(body.v,h));
      const rot=quat([...mul(body.w,h/2),1]);
      s.orient=mm(rot,s.orient);
      const hit=contacts(body,true);
      if(hit){
        body.w=mul(body.w,Math.exp(-h*7.6));
        body.v=mul(body.v,Math.exp(-h*1.8));
        if(hypot(...body.v)+.025*hypot(...body.w)<.066)body.quiet+=h;
        else body.quiet=0;
      }
      b=sub(body.c,mv(s.orient,body.offset));s.b=b.slice();
      if(pouring()&&(dist(b,spout)>.017||s.orient[4]<.95)){
        pourStart=null;s.brewed=fill>.0001;s.fraction=fill;
      }
      if(body.age>.095&&hit&&(body.quiet>.062||body.age>2.5)){
        if(s.orient[4]>.997){
          s.orient=up.slice();
          if(dist(b,saucer)<.011||dist(b,saucer)>.109&&dist(b,spout)>.092||dist(b,spout)<.028){
            const y=seat(b);
            if(Math.abs(b[1]-y)<.004)b[1]=y;
          }
        }
        if(s.orient[4]<.79)splash(fill,.86,body.v);
        if(body.pushed){
          body.c=plus(b,mv(s.orient,body.offset));
          preventReentry(body);
        }
        s.b=b.slice();drop=null;change();return false;
      }
    }
  }
  function place(free=false){
    if(anim||drop||!owned())return;
    const i=s.mode,done=above()||!free||dist(b,saucer)<.052;
    const seq=[];
    let spot=done?[saucer[0],.0602,saucer[2]]:b.slice();
    const onTray=!done&&dist(b,spout)<.040;
    if(onTray)spot=spout.slice();
    else if(!done){
      // Choose the closest flat patch if the outer foot would straddle a lip.
      for(let k=0;k<3;k++){
        for(const [p,gap] of [[saucer,.103],[spout,.091]]){
          const d=dist(spot,p);
          if(d<gap){spot[0]=p[0]+(spot[0]-p[0])*gap/d;spot[2]=p[2]+(spot[2]-p[2])*gap/d}
        }
        spot[0]=clamp(spot[0],-side,side);spot[2]=clamp(spot[2],far,near);
      }
      spot[1]=seat(spot);
    }
    if(free&&!done&&!onTray){
      const clear=p=>dist(p,saucer)>.108&&dist(p,spout)>.094&&[0,.12,.35,.8,1].every(g=>!conflict(atPose(p,g),i,true,p))&&safeSegment(atPose(p),atPose(p,1),i,true,.0021);
      if(!clear(spot)){
        let best=null;
        for(const d of [.012,.023,.038,.055,.078,.095]){
          for(let j=0;j<12;j++){
            const t=j*PI/6;
            const u=[clamp(spot[0]+sin(t)*d,-side,side),gripH,clamp(spot[2]+cos(t)*d,far,near)];
            if(clear(u)){best=u;break}
          }
          if(best)break;
        }
        if(best)spot=best;
      }
    }
    const h=onTray?.094:spot[1]+.0063;
    let release=atPose([spot[0],h,spot[2]],1);
    // Validate the whole closing aperture before dropping. If fingers would
    // catch a raised edge, open above the edge instead of wedging the hand.
    for(let k=0;k<4;k++){
      if(safeSegment(release,atPose(release.p),i,true,.009))break;
      if(onTray)break;
      release.p[1]=Math.min(high,release.p[1]+.022);
    }
    if(!onTray&&(hypot(...level)>.3||dist(b,spot)>.002)){
      seq.push({a:atPose([spot[0],Math.max(b[1],release.p[1],.115),spot[2]],1),d:.26});
    }
    if(seq.length||cost(active(),release)>.0001)seq.push({a:release,d:done?.39:.27});
    seq.push({a:atPose(release.p),d:.26,detach:true});
    if(!onTray)seq.push({a:atPose([spot[0],Math.max(.139,release.p[1]),spot[2]]),d:.23,optional:true});
    seq.push({a:blank(i?1:-1),d:.43,optional:true});
    run(done?'Setting down cup':'Releasing cup',seq);
  }
  tabs.forEach((t,i)=>t.onclick=()=>select(i-1));
  $('.reset').onclick=reset;
  action.onclick=()=>{
    if(resting()||tipped()||displaced())reset();
    else if(!s.brewed)brew();
    else if(s.owner>=0&&!owned())select(s.owner);
    else if(above())place();
    else if(owned())transfer();
    else if(ready())grip(1,true);
    else reach();
  };
  toggle.onclick=()=>grip(owned()||active().g>.5?0:1);
  closure.oninput=()=>grip(closure.valueAsNumber/100);
  angles.forEach((el,i)=>el.oninput=()=>{const a=copy(servo?.to||active());a.r[i]=el.valueAsNumber;position(a.p.slice(),false,a.r)});
  zControl.oninput=()=>{const p=(servo?.to||active()).p.slice();p[1]=low+zControl.valueAsNumber*(high-low)/100;position(p)};
  tilt.oninput=()=>{s.base.tilt=tilt.valueAsNumber;change()};
  speed.oninput=()=>{s.base.speed=speed.valueAsNumber;change()};
  $('.home').onclick=()=>{s.base={...newView(),speed:s.base.speed};change()};
  function uv(e,area){
    const r=area.getBoundingClientRect();
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  }
  function pointer(area,func){
    let id=null,start,moved;
    area.onpointerdown=e=>{
      if(id!==null||e.button!==0)return;
      area.setPointerCapture(e.pointerId);id=e.pointerId;
      start=uv(e,area);moved=false;
      if(area===pad)func(...start,false,start);
    };
    area.onpointermove=e=>{
      if(e.pointerId!==id)return;
      const q=uv(e,area);
      if(hypot(...sub(q,start))>.008)moved=true;
      if(moved)func(...q,true,start);
    };
    area.onpointerup=e=>{
      if(e.pointerId!==id)return;
      if(!moved&&area===canvas)func(...start,false,start);
      if(moved&&area===canvas&&start.cupStroke){
        const du=uv(e,area)[0]-start[0];
        if(Math.abs(du)>.014)sweep(du<0?1:0,Math.abs(du)>.105);
      }
      id=null;
    };
    area.onlostpointercapture=area.onpointercancel=()=>{id=null};
  }
  pointer(pad,(u,v,dragging,start)=>{
    if(s.mode<0||anim||handsBusy())return;
    // Picking up the thumb must not move the hand. Preserve the grab offset.
    if(!dragging){
      const [x,y]=padPoint(armPose(active(),s.mode).palm);
      if(hypot(x-u,y-v)*pad.getBoundingClientRect().width<=9.5){
        start.grab=[x-u,y-v];
        return;
      }
    }
    if(start.grab){u+=start.grab[0];v+=start.grab[1]}
    position(padCommand(u,v,servo?.to||active(),s.mode));
  });
  function project(p){
    const [x,y,z]=mv(view,sub(p,eye));
    return [.5-.5*x*fx/z,.5+.5*y*fy/z];
  }
  pointer(canvas,(u,v,dragging,start)=>{
    if(!view||anim||handsBusy())return;
    if(s.mode<0&&s.lens<0){
      if(!start.pose)start.pose=copy(s.base);
      s.base.yaw=clamp(start.pose.yaw+(start[0]-u)*48,-18,18);
      s.base.tilt=clamp(start.pose.tilt+(start[1]-v)*40,12,55);change();return;
    }
    if(s.mode<0)return;
    if(dragging&&s.owner<0&&s.lens===-1&&!tipped()&&!drop){
      if(start.cupStroke===undefined){
        const [cx,cy]=project(plus(b,[0,-.018,0]));
        start.cupStroke=Math.abs(start[0]-cx)<.06&&Math.abs(start[1]-cy)<.10;
      }
      if(start.cupStroke)return;
    }
    if(!dragging){
      if(s.owner<0){
        const tip=project(plus(s.b,[0,.036,0])),foot=project(plus(s.b,[0,-gripH,0]));
        if(!s.brewed){
          const top=project([spout[0],.356,-.247]);
          if(Math.abs(u-top[0])<.129&&v>top[1]-.055&&v<foot[1]+.094){brew();return}
        }
        if(Math.abs(u-tip[0])<.082&&v>tip[1]-.05&&v<foot[1]+.04){reach();return}
      }else if(owned()){
        const [x,y]=project(saucer);
        if(hypot((x-u)*1.1,y-v)<.14){transfer();return}
      }
    }
    if(!start.project)start.project={matrix:transpose(view),eye:eye.slice(),height:active().p[1],p:active().p.slice()};
    const snap=start.project;
    function table(x,y){
      const ray=mv(snap.matrix,[(2*x-1)/fx,(1-2*y)/fy,-1]);
      const t=clamp((snap.height-snap.eye[1])/Math.min(-.03,ray[1]),.04,1.65);
      return [snap.eye[0]+t*ray[0],snap.height,snap.eye[2]+t*ray[2]];
    }
    const q=table(u,v);
    position(dragging?plus(snap.p,sub(q,table(start[0],start[1]))):q,!dragging);
  });
  function move(dt){
    const held=k=>Number(keys.has(k));
    let dx=held('d')-held('a'),dz=held('s')-held('w'),dy=held('e')-held('q'),yaw=held('right')-held('left');
    if(s.mode<0){
      const p=s.base,v=dt*p.speed/100;
      p.yaw=clamp(p.yaw+yaw*dt*46,-18,18);
      const d=mv(ry(-p.yaw*rad),[dx*v,0,dz*v]);
      p.x=clamp(p.x+d[0],-.099,.099);p.z=clamp(p.z+d[2],-.073,.089);
      change();
    }else{
      const p=active().p,offset=mul([dx+yaw,dy*.64,dz],dt*.256);
      const carry=servo?capVec(sub(servo.to.p,p),.014):[0,0,0];
      position(plus(plus(p,carry),offset));
    }
  }
  function press(k,on){
    if(on&&!keys.has(k)){
      keys.add(k);move(.041);wake();
    }else if(!on)keys.delete(k);
    const el=baseButtons.find(btn=>btn.dataset.key===k);if(el)el.dataset.held=on&&s.mode<0?'yes':'no';
  }
  for(const btn of baseButtons){
    const k=btn.dataset.key;
    btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);press(k,true)};
    btn.onlostpointercapture=btn.onpointerup=btn.onpointercancel=()=>press(k,false);
    btn.onclick=e=>{if(e.detail===0){press(k,true);press(k,false)}};
  }
  const key=e=>({arrowup:'w',arrowdown:'s',arrowleft:'left',arrowright:'right'})[e.key.toLowerCase()]||e.key.toLowerCase();
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.key==='Escape'&&s.lens>=0){selectLens(s.lens);return}
    const k=key(e);
    if(e.target?.matches?.('input')&&e.key.startsWith('Arrow'))return;
    if(k==='r'){if(!e.repeat)reset();return}
    if(k===' '&&s.mode>=0){
      if(e.target?.matches?.('button:focus-visible')&&e.target!==toggle&&e.target!==action)return;
      e.preventDefault();if(!e.repeat)toggle.click();return;
    }
    if(['w','a','s','d','left','right','q','e'].includes(k)){
      e.preventDefault();if(!e.repeat)press(k,true);
    }
  });
  window.addEventListener('keyup',e=>{const k=key(e);if(keys.has(k))press(k,false)});
  window.addEventListener('blur',()=>{for(const k of keys)press(k,false)});
  function wake(){if(!raf)raf=requestAnimationFrame(loop)}
  function loop(now){
    raf=0;
    let dt=clamp((now-stamp)/1000,.004,.045);stamp=now;
    if(keys.size)move(dt);
    let moving=false;
    if(pouring()){
      fill=clamp((now-pourStart)/1750,0,1);
      if(fill===1){s.brewed=true;s.fraction=1;pourStart=null;change()}else moving=true;
    }
    function smooth(v,target,rate=17,eps=.00008){
      if(Math.abs(v-target)<=eps)return target;
      moving=true;return target+(v-target)*Math.exp(-dt*rate);
    }
    for(const k in viewBase)viewBase[k]=smooth(viewBase[k],s.base[k]);
    if(anim){advance(dt);moving=true}
    if(drive(dt))moving=true;
    if(fall(dt))moving=true;
    if(fluid(dt))moving=true;
    paint(now);
    if(moving||keys.size)wake();
  }
  new ResizeObserver(wake).observe(canvas);
  sync();paint();wake();
  root.removeAttribute('aria-busy');
  $('.message').hidden=true;
})().catch(error=>{
  console.error('Espresso station initialization failed',error);
  showFailure('Could not load the espresso station.');
});
