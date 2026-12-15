import {attachedIds,heldAreas,themes} from './spell-themes.js';
import {circleFrame} from './vfx-forms.js';
import {arc,directed,flames,winter} from './vfx-weather.js';
import {earthquake,growth,rampart} from './vfx-terrain.js';
import {arcana} from './vfx-arcana.js';
import {mind} from './vfx-mind.js';
import {grace} from './vfx-grace.js';
import {shadows} from './vfx-shadows.js';
import {caustic,vapor} from './vfx-venom.js';
import {spectrum as ink} from './vfx-traces.js';

const inks=new Map();
for(const [color,ids] of [
  [ink.fire,themes.elements.slice(0,6)],[ink.ice,['ice-knife','frostbite']],[ink.water,['tidal-wave']],
  [ink.spark,['witch-bolt']],[ink.acid,['acid-arrow','acid-splash']],[ink.poison,['poison-spray','ray-of-sickness','cloudkill']],
  [ink.wind,['gust-of-wind','fog-cloud','fly']],[ink.earth,['erupting-earth','wall-of-stone','spike-growth']],
  [ink.death,[...themes.shadows.slice(0,7),'death-ward','toll-the-dead','inflict-wounds']],
  [ink.leaf,['entangle']],[ink.dusk,['darkness','black-tentacles','sleep']],
  [ink.healing,[...themes.grace.slice(0,5),'healing-word','cure-wounds','mass-healing-word','mass-cure-wounds']],
  [ink.gold,[...themes.grace.slice(5,9),'spiritual-weapon','leomunds-tiny-hut']],
  [ink.mind,['charm-person','confusion','hypnotic-pattern','bane','fear']]
])for(const id of ids)inks.set(id,color);
export const spellTint=(id,fallback)=>inks.get(id)??fallback;

function visit(k,frame){
  const {g,r}=frame,p=g.position,id=k.event.spellId;
  if(id.startsWith('wall-of-')&&k.area)rampart(k,frame);
  else if(['hellish-rebuke','create-bonfire','flaming-sphere'].includes(id))flames(k,g,r);
  else if(id==='ice-knife'||id==='frostbite')winter(k,g,p,r);
  else if(id==='witch-bolt')arc(k,g,p);
  else if(['acid-arrow','acid-splash','poison-spray','ray-of-sickness'].includes(id))caustic(k,g,p,r);
  else if(['cloudkill','fog-cloud','darkness'].includes(id))vapor(k,g,r,id);
  else if(id==='erupting-earth'&&k.area)earthquake(k,frame);
  else if(k.area&&(id==='spike-growth'||id==='entangle'))growth(k,frame);
  else if(themes.shadows.includes(id))shadows(k,frame);
  else if(themes.grace.includes(id))grace(k,frame,frame.key);
  else if(themes.control.includes(id))mind(k,frame);
  else if(themes.arcana.includes(id))arcana(k,frame);
  else return false;
  return true;
}

export function themedSpell(k,list){
  const e=k.event,id=e.spellId;
  const held=attachedIds.includes(id)||heldAreas.includes(id);
  // Leave the generic visual untouched if a directional outline is unusable.
  if(!drawSpell(k,list,id,held))return false;
  k.duration=held?2.99:2.07;
  if(held){
    k.root.userData.heldField=true;
    if(!k.area)k.root.userData.settleAt=1.24;
  }
  return true;
}

function drawSpell(k,list,id,held){
  if(k.area){
    if(['burning-hands','aganazzars-scorcher','gust-of-wind','tidal-wave'].includes(id))return directed(k);
    if(id==='prayer-of-healing'){
      for(const {point,key} of list)grace(k,{g:k.group('recipient-prayer',point)},key);
      if(list.length)return true;
    }
    return visit(k,circleFrame(k));
  }
  for(const {point,key} of list){
    const g=k.group('recipient-'+id,point);
    if(held)g.userData.wardAnchor=key;
    if(!visit(k,{g,key,r:id==='flaming-sphere'?.77:.94}))return false;
    if(!held&&g.children.some(o=>o.userData.headOffset!=null)){
      g.userData.recipientKey=key;k.root.userData.trackHeads=true;
    }
  }
  return list.length>0;
}
