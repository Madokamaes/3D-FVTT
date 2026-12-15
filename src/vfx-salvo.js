import * as T from 'three';
import {animate,fade,flare,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {embers,life,list,nFor,pool,ripple,shine,spirals,tones} from './vfx-lit.js';
import {discharge,plume} from './vfx-matter.js';
import {axisOf} from './vfx-weather.js';
import {armament,lightEdge} from './vfx-armament.js';
import {followBlade,mountArrow} from './vfx-attachments.js';
import {comet,wave,leaves} from './vfx-gesture.js';

function barrage(x){
  const {k,g,c,r}=x;
  const axis=axisOf(k,true);
  // Use the actual cone axis. An unrecognised polygon only receives rain
  // straight down at samples from inside that same public footprint.
  const count=nFor(k,38),parent=axis?.g??g;
  const positions=axis?list(count,(i,f)=>{
    const u=.48+.51*k.rng();
    return [u*axis.l,.063,(2*f-1)*axis.w*u*.963];
  }):k.area?k.area.sample(count).map(v=>v.sub(g.position).toArray()):
    list(count,(_,f)=>polar(tau*f,r*.76*k.rng(),.1));
  const volleys=positions.map(([x,,z],i)=>{
    const start=.096+.29*k.rng(),span=.388+.174*k.rng();
    const curve=u=>[x*(axis?u:1),.12+(1-u)*(axis?.86:2.31)+Math.sin(u*Math.PI)*(.53+.32*Math.cos(i*2.41)),z*(axis?u:1)];
    return {start,span,curve};
  });
  const arrows=assembly(put=>{
    for(const [i,{curve}] of volleys.entries()){
      const p=curve(1),v=new T.Vector3().fromArray(p).sub(new T.Vector3().fromArray(curve(.967))).normalize();
      const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v);
      const local=t=>p.map((a,j)=>a-t*v.getComponent(j));
      put(new T.CylinderGeometry(.012,.014,.61,5),local(.302),[1,1,1],q,i,p);
      put(new T.ConeGeometry(.057,.19,4),local(.028),[1,1,1],q,i,p);
      put(new T.OctahedronGeometry(1),local(.563),[.052,.091,.041],q,i,p);
    }
  });
  const timing=[];
  for(const i of arrows.attributes.piece.array)timing.push(volleys[i].start,volleys[i].span);
  arrows.setAttribute('flightTime',new T.Float32BufferAttribute(timing,2));
  const m=relief(k,parent,'conjured-volley',arrows,c,{
    motion:`float u=clamp((t-flightTime.x)/flightTime.y,0.,1.);
      q-=pivot;
      ${axis?'q.xy=spin((1.-u)*.94)*q.xy;':''}
      q.xz+=pivot.xz*${axis?'u':'1.'};
      q.y+=.12+(1.-u)*${axis?'.86':'2.31'}+sin(u*3.14159)*(.53+.32*cos(i*2.41));
      alpha=smoothstep(.0,.15,u)*(1.-smoothstep(.13,.53,t-flightTime.x-flightTime.y));`,
    paint:'c=mix(tint,hot,.48+.46*lit+.19*rim);'
  });
  m.material.vertexShader='attribute vec2 flightTime;\n'+m.material.vertexShader;
  life(k,m,.08,.19,.87,1.4);
  strokes(k,parent,'silver-fletching',c,volleys.map(({start,span,curve})=>({
    path:curve,start,span,width:.059,tail:.59,steps:19
  })));
  if(axis){
    const chains=list(3,(_,i)=>({path:u=>[u*axis.l,.051,(i-1)*axis.w*u],start:.061,width:.078,span:.47,tail:1.33}));
    strokes(k,parent,'cone-edges',c,chains);
  }
}

function chargedShot(x){
  const {k,g,c,i,mount}=x;
  if(x.focus||k.event.selfTarget){armament({...x,form:'quiver'});return;}
  const live=!x.area&&k.event.attack&&mount?.ammo&&mount.release!=null&&x.count===1&&k.event.lifecycle?.phase!=='sustain';
  const release=live?mount.release:.443,hit=x.impactDelay??release+.48;
  if(live){
    const {flight}=mountArrow(k,mount,c);
    if(release>.96)k.scoreId='lightning-arrows-drawn';
    k.duration=Math.max(k.duration,hit+.69);
    const charge=k.group('gathering-static');
    k.updates.push(()=>charge.position.copy(flight.tip));
    strokes(k,charge,'static-filaments',c,list(19,(j,f)=>{
      const a=tau*f*7+.18;
      return {start:.024+release*f*.91,span:.173,tail:.78,width:.031,steps:14,
        path:u=>polar(a+.68*u+.18*Math.sin(u*25),(.43+.065*Math.sin(u*19+j))*(1-u),(.37*Math.sin(j*7.3)+.086*Math.cos(u*31))*(1-u))};
    }));
    flare(k,charge,c,.74,[0,0,0],t=>flight.active?fade(t,.03,release*.63,release-.02,release+.13)*(.7+.19*Math.sin(t*39)):0);
    k.updates.push(t=>{charge.visible=flight.active&&t<release+.16;});
    const back=k.source.clone().sub(g.position).normalize();
    const ribbons=sheets(6,39,1,(u,v,j)=>{
      const a=1.047*j+u*11.7,d=.105+.073*Math.sin(u*31.+j)+.08*(v-.5);
      return [back.x*u*2.03+d*Math.sin(a)*back.z,
        back.y*u*.14+d*Math.cos(a)+(v-.5)*.072,back.z*u*2.03-d*Math.sin(a)*back.x];
    });
    const wake=layer(k,k.root,'lightning-fletching',ribbons,c,
      `varying vec2 f;void main(){f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
      `varying vec2 f;vec4 paint(){
        float t=pow(.5+.5*sin(f.x*34.-age*23.),4.);
        return vec4(mix(tint,hot,.48+.52*t),(.28+.72*t)*(1.-f.x));
      }`,5);
    animate(k,wake,t=>{
      wake.position.copy(flight.tip);
      wake.scale.setScalar(Math.min(1,Math.max(0,(t-release)*5)));
      return flight.active?fade(t,release,release+.031,hit-.018,hit):0;
    });
    flare(k,k.root,c,.93,[0,0,0],(t,m)=>{
      m.position.copy(flight.tip);
      return flight.active?fade(t,release-.28,release,hit-.032,hit):0;
    });
  }else if(!x.area){
    comet(x,{at:release,span:.48,depth:.069,width:.153,bend:.136});
  }
  if(!x.area&&k.event.area){
    k.root.userData.arrowImpact=hit;
    return;
  }
  k.duration=Math.max(k.duration,hit+.91);
  const dest=new T.Vector3(0,x.area?.14:.81,0);
  for(let j=0;j<3;j++){
    const d=new T.Vector3(...polar(j*2.094+i*.61,x.r*(x.area?.81:1.16),.081));
    discharge(k,g,c,dest,d,hit-.07+j*.023,.063,.34,.073);
  }
  wave(x,{r:x.r,at:hit-.05});shine(x,dest.toArray(),1.67,hit);
  embers(x,{y:.72,start:hit,count:46,up:1.94,speed:1.58});
}

function burning(x){
  const {k,g,c,mount}=x;
  if(x.id==='produce-flame'){
    if(!x.focus&&!k.event.selfTarget&&!x.area){
      const path=comet(x,{at:.136,span:.537,width:.166,depth:.09,bend:.37,turns:1.29});
      const flame=plume(k,k.root,c,.21,.47,.057,.757);
      k.updates.push(t=>flame.position.fromArray(path(Math.min(1,Math.max(0,(t-.136)/.537)))));
      shine(x,[0,.76,.12],1.23,.678);
      plume(k,g,c,.39,1.41,.568,1.27);
      embers(x,{y:.67,start:.629,count:47,radius:.137,speed:1.71});
    }else{
      plume(k,g,c,.41,1.04,.013,2.26);
      shine(x,[0,.26,0],1.47,.363);embers(x,{y:.21,up:1.41});
    }
    return;
  }
  if(x.id==='heat-metal'){
    const geo=assembly(put=>{
      for(let j=0;j<10;j++){
        const a=tau*j/10;
        for(let i=0;i<4;i++){
          const y=.595+i*.153-.059*Math.sin(a*2.95),d=.263+.014*i;
          const p=polar(a,d,y),q=[0,-a,0];
          put(new T.BoxGeometry(1,1,1),p,[.049,.145,d*.587],q,i);
          put(new T.OctahedronGeometry(.021),polar(a,d+.033,y+.037),[1,1,1],q,i+4,p);
        }
      }
      for(const d of [-1,1])put(new T.SphereGeometry(1,14,6,0,tau,0,1.67),
        [.292*d,1.128,0],[.176,.152,.188],[0,0,-d*.51],3);
    });
    const iron=relief(k,g,'heated-lamellae',geo,c,{
      motion:'alpha=smoothstep(.01,.31,t-mod(i,4.)*.046);q.xz*=1.+.04*sin(6.*t+q.y*3.);',
      paint:`float heat=(.76+.24*sin(5.41*t-5.*local.y))*smoothstep(.12,.73,t);
        vec2 edge=abs(shape.xy-.5);
        float border=smoothstep(.372,.482,max(edge.x,edge.y));
        c=mix(vec3(.19,.18,.17)*(.44+.75*lit),mix(tint*.58,hot,.19*lit+.21*hash+.45*gleam+.29*border),heat);
        if(i>3.5)c=mix(tint,hot,.83);
        a=.86;`
    });
    life(k,iron);
    for(const d of [-1,1]){
      const plate=plume(k,g,c,.132,.93,.19+.06*d,1.96);
      plate.position.set(.263*d,.64,0);
    }
    spirals(x,{r:.54,turns:1.19,n:4,top:1.17,span:.66});
    embers(x,{y:.91,up:1.28,radius:.246,speed:1.08,gravity:3.81,start:.36});
    pool(x,1.14);shine(x,[.298,1.03,.119],.94,.577);return;
  }
  // A real attack gets the contact arc. A separate, caster-bound blade
  // remains after the swing, never a lasting patch of fire on the victim.
  if(!x.focus&&!k.event.selfTarget&&k.event.attack){
    g.userData.openingOnly=true;
    armament({...x,form:'cleave'});
  }
  if(x.i)return;
  const bearer=k.group('conjured-sabre',k.event.source);
  bearer.userData.wardAnchor=k.event.sourceKey;
  const sword=k.group('curved-flame',[.307,.513,.177],bearer);
  sword.rotation.z=-.49;
  const blade=sheets(3,34,5,(u,v,i)=>[.19*u*u+(.104+.018*i)*(v-.5)*(1-u**3),u*1.11,.047*(i-1)]);
  const m=layer(k,sword,'conjured-flame-blade',blade,c,`
    varying vec2 f;void main(){vec3 q=position;q.y*=smoothstep(.037,.39,age);f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));}`,
    `varying vec2 f;vec4 paint(){
      float n=texture2D(flowTex,vec2(f.y*.49,f.x-age*.99)).r;
      return vec4(mix(tint,hot,.3+.69*n),1.-.73*smoothstep(.19,.5,abs(f.y-.5)));
    }`,4);
  life(k,m);
  for(let i=0;i<4;i++)plume(k,sword,c,.097,.487,.08+.04*i,2.13).position.set(.016*i*i,i*.221,0);
  if(mount){
    const grip=new T.Vector3(),tip=new T.Vector3(),axis=new T.Vector3(0,1,0);
    k.root.userData.afterPose=()=>{
      if(!mount.sample(grip,tip)){sword.visible=false;return;}
      bearer.worldToLocal(grip);bearer.worldToLocal(tip);
      sword.position.copy(grip);sword.quaternion.setFromUnitVectors(axis,tip.sub(grip).normalize());
    };
  }
}

function oak(x){
  const {k,g,c,mount}=x;
  if(k.event.attack&&!x.focus&&!k.event.selfTarget){
    if(mount)followBlade(k,mount,c,.91);
    ripple(x,{h:.88,span:.31,r:1.07,at:.26});shine(x,[0,.85,.13],.94,.406);
  }else if(mount)lightEdge(x);
  else{
    const branch=tubes(4,14,6,(u,i)=>i===0?[.54-.19*u,.087+1.56*u,.23+.034*Math.sin(u*9),.047+.023*u]:
      [.4+(i-2)*u*.265,1.13+.42*u,.246+Math.sin(5*i)*u*.13,.035*(1-u*.87)]);
    life(k,relief(k,g,'living-oak',branch,tones.earth,{motion:'q.y*=smoothstep(.02,.427,t);'}));
  }
  leaves(x,{r:.61,h:1.63,n:31});spirals(x,{turns:1.32,n:5,r:.64,span:.76});pool(x,.94);
}

export function salvo(x){
  switch(x.id){
    case 'conjure-barrage':barrage(x);break;
    case 'lightning-arrows':chargedShot(x);break;
    case 'produce-flame':case 'heat-metal':case 'flame-blade':burning(x);break;
    case 'shillelagh':oak(x);break;
    default:return false;
  }
  return true;
}
