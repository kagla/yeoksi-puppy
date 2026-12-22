// 장면을 만드는 데 두루 쓰는 도구: 화면 크기, 카메라, 끌어서 돌리기, 하늘, 물, 사람, 부품 합치기.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';


const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

// views: 이름마다 { t: 바라보는 점, a: 옆 각도, p: 위아래 각도, r: 거리, m: 좁은 화면에서 거리에 곱할 값 }
export function stage(canvas, { still = false, onLost, fov = 28, far = 420, views, view, offset, limit = [0.45, 0.5], intro = {} }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov, 1, 0.5, far);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const mats = new Map();
  const mat = (color, roughness = 0.85, extra) => {
    const key = color + '/' + roughness + JSON.stringify(extra || 0);
    if (!mats.has(key)) mats.set(key, new T.MeshStandardMaterial({ color, roughness, ...extra })); return mats.get(key);
  };
  const m = (c) => (typeof c === 'number' ? mat(c) : c);
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = scene, cast = true) => { const o = new T.Mesh(geometry, m(material)); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };
  const box = (w, h, d, color, x, y, z, parent, cast) => add(new T.BoxGeometry(w, h, d), color, x, y, z, parent, cast);
  const soft = (w, h, d, color, x, y, z, parent, r = 0.04) => add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), color, x, y, z, parent);
  const cyl = (r1, r2, h, color, x, y, z, parent, n = 14, cast) => add(new T.CylinderGeometry(r1, r2, h, n), color, x, y, z, parent, cast);
  const ball = (r, color, x, y, z, parent, cast) => add(new T.SphereGeometry(r, 14, 10), color, x, y, z, parent, cast);
  const tube = (pts, r, color, parent = scene, n = 16, cast = true) => add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), n, r, 6), color, 0, 0, 0, parent, cast);
  // 두 점을 잇는 막대
  const rod = (a, b, r, color, parent = scene) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), o = add(new T.CylinderGeometry(r, r, A.distanceTo(B), 8), color, 0, 0, 0, parent); o.position.copy(A).lerp(B, 0.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return o; };
  const group = (x = 0, y = 0, z = 0, turn = 0, parent = scene) => { const g = new T.Group(); g.position.set(x, y, z); g.rotation.y = turn; parent.add(g); return g; };
  const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  const glow = paint(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const halo = (x, y, z, size, color, parent = scene) => { const s = new T.Sprite(new T.SpriteMaterial({ map: glow, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false })); s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s); return s; };
  const shine = (color, extra) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.6, ...extra });

  /* 하늘: 위, 가운데, 아래 색과 해, 별 */
  const sky = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Color() }, dir: { value: new T.Vector3(0, 1, 0) }, size: { value: 0.03 }, stars: { value: 0 }, cloud: { value: 0 }, cloudCol: { value: new T.Color(1, 1, 1) }, time: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 top,mid,low,sun,dir,cloudCol;uniform float size,stars,cloud,time;${NOISE}
    void main(){vec3 n=normalize(d);float h=n.y;vec3 c=mix(low,mid,smoothstep(-.02,.1,h));c=mix(c,top,smoothstep(.1,.55,h));
    float a=acos(clamp(dot(n,normalize(dir)),-1.,1.));c+=sun*(smoothstep(size,size*.82,a)*1.6+.35*exp(-a*7.)+.14*exp(-a*2.2));
    if(cloud>0.&&h>0.){vec2 q=n.xz/(h+.16)*1.5+vec2(time*.006,0.);float f=noise(q)*.55+noise(q*2.1)*.28+noise(q*4.3)*.17;c=mix(c,cloudCol,smoothstep(.52,.8,f)*cloud*smoothstep(.0,.12,h));}
    if(stars>0.&&h>0.){vec2 g=vec2(atan(n.x,n.z)*70.,asin(h)*75.);vec2 i=floor(g),f=fract(g)-.5;float r=hash(i);vec2 o=vec2(hash(i+7.),hash(i+13.))-.5;float s=smoothstep(.13*r+.04,0.,length(f-o*.6))*step(.8,r);
    float band=noise(n.xz*3.+n.y*4.);float way=exp(-pow((n.x*.75+n.y*.55-.12)*3.2,2.))*(.35+.65*noise(n.xy*9.))*band;c+=stars*(s*(.6+.4*sin(time*1.5+r*90.))*vec3(1.,.97,.9)+way*vec3(.16,.2,.32))*smoothstep(0.,.12,h);}
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const dome = new T.Mesh(new T.SphereGeometry(200, 40, 24), sky); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);

  /* 물: 깊이는 deep(x, z) 가 돌려준다. 가까울수록 촘촘한 판을 쓴다 */
  const water = ({ deep, size = 380, power = 2.4, n = 170, x = 0, z = 0, scale = 1, y = 0, shape }) => {
    const g = shape || new T.PlaneGeometry(2, 2, n, n); if (!shape) { g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), power) * size; p.setXYZ(i, x + f(p.getX(i)), 0, z + f(p.getZ(i))); } }
    const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = deep(p.getX(i), p.getZ(i)); g.setAttribute('dep', new T.BufferAttribute(a, 1));
    const w = new T.ShaderMaterial({ uniforms: { time: { value: 0 }, dark: { value: new T.Color() }, light: { value: new T.Color() }, top: sky.uniforms.top, mid: sky.uniforms.mid, low: sky.uniforms.low, sun: { value: new T.Color() }, dir: { value: new T.Vector3(0, 1, 0) }, foam: { value: new T.Color(1, 1, 1) }, k: { value: scale }, flow: { value: new T.Vector2(0, 0) }, rough: { value: 1 } },
      vertexShader: 'attribute float dep;varying vec3 P;varying float D;void main(){D=dep;vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 P;varying float D;uniform float time,k,rough;uniform vec2 flow;uniform vec3 dark,light,top,mid,low,sun,dir,foam;${NOISE}
      float H(vec2 p){float t=time;return noise(p*.55+vec2(t*.35,t*.2))*.9+noise(p*1.3-vec2(t*.5,t*.12))*.42+noise(p*3.1+vec2(-t*.4,t*.7))*.16+sin(p.y*.5+p.x*.22+t*.9)*.24;}
      void main(){vec2 q=P.xz*k+flow*time;float dist=length(cameraPosition-P),fade=rough/(1.+dist*dist*.00012),e=.09;
      float h=H(q);vec3 n=normalize(vec3((h-H(q+vec2(e,0.)))/e*.2*fade,1.,(h-H(q+vec2(0.,e)))/e*.2*fade));vec3 V=normalize(cameraPosition-P);float F=.03+.97*pow(1.-max(dot(n,V),0.),4.2);
      vec3 R=reflect(-V,n);float ry=max(R.y,0.);vec3 s=mix(mix(low,mid,smoothstep(0.,.16,ry)),top,smoothstep(.1,.6,ry));
      vec3 c=mix(light,dark,smoothstep(.1,3.2,D+h*.35));c=mix(c,s,F*.85);vec3 dd=normalize(dir);float g=max(dot(R,dd),0.);c+=sun*(pow(g,260.)*3.+pow(g,34.)*.22);
      float edge=D-.12-.16*sin(time*.8+P.x*.35+P.z*.2)-noise(q*2.2)*.22;c=mix(c,foam,(1.-smoothstep(0.,.2,abs(edge)))*.75*step(0.,D+.3)*step(D,1.5));
      c=mix(c,low,smoothstep(110.,330.,dist));gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const o = new T.Mesh(g, w); o.position.y = y; scene.add(o); return o;
  };

  /* 사람: 키 1.7 안팎. pose 는 stand, sit, swim */
  const person = (x, y, z, turn, { shirt = 0x3b6ea5, pants = 0x2f3640, skin = 0xe3b08c, hair = 0x2c211c, pose = 'stand', k = 1, dress, hat } = {}, parent = scene) => {
    const g = group(x, y, z, turn, parent); g.scale.setScalar(k); const cap = (r, l, c, px, py, pz, rx = 0, rz = 0) => { const o = add(new T.CapsuleGeometry(r, l, 4, 10), c, px, py, pz, g); o.rotation.set(rx, 0, rz); return o; };
    const up = pose === 'sit' ? -0.38 : pose === 'swim' ? -1.15 : 0;
    if (pose === 'stand') { if (dress) add(new T.CylinderGeometry(0.15, 0.3, 0.75, 14), shirt, 0, 0.72, 0, g); for (const s of [-1, 1]) cap(0.075, 0.62, dress ? skin : pants, s * 0.1, 0.4, 0); }
    if (pose === 'sit') for (const s of [-1, 1]) { cap(0.08, 0.34, pants, s * 0.11, 0.5, 0.2, Math.PI / 2); cap(0.065, 0.32, pants, s * 0.11, 0.25, 0.42); }
    const torso = cap(0.17, 0.36, shirt, 0, 1.12 + up, 0); torso.scale.set(1.05, 1, 0.72); cap(0.055, 0.08, skin, 0, 1.44 + up, 0);
    const head = add(new T.SphereGeometry(0.135, 16, 12), skin, 0, 1.6 + up, 0, g); head.scale.set(0.92, 1.08, 0.98); const top = add(new T.SphereGeometry(0.15, 16, 12, 0, 6.3, 0, 1.75), hair, 0, 1.63 + up, -0.02, g); top.scale.set(0.98, 1.02, 1); top.rotation.x = -0.35;
    if (hat) { cyl(0.14, 0.15, 0.12, hat, 0, 1.75 + up, 0, g); cyl(0.27, 0.27, 0.02, hat, 0, 1.7 + up, 0, g); }
    if (pose === 'sit') for (const s of [-1, 1]) cap(0.05, 0.36, shirt, s * 0.2, 0.75, 0.14, -0.95, s * 0.1); else for (const s of [-1, 1]) cap(0.052, 0.46, shirt, s * 0.24, 1.06 + up, 0.02, -0.12, s * 0.14);
    return g;
  };

  /* 움직이지 않는 부품을 재질별로 합친다. moving 에 든 것은 그 안에서만 합친다 */
  const collapse = (root, stop) => {
    root.updateMatrixWorld(true); const back = root.matrixWorld.clone().invert(), groups = new Map();
    const walk = (n) => { if (n !== root && stop.has(n)) return; if (n.isMesh && !n.isInstancedMesh && !n.material.transparent && !n.material.isShaderMaterial && !n.userData.keep) { const key = n.material.uuid + n.castShadow; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(n); } n.children.forEach(walk); };
    walk(root);
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const parts = list.map((o) => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); const wantColor = o.material.vertexColors; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k) && !(wantColor && k === 'color')) g.deleteAttribute(k); g.clearGroups(); g.applyMatrix4(o.matrixWorld); return g.applyMatrix4(back); });
      const whole = new T.Mesh(mergeGeometries(parts), list[0].material); whole.castShadow = list[0].castShadow; whole.receiveShadow = true; root.add(whole);
      list.forEach((o) => { o.removeFromParent(); if (o.children.length) { const g = group(0, 0, 0, 0, root); g.applyMatrix4(back.clone().multiply(o.matrixWorld)); [...o.children].forEach((c) => g.add(c)); } o.geometry.dispose(); }); parts.forEach((g) => g.dispose());
    }
  };
  const merge = (moving = []) => { const stop = new Set(moving); for (const g of moving) collapse(g, stop); collapse(scene, stop); shadow(); };
  let shade = 2; const shadow = () => { shade = 2; };

  /* 카메라 */
  const cur = { t: new T.Vector3(...views[view].t), a: views[view].a, p: views[view].p, r: views[view].r * (intro.r || 1.12), m: views[view].m || 1 }; if (!still) cur.a += intro.a ?? 0.2; let goal = views[view];
  let yaw = 0, pitch = 0, wantYaw = 0, wantPitch = 0, hoverX = 0, hoverY = 0, wide = true, speed = 0.9;
  const place = () => {
    const a = cur.a + yaw, p = Math.max(0.02, cur.p + pitch), r = cur.r * (wide ? 1 : cur.m);
    camera.position.set(cur.t.x + Math.sin(a) * Math.cos(p) * r, cur.t.y + Math.sin(p) * r, cur.t.z + Math.cos(a) * Math.cos(p) * r); camera.lookAt(cur.t); dome.position.copy(camera.position);
  };
  let frame = 0, last = 0, time = 0, visible = true, dead = false; const ticks = [];
  const step = (dt) => {
    time += dt; speed = Math.min(2.6, speed + dt * 1.4); const s = still ? 1 : 1 - Math.exp(-dt * speed), k = still ? 1 : 1 - Math.exp(-dt * 6);
    cur.t.lerp(new T.Vector3(...goal.t), s); cur.a += (goal.a - cur.a) * s; cur.p += (goal.p - cur.p) * s; cur.r += (goal.r - cur.r) * s; cur.m += ((goal.m || 1) - cur.m) * s;
    yaw += (wantYaw + hoverX * 0.05 - yaw) * k; pitch += (wantPitch + hoverY * 0.02 - pitch) * k; sky.uniforms.time.value = time; for (const f of ticks) f(dt, time);
  };
  const draw = () => { place(); if (shade > 0) { shade--; renderer.shadowMap.needsUpdate = true; } renderer.render(scene, camera); };
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; wide = w / h > 1.05;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, wide ? 1.5 : 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = wide ? fov : fov * 1.12;
    const o = offset(wide, w, h); camera.setViewOffset(w, h, o[0] * w, o[1] * h, w, h); camera.updateProjectionMatrix(); draw();
  };
  const loop = (now) => { frame = 0; const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; step(dt); draw(); wake(); };
  const wake = () => { if (!still && visible && !dead && !document.hidden && !frame) frame = requestAnimationFrame(loop); };
  const settle = () => { if (still) { for (let i = 0; i < 40; i++) step(0.05); shadow(); draw(); } else wake(); };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: wantYaw, pitch: wantPitch, id: e.pointerId }; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (drag && drag.id === e.pointerId) { wantYaw = Math.max(-limit[0], Math.min(limit[1], drag.yaw - (e.clientX - drag.x) / r.width * 1.6)); if (e.pointerType === 'mouse') wantPitch = Math.max(-0.1, Math.min(0.3, drag.pitch + (e.clientY - drag.y) / r.height * 0.7)); if (still) settle(); }
    else if (e.pointerType === 'mouse' && !still) { hoverX = -((e.clientX - r.left) / r.width - 0.5) * 2; hoverY = ((e.clientY - r.top) / r.height - 0.5) * 2; }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, () => { drag = null; });
  canvas.addEventListener('webglcontextlost', () => { dead = true; if (onLost) onLost(); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
  const run = () => { new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now(); wake(); }).observe(canvas); new ResizeObserver(resize).observe(canvas); resize(); settle(); };
  const go = (name) => { if (goal !== views[name]) { goal = views[name]; speed = 0.6; wantYaw = wantPitch = 0; } settle(); };
  // 시험하거나 그림을 뽑을 때: s 초 앞으로 돌려 한 장 그린다. shot 은 그 그림을 돌려준다.
  const jump = (s = 5) => { for (let i = 0; i < s * 20; i++) step(0.05); shadow(); draw(); };
  const shot = (s = 5, w, h, x = 0, y = 0) => { if (w) { renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; wide = w > h; camera.fov = fov; camera.setViewOffset(w, h, x * w, y * h, w, h); camera.updateProjectionMatrix(); } jump(s); const u = canvas.toDataURL('image/jpeg', 0.92); if (w) resize(); return u; };
  return { renderer, scene, camera, rnd, mat, add, box, soft, cyl, ball, tube, rod, group, paint, halo, shine, sky, water, person, merge, shadow, ticks, run, go, settle, jump, shot, still, views, get calls() { return renderer.info.render.calls; }, get time() { return time; } };
}

// 색과 숫자가 든 상태 하나를 다른 상태 쪽으로 k 만큼 옮긴다. 아직 움직이는 중이면 true.
export function blend(cur, goal, k) {
  let moving = false;
  for (const key in goal) {
    const a = cur[key], b = goal[key];
    if (a.isColor) { if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.004) { a.lerp(b, k); moving = true; } else a.copy(b); }
    else if (a.isVector3) { if (a.distanceTo(b) > 0.02) { a.lerp(b, k); moving = true; } else a.copy(b); }
    else if (Math.abs(a - b) > 0.004) { cur[key] = a + (b - a) * k; moving = true; } else cur[key] = b;
  }
  return moving;
}
export const state = (o) => { const r = {}; for (const k in o) r[k] = typeof o[k] === 'string' ? new T.Color(o[k]) : Array.isArray(o[k]) ? new T.Vector3(...o[k]) : o[k]; return r; };
export const copy = (o) => { const r = {}; for (const k in o) r[k] = o[k].clone ? o[k].clone() : o[k]; return r; };
export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
