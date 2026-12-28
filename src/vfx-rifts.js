import {radialLens} from './vfx-lens.js';
import * as T from 'three';
import {animate,fade,flare,ground,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {life,list} from './vfx-lit.js';

const voidInk=[0x580ad8,0xeeb6ff],nerve=[0xef0469,0xffacfb];
export function pressure(k,g,c,r,at,span=.48,strength=.75){
  const skin=relief(k,g,'pressure-front',new T.SphereGeometry(r,40,26),c,{
    normal:false,paint:`float w=sin(39.*local.y+13.*hash-13.*age);
      c=mix(tint,hot,.48*rim);a=rim*(.59+.28*w)+.038*hash;`});
  animate(k,skin,t=>{
    const f=(t-at)/span;
    skin.scale.setScalar(.04+.96*(1-Math.pow(1-Math.max(0,Math.min(1,f)),2)));
    return strength*fade(f,0,.14,.58,1);
  });
}
export function collapseWell(k,g,r){
  const c=voidInk;
  radialLens(k,g,.91*r,'gravity',[.07,.51,1.08,1.43]);
  const core=relief(k,g,'event-horizon',new T.SphereGeometry(.31*r,40,26),c,{
    order:4,paint:`c=vec3(.001,.0001,.004)+rim*rim*mix(tint,hot,rim*rim)*1.8;a=1.;`});
  animate(k,core,t=>{
    core.scale.setScalar(.01+fade(t,.035,.52,1.03,1.22));return fade(t,0,.19,1.19,1.22);
  });
  const ring=k.group('warped-space',[0,0,0],g);
  ring.rotation.set(.14,0,-.28);
  const orbit=sheets(2,88,21,(u,v,i)=>{
    const a=tau*u,d=.29+.68*v;
    const y=.27*Math.exp(-v*6)*Math.sin(a*2)+.045*v*Math.sin(a*4+i);
    return polar(a,d*r,r*(y+.057*i));
  });
  const ribbons=relief(k,ring,'bent-accretion-disk',orbit,c,{normal:false,
    motion:`q.xz=spin(t*1.6)*q.xz;q*=.01+smoothstep(.02,.47,t)*(1.-smoothstep(.95,1.23,t));`,
    paint:`float d=shape.y,w=shape.x*6.28318+d*4.8-1.4*t;
      float f=texture2D(flowTex,vec2(cos(w),sin(w))*(.51+d*.5)+i*.43).r;
      float lens=exp(-sq((d-.056)*24.));
      float dust=pow(.5+.5*cos(93.*d-11.*t+8.*f+2.*sin(4.*w)),4.);
      c=mix(tint,hot,lens+.5*dust);a=(.23+1.23*dust+1.35*lens)*f*(1.-smoothstep(.15,.99,d));`});
  life(k,ribbons,.02,.38,1.13,1.23);
  const chips=assembly(put=>{
    for(let i=0;i<(k.economy?35:81);i++){
      const d=(.48+.49*k.rng())*r,h=(k.rng()-.5)*r*.62,b=r*(.011+.04*k.rng());
      put(new T.DodecahedronGeometry(1),polar(i*2.4,d,h),[b,.74*b,b*1.35],[i,i*5,0],i);
    }
  });
  const debris=relief(k,g,'suspended-slate',chips,[0x271536,0xc594ff],{
    motion:`float u=smoothstep(.01,.51,t),f=smoothstep(.56+.36*fract(i*.618),1.22,t);
      vec3 p=pivot;p.y-=.28*(1.-u);p.xz=spin(t*t*2.8+f*1.81)*p.xz;
      q-=pivot;q.xy=spin(t*5.+i)*q.xy;n.xy=spin(t*5.+i)*n.xy;
      q=(q*u+p)*(1.-f);alpha=1.-f;`,paint:'c*=.57+.69*lit;'});
  life(k,debris,.02,.29,1.15,1.24);
  strokes(k,g,'tidal-strands',c,list(32,(i,f)=>({path:u=>polar(i*2.4+u*3.6,r*(.96-.87*u),
    Math.sin(i*31)*r*.29*(1-u)),start:.04+.74*f,span:.44,width:r*.014,tail:.74})));
  flare(k,g,c,1.63*r,[0,0,0],t=>fade(t,1.16,1.225,1.26,1.63));
  pressure(k,g,c,r,1.2,.72,1);pressure(k,g,c,.88*r,1.29,.71);
}
export function synapses(k,g,r){
  const c=nerve;
  pressure(k,g,c,r,.11,.69,1);pressure(k,g,[0x7818ff,0xffcaff],r,.27,1.32,.52);
  flare(k,g,c,r*1.35,[0,0,0],t=>fade(t,.07,.2,.24,.75));
  const links=[],count=k.economy?14:28;
  const nodes=assembly(put=>{
    for(let i=0;i<count;i++){
      const y=1-2*(i+.5)/count,d=r*(.64+.28*k.rng());
      const end=new T.Vector3(...polar(2.4*i,d*Math.sqrt(1-y*y),y*d));
      const start=.12+(i%7)*.126;
      const twig=(a,b,at,width,span,fork)=>{
        const points=list(17,j=>{
          const p=a.clone().lerp(b,j/16);
          if(j&&j<16)p.addScaledVector(new T.Vector3(k.rng()-.5,k.rng()-.5,k.rng()-.5),width*4);
          return p;
        });
        links.push({steps:16,path:u=>points[Math.floor(u*16)].clone().lerp(points[Math.min(16,Math.floor(u*16)+1)],u*16%1).toArray(),start:at,span,width,tail:1.85});
        if(fork)for(const j of [6,11]){
          const branch=points[j].clone().multiplyScalar(1.29).addScaledVector(new T.Vector3(Math.cos(i),.33,Math.sin(i)),r*.19);
          twig(points[j],branch,at+span*j/16,width*.54,.124,false);
        }
      };
      twig(new T.Vector3(),end,start,.052*r,.227,true);
      put(new T.IcosahedronGeometry(.024*r),end.toArray(),[1,1,1],[0,0,0],start);
    }
  });
  strokes(k,g,'branching-axons',c,links);
  const dots=relief(k,g,'synaptic-sparks',nodes,c,{normal:false,
    motion:'alpha=smoothstep(i+.15,i+.23,t)*(1.-smoothstep(i+.28,i+.64,t));',paint:'c=hot*2.;'});
  life(k,dots,0,.19,1.32,1.66);
}
export function hadar(k,g,r){
  const c=[0x1f0237,0xd53fb7],n=k.economy?7:11;
  ground(k,g,c,r,t=>fade(t,.02,.22,1.38,2.14),`vec4 paint(){
    float d=length(p),a=atan(p.y,p.x+.0001);
    float v=.5+.5*cos(9.*a+24.*d-5.*age);
    return vec4(mix(tint,hot,v*d),(.24+v*.59)*exp(-sq((d-.39-.08*v)*8.)));}`);
  const pit=relief(k,g,'fissure',new T.SphereGeometry(r*.43,32,14),c,{paint:'c=tint*.04+rim*hot*.6;'});
  animate(k,pit,t=>{const f=fade(t,.02,.27,1.52,2.19);pit.scale.set(f,.11*f,f);return f;});
  const arms=tubes(n,45,10,(u,i)=>{
    const a=i*tau/n,theta=u*(3.44+.64*Math.cos(i)),d=(.21+.69*u+.134*Math.sin(theta*1.6))*r;
    return [...polar(a+.37*Math.sin(5*u+i)*u,d,r*(.026+.52*Math.sin(theta*.83)*(.69+.29*Math.sin(i))+.24*u)),r*(.104*(1-u)**1.41+.003)];
  });
  const limbs=relief(k,g,'hadar-tendrils',arms,c,{motion:`
    float u=uv.x,f=fract(i*.618)*.27,reach=smoothstep(.04+f,.63+f,t)*(1.-smoothstep(1.26+f,2.04+f,t));
    float w=5.7*t+i*3.54-7.*u;
    q.xz=spin(.39*u*sin(w)+.84*(1.-reach))*q.xz;
    q.y+=length(q.xz)*.18*u*sin(w*.81);q*=reach;alpha=reach;`,
    paint:`float ridges=.5+.5*sin(136.*shape.x-4.*age+2.*sin(6.28*shape.y));
      float vein=pow(.5+.5*cos(shape.y*25.13+6.*sin(shape.x*6.)-age*2.),12.);
      c=tint*(.13+.51*lit+.23*ridges)+hot*(.32*rim+.27*gleam+.22*vein*ridges);a=1.;`});
  life(k,limbs,.03,.26,1.98,2.33);
}
export function riftSpell({k,g,r,id,area}){
  const draw={'gravity-sinkhole':collapseWell,'synaptic-static':synapses,'arms-of-hadar':hadar}[id];
  if(!draw)return false;
  if(area&&draw!==hadar)g.position.y+=r*.4;
  draw(k,g,r);return true;
}
