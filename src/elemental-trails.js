import {activeGM,combatStamp,spellRestriction,tokenResources} from './combat-resources.js';
import {collisionTest,opposing} from './basic-attack.js';
import {attackCover,feet,unseen} from './basic-attack-rules.js';
import {measureAttackDistance} from './continuous-range.js';
import {contactBox,exitTime,gapVector,projectedToken,samePosition} from './combat-reach.js';
import {armament} from './armament-state.js';
import {secondary} from './blade-strike.js';
import {ATTACK_MODULE as ID} from './combat-loadout.js';

const stride='ashardalons-stride',flame='investiture-of-flame';
const consumed=new WeakMap();
const ready=(ctx,c)=>c?.started && c===ctx.game.combat && activeGM(ctx.game) &&
  !ctx.gmVisionPreview && ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'));
const creature=(ctx,t)=>t && !t.isPreview && ctx.canvas.tokens.get(t.id)===t &&
  ['character','npc'].includes(t.document.actor?.type) && !t.document.actor.statuses.has('dead') &&
  !spellRestriction(t.document.actor,ctx.game.combat,'banished');

function contact(ctx,mover,fixed,movement,passing) {
  const scene=ctx.canvas.scene,grid=scene.grid,scale=feet(grid.units);
  const wall=collisionTest(ctx);
  const clear=at=>{
    const gap=measureAttackDistance({actionType:'rsak'},at,fixed,scene);
    return gap?.distance*scale<=5.0001 && attackCover(gap,grid,wall)!==Infinity;
  };
  if (!movement) return clear(mover);
  const box=contactBox(mover,fixed,scene,5,{occupancy:true});
  box.radius=Math.max(0,5/scale-grid.distance);
  const near=p=>Math.hypot(...gapVector(box,p))<=box.radius+1e-6;
  let from=movement.origin;
  for (const to of movement.passed.waypoints) {
    if (to.intermediate) continue;
    const a=from;
    from=to;
    if (samePosition(a,to) || ![a.x,a.y,a.elevation,to.x,to.y,to.elevation].every(Number.isFinite)) continue;
    const teleport=movement.teleport || ['teleport','displace'].includes(to.action);
    if (passing && teleport || !passing && near(a)) continue;
    if (near(to) && clear(projectedToken(mover,to))) return true;
    if (teleport || near(a)) continue;
    // Reverse the segment to get the first point where it touched the
    // 5-foot boundary. This also catches a move across the whole aura.
    const t=exitTime(box,to,a);
    if (t!=null && clear(projectedToken(mover,{x:to.x+(a.x-to.x)*t,y:to.y+(a.y-to.y)*t,
      elevation:to.elevation+(a.elevation-to.elevation)*t}))) return true;
  }
  return false;
}

function hit(ctx,source,target,key,r) {
  const actor=target.document.actor,caster=source.document.actor;
  return async(env,c,check)=>{
    const live=env.getContext(),turn=tokenResources(live,source);
    const valid=()=>ready(live,c) && creature(live,source) && creature(live,target) &&
      target.document.actor===actor && source.document.actor===caster && armament(live.game,caster,key)?.e===r.e;
    if (!turn || !valid()) return;
    const guard=()=>{
      check();
      if (!valid() || target.document.actor!==actor || source.document.actor!==caster || live.game.combat!==c ||
          live.canvas.tokens.get(target.id)!==target || live.canvas.tokens.get(source.id)!==source)
        throw Error('火焰伤害结算对象已改变');
    };
    const caution=!opposing(source,target) || target.document.hidden || target.document.isSecret ||
      !target.visible || !target.isVisible || unseen(actor.statuses);
    await secondary(live,turn,target,key===stride?(r.m.level-2)+'d6':'1d10','fire',
      key===stride?'阿莎德隆奔行 · 灼烧':'炽焰赋权 · 灼烧',env,guard,{rollMode:'gmroll'},caution);
  };
}
export function installTrails(env) {
  env.hooks.on('moveToken',(doc,movement)=>{
    const ctx=env.getContext(),c=ctx.game.combat;
    if (!ready(ctx,c) || !movement?.id || doc.parent!==ctx.canvas.scene ||
        !movement.origin || !movement.passed?.waypoints?.length) return;
    const mover=ctx.canvas.tokens.get(doc.id);
    if (!creature(ctx,mover) || mover.document!==doc) return;
    const stamp=combatStamp(c,doc.parent);
    const fire=armament(ctx.game,doc.actor,stride);
    for (const other of ctx.canvas.tokens.placeables) {
      if (mover===other || !creature(ctx,other) || other.document.actor===doc.actor) continue;
      const r=fire??armament(ctx.game,other.document.actor,flame);
      if (!r) continue;
      const pairs=fire?[[mover,other,stride,fire],[other,mover,flame,armament(ctx.game,other.document.actor,flame)]]:
        [[other,mover,flame,r]];
      for (const [from,to,key,state] of pairs) {
        if (!state) continue;
        const old=consumed.get(state.e);
        const marked=old?.stamp===stamp?old:{stamp,actors:new Set()};
        if (marked.actors.has(to.document.actor) || !contact(ctx,mover,other,movement,key===stride)) continue;
        marked.actors.add(to.document.actor);
        consumed.set(state.e,marked);
        const run=hit(ctx,from,to,key,state);
        env.areas.enqueue((_,combat,check)=>run(env,combat,check),c);
      }
    }
  });
}
export async function flameEnd(ctx,env,c,check,token) {
  if (!ready(ctx,c) || !creature(ctx,token)) return;
  for (const source of ctx.canvas.tokens.placeables) {
    if (!creature(ctx,source) || source.document.actor===token.document.actor) continue;
    const r=armament(ctx.game,source.document.actor,flame);
    if (r && contact(ctx,token,source)) await hit(ctx,source,token,flame,r)(env,c,check);
  }
}
