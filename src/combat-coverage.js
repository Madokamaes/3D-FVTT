import { attackBlock, turnWeapons } from './basic-attack.js';
import { arrowChoices } from './combat-ammunition.js';
import { ATTACK_MODULE as ID, readLoadout } from './combat-loadout.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { mountCombatImport } from './combat-import.js';
import { openingRoutine } from './encounter-roster.js';
import { featKey, isScripted, keyOf, usableFeature } from './class-features.js';
import { techniqueChoices } from './class-actions.js';
import { longRoute } from './class-long-casting.js';
import { readSpell, spatialActivities, spellBlock, UnsupportedSpell } from './spell-activity.js';
import { mistyStepUnsupported } from './misty-step.js';
import { dimensionDoorUnsupported } from './dimension-door.js';
import { legacyStep } from './combat-profile.js';
import { reactionShape } from './spell-reaction-shape.js';
import { soul } from './class-artifice.js';
import { wishActivity } from './abilities/spell-copy.js';
import { rebukeShape } from './spell-rebuke.js';
import { spellReactionNote } from './combat-reaction-spells.js';
import { armaments, armamentButton } from './abilities/armaments.js';
import { joltBlock } from './class-artificer-martial.js';

// A route into the rules is different from an available use right now. The
// inspector never submits an action, touches a die or assumes the target is legal.
const responses=new Map([
  ['flash-of-genius','灵光一闪'],
  ['shield','护盾术'],['counterspell','法术反制'],['feather-fall','羽落术'],['uncanny-dodge','直觉闪避'],
  ['deflect-attacks','拨挡攻击'],['deflect-missiles','拨挡飞弹'],['interception','拦截'],['slow-fall','轻身坠'],
  ['cutting-words','语出惊人']
]);
const passiveKeys=new Set([
  'tool-expertise','alchemical-savant',
  'studied-attacks','improved-critical','superior-critical','survivor','elusive','brutal-critical','heightened-focus',
  'deflect-energy','ki-empowered-strikes','empowered-strikes','indomitable-might','remarkable-athlete',
  'brutal-strike','improved-brutal-strike','cunning-strike','improved-cunning-strike','devious-strikes',
  'two-extra-attacks','three-extra-attacks',
  'sneak-attack','evasion','danger-sense','magic-resistance','divine-smite','eldritch-smite','primal-strike',
  'stunning-strike','favored-foe','improved-divine-smite','radiant-strikes','divine-strike','colossus-slayer',
  'dread-ambusher','frenzy','sentinel','great-weapon-master','sharpshooter','gunner',
  'crossbow-expert','aura-of-protection','thirsting-blade','dark-ones-blessing',
  'empowered-evocation','potent-spellcasting','sculpt-spells','pack-tactics','undead-fortitude','turn-resistance',
  'disciple-of-life','blessed-strikes','quickened-spell','heightened-spell','agonizing-blast','repelling-blast','potent-cantrip',
  'feral-instinct','eldritch-mind','war-caster','destroy-undead','turn-immunity'
]);
const category=(path,detail='',block='')=>({path,detail,block});
const linkedSteps=new Map([
  ['sleep',['damage','关联步骤 · 仅用于睡眠术生命值池，不造成伤害']],
  ['aid',['heal','关联步骤 · 援助术统一处理当前生命和上限']],
  ['heroism',['utility','关联步骤 · 受术者回合开始获得临时生命']],
  ['aura-of-vitality',['heal','关联步骤 · 维持专注时在职业与战术中使用附赠治疗']],
  ['thunderous-smite',['save','关联步骤 · 武器命中后处理力量豁免']],
  ['blinding-smite',['save','关联步骤 · 近战武器命中后的体质豁免']],
  ['banishing-smite',['utility','关联步骤 · 命中后的生命阈值与放逐']],
  ['holy-weapon',['save','关联步骤 · 神圣武器解散时的爆发']],
  ['wrathful-smite',['save','关联步骤 · 武器命中后处理感知豁免']]
]);
const native=note=>category('native',note);
export const routeLabels={
  attack:'武器攻击',spell:'空间结算',technique:'职业与战术',reaction:'反应窗口',passive:'条件触发',
  legendary:'传奇资源',movement:'位移',equipment:'装备属性',character:'人物资料',native:'原生或人工',unavailable:'暂不可用'
};

export function automationInventory(ctx,turn) {
  if (!activeGM(ctx.game) || ctx.gmVisionPreview || !turn?.actor || turn.combat!==ctx.game.combat ||
      turn.scene!==ctx.canvas.scene || turn.source.document.actor!==turn.actor) return [];
  const {actor}=turn, current=turn.current===turn.combat.combatant,rows=[];
  const loadout=readLoadout(actor),weapons=turnWeapons(turn,loadout.attacks);
  const techniques=techniqueChoices(ctx,turn), spatial=new Set(Array.from(spatialActivities(actor),e=>e.activity));
  const enabled=['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks'));
  const step=(item,activity,key)=>{
    if (item.type==='feat' && key==='arcane-jolt' && joltBlock(actor,ctx.game)) return native(joltBlock(actor,ctx.game));
    if (item.type==='spell' && activity && armaments.has(key) && !armamentButton(key,activity)) {
      const main=[...item.system.activities.values()].find(a=>armamentButton(key,a) && spatial.has(a));
      if (main) try {
        if (readSpell(ctx,turn,main).armament) return category('passive','关联步骤 · 由本法术的强化效果统一结算');
      } catch { /* The primary card must also match. */ }
    }
    if (!activity && ['class','subclass','race','background','loot'].includes(item.type))
      return category('character',item.type==='class'?'职业等级与资源基础':'没有独立战斗动作');
    if (!activity && item.type==='consumable' && item.system.type?.value==='ammo') {
      if (!item.flags?.[ID]?.combat?.ammunition) return category('equipment','原生弹药库存，三维普攻默认不限普通弹药');
      const w=arrowChoices(turn,weapons).find(w=>w.arrow===item);
      return w?category('equipment','三维普攻手选 · 余 '+item.system.quantity,attackBlock(ctx,turn,w)??''):
        native('需对应武器、独立弹药库存与无附加脚本的声明');
    }
    const reaction=activity && spellReactionNote(ctx.game,activity);
    if (reaction) return category('reaction',reaction,turn.reactionBlocked?'反应受限':turn.reacted?'反应已用':'');
    if (key==='hellish-rebuke' && activity && rebukeShape(ctx.game,activity))
      return category('reaction','炼狱叱喝 · 直接伤害后核对来源、视线、反应和法术位',
        turn.reactionBlocked?'反应受限':turn.reacted?'反应已用':'');
    const cast=activity && longRoute(ctx,turn,activity);
    if (item.type==='spell' && key==='wish' && wishActivity(ctx.game,activity))
      return {path:'technique',requiresSpell:true,detail:'从本人卡上选择一至八环战斗法术复制 · 其他祈愿由 GM 裁定',
        block:!(actor.system.spells.spell9?.value>0)?'需要九环法术位':turn.action?'动作已用':''};
    if (!cast && isScripted(item,activity) && !spatial.has(activity) && !legacyStep(ctx,activity) &&
        !(item.type==='feat' && usableFeature(item,ctx.game)))
      return native('含宏、关联活动或特殊条件');
    if (activity?.visible===false || activity?.canUse===false) return category('unavailable','原生活动未开放');
    if (cast) {
      const choice=techniques.find(t=>t.item===item && t.long?.activity===activity);
      if (choice) cast.block=choice.disabled??'';
      return cast;
    }
    if (key==='divine-smite' && item.type==='spell' && activity?.activation?.type==='bonus' && activity.type==='damage')
      return category('passive','近战命中后选择环位并消耗附赠动作',turn.bonus?'附赠动作已用':'');
    if (activity && spatial.has(activity)) {
      try {
        const spell=readSpell(ctx,turn,activity), {cost}=spell;
        const kind=spell.autoCommand?'命令术 · 五种标准命令，智力至少 5，检查听觉、免疫与可执行性':
          spell.command?'部分接入 · GM 逐个核准，趴下和立定自动限制回合，其余三种由 GM 执行':
          spell.id==='guidance'?'受术者选择 · 一次属性检定 +1d4':
          spell.id==='resistance'?'受术者选择 · 一次豁免 +1d4':spell.boost?spell.boost.detail:
          spell.heal?'治疗':spell.when.zone?'持续区域':spell.enhance || spell.support?'强化':
          spell.blade?'近战武器攻击':spell.attack?'攻击检定':spell.save?'豁免':spell.damage?'伤害':'效果';
        const row=category('spell',[kind,cost.slot && cost.level+' 环',cost.units && '消耗 '+cost.units+'，余 '+cost.uses,
          spell.concentration && '专注',spell.replace && '须替换专注',
          spell.gameRule && '战斗规则 · '+spell.gameRule,
          spell.cardDecision && '须 GM 核准，托管跳过 · '+(spell.cardDecision||''),
          spell.legacyConflict && '旧持续伤害与卡面冲突，仅 GM 核准后施放，托管跳过'].filter(Boolean).join(' · '),
          spellBlock(ctx,turn,spell)??'');
        if (spell.cardDecision || spell.legacyConflict || spell.command && !spell.autoCommand || spell.when.terrain==='rubble' && !spell.gameRules)
          row.requiresRuling=true;
        return row;
      } catch (error) {
        return error instanceof UnsupportedSpell?native(error.message):category('unavailable','空间结算',error.message);
      }
    }
    const choices=activity && weapons.filter(w=>w.activity===activity && !w.manual);
    if (choices?.length) {
      const block=choices.map(w=>attackBlock(ctx,turn,w)).find(v=>v);
      return category('attack',choices.map(w=>w.offhand?'副手':w.natural?'天生武器':w.group==='melee'?'近战':'远程')
        .filter((v,i,l)=>l.indexOf(v)===i).join(' / '),choices.some(w=>!attackBlock(ctx,turn,w))?'':block);
    }
    if (item.type==='weapon') return native(loadout.conflict?'武器组冲突':!item.system.equipped?'未装备':'非标准攻击或需选用其他武器组');
    if (item.type==='equipment' && !activity) return category('equipment','由 dnd5e 准备护甲、盾牌或装备效果',
      !item.system.equipped?'未装备':item.system.attunement==='required' && !item.system.attuned?'未同调':'');
    if (['misty-step','far-step','dimension-door'].includes(key) && activity && item.type==='spell') {
      const door=key==='dimension-door',issue=door?dimensionDoorUnsupported(activity):mistyStepUnsupported(activity,ctx);
      return issue?native(issue):category('movement',door?'原生任意门 · 手选落点':'原生落点与视线检查',
        door?(turn.action?'动作已用':''):turn.bonus?'附赠动作已用':'');
    }
    if (key==='soul-of-artifice' && soul(actor)===item)
      return category('passive','同调数加到豁免，致死伤害时可用反应解除本人装备上可确认的注法');
    if (item.type==='feat' && !usableFeature(item,ctx.game)) return native('须核对该特性的来源、启用条件或脚本');
    if (item.type==='feat' && key==='spell-storing-item') return category('passive','长休时可灌注，装备后在原法术中选择储法物品');
    if (responses.has(key) && ['feat','spell'].includes(item.type)) {
      if (item.type==='spell' && !reactionShape(ctx.game,activity,key))
        return native('反应条件、费用、射程或附加效果需核对');
      return category('reaction',responses.get(key)+' · 触发时再核对距离、资源与控制者',
        turn.reactionBlocked?'反应受限':turn.reacted?'反应已用':'');
    }
    if (actor.type==='npc' && !actor.hasPlayerOwner && item.type==='feat') {
      if (key==='regeneration' && item.flags?.[ID]?.combat?.regeneration)
        return category('passive','本人回合开始时检查生命与抑制再生的伤害');
      if (key==='legendary-resistance' && actor.system.resources?.legres?.max>0) return category('legendary','豁免失败后核对剩余次数');
      const special=item.flags?.[ID]?.combat?.legendary;
      if (activity?.activation?.type==='legendary' && actor.system.resources?.legact?.max>0 &&
        (['wing-buffet','wing-glide'].includes(key) || ['burst','weapon','cantrip'].includes(special))) {
        const cost=Number(activity.activation.value), pool=actor.system.resources.legact;
        return category('legendary',key==='wing-glide'?'GM 确认移动':'其他生物回合结束时核对 · 需要 '+cost+' 点',
          !(cost>0 && cost<=pool.value)?'请核对传奇点数':'');
      }
    }
    const actions=techniques.filter(t=>t.item===item);
    if (actions.length) {
      if (key==='multiattack') {
        const saved=turn.previous?.routine;
        const sequence=saved?.item===item.id?saved.keys:openingRoutine(turn,weapons,item);
        return category('technique',sequence?.length?'已配置 '+sequence.length+' 击':'须由 GM 确认攻击顺序',actions[0].disabled);
      }
      return category('technique',actions.map(t=>t.title).join(' / '),actions.every(t=>t.disabled)?actions[0].disabled:'');
    }
    if (item.type==='feat' && (passiveKeys.has(key) || ['battle-ready','arcane-jolt','improved-defender','fortified-position'].includes(key) || /^extra-attack(?:-\d+)?$/.test(key)))
      return category('passive','只在对应事件及前提满足时生效');
    return native(activity?'交给角色卡处理':'无独立可执行活动');
  };
  for (const item of actor.items.values()) {
    const id=item.type==='feat'?featKey(item):keyOf(item);
    const list=[...item.system.activities?.values?.()??[]];
    if (!list.length) list.push(null);
    const start=rows.length;
    for (const a of list) {
      let route;
      try { route=step(item,a,id); }
      catch (error) { route=native('准备数据不完整 · '+error.message); }
      if (!route.block && !enabled && !['equipment','native','character'].includes(route.path)) route.block='三维行动结算未开启';
      if (!current && ['attack','spell','technique','movement'].includes(route.path)) route.block='非本人回合';
      rows.push({item:item.id,activity:a?.id??'',title:[item.name,list.length>1 && a?.name].filter(Boolean).join(' · '),
        identifier:id,type:item.type,activation:a?.activation?.type??'',rules:item.system.source?.rules||'world',...route});
    }
    // Show a linked effect only when its parent cast actually passed the
    // adapter's structural validation, never by item name alone.
    if (item.type!=='spell' || list.length!==2 || !rows.slice(start).some(r=>r.path==='spell')) continue;
    const extra=linkedSteps.get(id);
    const index=extra?list.findIndex(a=>a.type===extra[0] && !spatial.has(a)):-1;
    if (index>=0) Object.assign(rows[start+index],category('passive',extra[1]));
  }
  return rows;
}

export function coveragePanel(node,ctx,turn) {
  const panel=node('details',''),summary=node('summary','','规则接入清单 · 仅 GM');
  panel.append(summary);
  const {combat,current,actor}=turn;
  panel.ontoggle=()=>{
    panel.replaceChildren(summary);
    if (!panel.open) return;
    if (ctx.game.combat!==combat || combat.combatant!==current || !ctx.game.socket?.connected ||
        !activeGM(ctx.game) || ctx.canvas.tokens.get(turn.source.id)?.document.actor!==actor) {
      panel.append(node('div','','控制权或回合已变化，请重新打开。'));return;
    }
    const live=tokenResources(ctx,turn.source);
    if (!live || live.stamp!==turn.stamp || live.actor!==actor || live.current!==current) {
      panel.append(node('div','','先攻或参战者已变化，请重新打开。'));return;
    }
    const rows=automationInventory(ctx,live);
    const byPath=new Map();
    for (const r of rows) {
      if (!byPath.has(r.path)) byPath.set(r.path,[]);
      byPath.get(r.path).push(r);
    }
    summary.textContent='规则接入清单 · '+rows.length+' 项 · 仅 GM';
    panel.append(node('small','','列出活动和无活动的物品。触发时仍须检查目标、资源和效果。'));
    mountCombatImport(panel,ctx.game);
    for (const [path,entries] of byPath) {
      const group=node('details','');
      group.append(node('summary','',routeLabels[path]+' · '+entries.length+' 项'));
      for (const r of entries) group.append(node('div','',[r.title,r.detail,r.block].filter(Boolean).join(' · ')));
      panel.append(group);
    }
  };
  return panel;
}
