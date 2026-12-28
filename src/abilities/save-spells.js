// Each profile pairs the original 2014 Activity signature with the rule
// that replaces its inactive Item effects. Dice here are before scaling.
const nextTarget={initial:true,rounds:1,targetEnd:true};
const cantrip={level:0,range:60,scale:1,onSave:'none'};
const profiles={
  'crown-of-madness':{
    card:{level:2,range:120,save:'wis',minute:true,effect:'d08749ad',
      decision:'只对类人生效。受术者每回合末复判。施法者次轮起必须用主动作维持。请 GM 在受术者移动前指定可触及的近战目标并执行攻击，无目标时可自由行动。'},
    statuses:['charmed'],repeat:true,maintain:'维持疯狂冠冕',target:{only:'humanoid',reason:'只对类人生物生效'}
  },
  'incite-greed':{
    card:{book:'AI',level:3,range:30,save:'wis',minute:true,effect:'117553eb',
      decision:'Shift 加选能看见宝石的生物，单次至多 10 人。仅可安全接近，进入 5 尺后停步。请 GM 核对安全路径、其他有害行为及超出人数的情况。'},
    statuses:['charmed'],repeat:true,approach:5,split:{level:3,count:10,fixed:true,save:'wis',concentration:true}
  },
  dawn:{
    card:{book:'XGE',level:5,range:60,area:'radius',size:30,save:'con',damage:'4d10 radiant',
      minute:true,effect:'5f3262cd',macro:'134120c5',cylinder:40,
      decision:'按正文使用半径 30 尺、高 40 尺的光柱。出现和回合结束分别豁免。日光敏感、照明与遮挡请 GM 核对。'},
    movable:true,area:'cylinder',timing:{zone:true,initial:true,end:true,entryAndEnd:true},
    move:{title:'移动拂晓光柱',limit:60,bonus:true,near:60}
  },
  'cordon-of-arrows':{
    card:{level:2,range:5,area:'radius',size:30,utility:true,hours:8,pairedSave:'2OCtWIA0XrxltYgV',
      decision:'原卡副活动缺少伤害类型且含升环骰。按正文每发 1d6 穿刺，敏捷成功无伤但仍消耗。首次进入与回合末分别触发，离开战斗后的时长由 GM 处理。'},
    noFocus:true,visiblePoint:true,construct:{title:'警戒箭阵',limit:4,perLevel:2,perAttempt:true,
      damage:'1d6',type:'piercing',save:'dex',onSave:'none',exemptions:true},
    timing:{zone:true,enter:true,end:true,entryAndEnd:true}
  },
  'guardian-of-faith':{
    card:{level:4,range:30,area:'radius',size:10,utility:true,hours:8,space:true,
      effect:'c817928e',macro:'134120c5',passiveMacro:true,
      decision:'请确认指定处有未占用的大型空间。仅敌人每回合首次进入时受伤，累计造成 60 点后消失。守卫占位和离开战斗后的剩余时长由 GM 处理。'},
    noFocus:true,visiblePoint:true,construct:{title:'信仰守卫',enemies:true,limit:60,damage:20,type:'radiant',save:'dex'},
    timing:{zone:true,enter:true}
  },
  'vitriolic-sphere':{
    card:{book:'XGE',level:4,range:150,area:'sphere',size:20,save:'dex',damage:'10d4 acid',scale:2,
      effect:'ae6f2680',macro:'3bf5bc08',passiveMacro:true,dcFormula:'9',
      decision:'旧卡额外填写了 DC 公式。按施法者法术 DC 结算，失败目标下回合结束时再受 5d4 强酸伤害。'},
    statuses:['deferredDamage'],delayed:{dice:5,die:4,type:'acid'},timing:nextTarget
  },
  'bestow-curse':{
    card:{level:3,range:'touch',save:'wis',minute:true,
      effects:['a4234a90','7f50bf0a','d08749ad','ec1e8050','082ded50','df0779c8','d04e59c0','d7c36d8c','311f44dc']},
    statuses:['curse'],curse:true,help:'三或四环 · GM 指定一项属性的检定和豁免劣势，或对施法者攻击劣势'
  },
  fear:{
    card:{level:3,range:'self',area:'cone',size:30,save:'wis',minute:true,effect:'72e055cb',
      decision:'豁免失败后自动恐慌，限制战斗动作并在看不见施法者时回合末复判。请 GM 处理掉落物品、安全逃跑路线和无路可逃例外。'},
    statuses:['frightened'],repeat:true,flee:true
  },
  frostbite:{
    card:{...cantrip,book:'XGE',save:'con',damage:'1d6 cold',effect:'2bbe53b5'},
    help:'体质豁免失败后，下回合结束前下一次武器攻击劣势',
    statuses:['nextWeaponDisadvantage'],timing:nextTarget
  },
  'vicious-mockery':{
    card:{...cantrip,save:'wis',damage:'1d6 psychic',effect:'2bbe53b5',correctDice:[1,4,0],
      decision:'旧卡伤害填为 d6。按旧版正文使用 d4，请确认目标能听见施法者。'},
    statuses:['nextAttackDisadvantage'],timing:nextTarget,target:{hearing:true}
  },
  'mind-slivertce':{
    card:{...cantrip,book:'TCE',save:'str',correctSave:'int',damage:'1d6 psychic',effect:'dbbc6af0',
      decision:'旧卡填为力量豁免，按正文改为智力豁免。失败后下一次豁免减 1d4，最迟到施法者下回合结束。'},
    statuses:['nextSavePenalty'],timing:{initial:true,rounds:1,untilEnd:true}
  },
  'create-bonfire':{
    card:{...cantrip,book:'XGE',area:'cube',size:5,save:'dex',damage:'1d8 fire',minute:true},
    help:'选择可见地面，5 尺立方体 · 建立、每回合首次进入和回合末分别触发 · 点燃物品由 GM 处理',
    area:'cube',depth:'size',visiblePoint:true,timing:{zone:true,initial:true,enter:true,end:true,entryAndEnd:true,ground:true}
  },
  'rimes-binding-ice':{
    card:{book:'FTD',level:2,range:'self',area:'cone',size:30,width:20,save:'con',damage:'3d8 cold',scale:1,effect:'ad57ebb2'},
    help:'体质豁免失败后速度归零 · 用战术动作破冰，或为 5 尺内同伴破冰',
    statuses:['boundIce'],timing:{initial:true,rounds:10,instant:true}
  },
  'mind-spike':{
    card:{book:'XGE',level:2,range:60,hour:true,save:'wis',damage:'3d8 psychic',scale:1,effect:'dbbc6af0',
      decision:'失败时仅施法者忽略该目标的隐形修正。跨位面、躲藏与位置追踪由 GM 核对，不揭示隐藏棋子。'},
    statuses:['mindSpike']
  },
  'cause-fear':{
    card:{book:'XGE',level:1,range:60,minute:true,endSave:true,save:'wis',effect:'636da5e1'},
    help:'构装和亡灵无效 · 升环后 Shift 加选，彼此 30 尺以内 · 每回合末感知复判',
    statuses:['frightened'],repeat:true,spacing:30,split:{level:1,save:'wis',concentration:true},
    target:{exclude:['construct','undead'],reason:'构装和亡灵不受影响'}
  },
  'earth-tremor':{
    card:{book:'XGE',level:1,range:'self',area:'radius',size:10,special:'-self',
      save:'dex',damage:'1d6 bludgeoning',scale:1,effect:'1c0f0692',correctOnSave:'none',
      decision:'按正文豁免成功不受伤，失败倒地。请确认作用于同层地面，松土或石面产生的困难地形由 GM 划定。'},
    statuses:['prone'],timing:{initial:true,omitCaster:true}
  },
  'magnify-gravity':{
    card:{book:'EGW',level:1,range:60,area:'sphere',size:10,save:'con',damage:'2d8 force',scale:1,effect:'73b43aa7',
      decision:'豁免失败者速度减半至各自下回合结束。到施法者下回合开始前，搬动范围内未携带物品的力量检定由 GM 处理。'},
    visiblePoint:true,statuses:['halfSpeed'],timing:nextTarget
  },
  'spray-of-cards':{
    card:{book:'BMT',level:2,range:'self',area:'cone',size:15,save:'dex',damage:'2d10 force',effect:'3dbf4841',
      correctDice:[2,10,0],correctScale:1,decision:'旧卡缺少升环骰。按正文每升一环增加 1d10 力场伤害。'},
    statuses:['blinded'],timing:nextTarget
  },
  'raulothims-psychic-lance':{
    card:{book:'FTD',level:4,range:120,save:'int',damage:'7d6 psychic',scale:1,effect:'d08749ad'},
    help:'选择可见目标 · 失败失能至施法者下回合开始 · 点名不可见目标请用角色卡',
    statuses:['incapacitated'],timing:{initial:true,rounds:1}
  },
  'psychic-scream':{
    card:{book:'XGE',level:9,range:90,save:'int',count:10,damage:'14d6 psychic',effect:'2438b5eb'},
    help:'Shift 加选至多十人，智力至少 3 · 失败震慑，每回合末智力复判 · 死亡附效由 GM 核对',
    split:{level:9,count:10,fixed:true,save:'int',damage:true},statuses:['stunned'],
    timing:{initial:true,untilSave:true},target:{minInt:3,reason:'智力不超过 2 的生物不受影响'}
  }
};
export const saveProfiles=profiles;
export const saveProfile=id=>Object.hasOwn(profiles,id)?profiles[id]:undefined;
