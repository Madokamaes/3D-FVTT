import { ammoRule } from './abilities/equipment.js';
import { combatAppliesToScene, combatantTokenIdInScene } from './combat-portraits.js';
import { timeFrozen,settleClock } from './abilities/time-stop.js';
import { ATTACK_MODULE as ID, ordinary, innateStrike, readLoadout, offhandBlock } from './combat-loadout.js';
import { loadingCost, nativeAmmoBlock } from './combat-ammunition.js';
import { nativeAttackReceipts } from './combat-native-attacks.js';
import { armament } from './armament-state.js';
import { untrainedArmor } from './combat-tests.js';
import { enabledOnTurn, featKey, levelOf, matchesCost, ongoing, trait, turningEffects } from './class-features.js';
import { incapacitated } from './basic-attack-rules.js';
import { ambush } from './combat-opening.js';
import { hasteState } from './class-haste.js';
import { turnChoice, moveLocked } from './combat-turn-choice.js';
import { pactAttacks, pactWeapon } from './class-invocations.js';

export const activeGM = game => game.user?.isGM === true && game.users.activeGM?.id === game.user.id;
export const combatStamp = (combat, scene) =>
  [scene.id, combat.id, combat.round, combat.turn, combat.combatant?.id].join('/');
export const recordFor = (combat, current) => combat.flags?.[ID]?.attacks?.[current.id];

export function spellRestriction(actor,combat,key,source) {
  if (!combat?.started) return false;
  for (const effect of actor?.effects?.values?.()??[]) {
    const info=effect.flags?.[ID]?.spellCondition;
    const form=effect.flags?.[ID]?.technique;
    if (form?.key==='gaseous-form' && form.combat===combat.id && !effect.disabled && !effect.isSuppressed &&
      (key==='gaseous' || key==='noAttack' || key==='noSpeak')) return true;
    if ((effect.flags?.[ID]?.casterBuff==='etherealness' || effect.flags?.[ID]?.planarExit?.combat===combat.id) &&
      !effect.disabled && !effect.isSuppressed &&
      (key==='sealed' || key==='banished' || key==='noReactions')) return true;
    if (info?.outlasts && ['feeblemind','aged'].includes(key) && info[key]===true &&
        !effect.disabled && !effect.isSuppressed) return true;
    if (key==='control' && source && info?.indifferentTo===source && info.combat===combat.id &&
        !effect.disabled && !effect.isSuppressed) return true;
    if ((key==='control' || key==='approach') && info?.[key] && effect.statuses?.has('charmed') &&
      !actor.statuses.has('charmed')) continue;
    if (info?.[key]===true && info.combat===combat.id && (!source || info.source===source) &&
        !effect.disabled && !effect.isSuppressed) return true;
  }
  return false;
}

// Foundry can cancel a Document update without rejecting its promise. Check
// the document itself before issuing a roll or moving on to another action.
const matches=(actual,expected)=>actual===expected || Boolean(expected && actual &&
  typeof expected==='object' && typeof actual==='object' && Array.isArray(expected)===Array.isArray(actual) &&
  (!Array.isArray(expected) || expected.length===actual.length) &&
  Object.keys(expected).every(k=>matches(actual[k],expected[k])));
export async function saveResources(turn,data) {
  data=settleClock(turn,data);
  const {combat,current,source,actor,scene,stamp}=turn;
  const live=()=>stamp===[combatStamp(combat,scene),source.id,actor.id].join('/') &&
    source.document.actor===actor && data.token===source.id && data.round===combat.round;
  const before=recordFor(combat,current)?.id;
  if (!live() || before!==turn.previous?.id && before!==data.id) throw Error('回合或行动记录已变化，请重新核对');
  await combat.setFlag(ID,'attacks.'+current.id,data);
  if (!live() || !matches(recordFor(combat,current),data)) throw Error('行动消耗回执未确认，请 GM 核对，勿重复执行');
}
export const silenced = actor => actor?.statuses?.has('silenced') ||
  [...(actor?.effects?.values?.() ?? [])].some(e=>!e.disabled && e.flags?.[ID]?.spellCondition?.silence);

export function attackCount(actor) {
  const fighter=levelOf(actor,'fighter');
  const trained=fighter>=5 || ['monk','barbarian','paladin','ranger'].some(k=>levelOf(actor,k)>=5) ||
    ['bard','wizard','artificer'].some(k=>levelOf(actor,k)>=6);
  let count=1;
  for (const item of actor.items.values()) {
    const key=featKey(item);
    if (!/^(extra-attack(?:-\d+)?|two-extra-attacks|three-extra-attacks)$/.test(key) ||
        !matchesCost(item,null,'free')) continue;
    if (key==='three-extra-attacks' && fighter<20 || key==='two-extra-attacks' && fighter<11) continue;
    if (trained || actor.type==='npc' && ![...actor.items.values()].some(i=>i.type==='class'))
      return fighter>=20?4:fighter>=11?3:2;
  }
  return count;
}

// Actions reset each round. A reaction used *before* one's initiative must
// reset on reaching that initiative, and one used after it survives round end.
export function combatMovementState(combat, current, scene, source, game) {
  const actor = source.document.actor, id = source.id;
  const stored = recordFor(combat, current);
  const previous = stored?.token === id ? stored : null;
  const record = previous?.round === combat.round || previous?.pending ? previous : null;
  const index = combat.turns?.findIndex(c => c.id === current.id) ?? -1;
  const cycle = combat.round - Number(index > combat.turn);
  const reacted = previous?.reaction === cycle;
  const action = record?.action || (record?.used ? 'attack' : null);
  const haste=hasteState(combat,actor,id,game);
  const choice=turnChoice(combat,source.document,record);
  const surprised=combat.round===1 && index>=0 && index>=combat.turn && !record?.feralStart &&
    actor.statuses?.has('surprised') && (game??globalThis.game)?.settings?.get('dnd5e','rulesVersion')==='legacy';
  return { combat, current, scene, source, actor, record, previous, cycle, reacted, choice,
    commanded:choice==='command' || choice==='maze',
    action:choice==='bonus' || choice==='move' || choice==='command' || choice==='slowBonus' ? 'restricted' : action,
    surprised,moveLocked:surprised || moveLocked(choice),
    lethargic:haste==='haste-lethargy',
    haste:!surprised && !choice && haste==='haste' && !record?.hasted && current.id===combat.combatant?.id && !current.defeated &&
      actor.system.attributes.hp?.value>0 && !incapacitated(actor.statuses),
    used: record?.used ?? 0, bonus: !!record?.bonus || choice==='action' || choice==='move' || choice==='command' || choice==='slowAction', reactionPending: !!previous?.reactionPending,
    stamp: [combatStamp(combat, scene), id, actor.id].join('/') };
}

// Checking whether a token can move runs every frame. Only action callers
// need the inventory scans for extra attacks and the first-round bonus.
export function combatResources(combat, current, scene, source, game) {
  const state = combatMovementState(combat,current,scene,source,game);
  state.reactionBlocked=state.surprised || timeFrozen(game,combat,current) || state.lethargic || state.commanded || spellRestriction(state.actor,combat,'noReactions');
  state.opening = ambush(combat,source.document);
  state.limit = state.previous?.limit ?? attackCount(state.actor)+Number(state.opening);
  if (state.previous?.limit==null && state.limit<2+Number(state.opening) &&
      (armament(game,state.actor,'tensers-transformation',combat) || armament(game,state.actor,'tashas-otherworldly-guise-tce',combat)))
    state.limit=2+Number(state.opening);
  if (spellRestriction(state.actor,combat,'slowed')) state.limit=1;
  else if (state.previous?.limit==null && state.used>0 && state.record?.pactUsed===state.used) {
    const item=state.actor.items.get(state.record.pactId);
    const limit=pactAttacks(game,state.actor,item)+Number(state.opening);
    if (limit>state.limit) {
      if (state.used>=state.limit) state.pactOnly=item.id;
      state.limit=limit;
    }
  }
  return state;
}

export function resourceUpdate(turn, id, patch) {
  return { round: turn.combat.round, token: turn.source.id, limit: turn.previous?.limit ?? null, used: turn.used,
    // A blocked category is not an expense. Dispelling a restriction never
    // needs to refund a fabricated action or bonus.
    action: turn.action==='restricted'?null:turn.action, bonus:turn.choice?!!turn.record?.bonus:turn.bonus,
    hasted:turn.record?.hasted??null, qualifier: turn.record?.qualifier ?? null, hew:null,
    techniques:turn.record?.techniques ?? [], sneak:turn.previous?.sneak ?? null, attacked:!!turn.record?.attacked,
    brutal:!!turn.record?.brutal,
    ...(turn.record?.feralStart?{feralStart:true}:{}),
    joltAt:turn.previous?.joltAt??null,
    foeSlayerAt:turn.previous?.foeSlayerAt??null,
    pactId:turn.record?.pactId??null,pactUsed:turn.record?.pactUsed??0,
    graspAt:turn.record?.graspAt??null,lanceAt:turn.record?.lanceAt??null,
    drinkAt:turn.previous?.drinkAt??null,
    gunsFired:turn.record?.gunsFired??[],builtCannon:turn.record?.builtCannon??null,launcherAt:turn.record?.launcherAt??null,
    sanctuary:turn.previous?.sanctuary ?? null,colossusAt:turn.previous?.colossusAt??null,
    favoredAt:turn.record?.favoredAt ?? null,
    sequence:turn.record?.sequence ?? [],routine:turn.previous?.routine ?? null,loaded:turn.record?.loaded??[],
    blessedAt:turn.previous?.blessedAt ?? null, stunnedAt:turn.record?.stunnedAt ?? null, eldritchAt:turn.record?.eldritchAt ?? null,
    mobility:turn.record?.mobility ?? 0, standing:turn.record?.standing ?? 0,
    vaultCost:turn.record?.vaultCost ?? 0,transitCost:turn.record?.transitCost??0,
    ...(turn.previous?.vortexRoll?{vortexRoll:turn.record?.vortexRoll??null,swam:!!turn.record?.swam}:{}),
    ...(turn.previous?.timeStop?{timeStop:turn.record?.timeStop??null}:{}),
    ...(turn.previous?.camouflage?{camouflage:null}:{}),
    slotTurn:turn.record?.slotTurn ?? null, bonusSpell:!!turn.record?.bonusSpell, leveled:!!turn.record?.leveled,
    quickened:!!turn.record?.quickened,
    pending: !!turn.record?.pending, reaction: turn.reacted ? turn.cycle : null,
    reactionPending: turn.previous?.reactionPending ?? null, stopped: !!turn.record?.stopped,
    id, ...patch };
}

export function spellPayment(turn, activity, spentSlot) {
  if (turn.current.id !== turn.combat.combatant.id) return {};
  const type=activity.activation.type, bonus = type === 'bonus';
  return { ...(bonus ? {bonus:true} : type==='action' ? {action:'spell'} : {}),
    ...(activity.item.type === 'spell' && bonus ? {bonusSpell:true} : {}),
    ...(activity.item.type === 'spell' && (type.startsWith('reaction') || !bonus && activity.item.system.level > 0) ? {leveled:true} : {}),
    ...(spentSlot ? {slotTurn:turn.stamp} : {}) };
}

// Turn economy belongs to the world's ruleset. The source year on an
// individual spell controls its text (e.g. Counterspell), not the turn.
export function spellLimit(game, turn, activity, spentSlot) {
  if (spellRestriction(turn.actor,turn.combat,'gaseous') && (activity?.item?.type==='spell' ||
    ['attack','cast'].includes(activity?.type) || ['weapon','consumable'].includes(activity?.item?.type)))
    return '气化形体期间不能攻击、施法或操作物品';
  if ((activity?.item?.type==='spell' || activity?.item?.system?.properties?.has('mgc')) &&
      spellRestriction(turn.actor,turn.combat,'antimagic')) return '反魔法场内不能施法或启动普通魔法物品';
  if (spellRestriction(turn.actor,turn.combat,'banished')) return '暂离战场时，请由 GM 核对施法位面';
  if (spellRestriction(turn.actor,turn.combat,'feeblemind') &&
    (activity.item?.type==='spell' || activity.item?.system?.properties?.has('mgc') ||
      activity.item?.system?.identifier?.replace(/^-+/,'')==='spell-storing-item'))
    return '弱智术期间不能施法或启动魔法物品';
  if (activity.item?.type==='spell' && activity.activation?.type?.startsWith('reaction') &&
    spellRestriction(turn.actor,turn.combat,'pain')) return '律令痛苦期间的反应施法须由 GM 先判定体质豁免';
  if (activity?.item?.type==='spell' && armament(game,turn.actor,'tensers-transformation',turn.combat))
    return '谭森变形术期间不能施法';
  if (turn.surprised) return '受突袭，首回合结束前不能施法';
  if (turn.commanded) return '受命令术限制，本回合禁止行动和主动移动';
  if (turn.lethargic) return '加速术结束，虚弱至本人下一回合结束';
  if (activity?.requiresConcentration && trait(ongoing(turn.actor,'haste'))?.source===turn.source.id &&
    turn.actor.concentration?.effects?.size>=turn.actor.system.attributes.concentration?.limit)
    return '替换自身加速术会立即虚弱，请先由 GM 判定施法时序';
  const armor=activity?.item?.type==='spell' && untrainedArmor({game},turn.actor,null,'spell');
  if (armor) return armor;
  if (spellRestriction(turn.actor,turn.combat,'approach')) return '魅惑期间只能安全接近施法者';
  if (activity?.activation?.type==='action' && spellRestriction(turn.actor,turn.combat,'flee') &&
      turn.actor.statuses.has('frightened') && activity.item?.system?.identifier!=='dash') return '恐惧术要求疾走远离来源';
  if (turningEffects(turn).length) return '受驱散亡灵限制，须远离来源';
  if (activity.item?.type==='spell' && ongoing(turn.actor,'rage')) return '狂暴期间无法施法';
  if (activity.item?.type !== 'spell' || !nativeTypes.has(activity.activation?.type)
    || turn.current.id !== turn.combat.combatant.id || game.settings.get(ID,'spatialSpells') === 'off') return;
  if (game.settings.get('dnd5e','rulesVersion') === 'modern') {
    if (turn.record?.quickened && activity.item.system.level>0) return '瞬发后本回合不能再施放有环法术';
    if (activity.activation.type==='action' && enabledOnTurn(turn,'surge')) return '动作如潮的额外动作不能施法';
    // The record is already bound to this combatant and round. Reordering
    // initiative changes the stamp but must not grant another slot.
    if (spentSlot && turn.record?.slotTurn) return '本回合已使用法术位施法';
  } else if (activity.activation.type === 'bonus' ? turn.record?.leveled
    : (activity.item.system.level > 0 || activity.activation.type.startsWith('reaction')) && turn.record?.bonusSpell)
    return '附赠施法与本回合的有环动作法术或反应施法冲突';
}

export function combatantFor({ game, canvas }, token, user = game.user) {
  const scene = canvas?.scene, combat = game.combat;
  if (!scene || !combat?.started || !combat.combatant || !combatAppliesToScene(combat, scene.id)
    || !token?.document || token.document.parent !== scene) return;
  const participants = combat.turns ?? [combat.combatant];
  const match = participants.filter(c => combatantTokenIdInScene(c, { sceneId: scene.id, gm: user.isGM }) === token.id);
  if (match.length === 1) return match[0];
}

export function tokenResources(ctx, token, user) {
  const participant = combatantFor(ctx, token, user);
  if (participant && token.document.actor) return combatResources(ctx.game.combat, participant, ctx.canvas.scene, token,ctx.game);
}

export const queuedAttack=(turn,w)=>!!w && !!w.key && turn?.record?.sequence?.[0]===w.key;
// Separate Attack action. Neither spend nor clear Extra Attack, Loading,
// or a partially completed sequence belonging to the ordinary action.
export function hasteAttack(turn,w) {
  if (!turn.haste || !w || w.offhand || w.hew || w.manual || ammoRule(w.kind)?.spread || turn.record?.sequence?.length ||
    !['mwak','rwak'].includes(w.activity?.actionType)) return false;
  if (w.haste || turn.used>=turn.limit || turn.action && turn.action!=='attack') return true;
  return w.group==='ranged' && w.item.system.properties?.has('lod') &&
    turn.record?.loaded?.includes(w.item.id)===true;
}

export const disengagePayment=turn=>turn.haste?
  {hasted:'disengage',techniques:[...new Set([...(turn.record?.techniques??[]),'disengage'])]}:{action:'disengage'};

export function attackPayment(weapon, turn) {
  return {attacked:true,...payAttack(weapon,turn)};
}
function pactPayment(turn,item) {
  if (turn.pactOnly && (turn.pactOnly!==item?.id || !pactWeapon(item))) throw Error('本次额外攻击限同一契约武器');
  return pactWeapon(item) && (!turn.used || turn.record?.pactId===item.id && turn.record.pactUsed===turn.used)?
    {pactId:item.id,pactUsed:turn.used+1}:{pactId:null,pactUsed:0};
}
function payAttack(weapon,turn) {
  if (queuedAttack(turn,weapon)) return {sequence:turn.record.sequence.slice(1),...loadingCost(turn,weapon)};
  if (weapon.hew) return {bonus:true,hew:null};
  if (weapon.offhand) return { bonus: true };
  if (hasteAttack(turn,weapon)) return {hasted:'attack'};
  return { action: 'attack', used: turn.used + 1, qualifier: weapon.item.id,...pactPayment(turn,weapon.item),...loadingCost(turn,weapon) };
}

const nativeTypes = new Set(['action', 'bonus', 'reaction', 'reactiondamage', 'reactionmanual']);
const enabled = game => game.system?.id === 'dnd5e' && game.combat?.started
  && ['auto','confirm'].includes(game.settings.get(ID, 'basicAttacks')) && game.settings.get(ID, 'nativeEconomy') !== false;
const controlledBy = (actor, user) => user?.isGM || actor?.testUserPermission?.(user, 'OWNER') === true;

function payment(game, turn, activity, mode, costsSlot = activity.requiresSpellSlot && activity.consumption?.spellSlot) {
  const type = activity.activation?.type;
  if (!nativeTypes.has(type)) return;
  if (turn.surprised) throw Error('受突袭，有野性直觉时可在职业与战术中先进入狂暴');
  if (turn.commanded) throw Error('受命令术限制，本回合禁止行动和主动移动');
  if (turn.lethargic) throw Error('加速术结束，虚弱至本人下一回合结束');
  if (turn.record?.pending || turn.reactionPending) throw Error('请等待当前结算或由 GM 核对');
  const item = activity.item;
  if (item.type==='spell' && item.system.properties?.has('vocal') && silenced(turn.actor)) throw Error('沉默中不能使用言语成分');
  const turned=turningEffects(turn);
  const turnedAction=turned.length && turned.every(e=>!trait(e).modern) && !incapacitated(turn.actor.statuses) &&
    type==='action' && item.type==='feat' && ['dash','dodge','escape'].includes(item.system.identifier);
  const reason = !turnedAction && spellLimit(game,turn,activity,costsSlot);
  if (reason) throw Error(reason);
  let gear;
  if (item.type === 'weapon' && activity.type === 'attack' && !['natural','siege'].includes(item.system.type?.value)) {
    gear = readLoadout(turn.actor);
    if (!item.system.equipped || gear.saved && (gear.conflict || !gear.held.includes(item)))
      throw Error('请先装备这件武器或切换到对应武器组');
  }
  if (type.startsWith('reaction')) {
    if (turn.reactionBlocked) throw Error('当前状态禁止使用反应');
    if (turn.reacted) throw Error('反应已用，将在本人下回合开始恢复');
    return { reaction: turn.cycle, ...(item.type==='spell' ? spellPayment(turn,activity,costsSlot) : {}) };
  }
  if (turn.current.id !== turn.combat.combatant.id) return;
  if (item.type === 'spell') {
    if (type === 'bonus' ? turn.bonus : turn.action) throw Error(type==='bonus' ? '本回合已使用附赠动作' : '本回合已使用动作');
    return spellPayment(turn,activity,costsSlot);
  }
  if (type === 'bonus') {
    if (turn.bonus) throw Error('本回合已使用附赠动作');
    return { bonus: true };
  }
  if (item.type === 'weapon' && ordinary(activity) || innateStrike(activity)) {
    const { attacks, conflict, saved, main } = gear ?? readLoadout(turn.actor);
    // The native roll dialog may select a different Activity on the same
    // held Item, including a throw. It must still pay for the correct hand.
    const thrown = (mode === 'thrown' || mode === 'thrown-offhand') && item.system.properties?.has('thr');
    const weapon = attacks.find(w => w.item === item && (!w.innate || w.activity===activity)
      && (!mode || mode === w.attackMode || thrown && Boolean(w.offhand) === (mode === 'thrown-offhand')));
    const manualThrow = thrown && main?.item === item && mode === 'thrown';
    if (!weapon && !manualThrow && (saved || !conflict || !item.system.equipped || mode?.endsWith?.('offhand')))
      throw Error('请先装备这件武器或切换到对应武器组');
    if (queuedAttack(turn,weapon) && weapon.activity===activity && !thrown) return attackPayment(weapon,turn);
    if (weapon?.offhand) {
      const error = offhandBlock(turn, weapon, game.settings.get('dnd5e', 'rulesVersion'));
      if (error) throw Error(error);
      return { bonus: true };
    }
    if (!thrown && weapon?.activity===activity && hasteAttack(turn,weapon)) return {hasted:'attack'};
    if (turn.used >= turn.limit || turn.action && turn.action !== 'attack') throw Error('本回合已没有可用攻击');
    return { action: 'attack', used: turn.used + 1, qualifier: weapon || manualThrow ? item.id : null,
      ...pactPayment(turn,item),...(!thrown && loadingCost(turn,weapon)) };
  }
  if (turn.action) throw Error('本回合已使用动作');
  return { action: activity.item.system.identifier === 'disengage' ? 'disengage' : 'other' };
}

// Re-read the native Activity on the elected GM. Only an owner can report a
// use, and the report can spend a resource, never grant or refund one.
export function nativePayment(ctx, sender, request) {
  const { game, canvas } = ctx, token = canvas.tokens.get(request.token);
  if (!enabled(game) || !activeGM(game) || !sender.active || !game.socket?.connected
    || !sender.isGM && sender.viewedScene !== canvas.scene.id) return;
  const turn = tokenResources(ctx, token, sender);
  if (!turn || !controlledBy(turn.actor, sender) || turn.stamp !== request.turn) return;
  const activity = turn.actor.items.get(request.item)?.system?.activities?.get(request.activity);
  if (!activity || request.previous !== (turn.previous?.id ?? '')) return;
  const patch = payment(game, turn, activity, request.mode,request.noSlot===true ? false : undefined);
  return patch && { turn, patch };
}

export function installNativeEconomy({ hooks, getContext, report, warn, busy }) {
  const receipts = new WeakSet(), pending = new Map();
  function identify(activity, usage, message, roll) {
    const ctx = getContext(), { game, canvas } = ctx;
    if (!enabled(game) || !canvas?.ready || !game.socket?.connected || usage?.cause || usage?.[ID]?.handled
      || !nativeTypes.has(activity?.activation?.type) || !controlledBy(activity.actor, game.user)) return;
    const actor = activity.actor;
    const speaker = message?.data?.speaker;
    if (speaker?.scene && speaker.scene !== canvas.scene.id) return;
    // A synthetic Actor is unique. For linked copies never charge an arbitrary token.
    const matches = t => t?.document?.actor === actor;
    const selected = canvas.tokens.controlled?.filter(matches) ?? [];
    const tokens = canvas.tokens.placeables.filter(matches);
    const token = speaker?.token ? canvas.tokens.get(speaker.token)
      : selected.length === 1 ? selected[0] : tokens.length === 1 ? tokens[0] : null;
    if (!matches(token)) return;
    const turn = tokenResources(ctx, token);
    if (!turn || !activity.activation.type.startsWith('reaction') && turn.current.id !== game.combat.combatant.id) return;
    const original = actor.items.get(activity.item.id)?.system?.activities?.get(activity.id);
    if (!original) return;
    const mode = usage?.attackMode;
    const other = pending.get(token.id);
    if (busy() || other && other.config !== usage && other.turn === turn.stamp && other.until > Date.now())
      throw Error('请等待上一项战斗动作确认');
    if (!game.users?.activeGM) throw Error('行动记账需要在线 GM');
    const noSlot = usage?.consume === false || usage?.consume?.spellSlot === false;
    const stock=nativeAmmoBlock(game,original,mode,roll);
    if (stock) throw Error(stock);
    if (!payment(game, turn, original, mode,noSlot ? false : undefined)) return;
    return { kind: 'native', turn: turn.stamp, token: token.id, previous: turn.previous?.id ?? '',
      item: activity.item.id, activity: activity.id, mode, ...(noSlot && original.item.type==='spell' ? {noSlot:true} : {}) };
  }
  const intent = new WeakMap();
  function same(start,request) {
    if (!request || start.turn!==request.turn || start.token!==request.token || start.previous!==request.previous ||
      start.item!==request.item || start.activity!==request.activity)
      throw Error('活动确认期间回合或资源发生变化，请重新操作');
  }
  function guard(activity, config, message) {
    try {
      const request = identify(activity, config, message);
      const start = intent.get(config);
      if (start) same(start,request);
      if (request) intent.set(config,request);
    } catch (error) { warn(error.message); return false; }
  }
  hooks.on('dnd5e.preUseActivity', (a, c, d, m) => guard(a,c,m));
  hooks.on('dnd5e.preActivityConsumption', guard);
  // This synchronous hook is the last point before dnd5e writes consumption.
  // A later veto has no post hook, so do not charge here or lock indefinitely.
  const reserve=(r,config)=>pending.set(r.token,{config,turn:r.turn,until:Date.now()+8000});
  hooks.on('dnd5e.activityConsumption', (a,c,m) => {
    if (guard(a,c,m) === false) return false;
    const r = intent.get(c);
    if (r) reserve(r,c);
  });
  function commit(request, config) {
    if (receipts.has(config)) return;
    receipts.add(config);
    pending.set(request.token,{config,turn:request.turn,until:Infinity});
    void report(request).catch(() => warn('原生活动已执行，行动记录未确认，请 GM 核对'))
      .finally(() => { if (pending.get(request.token)?.config === config) pending.delete(request.token); });
  }
  const attacks=nativeAttackReceipts({hooks,identify,warn,reserve,commit,validate(use,a,mode,roll) {
    if (a?.actor!==use.actor || getContext().game.paused) throw Error('攻击人物已变化或游戏暂停');
    const request=identify(a,{attackMode:mode},{data:{speaker:{token:use.request.token}}},roll);
    same(use.request,request);
    return request;
  }});
  function done(activity,config,result) {
    const request=intent.get(config);
    if (!request || receipts.has(config)) return;
    if (attacks.defer(activity,config,request,result)) {
      if (pending.get(request.token)?.config===config) pending.delete(request.token);
      return;
    }
    // Spells and paid activities have already persisted their consumption.
    commit(request,config);
  }
  hooks.on('dnd5e.postActivityConsumption', done);
  hooks.on('dnd5e.postUseActivity', done);
  function reset() {pending.clear();attacks.reset();}
  for (const name of ['canvasTearDown','deleteCombat','disconnect']) hooks.on(name,reset);
  getContext().game.socket?.on?.('disconnect',reset);
  return () => {
    for (const [id,lock] of pending) if (lock.until <= Date.now()) pending.delete(id);
    return !!pending.size;
  };
}
