// A shared camera drives the baked RGB cubemap and the reconstructed triangles.
// Vectors and vertex normals use world coordinates, with +Z pointing up.
const roomVertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in float id;
layout(location=2) in vec3 normal;
uniform vec3 eye;
uniform mat3 basis;
uniform vec2 extent;
out vec3 worldNormal;
out vec3 bary;
flat out float instance;
void main() {
  vec3 p = transpose(basis) * (position * .001 - eye);
  const float near = .018, far = 45.;
  gl_Position = vec4(p.xy / extent, -((far+near)*p.z+2.*far*near)/(far-near), -p.z);
  worldNormal = normal;
  bary = vec3(0.);
  bary[gl_VertexID % 3] = 1.;
  instance = id;
}`;
const roomFragment = `#version 300 es
precision highp float;
in vec3 worldNormal;
in vec3 bary;
flat in float instance;
uniform int mode;
out vec4 color;
vec3 depthColor(float z) {
  float t = clamp(log2(6. / z) / 3.55, 0., 1.);
  vec3 c = mix(vec3(.11,.085,.45),vec3(.025,.39,1.), smoothstep(.0,.35,t));
  c = mix(c,vec3(.035,.86,.79),smoothstep(.22,.59,t));
  c = mix(c,vec3(1.,.89,.18),smoothstep(.56,.78,t));
  return mix(c,vec3(.96,.19,.11),smoothstep(.75,1.,t));
}
void main(){
  vec3 n = normalize(worldNormal);
  if (mode == 1) {
    color = vec4(depthColor(1. / gl_FragCoord.w),1.);
  } else if (mode == 2) {
    vec3 gradient = max(fwidth(bary), vec3(1.e-6));
    vec3 edge = smoothstep(vec3(0.), gradient * .95, bary);
    float fill = min(edge.x,min(edge.y,edge.z));
    float diffuse = dot(n,normalize(vec3(.25,.42,.87))) * .15 + .82;
    color = vec4(mix(vec3(.20,.25,.32),vec3(.94,.97,1.) * diffuse,fill),1.);
  } else if (mode == 3) {
    color = vec4(n * .5 + .5,1.);
  } else {
    float hue = fract(instance * .618033989);
    float value = .70 + .24 * fract(instance * .75487766);
    color = vec4(value * (.67 + .33*cos(6.283185*(hue+vec3(0.,.66667,.33333)))),1.);
  }
}`;
const skyVertex = `#version 300 es
uniform vec2 extent;
uniform mat3 basis;
out vec3 ray;
void main(){
  vec2 corner = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  ray = basis * vec3(corner * extent, -1.);
  gl_Position = vec4(corner,0.,1.);
}`;
const skyFragment = `#version 300 es
precision highp float;
in vec3 ray;
uniform samplerCube rgb;
out vec4 color;
void main(){color=texture(rgb,ray);}`;

function program(gl, vs, fs) {
  const handle = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(handle, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
  const loc = key => gl.getUniformLocation(handle, key);
  return {handle, basis:loc('basis'), extent:loc('extent'), eye:loc('eye'), mode:loc('mode')};
}

async function asset(name, signal, priority = 'auto') {
  const response = await fetch('assets/gallery/' + name + (/^vistasim-(036|048|055|062)[.-]/.test(name) ? '?v=2' : ''), {signal, priority});
  if (!response.ok) throw Error('Could not load ' + name);
  return response;
}

// A small sheet makes the panorama draggable before the six full faces arrive.
async function loadQuickCube(key, signal) {
  const response = await asset(key + '-quick.webp', signal);
  const sheet = await createImageBitmap(await response.blob());
  const side = sheet.width / 3;
  try {
    return await Promise.all(Array.from({length:6}, (_,i) =>
      createImageBitmap(sheet, (i%3)*side, Math.floor(i/3)*side, side, side)));
  } finally {
    sheet.close();
  }
}

async function loadCube(key, signal) {
  return Promise.all(['px','nx','py','ny','pz','nz'].map(async face => {
    const result = await asset(key + '-' + face + '.webp', signal, 'low');
    return createImageBitmap(await result.blob());
  }));
}

async function loadMesh(key, signal) {
  const response = await asset(key + '.bin.gz', signal);
  const bytes = await response.arrayBuffer();
  // Some hosts set Content-Encoding on .gz and the browser inflates it.
  const compressed = new DataView(bytes).getUint16(0) === 0x1f8b;
  const data = compressed
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes;
  const vertices = new DataView(data).getUint32(0,true);
  const packed = new Uint32Array(data,4,vertices*3);
  const indices = new Uint32Array(data,4+vertices*12);
  // Unroll once to assign per-corner barycentrics for antialiased wireframes.
  const corners = new Uint32Array(indices.length*3);
  for (let i=0; i<indices.length; ++i) {
    const j = indices[i]*3;
    corners[i*3] = packed[j];
    corners[i*3+1] = packed[j+1];
    corners[i*3+2] = packed[j+2];
  }
  return corners;
}

export async function createRoomViewer(canvas) {
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:true, powerPreference:'low-power'});
  if (!gl) throw Error('WebGL 2 unavailable');
  const sky = program(gl, skyVertex, skyFragment);
  const room = program(gl, roomVertex, roomFragment);
  const cameras = await (await asset('cameras.json?v=0.1.0-2')).json();
  const tex = gl.createTexture(), cube = gl.TEXTURE_CUBE_MAP;
  gl.bindTexture(cube,tex);
  for (const dim of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R]) {
    gl.texParameteri(cube,dim,gl.CLAMP_TO_EDGE);
  }
  gl.texParameteri(cube,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.vertexAttribPointer(0,3,gl.SHORT,false,12,0);
  gl.vertexAttribPointer(1,1,gl.UNSIGNED_SHORT,false,12,6);
  gl.vertexAttribPointer(2,3,gl.BYTE,true,12,8);
  for (let i=0; i<3; ++i) gl.enableVertexAttribArray(i);
  gl.bindVertexArray(null);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(.07,.08,.10,1);

  let revision = 0, key, camera, mode = 0, count = 0, rgb, mesh, task;
  let yaw, pitch, fov, frame, drag, ready = false;
  const goal = {};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function home(snap = false) {
    const {mat} = camera;
    goal.yaw = Math.atan2(mat[1][0],mat[0][0]);
    goal.pitch = Math.asin(mat[2][2]);
    goal.fov = camera.fov;
    if (snap) {
      yaw = goal.yaw; pitch = goal.pitch; fov = goal.fov;
    } else {
      goal.yaw += Math.round((yaw-goal.yaw)/(2*Math.PI)) * 2*Math.PI;
      requestDraw();
    }
  }
  function requestDraw() {
    if (!frame && ready) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = null;
    if (!ready) return;
    const smooth = motion.matches ? 1 : drag ? .78 : .24;
    yaw += (goal.yaw-yaw)*smooth;
    pitch += (goal.pitch-pitch)*smooth;
    fov += (goal.fov-fov)*smooth;
    if (Math.max(Math.abs(goal.yaw-yaw),Math.abs(goal.pitch-pitch),Math.abs(goal.fov-fov))>.00005) requestDraw();
    const dpr = Math.min(2,devicePixelRatio);
    const w = Math.round(canvas.clientWidth*dpr), h = Math.round(canvas.clientHeight*dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = mode === 0 ? sky : room;
    gl.useProgram(p.handle);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    gl.uniformMatrix3fv(p.basis,false,[cy,sy,0, -sy*sp,cy*sp,cp, sy*cp,-cy*cp,sp]);
    const half = Math.tan(fov*Math.PI/360);
    gl.uniform2f(p.extent,half*w/h,half);
    if (mode === 0) {
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES,0,3);
    } else {
      const {mat} = camera;
      gl.uniform3f(p.eye,mat[0][3],mat[1][3],mat[2][3]);
      gl.uniform1i(p.mode,mode);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES,0,count);
    }
  }
  async function show(next, layer) {
    const request = ++revision;
    if (next !== key) {
      task?.abort();
      task = new AbortController();
      key = next;
      ready = false;
      rgb = mesh = null;
      camera = cameras[key];
      home(true);
    }
    const {signal} = task;
    if (layer === 0) {
      const upload = faces => {
        faces.forEach((face,i) => {
          if (!signal.aborted) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,face);
          face.close();
        });
        if (!signal.aborted) {
          gl.generateMipmap(cube);
          requestDraw();
        }
      };
      rgb ??= loadQuickCube(next,signal).then(faces => {
        upload(faces);
        if (signal.aborted) return;
        // An upgrade must not reset the camera or replace a newly selected room.
        loadCube(next,signal).then(upload).catch(error => {
          if (!signal.aborted) console.warn('Using the preview panorama',error);
        });
      }, () => loadCube(next,signal).then(upload));
      await rgb;
    } else {
      mesh ??= loadMesh(key,signal).then(corners=>{
        if (signal.aborted) return;
        gl.bufferData(gl.ARRAY_BUFFER,corners,gl.STATIC_DRAW);
        count = corners.length/3;
      });
      try {
        await mesh;
      } catch (error) {
        if (!signal.aborted) mesh = null;
        throw error;
      }
    }
    if (signal.aborted || revision !== request) return;
    mode = layer;
    ready = true;
    requestDraw();
  }

  function rotate(dx,dy) {
    goal.yaw += dx;
    goal.pitch = Math.max(-1.55,Math.min(1.55,goal.pitch+dy));
    requestDraw();
  }
  function zoom(step) {
    goal.fov = Math.min(90,Math.max(25,goal.fov+step));
    requestDraw();
  }
  canvas.addEventListener('pointerdown', event=>{
    if (!ready || !event.isPrimary || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = {x:event.clientX,y:event.clientY,pending:event.pointerType==='touch'};
  });
  canvas.addEventListener('pointermove', event=>{
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    // Let a vertical swipe scroll the page without nudging the camera.
    if (drag.pending) {
      if (Math.max(Math.abs(dx),Math.abs(dy))<8) return;
      if (Math.abs(dy)>Math.abs(dx)) { drag=null; return; }
      drag.pending=false;
    }
    const unit = 2*Math.tan(fov*Math.PI/360)/canvas.clientHeight;
    rotate(dx*unit,-dy*unit);
    drag.x=event.clientX; drag.y=event.clientY;
  });
  canvas.addEventListener('lostpointercapture', ()=>{drag=null;});
  canvas.addEventListener('keydown', event=>{
    if (!ready || event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key;
    if (key === '0' || key === 'Home') home();
    else if (key === '+' || key === '=') zoom(-8);
    else if (key === '-') zoom(8);
    else if (key === 'ArrowLeft') rotate(.12,0);
    else if (key === 'ArrowRight') rotate(-.12,0);
    else if (key === 'ArrowUp') rotate(0,-.12);
    else if (key === 'ArrowDown') rotate(0,.12);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  new ResizeObserver(requestDraw).observe(canvas);
  return {show, reset:()=>home(), zoom};
}
