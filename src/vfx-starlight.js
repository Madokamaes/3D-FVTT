import * as T from 'three';
import {layer,animate,fade,flare,sparks,strokes,sheets,tau,smooth} from './vfx-traces.js';
import {tubes} from './vfx-forms.js';

export const platinum=[0xff941e,0xfff4c7];
const crimson=[0xff0005,0xff3421],ruby=[0xec0011,0xff433e];
const ember=[0xff3707,0xffcd53],front=new T.Vector3(0,0,1);

// The seal is perpendicular to the shot, not to the camera. Polar coordinates
// keep the fine engraving attached to the two counter-rotating rings.
export function iris(k,g,p,n,r,color,start,open,hold,end){
  const id=k.event.spellId??k.event.effect;
  const m=layer(k,g,'stellar-iris',new T.PlaneGeometry(2,2),color,`
    varying vec2 q;
    void main(){q=position.xy;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,`
    varying vec2 q;uniform float styleId;
    vec4 paint(){
      float d=length(q),a=atan(q.y,q.x),b=a+age*1.41;
      float ring=line(d-.88,.009)+.51*line(d-.931,.004)+.72*line(d-.692,.007);
      float rose=.49+.17*cos(6.*a-age*2.2);
      float petals=line(d-rose,.008)+.44*line(d-.49-.17*cos(6.*a+age*2.2),.004);
      float tick=step(.67,d)*line(d-.79,.047)*step(.91,cos(b*64.));
      vec2 cell=vec2((fract(b*1.909859+.5)-.5)*.42,d-.785);
      float star=line(abs(cell.x)+abs(cell.y)*.7-.057,.007);
      float rays=pow(.5+.5*cos(a*6.+age*1.7),31.)*exp(-abs(d-.45)*4.);
      float halo=.29*exp(-abs(d-.88)*13.)+.21*exp(-abs(d-rose)*14.);
      float v=ring+tick+.79*petals+star+.54*rays;
      if(styleId==1.){
        float tri=d*cos(mod(a+age*.32+1.0472,2.094395)-1.0472);
        v=.78*ring+line(tri-.36,.014)+line(tri-.324,.006)+tick;
        halo*=.4;
      }else if(styleId==2.){
        float l=length(q-vec2(.19,.04));
        v=.6*ring+.7*star+smoothstep(.51,.54,l)*(1.-smoothstep(.52,.56,d))*.62;
        halo=.34*exp(-abs(l-.53)*11.)*step(d,.54);
      }else if(styleId==3.){
        float bearing=cos((a+age*.39)*4.);
        float compass=.24+.51*pow(abs(bearing),6.);
        v=ring+line(d-compass,.012)+tick+.4*line(d-.22,.011);
        halo=.27*exp(-abs(d-compass)*14.);
      }else if(styleId==4.){
        float sector=abs(fract((a+age*.4)*1.27324)-.5);
        v=ring*.63+line(sector*.37+d-.75,.012)*smoothstep(.25,.57,d)+tick+.63*star;
        halo=.11*exp(-abs(d-.76)*12.);
      }
      return vec4(mix(tint,hot,min(1.,v*.8)),min(1.,v+halo)*(1.-smoothstep(.94,1.,d)));
    }`,4);
  m.material.uniforms.styleId={value:
    ['hellish-rebuke','scorching-ray','manifest-mind'].includes(id)?1:
    ['moonbeam','twilight-sanctuary'].includes(id)?2:
    ['hunters-mark','divine-smite','spiritual-weapon','flame-strike'].includes(id)?3:
    ['misty-step','cloud-of-daggers','witch-bolt','eldritch-blast'].includes(id)?4:0};
  m.position.copy(p);
  m.quaternion.setFromUnitVectors(front,n);
  return animate(k,m,t=>{
    m.scale.setScalar(r*(.05+.95*smooth((t-start)/(open-start)))*(1-.31*smooth((t-hold)/(end-hold))));
    return fade(t,start,open,hold,end);
  });
}

function frame(a,b){
  const axis=b.clone().sub(a).normalize();
  if(!axis.lengthSq())axis.set(0,0,1);
  const side=new T.Vector3(0,1,0);
  if(Math.abs(axis.y)>.96)side.set(1,0,0);
  side.cross(axis).normalize();
  const up=axis.clone().cross(side);
  return {axis,offset:(p,x,y,z=0)=>p.clone().addScaledVector(side,x).addScaledVector(up,y).addScaledVector(axis,z)};
}

// Beam coordinates run from emitter to recipient. The hot core, turbulent
// mantle and helical filaments all terminate on the same authorised point.
function conduit(k,a,b,r,at,color){
  const {axis,offset}=frame(a,b),length=a.distanceTo(b);
  if(length<.01)return;
  const g=k.group('conduit',a);
  g.quaternion.setFromUnitVectors(front,axis);
  const geo=sheets(3,k.economy?8:20,k.economy?12:28,(u,v,i)=>{
    const d=r*[.43,1,1.95][i]*(1+.045*Math.sin(u*34+v*17));
    return [d*Math.cos(v*tau),d*Math.sin(v*tau),u*length];
  });
  const m=layer(k,g,'eldritch-rays',geo,color,`
    attribute float piece;uniform float launch;
    varying vec3 st;
    void main(){
      float t=age-launch;
      float w=smoothstep(-.04,.041,t)*(1.-smoothstep(.31,.61,t));
      vec3 p=position;
      p.xy*=.04+w*(.96+.069*sin(27.*uv.x-35.*age));
      p.z*=smoothstep(0.,.124,t);
      st=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`
    varying vec3 st;
    vec4 paint(){
      float a=st.y*6.283185+st.x*5.-age*3.;
      float f=texture2D(flowTex,vec2(st.x*1.9-age*3.7,sin(a)*.69+age*.15)).r;
      float hair=pow(.5+.5*cos(a*11.+f*5.),7.);
      float pulse=pow(.5+.5*cos(st.x*31.-age*53.+f),5.);
      float w=st.z<.5?.82:st.z<1.5?.17+.18*f+.31*hair:.035+.075*hair+.067*pulse;
      return vec4(mix(tint,hot,st.z<.5?.95:.07+.46*hair+.14*pulse),w);
    }`,4);
  m.material.uniforms.launch={value:at};
  animate(k,m,t=>fade(t,at,at+.045,at+.37,at+.64));
  const strands=[];
  for(let i=0;i<(k.economy?4:9);i++){
    const phase=tau*i/9,d=r*(1.2+k.rng()*.99);
    strands.push({path:u=>{
      const v=phase+u*9.4,h=d*Math.sin(Math.PI*u);
      return offset(a,h*Math.cos(v),h*Math.sin(v),u*length).toArray();
    },start:at+.016*i,span:.152,width:r*(i%2?.14:.24),tail:1.54,steps:42});
  }
  strokes(k,k.root,'beam-fibres',color,strands);
  flare(k,g,color,r*6,[0,0,0],t=>fade(t,at-.22,at,at+.14,at+.59));
  flare(k,g,color,r*9,[0,0,length],t=>fade(t,at+.068,at+.13,at+.22,at+.63));
}

// A finite, tapered flame travels with each shot. Its tail stays short even
// across a large map and retracts completely into the point of contact.
function fireDart(k,a,b,at,hit){
  const length=a.distanceTo(b);
  if(length<.01)return;
  const g=k.group('scorching-dart',a);
  g.quaternion.setFromUnitVectors(front,b.clone().sub(a).normalize());
  const span=hit-at,tail=Math.min(1.18,length*.29);
  const geo=sheets(2,k.economy?10:19,k.economy?8:14,(u,v,i)=>{
    const angle=v*tau;
    const d=(i?.169:.085)*Math.pow(u,.83)*Math.sqrt(1-u)*2.51;
    return [Math.cos(angle)*d,Math.sin(angle)*d,u];
  });
  const m=layer(k,g,'scorching-flame',geo,ember,`
    attribute float piece;
    varying vec3 st;
    void main(){
      vec3 p=position;
      float a=uv.y*6.283185;
      float wave=sin(a*3.+age*32.+p.z*13.);
      p.xy*=1.+.25*wave+.13*sin(4.*a+p.z*26.-age*41.);
      p.x+=.039*sin(11.*p.z+age*33.)*(1.-p.z);
      p.y+=.068*(1.-p.z)*sin(13.*p.z-age*27.);
      st=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`varying vec3 st;
    vec4 paint(){
      float n=texture2D(flowTex,vec2(st.x*1.52+age*4.3,st.y+age*.46)).r;
      float heat=smoothstep(.07,.9,n*.58+st.x*.77);
      float a=st.z<.5?.94:.68*smoothstep(.23,.79,n+.29*st.x);
      return vec4(mix(tint,hot,st.z<.5?heat:.17*heat),a*smoothstep(.0,.39,st.x));
    }`,4);
  animate(k,m,t=>{
    const head=length*smooth((t-at)/span);
    const size=Math.min(head,tail)*(1.-smooth((t-hit)/.055));
    m.position.z=head-size;
    m.scale.z=Math.max(.001,size);
    return fade(t,at,at+.028,hit,hit+.055);
  });
  flare(k,g,ember,.65,[0,0,0],(t,o)=>{
    o.position.z=length*smooth((t-at)/span);
    return fade(t,at-.085,at,hit,hit+.037);
  });
  flare(k,g,ember,1.14,[0,0,length],t=>fade(t,hit-.014,hit+.016,hit+.052,hit+.19));
}

export function cannon({k,g,i,count,key},scorch=false){
  const e=k.event,n=e.shotSequence?Math.min(scorch?12:4,e.targets.length):scorch?Math.max(3,count):Math.min(4,e.beamCount??1);
  const {offset,axis}=frame(k.source,g.position.clone().add(new T.Vector3(0,.84,0)));
  const c=scorch?ember:crimson;
  let first;
  for(let j=0;j<n;j++){
    if(e.shotSequence?e.targetKeys[j]!==key:j%count!==i)continue;
    const angle=j*tau/n+.18,d=n===1?0:scorch?.51:.72;
    const a=offset(k.source,d*Math.cos(angle),d*Math.sin(angle)+.19,.17);
    const b=g.position.clone().add(new T.Vector3(.12*Math.cos(angle),.87+.15*Math.sin(angle),0));
    const at=(scorch?.263:.54)+j*(scorch?.085:.115);
    first??=at;
    const dir=b.clone().sub(a).normalize();
    iris(k,k.root,a,dir,n===1?.94:scorch?.31:.48,c,at-.31,at-.065,at+.14,at+.58);
    if(scorch)fireDart(k,a,b,at,at+.187);
    else{
      conduit(k,a,b,n===1?.273:.147,at,c);
      iris(k,k.root,a.clone().addScaledVector(dir,.31),dir,n===1?.61:.32,c,at-.18,at,at+.08,at+.37);
    }
  }
  if(first===undefined)return;
  if(i===0){
    const center=k.group('source-casting-focus',k.source);
    if(n>1)iris(k,center,new T.Vector3(0,.17,0),axis,scorch?.82:1.23,c,0,.29,first+.05,first+.47);
    gather(k,center,c,first);
  }
  const impact=first+(scorch?.187:.126);
  if(i===0)contactLight(k,c,first,impact,scorch?3.1:6.8);
  if(scorch){
    sparks(k,g,c,{start:impact,count:55,spread:.19,y:.87,span:.76,speed:1.81,up:1.6,gravity:4.1,width:.026,trail:.063});
    return;
  }
  const jets=Array.from({length:k.economy?19:44},(_,j)=>{
    const a=j*2.4,s=.61+k.rng()*.72,b=k.rng()*1.5-.49;
    return {path:u=>offset(new T.Vector3(0,.85,0),s*u*Math.cos(a),s*u*Math.sin(a)-.35*u*u,b*u).toArray(),
      start:impact+k.rng()*.12,span:.2+k.rng()*.38,tail:.51,width:.018+.036*k.rng(),steps:10};
  });
  strokes(k,g,'coronal-spray',c,jets);
  sparks(k,g,c,{start:impact,count:112,spread:.23,y:.87,span:1.12,speed:2.66,up:1.96,gravity:4.1,width:.022,trail:.089});
  const shell=layer(k,g,'impact-wave',new T.SphereGeometry(1,36,20),c,`
    varying vec3 n,v;void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectTrace(p);
    }`,`
    varying vec3 n,v;vec4 paint(){
      float d=abs(dot(normalize(n),normalize(v)));
      return vec4(mix(tint,hot,.68),.54*exp(-d*7.)+.063);
    }`,5);
  shell.position.y=.84;
  animate(k,shell,t=>{
    shell.scale.setScalar(.03+1.17*smooth((t-impact)/.34));
    return fade(t,impact,impact+.07,impact+.18,impact+.53);
  });
  k.duration=Math.max(k.duration,impact+1.45);
}

function gather(k,g,c,at){
  const paths=Array.from({length:k.economy?19:52},()=>{
    const a=k.rng()*tau,d=.52+k.rng()*.88,h=k.rng()-.5;
    return {path:u=>[Math.cos(a+u*2)*d*(1-u),Math.sin(a+u*2)*d*(1-u),h*(1-u)*1.8],
      start:k.rng()*at*.42,span:at*.56,width:.014+k.rng()*.035,tail:.71,steps:16};
  });
  strokes(k,g,'converging-motes',c,paths);
  flare(k,g,c,1.02,[0,0,0],t=>fade(t,.02,at*.82,at,at+.23));
}

// Reuse a pooled light, moving it along the first public firing line.
function contactLight(k,c,start,end,power){
  const target=k.targets[0].clone();target.y+=.89;
  k.lightAt=(light,t)=>{
    light.position.lerpVectors(k.source,target,smooth((t-start)/(end-start)));
    light.color.setHex(c[0]);
    light.distance=6;
    light.intensity=power*(.38*fade(t,.04,start,start+.09,end+.31)+fade(t,end-.05,end+.04,end+.24,end+1.02));
  };
}
export function starSalvo(k,ends){
  contactLight(k,ruby,.35,.89,3.9);
  const e=k.event,from=k.source,paths=[],c=ruby;
  const sites=e.shotSequence?k.targets:ends;
  const n=e.shotSequence?sites.length:Math.max(3,sites.length);
  const {axis,offset}=frame(from,sites[0].clone().add(new T.Vector3(0,.84,0)));
  const core=k.group('source-casting-iris',from);
  gather(k,core,c,.38);
  iris(k,core,new T.Vector3(0,.23,0),axis,1.05,c,.015,.31,.43,.85);
  for(let i=0;i<n;i++){
    const angle=(i+.5)*tau/n-.24,d=.84+.14*Math.cos(i*3);
    const to=sites[i%sites.length].clone();to.y+=.82;
    const a=offset(from,d*Math.cos(angle),d*Math.sin(angle)+.42,-.12);
    const start=.35+.071*i,span=.54+.027*(i%3);
    const path=u=>{
      const p=a.clone().lerp(to,u),r=Math.sin(Math.PI*u)*(1.32+.18*Math.sin(i*3));
      return offset(p,r*Math.cos(angle+u*.87),r*.73*Math.sin(angle+u*.87)+1.01*Math.sin(u*Math.PI)).toArray();
    };
    iris(k,k.root,a,axis,.29,c,.04+.022*i,start-.068,start,start+.21);
    paths.push({path,start,span,width:.196,steps:64,tail:.87,taper:.16});
    for(const sign of [-1,1])paths.push({path:u=>{
      const v=u*15+i,r=.073*Math.sin(u*Math.PI)*sign;
      return offset(new T.Vector3(...path(u)),r*Math.cos(v),r*Math.sin(v)).toArray();
    },start,span,width:.042,steps:58,tail:.87});
    for(let j=0;j<(k.economy?5:14);j++){
      const h=k.rng()*.79+.065,v=k.rng()*tau;
      const drift=.081+.16*k.rng();
      paths.push({path:u=>offset(new T.Vector3(...path(h)),u*drift*Math.cos(v),u*(drift*Math.sin(v)-.17)).toArray(),
        start:start+span*h,span:.19+.17*k.rng(),steps:4,tail:.61,width:.043});
    }
    flare(k,k.root,c,.79,a.toArray(),(t,m)=>{
      m.position.fromArray(path(Math.max(0,Math.min(1,(t-start)/span))));
      return fade(t,start-.23,start-.045,start+span,start+span+.12);
    });
  }
  strokes(k,k.root,'missile-travel-braid',c,paths);
  for(const p of ends){
    const j=sites.findIndex(q=>q.equals(p));
    const t=.89+.071*j+.027*(j%3),g=k.group('arcane-contact-fragments',p);
    flare(k,g,c,1.37,[0,.84,0],v=>fade(v,t-.06,t,t+.13,t+.46));
    sparks(k,g,c,{count:59,start:t,spread:.22,span:.79,y:.82,speed:2,up:1.67,gravity:3.1,trail:.082});
  }
  const bursts=[];
  for(let i=0;i<n;i++){
    const point=sites[i%sites.length],hit=.89+.071*i+.027*(i%3);
    for(let j=0;j<12;j++){
      const a=tau*j/12+.31*i,d=(j%3?.32:.73)*(.86+k.rng()*.44);
      bursts.push({path:u=>offset(point,d*u*Math.cos(a),d*u*Math.sin(a),-.34*u).add(new T.Vector3(0,.84,0)).toArray(),
        start:hit,span:.12+.085*k.rng(),steps:5,width:j%3?.044:.105,tail:1.28});
    }
  }
  strokes(k,k.root,'star-contact',c,bursts);
  k.duration=2.24+.071*n;
}

// Companion arcs for skills that share the same cast/strike dispatch.
export function crescents(k,g,c,at,scale=1){
  const sweep=tubes(7,36,5,(u,i)=>{
    const a=(u-.49)*3.98+i*.19;
    return [Math.cos(a)*scale,(.19+.12*i)+.33*Math.sin(a+i*.21),Math.sin(a)*scale,.012+.024*Math.sin(u*Math.PI)];
  });
  const m=layer(k,g,'impact-wave',sweep,c,`
    attribute float piece;varying vec2 st;
    void main(){st=vec2(uv.x,piece);gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,`
    varying vec2 st;
    vec4 paint(){return vec4(mix(tint,hot,st.x),(.19+.68*st.x)*(.6+.39*cos(st.y)));}`,4);
  animate(k,m,t=>{
    m.rotation.y=-5*(t-at);
    m.scale.setScalar(.23+smooth((t-at)/.37));
    return fade(t,at,at+.12,at+.21,at+.74);
  });
}
