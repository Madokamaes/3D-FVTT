import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { activeGM } from '../combat-resources.js';
import { feet } from '../basic-attack-rules.js';
import { poseStamp } from '../basic-attack.js';
import { canSeeToken,position,samePosition } from '../combat-reach.js';
import { planLift,moveBody } from '../combat-motion.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { spellCost } from '../spell-activity.js';
import { planSpell } from '../spell-targets.js';
import { conditionData } from '../spell-effects.js';
import { prepareSpellDamage } from '../spell-damage.js';
import { confirmSpells,resolveTargets,reportCast } from '../spell-results.js';
import { offensiveAction } from './pacification.js';
import { reviewed,cleanActivity,dice } from './authored-activity.js';
import { rememberPillar } from './pillar-support.js';

const id='bones-of-the-earth';
const source={book:'XGE',level:6,school:'trs',target:'space',count:6,range:120,save:'dex'};
const check=(ok,msg='石柱位置、来源或选择已变化，请 GM 核对')=>{if (!ok) throw Error(msg);};
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function pillarCard(game,a) {
  const s=a.item.system,p=s.properties,t=s.target?.template;
  if (a.item.type!=='spell' || s.identifier!==id || a.id!=='dnd5eactivity000' || !reviewed({game},a,source) ||
      !p.has('vocal') || !p.has('somatic') || p.has('material') || s.materials?.consumed ||
      t?.type!=='radius' || t.units!=='ft' || Number(t.size)!==2.5 || t.contiguous || !Number.isInteger(a.save?.dc?.value)) return;
  return {id,title:'地之骨',rounds:1,focus:false,self:true,range:120,zone:true,
    corrected:'GM 核准实际柱位与升高。中型及以下敏捷豁免，受阻挤压伤害和束缚。石柱实体与碎石由 GM 处理'};
}

function spellFor(turn,a,cost,pinned) {
  const scaled=pinned?cleanActivity(a,{'damage.parts':[dice(6,6,'bludgeoning')],'damage.onSave':'none'}):a;
  return {id,activity:a,item:a.item,scaled,cost,pillars:true,modern:false,shape:{kind:'token',range:120/feet(turn.scene.grid.units)},
    damage:pinned,statuses:pinned?[{status:'restrained'}]:[],save:{ability:'dex',dc:a.save.dc.value,onSave:'none'},
    when:{initial:true,rounds:pinned?14400:0}};
}

export function planPillars(ctx,turn,card,request,user) {
  const {scene,combat}=turn,a=card.activity,{item}=a,cost=spellCost(a,request.slot,ctx.game);
  const dc=a.save.dc.value,limit=6+2*(cost.level-6),modified=item._stats?.modifiedTime;
  const base=()=>{
    check(activeGM(ctx.game) && user===ctx.game.user && user.isGM && ctx.allowMovement,'请主 GM 启用移动并核对石柱落点');
    check(ctx.game.combat===combat && combat.started && ctx.canvas.scene===scene && !ctx.game.paused &&
      ctx.game.socket?.connected && turn.actor.items.get(item.id)===item && item._stats?.modifiedTime===modified &&
      a.save.dc.value===dc && pillarCard(ctx.game,a));
  };
  const locate=(token,pinned=false)=>{
    const doc=token.document,actor=doc.actor,g=scene.grid;
    if (token===turn.source || !canSeeToken(token) || doc.parent!==scene || !actor ||
        !['tiny','sm','med'].includes(actor.system.traits?.size) || doc.width*g.distance*feet(g.units)>5.001 ||
        doc.height*g.distance*feet(g.units)>5.001 || !combat.turns.some(c=>c.tokenId===token.id && !c.defeated)) return;
    const spell=spellFor(turn,a,cost,pinned),plan=planSpell(ctx,turn,spell,{target:token.id},{execute:true,user});
    if (plan.reason || !plan.targets.length || plan.targets[0].nullified) return;
    const entry=plan.targets[0],p=entry.body,dims=ctx.canvas.dimensions;
    const frame={size:g.size,sceneX:dims.sceneX,sceneY:dims.sceneY,baseElevation:scene.flags?.[ID]?.groundElevation??0};
    const nav=readSurfaceNavigation(scene,dims,ctx.geometryCache),r=2.5*g.size/g.distance/feet(g.units);
    for (let i=0;i<=8;i++) {
      const x=p.x+(i?r*Math.cos(i*Math.PI/4):0),y=p.y+(i?r*Math.sin(i*Math.PI/4):0);
      const h=spellFloor(nav,frame,{x,y,elevation:p.elevation});
      if (!Number.isFinite(h) || Math.abs(h-p.elevation)>.02*g.distance || x<dims.sceneX || y<dims.sceneY ||
        x>=dims.sceneX+dims.sceneWidth || y>=dims.sceneY+dims.sceneHeight) return;
    }
    return {token,actor,entry,plan,stamp:poseStamp(token)};
  };
  let selected;
  const verify=()=>{
    base();check(selected?.length>0);
    for (const row of selected) {
      const fresh=locate(row.token,row.pin);
      check(fresh && fresh.stamp===row.stamp && fresh.actor===row.actor &&
        samePosition(planLift(ctx,row.token,row.height),row.top));
      row.entry=fresh.entry;row.plan=fresh.plan;
    }
  };
  base();
  return {verify,async approve(){
    base();
    const list=[];
    for (const t of ctx.canvas.tokens.placeables) {
      const candidate=locate(t);
      if (candidate) list.push(candidate);
    }
    check(list.length && list.length<=64,'需要可见、在地面的中型及以下参战者，施法者自身升起请 GM 处理');
    const fields=list.map(({token},i)=>'<fieldset><legend>'+escape(token.document.name??'人物')+'</legend>'+
      '<label><input type="checkbox" name="pick'+i+'">升起</label> <label>实际上升尺数 <input type="number" min="1" max="30" step="1" name="height'+i+'" value="30"></label>'+
      '<label><input type="checkbox" name="pin'+i+'">受阻挤压</label> <label><input type="checkbox" name="yield'+i+'">自愿失败</label></fieldset>').join('');
    const picked=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
      window:{title:'地之骨 · 主 GM 核对石柱位置'},rejectClose:false,content:'<p>至多 '+limit+
        ' 根，各直径 5 尺。请确认石柱已布置或由 GM 维护柱顶。成功躲避者移到柱侧、撞顶挤压、石柱耐久与碎石由 GM 核实。勾选挤压后失败者受 6d6 钝击与束缚。</p>'+fields,
      ok:{label:'确认柱位',callback:(_,b)=>list.flatMap((_,i)=>{
        const f=b.form.elements;
        return f['pick'+i].checked?[{i,height:f['height'+i].valueAsNumber,pin:f['pin'+i].checked,yield:f['yield'+i].checked}]:[];
      })}});
    if (!picked?.length) return false;
    check(Array.isArray(picked) && picked.length<=limit);
    const actors=new Set();
    selected=picked.map(choice=>{
      const {i,height,pin}=choice,c=list[i];
      check(Number.isInteger(i) && c && !actors.has(c.actor) && Number.isInteger(height) && height>=1 &&
        height<=(pin?29:30) && typeof pin==='boolean' && typeof choice.yield==='boolean');
      actors.add(c.actor);
      return {...c,...choice,top:planLift(ctx,c.token,height)};
    });
    verify();return true;
  },async run(env,cast,guard,result) {
    guard();verify();
    check(cost.level===cast.spell.cost.level && cost.slot===cast.spell.cost.slot);
    for (const pin of [false,true]) {
      const group=selected.filter(r=>r.pin===pin);
      if (!group.length) continue;
      const spell=spellFor(turn,a,cost,pin),targets=group.map(r=>r.entry);
      const plan={...group[0].plan,spell,targets};
      const part={...cast,spell,plan,conditions:await conditionData(ctx,spell),damageConfig:prepareSpellDamage(spell,ctx),
        waived:new Set(group.filter(r=>r.yield).map(r=>r.entry))};
      const checkLive=e=>{
        guard();base();
        if (e) check(group.some(r=>r.entry===e && r.actor===r.token.document.actor && poseStamp(r.token)===r.stamp));
      };
      const outcome=await resolveTargets(ctx,part,targets,{...env,check:checkLive,approve:env.approve??confirmSpells});
      await reportCast(ctx,part,outcome,env.post,{privateOnly:true});
      check(!outcome.rows.some(r=>r.needsReview),'有未确认的石柱豁免，请 GM 核对');
      for (const row of outcome.rows) {
        if (!row.save || row.save.success) continue;
        const {token,top}=group.find(r=>r.entry===row.entry);
        checkLive(row.entry);
        check(await moveBody(env,token,[top],guard) && samePosition(position(token),top));
        rememberPillar(ctx,token,top,cast.id);
      }
    }
    await offensiveAction(ctx,turn,selected.map(r=>r.token),guard,false);
    result.audit.push('请 GM 核对柱顶、躲避落点和石柱实体。每根石柱 AC 5、30 HP。破碎后半径 10 尺困难地形。');
    return result;
  }};
}
