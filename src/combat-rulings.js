import { ATTACK_MODULE as ID } from './combat-traits.js';
import { feet } from './basic-attack-rules.js';

// The elected GM derives the same rules from world settings and the validated
// card. Neither the request nor a flag on an item can approve a ruling.
export const gameRules=ctx=>ctx?.game?.settings?.get?.(ID,'manualCombatRulings')!==true;
export const understands=actor=>{
  const n=actor?.system?.abilities?.int?.value;
  return Number.isInteger(n) && n>=5;
};

// Only explicit game data on a native Region describes water. A texture,
// a token name or a visual water shader cannot establish volume or depth.
export function waterSurface(scene,points,whirlpool=false) {
  const g=scene.grid,scale=feet(g.units);
  if (!(scale>0) || !points.length || !(g.size>0 && g.distance>0)) return;
  const surfaces=new Set();
  for (const r of scene.regions?.values?.()??[]) {
    if (r.flags?.[ID]?.combat?.water!==true || r.shapes?.length!==1) continue;
    const [s]=r.shapes,{bottom,top}=r.elevation??{};
    if (s.type!=='rectangle' || s.hole || s.rotation || ![s.x,s.y,s.width,s.height,bottom,top].every(Number.isFinite) ||
        top<=bottom || whirlpool && (top-bottom)*scale<25) continue;
    const margin=whirlpool?50*g.size/g.distance/scale:0;
    if (points.every(p=>p.x>=s.x+margin && p.x+(p.width??0)*g.size<=s.x+s.width-margin &&
        p.y>=s.y+margin && p.y+(p.height??0)*g.size<=s.y+s.height-margin &&
        (whirlpool?Math.abs(p.elevation-top)<.001:p.elevation>=bottom && p.elevation<top))) surfaces.add(top);
  }
  if (surfaces.size===1) return [...surfaces][0];
}
export const battleOptions={
  'pulse-wave':{push:'推开',pull:'拉近'},
  telekinesis:{hold:'原地束缚',move:'对抗成功后移动'},
  'bestow-curse':{attack:'对施法者的攻击劣势',str:'力量劣势',dex:'敏捷劣势',con:'体质劣势',int:'智力劣势',wis:'感知劣势',cha:'魅力劣势'},
  contagion:{wis:'失明症',str:'腐热症',cha:'烂肉症',int:'脑热症',dex:'癫痫症',con:'恶心症'}
};

export function landingMode(spell) {
  if (!spell?.gameRules || spell.native) return;
  if (['thunder-step','grasping-vine','mordenkainens-faithful-hound'].includes(spell.id)) return 'source';
  if (['vortex-warp','scatter'].includes(spell.id) || spell.id==='telekinesis' && spell.option==='move') return 'targets';
}

// These are the bounded combat branches already implemented by the resolver.
// Unlisted cards, object/terrain prerequisites and unknown scripts stay gated.
const fixed=new Set(`
  green-flame-blade green-flame-bladetce booming-blade booming-bladetce
  nathairs-mischief jims-magic-missile x1-jims-magic-missile warding-wind ice-knife
  x1-melfs-minute-meteors melfs-minute-meteors elemental-bane blight phantasmal-killer
  lightning-lure mind-sliver mind-slivertce power-word-stun tashas-otherworldly-guise-tce
  mental-prison mordenkainens-sword enervation spray-of-cards flaming-sphere
  tashas-caustic-brew-tce vitriolic-sphere lightning-arrows disintegrate acid-arrow
  wall-of-ice witch-bolt finger-of-death true-strike spiritual-weapon
`.trim().split(/\s+/));
const notes={
  'erupting-earth':'在可见完整地面产生碎石困难地形，战斗结束自动清理未编辑的区域。',
  'wall-of-stone':'以合法地面为支撑生成十块临时直墙，专注结束或到期消失，不改写永久地图。',
  'wrath-of-nature':'法术在区域内生成枝叶、根须和投石。本人回合开始攻击区域内敌人，结束时束缚一名地面敌人。',
  sanctuary:'直接施加庇护。单体攻击或有害法术先过感知豁免，失败放弃该次攻击或该目标。范围伤害照常结算。',
  'banishing-smite':'近战或远程武器命中追加 5d10 力场，生命不超过 50 时暂时放逐，结束时返回。',
  banishment:'暂时放逐，结束时返回原位，不区分原属位面。',
  'blinding-smite':'近战武器命中追加 3d8 光耀，体质豁免失败目盲，每回合末重试。',
  'holy-weapon':'每次武器命中追加 2d8 光耀，爆发 4d8 光耀。',
  'magic-stone':'视为自备三枚小石，仅本人徒手投掷。',
  'immovable-object':'固定一件不超过 10 磅的已穿戴衣物或护具，仅施法者可移动，无口令。',
  catapult:'默认投掷身边的普通碎石，使用卡上 60 尺射程、直线单目标与敏捷豁免，不破坏物件。',
  levitate:'仅限中型及以下，自己自动接受，其他目标正常豁免。悬浮期间不能正常步行。',
  'enemies-abound':'恐慌免疫者自动成功，受伤后可复判。随机选敌与借机攻击另计。',
  'grasping-vine':'以敏捷豁免判定，藤蔓只在合法地面生效。',
  'wall-of-water':'使用直墙，穿越的远程武器攻击劣势，火焰伤害减半，不模拟结冰。',
  'compelled-duel':'按施法属性确定难度，攻击他人劣势，回合末检查距离。',
  'investiture-of-stone':'仅对非魔法攻击的钝击、穿刺和挥砍提供抗性，震地限同层。',
  'prismatic-wall':'竖直直墙，重叠生物会失败并消耗费用，穿越时逐层结算。',
  'ashardalons-stride':'加速并免借机攻击，沿移动路径灼烧附近生物，含友军。',
  'globe-of-invulnerability':'默认材料齐备，固定中心，拦截来自外部的低环法术。',
  'watery-sphere':'按平地水球处理，巨型及以上自动成功，其余力量失败束缚。',
  'sickening-radiance':'体质成功无效，失败受 4d10 光耀、临时力竭并显形。',
  'dark-star':'射程 150 尺，半径 40 尺，完全进入区域免疫雷鸣。',
  'swift-quiver':'按本人弓箭附赠双射处理，沿用战斗弹药设置。',
  'cordon-of-arrows':'首次进入和回合末各触发，1d6 穿刺，敏捷成功无伤仍消耗。',
  'guardian-of-faith':'按固定区域处理，敌人每回合首次进入受伤，累计 60 点后消失。',
  telekinesis:'使用生物模式，以施法属性对抗力量，胜出束缚，可选同层移动。',
  'control-wind':'水平强风，逆风移动额外消耗，穿过区域的远程武器攻击劣势。',
  'blade-of-disaster-tce':'按直线路径攻击两次，18 至 20 重击，重击 12d12。',
  'maximilians-earthen-grasp':'按目标脚下的地面效果处理，力量失败受伤并束缚，可用力量检定挣脱。',
  'dust-devil':'建立 5 尺立方，回合末检测 5 尺内目标，不生成召唤棋子。',
  'phantasmal-force':'按伤害型幻象处理，受术者可用动作调查。',
  'wall-of-light':'使用直墙，建立时体质失败目盲，每回合末重试，在墙内结束回合受伤。',
  'storm-of-vengeance':'按开阔战场、落点上方 5000 尺的风暴分轮处理。',
  suggestion:'固定为停止敌对施法者，须能听见且智力至少 5，受害或到期解除。',
  'mass-suggestion':'固定为停止敌对施法者，逐个检查听觉和智力 5 门槛，受害或到期解除。',
  antagonize:'感知失败时尝试一次合法近战反应，无法攻击则下次攻击劣势。',
  'conjure-volley':'按所选伤害类型处理，半径 40 尺，高 20 尺。',
  'jims-glowing-coin':'根据角色施法属性计算豁免难度。',
  'antimagic-field':'只压制本系统支持的战斗施法、持续区域和魔法传送，不删除物品和召唤物。',
  earthquake:'仅处理地面困难地形、专注和倒地，不破坏建筑。',
  'vicious-mockery':'使用 d4 伤害，失聪或处于沉默中无效。',
  'storm-sphere':'建立和回合末进行力量豁免，附赠动作可发动闪电攻击。',
  'investiture-of-flame':'火焰免疫、寒冷抗性，处理火线和附近生物灼烧。',
  'earth-tremor':'按同层地面处理，豁免成功无伤，失败倒地，不改写永久地形。',
  maelstrom:'在 120 尺内产生半径 30 尺、深 5 尺的漩涡。',
  'vortex-warp':'二环 90 尺，每升环增加 30 尺，传送另一名生物。',
  contagion:'命中中毒，回合末累计三次成功痊愈，三次失败发病。',
  'flame-blade':'召出火焰刀，基础 3d6，每升两环增加 1d6。',
  'mordenkainens-faithful-hound':'固定位置，在本人回合开始啮咬 5 尺内的敌人。',
  'chaos-bolt':'远程法术攻击，首两枚 d8 决定伤害类型与跳跃。',
  'incite-greed':'仅影响选中的可见生物，最多 10 人，接近至 5 尺内停止。',
  'ravenous-void':'按地面中心处理，半径 20 尺伤害与束缚，外延 100 尺困难地形并牵引。',
  forcecage:'使用 10 尺封闭箱体，不扣宝石尘。传送离开需魅力豁免。',
  'investiture-of-wind':'飞行速度 60 尺，受到的远程武器攻击劣势。',
  'investiture-of-ice':'寒冷免疫、火焰抗性，处理寒风锥和减速。',
  mislead:'按隐形分支处理，攻击或施法解除隐形，不生成幻象棋子。',
  'arcane-hand':'使用金刚拳，每升环加 2d8，之后可用附赠动作移动再攻。',
  'flesh-to-stone':'按生物类型判断血肉，体质失败束缚，后续累计三次失败石化，三次成功解除。',
  whirlwind:'仅地面旋风，大型及以下敏捷失败后再作力量豁免，失败束缚。',
  'crown-of-madness':'仅影响类人生物，回合末复判，施法者次轮起用主动作维持。',
  'prismatic-spray':'每人独立敏捷豁免并掷 d8 决定颜色，8 时再掷两次。',
  'mind-spike':'失败时仅施法者忽略该目标的隐形修正，不揭示隐藏棋子。',
  'magnify-gravity':'豁免失败速度减半至各自下回合结束。',
  fear:'失败陷入恐慌，限制战斗动作，看不见施法者时回合末复判。',
  dawn:'使用半径 30 尺、高 40 尺光柱，建立和回合结束时豁免。',
  'tensers-transformation':'变身期间不能施法，使用战斗卡的武器与临时生命规则。',
  'flame-arrows':'本人弓弩普通射击命中追加 1d6 火焰，按射击次数消耗。'
};

export function applyRulings(ctx,spell) {
  if (!gameRules(ctx) || spell.item?.type!=='spell') return spell;
  spell.gameRules=true;
  const id=spell.id;
  if (spell.when.terrain==='rubble') spell.gameRule=notes[id];
  if (id==='reverse-gravity' && spell.cardDecision && ctx.canvas?.scene?.flags?.[ID]?.combat?.openSky===true) {
    spell.gameRule='露天场景使用 100 尺高度，默认可作敏捷豁免，明确无锚点时直接上升。';
    delete spell.cardDecision;
  }
  if (spell.cardDecision && (fixed.has(id) || Object.hasOwn(notes,id) || id==='wall-of-thorns')) {
    spell.gameRule=notes[id]??spell.cardDecision;
    delete spell.cardDecision;
  }
  if (spell.legacyConflict && id==='insect-plague') {
    spell.gameRule='按原生活动统一使用 '+(spell.cost.level-1)+'d10 穿刺，体质成功减半。';
    delete spell.legacyConflict;
  }
  if (spell.command) spell.autoCommand=true;
  if (Object.hasOwn(battleOptions,id)) spell.options=battleOptions[id];
  return spell;
}
