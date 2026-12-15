import * as T from 'three';
import {combatNatureEndpoints,combatNatureSpellId,combatNatureTravel} from './vfx-combat-nature-spells.js';
import {followBlade,shadowArrow} from './vfx-attachments.js';
import {crystalShield,gildedArmor,clockwork} from './vfx-wards.js';
import {layer,animate,sheets,surfaceVertex,fade,polar,tau,strokes,ground,flare,sparks,spectrum as ink} from './vfx-traces.js';

const cue=(name,position,at=.035)=>({name:'score-'+name,position,at});
const bow=(a,b,u,h,w)=>{
  const sin=Math.sin(Math.PI*u),dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
  return [a.x+dx*u-dz/len*w*sin,a.y+(b.y-a.y)*u+sin*h,a.z+dz*u+dx/len*w*sin];
};

function missile(k){
  const ends=combatNatureEndpoints(k);
  if(!ends.length||!combatNatureTravel(k.event))return false;
  const paths=[],from=k.source;
  const burst=k.group('source-casting-iris',from);
  flare(k,burst,ink.arcane,.76,[0,0,0],t=>fade(t,.025,.17,.23,.51));
  sparks(k,burst,ink.arcane,{start:.12,count:30,span:.56,speed:.75,gravity:.72});
  // One display volley, even with multiple public endpoints. The strands
  // illustrate force in flight and do not encode a number of damage rolls.
  for(const end of ends){
    const to=end.clone();to.y+=.74;
    for(let j=-1;j<=1;j++){
      const start=.145+(j+1)*.058,span=.61+.035*j;
      const path=u=>bow(from,to,u,.44+.94*(1-Math.abs(j))+.18*j,j*1.04);
      paths.push({path,start,span,tail:.64,width:.152,taper:.18,steps:72});
      if(!k.economy)for(const sign of [-1,1]){
        paths.push({path:u=>{
          const p=path(u),a=u*18+j,r=.085*Math.sin(u*Math.PI)*sign;
          p[1]+=Math.cos(a)*r;p[2]+=Math.sin(a)*r;return p;
        },start,span,tail:.58,width:.026,alpha:.85,steps:72});
      }
      flare(k,k.root,ink.arcane,.37,from.toArray(),(t,m)=>{
        m.position.fromArray(path(Math.min(1,Math.max(0,(t-start)/span))));
        return fade(t,start-.07,start+.015,start+span,start+span+.10);
      });
    }
    const site=k.group('arcane-contact-fragments',end);
    flare(k,site,ink.arcane,1.06,[0,.74,0],t=>fade(t,.69,.748,.94,1.38));
    sparks(k,site,ink.arcane,{count:58,start:.715,spread:.24,span:.79,y:.74,speed:1.62,up:1.24,gravity:3,trail:.075});
    ground(k,site,ink.arcane,1.08,t=>fade(t,.68,.78,.96,1.5));
  }
  strokes(k,k.root,'missile-travel-braid',ink.arcane,paths);
  k.root.userData.combatNatureSpell='magic-missile';
  k.duration=1.95;
  k.score=[cue('missile',k.event.source),cue('missile-hit',ends[0].toArray(),.705)];
  return true;
}

// The entire crescent is swept on one inclined plane. The cutting edge,
// secondary nicks and the point of contact follow the same timed arc.
function smite(k,targets){
  const colors=[0xff690b,0xffef9c];
  for(const p of targets){
    const g=k.group('smite-swing',p);
    const dx=p.x-k.source.x,dz=p.z-k.source.z;
    g.rotation.y=-Math.atan2(dz,dx);
    const reach=Math.min(1.95,Math.max(1,Math.hypot(dx,dz)));
    const slash=(u,v=0)=>{
      const a=u*2.09-.56,b=Math.sin(u*Math.PI);
      const radius=1.88-v*.70*b;
      return [radius*Math.sin(a)-.84-.36*b-(reach-1.6)*(1-u),.055+.88*radius*Math.cos(a),
        -.74+u*1.88+.40*b-.27*v*b];
    };
    const blade=layer(k,g,'smite-gold-crescent',sheets(1,68,2,slash),colors,surfaceVertex,
      `varying vec3 pos;
      vec4 paint(){
        float u=pos.x,v=pos.y,dt=(age-.163)/.414-u;
        float n=texture2D(flowTex,vec2(u*1.9-age*1.2,v*.38)).r;
        float edge=exp(-v*9.);
        float band=line(v-.22-.032*n,.012)+.51*line(v-.74+.04*n,.006);
        float erosion=v+.41*max(dt-.46,0.)+.32*(n-.5)*v;
        float body=(1.-smoothstep(.12,1.,erosion))*smoothstep(-.035,.018,dt);
        float a=body*(1.-smoothstep(.18,1.58,dt))*(1.-smoothstep(.66,1.02,age));
        return vec4(mix(tint,hot,min(1.,edge*2.+band))*2.8,a*(.27+edge+band+.3*n));
      }`,3);
    animate(k,blade,t=>fade(t,.14,.21,.71,1.03));
    const trails=[{path:slash,start:.163,span:.414,tail:1.48,width:.138,taper:.37,steps:66}];
    for(let j=0;j<10;j++){
      const v=(j%2?-.07:.16)*(1+j*.41),offset=k.rng()*.19;
      trails.push({path:u=>slash(offset+u*(.81-offset*.32),v),start:.18+offset*.41,
        span:.34,tail:1.52,width:j%3?.018:.05,alpha:.78});
    }
    // Embers continue in the direction of the swing across the ground.
    for(let j=0;j<42;j++){
      const d=k.rng(),len=.38+1.31*k.rng(),y=.19+.76*k.rng(),s=k.rng();
      trails.push({path:u=>[.05+len*u,y*(1-u)+.034+u*u*d*.28,.24+u*(s*1.75-.14)],
        start:.36+.12*d,span:.14+.27*s,tail:.81,width:.014+.036*d,steps:7});
    }
    strokes(k,g,'smite-follow-through',ink.gold,trails);
    flare(k,g,ink.gold,.67,slash(0),(t,m)=>{
      m.position.fromArray(slash(Math.min(1,Math.max(0,(t-.163)/.414))));
      return fade(t,.025,.156,.56,.71);
    });
    flare(k,g,ink.gold,1.22,[.14,.88,.36],t=>fade(t,.345,.419,.46,.73));
    ground(k,g,colors,1.54,t=>fade(t,.29,.42,.51,1.12));
    sparks(k,g,ink.gold,{count:91,start:.401,span:1.08,speed:1.48,y:.69,up:1.16,gravity:3.7,trail:.073});
    const scar=k.group('smite-ground-cut',[1.02,.05,1.11],g);
    sparks(k,scar,colors,{count:65,start:.55,span:.92,speed:.81,up:2.37,gravity:4.1,trail:.048});
  }
  k.duration=1.74;
}

function sneak(k,targets){
  const g=k.group('source-cut',k.source);
  flare(k,g,ink.blood,.42,[0,0,0],t=>fade(t,.03,.1,.12,.32));
  for(const p of targets){
    const hit=k.group('stealth-cut',p),axis=k.source.clone().sub(p);
    hit.rotation.y=Math.atan2(axis.x,axis.z)+Math.PI/2;
    const cuts=[];
    for(const s of [-1,1]){
      const path=u=>[s*(u-.48)*1.95,1.51-1.48*u+.15*Math.sin(u*Math.PI),-.57+u*1.19+s*.12];
      cuts.push({path,start:s<0?.175:.367,span:.138,tail:3.5,width:.127});
    }
    strokes(k,hit,'shadow-gouge',ink.blood,cuts.map(c=>({...c,width:.36,tail:5.6})),true);
    strokes(k,hit,'scarlet-edge',ink.blood,cuts.flatMap(c=>[c,{...c,path:u=>{
      const v=c.path(u);v[1]+=.085;v[2]+=.048;return v;
    },width:.025,tail:4.5}]));
    const flecks=[];
    for(let i=0;i<28;i++){
      const a=i*2.4,r=.32+.97*k.rng(),h=k.rng()*1.45-.65;
      flecks.push({path:u=>polar(a+.18*u,r*u,.74+h*u),steps:6,start:.32+k.rng()*.16,span:.35,tail:.46,width:.017+.08*k.rng()});
    }
    strokes(k,hit,'ink-fragments',ink.blood,flecks,true);
    flare(k,hit,ink.blood,.93,[0,.77,.22],t=>fade(t,.36,.461,.5,.89));
    sparks(k,hit,ink.blood,{count:82,start:.25,spread:.22,span:.85,speed:1.65,y:.73,up:1.1,gravity:2.5,trail:.075});
  }
  k.duration=1.55;
}
function dash(k){
  const g=k.group('footwork',k.event.source),paths=[];
  // A local gust around the feet, without predicting a move or destination.
  for(let i=0;i<16;i++){
    const h=.09+k.rng()*.6,a=i*2.4;
    paths.push({path:u=>polar(a+u*3.8,.26+.87*u,.05+h*u*u),
      start:.035+.022*i,span:.38,tail:.63,width:i%3?.036:.10,alpha:i%3?.71:.95});
  }
  strokes(k,g,'dash-heel-wake',ink.wind,paths);
  sparks(k,g,ink.gold,{count:68,start:.09,spread:.18,span:.85,speed:1.9,up:.93,gravity:2.65,trail:.093});
  ground(k,g,ink.wind,1.34,t=>fade(t,.02,.14,.24,.73));
  k.duration=1.35;
}

export function buildHighlights(k,{mount,flight}={}){
  const e=k.event;
  if(e.area||e.templateId||e.spatial!==true||e.geometryMasked)return false;
  if(combatNatureSpellId(e)==='magic-missile')return missile(k);
  const self=e.selfTarget&&['mage-armor','shield'].includes(e.spellId);
  const keys=self?[e.sourceKey]:e.targetKeys;
  const targets=self?[new T.Vector3(...e.source)]:k.targets;
  if(targets.some((_,i)=>!keys?.[i]))return false;
  const ward=e.effect==='shield'&&e.visualVariant==='shield'&&['mage-armor','shield'].includes(e.spellId);
  const haste=e.effect==='bless'&&e.spellId==='haste'&&e.visualVariant==='aura';
  if(ward||haste){
    if(!targets.length)return false;
    k.duration=2.35;
    k.root.userData.settleAt=1.52;
    for(const [i,p] of targets.entries()){
      const g=k.group('ward-'+e.spellId,p);
      g.userData.wardAnchor=keys[i];
      if(haste)clockwork(k,g);
      else if(e.spellId==='shield')crystalShield(k,g);
      else gildedArmor(k,g);
    }
    k.score=e.lifecycle?.phase==='sustain'?[]:[cue(e.spellId,targets[0].toArray())];
    return true;
  }
  if(e.effect==='dash'&&e.visualVariant==='vortex'){
    dash(k);k.score=[cue('dash',e.source)];return true;
  }
  if(e.visualVariant!=='weapon'||!targets.length)return false;
  if(e.effect==='divine-smite'&&(!e.spellId||e.spellId==='divine-smite')){
    if(mount)followBlade(k,mount,ink.gold,1.17);
    smite(k,targets);
  }else if(e.effect==='sneak-attack'){
    if(flight){shadowArrow(k,flight);return true;}
    if(mount)followBlade(k,mount,ink.blood,.69);
    sneak(k,targets);
  }
  else return false;
  k.score=[cue(e.effect,targets[0].toArray())];
  return true;
}

// The native template stage owns flight and impact. The independent usage
// event has no destination and can only kindle a short source cue.
export function fireFlight(k){
  const from=k.source,g=k.group('source-casting-cinder',from);
  if(!k.event.templateId){
    flare(k,g,ink.fire,.73,[0,0,0],t=>fade(t,.01,.15,.24,.64));
    sparks(k,g,ink.fire,{count:42,start:0,span:.69,up:.93,gravity:.45,speed:.43});
    k.score=[cue('fire-cast',k.event.source)];return;
  }
  const to=k.targets[0].clone();to.y+=.35;
  const path=u=>bow(from,to,u,.5,0);
  const paths=[{path,start:.13,span:.73,tail:.38,width:.24,taper:.12,steps:66}];
  for(let i=0;i<9;i++)paths.push({path:u=>{
    const p=path(u),a=u*15+i*2.4,r=(.04+.016*i)*(1-u*.45);
    p[1]+=Math.sin(a)*r;p[2]+=Math.cos(a)*r;return p;
  },start:.13+i*.003,span:.73,tail:.34,width:i%2?.061:.025,steps:68});
  strokes(k,k.root,'incandescent-projectile',ink.fire,paths);
  flare(k,k.root,ink.fire,.76,from.toArray(),(t,m)=>{
    m.position.fromArray(path(Math.max(0,Math.min(1,(t-.13)/.73))));
    return fade(t,.02,.135,.865,1);
  });
  const blast=k.group('fire-ejecta',k.targets[0]);
  blast.scale.setScalar(Math.min(20,k.event.radius??1));
  ground(k,blast,ink.fire,1.25,t=>fade(t,.835,.92,1.37,2.64));
  flare(k,blast,ink.fire,1.44,[0,.34,0],t=>fade(t,.818,.89,.95,1.20));
  sparks(k,blast,ink.fire,{count:192,start:.888,spread:.23,span:1.37,speed:1.28,y:.15,up:1.73,gravity:2.6,width:.009,trail:.07});
  sparks(k,blast,ink.gold,{count:124,start:1.11,spread:.66,span:1.55,radius:.61,speed:.31,y:.15,up:1,gravity:.71,width:.007,trail:.026});
  k.score=[cue('fire-flight',k.event.source,.07),cue('fireball',k.event.targets[0],.855)];
}
