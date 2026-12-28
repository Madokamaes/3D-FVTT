import * as T from 'three';
import {FEATURE_CATALOG} from './spell-catalog.js';
import {partyFeatures} from './party-spells.js';
import {circleFrame,assembly,relief,tubes} from './vfx-forms.js';
import {fade,ground,polar,sparks,strokes,tau} from './vfx-traces.js';
import {circle,embers,gauze,life,list,ripple,shine,spirals,tones} from './vfx-lit.js';
import {auras,consecrate,hands} from './vfx-reliquary.js';
import {iris} from './vfx-starlight.js';

function hunt(x){
  const {id,k,g}=x;
  if(id==='cats-claws'||id==='dread-ambusher'){
    const ambush=id==='dread-ambusher',c=ambush?tones.dusk:tones.silver;
    const cuts=list(ambush?2:4,(i,f)=>({start:.122+.21*f,span:ambush?.22:.159,tail:2.41,width:ambush?.24:.085,
      path:u=>ambush?[(i?1:-1)*(u-.5)*2.34,.48+u*.91,.52-.41*Math.cos(5*u)]:
        [-.96+u*1.46+f*.56,1.39-u*1.2+.23*Math.sin(u*3.14)+f*.24,.51*Math.sin(u*3.14)]}));
    strokes(k,g,'gouges',c,cuts.map(s=>({...s,width:s.width*2.07})),true);
    strokes(k,g,'talons',c,cuts);
    if(ambush){
      gauze({...x,c},{h:1.94,r:.62,n:11,wind:2.6,density:.94});
      const darts=list(7,(i,f)=>({start:.08+.16*f,span:.217,tail:1.19,width:.188,
        path:u=>[(1-u)*(i%2?-1.5:1.5),.88+(1-u)*Math.sin(i)*.82,(1-u)*Math.cos(i)]}));
      strokes(k,g,'flanking-shadows',c,darts,true);
    }
    shine({...x,c},[0,.89,.37],1.04,.32);
    embers({...x,c},{y:.87,count:43,speed:1.79,up:1.12,gravity:4,trail:.09});
  }else if(id==='favored-foe'||id==='sharpshooter'){
    const aim=id==='sharpshooter',c=aim?tones.silver:tones.blood;
    const center=new T.Vector3(0,aim?1.38:.94,aim?.41:.28);
    iris(k,g,center,new T.Vector3(0,.27,1).normalize(),aim?.56:.88,c,.04,.39,1.03,1.74);
    const brackets=list(aim?4:6,(i,f)=>({start:.08+.14*f,span:.38,width:.062,tail:2.24,
      path:u=>{const a=f*tau+(aim?0:u*.94),r=(1-u)*1.07+.113;
        return [r*Math.cos(a),center.y+r*Math.sin(a),center.z+.11*u];}}));
    strokes(k,g,'sighting',c,brackets);
    if(!aim)ripple({...x,c},{r:1.27,at:.36});
    else circle({...x,c},.91,4);
    shine({...x,c},center.toArray(),.74,.49);
  }else{
    const hide=id==='cunning-action-hide',dash=id==='cunning-action-dash',c=hide?tones.dusk:dash?tones.time:tones.wind;
    const trails=list(18,(i,f)=>({start:.024+.23*f,span:hide?.62:.31,tail:1.13,width:hide?.218:.083,
      path:u=>hide?polar(i*2.4+3.5*u,.82-.63*u,1.86*u):dash?
        [(f-.5)*1.14,.09+.74*Math.sin(i)**2+.23*u,.45-2.03*u]:
        polar(i*2.4+u*.36,.19+u*1.21,.06+.57*Math.sin(u*3.14)*f)}));
    strokes(k,g,'shadow-step',c,trails,hide);
    if(hide)gauze({...x,c},{h:1.95,r:.63,density:.86,slope:2.4,wind:-1.21});
    else if(!dash)for(const s of [-1,1])iris(k,g,new T.Vector3(s*.43,.77,0),new T.Vector3(s,.37,0).normalize(),.72,c,.05,.23,.35,.92);
    else for(let j=0;j<3;j++)ground(k,g,c,.87,t=>fade(t,.13*j,.13*j+.09,.13*j+.14,.13*j+.48)).position.z=-.41*j;
    sparks(k,g,c,{count:47,start:.076,speed:hide?.54:1.97,span:.72,up:hide?1.76:.72,gravity:1.4});
  }
}

const effectMap=new Map(FEATURE_CATALOG.filter(x=>partyFeatures.has(x.identifier)).map(x=>[x.identifier,x.effect]));
export function partyAction(k,{item}){
  const e=k.event,id=e.partyFeature;
  if(!effectMap.has(id)||effectMap.get(id)!==e.effect||e.featureId||e.spellId||
    e.spatial!==true||e.geometryMasked||!e.sourceKey||!Array.isArray(e.targetKeys))return false;
  const aura=auras.has(id),self=aura||id.startsWith('cunning-')||id==='sharpshooter'||e.selfTarget;
  const target=self?e.source:e.targets[0],key=self?e.sourceKey:e.targetKeys[0];
  if(aura&&e.area&&!e.templateId){
    const x={k,g:k.group('source-casting-presence',k.source),c:auras.get(id),at:.03};
    shine(x,[0,0,0],.84,.18);embers(x,{count:21,y:0});
    k.root.userData.sourceOnly=true;k.duration=1.16;
    k.score=e.lifecycle?.phase==='sustain'?[]:[{name:'score-'+id,position:e.source,at:.015}];
    return true;
  }
  if(e.templateId&&(!aura||!k.area||!e.area||e.motion!==null))return false;
  if(!self&&(!key||!target||e.targetKeys.length!==e.targets.length))return false;
  k.duration=aura||id==='lay-on-hands'?2.57:2.11;
  const frame=k.area?circleFrame(k):{g:k.group('recipient-'+id,target),r:.94};
  const x={...frame,id,k,at:.04,area:!!k.area};
  if(!k.area){frame.g.userData.wardAnchor=key;k.root.userData.settleAt=1.17;}
  if(!consecrate(x)){
    if(id==='lay-on-hands')hands(x,item);else hunt(x);
  }
  k.score=e.templateId||e.lifecycle?.phase==='sustain'?[]:[{name:'score-'+id,position:e.source,at:.015}];
  k.root.userData.score=id;
  return true;
}

// Extra motion for the established ranger props. The original rope, noose,
// masks, quiver and sprouts still supply the physical silhouettes.
export function trailcraft(x){
  const {id,k,g,c,r}=x;
  if(id==='disguise-self'){
    const veil=tubes(9,31,5,(u,i)=>[...polar(i*tau/9+u*3.7,.54-.19*u,.07+1.89*u),.008+.047*Math.sin(3.14*u)]);
    life(k,relief(k,g,'silk-unravelling',veil,c,{normal:false,
      motion:'q.xz=spin(t*2.1)*q.xz;alpha=exp(-pow(abs(uv.x-t*.82+.14)*3.8,2.));'}));
  }else if(id==='rope-trick'){
    strokes(k,g,'pocket-stars',c,list(23,(i,f)=>({path:u=>polar(i*2.4+u*4.2,.79*(1-u),1.16+1.39*u),
      start:.17+f*.99,span:.54,tail:.31,width:.041})));
  }else if(id==='pass-without-trace'){
    gauze(x,{r:r*.81,h:1.68,wind:-1.9,slope:-2.51,density:.69});
    strokes(k,g,'erased-steps',c,list(14,(i,f)=>({path:u=>polar(i*2.4+u*1.9,r*(1-u),.03+.16*u),
      start:f*.71,span:.43,tail:1.57,width:.24})),true);
  }else if(id==='snare'||id==='ensnaring-strike'){
    const bind=id==='ensnaring-strike';
    const spurs=assembly(put=>{
      for(let i=0;i<39;i++){
        const u=i/39,a=bind?u*16.4:i*2.4;
        put(new T.ConeGeometry(.047,.24,5),polar(a,bind?.47:.62*r,bind?.12+1.31*u:.12),[1,1,1],[0,-a,-.93],i);
      }
    });
    life(k,relief(k,g,'locking-barbs',spurs,c,{motion:'float f=smoothstep(.19,.49,t-i*.008);q=(q-pivot)*f+pivot;alpha=f;'}));
    if(bind)spirals(x,{n:4,r:.91,top:1.48,span:.46,turns:1.51,close:.61,width:.07});
    else circle(x,r*.98,6,-.31);
  }else if(id==='hail-of-thorns'||id==='cordon-of-arrows'){
    const rain=id==='hail-of-thorns';
    strokes(k,g,rain?'thorn-rain':'warding-threads',c,list(rain?29:4,(i,f)=>({
      path:u=>rain?polar(i*2.4,r*(.27+.66*f)+.52*(1-u),.09+2.91*(1-u)):
        polar(f*tau+u*1.571,r*.72,.18+.73*Math.sin(u*3.14)),
      start:.076+(rain?.53:.24)*f,span:rain?.35:.57,tail:rain?.37:2.13,width:rain?.039:.07})));
    if(!rain)circle(x,r,4);
  }
}
