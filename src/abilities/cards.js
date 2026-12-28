import { fieldRule, fieldActivity } from './field-spells.js';
import { temporarySpell,tempActivity } from './temporary-hp.js';
import { followup, followupActivity } from './followups.js';
import { linkedAttack, linkedActivity } from './linked-attacks.js';
import { ward } from './wards.js';
import { saveProfile } from './save-spells.js';
import { legacyCard } from '../spell-card-rules.js';
import { normalizedActivity } from '../combat-profile.js';
import { deathWardActivity } from '../death-ward.js';
import { aidActivity } from '../class-aid.js';
import { hasteActivity } from '../class-haste.js';
import { radiantActivity, radiantSpells } from '../class-radiance.js';
import { smiteActivity, smiteSpells } from '../class-smite-cards.js';
import { enchantments, enchantActivity } from '../class-weapon-enchant-card.js';
import { shroudId, shroudActivity } from '../class-spirit-shroud-card.js';
import { spiritualId, spiritualActivity } from '../class-spiritual-weapon-card.js';
import { bladeActivity, bladeCantrips } from '../blade-card.js';
import { armamentActivity, armaments } from './armaments.js';
import { teamActivity } from '../class-heroism.js';
import { dieBoon, dieBoonActivity } from '../class-die-boons.js';
import { enhanceActivity } from '../class-enhance-ability.js';
import { commandActivity } from '../spell-command.js';
import { poolActivity } from '../spell-sleep.js';
import { zoneActivity, zoneCard } from './controlled-zones.js';
import { guardiansAlias, guardiansActivity } from './guardians-card.js';
import { specialCantrip,cantripActivity } from './class-cantrips.js';

// Adapter and failure reason are paired. A rejected specialized card must
// never fall through to a permissive generic reader. Delay access to sets
// until the native class/spell modules have finished initialization.
const specific = [
  [specialCantrip,cantripActivity,'请核对精魂诗人引导低语或坟墓牧师生死之环、法术原卡和活动费用'],
  [id=>id===guardiansAlias,guardiansActivity,'需核对旧版灵体卫士的主卡、光环和停用脚本'],
  [fieldRule,fieldActivity,'请核对法术的版本、主副活动、目标、触发器和费用'],
  [zoneCard,zoneActivity,'需要核对 2014 版区域法术的主活动、形状、伤害与旧效果'],
  [temporarySpell,tempActivity,'临时生命的原生来源、持续时间或反伤条件不符'],
  [followup,followupActivity,'请核对持续攻击的旧版主副活动与费用'],
  [linkedAttack,linkedActivity,'请核对法术攻击与命中豁免的关联活动'],
  [ward,legacyCard,'请核对旧版防护的来源、受术者、持续时间和旧效果'],
  [id=>saveProfile(id),legacyCard,'请核对 2014 版豁免法术的来源、范围、骰式和旧效果'],
  [id=>id==='death-ward',deathWardActivity,'死亡防护的旧脚本、消耗或持续时间需要核对'],
  [id=>id==='aid',aidActivity,'援助术需要核对旧版法术、关联治疗、上限和持续时间'],
  [id=>id==='haste',hasteActivity,'加速术需核对 2014 版的目标、速度、护甲和专注'],
  [id=>id==='command',commandActivity,'命令术需核对 2014 版感知豁免与五个命令'],
  [id=>id==='enhance-ability',enhanceActivity,'强化属性需核对 2014 版六个活动及原始效果'],
  [id=>radiantSpells.has(id),radiantActivity],
  [id=>smiteSpells.has(id),smiteActivity],
  [id=>bladeCantrips.has(id) || id==='shadow-blade',bladeActivity,'请核对旧版武器法术的版本、动作、骰式和触发条件'],
  [id=>armaments.has(id),armamentActivity,'请核对旧版武器法术的版本、活动和附加效果'],
  [id=>enchantments.has(id),enchantActivity,'请核对 2014 版武器附魔的活动、效果及费用'],
  [id=>id===shroudId,shroudActivity,'请核对魂灵环绕的版本、三项元素效果及专注'],
  [id=>id===spiritualId,spiritualActivity,'请核对灵体武器的 2014 版来源、模板、攻击和升环'],
  [(_,team)=>team,teamActivity,'需要核对旧版支援法术的目标、后续效果和专注'],
  [id=>dieBoon(id),dieBoonActivity,'一次性加骰需核对 2014 版单人接触、专注和旧效果'],
  [id=>id==='sleep'||id==='color-spray',poolActivity,'需核对 2014 版生命值骰、旧状态和范围']
];
export function adaptCard(id,team,ctx,original,reject) {
  const [,read,reason]=specific.find(([matches])=>matches(id,team)) ?? [null,normalizedActivity];
  const activity=read(ctx,original);
  if (!activity) reject(reason??'需要核对旧版自身武器强化的触发条件、附伤、时长与专注');
  return activity;
}
