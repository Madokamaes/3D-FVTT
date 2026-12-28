import * as T from 'three';
import {animate,fade,flare,ground,polar,sparks,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {circle,current,embers,gauze,life,list,pool,ripple,shine,spirals,tones} from './vfx-lit.js';
import {pressure} from './vfx-rifts.js';
import {plume} from './vfx-matter.js';

export const auras=new Map([
  ['aura-of-life',tones.healing],['aura-of-vitality',tones.lime],['aura-of-purity',tones.silver],
  ['circle-of-power',tones.gold],['aura-of-hate',tones.blood],['radiant-consumption',tones.sun],
  ['dreadful-aspect',[0x640330,0xff2240]],['channel-divinity-turn-undead',tones.sun]
]);

function wings(k,g,c,dark){
  const vanes=tubes(26,18,6,(u,i)=>{
    const s=i%2?-1:1,f=Math.floor(i/2)/12;
    return [s*(.14+u*(1.69-.92*f)),1.12+u*(1.38-f*2.42)+.37*Math.sin(u*Math.PI),
      -.14-u*(.23+.4*f),.008+.094*Math.pow(Math.sin(u*Math.PI),.72)*(1-u*.53)];
  });
  const m=relief(k,g,'apparition-wings',vanes,c,{normal:dark,
    motion:`float f=smoothstep(.05,.54,t-i*.008);
      q.x*=f;q.z-=.26*uv.x*sin(t*4.);q.y+=uv.x*(.38*(f-1.)+.09*cos(t*5.+i*.13));`,
    paint:dark?'c=tint*.18+hot*(.39*rim+.11*gleam);':'c=mix(tint,hot,shine);a=.53*rim+.27*hash;'});
  life(k,m,.08,.45,1.36,2.31);
}
export function consecrate(x){
  const {id,k,g,area}=x,c=auras.get(id);
  if(!c)return false;
  const hate=id==='aura-of-hate',fear=id==='dreadful-aspect',turn=id==='channel-divinity-turn-undead';
  const r=area?x.r:turn?2.77:fear?2.12:1.59;
  x={...x,r,c};
  circle(x,r,turn?16:hate?5:8,hate?-.43:.23);
  pool(x,r,.67);
  const center=k.group('heart',[0,area?0:1.03,0],g);
  if(fear||id==='radiant-consumption'){
    wings(k,g,c,fear);
    if(fear){
      const horns=tubes(2,23,7,(u,i)=>[(i?1:-1)*(.14+.41*Math.sin(2.6*u)),1.51+u*.93,-.19-.16*u,.102*(1-u)]);
      life(k,relief(k,g,'horned-shadow',horns,c,{paint:'c=tint*.19+rim*hot*.52;'}));
      gauze(x,{r:.66,h:2.19,open:.42,density:.9});
    }else{
      plume(k,g,c,.68,2.51,.12,1.99);
      embers(x,{count:84,up:3.42,span:1.52,gravity:.84});
    }
    pressure(k,center,c,r,.37,.93);
  }else if(hate||turn){
    const n=hate?15:28;
    const crown=tubes(n,15,6,(u,i)=>{
      const a=i*tau/n;
      return [...polar(a+(hate?u*.37:0),r*(hate?.79-.22*u:.76+.21*u),.018+u*(.74+.64*(i%2))),.075*(1-u)+.004];
    });
    const m=relief(k,g,'crown-of-judgment',crown,c,{normal:hate,
      motion:'q.y*=smoothstep(.12,.52,t);q.xz=spin(t*.27)*q.xz;',
      paint:hate?'c=tint*.43+hot*(rim*.69+.11*lit);':'a=.63*rim+.21;'});
    life(k,m,.07,.44,1.43,2.26);
    if(turn){
      ripple(x,{n:40,r,at:.36});shine(x,[0,1.4,0],2.48,.4);
      pressure(k,center,c,r,.37,.98);
      strokes(k,g,'solar-cross',c,[[0,2.94],[1.12,1.86]].map(([w,h])=>({
        path:u=>[w*(2*u-1),w?h:.13+u*h,-.46],start:.16,span:.31,tail:4.64,width:.204})));
    }else{
      gauze(x,{h:1.42,r:r*.81,wind:-1.21,density:.55,slope:-1.9});
      spirals(x,{up:false,r,turns:-.62,span:.83,top:1.58});
    }
  }else if(id==='circle-of-power'){
    const dome=relief(k,g,'cathedral-vault',new T.SphereGeometry(r,56,26,0,tau,0,Math.PI/2),c,{
      normal:false,motion:'q.y*=1.42*smoothstep(.03,.71,t);',
      paint:`float arch=line(fract(12.*shape.x+.5)-.5,.012);
        float roof=line(shape.y-.46-.21*abs(sin(37.699*shape.x)),.004);
        c=mix(tint,hot,roof+.41*rim);a=.21*rim+.49*roof+.36*arch+.024;`});
    life(k,dome,.04,.53,1.84,2.38);
    circle(x,r*.68,12,-.31);
  }else{
    const pure=id==='aura-of-purity',lifeAura=id==='aura-of-life';
    if(lifeAura){
      const petals=tubes(12,18,6,(u,i)=>[...polar(i*tau/12+.44*u,r*(.13+.69*u),.05+u*u*(.58+.71*(i%2))),.016+.153*Math.sin(u*3.14)]);
      life(k,relief(k,g,'lotus',petals,c,{normal:false,motion:'q.xz*=smoothstep(.01,.76,t);',
        paint:'a=.41*rim+.17*gleam+.08;c=mix(tint,hot,shape.x*shape.x);'}));
    }else if(pure){
      const rain=assembly(put=>{
        for(let j=0;j<53;j++)put(new T.OctahedronGeometry(1),polar(j*2.4,r*(.44+.48*k.rng()),0),[.031,.092,.031],[0,0,0],j);
      });
      life(k,relief(k,g,'crystal-rain',rain,c,{motion:'float u=fract(i*.618+t*.71);q.y+=2.36*(1.-u);alpha=sin(3.14159*u);'}));
      gauze(x,{h:2.31,r:r*.78,n:7,slope:.13,density:.31});
    }else for(let i=0;i<3;i++)pressure(k,center,c,r,.17+i*.41,.91,.63);
    spirals(x,{n:pure?4:9,turns:pure?-.27:lifeAura?.36:1.27,top:2.1,r:r*.77,span:1.12,width:.062});
    embers(x,{radius:r*.52,count:54,up:2.38,span:1.25});
  }
  return true;
}

export function restorationBloom(k,g,c,at,word){
  if(word){
    const font=relief(k,g,'hymn',new T.SphereGeometry(.58,28,21),tones.healing,{
      normal:false,motion:'q.y=q.y*1.54+.89;',
      paint:'a=(rim*.44+.08)*(.63+.37*cos(18.*local.y-9.*t));'});
    life(k,font,at,at+.27,at+.63,at+1.31);
    sparks(k,g,c,{count:34,start:at,spread:.37,up:1.87,speed:.31,radius:.51,span:1.04,trail:.09});
  }
  strokes(k,g,word?'harmonic-rings':'mending-petals',c,list(word?4:9,(j,f)=>({
    start:at+.34*f,span:.41,tail:1.24,width:word?.043:.072,steps:42,
    path:u=>word?polar(tau*u,.49+.13*Math.sin(12*u),.65+1.05*f+.14*Math.sin(tau*u)):
      polar(f*tau+.28*u,.24+.47*Math.sin(u*3.14),.05+1.62*u)
  })));
}

export function hands(x,item){
  const {k,g}=x,c=tones.gold;
  const palm=k.group('palmar-focus',k.source);
  flare(k,palm,c,.94,[0,0,0],t=>fade(t,.02,.23,.41,.92));
  const model=item?.model;
  let hand;
  if(item?.group?.visible)model?.traverseVisible?.(node=>{
    if(node.isBone&&/^(hand_r|hand\.R|RightHand|gripR)$/.test(node.name))hand=node;
  });
  if(hand){
    const p=new T.Vector3();
    k.root.userData.afterPose=()=>{
      palm.visible=item.model===model&&item.group.visible&&model.visible&&hand.visible;
      if(palm.visible)palm.position.copy(k.root.worldToLocal(hand.getWorldPosition(p)));
    };
  }
  strokes(k,palm,'converging-grace',c,list(15,(j,f)=>({start:f*.17,span:.29,width:.041,tail:1.12,
    path:u=>polar(j*2.4+u*2,.54*(1-u),Math.cos(j*71)*.38*(1-u))})));
  current({...x,c},{at:.23,period:.57,bend:.21});
  restorationBloom(k,g,c,.34,false);
  const wash=relief(k,g,'ascending-warmth',new T.SphereGeometry(.52,32,18),c,{
    normal:false,motion:'q.y=q.y*1.72+.89;',
    paint:'float u=exp(-sq((local.y-(t-.26)*1.71)*3.7));a=u*(.2+.7*rim);c=mix(tint,hot,rim);'});
  life(k,wash,.24,.44,1.44,1.87);
  ground(k,g,c,1.16,t=>fade(t,.21,.54,.93,1.84));
  sparks(k,g,c,{count:79,start:.32,radius:.36,up:2.14,gravity:.49,speed:.18,span:1.36,spread:.48});
}
