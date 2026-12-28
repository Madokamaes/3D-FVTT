import { fieldRule } from './abilities/field-spells.js';
import { snapArea } from './abilities/multiple-areas.js';
import { saveProfile } from './abilities/save-spells.js';
import { ward } from './abilities/wards.js';
import { ATTACK_MODULE as ID, bodyStamp, collisionTest } from './basic-attack.js';
import { abilities, shapeNames, spellBlock, UnsupportedSpell,readSpell,spatialActivities } from './spell-activity.js';
import { wishActivity,chooseCopy } from './abilities/spell-copy.js';
import { availableSpell, installCastingOptions, optionText } from './class-magic-ui.js';
import { beneficial } from './class-magic.js';
import { spellAim } from './spell-aim.js';
import { commandChoices } from './spell-command.js';
import { landingMode } from './combat-rulings.js';
import { spellGuide } from './spell-display.js';
import { castingGesture, hiddenToken, planSpell, relation, risk, spellIntent } from './spell-targets.js';
import { canSeeToken } from './combat-reach.js';
import { spellBody } from './spell-volume.js';
import { remedies,remedyMenu } from './spell-cleansing.js';
import { previewHeadVisible } from './movement-preview.js';
import { nativeSpell, nativeBlock, useAimedActivity } from './native-spell-aim.js';

const num=n=>Number(n.toFixed(2));
const slotText=c=>c.copy?c.label+' · 消耗 9 环':c.continued?c.label+' · 不再消耗环位':c.selection?c.label+' · '+c.level+' 环免环位'+(c.pool||c.storage?' · 余 '+c.value+' 次':''):
  [c.slot && (c.slot==='pact'?'契约 ':'')+c.level+' 环 · 余 '+c.value,
  c.uses && (c.units>1?'消耗 '+c.units+' 充能，余 '+c.uses:'剩余 '+c.uses+' 次')].filter(Boolean).join(' · ') ||
  (c.base?'随意施法':'无需环位');
function saveText({save,damage,when,attack,missile,heal,enhance,id,recovery,modern,high}) {
  if (id==='enervation' && save) return '敏捷 DC '+save.dc+' · 成功受 2d8，失败后可持续汲取生命';
  if (recovery && id!=='power-word-stun') return (attack?'命中后 · ':'')+'回合结束'+abilities[recovery.ability]+'豁免 DC '+recovery.dc;
  if (recovery) return '生命 ≤ 150 震慑 · 回合末体质 DC '+recovery.dc+(modern?' · 超过时速度为零':' · 超过时无效');
  if (high && id==='power-word-kill') return '生命 ≤ 100 直接死亡，须 GM 确认'+(modern?' · 超过时 12d12 心灵伤害':' · 超过时无效');
  if (attack) return '法术攻击';
  if (missile) return '自动命中 · 可用护盾术';
  if (heal) return heal==='temphp'?'临时生命':'治疗';
  if (enhance) return '持续效果';
  if (!save) return when.travel ? '按移动距离生效' : '无需豁免';
  return abilities[save.ability]+' DC '+save.dc+(damage ? ' · 成功'+({half:'减半',none:'无伤',full:'全伤'}[save.onSave]) : '豁免');
}
function shapeText(s,unit) {
  if (s.kind==='token') return '单体';
  if (s.wall) return '直墙 · 长 '+num(s.size)+unit+' · 高 '+num(s.depth)+unit+' · 厚 '+num(s.width)+unit;
  if (s.vortex) return '漩涡 · 水面半径 '+num(s.size)+unit+' · 深 '+num(s.height)+unit;
  const type=s.ground ? (s.kind==='cylinder'?'地面圆形':'地面方形') : shapeNames[s.kind];
  const size=s.kind==='sphere'||s.kind==='cylinder'?'半径':s.kind==='cube'?'边长':'长度';
  return type+' · '+size+' '+num(s.size)+unit+(s.width?' · 宽 '+num(s.width)+unit:'')
    + (s.height && !s.ground?' · 高 '+num(s.height)+unit:'');
}
const percent=(p,mode)=>p==null || mode==='strict' ? '' : '失败率 '+(mode==='band' ? p>=.7?'高':p>=.4?'中':'低' : num(p*100)+'%');
const stamp=(turn,plan)=>JSON.stringify([spellIntent(turn,plan),plan.spell.wounded,plan.targets.map(t=>[t.save?.mode,t.save?.chance,
  t.attack?.conditions?.mode,t.attack?.chance,t.attack?.formula,t.branch,t.remedy?.effects.map(e=>e.id),t.remedy?.dc])]);
const risksOf=plan=>plan.spell.heal || plan.spell.support || beneficial.has(plan.spell.id)?[]:plan.targets.filter(t=>risk(t)&&!t.bloom&&!t.protected);
const nameOf=(view,id)=>view.snapshot.tokens.find(t=>t.id===id)?.name ?? '人物';

function costs(s) {
  if (s.native) return '确认后由角色卡处理消耗与结算';
  return [s.bonus?'附赠动作':'动作',slotText(s.cost),...optionText(s),s.replace?'将替换专注':s.concentration?'需专注':''].filter(Boolean).join(' · ');
}
function help(s) {
  if (s.continuation) return s.sustain+' · 使用原专注，不重新施法'+(s.projected?' · 剑可直线移动 20 尺':s.tether?' · 请选择原受术者':'');
  if (s.wordsOfCreation) return '创造真言 · Shift＋左键可加选第二人，两人相距至多 10 尺 · 左键施放';
  if (s.gameRules) {
    if (s.id==='thunder-step') return '单人雷霆步 · 确认起点范围后选择落点';
    if (s.id==='scatter') return 'Shift＋左键加选目标 · 确认后逐个指定落点';
    if (s.id==='telekinesis') return '选择束缚或移动 · 力量对抗失败的目标被束缚，移动限同层 30 尺';
    if (s.id==='vortex-warp' || s.id==='grasping-vine') return '先选目标，再点地选择落点';
    if (s.id==='mordenkainens-faithful-hound') return '确认后选择附近空地，回合开始自动啮咬邻近敌人';
    if (s.id==='calm-emotions') return '压制友方魅惑和恐慌，敌方魅力豁免失败则对施法者冷漠';
    if (s.id==='call-lightning') return '初始落点正上方形成雷云，只有标记为暴雨的场景增加 1d10';
    if (s.id==='mass-heal') return '总计 700 点，零生命目标先恢复 1 点，剩余按选定顺序分配';
    if (s.id==='revivify') return '接触死亡不超过一分钟的同伴，时间不明时由 GM 核对';
    if (s.id==='heat-metal') return '按穿戴者装备识别金属，先结算火焰伤害，体质失败时放下可卸下的武器';
    if (s.id==='bestow-curse' || s.id==='contagion') return '选择一种效果，再指向目标';
  }
  if (!s.native && fieldRule(s.id)?.help) return fieldRule(s.id).help;
  if (s.shape.panels) return '鼠标选墙心 · Shift＋滚轮转向 · 橙色箭头为推出方向 · 10 块连续直墙'+(s.cardDecision?'，需要 GM 核对':'');
  if (s.shape.wall) return '鼠标选墙心 · Shift＋滚轮转向 · F 切换'+(s.when.barrier==='force'?'面板排布':'墙长')+
    (s.when.barrier==='fire'?' · 橙线内为回合末灼热面':s.shape.ground?' · 需要连续平地':' · 空格 / X 升降');
  if (s.when?.barrier==='gust') return '鼠标选水平风向 · 随施法者移动 · 附赠动作转向可见敌人';
  if (s.when?.gale) return 'Shift＋滚轮调整水平风向 · 箭头为顺风方向 · 逆风额外消耗移动力';
  if (s.shape.vortex) return '鼠标选水面中心 · 空格 / X 调水面高度 · 仅战斗漩涡'+
    (s.gameRules?'，完整标注的深水区可自动判断':'，需要 GM 核准水域');
  if (s.cardDecision) return '需 GM 核准 · '+s.cardDecision;
  if (s.gameRule && s.id==='sanctuary') return '选择自己或同伴 · '+s.gameRule;
  if (s.protection && ward(s.id)) return (s.shape.self?'仅自己':'选择自己或自愿的同伴')+' · '+ward(s.id).detail;
  if (!s.native && saveProfile(s.id)?.help) return saveProfile(s.id).help;
  if (s.hitSave) return '命中后独立进行'+abilities[s.hitSave.ability]+'豁免 · 失败则中毒至施法者下回合结束';
  if (s.cleansingHeal) return '选择可见同伴或自己 · 同时解除独立目盲与耳聋 · 疾病须由 GM 核对';
  if (s.when.terrain==='rubble') return '选择可见地面 · 向上 20 尺 · Shift＋滚轮旋转 · '+
    (s.gameRules?'碎石地形持续到战斗结束':'GM 确认后保留永久碎石地形');
  if (s.thorn) return '近战法术攻击 · 命中后可拉近大型及更小目标，距离由墙和其他身体限制';
  if (s.toll) return '选择可见生物 · 按目标当前生命自动判断，已损失生命时伤害骰改用 d12';
  if (s.hpPool?.sides===10) return '15 尺锥形 · '+s.hpPool.n+'d10 生命值池 · 按当前生命由低至高，目盲持续至你下一回合结束';
  if (s.hpPool) return '半径 20 尺 · '+s.hpPool.n+'d8 生命值池 · 按当前生命由低至高，包含同伴与自己，受伤或被摇醒后解除';
  if (s.wave) return '周围 30 尺 · 默认仅选可见敌人 · '+(s.heightened?'Ctrl＋':'')+'Shift＋左键增减敌人 · 豁免失败倒地';
  if (!s.native && s.id==='arms-of-hadar') return '自身周围 10 尺，包含友方，排除自己 · 力量豁免失败后至目标下回合不能反应';
  if (!s.native && s.id==='synaptic-static') return '半径 20 尺 · 智力不超过 2 不受影响 · 失败者攻击、检定和体质专注豁免减 1d6';
  if (s.selective) return '默认仅选可见敌人 · '+(s.heightened?'Ctrl＋':'')+'Shift＋左键增减敌人'+
    (s.bloom?'，点一名同伴或自己可自愿使用至多 '+s.bloom.limit+' 枚生命骰':' · 角色周围 5 尺')+
    (s.heightened?' · Shift＋左键指定升阶目标':'');
  if (s.sensory) return (s.count>1?'Shift + 左键增减目标 · ':'')+'任选目盲或耳聋 · 各目标回合末体质复判';
  if (s.command) return (s.count>1?'Shift + 左键增减目标，彼此 30 尺内 · ':'')+
    (s.autoCommand?'智力至少 5，须能听见 · 不死生物免疫 · 位移沿直线遇阻停止，放下只卸武器':
    'GM 核准语言与安全 · 趴下、立定自动限制回合，其余由 GM 执行');
  if (s.boost) return (s.count>1?'Shift + 左键增减目标 · ':'')+s.boost.detail;
  if (s.id==='guidance' || s.id==='resistance') return '受术者选择一次'+(s.id==='guidance'?'属性检定':'豁免')+'加 1d4，用后结束专注';
  if (s.id==='invisibility' && s.support) return (s.count>1?'Shift + 左键增减目标 · ':'')+'目标攻击或施法时，只有该目标的普通隐形结束';
  if (s.cleanse) return remedyMenu(s)?'选择一种状态，再指向自己或同伴':s.id==='remove-curse'?
    '接触解除可确认来源的诅咒，受诅物品请由 GM 处理':'指向自己或同伴，解除一项可确认来源的持续控制法术';
  if (s.heightened && s.shape.kind!=='token') return 'Shift + 左键指定一名升阶目标 · 左键选择法术落点';
  if (s.shots>1) return 'Shift + 左键分出一束 · 左键将余下各束集中施放';
  if (s.id==='mass-cure-wounds') return 'Shift + 左键添加人物 · 左键选定最后一人，治疗其周围 30 尺内的已选目标';
  if (s.sacrifice) return '选择 30 尺内另一名可见同伴 · 自身承受 '+(s.cost.level+1)+'d8 黯蚀伤害，不可减免，治疗所受伤害的两倍';
  if (s.attract) return '选择可见的中心点 · 体质豁免失败者沿直线被拉向中心，悬空可能坠落';
  if (s.id==='acid-splash') return '单击选择一名目标 · Shift 加选第二名，两者之间最多 5 尺';
  if (s.id==='chain-lightning') return 'Shift + 左键添加跳跃目标 · 左键选择首个目标，跳跃距离最多 30 尺';
  if (s.id==='fly' && s.enhance) return (s.count>1?'Shift + 左键增减目标 · ':'')+
    '请先确认触及内同伴自愿 · 飞行 60 尺'+(s.modern?'，可悬停':'')+' · 失去专注后检查落点';
  if (s.id==='death-ward' && s.enhance) return '选择自己或同伴 · 一次死亡防护 · '+s.when.rounds/600+' 小时 · 无需专注';
  if (s.id==='aid' && s.enhance) return 'Shift + 左键增减目标，至多三人 · 当前生命与上限 +'+
    (s.cost.level-1)*5+' · '+s.when.rounds/600+' 小时 · 同名不叠加';
  if (s.resistChoice) return '选择一种能量抗性 · 请确认受术者自愿';
  if (s.enchant) return '选择自己或同伴 · 仅限已装备的'+(s.id==='holy-weapon'?'':'非魔法')+'武器，多件可选时由 GM 指定';
  if (s.shroud) return '选择附加伤害类型 · 命中 10 尺内生物时生效';
  if (s.id==='haste' && s.enhance) return '请先确认同伴自愿 · 单次武器攻击、疾走或撤离 · 结束后虚弱至受术者下一回合结束';
  if (s.id==='mage-armor' && s.protection) return '选择自愿且未着甲的同伴或自己 · 穿甲时结束';
  if (s.id==='protection-from-poison' && s.protection) return '获得毒素抗性并解除一项可确认的中毒 · 复合来源请 GM 核对';
  if (s.when.lightlyObscured) return (s.legacyConflict?'旧卡伤害存在冲突，需 GM 确认 · ':'')+
    '昆虫疫群 · 困难地形和轻度遮蔽 · 视力察觉请 GM 核对';
  if (s.high && s.id==='disintegrate') return '指向可见敌人 · 降至零血后由 GM 核对化灰和物品';
  if (s.high && s.id==='finger-of-death') return '指向可见敌人 · 仅在此术杀死类人生物时，由 GM 核对僵尸起身';
  if (s.count>1) return 'Shift + 左键增减目标 · 左键选最后一人并施放';
  if (s.when.follow) return '光环随身移动 · 默认保护可见友方 · Shift + 左键切换保护';
  if (s.shape.kind==='token') return '指向可见人物';
  if (s.shape.self) return s.shape.directed ? '鼠标定方向 · 空格 / X 调俯仰 · Shift 微调' : '范围跟随施法者';
  return '鼠标自由选点 · Z 换层 · WASD 平移'+(s.shape.ground?'':s.shape.directed?' · 空格 / X 俯仰':' · 空格 / X 升降')+
    (s.shape.kind==='cylinder' && !s.shape.ground?' · F 切换柱顶或柱底':'')+
    (s.shape.directed || s.shape.kind==='cube'?' · Shift＋滚轮转向':'')+' · Q / E 转视角 · Shift 微调';
}
const elementNames={piercing:'穿刺',slashing:'挥砍',bludgeoning:'钝击',fire:'火焰',cold:'寒冷',acid:'强酸',poison:'毒素',lightning:'闪电',thunder:'雷鸣',radiant:'光耀',necrotic:'黯蚀'};
function confirmation(view,plan) {
  const risks=risksOf(plan);
  const notes=[];
  if (risks.length) notes.push('将波及' + risks.length + ' 名己方人物');
  if (!plan.targets.length && !plan.spell.when.zone) notes.push('当前没有可见的受影响目标');
  if (plan.spell.orb) notes.push('七彩球 · '+elementNames[plan.spell.element]+'伤害');
  if (plan.spell.resistChoice) notes.push('仅获得'+elementNames[plan.spell.element]+'抗性，请确认目标自愿');
  if (plan.spell.enchant) notes.push('请确认持有者同意为其当前装备的单件武器附魔'+
    (plan.spell.element?'，附加'+elementNames[plan.spell.element]+'伤害':''));
  if (plan.spell.shroud) notes.push('魂灵环绕 · 10 尺内命中附加'+elementNames[plan.spell.element]+'伤害');
  if (plan.spell.spiritualWeapon) notes.push('沿直线在召唤范围内尽量靠近目标，命中与否都留在落点。后续从战术栏使用附赠动作移动及攻击。');
  if (plan.spell.manual) notes.push('此卡仍含旧脚本或关联效果。三维仅帮助瞄准，原生施法后请与 GM 核对附加效果');
  if (plan.spell.replace) notes.push('开始施法就会结束原有专注，即使新法术被反制');
  if (plan.spell.id==='faerie-fire' && !plan.spell.native)
    notes.push('妖火只为可见生物结算豁免和标记。物品、隐藏人物与微光请由 GM 处理');
  if (plan.spell.when.follow) notes.push('自身及指定的 '+plan.spell.warded.length+' 人不受影响，其他人物在光环内速度减半');
  if (!notes.length) return true;
  return globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'确认施法'},content:'<p>'+notes.join('。')+'。</p><p>'+costs(plan.spell)+'</p>',
    yes:{label:'确认施放'},no:{label:'继续瞄准'},rejectClose:false,
    render:(_,dialog)=>{
      if (!risks.length) return;
      const p=dialog.element?.querySelector('p');
      if (p) p.textContent+='（'+risks.map(e=>nameOf(view,e.token.id)).join('、')+'）';
    }
  });
}

export function installSpellAim(view,{node,current:selection,sync,clear,beforeOpen}) {
  // HUD actions outside combat use native settlement. Never expose it to
  // weapon attacks, NPC automation, reactions or turn-resource writers.
  function castState(state) {
    if (!state || state.turn || state.correcting) return state;
    if (state.ctx.game.combat?.started) return state;
    const {ctx,actor,selected}=state, scene=ctx.canvas.scene, source=ctx.canvas.tokens.get(selected.id);
    if (!source || source.document.parent!==scene || source.document.actor!==actor) return;
    const c=ctx.game.combat;
    return {...state,turn:{exploring:true,source,scene,actor,stamp:['native',view.key,source.id,actor.id,c?.id,c?.round,c?.turn].join('/')}};
  }
  const current=()=>castState(selection());
  function read(ctx,turn,activity) {
    if (!turn.exploring) {
      try {return availableSpell(ctx,turn,activity);}
      catch(e) {
        if (!(e instanceof UnsupportedSpell)) throw e;
        const fallback=nativeSpell(ctx,turn,activity);
        if (!fallback) throw e;
        return fallback;
      }
    }
    const spell=nativeSpell(ctx,turn,activity);
    if (!spell) throw Error('特殊活动请从角色卡使用');
    return spell;
  }
  const block=(ctx,turn,s)=>s.native?nativeBlock(ctx,turn,s):spellBlock(ctx,turn,s);
  const win=view.root.ownerDocument.defaultView;
  const feedback=node('div','fvtt3d-aim-status');
  const tools=node('div','fvtt3d-spell-help'), hint=node('span','');
  function action(text,fn) {
    const el=node('button','',text);
    el.type='button';el.onclick=fn;
    return el;
  }
  const cancel=action('取消',()=>session?.cancel());
  tools.append(hint,cancel);
  view.actionNote.before(tools);
  tools.prepend(feedback);
  tools.hidden=true;
  let session, settling=false, disposed=false, nativePending=false;
  function resolution(s) {
    if (s.manual) return '原生施法 · 附加效果请 GM 核对';
    if (s.native) return '原生角色卡结算';
    const confirm=view.getContext().game.settings.get(ID,'spatialSpells')==='confirm';
    return (s.save?'自动豁免 · ':'')+(confirm && s.damage?'GM 核伤':'战斗结算');
  }
  function prepare(activity,token) {
    const state=current();
    if (!state?.turn || state.turn.source.document!==token || state.actor!==activity.actor ||
      state.actor.items.get(activity.item.id)?.system.activities.get(activity.id)!==activity ||
      state.ctx.game.settings.get(ID,'spatialSpells')==='off' || view.parked || view.closed || view.failed ||
      view.windowControls?.collapsed || view.watchKey || view.snapshot.targetSelectorActive) return;
    // BG3 asks before starting its own target selector. Decline early when
    // this board cannot measure the caster or check three-dimensional cover.
    try {
      collisionTest(state.ctx);
      spellBody(state.turn.source, state.turn.scene.grid);
      if (!state.turn.exploring && wishActivity(state.ctx.game,activity))
        return {copy:true,stamp:state.turn.stamp};
      return {spell:read(state.ctx,state.turn,activity),stamp:state.turn.stamp};
    } catch { return; }
  }
  function route(activity,token,invoke) {
    const prepared=prepare(activity,token);
    if (!prepared) return;
    if (nativePending || settling || session || view.templatePlacement || view.busy || view.endingTurn || view.getContext().attacks.busy || view.targetMode || view.moveMode) {
      globalThis.ui?.notifications?.warn('请先完成当前操作，再选择法术');
      return Promise.resolve(false);
    }
    beforeOpen?.();
    if (prepared.copy) {
      const {ctx,turn}=current();
      settling=true;
      return chooseCopy(turn,activity,spatialActivities(turn.actor),a=>readSpell(ctx,turn,a,'class-wish'),
        s=>spellBlock(ctx,turn,s)).then(choice=>{
        settling=false;
        if (!choice || current()?.turn?.stamp!==prepared.stamp) return false;
        return new Promise(resolve=>{
          if (!start(choice.activity,{resolve,invoke,...prepared,spell:choice.spell})) resolve(false);
        });
      }).catch(error=>{settling=false;view.actionNote.textContent=error.message;return false;});
    }
    return new Promise(resolve=>{
      if (!start(activity,{resolve,invoke,...prepared})) resolve(false);
    });
  }
  function start(activity,external,settled=false) {
    const state=current();
    if (!state?.turn || state.turn.stamp!==external.stamp || session || nativePending || view.templatePlacement || view.busy || view.endingTurn
      || state.ctx.attacks.busy || view.targetMode || view.moveMode) return;
    const {turn,ctx,selected}=state;
    if (settling || disposed || view.closed || view.parked) return;
    const doc=turn.source.document;
    if (view.actions?.isMoving?.(doc)) {
      if (settled) return;
      settling=true;
      view.cameraKeyboard?.clear();
      view.actionNote.textContent='正在确认移动落点…';
      void view.actions.settleMovement(doc).then(()=>{
        settling=false;
        if (!disposed) sync();
        if (disposed || current()?.turn?.source!==turn.source || !start(activity,external,true)) external.resolve(false);
      }).catch(error=>{
        settling=false;
        if (!disposed) { sync();view.actionNote.textContent=error.message; }
        external.resolve(false);
      });
      return true;
    }
    let spell;
    try { spell=external.copy?readSpell(ctx,turn,activity,'class-wish'):settled?read(ctx,turn,activity):external.spell; }
    catch(e) {view.actionNote.textContent=e.message;return;}
    const blocked=block(ctx,turn,spell);
    if (blocked) {view.actionNote.textContent=blocked;return;}
    const aim=spellAim(view,turn,spell), source=bodyStamp(turn.source);
    const guide=spellGuide(view.scene,g=>view.visionMaterials?.bind(g,{currentOnly:true}));
    const casting=castingGesture(view.key,selected.key);
    const title=node('strong','',spell.item.name), extent=node('span','');
    const warning=node('strong','fvtt3d-spell-warning');
    const slots=node('select','');
    const warded=new Set(), element=node('select',''), protectedNames=node('span','fvtt3d-spell-wards');
    if (spell.command || spell.options) {
      element.setAttribute('aria-label',spell.command?'命令术 · 所有目标共用一道命令':'选择法术效果');
      for (const [key,label] of spell.command?commandChoices(spell.autoCommand):Object.entries(spell.options)) {
        const opt=node('option','',label);
        opt.value=key;element.append(opt);
      }
      element.onchange=()=>{draw();view.stage.focus();};
      tools.insertBefore(element,cancel);
    }
    if (spell.sensory || spell.cleanse && remedyMenu(spell)) {
      element.setAttribute('aria-label',spell.sensory?'选择施加目盲或耳聋':'选择复原术解除的状态');
      for (const [key,[label]] of remedyMenu(spell)??remedies) {
        if (spell.sensory && !['blinded','deafened'].includes(key)) continue;
        const opt=node('option','',label);
        opt.value=key;element.append(opt);
      }
      element.onchange=()=>{draw();view.stage.focus();};
      tools.insertBefore(element,cancel);
    }
    if (spell.thorn) {
      element.setAttribute('aria-label','荆棘之鞭命中后拉近距离');
      for (const ft of [0,5,10]) {
        const opt=node('option','',ft?'拉近至多 '+ft+' 尺':'不拉近');
        opt.value=String(ft);element.append(opt);
      }
      element.onchange=()=>{draw();view.stage.focus();};
      tools.insertBefore(element,cancel);
    }
    if (spell.when.follow || spell.orb || spell.resistChoice || spell.wave || spell.hitElement || spell.weaponDie) {
      element.setAttribute('aria-label',spell.hitElement?'命中后附加伤害类型':spell.wave?'湮灭波附加伤害类型':spell.resistChoice?'防护能量伤害的抗性类型':spell.orb?'七彩球伤害类型':'灵体卫士伤害类型');
      if (spell.weaponDie) element.setAttribute('aria-label','非魔法武器或弹药的伤害类型');
      if (!spell.wave && spell.elements.length>1) element.append(node('option','',spell.resistChoice?'选择抗性类型':'选择伤害类型'));
      for (const type of spell.elements) {
        const opt=node('option','',elementNames[type]);
        opt.value=type;element.append(opt);
      }
      if (spell.when.follow) for (const t of view.snapshot.tokens) {
        const token=ctx.canvas.tokens.get(t.id);
        if (canSeeToken(token) && !hiddenToken(token) && relation(turn.source,token)==='友方') warded.add(t.id);
      }
      element.onchange=()=>{draw();view.stage.focus();};
      tools.insertBefore(element,cancel);
    }
    slots.setAttribute('aria-label','此次施法使用的法术位');
    for (const cost of spell.cost.slots) {
      const opt=node('option','',slotText(cost));
      opt.value=cost.selection??cost.slot; slots.append(opt);
    }
    slots.value=spell.cost.selection??spell.cost.slot;
    slots.hidden=spell.cost.slots.length<2;
    const centers=[];
    const undo=spell.centers && action('撤销落点',()=>{centers.pop();schedule();view.stage.focus();});
    if (undo) tools.insertBefore(undo,cancel);
    const options=installCastingOptions(view,{node,tools,cancel,turn,activity,initial:spell,redraw:schedule,change:rebuild});
    function rebuild() {
      if (confirming) return;
      try {spell=options.read(view.getContext(),turn,slots.value);centers.length=0;options.reset();draw();}
      catch(e){slots.value=spell.cost.selection??spell.cost.slot;shown=null;warning.textContent=e.message;view.actionNote.textContent=e.message;}
      view.stage.focus();
    }
    slots.onchange=rebuild;
    let frame, shown, confirming=false, submitting=false, ended=false, nextPoint,landing;

    function active() {
      const now=current();
      return !disposed && !ended && !view.closed && !view.parked && !view.watchKey && !view.failed && !view.windowControls?.collapsed &&
        now?.turn?.stamp===turn.stamp && now.turn.source===turn.source && now.turn.actor===turn.actor
        && bodyStamp(turn.source)===source && now.turn.actor.items.get(spell.item.id)?.system.activities.get(activity.id)===activity
        && !view.snapshot.targetSelectorActive && view.key===casting.sceneKey && !view.endingTurn && !now.ctx.game.paused
        && now.ctx.game.settings.get(ID,'spatialSpells')!=='off';
    }
    function compute(fresh=false) {
      const {turn:live,ctx:now}=current();
      const a=aim.current;
      if (!a) throw Error(spell.shape.kind==='token' ? '请指向可见人物' :
        aim.verticalLock && !spell.shape.directed ? '落点在棋盘外，请移动鼠标或调整高度' : '将鼠标移到目标位置');
      const f=view.snapshot.coordinateFrame;
      if (spell.centers) {
        if (spell.centers.join) snapArea(a,centers,spell.shape,live.scene.grid);
        a.centers=centers.map(p=>({...p}));
        if (centers.some(p=>!previewHeadVisible(view.snapshot,[(p.x-f.sceneX)/f.size,(p.y-f.sceneY)/f.size])))
          throw Error('已选落点移出可见区域，请撤销后重选');
      }
      if (!spell.shape.self && spell.shape.kind!=='token' &&
        !previewHeadVisible(view.snapshot,[(a.x-f.sceneX)/f.size,(a.y-f.sceneY)/f.size])) throw Error('起点超出当前可见范围');
      const data=fresh ? spell.native ? nativeSpell(now,live,activity) : options.read(now,live,spell.cost.selection??spell.cost.slot) : spell;
      if (!data) throw Error('施法条件已变化');
      options.adjust(a,data);
      if (data.orb || data.resistChoice || data.wave || data.hitElement || data.weaponDie) a.element=element.value;
      if (data.thorn) a.pull=Number(element.value);
      if (data.cleanse && remedyMenu(data)) a.remedy=element.value;
      if (data.sensory) a.sense=element.value;
      if (data.command) a.command=element.value;
      if (data.options) a.option=element.value;
      if (data.when.follow) Object.assign(a,{warded:[...warded],element:element.value});
      const reason=block(now,live,data);
      if (reason || now.attacks.busy) throw Error(reason || '等待上一项操作完成');
      const plan=planSpell(now,live,data,a,{visible:new Set(view.snapshot.tokens.map(t=>t.id)),floor:p=>view.spellFloor(p)});
      options.protect(plan);
      if (data.when.follow) plan.wards=[...warded].map(id=>spellBody(now.canvas.tokens.get(id),live.scene.grid));
      return plan;
    }
    let lastDraw=-Infinity;
    function draw(now) {
      frame=null;
      if (Number.isFinite(now) && now-lastDraw<38) return schedule();
      lastDraw=now ?? -Infinity;
      if (ended || confirming) return;
      if (!active()) return finish('施法者、权限或回合发生变化，已取消瞄准');
      shown=null;
      options.refresh(spell);
      if (undo) {
        undo.disabled=!centers.length;
        undo.textContent='撤销落点 '+centers.length+' / '+spell.centers.limit;
      }
      hint.textContent=help(spell)+(spell.shots>1||spell.count>1?'':' · 左键施放')+' · 右键或 Esc 取消';
      const f=view.snapshot.coordinateFrame;
      const unit=feetLabel(f.units);
      title.title=resolution(spell)+' · '+shapeText(spell.shape,unit)+' · '+saveText(spell)+' · '+costs(spell);
      extent.textContent=warning.textContent=warning.title='';
      protectedNames.textContent='';
      try {
        if (nextPoint) {const p=nextPoint;nextPoint=null;aim.follow(p);}
        const plan=compute(), {shape}=spell;
        const remedy=plan.targets[0]?.remedy;
        if (spell.selective) protectedNames.textContent=(plan.pick?.length?'受伤目标 · '+plan.pick.map(id=>nameOf(view,id)).join('、'):'')+
          (plan.bloom?' · 生命骰邀请 '+nameOf(view,plan.bloom):'');
        if (remedy) protectedNames.textContent='解除'+remedy.label+(remedy.dc?' · 属性检定 DC '+remedy.dc:'');
        if (spell.when.follow) protectedNames.textContent='不受影响 · 自身'+[...warded].map(id=>'、'+nameOf(view,id)).join('');
        const floor=view.spellFloor(plan.point);
        guide.draw(plan,f,[floor, f.baseElevation]);
        const height=plan.point.elevation;
        extent.textContent=[!shape.self && '距离 '+num(plan.distance)+' / '+num(shape.range)+unit,
          shape.wall && shapeText(plan.spell.shape,unit),
          '高程 '+num(height)+unit, Number.isFinite(floor) && '离地 '+num(height-floor)+unit,
          shape.vortex && '水面定位 · 涡底 '+num(height-shape.height)+unit,
          shape.kind==='cylinder' && !shape.directed && !shape.ground && !shape.vortex && (aim.top?'柱顶定位':'柱底定位')+' · 柱顶 '+num(height+shape.height)+unit,
          spell.when.travel && '在区域内地面每移动 5 尺结算一次',
          shape.directed && '俯仰 '+num(plan.point.pitch)+'°',
          aim.verticalLock ? (shape.directed?'已锁定俯仰':'已锁定高度')+' · Z 恢复自动'
            : aim.locked && '已微调'].filter(Boolean).join(' · ');
        const risks=risksOf(plan);
        warning.textContent=plan.reason || (risks.length ? '友伤风险 · '+risks.map(t=>nameOf(view,t.token.id)).join('、')
          : spell.when.obscures ? '持续遮蔽区域' : '可见范围内覆盖 '+plan.targets.length+' 人');
        warning.dataset.danger=String(!!plan.reason || !!risks.length);
        warning.title=plan.entries.slice(0,12).map(entry=>{
          const s=entry.save;
          return [entry.side,nameOf(view,entry.token.id),entry.reason || (entry.bloom?'自愿使用生命骰':'') || [
            entry.heightened && '升阶',entry.protected?'已保护':percent(s?.chance,plan.privacy),s?.cover && '掩护 +'+s.cover,
            spell.shots && entry.rays+' 段',percent(entry.attack?.chance,plan.privacy).replace('失败率','命中率'),
            s?.mode && (s.mode>0?'优势':'劣势'),s?.evasion && '闪避'].filter(Boolean).join(' · ')].join(' ');
        }).join('\n');
        if (!plan.reason) shown={plan,stamp:stamp(current().turn,plan)};
      } catch(e) {
        guide.hide();warning.dataset.danger='true';warning.textContent=e.message;
        if (aim.verticalLock) extent.textContent=(spell.shape.directed?'已锁定俯仰 ':'已锁定高程 ')+
          num(aim.verticalValue)+(spell.shape.directed?'°':unit)+' · Z 恢复自动';
      }
    }
    function schedule() {
      if (!frame && !ended && !confirming) frame=win.requestAnimationFrame(draw);
    }
    function finish(text,release=false,result=false) {
      if (ended) return;
      ended=true;
      landing?.cancel();
      if (frame) win.cancelAnimationFrame(frame);
      guide.dispose();
      if (release) view.finishCasting?.(casting);
      else view.cancelCasting?.(casting);
      if (view.templatePlacement===session) view.templatePlacement=null;
      if (submitting) view.busy=false;
      session=null;tools.hidden=true;
      external.resolve(result);
      feedback.replaceChildren();slots.remove();element.remove();undo?.remove();options.dispose();
      view.stage.classList.remove('placing-template');
      view.cameraKeyboard?.clear();view.tap?.cancel();view.rightTap?.cancel();
      if (!disposed && !view.closed) {
        view.refreshSelection();sync();
        view.actionNote.textContent=text;
      }
    }
    // Freeze the original target preview while the caster points at each
    // destination. The GM repeats all range, sight and occupancy checks.
    async function chooseLandings(plan) {
      const mode=landingMode(plan.spell);
      if (!mode) return;
      const tokens=mode==='source'?[turn.source]:plan.targets.map(e=>e.token);
      const result=[];
      guide.hide();
      for (const token of tokens) {
        const doc=token.document,frame=view.snapshot.coordinateFrame;
        hint.textContent='选择落点 '+(result.length+1)+' / '+tokens.length+' · '+nameOf(view,token.id)+' · 左键确认 · 右键或 Esc 取消';
        extent.textContent=warning.textContent='';
        const pick=p=>{
          if (!p || !active()) return;
          const q=view.teleportPoint(p,view.getContext(),{token:doc,elevation:doc.elevation,planeOnly:false});
          if (!q || ![q.x,q.y,q.elevation].every(Number.isFinite) ||
              !previewHeadVisible(view.snapshot,[(q.x-frame.sceneX)/frame.size,(q.y-frame.sceneY)/frame.size])) {
            view.clearTeleportPreview?.();warning.textContent='请指向可见地面';return;
          }
          warning.textContent='提交后核对距离、视线与占位';
          view.showTeleportPreview?.(q,{valid:true,token:doc,centered:true});
          return {token:token.id,x:q.x,y:q.y,elevation:q.elevation};
        };
        const point=await new Promise(resolve=>{
          landing={move:pick,click:p=>{const q=pick(p);if (q) resolve(q);},cancel:()=>resolve(null)};
        });
        landing=null;
        view.clearTeleportPreview?.();
        if (!point || ended) return;
        result.push(point);
      }
      return result;
    }
    async function submit(p) {
      if (landing) return landing.click(p);
      if (ended || confirming || !active()) return;
      if (spell.centers && p?.shiftKey && (!spell.heightened || p.ctrlKey)) {
        if (frame) {win.cancelAnimationFrame(frame);draw();}
        if (shown && centers.length<spell.centers.limit-1) {centers.push({...shown.plan.point});schedule();}
        return;
      }
      if (options.select(p,spell)) return;
      if (spell.when.follow && p?.shiftKey) {
        const key=view.pickToken(p,{bodyOnly:true}), t=view.snapshot.tokens.find(t=>t.key===key);
        const token=t && view.getContext().canvas.tokens.get(t.id);
        if (canSeeToken(token) && !hiddenToken(token) && token!==turn.source) {
          if (!warded.delete(t.id)) warded.add(t.id);
          schedule();
        }
        return;
      }
      if (frame) {win.cancelAnimationFrame(frame);draw();}
      if (!shown) return;
      if (shown.plan.incomplete) {warning.textContent='流星爆需要四个不同落点，请先用 Shift＋左键选定前三处';return;}
      confirming=true;slots.disabled=element.disabled=true;options.block(true);
      try {
        const before=shown;
        if (!await confirmation(view,before.plan) || ended) return;
        const landings=await chooseLandings(before.plan);
        if (ended || landingMode(before.plan.spell) && !landings) return;
        await view.actions.settleMovement(turn.source.document);
        if (!active()) return finish('施法者已变化，已取消施放');
        const now=compute(true), live=current().turn;
        if (now.reason || stamp(live,now)!==before.stamp) {
          spell=now.spell;
          view.actionNote.textContent='目标或资源已变化，请查看新预览后再次确认';
          return;
        }
        if (spell.native) {
          // Close the local preview before opening the native usage dialog.
          // The exact native use owns its animation, templates and payment.
          const {invoke}=external;
          nativePending=true;
          const pending=Promise.resolve().then(()=>useAimedActivity(view,live,now,invoke)).catch(e=>{
            globalThis.ui?.notifications?.warn(e.message);
            return false;
          });
          finish('已确认瞄准，等待原生施法',false,pending);
          try {
            const result=await pending;
            if (!view.closed && !view.templatePlacement) {
              view.actionNote.textContent=!result?'原生施法已取消或未完成，请查看系统提示'
                : spell.manual?'已交由原生流程处理，旧卡的关联效果请 GM 核对'
                : spell.damage && !spell.heal?'已交由原生流程处理，请在聊天卡核对豁免和伤害':'已交由原生流程处理';
            }
          } finally {nativePending=false;if (!disposed && !view.closed) sync();}
          return;
        }
        const intent={...spellIntent(live,now),gesture:casting.id,...(landings?{landings}:{})};
        session.release={gesture:casting.id,item:spell.item.id,activity:activity.id,point:now.point,shape:now.spell.shape,
          transmute:now.spell.transmute?.to,element:now.spell.orb?now.spell.element:undefined,
          target:intent.aim.target,targets:intent.aim.split};
        submitting=view.busy=true;
        view.actionNote.textContent='正在核对目标、结算反制与豁免…';
        tools.hidden=true;guide.hide();
        const clearCastTargets=view.getContext().targetPolicy?.trackTargets?.(now.targets.map(e=>e.token));
        const result=await view.getContext().attacks.submit(intent);
        clearCastTargets?.();
        finish(result,!result.includes('被反制'),true);
      } catch(e) {finish(e.message);}
      finally {
        confirming=false;slots.disabled=element.disabled=false;options.block(false);
        if (!ended) {view.stage.focus();schedule();}
      }
    }
    session={isSpatialCast:true,confirm:submit,lock:p=>{if (!confirming) aim.lock(p);},
      move:p=>{if (landing) landing.move(p);else if (!confirming) {nextPoint=p;schedule();}},
      rotate:event=>{if (!confirming && aim.rotate(event.deltaY)) {schedule();return true;}},
      key:event=>{
        if (confirming) return true;
        if (nextPoint) {const p=nextPoint;nextPoint=null;aim.follow(p);}
        if (!aim.key(event)) return false;
        schedule();return true;
      },cancel:()=>finish(submitting?'已收起瞄准，已提交的施法请查看战斗记录':'已取消瞄准，未消耗资源'),
      refresh:()=>{if (!submitting && !active()) finish('施法条件已变化，已取消瞄准');else schedule();}};
    clear();
    view.pauseInteractions?.();view.cameraKeyboard?.clear();
    view.templatePlacement=session;
    view.beginCasting?.(casting);
    tools.insertBefore(slots,cancel);
    hint.textContent=help(spell)+' · 左键施放 · 右键或 Esc 取消';
    tools.hidden=false;
    feedback.replaceChildren(title,extent,warning,...(spell.when.follow || spell.cleanse || spell.cleansingHeal || spell.selective?[protectedNames]:[]));
    view.actionNote.textContent='';
    view.stage.classList.add('placing-template');
    view.refreshSelection();sync();view.stage.focus();draw();
    return true;
  }
  function feetLabel(units) {return /^(ft|feet|foot|尺|英尺)$/i.test(units)?' 尺':' 米';}
  return {
    route, canAim:(activity,token)=>!!prepare(activity,token),
    refresh:()=>session?.refresh(),
    dispose(){disposed=true;session?.cancel();tools.remove();}
  };
}
