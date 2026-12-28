import * as T from 'three';

const clamp = x => Math.min(1, Math.max(0,x));
export function fireballEnvelope(t) {
  t=Math.max(0,t);
  return {radius:.09+.91*(1-(1-clamp(t/.285))**3),
    fire:clamp(t/.023)*(1-clamp((t-.36)/.93))**1.5,
    smoke:clamp((t-.24)/.61)*(1-clamp((t-1.18)/1.43)),
    shock:1-clamp(t/.47),rise:clamp(t/2.61)};
}

// Pack adjacent Z slices of a repeating 3D lattice into RG. One filtered
// lookup gives the eight neighbours of each sample, independent of view.
function lattice(seed) {
  const n=128, data=new Uint8Array(n*n*2);
  for(let i=0;i<data.length;i+=2) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)
    data[(y*n+x)*2+1]=data[(((y+17)%n)*n+(x+37)%n)*2];
  const map=new T.DataTexture(data,n,n,T.RGFormat);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

const vertexShader=`
varying vec3 surface,eye;
void main(){
  surface=position;
  eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// Integrate emission and extinction along the camera ray. The cone uses
// local +X as its axis, so gravity and camera pitch never determine aim.
const density=`
varying vec3 surface,eye;
uniform sampler2D flow;
uniform float age,steps;
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 a=texture2D(flow,(i.xy+vec2(37.,17.)*i.z+f.xy+.5)/128.).rg;
  return mix(a.x,a.y,f.z);
}
float billows(vec3 q){
  float n=noise3(q);
  q+=1.83*(n-.5);
  return .49*n+.28*noise3(q.zxy*2.13)+.16*noise3(q.yzx*4.39)+.07*noise3(q*10.2);
}
vec3 flame(float h){
  vec3 c=mix(vec3(.018,.009,.007),vec3(.53,.019,.001),smoothstep(.06,.39,h));
  c=mix(c,vec3(1.65,.17,.003),smoothstep(.32,.62,h));
  c=mix(c,vec3(2.,.85,.064),smoothstep(.55,.84,h));
  return mix(c,vec3(2.7,2.1,1.42),smoothstep(.79,1.12,h));
}
void main(){
  vec3 d=normalize(surface-eye);
  #ifdef JET
    bool inside=eye.x>0. && eye.x<1. && length(eye.yz)<eye.x*.5;
    float stride=1.12/steps;
  #else
    bool inside=length(eye)<1.;
    float stride=2./steps;
  #endif
  if(gl_FrontFacing==inside)discard;
  vec3 start=inside?eye:surface;
  float jitter=.22+.56*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
  vec3 accum=vec3(0.);
  float alpha=0.;
  for(int i=0;i<32;i++){
    if(float(i)>=steps||alpha>.982)break;
    vec3 p=start+d*((float(i)+jitter)*stride);
    #ifdef JET
      float radial=length(p.yz)*2.;
      if(p.x<0. || p.x>1. || radial>p.x+.003)break;
      float phase=age-p.x*.39;
      if(phase<0.)continue;
      vec3 q=p*vec3(7.,10.,10.);
      q.x-=age*6.;
      float twist=age*3.4-p.x*5.;
      q.yz=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*q.yz;
      float f=billows(q+1.27*noise3(q*1.39));
      float w=radial/max(p.x,.01);
      float mass=smoothstep(.01,.12,phase)*(1.-smoothstep(.41,1.15,phase));
      float rho=mass*smoothstep(.21,.63,f+.135-.30*w)*(1.-smoothstep(.82,1.,w));
      #ifdef FROST
        vec3 col=mix(vec3(.015,.058,.19),vec3(.48,1.12,1.39),smoothstep(.22,.84,f+.10*p.y));
        rho*=.81;
      #else
        vec3 col=flame(.41+2.41*(f-.47)+.36*(1.-w)-.57*phase);
      #endif
    #else
      float r=length(p);
      if(r>1.003)break;
      vec3 q=p*(4.13+.72*exp(-age*3.));
      q.y-=age*1.05;
      q.xz+=.29*sin(4.*p.y+age*2.+q.zx);
      float f=billows(q+vec3(.31*age,0.,-.19*age)+1.41*noise3(q*1.5+age));
      float front=.795-r+1.14*(f-.49);
      float late=smoothstep(.38,1.52,age);
      float rho=smoothstep(-.05,.19,front)*smoothstep(.22,.57,f+.07-.17*late)*(1.-smoothstep(.91,1.,r));
      float h=.83+.47*exp(-age*7.)+2.82*(f-.55)-.54*r-.96*smoothstep(.12,1.34,age);
      vec3 ash=mix(vec3(.012,.009,.014),vec3(.19,.155,.14),clamp(f*f+.20*p.y,0.,1.));
      vec3 col=mix(ash,flame(h),smoothstep(.04,.26,h));
      rho*=1.-smoothstep(.96,2.57,age);
    #endif
    float a=(1.-alpha)*(1.-exp(-rho*stride*7.8));
    accum+=a*col;
    alpha+=a;
  }
  if(alpha<.004)discard;
  gl_FragColor=vec4(accum/alpha,alpha);
  #include <colorspace_fragment>
}`;

export function vapor(parent,flow,economy,jet) {
  const geometry=jet ? new T.CylinderGeometry(0,.5,1,48).rotateZ(Math.PI/2).translate(.5,0,0)
    : new T.SphereGeometry(1,48,32);
  const uniforms={age:{value:0},steps:{value:economy?12:26},flow:{value:flow}};
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:density,defines:jet?{JET:1,...(jet==='cold'?{FROST:1}:{})}:{},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false
  }));
  mesh.name=jet?'turbulent-jet':'rolling-combustion';
  mesh.renderOrder=2;
  parent.add(mesh);
  return {mesh,uniforms};
}

export function pressureShell(root,color) {
  const gain={value:0};
  const shell=new T.Mesh(new T.SphereGeometry(1,64,36),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    uniforms:{gain,tint:{value:new T.Color(color)}},
    vertexShader:`varying vec3 n,v;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec3 n,v;uniform float gain;uniform vec3 tint;
      void main(){float f=abs(dot(normalize(n),normalize(v)));
      float edge=exp(-f*8.)+.31*exp(-abs(f-.22)*29.);
      gl_FragColor=vec4(tint,gain*(edge+.065));
      #include <colorspace_fragment>
      }`
  }));
  shell.renderOrder=4;
  root.add(shell);
  const update=(size,opacity)=>{
    shell.visible=opacity>.001;
    shell.scale.setScalar(size);
    gain.value=opacity;
  };
  update.material=shell.material;
  return update;
}

export function createFireballBlast(radius,economy=false,seed=1){
  const root=new T.Group(), flow=lattice(seed);
  root.name='fireball-area';
  const {mesh,uniforms}=vapor(root,flow,economy);
  const shock=pressureShell(root,0xffd198);
  root.userData.rulesRadius=radius;
  return {root,flow,
    setRadius(value){radius=value;root.userData.rulesRadius=value;},
    setDetail(pixels){uniforms.steps.value=pixels<100?9:economy?12:pixels>930?18:26;},
    dispose(){flow.dispose();},
    update(t){
      const e=fireballEnvelope(t);
      root.userData.envelope=e;
      mesh.visible=t>0&&t<2.57;
      mesh.scale.setScalar(radius*e.radius*(1-.26*e.rise*e.rise));
      mesh.position.y=radius*.91*e.rise**1.65;
      uniforms.age.value=t;
      shock(radius*Math.min(1,.12+4.55*t),e.shock*e.shock*1.3);
    }
  };
}
