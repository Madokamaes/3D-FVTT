import { opposing } from '../basic-attack.js';
import { gameRules } from '../combat-rulings.js';
import {prepareAttack,poseStamp} from '../basic-attack.js';
import {incapacitated} from '../basic-attack-rules.js';
import {weaponChoices} from '../combat-loadout.js';
import {tokenResources,activeGM} from '../combat-resources.js';
import {turningEffects} from '../class-features.js';
import {canSeeToken} from '../combat-reach.js';

const escape=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
const stale=()=>{throw Error('敌意术的反应或攻击目标已变化');};
function offers(ctx,entry) {
  const turn=tokenResources(ctx,entry.token);
  if (!turn || !activeGM(ctx.game) || turn.actor!==entry.actor || turn.reactionBlocked || turn.reacted ||
      turn.reactionPending || turn.record?.pending || incapacitated(turn.actor.statuses) || turningEffects(turn).length ||
      !(turn.actor.system.attributes.hp.value>0)) return [];
  const list=[];
  for (const weapon of weaponChoices(turn.actor)) {
    if (weapon.offhand || weapon.manual || weapon.group!=='melee' || weapon.ammunition) continue;
    for (const target of ctx.canvas.tokens.placeables) {
      const d=target.document;
      if (target===entry.token || !d.actor || !canSeeToken(target) || d.hidden ||
          d.actor===entry.actor || !['npc','character'].includes(d.actor.type)) continue;
      try {
        const plan=prepareAttack(ctx,turn,weapon,target,{execute:true,compelled:true});
        if (!plan.reason && !plan.range.ranged) list.push({turn,target,weapon,plan,pose:poseStamp(target),actor:d.actor});
      } catch { /* A different weapon may still be usable. */ }
    }
  }
  return list;
}

export async function antagonize(ctx,env,cast,row) {
  if (row.save?.success!==false || row.dropped) return false;
  const {entry}=row,check=()=>env.check(entry);
  const list=offers(ctx,entry);
  if (!list.length) return false;
  const index=list.findIndex(o=>opposing(cast.turn.source,o.target));
  const answer=gameRules(ctx)?index<0?'none':String(index):await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'敌意术 · 以反应发动一次近战攻击'},rejectClose:false,
    content:'<p>请 GM 确认施法者指定的可见生物及可用近战攻击。选错目标请勿继续。</p><select name="hit">'+
      list.map(({target,weapon},i)=>'<option value="'+i+'">'+escape(target.document.name)+' · '+
        escape(weapon.item.name)+'</option>').join('')+'<option value="none">确实无法攻击，改为下次攻击劣势</option></select>',
    ok:{label:'结算',callback:(_,b)=>b.form.elements.hit.value}});
  check();
  if (answer==='none') return false;
  if (typeof answer!=='string' || !/^\d+$/.test(answer) || !list[answer]) {
    row.gmNote='敌意术未确认近战反应，请 GM 手动结算强制反应或下次攻击劣势。';
    return true;
  }
  const original=list[answer],now=offers(ctx,entry).find(o=>o.weapon.key===original.weapon.key && o.target===original.target);
  if (!now || now.pose!==original.pose || now.actor!==original.actor || now.turn.stamp!==original.turn.stamp ||
      now.turn.previous?.id!==original.turn.previous?.id || now.weapon.item!==original.weapon.item) stale();
  await env.reactions.spend(now.turn,async reserved=>{
    const guard=()=>{
      reserved();check();
      if (now.target.document.actor!==now.actor || poseStamp(now.target)!==now.pose ||
          now.turn.actor.items.get(now.weapon.item.id)!==now.weapon.item) stale();
    };
    guard();
    const result=await env.strike(now,{kind:'antagonize',id:env.newId(),turn:now.turn.stamp,user:ctx.game.user.id,
      rollMode:'gmroll'},guard);
    row.effects=['敌意术 · 已消耗反应进行近战攻击'];
    return result.payment;
  });
  return true;
}
