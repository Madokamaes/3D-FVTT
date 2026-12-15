import {libraryIdentity,bladeSpell,onCaster} from './spell-library.js';
import {classSpellArt} from './class-performances.js';
import {combatNatureSpellId} from './vfx-combat-nature-spells.js';
import {circleFrame} from './vfx-forms.js';
import {embers,shine,spirals,tones} from './vfx-lit.js';
import {covenant} from './vfx-covenant.js';
import {souls} from './vfx-souls.js';
import {volition} from './vfx-volition.js';
import {veil} from './vfx-veil.js';
import {dimensionDoor} from './vfx-dimension-door.js';
import {sanctity} from './vfx-sanctity.js';
import {beasts} from './vfx-beasts.js';
import {landscape} from './vfx-land.js';
import {divining} from './vfx-divining.js';
import {clash} from './vfx-clash.js';
import {curtain} from './vfx-curtains.js';
import {tempest} from './vfx-tempest.js';
import {apparitions} from './vfx-apparitions.js';
import {fables} from './vfx-fables.js';
import {workshop} from './vfx-workshop.js';
import {wild} from './vfx-wild.js';
import {armament} from './vfx-armament.js';
import {pact} from './vfx-pact.js';
import {choir} from './vfx-choir.js';
import {weatherfront} from './vfx-weatherfront.js';
import {salvo} from './vfx-salvo.js';
import {briar} from './vfx-briar.js';
import {grove} from './vfx-grove.js';
import {menagerie} from './vfx-menagerie.js';
import {discipline} from './vfx-discipline.js';
import {momentum} from './vfx-momentum.js';
import {invocations} from './vfx-invocations.js';
import {metamagic} from './vfx-metamagic.js';
import {artifice} from './vfx-artifice.js';

const validKey=key=>typeof key==='string'&&key.trim().length>0&&key.length<=512;
export function libraryEntry(e){
  const entry=libraryIdentity(e);
  if(!entry)return;
  if(!validKey(e.sourceKey)||e.spatial!==true||e.geometryMasked||!Array.isArray(e.targets)
    ||!Array.isArray(e.targetKeys)||e.targetKeys.length>8||e.targetKeys.some(key=>!validKey(key))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||e.lifecycle?.mode==='persistent'&&!validKey(e.lifecycle.key))return;
  if(e.templateId!=null){
    if(!validKey(e.templateId)||!e.area||e.motion!==null||e.targets.length!==1||e.targetKeys.length)return;
  }else if(e.targets.length!==e.targetKeys.length)return;
  return entry;
}

const classPerformers=[pact,choir,weatherfront,salvo,briar,grove,menagerie,discipline,momentum,
  invocations,metamagic,artifice];
const libraryPerformers=[wild,workshop,fables,apparitions,tempest,curtain,clash,divining,landscape,
  beasts,sanctity,veil,volition,souls,covenant,armament];
function perform(x){
  const performers=classSpellArt.has(x.id)||x.k.event.featureId?classPerformers:libraryPerformers;
  return performers.some(draw=>draw(x));
}

// Suppressed or unconfirmed targets never become substitute recipients. A
// projection of an object without a public point stays over the caster's hand.
export function illustrate(k,entry,{mount,impactDelay}){
  const e=k.event,id=entry.id,c=tones[entry.hue];
  const now=e.lifecycle?.phase==='sustain';
  const base={...entry,k,c,area:!!k.area,at:.04,i:0,count:1,mount,impactDelay};
  const root=k.root.userData;
  k.duration=entry.form==='lash'?2.26:2.42;
  const self=onCaster(e,entry);
  const focus=!self&&entry.anchor==='focus'&&!e.targetKeys.length;
  const launch=id==='lightning-arrows'&&e.attack&&!e.templateId&&e.area&&e.targetKeys.length===1;
  const unsited=e.area&&!e.templateId&&!launch||(!k.area&&!self&&!focus&&!e.targetKeys.length);
  if(e.templateId&&!k.area)return false;
  if(id==='dimension-door'){
    if(!dimensionDoor(base))return false;
  }else if(unsited){
    if(now)return false;
    if(e.spellMode==='frost-rebuke')k.scoreId='agathys-rebuke';
    const g=k.group('source-casting-light',k.source),x={...base,g,r:.37};
    if(entry.form!=='refraction'){
      shine(x,[0,0,0],.86,.16);
      embers(x,{start:.07,radius:.09,y:0,up:.75,count:21,span:.64});
      spirals(x,{n:3,r:.27,base:-.17,top:.61,span:.27,turns:.53});
    }
    if(mount&&bladeSpell(id))armament({...x,releaseOnly:true});
    k.duration=1.05;root.sourceOnly=true;
  }else if(k.area){
    const frame=circleFrame(k);
    if(!perform({...base,...frame,point:frame.g.position}))return false;
    root.heldField=true;
  }else{
    const keys=self||focus?[e.sourceKey]:e.targetKeys;
    const recipients=[...new Set(keys)];
    root.settleAt=1.32;
    for(const [i,key] of recipients.entries()){
      const pos=self||focus?e.source:e.targets[keys.indexOf(key)];
      const g=k.group('recipient-'+id,pos);
      g.userData.wardAnchor=key;
      // The recipient's animated meshes provide the silhouette in the board draw.
      if(entry.form==='refraction'){root.refract=true;continue;}
      // Position the projected prop locally so it follows this caster only.
      let stage=g;
      if(focus){
        stage=k.group('casting-apparition',[0,1.29,0],g);
        stage.scale.setScalar(.57);
      }
      // A targeted enchantment can be cast on an ally. Never light up the
      // caster's own weapon or inspect another actor's inventory in that case.
      const equipment=entry.anchor==='gear'&&key!==e.sourceKey&&!(id==='shillelagh'&&e.attack)?null:mount;
      if(!perform({...base,g:stage,point:stage.position,key,r:.94,at:.04+.049*i,i,count:recipients.length,focus,mount:equipment}))return false;
    }
  }
  if(combatNatureSpellId(e))root.combatNatureSpell=id;
  root.librarySpell=id;root.score=id;
  const score=id==='eldritch-blast'&&[2,3,4].includes(e.beamCount)?id+'-'+e.beamCount:k.scoreId??id;
  k.score=e.templateId||now||e.doorMasked?[]:[{name:'score-'+score,position:e.source,at:.015}];
  return true;
}
