import * as T from 'three';
import {animate, fade, flare, layer, strokes, tau} from './vfx-traces.js';
import {assembly, relief} from './vfx-forms.js';
import {circle, embers, life, list, pool} from './vfx-lit.js';

// Both faces use the same clock. Their currents travel in opposite directions.
// Only local noise is sampled, never a second camera or a view through a wall.
const current = `
  varying vec2 p;
  uniform float direction, opening;
  vec4 paint(){
    float r=length(p), a=atan(p.y,p.x+.00001);
    float t=direction*age, w=t*1.38+4.36*r;
    vec2 v=mat2(cos(w),sin(w),-sin(w),cos(w))*p;
    float n=texture2D(flowTex,v*.55+.5).r;
    float j=texture2D(flowTex,.86*v-.048*t).r;
    float phase=5.*a+19.*r-t*7.+n*4.;
    float spiral=pow(max(0.,cos(phase)),4.);
    float thread=pow(max(0.,cos(phase+.56*j)),35.);
    float rim=exp(-sq(22.*(r-.965)));
    float core=exp(-sq(120.*(r-.968)));
    float drift=.5+.5*cos(a*3.-t*3.5+n*3.);
    float inside=1.-smoothstep(.94,.975,r);
    float mist=texture2D(flowTex,v*1.75+n*.28+t*.047).r;
    float streak=spiral*(.08+.54*n)+.35*n*j+.23*thread;
    vec3 c=mix(vec3(.012,.003,.055),tint,(streak+.53*r*r)*smoothstep(.01,.54,r));
    c+=hot*(.36*thread*mist+.09*drift)*smoothstep(.12,.85,r);
    c+=vec3(.44,.72,1.)*pow(mist,7.)*(.64+1.82*spiral);
    c+=vec3(.14,.31,.85)*exp(-sq(13.*(r-.82-.06*n)))*(.16+.64*drift);
    c=mix(c,mix(tint,hot,.46+.42*drift)*1.7,clamp(rim+core,0.,1.));
    c=mix(hot*1.75,c,opening);
    float halo=exp(-sq(8.*(r-.97)))*(.45+.4*drift);
    float alpha=inside*(.93+.07*n)+rim+core+halo;
    return vec4(c,clamp(alpha,0.,1.)*(1.-smoothstep(1.11,1.21,r)));
  }`;

function threshold(x, position, side) {
  const {k,c}=x;
  const site=k.group(side?'dimension-door-exit':'dimension-door-entrance',position);
  site.visible=k.event.doorVisibility?.[side]!==false;
  site.rotation.y=k.event.doorYaw??0;
  const frame=k.group('opening',[0,1.47,-.24],site);
  const disk=layer(k,frame,'pearl-vortex',new T.PlaneGeometry(2.44,2.44),c,`
    varying vec2 p;
    void main(){p=position.xy;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}
  `,current,1,true);
  const sign=side?-1:1;
  disk.material.uniforms.direction={value:sign};
  disk.material.uniforms.opening={value:0};
  animate(k,disk,t=>{
    const open=fade(t,.16,.69,2.05,2.59), height=fade(t,0,.23,2.5,2.74);
    frame.scale.set(.024+.96*open,1.46*Math.max(.001,height),1);
    disk.material.uniforms.opening.value=open;
    return height;
  });
  // Raised twin rims and a rotating circlet of gold lozenges. Batch the
  // entire frame in one mesh, including the four larger compass ornaments.
  const rim=assembly(put=>{
    for(const r of [.973,1.065]) put(new T.TorusGeometry(r,r<1?.021:.009,6,k.economy?52:92),
      [0,0,0],[1,1,1],[0,0,0],0);
    for(let i=0;i<32;i++){
      const a=i*tau/32, big=i%8===0, x=Math.cos(a), y=Math.sin(a);
      put(new T.OctahedronGeometry(1),[1.02*x,1.02*y,0],
        [big?.14:.054,big?.06:.019,big?.061:.032],[0,0,a],1);
      if(i%2===0)for(const d of [-1,1])put(new T.BoxGeometry(.072,.012,.026),
        [1.02*x-d*.051*y,1.02*y+d*.051*x,0],[1,1,1],[0,0,a+d*.55],2);
    }
  });
  life(k,relief(k,frame,'rotating-threshold',rim,[0x8653d9,0xffc467],{
    motion:`q.xy=spin(t*${sign}.0*.51)*q.xy;`,
    paint:'c=mix(tint,hot,.28+.42*shine+.41*min(1.,i))*(.89+.58*shine);a=.98;'
  }),.14,.55,2.08,2.58);
  strokes(k,frame,'orbiting-light',c,list(k.economy?5:9,(i,f)=>({
    path:u=>{const a=tau*(f+sign*u*.37),r=1.025+.092*Math.sin(u*4.1+i);
      return [Math.cos(a)*r,Math.sin(a)*r,.074*Math.sin(u*8.+i)];},
    start:.22+f*1.17,span:.61,tail:.63,width:.042,steps:30
  })));
  const foot={...x,g:site,at:.04,r:1.12};
  flare(k,site,c,1.28,[0,1.47,-.16],t=>fade(t,.015,.16,.2,.47)+fade(t,2.37,2.58,2.61,2.93));
  pool(foot,1.37,.78);
  circle(foot,1.14,12,sign*.35);
  embers(foot,{count:45,start:.21,spread:1.5,up:2.46,gravity:.55,radius:.85,speed:.32,span:1.04});
  embers(foot,{count:32,start:2.41,y:1.37,spread:.15,radius:.045,speed:1.42,up:1.38,gravity:3.4,span:.71,width:.031});
}

export function dimensionDoor(x) {
  const {k}=x, e=k.event, end=e.doorExit;
  if(e.area||e.templateId||e.lifecycle?.phase==='sustain'||(e.doorYaw!=null&&!Number.isFinite(e.doorYaw)))return false;
  if(end!=null&&(!Array.isArray(end)||end.length!==3||!end.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6)))return false;
  k.duration=3.28;
  threshold(x,e.source,0);
  if(end&&end.some((v,i)=>v!==e.source[i]))threshold(x,end,1);
  // Fixed world positions. A subsequent walk cannot drag either gate along.
  k.root.userData.sourceOnly=!end;
  return true;
}
