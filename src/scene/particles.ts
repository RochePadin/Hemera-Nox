import {
  BufferAttribute,
  BufferGeometry,
  type DirectionalLight,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OctahedronGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  type Material,
} from "three";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import { breakup, current, dissolve, rebuild } from "./designs";
import { illuminate, type Bottle } from "./model";
import type { Playhead } from "./view";

const count = 14500;
const shards = 920;

const parts = new Map([
  ["glass", 0],
  ["liquid", 1],
  ["finial", 3],
  ["label", 4],
  ["gold-orbit", 5],
  ["silver-orbit", 6],
]);

// One cut per departure or arrival, shared by solid surfaces and their samples.
const front = `
 const float tau=6.283185;
 float level(vec3 p, float kind, float act){
   float grain=.011*sin(dot(p,vec3(36.,24.,13.)))+.013*sin(9.*p.z-13.*p.x);
   float y=clamp((p.y+1.65)/2.4,0.,1.);
   float edge=0.;
   if(act==0.){
     // Radial waves move from the sun cap out across the shoulders.
     float r=length(vec2(1.28*p.x,p.y-.97));
     float rays=cos(16.*atan(p.x,.98-p.y));
     edge=kind==2.?clamp(.716+.276*(p.y-.69)+grain,.69,.995)
                  :clamp(.755-.25*r+.034*rays+.022*sin(19.*r)+grain,.006,.715);
   }else if(kind==3.){
     edge=clamp(.934+.061*(p.y-1.)+.025*p.x+grain*.36,.934,.996);
   }else if(kind>=5.){
     float side=kind==5.?1.:-1.;
     float turn=atan(side*p.x,1.271-p.y)/tau;
     edge=.744+.18*fract(turn*(act==1.?1.:-1.)+1.);
   }else if(kind==2.){
     edge=clamp(.69+.23*(p.y-.69)+grain,.686,.925);
   }else if(act==1.){
     // Two rising seams curl around the curved glass.
     float azimuth=atan(p.x,p.z+.0001);
     edge=.042+.63*y+.115*sin(2.*azimuth-10.*y)*sin(3.14159*y)+grain;
   }else if(act==2.){
     edge=clamp(.057+.55*y+.19*p.x+.038*sin(5.*p.y+3.*p.x)+grain,.008,.69);
   }else{
     // Lunar arc crosses the facets. Amber rises behind the glass.
     float r=length(vec2(p.x+.77,p.y+1.74));
     float prism=abs(fract(4.*p.x+2.*p.y)-.5);
     edge=.018+.205*r+.045*prism;
     edge=kind==1.?max(clamp(edge+.025,.05,.71),.21+.54*y):clamp(edge+grain,.008,.69);
   }
   return edge;
 }
`;

function dissolveMaterial(
  material: Material,
  cut: { value: number },
  act: { value: number },
  kind: number,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.cut = cut;
    shader.uniforms.act = act;
    shader.uniforms.kind = { value: kind };
    const main = /void\s+main\s*\(\s*\)\s*\{/;
    shader.vertexShader =
      "varying vec3 surfacePoint;\n" +
      shader.vertexShader.replace(
        main,
        `void main(){
    surfacePoint=(modelMatrix*vec4(position,1.)).xyz;`,
      );
    shader.fragmentShader =
      "varying vec3 surfacePoint; uniform float cut, kind, act;\n" +
      front +
      shader.fragmentShader.replace(
        main,
        `void main(){
    if(cut<1.){
     float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
     float edge=level(surfacePoint,kind,act)+.014*(grain-.5);
     if(edge>cut) discard;
     if(edge>cut-.009){
       gl_FragColor=vec4(act<1.5?vec3(1.,.87,.6):vec3(.84,.8,1.),.95); return;
     }
    }`,
      );
  };
}

function sample(
  model: Group,
  cut: { value: number },
  act: { value: number },
  reverse: boolean,
) {
  model.updateMatrixWorld();
  let area = 0;
  const surfaces: {
    mesh: Mesh;
    sampler: MeshSurfaceSampler;
    end: number;
    kind: number;
  }[] = [];
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const kind = parts.get(child.name) ?? 2;
    dissolveMaterial(child.material, cut, act, kind);
    const sampler = new MeshSurfaceSampler(child).build();
    area += sampler.distribution?.at(-1) ?? 0;
    surfaces.push({ mesh: child, sampler, end: area, kind });
  });
  const samples = new Float32Array(count * 4);
  const point = new Vector3();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * area;
    const surface = surfaces.find((s) => a < s.end) ?? surfaces[0];
    surface.sampler.sample(point);
    point.applyMatrix4(surface.mesh.matrixWorld).toArray(samples, i * 4);
    samples[i * 4 + 3] = surface.kind;
  }
  // Pair early departures with early arrivals. Interleave heights for every density tier.
  const ranks = Array.from({ length: count }, (_, i) => i * 4);
  ranks.sort((a, b) => samples[a + 1] - samples[b + 1]);
  const sorted = new Float32Array(samples.length);
  for (let i = 0; i < count; i++) {
    // A stride coprime to the sample count visits every rank exactly once.
    const rank = (i * 8963) % count;
    const offset = ranks[reverse ? count - 1 - rank : rank];
    for (let j = 0; j < 4; j++) sorted[i * 4 + j] = samples[offset + j];
  }
  return sorted;
}

const vertexShader =
  front +
  `
 attribute vec4 dawn, meridian, amber;
 uniform float progress, density, settle;
 varying vec4 pigment;
 varying float glint, drop;
 float hash(float n){
   n=fract(n*.1031);
   n*=n+33.33;
   return fract(n*(n+n));
 }
 mat2 spin(float angle){
   float c=cos(angle),s=sin(angle);
   return mat2(c,s,-s,c);
 }
 void main(){
  #ifdef SHARD
    float id=float(gl_InstanceID)+1.;
  #else
    float id=float(gl_VertexID)+1.;
  #endif
  float a=hash(id), b=hash(id+814.), c=hash(id+131.), d=hash(id+71.);
  float phase=tau*a;
  drop=0.;
  #ifndef SHARD
    if(settle>=0.){
      vec3 pos=progress<.5?dawn.xyz:progress<1.5?meridian.xyz:amber.xyz;
      pos.xy+=vec2(sin(phase+settle*3.),.24+b)*(.07+.37*settle);
      glint=d;
      gl_PointSize=density*(2.+5.*d*d);
      pigment=vec4(1.,.83+.17*b,.58+.42*b,sin(3.14159*settle)*(1.-settle));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      return;
    }
  #endif
  float p=fract(progress);
  float night=step(1.,progress);
  vec4 src=mix(dawn,meridian,night), dst=mix(meridian,amber,night);
  float h=level(src.xyz,src.w,2.*night), k=level(dst.xyz,dst.w,2.*night+1.);
  float start=.04+${breakup}*(1.-h), end=.57+${rebuild}*k;
  float u=clamp((p-start)/(end-start),0.,1.);
  float alpha=smoothstep(start-.018,start+.013,p)*(1.-smoothstep(end-.013,end+.018,p));
  float mid=sin(3.14159*u);
  float turn=smoothstep(.32,.68,u);
  float metal=mix(float(src.w>=2. && src.w!=4.),float(dst.w>=2. && dst.w!=4.),turn);
  float liquid=mix(float(src.w==1.),float(dst.w==1.),turn);
  float paper=mix(float(src.w==4.),float(dst.w==4.),turn);
  float side=b<.5?-1.:1.;
  if(meridian.w>=5.) side=meridian.w==5.?1.:-1.;
  float width=(c-.5)*(.075+.29*d*d);
  vec3 path;
  if(night==0.){
    // Solar Bloom opens in rays before folding into two rose-gold helices.
    float ray=tau*(floor(18.*a)+.5)/18.+width*.29+1.5*p;
    float radius=(.36+1.43*b)*(.91+.09*sin(phase*3.));
    vec3 bloom=vec3(radius*sin(ray),.5+radius*.73*cos(ray),.74*sin(phase+u));
    float angle=9.42*a+side*(5.*p-2.5);
    float height=(a-.5)*3.3;
    float coil=1.26-.24*height*height+width;
    vec3 braid=vec3(side*coil*cos(angle),height+width,coil*sin(angle));
    braid.xy=spin(.21*sin(5.*p))*braid.xy;
    path=mix(bloom,braid,smoothstep(.31,.487,p));
    path.xz=spin(-side*1.8*smoothstep(.58,.88,p))*path.xz;
  }else{
    // The two ring planes unwind and tighten into a midnight spiral.
    float angle=phase+side*10.*p;
    vec3 orbit=vec3((1.58+width)*cos(angle),.62*sin(angle),.73*sin(angle));
    orbit.xy=spin(.66*side)*orbit.xy;
    orbit.y+=.38;
    float radius=(.13+1.69*a+width)*(1.-.65*smoothstep(.51,.85,p));
    float twist=6.75*a-11.*p+side*1.57;
    vec3 vortex=vec3(radius*cos(twist),radius*sin(twist),.76*cos(angle));
    vortex.y-=.46*smoothstep(.54,.8,p);
    path=mix(orbit,vortex,smoothstep(.33,.48,p));
  }
  float fly=smoothstep(0.,.19,u)*(1.-smoothstep(.76,1.,u));
  vec3 loc=mix(mix(src.xyz,dst.xyz,turn),path,fly);
  loc+=mid*vec3(sin(phase+13.*u),cos(phase+9.*u),sin(phase+17.*u))*(.015+.24*d*d*d*d+.08*paper);
  loc.y+=mid*(1.-.86*fly)*(liquid*(.24+.16*sin(phase+u*9.))-.18*metal);
  vec3 gold=vec3(.83,.47,.12), rose=vec3(.89,.47,.42);
  vec3 hue=mix(mix(gold,rose,u),mix(rose,vec3(.96,.51,.13),u),night);
  vec3 strand=side>0.?mix(vec3(1.,.74,.38),vec3(.51,.42,.99),night)
                     :mix(vec3(.92,.44,.32),vec3(.8,.86,1.),night);
  hue=mix(hue,strand,mid*mid*.88);
  vec3 pearl=mix(vec3(1.,.97,.87),vec3(.9,.93,1.),night);
  vec3 tint=mix(mix(pearl,hue,.39),hue,min(1.,metal+liquid));
  tint=mix(tint,mix(gold,vec3(1.,.93,.78),step(.22,b)),paper);
  glint=.5+.5*sin(phase*7.+u*25.);
  #ifdef SHARD
    vec3 v=position*vec3(.53+.58*b,1.5-.95*c,.29+.53*d);
    float tumble=u*(1.-.55*metal);
    mat2 xy=spin(phase+tumble*(7.+b*9.)), yz=spin(8.*c-tumble*(4.+a*8.));
    v.xy=xy*v.xy;
    v.yz=yz*v.yz;
    vec3 face=normal;
    face.xy=xy*face.xy;
    face.yz=yz*face.yz;
    float facet=abs(dot(face,normalize(vec3(-.62,.75,.37))));
    float size=(.012+.063*d*d)*(1.-.71*mid*mid)*(.84+.2*loc.z);
    size*=(1.+.26*night+.12*metal)*(1.-.8*paper);
    loc+=size*v;
    vec3 edge=mix(vec3(.13,.075,.095),vec3(.24,.16,.32),night);
    pigment=vec4(mix(edge,tint,.15+.8*facet)+pearl*pow(facet,9.),alpha*(.59+.41*metal)*(1.-liquid));
  #else
    float mist=step(.967,b);
    float star=step(.982,d)*(1.-mist);
    drop=liquid*(1.-mist)*(1.-star)*(1.-.76*fly);
    float size=(1.75+2.2*c+drop*3.*b+star*9.*glint+mist*26.)*(1.+.15*loc.z);
    gl_PointSize=max(1.,density*size);
    vec3 shade=mix(hue*.46,tint,clamp(.18+.86*c+night*.27,0.,1.));
    pigment=vec4(mix(shade,pearl,glint*glint*(.34+star)),alpha*mix(.52+.45*glint,.072,mist));
    glint*=star;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(loc,1.);
 }
`;

const fragmentShader = `
 varying vec4 pigment;
 varying float glint, drop;
 void main(){
  gl_FragColor=pigment;
  #ifndef SHARD
    vec2 uv=(gl_PointCoord-.5)*2.;
    vec2 d=abs(uv);
    float core=1.-smoothstep(.14,1.,length(d));
    float rays=1.-smoothstep(.012,.075,d.x*d.y+.063*length(d));
    float r=length(uv*vec2(1.18,1.));
    float bubble=(1.-smoothstep(.76,1.,r))*(.39+.61*smoothstep(.35,.8,r));
    gl_FragColor.rgb+=drop*(1.-smoothstep(.08,.38,length(uv+.31)));
    gl_FragColor.a*=mix(max(core,glint*rays),bubble,drop);
  #endif
 }
`;

export function particles(models: Bottle[]) {
  const uniforms = {
    cut: { value: 1 },
    act: { value: 0 },
    settle: { value: -1 },
    progress: { value: 0 },
    density: { value: 1 },
  };
  const dust = new BufferGeometry();
  const chips = new InstancedBufferGeometry();
  const crystal = new OctahedronGeometry();
  chips.setAttribute("position", crystal.attributes.position);
  chips.setAttribute("normal", crystal.attributes.normal);
  for (const [i, key] of ["dawn", "meridian", "amber"].entries()) {
    const samples = sample(models[i], uniforms.cut, uniforms.act, i === 1);
    dust.setAttribute(key, new BufferAttribute(samples, 4));
    chips.setAttribute(
      key,
      new InstancedBufferAttribute(samples.subarray(0, shards * 4), 4),
    );
  }
  const options = {
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  };
  const fog = new ShaderMaterial({ ...options, depthTest: false });
  const facets = new ShaderMaterial({ ...options, defines: { SHARD: 1 } });
  const points = new Group();
  points.add(new Points(dust, fog), new Mesh(chips, facets));
  for (const child of points.children) {
    child.renderOrder = 10;
    child.frustumCulled = false;
  }
  let forming = false;
  let lastTime = 0;
  let start = -Infinity;
  return {
    points,
    cancel() {
      forming = false;
      start = -Infinity;
    },
    frame(
      head: Pick<Playhead, "value" | "paused" | "visible" | "glint">,
      pixels: number,
      slow: boolean,
      lamp: DirectionalLight | null,
      now = performance.now(),
    ) {
      const progress = current(head.value);
      const { index, solid } = dissolve(progress);
      // Wait for scrolling to stop on a complete model. New movement interrupts the glint.
      const live = head.visible && !head.paused;
      const moved = head.value !== lastTime;
      if (!live || solid < 1) start = -Infinity;
      else if (forming || (moved && now < start)) start = now + 80;
      else if (moved) start = -Infinity;
      forming = live && solid < 1;
      lastTime = head.value;
      const elapsed = Math.max(0, now - start);
      const settle = elapsed < 760 ? elapsed / 760 : null;
      models.forEach((model, i) => {
        model.visible = i === index && solid > 0;
      });
      const p = progress % 1;
      const sweep =
        settle ??
        (p > 0
          ? p < 0.12
            ? p / 0.12
            : Math.max(0, (p - 0.88) / 0.12)
          : live
            ? head.glint
            : 0);
      const slosh =
        settle === null
          ? 0
          : 0.039 * Math.sin(settle * Math.PI * 3) * (1 - settle);
      illuminate(models, lamp, sweep, slosh);
      uniforms.cut.value = solid;
      uniforms.act.value = Math.min(3, Math.floor(progress * 2));
      uniforms.settle.value = settle ?? -1;
      uniforms.progress.value = progress;
      uniforms.density.value = Math.max(0.62, pixels / 615);
      points.visible = solid < 1 || settle !== null;
      const limit = slow ? 5300 : pixels < 500 ? 8300 : count;
      dust.setDrawRange(0, settle === null ? limit : 340);
      chips.instanceCount =
        settle === null ? Math.round((shards * limit) / count) : 0;
      return settle !== null;
    },
    dispose() {
      dust.dispose();
      chips.dispose();
      crystal.dispose();
      fog.dispose();
      facets.dispose();
    },
  };
}
