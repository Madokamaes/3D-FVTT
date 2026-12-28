import {wind} from './vfx-weather.js';
import {auras,consecrate} from './vfx-reliquary.js';
import {trailcraft} from './vfx-nightstalker.js';
import {armament} from './vfx-armament.js';
import {collapseWell,synapses,hadar} from './vfx-rifts.js';
import * as T from 'three';
import {makeVfxKit} from './vfx-kernel.js';
import {fade,spectrum} from './vfx-traces.js';
import {hail,strike} from './vfx-fields.js';
import {guardians,moonlight} from './vfx-sanctums.js';
import {daggers} from './vfx-arcana.js';
import {lightning} from './vfx-weatherfront.js';
import {rampart,earthquake,growth} from './vfx-terrain.js';
import {collapse} from './vfx-tempest.js';
import {vapor} from './vfx-venom.js';

// Only use a specialised composition when the confirmed solid matches it.
// No shadow template or inferred victims are needed to orient these layers.
const mist=(k,g,r)=>vapor(k,g,r,k.event.spellId);
const plants=(k,g,r)=>growth(k,{g,r});
const stages=new Map([
  ['gust-of-wind',['line',spectrum.wind,0,(k,g,r)=>{
    const v=k.event.volume;
    g.position.set(v.centered?-r:0,-v.height/2,0);
    g.scale.y=v.height/1.88;
    wind(k,{g,l:v.length,w:v.width/2});
  }]],
  ...['aura-of-life','aura-of-vitality','aura-of-purity','circle-of-power'].map(id=>[id,['sphere cylinder',auras.get(id),.44,
    (k,g,r)=>consecrate({id,k,g,r,area:true,at:.04})]]),
  ['hail-of-thorns',['sphere cylinder',spectrum.leaf,.58,(k,g,r)=>{
    const x={k,g,r,area:true,at:.04,id:'hail-of-thorns',form:'thorns',c:spectrum.leaf};
    trailcraft(x);armament(x);
  }]],
  ['gravity-sinkhole',['sphere',spectrum.arcane,1.21,collapseWell]],
  ['synaptic-static',['sphere',spectrum.mind,.19,synapses]],
  ['arms-of-hadar',['sphere cylinder',spectrum.dusk,.44,hadar]],
  ['wall-of-force',['line cylinder',spectrum.ice,.41]],
  ['fog-cloud',['sphere',spectrum.wind,0,mist]],
  ['darkness',['sphere',spectrum.dusk,0,mist]],
  ['cloudkill',['sphere',spectrum.poison,0,mist]],
  ['earth-tremor',['sphere cylinder',spectrum.earth,.28,(k,g,r)=>collapse({k,g,r,c:spectrum.earth,at:.04,area:true})]],
  ['erupting-earth',['cube',spectrum.earth,.41,(k,g,r)=>earthquake(k,{g,r})]],
  ['entangle',['cube',spectrum.leaf,.54,plants]],
  ['spike-growth',['cylinder sphere',spectrum.earth,.52,plants]],
  ['ice-storm', ['cylinder',spectrum.ice,.49,hail]],
  ['flame-strike',['cylinder',spectrum.fire,.46,strike]],
  ['moonbeam',['cylinder',[0x838fff,0xddfbff],.51,moonlight]],
  ['call-lightning',['cylinder sphere',spectrum.spark,.47,(k,g,r,h,c)=>
    lightning({k,g,r,height:h*.91,c,at:.04,area:true})]],
  ['spirit-guardians',['sphere cylinder',spectrum.gold,.66,guardians]],
  ['cloud-of-daggers',['cube',spectrum.silver,.34,daggers]],
  ['wall-of-fire',['line cylinder',spectrum.fire,.55]]
]);

export function skyfall(event,economy){
  const v=event.volume,stage=stages.get(event.spellId);
  if(!stage||!stage[0].split(' ').includes(v.kind))return;
  const [,colors,peak,draw]=stage;
  const k=makeVfxKit(event,{colors,duration:3.45},{economy});
  const g=k.group(event.spellId);
  k.root.position.fromArray(v.origin);
  if(v.kind!=='sphere')k.root.rotation.set(0,-v.direction,v.pitch,'YXZ');
  if(v.kind==='cylinder')g.rotation.z=-Math.PI/2;
  const r=v.radius??v.length/2,h=v.length??v.radius;
  if(v.kind==='cube'){
    g.position.set(v.centered?0:r,-v.height/2,0);
    if(draw===daggers)g.scale.y=v.height/1.68;
  }
  if(draw)draw(k,g,r,h,colors);
  else if(v.kind==='line'){
    g.position.set(v.centered?-r:0,-v.height/2,0);
    rampart(k,{g,r,straight:{g,l:v.length,w:v.width/2},height:v.height});
  }else rampart(k,{g,r,height:h});
  if(event.spellId==='gravity-sinkhole')k.duration=2.31;
  else if(event.spellId==='synaptic-static')k.duration=1.87;
  else if(draw===mist||draw===plants)k.duration=3.05;
  else if(['earth-tremor','erupting-earth'].includes(event.spellId))k.duration=2.34;
  const site=new T.Vector3(v.kind==='line'?r:0,Math.min(1.2,(v.height??h)*.4),0)
    .applyQuaternion(g.quaternion).add(g.position).applyQuaternion(k.root.quaternion).add(k.root.position);
  const flash=event.spellId==='call-lightning';
  const lightAt=(light,t)=>{
    light.position.copy(site);
    light.color.setHex(colors[0]);
    light.distance=Math.min(26,3.7*r);
    light.intensity=Math.min(27,r*r*4)*(flash?fade(t,.41,.47,.51,.62)+fade(t,.58,.61,.67,.83)
      :fade(t,.06,peak,peak+.36,k.duration-.18));
  };
  return {group:k.root,duration:k.duration,update:k.update,lightAt:peak?lightAt:null,dispose:k.dispose};
}
