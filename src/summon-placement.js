import { activeGM } from './combat-resources.js';
import { attackCover, feet } from './basic-attack-rules.js';
import { collisionTest, obscured, opposing } from './basic-attack.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { creatureType } from './combat-creature.js';
import { originalDeath } from './abilities/restoration.js';
import { measureAttackDistance } from './continuous-range.js';
import { flightFloor } from './flight-control.js';
import { gameRules } from './combat-rulings.js';

// Called only for profiles matched against the fixed compendium UUIDs.
// CR queries, player-created templates and transformations are not
// interchangeable with a named spirit or a mount.
export const automaticSummon=(game,card)=>gameRules({game}) &&
  !!(card?.spirit || ['find-steed','find-greater-steed','animate-dead','find-familiar'].includes(card?.id));

const fail=()=>{throw Error('召唤形态或可用空地已变化，请重新选择');};
const same=(a,b)=>a && b && ['x','y','elevation'].every(k=>a[k]===b[k]);

// An explicit native death, not zero HP alone, is the single-use resource.
// Never delete the body, change a base Actor or appropriate a player's token.
const usedDeaths=new WeakSet();
function remains(ctx,{source,actor,scene}) {
  const bodies=[];
  for (const t of ctx.canvas.tokens.placeables) {
    const d=t?.document,a=d?.actor;
    if (!a || t.isPreview || d.parent!==scene || scene.tokens.get(d.id)!==d || !opposing(source,t) ||
        d.actorLink!==false || d.hidden || d.isSecret || typeof d.setFlag!=='function' ||
        a.type!=='npc' || a.hasPlayerOwner!==false || a.isPolymorphed || a.flags?.dnd5e?.summon ||
        a.system.attributes.hp?.value!==0 || !a.statuses.has('dead') || !['sm','med'].includes(a.system.traits?.size) ||
        creatureType(a)!=='humanoid' || d.elevation!==source.document.elevation) continue;
    const death=originalDeath(a);
    if (!death?.id || usedDeaths.has(death) || d.flags?.[ID]?.raisedDeath===death.id) continue;
    const line=measureAttackDistance({actionType:'rsak'},source,t,scene);
    if (!line || !(line.distance*feet(scene.grid.units)<=10) || obscured(scene,line.origin,actor.statuses) ||
        obscured(scene,line.dest) || attackCover(line,scene.grid,collisionTest(ctx))===Infinity) continue;
    bodies.push({d,death,distance:line.distance});
  }
  return bodies.sort((a,b)=>a.distance-b.distance || a.d.id.localeCompare(b.d.id))[0];
}
function open(ctx,turn,card,proto,p) {
  const {scene,source,actor}=turn,g=scene.grid,d=scene.dimensions??ctx.canvas.dimensions;
  const {width,height}=proto,{x,y,elevation}=p,w=width*g.size,h=height*g.size;
  if (!activeGM(ctx.game) || ctx.game.paused || ctx.gmVisionPreview || ctx.geometryCache?.invalid ||
      ctx.canvas.scene!==scene || source!==ctx.canvas.tokens.get(source.id) || source.document.actor!==actor ||
      source.document.elevation!==elevation || actor.statuses.has('blinded') ||
      ![x,y,elevation,w,h,d?.sceneX,d?.sceneY,d?.sceneWidth,d?.sceneHeight].every(Number.isFinite) ||
      Math.min(w,h)<=0 || x<d.sceneX || y<d.sceneY || x+w>d.sceneX+d.sceneWidth || y+h>d.sceneY+d.sceneHeight)
    return false;
  for (const doc of scene.tokens.values()) {
    const q=doc._source??doc;
    if (q.x<x+w && q.y<y+h && q.x+q.width*g.size>x && q.y+q.height*g.size>y) return false;
  }
  const target={document:{parent:scene,_source:{...p,width,height}}};
  const line=measureAttackDistance({actionType:'rsak'},source,target,scene);
  if (!line || line.distance*feet(g.units)>card.range+.0001 || obscured(scene,line.origin,actor.statuses) ||
      obscured(scene,line.dest) || attackCover(line,g,collisionTest(ctx))===Infinity) return false;
  try {return Math.abs(flightFloor(ctx,proto,p)-elevation)<.001;}
  catch {return false;}
}

export function summonPoint(ctx,turn,card,proto,from=turn.source.document) {
  const g=turn.scene.grid,d=turn.scene.dimensions??ctx.canvas.dimensions;
  if (!d || ![proto?.width,proto?.height,from.width,from.height,g.size,g.distance].every(n=>n>0 && Number.isFinite(n)))
    return;
  const cx=from.x+from.width*g.size/2,cy=from.y+from.height*g.size/2;
  const x0=Math.round((cx-d.sceneX)/g.size-proto.width/2),y0=Math.round((cy-d.sceneY)/g.size-proto.height/2);
  const options=[];
  for (let j=-5;j<=5;j++) for (let i=-5;i<=5;i++) {
    const x=Math.round(d.sceneX+(x0+i)*g.size),y=Math.round(d.sceneY+(y0+j)*g.size);
    const distance=Math.hypot(x+proto.width*g.size/2-cx,y+proto.height*g.size/2-cy);
    options.push({distance,point:{x,y,elevation:from.elevation}});
  }
  return options.sort((a,b)=>a.distance-b.distance).find(o=>open(ctx,turn,card,proto,o.point))?.point;
}

// Override just the interactive picker on a private, short-lived Activity
// clone. The system still prepares all deltas, creates the token, fires
// native hooks and associates it with the paid spell.
export async function bindSummonPoint(ctx,turn,card,activity,profile) {
  if (!automaticSummon(ctx.game,card) || !activity?.canSummon || activity===card.activity ||
      typeof activity?.getPlacement!=='function' || !profile?.uuid || profile.count || activity.summon?.mode ||
      !activity.profiles.includes(profile) || !/^Compendium\.dnd5e_classpack\.(summons|monsterspack)\.Actor\.[A-Za-z0-9]{16}$/.test(profile.uuid))
    fail();
  const actor=await globalThis.fromUuid?.(profile.uuid),proto=actor?.prototypeToken;
  if (!actor || actor.uuid!==profile.uuid || actor.type!=='npc' || proto?.actorLink!==false)
    throw Error('未找到可用的原生召唤形态，未消耗环位');
  const body=card.id==='animate-dead'?remains(ctx,turn):null;
  if (card.id==='animate-dead' && !body) throw Error('10 尺内没有可用的敌对类人 NPC 遗体，未消耗环位');
  const point=summonPoint(ctx,turn,card,proto,body?.d);
  if (!point) throw Error('附近没有可见且能站立的召唤空位，未消耗环位');
  const checkBody=()=>{
    if (!body) return;
    const live=remains(ctx,turn);
    if (live?.death!==body.death || live.d!==body.d) fail();
  };
  const check=(token=proto)=>{
    checkBody();
    if (!automaticSummon(ctx.game,card) || token.actorLink!==false || token.width!==proto.width ||
        token.height!==proto.height || !open(ctx,turn,card,token,point)) fail();
  };
  Object.defineProperty(activity,'getPlacement',{configurable:true,value:async(token,p)=>{
    if (p!==profile) fail();
    check(token);
    return [{...point}];
  }});
  return {check,claim:body && (async()=>{
    checkBody();
    usedDeaths.add(body.death);
    await body.d.setFlag(ID,'raisedDeath',body.death.id);
    if (body.d.flags?.[ID]?.raisedDeath!==body.death.id) fail();
  }),verify(data) {
    const a=data.actor,src=a?._stats;
    if (!a || !same(point,data.placement) || a.uuid!==profile.uuid &&
        src?.compendiumSource!==profile.uuid && src?.duplicateSource!==profile.uuid) fail();
    check(a.prototypeToken);
    const final={...point,width:proto.width,height:proto.height,...data.tokenUpdates};
    if (!same(point,final) || final.width!==proto.width || final.height!==proto.height) fail();
  },matches:doc=>same(point,doc) && doc.width===proto.width && doc.height===proto.height};
}
