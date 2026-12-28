import { sanctuaryOn } from '../spell-protection.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { saveRolls } from '../class-inspiration.js';
import { opposing } from '../basic-attack.js';

// Check before rolling an attack. A failed save spends the declared use
// but never selects a different target or consumes an attack-roll modifier.
export async function intercepted(ctx,env,turn,target,guard) {
  if (target===turn.source) return false;
  const ward=sanctuaryOn(ctx,target.document.actor);
  if (!ward) return false;
  const check=()=>{
    guard();
    if (sanctuaryOn(ctx,target.document.actor)?.e!==ward.e) throw Error('庇护术状态已改变');
  };
  check();
  const plan=savePlan(turn.actor,{magical:true,save:{dc:ward.dc,ability:'wis',onSave:'none'}},
    0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  const result=await rollSave(turn.actor,plan,ctx,check);
  check();
  await env.post({speaker:{scene:turn.scene.id,token:turn.source.id},whisper:[ctx.game.user.id],
    content:'庇护术 · '+result.label+(result.success?'':' · 本次指定无效'),rolls:saveRolls(result)});
  check();
  return !result.success;
}

export async function endSanctuary(ctx,actor,guard) {
  const ward=sanctuaryOn(ctx,actor);
  if (!ward) return;
  guard();
  await actor.deleteEmbeddedDocuments('ActiveEffect',[ward.e.id]);
  guard();
  if (actor.effects.has(ward.e.id)) throw Error('庇护术未解除');
}

export async function protectTargets(ctx,cast,targets,env) {
  const {spell,turn,plan}=cast;
  if (spell.item.type!=='spell' || spell.heal || spell.support || spell.enhance && !['hex','hunters-mark'].includes(spell.id)) return targets;
  if (spell.attack || targets.some(e=>opposing(turn.source,e.token))) await endSanctuary(ctx,turn.actor,env.check);
  if (spell.attack || spell.shape.kind!=='token' || spellRuleArea(spell)) return targets;
  const allowed=[];
  for (const entry of targets) {
    if (!(await intercepted(ctx,env,turn,entry.token,()=>env.check(entry)))) allowed.push(entry);
  }
  if (allowed.length!==targets.length) {
    cast.intercepted=targets.length-allowed.length;
    if (plan.sequence) plan.sequence=plan.sequence.filter(e=>allowed.includes(e));
  }
  return allowed;
}

function spellRuleArea(spell) {
  return !!spell.when.zone || !!spell.scaled.target?.template?.type;
}
