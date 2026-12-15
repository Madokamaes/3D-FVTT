import * as T from 'three';
import {animate,fade,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {journey,relief} from './vfx-forms.js';
import {list,nFor} from './vfx-lit.js';

// A short traveling wave. The ring can be tipped toward an incoming attack
// or expanded along the ground. Its volume is clipped by the normal VFX kit.
export function wave(x,{r=x.r,h=.08,at=x.at,span=.53,c=x.c,tilt=0,edge=.039,force=1}={}){
  const {k,g}=x;
  const geo=sheets(1,k.economy?40:80,4,(u,v)=>polar(u*tau,r*(.56+.44*v),edge*4*Math.sin(v*Math.PI)));
  const m=layer(k,g,'pressure-wave',geo,c,`
    varying vec2 f;
    void main(){f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,`
    varying vec2 f;
    vec4 paint(){
      float n=texture2D(flowTex,vec2(f.x*4.,f.y*.56-age)).r;
      float a=f.y+.12*n;
      float rim=exp(-sq((a-.964)*38.));
      float inner=exp(-sq((a-.87)*71.));
      return vec4(mix(tint,hot,rim+.37*inner),(.88*rim+.47*inner+.47*n*n*pow(f.y,2.))*(1.-smoothstep(.97,1.,f.y)));
    }`,4);
  m.position.y=h;m.rotation.x=tilt;
  return animate(k,m,t=>{
    const u=Math.max(0,Math.min(1,(t-at)/span));
    m.scale.setScalar(.045+.955*(1-(1-u)**2));
    return force*fade(u,0,.12,.46,1);
  });
}

export function comet(x,{end=x.g.position.clone().add(new T.Vector3(0,.81,0)),from=x.k.source,c=x.c,
  at=x.at,span=.41,bend=.23,side=0,width=.14,tail=.7,turns=1.64,depth=.097,core=false}={}){
  const {k}=x;
  const path=journey(k,end,bend,side,from);
  const coil=(u,f,scale=1)=>{
    const a=tau*(turns*u+f),r=Math.sin(u*Math.PI)*depth*scale;
    return path(u,r*Math.cos(a),r*Math.sin(a));
  };
  const paths=[{path:u=>path(u),width,span,start:at,tail,taper:.24},
    ...list(k.economy?2:4,(i,f)=>({
      path:u=>coil(u,f,1.3-.21*i),steps:51,width:width*(i===0?.31:.18),span,start:at+.011*i,tail:tail*1.23
    }))];
  if(core)strokes(k,k.root,'ink-under-light',c,[{...paths[0],width:width*1.84}],true);
  strokes(k,k.root,'threaded-flight',c,paths);
  const m=relief(k,k.root,'travel-core',new T.IcosahedronGeometry(1,1),c,{
    paint:'c=mix(tint,hot,.3+.64*lit+.34*gleam+.28*rim);',order:5
  });
  animate(k,m,t=>{
    const u=Math.min(1,Math.max(0,(t-at)/span));
    m.position.fromArray(path(u));m.rotation.set(t*11,t*7,u*4);
    m.scale.setScalar(width*.72*(.76+.24*Math.sin(Math.PI*u)));
    return fade(t,at,at+.057,at+span-.02,at+span+.09);
  });
  return path;
}

// Leaves and feathers turn around their own midribs in a single draw.
// They fall back into the effect instead of persisting as map objects.
export function leaves(x,{n=47,r=x.r,h=1.68,s=.082,at=x.at,wind=1,hold=1.68,end=2.32,c=x.c}={}){
  const {g,k}=x;
  const seed=list(nFor(k,n),(i,f)=>[tau*f+k.rng()*.64,(.53+.41*k.rng())*r,k.rng(),(.46+.79*k.rng())*s]);
  const geo=sheets(seed.length,6,2,(u,v,i)=>{
    const [a,d,,size]=seed[i],mid=polar(a,d,0);
    return [mid[0]+(2*u-1)*size,mid[1]+Math.sin(Math.PI*u)*size*(.07+.17*Math.abs(v-.5)),mid[2]+size*.88*(v-.5)*Math.sin(Math.PI*u)];
  });
  const m=relief(k,g,'airborne-leaves',geo,c,{
    motion:`float f=fract(.494*i-.59*t+.6);
      float a=${wind.toFixed(4)}*(t*1.61+.36*sin(i+t*2.2));
      q.xz=spin(a)*q.xz;
      q.y+=f*${h.toFixed(4)}+.034;
      q.xz*=.72+.28*sin(3.14159*f);
      alpha=smoothstep(.0,.17,f)*(1.-smoothstep(.81,1.,f));`,
    paint:'c=mix(tint,hot,.18+.57*fract(i*.379)+.16*line(shape.y-.5,.036));a=.88;'
  });
  return animate(k,m,t=>fade(t,at,at+.37,hold,end));
}
