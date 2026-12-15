import * as T from 'three';
import {SPELL_CATALOG} from './spell-catalog.js';
import {SPELL_VISUAL_VARIANTS} from './spell-visual-variants.js';
import {restorativeScores,spellScores,areaScores} from './spell-score.js';
import {combatNatureSpellId,combatNatureTravel} from './vfx-combat-nature-spells.js';
import {fade,flare,sparks} from './vfx-traces.js';
import {restorations} from './vfx-restoration.js';
import {targeted} from './vfx-targeted.js';
import {field} from './vfx-fields.js';
import {themedIds,groupHealing,templateOnly} from './spell-themes.js';
import {themedSpell,spellTint} from './vfx-themes.js';
import {spellLibrary} from './spell-library.js';

const profiles=new Map(SPELL_CATALOG.filter(row=>spellScores.includes(row.identifier)).map(row=>[row.identifier,row.effect]));
const named=value=>typeof value==='string'&&value.trim()&&value.length<=512;
function endpoints(k){
  const e=k.event;
  if(!k.area&&(e.selfTarget||e.spellId==='misty-step'||(!e.targets.length&&['counterspell','dispel-magic'].includes(e.spellId))))return [{point:new T.Vector3(...e.source),key:e.sourceKey}];
  const points=k.area?e.recipientPositions:e.targets;
  if(!Array.isArray(points)||!Array.isArray(e.targetKeys)||e.targetKeys.length!==points.length)return [];
  const out=[],seen=new Set();
  for(let i=0;i<Math.min(8,points.length);i++){
    const p=points[i],key=e.targetKeys[i];
    if(!named(key)||seen.has(key)||!Array.isArray(p)||p.length!==3
      ||p.some(v=>!Number.isFinite(v)||Math.abs(v)>=1e6)||(k.area&&!k.area.contains(p[0],p[2])))continue;
    out.push({point:new T.Vector3(...p),key});seen.add(key);
  }
  return out;
}

// Source and template arrive independently. Only the original release owns
// audio. Reprojection, late association and every recipient share that cue.
export function buildScoredSpell(k){
  const e=k.event,id=e.spellId;
  if(spellLibrary.has(id)||!profiles.has(id)||profiles.get(id)!==e.effect||SPELL_VISUAL_VARIANTS[id]!==e.visualVariant
    ||!named(e.sourceKey)||e.spatial!==true||e.geometryMasked)return false;
  const themed=themedIds.includes(id),area=areaScores.includes(id),multi=groupHealing.includes(id);
  if((e.area&&!area&&!multi&&!themed)||e.templateId&&(!k.area||!e.area||e.motion!==null))return false;
  if(['fire-bolt','ray-of-frost','guiding-bolt'].includes(id)&&!combatNatureTravel(e))return false;
  if(id==='scorching-ray'&&(!e.attack||e.damageOnly))return false;
  const list=area||templateOnly.includes(id)?[]:endpoints(k);
  if(!e.templateId&&(e.area||!list.length)){
    if(e.lifecycle?.phase==='sustain')return false;
    const g=k.group('source-casting-invocation',k.source),color=spellTint(id,k.profile.colors);
    flare(k,g,color,.72,[0,0,0],t=>fade(t,.02,.18,.28,.7));
    sparks(k,g,color,{count:36,start:.04,spread:.18,speed:.47,span:.72,gravity:.45,up:.7});
    k.duration=1.05;k.root.userData.sourceOnly=true;
  }else if(themed){
    if(!themedSpell(k,list))return false;
  }else if(area){
    if(!field(k))return false;
  }else if(restorativeScores.includes(id))restorations(k,list);
  else targeted(k,list);
  if(combatNatureSpellId(e))k.root.userData.combatNatureSpell=id;
  k.root.userData.score=id;
  k.score=e.templateId||e.lifecycle?.phase==='sustain'?[]:[{name:'score-'+id,position:e.source,at:.015}];
  return true;
}
