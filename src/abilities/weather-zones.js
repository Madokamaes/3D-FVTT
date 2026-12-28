import { matchEffect } from './authored-activity.js';

const zone=(zoneCard,when,extra={})=>({zoneCard,timing:{zone:true,...when},...extra});
export const weatherProfiles={
  'antimagic-field':zone({level:8,range:'self',school:'abj',kind:'sphere',size:10,missingUnits:true,utility:true,hours:1,
    decision:'仅限独立战斗施法、法术目标、受支持的持续区域和魔法传送。范围内现存增益、魔法物品、召唤物、神器和神力例外须 GM 核对，本流程不会改写角色卡或删除召唤物。'},
    {antimagic:true,occupancy:true},{statuses:['antimagic'],sustainOccupants:true}),
  'watery-sphere':zone({level:4,book:'XGE',range:90,school:'con',kind:'sphere',size:5,save:'str',none:true,
    effect:'462de5a2',noHook:true,
    decision:'仅平地水球。力量失败束缚、回合末重试，巨型及更大自动成功。向敌人移动时仅支持平坦路径。水下呼吸、任意空地和灭火请 GM 处理。'},
    {capture:true,water:true,surface:true,birth:true,enter:true,repeat:true,occupancy:true},
    {visiblePoint:true,movable:true,statuses:['restrained'],move:{title:'碧水法球 · 推进',limit:30,capture:true}}),
  whirlwind:zone({primary:'1D2ts83LW3M4pdDe',level:7,book:'XGE',range:120,kind:'radius',size:10,height:30,
    noSomatic:true,save:'dex',dice:[10,6,'bludgeoning'],whirl:true,
    decision:'仅地面旋风。敏捷失败的大型及更小生物再作力量豁免，失败束缚。受困者回合开始上升 5 尺。碰撞、投掷受阻和卷走物件请 GM 核对。'},
    {capture:true,funnel:true,birth:true,enter:true,surface:true,occupancy:true,lift:true},
    {movable:true,escape:true,move:{title:'旋风术 · 推进',limit:30,capture:true}}),
  'reverse-gravity':zone({level:7,range:100,school:'trs',kind:'cylinder',size:50,height:100,save:'dex',none:true,
    decision:'只支持可确认的露天场地。按正文改为高 100 尺。请在施放前核对没有锚固生物或天花板。GM 指定能抓住固定物者作敏捷豁免。物件与撞顶伤害请手动处理。'},
    {reverse:true,birth:true,surface:true,occupancy:true},{statuses:['suspended']}),
  'transmute-rock':zone({level:5,range:120,school:'trs',book:'XGE',kind:'cube',size:40,noFocus:true,instant:true,
    save:'dex',dice:[4,8,'bludgeoning'],
    decision:'仅石化泥的岩顶坍落分支。请确认上方非魔法岩顶可见、在射程内，40 尺立方覆盖下方实际落泥区。永久地形、积泥和其他分支请 GM 处理。'},
    {zone:false,initial:true,surface:true},{visiblePoint:true,depth:'size'}),
  'nathairs-mischief':zone({level:2,range:60,school:'ill',book:'FTD',kind:'line',normalized:'cube',size:20,width:20,
    noVocal:true,sized:true,utility:true,save:'wis',none:true,
    decision:'仅平地。旧卡射线按 20 尺立方处理。建立和施法者回合开始掷 d4，轮换魅惑、目盲、痴笑或困难地形，掷骰前可移动至多 10 尺。'},
    {cycle:true,mischief:true,surface:true},{visiblePoint:true,movable:true,depth:'size'}),
  'wrath-of-nature':zone({level:5,range:120,school:'evo',book:'XGE',kind:'cube',size:60,noMaterial:true,
    selfRange:true,utility:true,save:'str',none:true,dice:[4,6,'slashing'],
    decision:'旧卡射程误填自身。使用 120 尺内 60 尺立方。树枝攻击与根须束缚由 GM 核对自然环境并选择目标。投石前请确认区域中心有松散石块。草丛地形由 GM 处理。'},
    {cycle:true,roots:true,surface:true},{visiblePoint:true,depth:'size',escape:true}),
  'storm-of-vengeance':zone({level:9,range:5000,school:'con',kind:'radius',size:360,height:5000,noMaterial:true,
    sightRange:true,other:['dnd5eactivity300'],save:'con',none:true,dice:[2,6,'thunder'],
    decision:'仅开阔地面。所选点为风暴正下方，向上覆盖 5000 尺。雷鸣、酸雨、闪电、冰雹和寒雨依施法者回合结算。GM 核对实际云底、物体、风力驱雾和屋顶。'},
    {initial:true,cycle:true,storm:true,surface:true},{visiblePoint:true,statuses:['deafened'],effectRounds:50}),
  'storm-sphere':zone({primary:'bsxBqmB55koA2xB3',level:4,book:'XGE',school:'evo',range:150,kind:'sphere',size:20,
    decision:'按旧版暴风法球处理。建立时与目标回合末力量失败受钝击伤害。附赠动作可从球心对 60 尺内敌人作闪电攻击。周围听觉察觉劣势请 GM 处理。'},
    {initial:true,end:true,terrain:'sphere'},{shot:true}),
  pyrotechnics:zone({level:2,range:60,school:'trs',book:'XGE',kind:'cube',rawSize:5,normalized:'sphere',size:10,
    noMaterial:true,noFocus:true,instant:true,pyro:true,alternate:'aSExmM6HYxn2VZ96',save:'con',none:true,
    decision:'请确认落点有 5 尺立方以内、可见的非魔法火焰并将其熄灭。烟火使 10 尺内生物豁免，浓烟在 20 尺内重度遮蔽。'},
    {rounds:10,obscures:true,spreads:true},{visiblePoint:true,noFocus:true}),
  'dust-devil':zone({level:2,range:60,school:'con',book:'XGE',kind:'cube',size:5,dust:true,save:'str',
    dice:[1,8,'bludgeoning',1],
    decision:'仅建立 5 尺立方尘卷风，不生成召唤演员。回合末 5 尺内受力量豁免，每升环加 1d8。地表扬起的尘雾由 GM 处理。'},
    {end:true,dust:true,surface:true},{visiblePoint:true,movable:true,
      move:{title:'尘卷风 · 移近敌人',limit:30,dust:true,bonus:true}}),
  'warding-wind':zone({level:2,range:'self',school:'evo',book:'XGE',kind:'radius',size:10,utility:true,
    noMaterial:true,noSomatic:true,instant:true,minutes:10,
    decision:'旧卡持续时间误填瞬间。按 10 分钟专注，10 尺半径跟随、耳聋、其他生物困难地形、穿出或穿入的远程武器攻击劣势。'},
    {wind:true,occupancy:true},{sustainOccupants:true,statuses:['deafened']}),
  'wall-of-water':zone({level:3,range:60,school:'evo',book:'XGE',kind:'wall',size:30,width:1,height:10,
    minutes:10,utility:true,decision:'仅直墙。困难地形，进入水墙的远程武器攻击劣势，穿过水墙的火焰伤害减半。冷冻后的墙段、破坏与水流由 GM 核对。'},
    {barrier:'water',surface:true,terrain:'liquid'},{visiblePoint:true}),
  'control-wind':zone({level:5,range:300,school:'trs',book:'XGE',kind:'cube',size:100,utility:true,noMaterial:true,
    hours:1,decision:'仅操控气流的水平强风分支。Shift 加滚轮选择风向，逆风每尺额外消耗 1 尺，穿过区域的远程武器攻击劣势。改换模式请 GM 处理。'},
    {gale:true},{visiblePoint:true}),
  earthquake:zone({level:8,range:500,school:'evo',kind:'radius',size:100,height:.1,save:'dex',none:true,
    decision:'请选择连续同高的可见地面。自动处理地面困难地形、建立时的专注检定，以及建立和施法者回合末的敏捷豁免与倒地。裂隙、建筑、掩埋与伤害请 GM 裁定。'},
    {initial:true,surface:true,quake:true,terrain:'earth'},{visiblePoint:true,statuses:['prone']}),
  'wall-of-light':zone({level:5,range:120,school:'evo',book:'XGE',kind:'wall',size:60,width:5,height:10,
    minutes:10,missingUnits:true,save:'con',dice:[4,8,'radiant',1],
    decision:'仅光墙直墙分支。建立时体质豁免，失败目盲，每回合末重试。墙内结束回合直接受光耀伤害。后续主动作发射光束，末端缩短 10 尺。独立光照由 GM 核对。'},
    {barrier:'light',initial:true,end:true,repeat:true},{visiblePoint:true,statuses:['blinded'],effectRounds:10,shot:true}),
  'ravenous-void':zone({level:9,book:'EGW',school:'evo',range:1000,kind:'sphere',size:20,save:'str',none:true,
    dice:[5,10,'force'],
    decision:'仅地面中心。半径 20 尺内伤害与束缚，外延 100 尺困难地形和每回合开始的力量豁免牵引。空中、物件、解离和地形破坏请 GM 判定。'},
    {start:true,enter:true,surface:true,pull:true,occupancy:true,terrain:'sphere'},
    {visiblePoint:true,statuses:['restrained'],escape:true})
};

export function pyroCard(i,clean) {
  const flare=i.system.activities.get('dnd5eactivity000'),smoke=i.system.activities.get('aSExmM6HYxn2VZ96');
  const effect=i.effects.get('82UCvTkEU9yAztRq'),link=flare?.effects?.[0];
  return i.system.activities.size===2 && i.effects.size===1 && matchEffect(effect,'3dbf4841') &&
    effect.flags.dae?.specialDuration?.join()==='turnEndSource' && flare?.type==='save' && [...flare.save.ability].join()==='con' &&
    flare.save.dc.calculation==='spellcasting' && !flare.save.dc.formula && flare.damage.onSave==='half' &&
    flare.effects.length===1 && link?._id==='82UCvTkEU9yAztRq' && !link.onSave && !link.level?.min && !link.level?.max &&
    smoke?.type==='utility' && !smoke.effects.length && [flare,smoke].every(b=>clean(b,i) && b.range.units==='ft' &&
      Number(b.range.value)===60 && b.duration.units==='inst' && !b.requiresConcentration && b.activation.type==='action' &&
      (b.activation.value??1)===1 && !b.damage?.parts?.length && b.target.template.type==='cube' &&
      Number(b.target.template.size)===5 && b.target.template.units==='ft' && !b.target.affects?.type);
}
