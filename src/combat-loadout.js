import { isScripted } from './combat-compat.js';
import { validUnarmedStyle, heldBlade } from './class-fighting-styles.js';
import { ATTACK_MODULE } from './combat-traits.js';
export { ATTACK_MODULE };
// Slot values are native Item / Activity / attack mode keys, never names or UUIDs from another Actor.

export const groups = ['melee', 'ranged'];
const values = list => list?.values?.() ?? [];
const hasEntries = list => (list?.size ?? list?.length ?? 0) > 0;
const fail = message => { throw new Error(message); };
const shield = item => item.type === 'equipment' && item.system?.type?.value === 'shield';
const handheld = item => item.type === 'weapon' && !['natural','siege'].includes(item.system?.type?.value);
const equipped = actor => [...values(actor.items)].filter(i => i.system?.equipped && (shield(i) || handheld(i)));
const stored = actor => actor.flags?.[ATTACK_MODULE]?.loadout;
const empty = () => ({ main: '', off: '' });

// Explicitly separate a basic swing from a charged ability on the same
// weapon. An undocumented pool, a linked second strike or an on-use macro
// can never be treated as a free attack.
function separateCharges(a) {
  const {item}=a, s=item.system;
  if (!s.uses?.max) return true;
  if (item.type!=='weapon' || item.flags?.[ATTACK_MODULE]?.combat?.ordinaryAttack!==a.id ||
    s.uses.autoDestroy || s.uses.autoDestroyOnEmpty || a.consumption?.scaling?.allowed) return false;
  return [...values(s.activities)].some(other=>other!==a && ['save','heal','damage','attack'].includes(other.type) &&
    other.consumption?.targets?.length===1 && other.consumption.targets[0].type==='itemUses' &&
    (!other.consumption.targets[0].target || other.consumption.targets[0].target===item.id) &&
    /^[1-9]\d{0,2}$/.test(String(other.consumption.targets[0].value)));
}

export function ordinary(activity) {
  const activation = activity.activation;
  // Calling the Dice builders intentionally does not run Activity.use. Only
  // allow actions which have no other usage, resource or trigger to resolve.
  return activity.type === 'attack' && activity.canUse === true && activity.visible !== false && ['mwak', 'rwak'].includes(activity.actionType)
    && activation?.type === 'action' && (activation.value ?? 1) === 1 && !activation.condition
    && !activity.target?.template?.type && !['self', 'ally', 'object', 'space', 'willing'].includes(activity.target?.affects?.type)
    && (!activity.target?.affects?.count || Number(activity.target.affects.count) === 1)
    && !hasEntries(activity.effects) && !hasEntries(activity.consumption?.targets)
    && !activity.uses?.max && !isScripted(activity.item,activity)
    && !(activity.otherActivityId === '' && [...values(activity.item.system.activities)]
      .some(other => other !== activity && other.isOtherActivityCompatible))
    && !activity.isRider && !activity.dependentOrigin && separateCharges(activity)
    && activity.damage?.parts?.length > 0 && !activity.damage.parts.some(p => p.types?.size > 1)
    && typeof activity.getActionType === 'function' && typeof activity.getAttackData === 'function'
    && typeof activity.getDamageConfig === 'function';
}

// Some natural attacks live on a species or class feature. Also accept
// one self-contained monster strike with an explicit numeric reach. Do not
// reinterpret its weapon classification as a monk's unarmed strike.
export function innateStrike(a) {
  const item=a?.item, reach=a?.range;
  if (item?.type!=='feat' || a.requiresConcentration || item.flags?.dae?.macro?.command) return false;
  const kind=a.attack?.type?.classification;
  const monster=kind==='weapon' && item.system.type?.value==='monster' &&
    item.actor?.type==='npc' && !item.actor.hasPlayerOwner && item.system.activities?.size===1 &&
    !a.target?.affects?.special && !a.consumption?.scaling?.allowed && !a.range?.long &&
    !item.flags?.[ATTACK_MODULE]?.combat?.require && !item.flags?.[ATTACK_MODULE]?.combat?.legendary &&
    reach?.value>0 && ['ft','m'].includes(reach.units);
  return (kind==='unarmed' || monster)
    && a.attack.type.value==='melee' && a.actionType==='mwak' && !reach?.special
    && (!reach?.units || reach.units==='self' || reach.value>0 && ['ft','m'].includes(reach.units))
    && !item.flags?.itemacro?.macro?.command && !hasEntries(item.effects)
    && !(a.requiresSpellSlot && a.consumption?.spellSlot) && ordinary(a) && validUnarmedStyle(a);
}

function catalog(actor, all = false, selected) {
  const choices = [];
  for (const item of values(actor.items)) {
    const s = item.system;
    if (!s || s.quantity <= 0) continue;
    if (item.type==='feat') {
      for (const activity of values(s.activities)) if (innateStrike(activity))
        choices.push({item,activity,attackMode:'oneHanded',group:'melee',natural:true,innate:true,
          label:(activity.attack.type.classification==='unarmed'?'徒手 · ':'天生武器 · ')+item.name+
            (s.activities.size>1?' · '+activity.name:''),
          key:[item.id,activity.id,'oneHanded'].join('/')});
      continue;
    }
    if (selected && !selected.has(item.id) && s.type?.value !== 'natural') continue;
    if (shield(item)) {
      if (all || s.equipped) choices.push({ item, shield: true, label: '盾 · ' + item.name, key: 'shield/' + item.id });
      continue;
    }
    const natural = s.type?.value === 'natural';
    if (item.type !== 'weapon' || !natural && (!handheld(item) || !all && !s.equipped)) continue;
    const first = choices.length;
    const modes = (s.attackModes ?? []).filter(m => ['oneHanded','twoHanded','ranged'].includes(m.value));
    for (const activity of values(s.activities)) {
      if (!ordinary(activity)) continue;
      for (const { value: attackMode } of modes) {
        const group = activity.getActionType(attackMode) === 'rwak' ? 'ranged' : 'melee';
        if (activity.validAttackTypes?.size && !activity.validAttackTypes.has(group)) continue;
        const two = attackMode === 'twoHanded' || s.properties?.has('two') && !s.isVersatile;
        const label = (group === 'ranged' ? '远程' : '近战') + (two ? ' · 双手' : modes.length > 1 ? ' · 单手' : '');
        const detail = s.activities.size > 1 && activity.name ? ' · ' + activity.name : '';
        choices.push({ item, activity, attackMode, group, natural, two, label: label + ' · ' + item.name + detail,
          key: [item.id, activity.id, attackMode].join('/') });
      }
    }
    // Special damage, thrown-only weapons and attached activities remain
    // equippable. They never enter the simplified dice or reaction workflow.
    if (choices.length === first && !natural) {
      const group = s.attackType === 'ranged' || ['simpleR','martialR'].includes(s.type?.value) ? 'ranged' : 'melee';
      for (const { value: attackMode } of modes.length ? modes : [{value:s.properties?.has('two')?'twoHanded':'oneHanded'}]) {
        const two = attackMode === 'twoHanded' || s.properties?.has('two') && !s.isVersatile;
        choices.push({ item, group, two, attackMode, manual:true, key:[item.id,'manual',attackMode].join('/'),
          label:'角色卡 · ' + (two ? '双手' : '单手') + ' · ' + item.name });
      }
    }
  }
  return choices;
}

function unpack(list, data) {
  if (!groups.includes(data?.active)) fail('请指定当前武器组');
  const slots = {}, clean = { active: data.active };
  for (const group of groups) {
    const pair = data[group];
    if (!pair || typeof pair.main !== 'string' || typeof pair.off !== 'string') fail('武器组数据不完整');
    const find = key => key ? list.find(w => w.key === key && !w.natural && (w.shield || w.group === group)) : null;
    const main = find(pair.main), off = find(pair.off);
    if (pair.main && !main || pair.off && !off) fail('武器或活动已不可用，请重新配置');
    if (main?.shield || off?.two || off && (main?.two || !main && !off.shield || main?.item === off.item))
      fail('双手占满整组，副手只能使用另一件单手武器或盾牌');
    slots[group] = { main, off };
    clean[group] = { main: pair.main, off: pair.off };
  }
  const now = slots[data.active];
  return { slots, clean, ...now, held: [now.main, now.off].filter(Boolean).map(w => w.item) };
}

function infer(list, items) {
  const data = { active: '', melee: empty(), ranged: empty() };
  for (const item of items) {
    const w = list.find(c => c.item === item);
    if (!w || w.shield) continue;
    data.active ||= w.group;
    const pair = data[w.group];
    if (!pair.main) pair.main = w.key;
    else if (!pair.off && !w.two && !list.find(c => c.key === pair.main).two) pair.off = w.key;
  }
  data.active ||= 'melee';
  const pair = data[data.active];
  if (!pair.off && !list.find(c => c.key === pair.main)?.two)
    pair.off = list.find(w => w.shield && items.includes(w.item))?.key ?? '';
  return data;
}

export function readLoadout(actor, { edit = false } = {}) {
  const saved = stored(actor), items = equipped(actor);
  const selected = saved && !edit ? new Set(groups.flatMap(g => [saved[g]?.main, saved[g]?.off])
    .filter(key => typeof key === 'string').map(key => key.replace(/^shield\//,'').split('/')[0])) : null;
  const list = catalog(actor, edit || !!saved, selected);
  let data = saved ?? infer(list, items);
  let active, conflict = false;
  try { active = unpack(list, data); }
  catch {
    // A missing Item never silently arms its replacement. Keep the other group editable.
    const reset = { active: groups.includes(saved?.active) ? saved.active : 'melee', melee: empty(), ranged: empty() };
    for (const g of groups) {
      try { reset[g] = unpack(list, { ...reset, [g]: saved[g] }).clean[g]; } catch { /* invalid pair */ }
    }
    data = reset;
    active = unpack(list, data);
    conflict = true;
  }
  const { main, off, held } = active;
  conflict ||= items.length !== held.length || items.some(i => !held.includes(i));
  const attacks = list.filter(w => w.natural);
  if (!conflict && main && !main.manual) {
    if (!saved && !off) attacks.unshift(...list.filter(w => w.item === main.item && w.group === main.group));
    else attacks.unshift(main);
    if (off && !off.manual && !off.shield && off.item.system.attackModes?.some(m => m.value === 'offhand'))
      attacks.push({ ...off, key: off.key + '/offhand', attackMode: 'offhand', offhand: true, partner: main,
        label: '副手 · ' + off.item.name });
  }
  return { data: active.clean, list, attacks, conflict, saved: !!saved, ...active };
}

export function freeHand(actor) {
  const gear=readLoadout(actor);
  if (gear.conflict || gear.main?.two) return false;
  return gear.held.length+Number(heldBlade(actor,'shadow-blade'))+Number(heldBlade(actor,'flame-blade'))<2;
}
export const weaponChoices = actor => readLoadout(actor).attacks;

export function loadoutStamp(actor) {
  return JSON.stringify([stored(actor) ?? null, equipped(actor).map(i => i.id).sort()]);
}

export function loadoutChange(actor, data) {
  const next = unpack(catalog(actor, true), data), old = equipped(actor);
  const changes = [...new Set([...old, ...next.held])].filter(item => old.includes(item) !== next.held.includes(item));
  const shields = changes.filter(shield);
  return { ...next, changes, shields, cost: shields.length, removed: old.filter(i => !next.held.includes(i)) };
}

export async function applyLoadout(actor, next, check) {
  check();
  const updates = next.changes.map(item => ({ _id: item.id, 'system.equipped': next.held.includes(item) }));
  if (updates.length) await actor.updateEmbeddedDocuments('Item', updates);
  check();
  const current = equipped(actor);
  if (current.length !== next.held.length || current.some(i => !next.held.includes(i)))
    fail('原生装备变更未完整确认，请核对角色卡');
  await actor.setFlag(ATTACK_MODULE, 'loadout', next.clean);
  check();
  const saved = readLoadout(actor);
  if (saved.conflict || JSON.stringify(saved.data) !== JSON.stringify(next.clean)) fail('装备与武器组不一致，请核对角色卡');
}

// Drop a held weapon, never delete inventory. Keep a shield in place and
// promote an off-hand weapon if the main hand was disarmed.
export function droppableWeapon(actor,preferred) {
  const g=readLoadout(actor);
  if (g.conflict) return;
  return [g.main,g.off].find(w=>w && !w.shield && !w.natural && !w.manual &&
    (!preferred || w.item===preferred) && !isScripted(w.item,w.activity) &&
    w.item.system.equipped && w.item.system.identified!==false && (w.item.system.quantity??1)===1 &&
    !w.item.system.properties?.has('cursed') && !w.item.system.properties?.has('unarmed'))?.item;
}
export async function dropWeapon(actor,check,preferred) {
  check();
  const item=droppableWeapon(actor,preferred);
  if (!item) return false;
  const g=readLoadout(actor), pair={...g.data[g.data.active]};
  if (g.off?.item===item) pair.off='';
  else if (g.off && !g.off.shield) {pair.main=pair.off;pair.off='';}
  else pair.main='';
  const next=loadoutChange(actor,{...g.data,[g.data.active]:pair});
  if (next.changes.length!==1 || next.removed[0]!==item || next.shields.length) return false;
  await applyLoadout(actor,next,check);
  return true;
}

// Called only for player-owned equipment projections. Never query the
// attack getters of another user's items to select a display pose.
export function heldOrder(actor) {
  const data = stored(actor), pair = data?.[data.active];
  if (!pair || typeof pair.main !== 'string' || typeof pair.off !== 'string') return;
  const [main, , mode] = pair.main.split('/'), [off] = pair.off.split('/');
  return { main, off, mode };
}

export function offhandBlock(turn, weapon, rules) {
  if (turn.bonus || turn.record?.bonus) return '本回合附赠动作不可用';
  const main = weapon.partner;
  if (!main || !turn.record?.qualifier || turn.record.qualifier !== main.item.id)
    return '请先用本组主手攻击，再使用副手';
  const enhanced = turn.actor.getFlag?.('dnd5e', 'enhancedDualWielding');
  if (rules === 'legacy' && main.group === 'ranged') return '旧版双持需要两件近战武器';
  if (!main.item.system.properties?.has('lgt') && !(enhanced && rules === 'legacy' && main.group === 'melee'))
    return '双持需要符合轻型武器或对应专长的条件';
  if (!weapon.item.system.properties?.has('lgt') && !(enhanced && weapon.group === 'melee'))
    return '副手武器不符合双持条件';
  return null;
}
