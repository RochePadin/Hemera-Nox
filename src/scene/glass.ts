export const glassVertex = `
varying vec3 n,eye,local;
#ifdef CUT
varying vec2 cell;
#endif
varying float offset;
#ifdef LIQUID
uniform float slosh;
#endif
void main(){
 vec4 view=modelViewMatrix*vec4(position,1.);
#ifdef LIQUID
 view.y+=slosh*position.x*smoothstep(.04,.35,position.y);
#endif
 local=position;
#ifdef CUT
 cell=uv*vec2(8.,6.);
#endif
 offset=(modelViewMatrix*vec4(position.x,0.,position.z,0.)).x;
 n=normalMatrix*normal;
 eye=-view.xyz;
 gl_Position=projectionMatrix*view;
}
`;

const optics = `
uniform vec3 tint;
varying vec3 n,eye,local;
varying float offset;
float band(float x,float center,float width){
 float aa=min(.035,.6*fwidth(x));
 return 1.-smoothstep(max(0.,width*.58-aa),width+aa,abs(x-center));
}
// The uptake tube bends toward the foot and shifts slightly at the meniscus.
float tube(float y){
 float x=offset-.09*pow(max(0.,-y*.74),2.)+.008*step(.357,y);
 return (band(x,-.013,.007)-.42*band(x,.01,.013))*smoothstep(-1.38,-1.3,y);
}
`;

// Long studio cards reflected in the shell, with dark flags defining its silhouette.
export const glassFragment =
  optics +
  `
uniform float sweep;
#ifdef CUT
varying vec2 cell;
#endif
void main(){
 vec3 normal=normalize(n), view=normalize(eye);
 float y=local.y;
 float edge=1.-abs(dot(view,normal));
 float fresnel=.04+.96*pow(edge,5.);
 vec3 ray=reflect(-view,normal);
 float angle=atan(ray.x,ray.z);
 float vertical=1.-smoothstep(.25,.88,abs(ray.y));
 float key=band(angle,-1.26,.245)*(.32+.21*ray.y)+band(angle,-1.515,.035)*.77;
 float strips=key+.83*band(angle,1.5,.063)+.48*band(angle,1.74,.136)
            +.94*band(angle,2.47,.09)+.66*band(angle,-2.25,.07);
 float flags=band(angle,1.97,.15)+band(angle,-1.99,.19);
 float rim=smoothstep(.22,.76,edge);
 float foot=1.-smoothstep(-1.55,-1.355,y);
 float top=smoothstep(.38,.67,y);
 float slope=ray.y+.055*ray.x;
 float facet=.78*band(slope,.84,.109)+.49*band(slope,-.53,.102)+.73*band(slope,-.87,.063);
 float baseLine=y+.041*normal.x*normal.x+.016*ray.x;
 float bevel=band(baseLine,-1.603,.018)+band(baseLine,-1.477,.014)*.67+band(y,.68,.013);
 float shine=clamp(strips*vertical+facet+bevel+fresnel*.58,0.,1.);
#ifdef CUT
 // Grazing reflections on the shoulders and the leading edge of each cut.
 vec2 seam = abs(fract(cell+.5)-.5);
 float arris = max(band(seam.x,0.,.015),band(seam.y,0.,.009));
 shine=max(shine, .58*arris+.18*abs(ray.y)+.23*abs(ray.x));
#endif
#ifdef RIBS
 float rib = fract((abs(local.x)-.72)/.122);
 float rails = smoothstep(.7,.74,abs(local.x));
 shine=max(shine,rails*(.54*band(rib,.32,.115)+.25*band(rib,.55,.28)));
 flags+=rails*.8*band(rib,.8,.12);
#endif
 float alpha=clamp(.018+.81*rim+.62*foot+.28*top+.32*flags+.24*band(y,.367,.014),0.,1.);
 vec3 dark=vec3(.013,.009,.014);
 vec3 shade=mix(.14*tint,dark,clamp(.9*rim+.6*foot+flags,0.,1.));
 shade+=tint*(.86*band(baseLine,-1.53,.049)+.54*band(y,.49,.065))*(1.-rim*.9);
 shade+=vec3(.34,.37,.38)*(band(baseLine,-1.575,.024)+.36*band(y,.593,.042));
 shade*=1.-.75*band(baseLine,-1.454,.017);
 float stem=band(offset,0.,.034)*smoothstep(.355,.383,y);
 alpha=max(alpha,.44*stem);
 shade+=stem*(.14+tube(y)*.3);
 float streak=band(offset+.21*y,mix(-1.65,1.65,sweep),.17)*sin(3.14159*sweep);
 shine=max(shine,.44*streak);
 vec3 color=mix(shade,vec3(1.,.969,.916),shine);
 gl_FragColor=vec4(color,max(alpha,shine));
 #include <colorspace_fragment>
}
`;

// Approximate the optical path through tinted liquid and light focused by the glass foot.
export const liquidFragment =
  optics +
  `
void main(){
 vec3 normal=normalize(n), view=normalize(eye);
 float path=clamp(abs(dot(view,normal)),0.,1.);
 float y=local.y;
 float h=clamp((y+1.42)/1.79,0.,1.);
 vec3 ray=reflect(-view,normal);
 float lift=h+.057*ray.x+.021*offset;
 float pool=exp(-pow(abs(lift-.095)*7.,2.));
 float caustic=exp(-pow(abs(lift-.05)*25.,2.));
 float above=smoothstep(.4,.98,h);
 float lens=smoothstep(.74,1.,abs(ray.x));
 float depth=.44+.84*path-.31*above-.24*pool;
 vec3 transmission=pow(max(tint,vec3(.006)),vec3(depth));
 float backlight=.27+.48*above+.78*pool+.25*ray.x+.56*lens;
 vec3 body=transmission*backlight+vec3(.036,.025,.018)*above;
 body+=mix(transmission,vec3(1.,.93,.77),.34)*caustic*.52;
 body*=.52+.48*smoothstep(.05,.57,path);
 body*=.32+.68*smoothstep(0.,.038,h);
 body+=transmission*.31*tube(y);
 float line=band(y,.353,.013);
 body*=1.-.7*line;
 body+=vec3(.82,.75,.64)*(.44*band(y,.369,.006)+.22*max(normal.y,0.));
 gl_FragColor=vec4(body,clamp(.77+.13*path+.1*(1.-tint.g)-.1*above,.68,1.));
 #include <colorspace_fragment>
}
`;
