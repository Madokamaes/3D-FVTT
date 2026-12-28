// Durations are in six-second rounds. Only an authenticated item is used to
// construct a save and an independently owned effect. No imported macros run.
const minute={time:['minute',1],focus:true};
const hour={time:['hour',1]};
const humanoid={only:'humanoid',reason:'只对类人生物生效'};
const mark='d08749ad',charm='53558a2d';
const single=(level,range,effects,settings={})=>({level,school:'enc',range,count:1,
  ...minute,save:'wis',effects,...settings});
const charmRule=(level,tag,settings)=>({
  source:single(level,30,[tag],{...hour,focus:false,...settings}),statuses:['charmed'],control:true,
  target:level===1?humanoid:undefined,split:{level,save:'wis'},spacing:30,fighting:true,
  harmEnds:'魅惑',help:'交战目标有豁免优势 · 魅惑期间不可伤害施法者 · 施法者或同伴加害后解除'
});
const dominate=(level,tag,settings,durations,target)=>({
  source:single(level,60,tag?[tag]:[],settings),statuses:['charmed'],control:true,
  fighting:true,damageOnly:true,durations,target,
  onDamage:{status:'charmed',save:'wis',label:'支配',success:'支配解除'},
  help:'战斗中首次豁免有优势 · 每次受伤重新豁免 · 由 GM 执行心灵命令，不更改角色权限'
});
const fear={statuses:['frightened'],repeat:true,recurring:{dice:4,die:10,type:'psychic',status:'frightened'},
  help:'初次失手陷入恐慌 · 每次回合结束豁免失败才受心灵伤害，成功即解除'};
const suggest={statuses:['charmed'],control:true,requiresHearing:true,harmEnds:'暗示',
  target:{hearing:true},decision:'请核对每名受术者能听懂且建议合理、安全。受术者完成建议后由 GM 提前解除，未完成时持续至期限或受害。'};
export const controlProfiles={
  confusion:{source:{level:4,school:'enc',range:90,target:'',area:['sphere','5*(@item.level-2)'],...minute,save:'wis',effects:[mark],endSave:true},
    changes:{target:{override:true,affects:{type:''},template:{type:'sphere',units:'ft',size:'10',count:'1'}}},
    statuses:['confused'],repeat:true,help:'不能反应，回合开始按 d10 判定行动，结束重复感知豁免 · 随机路线和近战目标由 GM 落实'},
  'ray-of-enfeeblement':{source:single(2,60,[],{kind:'attack',school:'nec',attack:'rsak',
    more:[{id:'dnd5eactivity100',kind:'save',save:'con'}]}),
    attackOnly:true,statuses:['enfeebled'],recovery:'con',
    help:'远程法术攻击命中后，依赖力量的武器攻击伤害减半 · 回合末体质豁免成功即解除'},
  'calm-emotions':{source:{level:2,school:'enc',range:60,target:'',area:['sphere',20],...minute,save:'cha',effects:[mark]},
    target:humanoid,statuses:['calmed'],help:'GM 分别核对每名类人生物是否自愿失败、暂缓魅惑或恐慌，或对指定生物暂时冷漠'},
  contagion:{source:{level:5,school:'nec',kind:'attack',attack:'msak',range:'touch',count:1,time:['day',7],
    effects:['02aba08a'],options:{iqaYmvimtZ7n6tKf:'4e3085e4',u5Xuyc0YUnOJTtEB:'d7d054a0',bi206BnER9Dy68EV:'9d5e6051',
      xkpLAUMNrTAktlCW:'7e4797d2',tDfQRjrexgYpTWWw:'fd831ff9','9zIE4Xf0rIDHjWKS':'6faf35a0'}},
    attackOnly:true,statuses:['poisoned'],trial:'illness',recovery:'con',
    decision:'疫病术按修订后的 2014 版处理。近战法术攻击命中先中毒，回合末体质豁免累计三次成功即痊愈，三次失败才选择疾病。不会执行旧卡宏。'},
  'flesh-to-stone':{source:single(6,60,['ff63dea9'],{school:'trs',save:'',macro:['','75d32d22']}),
    changes:{'save.ability':['con']},visible:true,statuses:['restrained'],trial:'stone',repeat:true,
    decision:'原卡漏填豁免属性。请确认目标为血肉之躯。初次体质豁免失败后束缚，再累计三次成功即解除，三次失败则石化。维持满一分钟才永久生效。'},
  banishment:{source:single(4,60,[mark],{school:'abj',save:'cha'}),statuses:['banished'],visible:true,
    split:{level:4,save:'cha'},decision:'仅处理返回原位的暂时放逐。请确认受术者属于当前位面，标记期间不能参与战斗。异界永久返回和落点被占时由 GM 裁定。'},
  'charm-person':charmRule(1,charm),
  'charm-monster':charmRule(4,'5207a969',{book:'XGE'}),
  'dominate-beast':dominate(4,null,{},[10,100,600,4800],{only:'beast',reason:'只能支配野兽'}),
  'dominate-person':dominate(5,mark,{condition:'["human", "humanoid"].includes(raceOrType)'},[10,100,600,4800],humanoid),
  'dominate-monster':dominate(8,charm,hour,[600,4800]),
  suggestion:{source:single(2,30,[mark],{time:['hour',8]}),...suggest},
  'mass-suggestion':{source:single(6,60,[mark],{count:12,time:['hour',24],focus:false}),...suggest,
    split:{level:6,save:'wis',count:12,fixed:true},durations:[14400,144000,432000,5270400]},
  'compelled-duel':{source:single(1,30,[mark],{ability:'wis',action:'bonus'}),statuses:['duel'],visible:true,
    itemChanges:{'system.ability':''},harmEnds:'强令对决',
    decision:'旧卡误将施法属性指定为感知，改用角色施法属性。攻击其他生物时劣势，回合末检查距离。对决者移动越界、同伴施法干预请核对。'},
  slow:{source:{level:3,school:'trs',range:120,target:'',area:['cube',40],...minute,save:'wis',effects:['2a3e7ec7']},
    statuses:['slowed'],repeat:true,limitTargets:6,
    help:'选择至多六名敌人 · 速度减半、AC 与敏捷豁免减 2、禁止反应，每回合动作和附赠动作二选一'},
  'phantasmal-killer':{source:single(4,120,[null,'fac96aa1'],{school:'ill',orphan:'v8cuEK0bosji0UZf'}),
    ...fear,visible:true,recurring:{...fear.recurring,upcast:4},
    decision:'已确认旧卡恐慌效果及其失效引用。仅在每次回合末感知豁免失败时造成 4d10 心灵伤害，每升一环多 1d10。'},
  weird:{source:{level:9,school:'ill',range:120,target:'',area:['sphere',30],...minute,save:'wis',effects:['3843e11f']},...fear},
  immolation:{source:single(5,90,['6adcc7ce'],{book:'XGE',school:'evo',save:'dex',dice:[[8,6,'fire']]}),
    visible:true,statuses:['burning'],repeat:true,recurring:{dice:4,die:6,type:'fire',status:'burning'},
    help:'立即 8d6 火焰，成功减半 · 失败持续燃烧，回合末敏捷豁免失败再受 4d6 · 灰化由 GM 确认'},
  'mental-prison':{source:single(6,60,['4bfdae5c'],{book:'XGE',school:'ill',save:'int',onSave:'full',dice:[[5,10,'psychic']]}),
    visible:true,statuses:['mindCell'],decision:'判定魅惑免疫与智力豁免，立即受 5d10 心灵伤害。监牢中看不见也听不到外界，越界、伸手或近战攻击穿过幻象另受 10d10 并结束。'},
  mislead:{source:{level:5,school:'ill',kind:'utility',range:'self',target:'self',...hour,focus:true},
    statuses:['invisible'],selfEffect:true,decision:'施法者隐形至攻击或施法。幻象的创建、移动及感官切换由 GM 操作，隐形提前解除后仍可维持幻象。'},
  'dispel-evil-and-good':{source:{level:5,school:'abj',kind:'utility',range:'self',target:'self',...minute,effects:['72cd7a22']},
    statuses:['holyWard'],selfEffect:true,help:'天界、元素、精类、邪魔与亡灵攻击你时劣势 · 解除附身、解除魅惑与遣返可结束专注'}
};
