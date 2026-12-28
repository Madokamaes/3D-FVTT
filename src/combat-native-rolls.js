import { ATTACK_MODULE as ID, collisionTest, opposing, prepareAttack } from './basic-attack.js';
import { attackCover, attackRange, feet } from './basic-attack-rules.js';
import { measureAttackDistance, spatialRangeApplies } from './continuous-range.js';
import { d20Conditions } from './combat-tests.js';
import { spellRestriction, tokenResources } from './combat-resources.js';
import { nativeAmmunition } from './combat-ammunition.js';
import { innateStrike } from './combat-loadout.js';
import { nativeSaveAura } from './class-auras.js';
import { installNativeBoon, nativeBoon } from './class-die-boons.js';
import { classSpell } from './class-magic.js';
import { isScripted, ongoing } from './class-features.js';

// Only prepared numeric ranges have an independent interpretation. Unknown
// ranges (a macro, object, measured template, etc.) stay with their owner.
function rangeFor(ctx,a,source,target,mode) {
  const scene=ctx.canvas.scene;
  if (!spatialRangeApplies(a,scene) || !source || !target || source===target) return;
  if ((a.item?.type==='weapon' || innateStrike(a)) && ['rwak','mwak'].includes(a.actionType)) {
    if (!mode && a.item.system.properties?.has?.('thr') && a.actionType==='mwak') return;
    return attackRange({activity:a,attackMode:mode,innate:a.item.type==='feat'},source,target,scene);
  }
  const r=a.range,scale=feet(scene.grid.units);
  const max=r?.units==='touch'?5:r?.value*feet(r?.units);
  const gap=measureAttackDistance(a,source,target,scene);
  if (!gap || !Number.isFinite(scale) || !Number.isFinite(max) || !(max>0)) return;
  const distance=gap.distance*scale;
  return {...gap,distance,ranged:a.actionType==='rsak',hit:0,normal:max,max,far:false,outside:distance>max+1e-6};
}

export function nativeRange(ctx,a,from,targets) {
  if (!ctx.canvas?.ready || !ctx.game.socket?.connected || targets?.length!==1 || !from ||
      a?.range?.special || isScripted(a?.item,a)) return;
  const to=targets[0];
  if (!to || ctx.canvas.tokens.get(to.id)!==to || ctx.canvas.tokens.get(from.id)!==from ||
      to.document.hidden || to.document.isSecret || !to.isVisible || !to.visible) return;
  try {
    const range=rangeFor(ctx,a,from,to,a.attackMode);
    if (!range) return;
    const blocked=attackCover(range,ctx.canvas.scene.grid,collisionTest(ctx))===Infinity;
    return {result:range.outside || blocked?'fail':range.far?'dis':'normal'};
  } catch { return; }
}

function sourceFor(ctx,actor,speaker) {
  const {canvas,game}=ctx;
  if (!actor || !game.user.isGM && !actor.testUserPermission?.(game.user,'OWNER') ||
      speaker?.scene && speaker.scene!==canvas.scene.id || speaker?.actor && speaker.actor!==actor.id) return;
  const match=t=>t?.document?.actor===actor && !t.isPreview && t.document.parent===canvas.scene &&
    !t.document.isSecret && !t.document.hidden && (game.user.isGM || t.visible && t.isVisible);
  const selected=canvas.tokens.controlled?.filter(match)??[];
  const all=speaker?.token?[canvas.tokens.get(speaker.token)]:selected.length?selected:canvas.tokens.placeables.filter(match);
  if (all.length===1 && match(all[0]) && canvas.tokens.get(all[0].id)===all[0]) return tokenResources(ctx,all[0]);
}

function attackRoll(ctx,turn,a,mode) {
  const targets=[...ctx.game.user.targets??[]],target=targets[0];
  if (targets.length!==1 || ctx.canvas.tokens.get(target.id)!==target || !opposing(turn.source,target) ||
      !a.item || a.actor!==turn.actor || !turn.actor.items.get(a.item.id)?.system.activities?.has(a.id) ||
      a.range?.special || isScripted(a.item,a) ||
      mode!=null && (typeof mode!=='string' || mode.startsWith('thrown'))) return;
  const range=rangeFor(ctx,a,turn.source,target,mode);
  if (!range || range.outside) return;
  const spell=['msak','rsak'].includes(a.actionType);
  const plan=prepareAttack({...ctx,nativeRoll:true},turn,{item:a.item,activity:a,attackMode:mode,innate:innateStrike(a),spellRange:spell?range:null,
    sorcery:spell && !!ongoing(turn.actor,'innate-sorcery') && classSpell(a.item,'sorcerer')},target);
  if (!plan.reason && (ctx.game.user.isGM || plan.privacy==='exact')) return plan.conditions;
}

const kinds={deathsave:'death',concentration:'concentration',attack:'attack',skill:'skill',tool:'tool',
  savingthrow:'save',abilitycheck:'check',initiative:'initiative'};

// The native AttackRollConfigurationDialog also owns mastery, ammo, mode,
// and the roll's audience. Limit this one invocation to its computed d20
// button. No prototype patch and no changes to another module's dialog.
function keepEquipmentChoice(ctx,dialog,plus,minus) {
  const Base=dialog.applicationClass;
  if (ctx.game.system.version!=='5.2.5' || Base?.name!=='AttackRollConfigurationDialog' ||
      !Base.prototype?._prepareButtonsContext || !Base.prototype?._finalizeRolls ||
      dialog.options.attackModeOptions?.some(m=>m.value?.startsWith('thrown'))) return;
  const mode=plus===minus?'normal':plus?'advantage':'disadvantage';
  dialog.applicationClass=class extends Base {
    async _prepareButtonsContext(context,options) {
      const c=await super._prepareButtonsContext(context,options);
      c.buttons={[mode]:{...c.buttons[mode],default:true,label:'掷骰 · '+c.buttons[mode].label}};
      return c;
    }
    _finalizeRolls(){return super._finalizeRolls(mode);}
  };
}

// dnd5e 5.2 runs this after the per-kind preRoll hooks, then builds the
// actual roll, preserving proficiency, chosen ability, bonuses and roll mode.
// Never issue a second roll, mutate an Actor, or guess a target by name.
export function installCombatRolls({hooks,getContext,getView}) {
  installNativeBoon(hooks);
  hooks.on('dnd5e.preRollAttackV2',(config,dialog,message)=>{
    if (message?.create!==false && !config?.workflow && !config?.midiOptions?.rollAs)
      return nativeAmmunition(getContext().game,config,dialog);
  });
  hooks.on('dnd5e.preRollD20TestV2',(config,dialog,message)=>{
    if (!dialog || !config?.subject || config.rolls?.length!==1 || message?.create===false ||
        config.workflow || config.midiOptions?.rollAs) return;
    const ctx=getContext(), {game,canvas}=ctx;
    if (!game.ready || !game.combat?.started || !game.socket?.connected || game.paused || !canvas?.ready ||
        !game.user?.active || ctx.gmVisionPreview || game.system?.id!=='dnd5e' ||
        game.settings.get(ID,'nativeCombatRolls')===false ||
        !['basicAttacks','spatialSpells'].some(key=>['auto','confirm'].includes(game.settings.get(ID,key)))) return;
    const names=config.hookNames?.map(k=>k.toLowerCase())??[];
    const kind=Object.entries(kinds).find(([name])=>names.includes(name))?.[1];
    if (!kind) return;
    const actor=kind==='attack'?config.subject.actor:config.subject;
    const turn=sourceFor(ctx,actor,message?.data?.speaker);
    if (!turn || turn.current.hidden) return;
    if (kind==='attack' && spellRestriction(actor,turn.combat,'gaseous')) {
      globalThis.ui?.notifications?.info('气化形体期间不能攻击');
      return false;
    }
    if (kind==='attack' && turn.surprised) {
      globalThis.ui?.notifications?.info('受突袭，首回合结束前不能攻击');
      return false;
    }
    if (kind==='attack' && turn.commanded) {
      globalThis.ui?.notifications?.info('命令术限制本回合行动与移动');
      return false;
    }
    const r=config.rolls[0], o=r.options??{};
    let conditions;
    try {
      conditions=kind==='attack'?attackRoll(ctx,turn,config.subject,config.attackMode??o.attackMode)
        :d20Conditions({...ctx,nativeRoll:true},actor,{kind,ability:config.ability,skill:config.skill,tool:config.tool,source:turn.source});
    } catch { return; }
    if (!conditions) return;
    nativeSaveAura(ctx,turn,kind,r);
    if (conditions.stealth && Array.isArray(r.parts) && !o.fvtt3dInternal &&
      !r.parts.includes('@fvtt3dStealth') && r.data?.fvtt3dStealth==null) {
      (r.data??={}).fvtt3dStealth=conditions.stealth;
      r.parts.push('@fvtt3dStealth');
    }
    if (conditions.artifice && Array.isArray(r.parts) && !o.fvtt3dInternal &&
      !r.parts.includes('@fvtt3dArtifice') && r.data?.fvtt3dArtifice==null) {
      (r.data??={}).fvtt3dArtifice=conditions.artifice;
      r.parts.push('@fvtt3dArtifice');
    }
    const {advantage,disadvantage,automatic}=conditions;
    const view=getView?.();
    const note=text=>{
      if (view?.actionNote && !view.closed && !view.parked && !view.windowControls?.collapsed)
        view.actionNote.textContent=text;
    };
    if (automatic) {
      const text='当前状态使该豁免自动失败。请按失败结算，特殊裁定由 GM 处理。';
      note(text);
      // The standalone sheet's Save button has no failed-without-a-die
      // object. Cancel that click locally rather than generating a success.
      // A programmatic request may own a reaction or legendary resistance.
      if (kind==='save' && config.event && !config.isConcentration) {
        globalThis.ui?.notifications?.info(text);
        return false;
      }
      return;
    }
    const plus=!!(o.advantage || config.advantage || o.advantageMode===1 || advantage.length);
    const minus=!!(o.disadvantage || config.disadvantage || o.advantageMode===-1 || disadvantage.length);
    r.options={...o,advantage:plus,disadvantage:minus};
    // A native ammo or mastery picker owns those choices. Still pass it the
    // computed d20 state. A 3D weapon with ordinary ammunition skips this UI.
    const choices=dialog.options;
    if (kind!=='attack' || !(choices?.ammunitionOptions?.length || choices?.masteryOptions?.length ||
        choices?.attackModeOptions?.filter(m=>m.value)?.length>1)) dialog.configure=false;
    else if (dialog.configure!==false) keepEquipmentChoice(ctx,dialog,plus,minus);
    nativeBoon(ctx,turn,kind,config);
    const reason=[...new Set([...advantage,...disadvantage])];
    if (plus || minus) note([plus===minus?'优劣抵消 · 普通骰':plus?'优势':'劣势',...reason].join(' · '));
  });
}
