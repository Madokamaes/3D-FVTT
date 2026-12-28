import { opposing } from '../basic-attack.js';
import { gameRules } from '../combat-rulings.js';
import { isDead } from '../combat-death.js';
import {combatRoll} from '../combat-impact.js';
import {feet} from '../basic-attack-rules.js';
import {measureAttackDistance} from '../continuous-range.js';
import {poseStamp} from '../basic-attack.js';
import {planSpell,hiddenToken} from '../spell-targets.js';
import {boltBase,resolveDamage} from '../spell-damage.js';
import {rewardDefeat} from '../class-defeat.js';
import {mitigate} from '../class-defense.js';
import {shroudDamage,checkShroud} from '../class-spirit-shroud.js';

export const jimsDarts=id=>id==='jims-magic-missile'||id==='x1-jims-magic-missile';
const element=['','acid','cold','fire','force','lightning','poison','psychic','thunder'];
const names=['','强酸','寒冷','火焰','力场','闪电','毒素','心灵','雷鸣'];
const label=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
async function choose(title,list) {
  const result=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title},rejectClose:false,content:'<select name="choice">'+list.map((text,n)=>
      '<option value="'+n+'">'+label(text)+'</option>').join('')+'</select>',
    ok:{label:'确认',callback:(_,b)=>b.form.elements.choice.value}});
  if (typeof result==='string' && /^\d+$/.test(result) && Object.hasOwn(list,result)) return Number(result);
}

export async function prepareBolt(ctx,cast,row,data,result,guard) {
  const base=boltBase(cast.spell,data),level=cast.spell.cost.level;
  const first=await combatRoll(ctx,'1d8'),second=await combatRoll(ctx,'1d8');
  guard();
  const a=first.total,b=second.total;
  if (!element[a] || !element[b]) throw Error('混乱箭骰面无法确认');
  const type=a===b || gameRules(ctx)?a:[a,b][await choose('混乱箭 · 选择伤害类型（关闭取首枚）',[names[a],names[b]])??0];
  guard();
  // The two visible d8 rolls determine the element and the leap. For a
  // critical hit, double the remaining 1d8 + Nd6 to add 2d8 + 2Nd6.
  base.parts[0]=(result.critical?'1d8+':'')+level+'d6';
  base.options.type=element[type];base.options.types=[element[type]];
  row.bolt={first,second,type,jump:a===b};
}
export function finishBolt(row) {
  const {first,second,type}=row.bolt;
  if (row.damage[0]?.type!==element[type]) throw Error('混乱箭伤害类型已变化');
  row.rolls.splice(1,0,first,second);
  row.damage[0].value+=first.total+second.total;
  row.total+=first.total+second.total;
  (row.notes??=[]).push('混乱箭 · '+first.total+'、'+second.total+' · '+names[type]);
}
export async function jumpBolt(ctx,env,cast,row,sequence,guard) {
  const {turn,spell,request}=cast,primary=row.entry.token;
  if (sequence.length>=64) {row.gmNote='连续跳跃次数过多，剩余请 GM 处理';return;}
  const user=ctx.game.users.get(request.user);
  const candidate=t=>{
    if (hiddenToken(t) || t.isPreview || sequence.some(e=>e.actor===t.document.actor || e.token===t)) return;
    const gap=measureAttackDistance({actionType:'rsak'},primary,t,turn.scene);
    if (!(gap?.distance*feet(turn.scene.grid.units)<=30.0001)) return;
    try {
      const p=planSpell(ctx,turn,spell,{target:t.id},{execute:true,user});
      if (!p.reason && p.targets.length===1 && p.targets[0].token===t) return p.targets[0];
    } catch { /* Never expose an invalid or concealed destination. */ }
  };
  const list=ctx.canvas.tokens.placeables.map(candidate).filter(Boolean);
  if (!list.length) {row.gmNote='混乱箭同点，未找到可自动跳跃的目标。其他合法目标请 GM 处理。';return;}
  const positions=list.map(e=>poseStamp(e.token));
  const pick=gameRules(ctx)?1+list.findIndex(e=>opposing(turn.source,e.token)):
    await choose('混乱箭 · 同点跳跃',['不跳跃 / 其余交 GM',...list.map(e=>e.token.document.name)]);
  guard();
  if (!pick) return;
  const e=list[pick-1],next=candidate(e.token);
  if (!next || next.actor!==e.actor || positions[pick-1]!==poseStamp(next.token)) throw Error('混乱箭跳跃目标已变化');
  env.trackBolt(next,primary);
  sequence.push(next);
}

// Jim's darts strike simultaneously. No target HP write, on-hit retaliation
// or defensive damage reduction happens until every attack is accounted for.
export async function finishDarts(ctx,env,cast,darts,guard,confirm) {
  const {turn,request,outcome:{rows},spell}=cast;
  if (rows.some(r=>(r.natural??r.attack?.d20?.total)===1)) {
    for (const r of rows) {
      r.hit=false;r.critical=false;r.total=0;r.damage=[];r.complete=true;
      (r.notes??=[]).push('天然 1 · 全部飞弹落空');
    }
    const row={entry:{token:turn.source,actor:turn.actor},total:spell.shots,multiplier:1,
      notes:['吉姆的魔法飞弹 · 反噬'],damage:[{type:'force',value:spell.shots,properties:new Set(['mgc'])}]};
    rows.push(row);
    if (!confirm || await env.approve(row.total,[row])) await resolveDamage(ctx,env.hooks,turn.actor,row,guard);
    row.complete=true;
    return;
  }
  for (const {row,attack,shroud,response} of darts) {
    guard();
    const {token,actor}=row.entry;
    if (isDead(ctx,actor)) {row.skippedDead=true;row.complete=true;continue;}
    if (row.critical) {
      const bonus=await combatRoll(ctx,'1d4','force');
      row.rolls.push(bonus);row.damage[0].value+=bonus.total;row.total+=bonus.total;
      (row.notes??=[]).push('吉姆的魔法飞弹 · 重击 5d4');
    }
    if (!confirm || await env.approve(row.total,[row])) {
      guard();
      row.multiplier=await mitigate(ctx,turn.source,token,attack,row,env.reactions,guard);
      guard();
      checkShroud(ctx,turn,shroud);
      await resolveDamage(ctx,env.hooks,actor,row,guard,row.multiplier);
      if (shroud) await shroudDamage(ctx,turn,shroud,row,guard,env.warn);
      if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,request,guard);
    }
    if (response) await response(env,guard);
    row.complete=true;
  }
}
