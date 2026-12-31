// One rectangular diffuse emitter, coupled visibility, contact and room return.
// SimEngine V107 handles surfaces and textures. Fixed transport and live mesh visibility.
import * as T from 'three'
import {make107} from 'sim/render107.js'
const vertex=`
uniform highp sampler2D transport;
attribute vec2 dayCoord; uniform vec3 s3SolidCenter; varying vec3 s3SolidPoint;
varying vec3 worldDay;
centroid varying vec2 uvDay;
centroid varying vec4 vertexDay;
`
const transfer=`
worldDay=(modelMatrix*vec4(transformed,1.)).xyz;s3SolidPoint=transformed-s3SolidCenter;
if(dayCoord.x>=32768.){
 uvDay=vec2(-1.);
 vertexDay=texelFetch(transport,ivec2(dayCoord)-ivec2(32768,0),0);
}else{
 uvDay=(dayCoord/8.)/vec2(textureSize(transport,0));
 vertexDay=vec4(0.);
}
`
const shade=`
uniform highp sampler2D transport;
uniform samplerCube roomBounce;
 uniform vec3 gardenMean,gardenForward,gardenRight,gardenUp;
 uniform sampler2D outlook;
 uniform float gardenTan;
 uniform float gardenWeight;
 uniform float gardenStrength;
 uniform float retainWarm;
 vec3 sampleGarden(vec3 ray,float size){
   float forward=dot(ray,gardenForward);
   vec2 p=vec2(dot(ray,gardenRight),dot(ray,gardenUp))/max(.15,forward);
   vec2 uv=clamp(.5+p/(2.*gardenTan),.005,.995);
   float level=clamp(log2(1024.*size/(2.*gardenTan*max(.4,forward))),3.1,7.9);
   return textureLod(outlook,uv,level).rgb;
 }
uniform float haveRoom, pane, areaOverPi, cavity;
uniform vec3 aperture, axisU, axisV, facing, roomMin, roomMax, cubeAt;
uniform vec2 span;
varying vec3 worldDay;
centroid varying vec2 uvDay;
centroid varying vec4 vertexDay;
uniform vec4 singleSource, singleShape;
uniform vec3 singleTint, returnTint, opticalNormal;
// Units throughout the material domain are metres. All maps are linear except encoded RGB.
uniform sampler2D s3rgb, s3nrh, s3ao, s3thread, s3threadAO, s3foot;
uniform vec4 s3kind;    // material class, nominal roughness, metal fraction, normal magnitude
uniform vec4 s3scale;   // physical height range, detail pitch, detail magnitude, sheen
uniform vec4 s3extra;   // roughness reference, seed, mix, routing
uniform vec4 s3ground;  // minimum x,y and inverse size
uniform vec3 s3mirror;
uniform vec4 handleCentre, handleAxis, handleUp;
uniform float s3pass,s3drape;
uniform float s3FinishEnabled; uniform vec4 s3FinishProfile; uniform vec3 s3SolidSize; varying vec3 s3SolidPoint;
uniform sampler2D detailImage,detailPattern; uniform float detailMode,detailOn,detailAngle; uniform vec4 detailRect;
struct Surface {
 vec3 N;
 vec3 colour;
 float rough;
 float metal;
 float ao;
 float sheen;
 float depth;
};
float sqr3(float x) {return x*x;}
float pow5s(float x){float q=x*x;return x*q*q;}
vec3 safeUnit(vec3 v){return v*inversesqrt(max(dot(v,v),1.e-18));}
vec2 turn(vec2 v){return vec2(.8*v.x-.6*v.y,.6*v.x+.8*v.y);}
vec2 mirrorSign(vec2 st){return 1.-2.*step(vec2(1.),mod(st,2.));}
vec3 colourAt(vec2 u, vec2 x, vec2 y){return pow(max(textureGrad(s3rgb,u,x,y).rgb,vec3(.00005)),vec3(2.2));}
vec4 nhAt(vec2 u, vec2 x, vec2 y){
 vec4 m=textureGrad(s3nrh,u,x,y);
 m.xy=(m.xy*2.-1.)*mirrorSign(u);
 return m;
}
// Filter the local room capture in reflection space, including the reflected pixel cone.
vec3 prefilter(vec3 ray,float rough) {
 vec3 q=safeUnit(ray);
 float d=max(length(dFdx(q)),length(dFdy(q)));
 if(s3kind.x!=5.)return textureLod(roomBounce,q,clamp(rough*rough*11.,.4,6.5)).rgb;
 vec3 U=safeUnit(cross(q,abs(q.z)<.9?vec3(0.,0.,1.):vec3(0.,1.,0.)));
 vec3 W=cross(q,U);
 float radius=clamp(.008+.76*rough*rough+.18*min(d,.43),.01,.235);
 float lod=clamp(log2(192.*radius),1.25,5.85);
 vec3 accum=.24*textureLod(roomBounce,q,lod).rgb;
 for(int i=0;i<8;i++){
   float angle=float(i)*.785398163;
   vec3 offset=cos(angle)*U+sin(angle)*W;
   accum+=.095*textureLod(roomBounce,q+radius*offset,lod).rgb;
 }
 return accum;
}
// Mirroring on the centre lines of the outer diamonds prevents clipped stitching.
vec2 stitchUV(vec2 a) {
 return (vec2(61.,69.)+442.*(1.-abs(mod(a,2.)-1.)))/598.;
}
 // All inputs below use the original, link-local, metre-aligned frame.
 void s3ApplyFinish(inout Surface f,vec3 N,vec3 V,vec3 p,vec3 size,vec3 L){
   vec3 dx=dFdx(p),dy=dFdy(p),wx=dFdx(worldDay),wy=dFdy(worldDay);
   vec3 pn=abs(cross(dx,dy));
   bool top=pn.z>max(pn.x,pn.y), side=pn.x>pn.y;
   vec2 metric=top?p.xy:side?p.yz:p.xz;
   vec2 dimensions=top?size.xy:side?size.yz:size.xz;
   metric.y*=-1.;
   float footprint=max(length(wx),length(wy));
   float seed=s3extra.y;
   if((s3FinishProfile.x==6.||s3FinishProfile.x==7.)&&dimensions.x>1.4*dimensions.y)
     metric=vec2(metric.y,-metric.x);
   vec2 ddx=dFdx(metric),ddy=dFdy(metric);
   float orient=sign(ddx.x*ddy.y-ddx.y*ddy.x);
   vec3 tangent=orient*(wx*ddy.y-wy*ddx.y);
   vec3 T=safeUnit(tangent-N*dot(tangent,N)), B=orient*cross(N,T);
   vec2 thread=metric/max(.0001,s3scale.y)+vec2(.143+seed,.721);
   // Reconstruct the complete material where the published RGB and the
   // high-resolution image name different objects. No base-colour residue,
   // gloss or normal from unrelated printed letters is allowed to survive.
   if(s3FinishProfile.z<-.5){
     int projection=int(-s3FinishProfile.z+.1);
     vec3 g=p/max(size,vec3(.00001));
     vec3 face=cross(dx,dy);
     vec2 uv=top?vec2(g.x,-g.y):side?vec2(sign(face.x)*g.y,-g.z):vec2(-sign(face.y)*g.x,-g.z);
     bool woven=projection==3;
     if(projection==2&&!top)uv=vec2(atan(g.y,g.x+.000001)/6.2831853,-g.z);
     if(projection==4)uv=vec2(g.x,-g.y);
     if(woven){
       // Use the largest panel of a cushion continuously around the crown.
       // The centre plane is the welt joining the two halves of the shell.
       uv=size.z<min(size.x,size.y)?vec2(-g.y,-g.x):
          size.x<size.y?vec2(g.y,-g.z):vec2(g.x,-g.z);
       uv*=.93+.26*uv*uv;
     }
     vec2 gradX=dFdx(uv),gradY=dFdy(uv);
     if(projection==2){
       gradX.x-=floor(gradX.x+.5);gradY.x-=floor(gradY.x+.5);
     }
     vec3 pigment=colourAt(clamp(.5+uv,.001,.999),gradX,gradY);
     vec4 fibre=textureGrad(s3thread,thread,dFdx(thread),dFdy(thread));
     float pore=textureGrad(s3threadAO,thread,dFdx(thread),dFdy(thread)).r;
     float nearField=1.-smoothstep(.0016,.009,footprint);
     vec2 bump=(fibre.xy*2.-1.)*nearField*(woven?.56:.11);
     f.N=safeUnit(N+T*bump.x+B*bump.y);
     if(dot(f.N,V)<.033)f.N=safeUnit(f.N+V*(.033-dot(f.N,V)));
     f.colour=pigment*(1.+(woven?.29:.06)*(fibre.w-.5)*nearField);
     f.ao=mix(1.,pore,woven?.51:.07);
     f.rough=clamp(s3FinishProfile.w+.18*(fibre.z-.5)*nearField,.2,.98);
     f.metal=0.;f.sheen=woven?.43:.025;f.depth=fibre.w;
     return;
   }

   int finishID=int(s3FinishProfile.x+.1);
   float radius=s3FinishProfile.y;
   bool turned=s3FinishProfile.z>.5;
   float neutral=s3FinishProfile.w;
   if(s3kind.x==0.){
     f.rough=mix(f.rough,neutral,.77);
     if(finishID==6)f.metal=max(f.metal,s3FinishProfile.z==3.?.51:.28);
   }
   // A second physical scale of the appropriate thread, finish or mill marks.
   // Explicit gradients keep grazing rays and sub-pixel lines band limited.
   vec2 factor=vec2(.83,.61);
   float lift=.31, tone=.124, gloss=.29;
   if(finishID<=3){factor=vec2(2.8,1.15);lift=.40;tone=finishID==1?.042:.14;gloss=.16;}
   if(finishID==4){factor=vec2(1.67,1.93);lift=.165;tone=.17;gloss=.12;}
   if(finishID==5){factor=vec2(1.86,.37);lift=.49;tone=.16;}
   if(finishID==6){factor=vec2(.42,.29);lift=.49;tone=.042;gloss=.49;}
   if(finishID==7){factor=vec2(.54,.23);lift=.52;tone=.34;gloss=.39;}
   if(finishID==8){factor=vec2(.71,.89);lift=.97;tone=.22;gloss=.47;}
   if(finishID==9){factor=vec2(.61);lift=.29;tone=.031;gloss=.17;}
   if(finishID==10){factor=vec2(1.53);lift=.53;tone=.078;gloss=.27;}
   if(finishID==11){factor=vec2(.48);lift=.78;tone=.17;gloss=.36;}
   vec2 cell=thread*factor+vec2(.724,.054+seed);
   if(finishID==7)cell.x+=.015*sin(18.*metric.y+5.21*seed+1.63*sin(36.*metric.x+6.*metric.y));
   vec4 relief=textureGrad(s3thread,cell,dFdx(cell),dFdy(cell));
   float grain=relief.w-.51;
   float nearWeight=1.-smoothstep(.0014,.008,footprint);
   vec2 tilt=(relief.xy*2.-1.)*lift*nearWeight;
   // Keep all source inks on the surface, independent of their luminance.
   f.colour*=1.+tone*grain*nearWeight;
   f.rough+=gloss*(relief.z-.5)*nearWeight;
   if(finishID==6){
     // Brushing runs along B. Broaden the highlight across the mill lines
     // and preserve the existing response for mirror-polished chromes.
     vec3 H=safeUnit(L+V);
     float along=dot(H,B), across=dot(H,T);
     float anis=(across*across-along*along)/(.003+along*along+across*across);
     f.rough=clamp(f.rough+.049*anis*smoothstep(.19,.34,f.rough),.14,.92);
   }
   if(finishID==9 || finishID==10){
     f.rough=mix(f.rough,neutral,finishID==9?.63:.47);
     f.N=mix(f.N,N,finishID==9?.44:.16);
   }
   vec3 gradLocal=vec3(0.);
   vec3 plane=safeUnit(cross(dx,dy));
   vec3 axis=abs(plane);
   if(finishID==2){
     // Only expose paper layers on cut faces perpendicular to the leaves.
     vec3 narrow=size.z<=min(size.x,size.y)?vec3(0.,0.,1.):
               size.x<size.y?vec3(1.,0.,0.):vec3(0.,1.,0.);
     float stack=dot(p,narrow);
     float leafPhase=stack*(1475.+257.*seed)+.11*sin(785.*stack+seed)+seed;
     float freq=fwidth(leafPhase);
     float strength=(1.-smoothstep(.10,.46,freq))*(1.-smoothstep(.15,.8,dot(axis,narrow)));
     float layer=cos(6.2831853*leafPhase);
     float packet=stack*(297.+54.*seed)+seed+.077*sin(462.*stack);
     float cut=(1.-smoothstep(.16,.46,fwidth(packet)))*(1.-smoothstep(.15,.8,dot(axis,narrow)));
     float seam=smoothstep(.46,.99,cos(6.2831853*packet));
     f.colour*=1.+.145*strength*layer+cut*(.031-.143*seam);
     f.rough=mix(f.rough,.79+.024*layer,strength);
     gradLocal+=.114*strength*sin(6.2831853*leafPhase)*narrow;
   }
   if(radius>.00001){
     float spread=clamp(footprint,.00001,.004);
     float reach=radius+.31*spread;
     float coverage=min(1.,1.53*radius/spread);
     vec3 gap=max(.5*size-abs(p),vec3(0.));
     if(!turned){
       // Round only coplanar outer edges. Internal cuts, displaced faces,
       // silhouettes of organic objects and sloping panels retain their normals.
       float planar=smoothstep(.994,.999,max(axis.x,max(axis.y,axis.z)));
       float outer=1.-smoothstep(.04,.49,dot(gap,axis)/reach);
       vec3 roll=1.-smoothstep(vec3(0.),vec3(reach),gap);
       gradLocal+=planar*outer*coverage*.88*sign(p)*roll*(1.-axis);
     }else{
       float rho=length(p.xy);
       float rad=.25*(size.x+size.y);
       vec2 radial=p.xy/max(.00001,rho);
       float align=dot(radial,plane.xy);
       float wall=smoothstep(.84,.985,align);
       float end=smoothstep(.96,.999,axis.z);
       float onShell=smoothstep(.37,.80,rho/max(.0001,rad));
       float rim=1.-smoothstep(0.,reach,gap.z);
       gradLocal.xy+=coverage*.81*radial*end*rim*(1.-smoothstep(0.,reach,abs(rho-rad)));
       gradLocal.z+=coverage*.81*sign(p.z)*wall*rim*onShell;
       // Blend facet normals only where the radial model agrees with the mesh.
       gradLocal.xy+=.73*wall*onShell*(radial-plane.xy);
       if(s3FinishProfile.z>1.5){
         bool milled=s3FinishProfile.z>2.5;
         float teeth=milled?clamp(floor(rad*7240.+.5),48.,128.):clamp(floor(rad*3490.+.5),22.,148.);
         float phase=atan(p.y,p.x+.0000001)*teeth;
         if(milled){
           float line=rad-rho-.00086;
           float band=end*(1.-smoothstep(.00005,.00018+spread*.28,abs(line)))*coverage;
           gradLocal.xy+=.16*band*sign(line)*radial;
           f.colour*=1.+.106*band;
         }
         float mask=wall*onShell*(milled?smoothstep(.00006,.00022,gap.z):smoothstep(.00055,.00145,gap.z));
         float px=teeth*max(length(dx.xy),length(dy.xy))/max(.0001,rho);
         mask*=1.-smoothstep(.92,3.06,px);
         gradLocal.xy+=.31*mask*sin(phase)*vec2(-radial.y,radial.x);
         f.colour*=1.+.091*mask*cos(phase);
       }
     }
   }
   // Transport the perturbation through an orthonormal pair of matching
   // tangent frames. This remains attached to rotated or articulated links.
   vec3 localX=safeUnit(dx),worldX=safeUnit(wx);
   vec3 worldPlane=safeUnit(cross(wx,wy));
   vec3 bendWorld=worldX*dot(gradLocal,localX)+
           cross(worldPlane,worldX)*dot(gradLocal,cross(plane,localX));
   vec3 bump=tilt.x*T+tilt.y*B+bendWorld;
   f.N=safeUnit(f.N+bump-N*dot(N,bump));
   if(dot(f.N,V)<.033)f.N=safeUnit(f.N+V*(.033-dot(f.N,V)));
   f.rough=clamp(f.rough,.12,.98);
 }

Surface finishSurface(vec3 N, vec3 V, vec3 base, vec3 raw, float rough, float metal, vec3 p, vec3 size){
 int kind=int(s3kind.x+.1);
 Surface f=Surface(N,base,rough,metal,1.,0.,.5);
 if(kind==0 || pane==1.) return f;
 if(kind==10) {f.rough=.045; f.metal=.985; f.colour=raw;return f;}
 vec3 dx=dFdx(p),dy=dFdy(p), pn=abs(cross(dx,dy));
 vec3 wx=dFdx(worldDay),wy=dFdy(worldDay);
 bool top=pn.z>max(pn.x,pn.y);
 bool side=pn.x>pn.y;
 vec2 metric=top?p.xy:(side?p.yz:p.xz);
 vec2 dims=top?size.xy:(side?size.yz:size.xz);
 float seed=s3extra.y;
 // Keep the stitched face continuous over the edge where the quilt drops vertically.
 if(kind==2){
   float drop=smoothstep(.57,.792,abs(p.y))*(.108-p.z);
   float end=smoothstep(.56,.73,p.x)*(.108-max(p.z,-.008))*(1.-smoothstep(.73,.847,abs(p.y)));
   metric=vec2(p.x+sign(p.x)*end,-p.y-sign(p.y)*drop);
 }else if(kind==12){
    metric=p.xy;
    if(s3drape==1.)metric.y+=smoothstep(.39,.51,p.y)*(.090-p.z);
    if(s3drape==2.) {
       float x=smoothstep(.85,.966,p.x),y=smoothstep(.64,.805,-p.y);
       metric+=vec2(x,-y)*(.211-p.z)/max(1.,length(vec2(x,y)));
    }
    if(s3drape==3.)metric.x-=smoothstep(.568,.704,-p.x)*(.092-p.z);
    if(s3drape==4.)metric.y+=sign(p.y)*smoothstep(.048,.128,abs(p.y))*(.238-p.z);
    if(s3drape==5.)seed=.25;
    metric.y=-metric.y;
 }else if(kind==1||kind==13)metric=p.xy;
 else if(kind==11)metric.y*=-1.;
 else {
   metric.y*=-1.;
   if((kind==4 || kind==5) && dims.x>1.4*dims.y) {
     metric=vec2(metric.y,-metric.x);dims=dims.yx;
   }
 }
 vec2 pitch=max(dims,vec2(.003)),bias=vec2(.5);
 if(kind==1){
   metric+=.019*vec2(sin(8.*p.y+1.3*sin(3.*p.x)),sin(7.*p.x+2.*p.y));
   pitch=vec2(.426);bias=vec2(.274,.159);
 }else if(kind==12){
   pitch=s3drape==1.?vec2(1.931,1.34):s3drape==4.?vec2(.65,.74):vec2(1.55,1.82);
 }else if(kind==13){pitch=vec2(1.20,.54);}
 else if(kind==11){pitch=clamp(dims,vec2(.12),vec2(1.8));}
 else if(kind==2){
   pitch=vec2(.724,.752);
 }else if(kind==3){
   pitch=vec2(s3extra.w>.5?.304:.307);bias+=vec2(seed*.77,seed*.52);
   if(s3extra.w>1.5) {
     bool back=s3extra.w>2.5;
     vec2 panel=back?p.yz:p.xy;
     vec2 radius=back?vec2(.236,.226):vec2(.214,.210);
     float thickness=abs(back?p.x+.137*p.z+.004-.5*p.y*p.y:p.z);
     float edge=smoothstep(.68,1.,length(panel/radius));
     metric=panel*(1.+edge*(.031-thickness)/max(length(panel),.12));
     pitch=vec2(.247);
   }
 }else if(kind==4){
   pitch=vec2(.45,.704);
   bias+=vec2(seed*.711,seed*.295);
 }else if(kind==5){
   pitch=vec2(.17,.32);bias+=vec2(seed);
 }else if(kind==6) pitch=vec2(.77);
 else if(kind==8) pitch=vec2(.216);
 vec2 uv=metric/pitch+bias;
 vec2 ddx=dFdx(metric),ddy=dFdy(metric);
 vec2 gx=ddx/pitch,gy=ddy/pitch;
 if(kind==2){gx*=442./598.;gy*=442./598.;}
 // Orthogonalize the projected metric derivatives against the *smooth* mesh normal.
 float det=ddx.x*ddy.y-ddx.y*ddy.x;
 vec3 tangent=sign(det)*(wx*ddy.y-wy*ddx.y);
 vec3 T=safeUnit(tangent-N*dot(tangent,N));
 vec3 B=sign(det)*cross(N,T);
 vec2 eye=vec2(dot(T,V), dot(B,V));
 float nv=max(.001,dot(N,V));
 float footprint=max(length(wx),length(wy));
 float depth=s3scale.x;
 vec2 walk=eye*depth/max(.35,nv);
 vec2 offset=vec2(0.);
 // Ray/height intersection. Stop before the offset can streak at grazing angles.
 if(depth>.00045 && s3pass!=7.){
   float lod=1.-smoothstep(depth,depth*4.,footprint);
   vec2 stepUV=walk/pitch*lod;
   float t0=.5, t1=.5, d0=1., d1=1.;
   for(int j=0;j<=8;j++){
     t1=.5-float(j)*.125;
     vec2 trial=uv+stepUV*t1;
     float h=textureGrad(s3nrh,kind==2?stitchUV(trial):trial,gx,gy).a-.5;
     d1=t1-h;
     if(d1<=0.) break;
     t0=t1;d0=d1;
   }
   offset=walk*lod*mix(t0,t1,clamp(d0/max(.0001,d0-d1),0.,1.));
   uv+=offset/pitch;
 }
 vec2 bend=mirrorSign(uv);
 if(kind==2){uv=stitchUV(uv);gx*=bend;gy*=bend;}
 vec4 nrh=nhAt(uv,gx,gy);
 if(kind==2)nrh.xy*=bend;
 vec3 ink=colourAt(uv,gx,gy);
 float cavity=textureGrad(s3ao,uv,gx,gy).r;
 if(kind==1){
   vec2 st=turn(uv)*1.39+vec2(.037,.25);
   vec2 ex=turn(gx)*1.39,ey=turn(gy)*1.39;
   vec4 nr=nhAt(st,ex,ey);
   nr.xy=vec2(.8*nr.x+.6*nr.y,-.6*nr.x+.8*nr.y);
   float b=.47+.27*sin(p.x*2.04+p.y*4.7+sin(p.y*9.3));
   nrh=mix(nrh,nr,b);
   cavity=mix(cavity,textureGrad(s3ao,st,ex,ey).r,b);
   ink=mix(ink,colourAt(st,ex,ey),b);
 }
 vec2 thread=(metric+offset)/s3scale.y+vec2(.143+seed,.721);
 vec2 tx=ddx/s3scale.y,ty=ddy/s3scale.y;
 vec4 fine=textureGrad(s3thread,thread,tx,ty);
 float pore=textureGrad(s3threadAO,thread,tx,ty).r;
 float threadLift=s3scale.z;
 vec2 slope=nrh.xy*s3kind.w+(fine.xy*2.-1.)*threadLift;
 vec3 local=safeUnit(vec3(slope,1.));
 f.N=safeUnit(local.x*T+local.y*B+local.z*N);
 if(dot(f.N,V)<.025)f.N=safeUnit(f.N+V*(.025-dot(f.N,V)));
 f.rough=clamp(s3kind.y+(nrh.z-s3extra.x)+.31*threadLift*(fine.z-.5),.105,.98);
 f.metal=s3kind.z;
 f.sheen=s3scale.w;
 f.depth=nrh.w;
 f.ao=cavity*mix(1.,pore,min(1.,threadLift)*.8);
 if(kind==1){
    // The carpet itself is flat. Retain the material tone but suppress the large baked loops.
    vec2 st=(worldDay.xy-s3ground.xy)*s3ground.zw;
    f.ao*=texture2D(s3foot,st).r;
    f.colour=mix(raw,ink,s3extra.z);
    f.colour*=1.+.32*(nrh.w-.5)+.53*(fine.w-.5);
 }else if(kind==13){
    vec2 st=(worldDay.xy-s3ground.xy)*s3ground.zw;
    f.ao*=texture2D(s3foot,st).r;
    f.colour=base*(1.+.11*(nrh.w-.5)+.16*(fine.w-.5));
 }else if(kind==11){
    f.colour=base*(1.+.23*(nrh.w-.5)+.36*(fine.w-.5));
 }else if(kind==2||kind==3||kind==12){
    if(kind==2||kind==12)f.ao=mix(1.,f.ao,.59);
    f.colour=mix(raw,ink,s3extra.z);
    f.colour*=1.+.22*(nrh.w-.5)+.365*(fine.w-.5);
 }else if(kind==4){
    f.ao=mix(1.,f.ao,.62);
    f.colour=mix(raw,ink,s3extra.z)*(1.+.09*(nrh.w-.5)+.13*(fine.w-.5));
 }else if(kind==8)f.colour=mix(raw,ink,s3extra.z);
 else if(kind==5){
    f.colour=mix(raw,ink,s3extra.z);
    f.rough=mix(s3kind.y,f.rough,.34);
    f.colour=mix(f.colour,sqrt(max(f.colour,vec3(.0))),.37);
 }
 if(kind==9 || kind==7 || kind==6)f.colour=base;
 if(kind==9 && s3extra.w>6.5){
   vec3 faceN=cross(dx,dy);
   vec3 g=p/max(size,vec3(.00001));
   vec2 st=top?vec2(g.x,-g.y):(side?vec2(sign(faceN.x)*g.y,-g.z):vec2(-sign(faceN.y)*g.x,-g.z));
   vec2 art=clamp(st+.5,.001,.999);
   f.colour=pow(textureGrad(s3rgb,art,dFdx(st),dFdy(st)).rgb,vec3(2.2));
   f.ao=1.;f.rough=.64;f.metal=0.;
 }
 // Fine reflectance shares the link-local UV derivatives with the original
 // finish. Keep the existing broad colour, optical class and shadow field.
 if(detailOn>.5 && detailMode>-.5){
   vec3 g=p/max(size,vec3(.00001));
   vec3 faceN=normalize(cross(dx,dy));
   vec2 sheet=top?vec2(g.x,-g.y):(side?vec2(sign(faceN.x)*g.y,-g.z):vec2(-sign(faceN.y)*g.x,-g.z));
   if((detailMode>.5 && detailMode<4.5)||detailMode>5.5){
     vec2 st=sheet+.5;
     float area=1.;
     if(detailMode>6.5){
       bool alongX=detailMode<7.5||(detailMode>8.5&&detailMode<9.5);
       float narrow=alongX?abs(faceN.x):abs(faceN.y);
       float ratio=(alongX?size.y:size.x)/max(.001,size.z);
       st.x=.5+sheet.x*clamp(11.*ratio,1.18,2.35);
       area=smoothstep(.75,.96,narrow)*(1.-smoothstep(.47,.50,abs(st.x-.5)));
     }else if(detailMode>5.5){
       float angle=atan(-g.z,-g.y);
       float az=atan(sin(2.*angle),cos(2.*angle))*.5;
       st=vec2(.5+az*.313,.5-g.x);
       area=1.-smoothstep(.5,.83,abs(faceN.x));
     }else if(detailMode>1.5 && detailMode<2.5){
       float angle=atan(g.y,g.x)+detailAngle;
       float az=atan(sin(2.*angle),cos(2.*angle))*.5;
       st=vec2(.5+az*.313,.5-g.z);
       area=1.-smoothstep(.55,.87,abs(faceN.z));
       if(abs(faceN.z)>.87) f.colour=raw;
     }else if(detailMode>2.5 && detailMode<3.5){
       st=vec2(g.y,-g.z)+.5;
       area=smoothstep(.48,.84,faceN.x);
     }else if(detailMode>3.5){
       st=vec2(g.y,g.x)+.5;
       area=smoothstep(.52,.92,faceN.z);
     }
     vec2 uvArt=detailRect.xy+clamp(st,.003,.997)*detailRect.zw;
     vec3 paint=textureGrad(detailPattern,uvArt,dFdx(st)*detailRect.zw,dFdy(st)*detailRect.zw).rgb;
     if(detailMode>6.5){
       if(detailMode>8.5){
         vec3 dyed=pow(textureLod(s3rgb,vec2(.5),10.).rgb,vec3(2.2));
         f.colour=mix(f.colour,dyed,.94*smoothstep(.75,.96,(detailMode<9.5)?abs(faceN.x):abs(faceN.y)));
       }
       float lum=dot(f.colour,vec3(.21,.72,.07));
       vec3 foil=mix(vec3(.74,.49,.19),vec3(.042,.021,.008),smoothstep(.11,.26,lum));
       area*=clamp((1.-paint.r)*1.22,0.,1.);
       f.colour=mix(f.colour,foil,area*.86);
     }else f.colour=mix(f.colour,pow(paint,vec3(2.2)),area*.985);
     f.rough=mix(f.rough,.68,area*.65);
     f.metal*=1.-area;
   }
   if(detailMode<.5||detailMode>4.5){
     vec2 pos=kind==9?sheet+.5:uv;
     vec2 du=dFdx(pos),dv=dFdy(pos);
     vec3 rgb1=textureGrad(detailImage,pos,du,dv).rgb;
     vec3 rgb2=textureGrad(detailImage,pos,du*3.5,dv*3.5).rgb;
     vec3 low=textureLod(detailImage,pos,3.6).rgb;
     float fade=1.-smoothstep(.004,.021,max(length(du),length(dv)));
     vec3 grain=clamp((rgb1-low)*.86+(rgb1-rgb2)*.45,vec3(-.16),vec3(.16))*fade;
     float h=dot(grain,vec3(.21,.72,.07));
     float slope=(kind==9?.012:kind==6?.055:.09);
     vec2 grad=vec2(dFdx(h),dFdy(h));
     f.N=safeUnit(f.N-slope*(safeUnit(wx)*grad.x+safeUnit(wy)*grad.y));
     f.rough=clamp(f.rough-.19*h,.03,1.);
     f.ao*=1.+min(h*.16,0.);
     f.colour*=clamp(1.+grain*2.35,vec3(.70),vec3(1.30));
   }
 }

 // Visibility due to the grip and legs of a curved lever on its supporting panel.
 if(handleAxis.w>0. && dot(N,handleUp.xyz)>.9){
   vec3 rel=worldDay-handleCentre.xyz;
   float x=abs(dot(rel,handleAxis.xyz));
   float y=dot(rel,cross(handleUp.xyz,handleAxis.xyz));
   float h=handleUp.w, radius=handleAxis.w, span=handleCentre.w;
   float dz=max(0.,x-span);
   float axial=(atan((span-x)/h)+atan((span+x)/h))/3.14159265;
   float grip=axial*radius*h/(h*h+y*y+dz*dz);
   float stem=length(vec2(x-span,y));
   float post=.54*radius/max(radius,stem)*(1.-smoothstep(0.,h*1.7,stem));
   f.ao*=clamp(1.-grip-post,.35,1.);
 }
 if(s3pass==5.)f.N=N;
 if(s3pass==6.)f.rough=rough;
 if(s3pass==8.)f.ao=1.;
 return f;
}

// Energy-normalized GGX lobe with a finite aperture, and a correlated Smith mask.
// The supplied window transport already includes visibility and N.L at the mesh normal.
vec3 shadeSurface(Surface f,vec3 N0,vec3 L,vec3 V,vec3 directLight,vec3 indirectLight,vec3 reflected,
                  float windowSpec,float solidAngle,vec3 source,float gate,float open){
 vec3 N=f.N;
 float nv=clamp(dot(N,V),.005,1.),nl=clamp(dot(N,L),0.,1.);
 float nl0=max(dot(N0,L),0.);
 float incidence=clamp((nl+.11)/(nl0+.11),.16,2.9);
 float modulate=clamp(1.+.47*dot(N-N0,L),.56,1.47);
 vec3 E=directLight*incidence*mix(1.,f.ao,.55);
 vec3 I=indirectLight*modulate*f.ao;
 vec3 H=safeUnit(V+L);
 float nh=max(dot(N,H),0.),lh=max(dot(L,H),0.);
 float r=f.rough;
 vec3 F0=mix(vec3(.04),f.colour,f.metal);
 vec3 F=F0+(1.-F0)*pow5s(1.-lh);
 float a2=min(1.,sqr3(r*r)+.135*solidAngle);
 float D=a2/max(.00001,sqr3(nh*nh*(a2-1.)+1.));
 float G=.5/max(.0001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
 float fd90=.5+2.*lh*lh*r;
 float burley=(1.+(fd90-1.)*pow5s(1.-nl))*(1.+(fd90-1.)*pow5s(1.-nv));
 vec3 albedo=f.colour*(1.-f.metal);
 vec3 diffuse=albedo*(1.-F0)*(E*burley+I);
 vec3 Fenv=F0+(max(vec3(1.-r),F0)-F0)*pow5s(1.-nv);
 float weight=haveRoom*(1.-smoothstep(.45,.89,r));
 vec3 environment=mix(.44*I,reflected*open*f.ao,weight);
 vec3 spec=Fenv*environment;
 // Fade to the analytically projected rectangular highlight on the polished pieces.
 vec3 areaSpec=Fenv*source*singleSource.z*windowSpec;
 vec3 microSpec=F*E*min(15.,D*G)*smoothstep(0.,.12,nl);
 spec+=mix(areaSpec,microSpec,smoothstep(.14,.49,r));
 float fuzz=f.sheen*(.12+.52*pow(1.-nv,2.)+.55*pow5s(1.-lh));
 vec3 sheen=sqrt(max(albedo,vec3(.0)))*fuzz*(E+I);
 vec3 lit=diffuse+spec+sheen;
 if(s3pass==1.)return (N*.5+.5)/singleSource.w;
 if(s3pass==2.)return vec3(f.rough)/singleSource.w;
 if(s3pass==3.)return vec3(f.depth)/singleSource.w;
 if(s3pass==4.)return vec3(f.ao)/singleSource.w;
 return lit;
}


// Each half of the depth atlas has its own orthographic camera.
// Bias each PCF tap along the receiver plane so a tilted desk never
// shadows itself. Broaden the filter as the caster moves off the surface.
uniform highp sampler2D s3Depth;
uniform mat4 s3Key, s3Down;
uniform vec4 s3KeySize,s3DownSize;
uniform float s3Travel;
float s3DepthAt(vec2 p,float side) {
 vec2 h=vec2(.5*s3DownSize.w);
 return texture2D(s3Depth,vec2((clamp(p,h,1.-h).x+side)*.5,clamp(p.y,h.y,1.-h.y))).r;
}
float s3Shade(mat4 lightView,vec4 sz,vec3 norm,float side) {
 vec3 t=(lightView*vec4(worldDay,1.)).xyz*.5+.5;
 if(any(lessThan(t,vec3(0.)))||any(greaterThan(t,vec3(1.))))return 0.;
 vec3 normal=(mat3(lightView)*norm)*sz.xyz;
 float slope=abs(normal.z);
 float px=max(sz.x,sz.y)*sz.w;
 float offset=min(.012,.00065+px*.56/max(.16,slope));
 float mid=(t.z-s3DepthAt(t.xy,side))*sz.z;
 float radius=clamp(.0028+max(0.,mid)*mix(.098,.078,side),px*1.15,.044);
 float covered=0.;
 vec2 axis=vec2(.3601,.9329);
 vec2 plane=-normal.xy/(sign(normal.z+.000001)*max(.25,slope)+.0001);
 for(int stepId=0;stepId<10;stepId++){
   vec2 o=axis*sqrt((float(stepId)+.28)*.1)*radius;
   float delta=(t.z-s3DepthAt(t.xy+o/sz.xy,side))*sz.z+dot(o,plane);
   float alpha=smoothstep(offset,offset+max(px,.0015),delta);
   float fade=1.-smoothstep(.09,.93,delta);
   covered+=alpha*mix(.89+.11*fade,.31+.69*fade,side);
   axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
 }
 return .1*covered*smoothstep(.05,.38,slope);
}


vec3 singleWindow(vec3 base,vec3 normalView,float rough,float metal,vec3 raw,vec3 p,vec3 size) {
 float power=singleSource.x;
 vec3 N=normalize((vec4(normalView,0.)*viewMatrix).xyz);
 vec3 V=normalize(cameraPosition-worldDay);
 vec4 field=uvDay.x<0.?vertexDay:texture2D(transport,uvDay);
 float direct=field.r*field.r, bounce=field.a*field.a;
 float open=clamp(1.-singleShape.y*field.g-singleShape.z*field.b,.09,1.);
 vec3 toLight=aperture-worldDay;
 float range=max(.001,length(toLight));
 vec3 L=toLight/range;
 float ndl=max(dot(N,L),0.);
 float geom=areaOverPi*ndl*max(-dot(L,facing),0.)/(.58*areaOverPi+range*range);
 // Light direction and near occluders are sampled in the current pose.
 vec3 s3Face=normalize(cross(dFdx(worldDay),dFdy(worldDay)));
 float liveSun=s3Shade(s3Key,s3KeySize,s3Face,0.);
 float liveAO=s3Shade(s3Down,s3DownSize,s3Face,1.);
 float shifted=clamp(s3Travel,0.,1.);
 direct=mix(direct,geom,shifted*.87)*(1.-.77*liveSun);
 open=mix(open,.94,shifted*.84)*(1.-.39*liveAO)*(1.-.085*liveSun);
 field.b*=1.-.83*shifted;
 float key=direct/(1.+singleShape.x*direct);
 // Diffuse return of the aperture at the hemisphere hit. The cavity term
 // accounts for higher orders using the ratio of source to enclosure area.
 float indirect=singleSource.y*(1.38*bounce/(1.+21.*bounce)+cavity)*open;
 vec3 source=power*singleTint;
 vec3 fall=source*key*(1.-.24*field.b);
 vec3 returned=source*returnTint*indirect;
 // Five angular quadrature points over one opening. Existing transfer controls occlusion.
 float foot=clamp(.38*max(span.x,span.y)/max(.4,range),.018,1.);
 vec3 keySky=sampleGarden(toLight,foot)*.32;
 keySky+=.17*(sampleGarden(toLight+.61*span.x*axisU,foot)+sampleGarden(toLight-.61*span.x*axisU,foot)
             +sampleGarden(toLight+.61*span.y*axisV,foot)+sampleGarden(toLight-.61*span.y*axisV,foot));
 const vec3 Y=vec3(.2126,.7152,.0722);
 vec3 tint=mix(gardenMean,keySky,.72);
 float energy=dot(tint,Y);
 vec3 daylightColor=mix(vec3(1.),tint/max(.025,energy),.71);
 vec3 windowRatio=daylightColor*clamp(.51+1.42*energy,.64,1.93);
 vec3 meanRatio=mix(vec3(1.),gardenMean/max(.025,dot(gardenMean,Y)),.42)*clamp(.66+.97*dot(gardenMean,Y),.73,1.32);
 fall*=mix(vec3(1.),windowRatio*gardenStrength/singleTint,gardenWeight);
 returned*=mix(vec3(1.),meanRatio*vec3(1.015,1.,.957)*gardenStrength/mix(vec3(1.),singleTint,1.-retainWarm),gardenWeight);
 vec3 diffuse=base*(1.-metal)*(fall+returned);
 vec3 macroN=N;
 Surface detail=finishSurface(N,V,base,raw,rough,metal,p,size);
 if(s3FinishEnabled>.5 && s3FinishProfile.x>.5 && s3pass==0.)s3ApplyFinish(detail,N,V,p,size,L);
 N=detail.N; rough=detail.rough;metal=detail.metal;
 vec3 R=reflect(-V,N);
 float ray=-dot(R,facing);
 vec3 offset=R*max(0.,-dot(toLight,facing))/max(.001,ray)-toLight;
 vec2 edge=abs(vec2(dot(offset,axisU),dot(offset,axisV)))-span;
 float blur=.012+rough*rough*max(.35,range)*1.14;
 vec2 cov=vec2(1.)-smoothstep(vec2(-blur),vec2(blur),edge);
 float visible=cov.x*cov.y*smoothstep(.0,.2,ray);
 float gate=clamp(direct/max(.001,geom),0.,1.);
 float windowSpec=visible*gate/(1.+6.8*blur*blur);
 vec3 f0=mix(vec3(.04),base,metal);
 float f=pow(1.-clamp(dot(V,N),0.,1.),5.);
 vec3 fres=f0+(max(vec3(1.-rough),f0)-f0)*f;
 vec3 bounds=mix(roomMin,roomMax,step(vec3(0.),R));
 vec3 t=(bounds-worldDay)/mix(vec3(.00001),R,greaterThan(abs(R),vec3(.00001)));
 vec3 q=worldDay+max(0.,min(t.x,min(t.y,t.z)))*R-cubeAt;
 vec3 reflected=prefilter(q,rough);
 float reflWeight=haveRoom*(1.-smoothstep(.42,.92,rough));
 vec3 spec=fres*(mix((.35+metal*.70)*returned,reflected*open,reflWeight)
               +source*singleSource.z*(windowSpec*mix(vec3(1.),windowRatio*gardenStrength,gardenWeight)+.11*key));
 vec3 lit=shadeSurface(detail,macroN,L,V,fall,returned,reflected,windowSpec,areaOverPi/(range*range+.01),source*mix(vec3(1.),windowRatio*gardenStrength,gardenWeight),gate,open);
 if(s3kind.x==0.)lit=diffuse+spec;
 if(s3kind.x==0. && s3FinishEnabled>.5 && s3FinishProfile.x>.5 && s3pass==0.){
   float form=clamp(1.+.53*dot(N-macroN,L),.76,1.26);
   lit=detail.colour*(1.-metal)*(fall+returned)*form+spec;
 }
 // Thin surface reflections share the transfer field and the room probe.
 // The directional lobe follows the aperture azimuth, including on turned
 // profiles. Occlusion, tint and the roll-off still come from the host pass.
 if(s3FinishEnabled>.5 && s3FinishProfile.x>.5 && s3pass==0.){
   int category=int(s3FinishProfile.x+.1);
   bool mill=category==6;
   bool glaze=category==9;
   bool resin=category==10;
   float weight=mill?.68:glaze?1.:resin?.67:category==7?.31:category==12?.22:category==3?.13:0.;
   if(weight>0.){
     float ndv=clamp(dot(V,N),.0,1.);
     float curve=s3FinishProfile.z>.5?1.:0.;
     float bend=clamp((1.-dot(N,macroN))*4.8,0.,1.);
     float coverage=clamp(1.37-1.3*rough,.15,1.);
     vec3 incoming=max(vec3(0.),fall+returned);
     vec3 incident=mix(incoming,min(incoming*1.58,max(reflected*open,incoming*.37)),haveRoom*.36);
     vec3 tint=mill?mix(vec3(1.),sqrt(max(detail.colour,vec3(0.))),.44):vec3(1.);
     float width=.018+.20*rough*rough;
     float facingLight=dot(R.xy,L.xy)*inversesqrt(max(.0001,dot(R.xy,R.xy)*dot(L.xy,L.xy)));
     float longLobe=width*width/(width*width+max(.0,2.-2.*facingLight));
     float apertureMask=smoothstep(.04,.55,length(L.xy))*(1.-smoothstep(.46,.91,abs(N.z)));
     float sweep=curve*apertureMask*(.27*longLobe+.047*max(facingLight,0.));
     float edge=.17*pow5s(1.-ndv)+.049*sqr3(1.-ndv);
     float lip=bend*(.042+.078*max(dot(N,L),0.));
     float coating=(sweep+edge+lip)*weight*coverage;
     lit+=incident*tint*coating*detail.ao;
   }
 }

 if(dot(s3mirror,s3mirror)>.5&&haveRoom>.5&&dot(s3mirror,V)>0.)lit=textureLod(roomBounce,q,1.25).rgb*vec3(.86,.89,.87);
 if(dot(opticalNormal,opticalNormal)>.5){
  if(dot(opticalNormal,V)>0. && haveRoom>.5)
   lit=textureLod(roomBounce,q,1.25).rgb*vec3(.86,.89,.87);
  else lit=base*(fall+returned)+.04*reflected*haveRoom;
 }
 // Restrict a ceiling emitter to the actual panel, never the entire ceiling.
 vec2 rim=abs(vec2(dot(toLight,axisU),dot(toLight,axisV)))-span;
 if(pane==1. || (pane==2. && abs(dot(toLight,facing))<.14 && max(rim.x,rim.y)<0.))
  lit=source*mix(vec3(.77),base,pane==1.?.56:.12)*.078;
 if(pane==3.)lit+=source*.025*base*clamp(dot(L,-facing),0.,1.)*min(1.,areaOverPi/(.01+range*range));
 lit*=singleSource.w;
 float peak=max(lit.r,max(lit.g,lit.b));
 float knee=.66;
 if(peak>knee)lit*=(knee+(1.-knee)*(1.-exp(-(peak-knee)/(1.-knee))))/peak;
 return clamp(lit,0.,1.);
}
`
// Install only on the B copy of the single-emitter material pass.
function fields(state,room,data) {
 const {index,body,foot}=state;
 const all=index.maps,cache=new Map(),debug={value:0},bound=new Map()
 if (index.geometry!==room.doc.geometry_sha256 || body.byteLength!==index.byteLength)throw Error('Wrong PBR payload')
 function load(bytes,w,h,format,wrap){
   const tex=new T.DataTexture(bytes,w,h,format,T.UnsignedByteType)
   tex.generateMipmaps=true;tex.anisotropy=surfaceAF;tex.minFilter=T.LinearMipmapLinearFilter
   tex.magFilter=T.LinearFilter;tex.wrapS=tex.wrapT=wrap;tex.unpackAlignment=1;tex.needsUpdate=true
   return tex
 }
 function maps(id){
   if(!cache.has(id)){
     const {start,w,h}=all[id], n=w*h
     const wrap=id.startsWith('_')?T.RepeatWrapping:T.MirroredRepeatWrapping
     const a=load(new Uint8Array(body,start,n*4),w,h,T.RGBAFormat,wrap)
     const b=load(new Uint8Array(body,start+n*4,n),w,h,T.RedFormat,wrap)
     cache.set(id,[a,b])
   }
   return cache.get(id)
 }
 const surfaceAF=Math.min(8,Math.max(1,room.renderer.capabilities.getMaxAnisotropy()))
 const repaired=room.s3FittedInks
 const contact=load(new Uint8Array(foot),2048,2048,T.RedFormat,T.ClampToEdgeWrapping)
 const demo=index.scene==='scene_0002'
 const panels=new Map(index.handles.map(h=>[h.panel??h.id-(/^(chest|vanity)/.test(h.owner)?4:9),h]))
 const ground=new Map()
 for(const layer of index.layers){
    const [x,y]=layer.worldMin,[u,v]=layer.worldMax
    for(const i of layer.floorIds)ground.set(i,new T.Vector4(x,y,1/(u-x),1/(v-y)))
 }
 const mirrorNormals={}
 for(const [i,entry] of Object.entries(index.overrides))if(entry.mirror)mirrorNormals[i]=entry.mirror
 const drapes={'scene_0012':{66:1},'scene_0017':{156:2,157:3},'scene_0024':{318:4,341:4},
               'scene_0018':{1179:5},'scene_0029':{245:5,246:5}}
 const blank=Object.keys(all)[0]
 // A surface only uses the row bound to its own index and its own original map.
 const s3Enabled=room.s3FinishEnabled={value:1}
 const enhanced = room.s3SurfaceBindings = new Map()
 const sampled = new WeakSet()
 const blankSize={value:new T.Vector3(1,1,1)},blankCenter={value:new T.Vector3()}
 function applySurfaceProfile(i,mesh,r,type,mode,pane,shader,owner,name){
   const u=shader.uniforms
   const profile=new T.Vector4(0,0,0,0)
   u.s3FinishEnabled=s3Enabled; u.s3FinishProfile={value:profile}
   u.s3SolidSize=blankSize;u.s3SolidCenter=blankCenter
   const mat=mesh.material
   if(mode===10||pane||mesh.userData.optical||mesh.userData.fluidProxy||
      mat.transparent||mat.opacity<.999||mat.transmission>0||
      u.detailMode?.value>=11 || u.pkgStyle?.value?.x>=6) return
   const words=v=>String(v||'').toLowerCase().replace(/[_.-]+/g,' ').trim()
   const part=words(String(name||'').startsWith(owner+'_')?name.slice(owner.length+1):name)
   const kind=words(room.doc.assets[owner]?.kind)
   const body=kind+' '+words(owner)
   const atlas=!r?.image
   if(!atlas&&(!mode||type==='glass'||!u.m107Map?.value))return
   const coin=kind==='coin'
   const bottle=/\b(mug|bottles?|jars?|decanter|cups?|tin|tumbler|vase|pot|can|flask|shaker|canister|toiletry|perfume|dispenser|cosmetic|cleaner|carafe|pitcher|kettle)\d*\b/.test(kind)
   const vessel=bottle||/^(container|tabletop clutter|accessory|toiletries)$/.test(kind)&&
               /\b(water|juice|cola|soda|wine|bottle|jar|cosmetics?|oil|shampoo|cleaner|tin)\d*\b/.test(body+' '+part)
   const pkg=u.pkgStyle?.value?.x || 0
   const lid=(pkg===3 || vessel && /\b(lid|cap|closure|stopper|screwcap|bottlecap)\d*\b/.test(part))
   if(atlas){
     // Missing PBR rows occur on reviewed atlas art and on optical surfaces.
     // Never use the shader's first-map placeholder as an actual material.
     if(mode||/\b(glass|mirror|glazing|pane|lens|window|water|fluid|liquid|translucent|reflection|sheer)\b/.test(kind+' '+part))return
     const geo=mesh.geometry
     if(!geo.boundingBox)geo.computeBoundingBox()
     const size=geo.boundingBox.getSize(new T.Vector3())
     if(!Number.isFinite(size.lengthSq())||size.lengthSq()<1e-9)return
     u.s3SolidSize={value:size}
     u.s3SolidCenter={value:geo.boundingBox.getCenter(new T.Vector3())}
     let family='paint'
     if(coin||/\b(tin|kettle|metal|steel|aluminium|aluminum|copper|brass|nickel|chrome|thermos)\b/.test(body+' '+part))family='metal'
     else if(/\b(ceramic|stoneware|mug|cup|plate|bowl|vase|porcelain|dish|saucer|teacup)\b/.test(body+' '+part))family='ceramic'
     else if(/\b(books?|paper|carton|magazine|label|sleeve|kraft|box)\b/.test(kind+' '+part))family='paper'
     else if(/\b(towel|cloth|fabric|quilt|linen|rug|pillow)\b/.test(kind+' '+part))family='fabric'
     else if(/\b(wood|beech|oak|walnut|bamboo)\b/.test(part))family='wood'
     r={size:size.toArray(),family,image:''}
     const thread=family==='metal'?'_brush':family==='wood'?'_fibre':family==='fabric'?'_plain':'_grain'
     u.s3thread.value=maps(thread)[0]
     u.s3scale.value.y=all[thread].period
     u.s3extra.value.y=(i*73%337)/337
   }
   const family=r.family
   const ink=family==='print'||pkg===5||index.artwork?.includes(i)||
             /\b(label|decal|logo|badge|sticker|artwork|print|poster|screen|lettering|text)\b/.test(part)
   const book=family==='book'||/\b(books?|magazines?|paper stack|notebook|binder)\b/.test(kind)
   const leaf=book && /\b(pages?|leaves|fore edge|paper|textblock|pageblock|edgepaper)\b/.test(part)
   const plant=/\b(fruit|food|produce)\b/.test(kind) || /\b(plants?|potted|bouquet|vase|flower|tree|sprig|garland|twig|foliage|planter|ivy|branch|branches|floral)\b/.test(body) &&
     /\b(petals?|leaves|leaf|frond|foliage|blossom|flowers?|twig|stem|soil|needles?)\b/.test(part)
   const rubber=/\b(rubber|silicone|gasket|tyre|tire|nonstick)\b/.test(part)||r.image.includes('rubber')
   const utility=/\b(plastic|polymer|abs|vinyl|resin|switch|button|keycap|keypad|casing|outlet|plug|remote|pen|keyboard|mouse|toy|appliance|phone|adapter|charger)\b/.test(kind+' '+part)||r.image.includes('abs')
   const [x,y,z]=r.size
   const cylindrical = (coin||vessel||pkg||/\b(lathe|turned|cylinder|spun|tube|barrel|roller)\b/.test(part)) &&
       x>.003 && Math.abs(x-y)<.045*x && z>.001
   // profile = finish family, edge radius (m), radial flag, calibrated roughness.
   let f=0, bevel=0, target=atlas?(mat.roughness??.55):u.s3kind.value.y, label=''
   if(ink){f=1;target=.56;label='印刷面纤维与光泽'}
   else if(leaf){f=2;bevel=.00045;label='书口纸层与切边'}
   else if(family==='paper'||family==='book'){
     f=3;bevel=.00065;target=.63;label='装帧纸纹与压边'
   }else if(family==='fabric'||type==='wicker'&&!atlas){
     f=4;target=.82;label='纱束与纤维反光'
   }else if(plant){f=5;target=.52;label='自然表皮微纹'}
   else if(family==='metal'||pkg===4){
     f=6;bevel=coin?.00025:.00085;label=coin?'铸币细纹与金属边':'拉丝与抛光边'
     if(atlas)target=coin?.315:.34
   }else if(family==='wood'){
     f=7;bevel=.00165;target=.46;label='顺纹木纤维与漆面'
   }else if(family==='leather'||rubber){
     f=8;bevel=rubber?.0005:0;label=rubber?'橡胶细粒':'皮革细粒与柔光'
   }else if(family==='ceramic'||pkg===1){
     f=9;bevel=.00125;label='釉面与圆润边缘'
     target=atlas?.239:Math.max(.167,Math.min(.367,target*.84))
   }else if(vessel||utility||pkg===2||lid){
     f=10;bevel=.00096;label='模塑微纹与倒角'
     target=atlas?.354:Math.max(.275,Math.min(.54,target*.86))
   }else if((!atlas&&type==='wall')||family==='stone'||mode===13){
     f=11;bevel=type==='wall'?0:.00115;label='矿物细孔与哑光'
   }else {
     f=12;bevel=.00112;label='涂层细纹与边缘反射'
   }
   if(r.floor||mode===13||mode===1)bevel=0
   const grip=lid && cylindrical && !mesh.geometry.userData.vesselTeeth && !pkg && (f===6||f===10) &&
     x<.125 && z>.006 && z<1.2*x && !/\b(hinge|pump|bolt|rib|knurl|flute)\b/.test(part)
   profile.set(f,Math.min(bevel,.17*Math.min(x,y,z)),coin&&cylindrical?3:grip?2:cylindrical?1:0,target)
   for(const tex of [u.m107Map?.value, mat.map,u.pkgArt?.value,u.detailPattern?.value]){
     if(!tex?.isTexture||sampled.has(tex))continue
     sampled.add(tex)
     if(tex.anisotropy<surfaceAF){tex.anisotropy=surfaceAF;tex.needsUpdate=true}
   }
   const restore=repaired.get(i)
   if(restore&&!atlas){
     const {owner:expected,mode,texture}=restore
     if(atlas||owner!==expected)throw Error('Incorrect HD print owner '+i)
     // Preserve the original samplers for P comparison, diagnostics and
     // non-PBR views. Reusing them also stays within WebGL sampler limits.
     function select(key,active){
       const original=u[key].value
       u[key]={get value(){return u.s3FinishEnabled?.value===0||debug.value!==0||!profile.x?original:active}}
     }
     select('s3rgb',texture)
     const cloth=mode===3,thread=cloth?'_plain':'_grain'
     const [relief,pore]=maps(thread)
     select('s3thread',relief);select('s3threadAO',pore)
     const scale=u.s3scale.value.clone()
     scale.y=all[thread].period;select('s3scale',scale)
     profile.set(cloth?4:1,0,-mode,cloth?.84:mode===2?.47:.61)
     label=cloth?'还原原生 1K 织物与纱线':'还原原生 1K 印刷面与纸纹'
   }

   enhanced.set(i,{owner,label,profile,atlas})
 }

function bind(shader,i,mesh,pane) {
   const r=data.materials.parts[i], ref=r?.image, id=ref||blank, map=all[id]
   const owner=mesh.userData.owner,name=mesh.userData.part
   const [width,height]=[map.w,map.h]
   let type=map.kind,thread='_grain',scale=.12,sheen=0,normal=.5,rough=r?.roughness??.5
   let m=0,mode=7,depth=map.depth,flags=0
   if(type==='pile'){mode=1;thread='_nap';scale=.915;normal=.96;rough=.91;sheen=.71}
   if(type==='quilt'||type==='linen'||type==='weave'){
     mode=3;thread=type==='weave'?'_twill':'_plain';scale=.71;normal=.68;rough=.84;sheen=.58
     if(type==='weave'){flags=1;rough=.79;normal=.77;sheen=.49}
     if(type==='quilt'){
       if(demo && i===351){mode=2;normal=.63;scale=.9;rough=.824;sheen=.38;depth=.0051}
       else{depth=.00058;normal=.28;scale=.52;sheen=.49}
     }
   }
   if(type==='satin'||type==='wood'){
     mode=4;thread='_fibre';normal=.4;scale=.209;rough=type==='satin'?.445:.498
   }
   if(type==='metal'){
     mode=5;thread='_brush';normal=.175;scale=.133
     const polished=id.includes('chrome')
     m=polished?.93:id.includes('blackmetal')?.65:.81
     rough=polished?.222:id.includes('brass')?.327:.274
     if(id.includes('blackmetal'))rough=.38
   }
   if(type==='wall'){mode=6;scale=.33;normal=.41;rough=.78}
   if(type==='wicker'){mode=8;normal=.63;thread='_fibre';scale=.43;rough=.62}
   if(type==='print'){mode=9;scale=.05;normal=.02}
   if(type==='glass'){mode=7;scale=.01;normal=.01;rough=id.includes('screen')?.116:.19;m=.03}
   if(demo && (345===i||346===i)){thread='_twill';scale=.66;normal=.54;mode=3;rough=.8;sheen=.57;m=0}
   if(owner==='radiator'){mode=7;m=0;rough=.40;scale=.13;normal=.07}
   if(owner==='underbag'){mode=7;m=0;rough=.37;scale=.12;normal=.12}
   if(/grout/.test(name)){mode=6;rough=.76}
   if(/\btile/.test(name)){mode=7;rough=.38;normal=.105}
   if(/reed/.test(name)){mode=7;m=0;rough=.58}
   if(/insulated|wire/.test(name)){mode=7;m=0;rough=.48}
   if(id.includes('rubber')){mode=7;m=0;rough=.72}
   if(demo && (i===418||i===421)){flags=i===418?2:3;normal=.65;scale=.76}
   const drape=drapes[index.scene]?.[i]||0
   if(!demo){
     if(r?.family==='paper'||type==='print'||type==='paper'){
       mode=9;normal=.028;scale=.05;m=0;depth=.00004;sheen=0
     }else if(r?.family==='fabric' && ![1,3,8].includes(mode)){
       mode=3;normal=.56;scale=.6;thread='_plain';rough=.8;sheen=.45;m=0
     }else if((type==='metal'&&r?.family!=='metal')||(type==='weave'&&r?.family==='leather')||
               (type==='satin'&&r?.family==='ceramic')||(r?.family==='wood'&&type==='coated')){
       mode=7;rough=r.roughness??.48;m=0;normal=.16;scale=.15;sheen=0
     }
     if(type==='pile'&&!ground.has(i)){
       mode=11;normal=.69;rough=.88;scale=.7;sheen=.52
     }
     if(drape){
       mode=12;depth=.0038;normal=.61;scale=.8;thread='_plain';rough=.827;sheen=.42;m=0
     }
     if(ground.has(i)&&type!=='pile'){
       mode=13;sheen=0;m=0
       if(type==='wood'||type==='satin'){normal=.47;scale=.23;rough=.51;thread='_fibre'}
       else {normal=.27;scale=.19;rough=r?.roughness??.56;thread='_grain'}
     }
     if(mode===7&&type==='coated'&&r?.family==='leather'){normal=.42;scale=.41;rough=.55}
   }
   if(mode===4 && index.overrides[i]?.roughness!=null)rough=index.overrides[i].roughness
   if (index.artwork.includes(i)) {mode=9;flags=7;depth=.00003;rough=.65;m=0;normal=.024}
   if(!ref||pane===1||pane===2)mode=0
   if(i in mirrorNormals)mode=10
   const [nrh,ao]=maps(id),[u,v]=maps(thread)
   let rgb=shader.uniforms.m107Map?.value
   if(mesh.userData.optical&&!rgb&&mode!==10)mode=0
   if(rgb && ref){
     if(rgb.image.width!==width||rgb.image.height!==height)throw Error('PBR source mismatch on '+name)
     if(rgb.wrapS!==T.MirroredRepeatWrapping){
       rgb.wrapS=rgb.wrapT=T.MirroredRepeatWrapping;rgb.needsUpdate=true
     }
   }else if(ref&&mode!==0&&mode!==10)throw Error('Missing RGB sampler '+i)
   const h=panels.get(i)
   if(h&&h.owner!==owner)throw Error('Incorrect lever binding '+i)
   Object.assign(shader.uniforms,{
     handleAxis:{value:h?new T.Vector4(...h.axis,h.radius):new T.Vector4(0,0,0,0)},
     handleUp:{value:h?new T.Vector4(...h.up,h.height):new T.Vector4(0,0,0,0)},
     handleCentre:{value:h?new T.Vector4(...h.center,h.span/2):new T.Vector4(0,0,0,0)},
     s3nrh:{value:nrh},s3ao:{value:ao},s3rgb:{value:rgb||nrh},s3thread:{value:u},s3threadAO:{value:v},
     s3foot:{value:contact},s3ground:{value:ground.get(i)||new T.Vector4(0,0,0,0)},s3drape:{value:drape},
     s3kind:{value:new T.Vector4(mode,rough,m,normal)},s3scale:{value:new T.Vector4(depth,mode===2?.21:all[thread].period,scale,sheen)},
     s3extra:{value:new T.Vector4(map.ref,(r?.seed||0)%337/337,r?.amount??0,flags)},
     s3mirror:{value:new T.Vector3(...(mirrorNormals[i]||[0,0,0]))},s3pass:debug
   })
   room.hd.bind(i,shader)
   applySurfaceProfile(i,mesh,r,type,mode,pane,shader,owner,name)
   bound.set(i,{drape,ground:ground.has(i),id:ref||'',owner,name,mode,thread,rough,m})
   // Capture the unprocessed atlas sample before the legacy detail stage.
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nvec3 sRaw=diffuseColor.rgb;')
   const coords=rgb?'m107Point,m107Size':'s3SolidPoint,s3SolidSize'
   shader.fragmentShader=shader.fragmentShader.replace('singleWindow(diffuseColor.rgb,normal,roughnessFactor,metalnessFactor)','singleWindow(diffuseColor.rgb,normal,roughnessFactor,metalnessFactor,sRaw,'+coords+')')
 }
 return {bind,bound,debug,dispose(){for(const a of cache.values())for(const tex of a)tex.dispose();contact.dispose()}}
}


// S3 live visibility v1. Fixed walls/fixtures stay in transport. One depth
// atlas contains the real moving triangles from the emitter and from above.
// This pass is independent of three.js lights and the PBR program overrides.
function s3Visibility(room,cfg) {
 const renderer=room.renderer, V=T.Vector3
 const ids=cfg.liveVisibility.casters, tracked=[], weights=new WeakMap()
 const transparent=new Set([...cfg.transparent,...cfg.diffuse,...cfg.lamp.ids])
 const lo=new V().fromArray(cfg.low),hi=new V().fromArray(cfg.high)
 const centre=lo.clone().lerp(hi,.5),lamp=new V().fromArray(cfg.lamp.center)
 const key=lamp.sub(centre)
 if(key.length()<.05)key.set(0,0,1)
 if(cfg.lamp.kind==='window')key.z=Math.max(key.z,.42*Math.hypot(key.x,key.y))
 else key.z=Math.max(key.z,.4)
 const n=Math.min(renderer.capabilities.maxTextureSize>>1,2048)
 const rt=new T.WebGLRenderTarget(n*2,n,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false})
 rt.depthTexture=new T.DepthTexture(2*n,n,T.UnsignedIntType)
 rt.depthTexture.minFilter=rt.depthTexture.magFilter=T.NearestFilter
 const count=ids.length,scene=new T.Scene()
 const material=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
 const geo=new T.BufferGeometry(),occluder=new T.Mesh(geo,material)
 occluder.frustumCulled=false
 scene.add(occluder)
 const views=[key.normalize(),new V(0,0,1)].map(dir=>{
  const cam=new T.OrthographicCamera(-1,1,1,-1,.01,50)
  cam.up.set(0,Math.abs(dir.z)>.96?1:0,Math.abs(dir.z)>.96?0:1)
  cam.position.copy(centre).addScaledVector(dir,lo.distanceTo(hi)+2)
  cam.lookAt(centre);cam.updateMatrixWorld(true)
  const box=new T.Box3(lo.clone(),hi.clone()).applyMatrix4(cam.matrixWorldInverse).expandByScalar(.32)
  cam.left=box.min.x;cam.right=box.max.x;cam.top=box.max.y;cam.bottom=box.min.y
  cam.near=Math.max(.01,-box.max.z);cam.far=-box.min.z
  cam.updateProjectionMatrix()
  const mat=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
  const range=new T.Vector4(cam.right-cam.left,cam.top-cam.bottom,cam.far-cam.near,1/n)
  return {cam,mat,range}
 })
 const uniforms={s3Depth:{value:rt.depthTexture},s3Key:{value:views[0].mat},s3Down:{value:views[1].mat},s3KeySize:{value:views[0].range},s3DownSize:{value:views[1].range}}
 const fallback={value:0}
 room.scene.updateMatrixWorld(true)
 for(const i of ids){
  const mesh=room.surfaces[i]
  if(!mesh)throw Error('Bad live caster index '+i)
  const m=mesh.matrixWorld.clone(),fade={value:0}
  weights.set(mesh,fade)
  tracked.push({mesh,rest:m,fade,cast:!transparent.has(i),previous:null,offset:0,count:0})
 }
 let dirty=true,buffer,attribute,frames=0,total=0
 // Rigid CAD parts share their position/index buffers with the shadow pass.
 // Never append to room.surfaces: transport UVs and part IDs are immutable.
 const robotParts=[]
 function setRobot(root){
  for(const {proxy} of robotParts)scene.remove(proxy)
  robotParts.length=0
  root?.traverse(mesh=>{
   if(!mesh.isMesh||!mesh.castShadow)return
   const proxy=new T.Mesh(mesh.geometry,material)
   proxy.matrixAutoUpdate=false
   scene.add(proxy)
   robotParts.push({mesh,proxy})
  })
  dirty=true
 }
 function update(){
  room.scene.updateMatrixWorld(true)
  for(const {mesh,proxy} of robotParts){
   if(!proxy.matrix.equals(mesh.matrixWorld)){
    proxy.matrix.copy(mesh.matrixWorld)
    proxy.matrixWorldNeedsUpdate=true
    dirty=true
   }
  }
  let next=0,layout=false
  for(const a of tracked){
   const mesh=a.mesh,g=mesh.geometry,p=g.attributes.position,ix=g.index
   const len=a.cast?(ix?ix.count:p.count):0
   if(a.count!==len||a.offset!==next)layout=true
   a.count=len;a.offset=next;next+=len
   const m=mesh.matrixWorld.elements
   let diff=0
   if(a.previous)for(let k=0;k<16;k++)diff=Math.max(diff,Math.abs(m[k]-a.previous[k]))
   const ver=(p.data||p).version
   a.changed=!a.previous||a.attribute!==p||a.ix!==ix||a.ver!==ver||diff>.00008
   if(!a.changed)continue
   a.attribute=p;a.ix=ix;a.ver=ver
   if(!a.previous)a.previous=m.slice()
   else for(let k=0;k<16;k++)a.previous[k]=m[k]
   const b=a.rest.elements
   let rot=0
   for(const k of [0,1,2,4,5,6,8,9,10])rot+=Math.abs(m[k]-b[k])
   const travel=Math.hypot(m[12]-b[12],m[13]-b[13],m[14]-b[14])
   a.fade.value=Math.min(1,travel*4+rot*.38)
  }
  if(!attribute||buffer.length<next*3){
   buffer=new Float32Array(next*3)
   if(attribute)geo.dispose()
   attribute=new T.BufferAttribute(buffer,3).setUsage(T.DynamicDrawUsage)
   geo.setAttribute('position',attribute)
   layout=true
  }
  total=next;geo.setDrawRange(0,total)
  // Changes in the pose, selected mesh or flex buffers invalidate both views.
  // Original hidden simulation meshes remain proxies for HD replacements.
  let start=-1,end=0
  if(attribute.clearUpdateRanges)attribute.clearUpdateRanges()
  for(const a of tracked){
   if(!a.count||(!layout&&!a.changed))continue
   const mat=a.previous,p=a.attribute,ix=a.ix
   let w=a.offset*3
   for(let j=0;j<a.count;j++){
    const k=ix?ix.getX(j):j,x=p.getX(k),y=p.getY(k),z=p.getZ(k)
    buffer[w++]=mat[0]*x+mat[4]*y+mat[8]*z+mat[12]
    buffer[w++]=mat[1]*x+mat[5]*y+mat[9]*z+mat[13]
    buffer[w++]=mat[2]*x+mat[6]*y+mat[10]*z+mat[14]
   }
   if(start<0)start=a.offset*3
   if(attribute.addUpdateRange&&a.offset*3-end>1000&&end>start){
    attribute.addUpdateRange(start,end-start);start=a.offset*3
   }
   end=w;dirty=true
  }
  if(!dirty&&!layout)return
  if(start>=0&&attribute.addUpdateRange)attribute.addUpdateRange(start,end-start)
  attribute.needsUpdate=true
  const prev=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel(),clear=renderer.autoClear,xr=renderer.xr.enabled
  try{
   renderer.xr.enabled=false;renderer.autoClear=false
   for(let j=0;j<2;j++){
    rt.viewport.set(j*n,0,n,n)
    renderer.setRenderTarget(rt)
    if(!j)renderer.clear(true,true,false)
    renderer.render(scene,views[j].cam)
   }
   frames++;dirty=false
  }finally{
   renderer.setRenderTarget(prev,face,level);renderer.autoClear=clear;renderer.xr.enabled=xr
  }
 }
 return {update,setRobot,bind(s,m){Object.assign(s.uniforms,uniforms,{s3Travel:weights.get(m)||fallback})},
   stats:()=>({frames,robotParts:robotParts.length,parts:count,triangles:total/3,resolution:n}),dispose(){rt.dispose();material.dispose();geo.dispose()}}
}


export function daylight(room,data,cfg,uvBytes,fieldBytes,profile,maps){
 const local={...data,materials:{...data.materials,parts:{...data.materials.parts}}}
 for(const [key,row] of Object.entries(maps.index.overrides)){
   if(!row.image && row.roughness==null)continue
   const {mirror,reason,...params}=row
   if(!local.materials.parts[key] || (row.image && !local.materials.images[row.image]))throw Error("Invalid surface override "+key)
   local.materials.parts[key]={...local.materials.parts[key],...params}
 }
 data=local
 const finish=fields(maps,room,data)
 if(room.doc.geometry_sha256!==cfg.geometry)throw Error('Single-light geometry mismatch')
 const uv=new Uint16Array(uvBytes),field=new Uint8Array(fieldBytes)
 if(uv.length!==cfg.vertices*2 || field.length!==cfg.width*cfg.height*4)throw Error('Transfer length mismatch')
 const atlas=new T.DataTexture(field,cfg.width,cfg.height,T.RGBAFormat,T.UnsignedByteType)
 atlas.minFilter=atlas.magFilter=T.LinearFilter;atlas.needsUpdate=true
 room.scene.environment=null
 room.scene.environmentIntensity=0
 room.scene.traverse(l=>{if(l.isLight)l.intensity=0})
 room.renderer.shadowMap.enabled=false
 let cursor=0
 for(const mesh of room.surfaces){
  const size=mesh.geometry.attributes.position.count*2
  mesh.geometry.setAttribute('dayCoord',new T.BufferAttribute(uv.subarray(cursor,cursor+size),2));cursor+=size
 }
 if(cursor!==uv.length)throw Error('Surface ordering mismatch')
 const lamp=cfg.lamp,axisU=new T.Vector3(...lamp.u),axisV=new T.Vector3(...lamp.v)
 const span=new T.Vector2(axisU.length(),axisV.length())
 const singleSource=new T.Vector4(),singleShape=new T.Vector4()
 const singleTint=new T.Vector3(),returnTint=new T.Vector3()
 const backs=new Map()
 const mirrors=new Map((room.doc.mirror_panels||[]).map(s=>{
  const m=room.surfaces.find(m=>m.userData.owner===s.owner && m.userData.part===s.part)
  const n=new T.Vector3(...s.normal).applyAxisAngle(new T.Vector3(0,0,1),room.doc.assets[s.owner].yaw||0)
  return [m,n.normalize()]
 }))
 const cubeTarget=new T.WebGLCubeRenderTarget(512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,type:T.UnsignedByteType})
 const cube=new T.CubeCamera(.018,40,cubeTarget);cube.position.fromArray(profile.capture)
 const uniforms={singleSource:{value:singleSource},singleShape:{value:singleShape},singleTint:{value:singleTint},returnTint:{value:returnTint},roomBounce:{value:null},haveRoom:{value:0},transport:{value:atlas},aperture:{value:new T.Vector3(...lamp.center)},span:{value:span},axisU:{value:axisU.normalize()},axisV:{value:axisV.normalize()},facing:{value:new T.Vector3(...lamp.normal).normalize()},areaOverPi:{value:cfg.area/Math.PI},cavity:{value:0},roomMin:{value:new T.Vector3(...cfg.low)},roomMax:{value:new T.Vector3(...cfg.high)},cubeAt:{value:cube.position}}
 const backdrop=room.scene.background
 function update(p){
  const s=p.single
  room.scene.background=p.levels[1]>0?backdrop:new T.Color(0)
  singleSource.set(p.levels[1],s.returnFraction,s.gloss,p.white[3])
  singleShape.set(p.ao[3],p.ao[0],p.ao[1],1)
  singleTint.fromArray(s.tint)
  returnTint.fromArray(s.returnTint)
  uniforms.cavity.value=s.cavity
 }
 update(profile)
 const neutral=Object.fromEntries(data.binding.keys.map((k,i)=>[String(i+1),[1,0,0,0,1]]))
 const pr=room.s3Probe;
 Object.assign(uniforms,{outlook:{value:pr.tex},gardenMean:{value:pr.mean},gardenForward:{value:pr.forward},gardenRight:{value:pr.right},gardenUp:{value:pr.up},gardenTan:{value:pr.tan},gardenWeight:{value:0},gardenStrength:{value:1},retainWarm:{value:.65}})
 const base=make107(room,{...data,stages:[],response:neutral,confidence:null,probes:{...data.probes,strength:0}})
 const patched=new WeakSet(),unhandled=new Set()
 const liveVisibility=s3Visibility(room,cfg);room.liveVisibility=liveVisibility;
 function pass(r,camera,draw){liveVisibility.update();return base(r,camera,()=>{
  const restored=[]
  try{
   for(let i=0;i<r.surfaces.length;i++){
    const mesh=r.surfaces[i]
    if(mesh.material===mesh.userData.original && mesh.material.isMeshStandardMaterial){
     if(!backs.has(mesh))backs.set(mesh,mesh.material.clone())
     restored.push([mesh,mesh.material]);mesh.material=backs.get(mesh)
    }
    const mat=mesh.material
    if(!mat.isMeshStandardMaterial){if(!mesh.userData.optical)unhandled.add(i);continue}
    if(patched.has(mat))continue
    patched.add(mat)
    const prev=mat.onBeforeCompile,key=mat.customProgramCacheKey()
    mat.customProgramCacheKey=()=>key+':s3-outside-v1-material-v4'
    mat.onBeforeCompile=function(s,renderer){
     prev.call(this,s,renderer)
     const pane=lamp.ids.includes(i)?(lamp.kind==='lamp'?2:1):(cfg.diffuse.includes(i)?3:0)
     liveVisibility.bind(s,mesh);
     Object.assign(s.uniforms,uniforms,{opticalNormal:{value:mirrors.get(mesh)||new T.Vector3()},pane:{value:pane}})
     s.vertexShader=vertex+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+transfer)
     s.fragmentShader=shade+s.fragmentShader.replace('#include <opaque_fragment>','outgoingLight=singleWindow(diffuseColor.rgb,normal,roughnessFactor,metalnessFactor);\n#include <opaque_fragment>')
     finish.bind(s,i,mesh,s.uniforms.pane.value)
    }
    mat.needsUpdate=true
   }
   return draw()
  }finally{for(const [mesh,original] of restored)mesh.material=original}
 })}
 function reflections(){
  uniforms.roomBounce.value=null;uniforms.haveRoom.value=0
  pass(room,cube.children[0],()=>cube.update(room.renderer,room.scene))
  uniforms.roomBounce.value=cubeTarget.texture;uniforms.haveRoom.value=1
 }
 pass.fields=finish
 pass.controls=(weight,strength,warmth)=>{uniforms.retainWarm.value=warmth;uniforms.gardenWeight.value=weight;uniforms.gardenStrength.value=strength}
 pass.reprobe=reflections
 pass.reflection=cubeTarget.texture
 pass.dispose=()=>{liveVisibility.dispose();finish.dispose();for(const m of backs.values())m.dispose();backs.clear();base.dispose();atlas.dispose();cubeTarget.dispose()}
 pass.update=p=>{update(p);reflections()}
 pass.unhandled=unhandled
 reflections()
 return pass
}
