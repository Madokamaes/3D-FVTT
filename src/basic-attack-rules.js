import { measureAttackDistance } from './continuous-range.js';

// Use the system's 5 ft = 1.5 m convention. All rules below use feet, whereas
// Levels accepts x/y in canvas pixels and z in the scene's distance units.
export const feet = units => /^(ft|feet|foot|尺|英尺)$/i.test(units) ? 1
  : /^(m|meters?|metres?|米)$/i.test(units) ? 10 / 3 : NaN;
const middle = body => (body.elevation + body.top) / 2;
const epsilon = 1e-7;

export function highGround(height, normalRange) {
  const steps = Math.min(2, Math.floor((Math.abs(height) + epsilon) / 10));
  return { hit: steps ? Math.sign(height) * steps : 0,
    extension: Math.min(Math.max(0, height) / 2, normalRange / 4, 15) };
}

export function attackRange({ activity, attackMode, innate }, source, target, scene) {
  const ranged = ['rwak','rsak'].includes(activity.getActionType(attackMode));
  const weapon = activity.item.system.range;
  const range = innate ? (activity.range?.value>0 && activity.range?.units!=='self' ? activity.range : {value:5,units:'ft'})
    : activity.range?.override ? activity.range : weapon;
  const factor = feet(range?.units), scale = feet(scene.grid.units);
  const normal = (ranged || innate || activity.range?.override ? range?.value : range?.reach) * factor;
  const long = (ranged && range?.long ? range.long * factor : normal);
  // A selected melee mode must not silently switch to thrown or lose its
  // contact tolerance just because the weapon also has the thrown property.
  const measured = measureAttackDistance({ actionType: ranged ? 'rwak' : 'mwak' }, source, target, scene);
  if (!measured || ![0, 1].includes(scene.grid.type) || ![scale, normal, long].every(Number.isFinite)
    || normal <= 0 || long < normal) throw new Error('无法核对这次攻击的距离、射程或单位');
  const { origin, dest } = measured;
  const height = (middle(origin) - middle(dest)) * scale;
  const { hit, extension } = ranged ? highGround(height, normal) : { hit: 0, extension: 0 };
  const distance = measured.distance * scale;
  return { origin, dest, height, distance, ranged, hit, extension, normal: normal + extension, max: long + extension,
    far: distance > normal + extension + epsilon, outside: distance > long + extension + epsilon };
}

// A projected section of the rule body, sampled at four heights and three
// lateral points. Steep attacks need a horizontal section, including directly
// above a flying target. Only authored collision geometry provides cover.
export function attackCover({ origin: a, dest: b }, grid, collision) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const z = a.elevation + (a.top - a.elevation) * .75;
  const pixel = grid.size / grid.distance;
  const steep = Math.abs(z - middle(b)) * pixel > d;
  const ux = d ? -dy / d : 1, uy = d ? dx / d : 0;
  let blocked = 0, clear = 0;
  for (const side of [-.35, 0, .35]) for (const level of [.125, .375, .625, .875]) {
    const point = steep
      ? { x: b.x + side * b.width * pixel, y: b.y + (level - .5) * b.depth * pixel, z: middle(b) }
      : { x: b.x + side * ux * b.width * pixel, y: b.y + side * uy * b.depth * pixel,
          z: b.elevation + level * (b.top - b.elevation) };
    const result = collision({ x: a.x, y: a.y, z }, point);
    if (result == null) throw new Error('三维遮挡检查未就绪');
    if (result !== false) blocked++;
    // Seven clear rays make even half cover impossible.
    if (result === false && ++clear === 7) return 0;
  }
  return blocked === 12 ? Infinity : blocked >= 9 ? 5 : blocked >= 6 ? 2 : 0;
}

export const incapacitated = statuses => ['incapacitated', 'unconscious', 'paralyzed', 'petrified', 'stunned', 'dead']
  .some(id => statuses?.has(id));

export const unseen = status => status?.has('invisible') || status?.has('hiding') || status?.has('hidden');
export function attackConditions(range, source, target, { threatened, ignoreLong, ignoreClose, obscured, heavy, exhausted, feral,
  blindSelf=false, blindTarget=false,
  dodge=target.has('dodging') && !target.has('restrained') && !target.has('grappled') } = {}) {
  const advantage = [], disadvantage = [];
  const close = range.distance <= 5 + epsilon;
  if (range.far && !ignoreLong) disadvantage.push('远距');
  if (range.ranged && threatened && !ignoreClose) disadvantage.push('近身威胁');
  if (heavy) disadvantage.push(heavy);
  if (exhausted) disadvantage.push('力竭');
  for (const [id, label] of [['blinded','目盲'], ['restrained','束缚'], ['prone','倒地'], ['poisoned','中毒']])
    if (source.has(id) && !(id==='blinded' && blindSelf)) disadvantage.push(label);
  if (unseen(source)) advantage.push(source.has('invisible') ? '隐身' : '隐匿');
  if (!feral && unseen(target)) disadvantage.push(target.has('invisible') ? '对方隐身' : '对方隐匿');
  if (obscured) {
    if (!blindTarget) advantage.push('对方看不见你');
    if (!feral && !blindSelf) disadvantage.push('云雾或黑暗遮蔽目标');
  }
  if (target.has('prone')) (close ? advantage : disadvantage).push('对方倒地');
  for (const [id, label] of [['blinded','目盲'], ['restrained','束缚'], ['stunned','震慑'], ['paralyzed','麻痹'],
    ['unconscious','昏迷'], ['petrified','石化']]) if (target.has(id) && !(id==='blinded' && blindTarget)) advantage.push('对方' + label);
  if (dodge && !incapacitated(target) && (blindTarget || !target.has('blinded') && !unseen(source) && !obscured))
    disadvantage.push('对方闪避');
  return { advantage, disadvantage, mode: Number(!!advantage.length) - Number(!!disadvantage.length),
    criticalOnHit: close && (target.has('paralyzed') || target.has('unconscious')) };
}

// Only for the additive formulas supported by the preview and local lab.
// Live resolution always delegates to the system's DamageRoll instead.
export function criticalFormula(text,{multiplier=2,multiplyNumeric,powerfulCritical,bonusDice=0,bonusDamage}={}) {
  const compact=text.replace(/\s/g,'');
  if (!Number.isInteger(multiplier) || multiplier<1 || !Number.isSafeInteger(Number(bonusDice)) ||
      compact.length>240 || !/^[+-]*(?:\d*d\d+|\d+(?:\.\d+)?)(?:[+-]+(?:\d*d\d+|\d+(?:\.\d+)?))*$/i.test(compact))
    throw Error('无法核对暴击公式');
  let flat=0;
  const dice=compact.replace(/(\d*)d(\d+)|\d+(?:\.\d+)?/gi,(term,n,sides,index)=>{
    if (!sides) return multiplyNumeric?String(Number(term)*multiplier):term;
    const count=Number(n||1);
    if (powerfulCritical) flat+=count*Number(sides);
    const total=count*Math.max(1,multiplier-Number(!!powerfulCritical))+(index===0?Number(bonusDice):0);
    return total+'d'+sides;
  });
  return [dice,flat,bonusDamage].filter(Boolean).join('+');
}

// Exact distribution for additive bonuses such as +1d4 or -1d6. No Roll is
// evaluated during hover. Unrecognised formulas leave the estimate unknown.
export function bonusDistribution(formula) {
  const text = formula.replace(/\s/g, '');
  if (text.length > 240) return null;
  const terms = text.match(/[+-]*(?:\d*d\d+|\d+(?:\.\d+)?)/gi) ?? [];
  if (terms.join('') !== text) return null;
  let fixed = 0, weights = [1], cost = 0;
  for (const term of terms) {
    const sign = (term.match(/-/g)?.length ?? 0) % 2 ? -1 : 1;
    const [n, faces] = term.replace(/^[+-]+/, '').split(/d/i);
    if (!faces) { fixed += sign * Number(n); continue; }
    const count = Number(n || 1), sides = Number(faces);
    cost += count * sides;
    if (sides < 1 || count < 1 || cost > 256) return null;
    fixed += count * (sign > 0 ? 1 : -sides);
    for (let i = 0; i < count; i++) {
      const next = Array(weights.length + sides - 1).fill(0);
      // Every sum of independent uniform dice is symmetric. Slide a
      // window over the rising half, avoiding cancellation in the tail.
      let mass=0;
      for (let j=0;j<Math.ceil(next.length/2);j++) {
        mass+=(weights[j]??0)-(weights[j-sides]??0);
        next[j]=next[next.length-1-j]=mass/sides;
      }
      weights = next;
    }
  }
  return Number.isFinite(fixed) ? { fixed, weights } : null;
}

// D20Roll rerolls at most one natural 1, then keeps the high/low die.
// The shared bonus is sampled separately, never once per advantage die.
export function d20Chance(hit,mode,lucky,elvenAccuracy=false) {
  if (hit<=0 || hit>=1) return hit;
  if (mode<0) return hit*hit*(lucky?1.1:1);
  if (!mode) return hit*(lucky?1.05:1);
  const miss=1-hit, count=elvenAccuracy?3:2;
  return 1-miss**count+(lucky?(miss**count-(miss-.05)**count)*hit:0);
}

export function hitChance({ formula, ac, mode, criticalSuccess = 20, halflingLucky, elvenAccuracy }) {
  if (!Number.isFinite(ac) || typeof formula !== 'string') return null;
  const bonus = bonusDistribution(formula);
  if (!bonus) return null;
  let chance = 0;
  bonus.weights.forEach((p, offset) => {
    const needed = Math.max(2, Math.min(20, criticalSuccess, Math.ceil(ac - bonus.fixed - offset)));
    chance += p * d20Chance((21-needed)/20,mode,halflingLucky,elvenAccuracy);
  });
  return chance;
}
