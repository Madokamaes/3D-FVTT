import { cleanActivity, matchEffect, range, target } from './authored-activity.js';
import { cleanWeaponSource } from '../class-weapon-enchant-card.js';
import { supported } from '../class-smite-cards.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { elementalActivity,elementalForms } from './elemental-forms.js';

const key='dnd5eactivity000';
const action='action',bonus='bonus', self='self', touch='touch';
// Only the listed activities are cast buttons. Other rows describe inert
// follow-ups that must match but are never invoked, cloned onto an Actor or
// exposed as independent sources of attacks, healing or enchanted items.
const profile=(book,level,school,price,at,time,count,components,steps,effects={},decision)=>({
  book,level,school,price,at,time,count,components,steps,effects,decision});
export const armaments=new Map([
  ...elementalForms,
  ['magic-stone',profile('XGE',0,'trs',bonus,'ft','minute',1,'vs',[[key]],{},
    '仅自动结算本人徒手投掷。请确认三枚小石均在施法者手中，转交、投石索或数量不足时请用角色卡。')],
  ['zephyr-strike',profile('XGE',1,'trs',bonus,self,'minute',1,'vc',[[key,'utility','3CImylG5M6yeNgEU']],{'3CImylG5M6yeNgEU':'3667bc81'})],
  ['guardian-of-nature',profile('XGE',4,'trs',bonus,self,'minute',1,'vc',
    [['p2iGjxVtqWZp0EJO','utility','La4rAhlWp58Je0Vo'],['fOOrgD70EwYLtca4','utility','zz66pwJl8Qgsmja5'],['xYZVJEifUYGngGYj','heal',null,true]],
    {La4rAhlWp58Je0Vo:'073f6f3a',zz66pwJl8Qgsmja5:'0013a82c'})],
  ['swift-quiver',profile('PHB',5,'trs',bonus,touch,'minute',1,'vsmc',[[key]],{},
    '请确认持有含普通箭矢的箭袋。自动结算本人弓箭的附赠双射，失去箭袋请立即结束专注。')],
  ['tashas-otherworldly-guise-tce',profile('TCE',6,'trs',bonus,'','minute',1,'vsmc',
    [['aq5Q65qylL4xMZjL','utility','MGUvQ0X8dnq3M32N'],['J0kUVGrKK0tdx7Sl','utility','VGbnVcgTkcxe8yFB'],['fCDKhn7J6puAye6L','enchant',null,true]],
    {VGbnVcgTkcxe8yFB:'55f90bce',MGUvQ0X8dnq3M32N:'1743b2ca'},
    '按正文处理伤害与状态免疫，武器自动取较高的施法属性或原属性。')],
  ['blade-ward',profile('PHB',0,'abj',action,self,'round',1,'vs',[[key,'utility','Ml8YuWTeg8LjB5s6']],
    {Ml8YuWTeg8LjB5s6:'61bb907a'})],
  ['shillelagh',profile('PHB',0,'trs',bonus,touch,'minute',1,'vsm',
    [['H1lvWaKDfS2fXjK5','enchant','gyN5vgud7arwNC2y'],['CtsTCD9IpuG2PcTV','attack',null,true]],{gyN5vgud7arwNC2y:'dcb72071'})],
  ['lightning-arrows',profile('PHB',3,'trs',bonus,self,'minute',1,'vsc',
    [[key,'attack'],['dnd5eactivity100','save',null,true],['dnd5eactivity300','utility',null,true]],{},
    '原卡将范围伤害写作 4d8。按正文主目标 4d8，未命中减半，周围 10 尺内其余生物敏捷豁免，2d8 成功减半。每升一环各增加 1d8。')],
  ['flame-blade',profile('PHB',2,'evo',bonus,self,'minute',10,'vsmc',[['btGYkOHxQn9dXFVv','attack']],
    {CXNhbyAaJAHVurQj:'06b28db7',FFOfIam1FkGc3TEZ:'d08749ad'},
    '确认有空手后召出火焰刀。用动作攻击，基础 3d6，每升两环加 1d6。可放手并用附赠动作重唤，照明由 GM 处理。')],
  ['true-strike',profile('PHB',0,'div',action,self,'round',1,'sc',[[key,'utility','noJRFjAW1NYvgyw5']],
    {noJRFjAW1NYvgyw5:'102016b4'},
    '旧卡误标自身且附加 +1。按 2014 版 30 尺内指定敌人，下一回合首次攻击该目标有优势，不另加 +1。')],
  ['tensers-transformation',profile('XGE',6,'trs',action,self,'minute',10,'vsmc',
    [['TjgQuD5K9cETlGZ9','utility','46srB3qK6Vml4y4Z']],{'46srB3qK6Vml4y4Z':'ec383572'},
    '变身期间不能施法。请核对装备、熟练、临时生命与结束后的力竭，原卡宏不执行。')],
  ['flame-arrows',profile('XGE',3,'trs',action,touch,'hour',1,'vsc',[[key,'utility','2G5ThzX9FRVJ8wD9']],
    {'2G5ThzX9FRVJ8wD9':'03f9db40'},'旧卡固定为 2d6。按正文每次命中增加 1d6 火焰。请确认本人持有装满的箭袋，将统计本人弓弩的普通射击次数。')]
]);

export function armamentButton(id,a) {
  return armaments.get(id)?.steps.some(([k,,,extra])=>a.id===k && !extra);
}
function line(a,id,type) {
  if (type==='heal') return a.healing?.custom?.enabled && a.healing.custom.formula==='10' &&
    !a.healing.bonus && !a.healing.number && !a.healing.scaling?.mode && a.healing.types.has('temphp');
  const parts=a.damage?.parts??[];
  if (!['attack','save'].includes(type)) return !parts.length;
  if (type==='attack' && (a.attack?.bonus || a.attack?.flat || a.attack?.critical?.threshold ||
      a.actionType!==({'shillelagh':'mwak','flame-blade':'msak','lightning-arrows':'rwak'})[id])) return false;
  if (id==='shillelagh') return !parts.length && a.attack.ability==='spellcasting';
  if (type==='save' && ([...a.save.ability].join()!=='dex' || a.save.dc.calculation!=='spellcasting' ||
      a.save.dc.formula || a.damage.onSave!=='half')) return false;
  const p=parts[0], flame=id==='flame-blade';
  return parts.length===1 && p.number===(flame?3:4) && Number(p.denomination)===(flame?6:8) &&
    [...p.types].join()===(flame?'fire':'lightning') && !p.bonus && !p.custom?.enabled &&
    !a.damage.critical?.bonus && p.scaling?.mode==='whole' && p.scaling.number===1 && !p.scaling.formula;
}

export function armamentActivity(ctx,a) {
  const i=a.item,s=i.system,id=s.identifier,p=armaments.get(id);
  if (p?.elemental && armamentButton(id,a)) return elementalActivity(ctx,a,p);
  const props=['vocal','somatic','material','concentration'].filter(k=>s.properties?.has(k)).map(k=>k[0]).join('');
  if (!p || !armamentButton(id,a) || !supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      i.type!=='spell' || !cleanWeaponSource(i,id==='shillelagh'?'CtsTCD9IpuG2PcTV':null) ||
      s.source?.rules!=='2014' || s.source.book!==p.book || s.school!==p.school || s.level!==p.level ||
      s.method!=='spell' || s.ability || s.uses?.max || s.uses?.autoDestroy || i.flags?.dnd5e?.cachedFor ||
      props!==p.components || [...s.properties].some(k=>!['vocal','somatic','material','concentration','mgc'].includes(k)) ||
      s.materials?.consumed || Number(s.materials?.cost||0)!==(id==='tashas-otherworldly-guise-tce'?500:0) ||
      s.activities.size!==p.steps.length || s.activities.get(a.id)!==a || i.effects?.size!==Object.keys(p.effects).length ||
      s.activation?.type!==p.price || s.activation.condition || (s.activation.value??1)!==1 ||
      (s.range.units||'')!==p.at || s.range.special || Number(s.range.value||0)!==(id==='magic-stone'?60:0) ||
      s.duration.units!==p.time || Number(s.duration.value)!==p.count ||
      (s.target.template?.type||'')!==(id==='lightning-arrows'?'radius':'') ||
      Number(s.target.template?.size||0)!==(id==='lightning-arrows'?10:0) ||
      s.target.affects?.choice || s.target.affects?.special || Number(s.target.affects?.count)>1) return;
  for (const [k,tag] of Object.entries(p.effects)) {
    const e=i.effects.get(k), disabled=['gyN5vgud7arwNC2y','CXNhbyAaJAHVurQj'].includes(k);
    if (!e || !!e.disabled!==disabled || !matchEffect(disabled?{disabled:false,flags:e.flags,transfer:e.transfer,
        statuses:e.statuses,changes:e.changes}:e,tag)) return;
  }
  for (const [k,type='utility',link,extra] of p.steps) {
    const v=s.activities.get(k), m=v?.midiProperties, tree=k==='fOOrgD70EwYLtca4';
    const optional=k==='fCDKhn7J6puAye6L';
    if (v?.type!==type || v.item!==i || v.actor!==i.actor || v.effects?.length!==Number(!!link) ||
        link && v.effects[0]._id!==link || !line(v,id,type) || v.isRider || v.dependentOrigin ||
        !optional && (v.activation?.type!==p.price || v.activation.condition || (v.activation.value??1)!==1 ||
          !v.consumption?.spellSlot || !!v.requiresSpellSlot!==!!p.level || !!v.requiresConcentration!==props.includes('c') ||
          v.duration?.units!==p.time || Number(v.duration.value)!==p.count || (v.range?.units||'')!==p.at ||
          v.range.special || v.target?.affects?.special || v.target?.affects?.choice) ||
        v.uses?.max || v.uses?.autoDestroy || v.consumption?.targets?.length || v.consumption?.scaling?.allowed ||
        v.isOverTimeFlag || v.macroData?.command || v.useConditionText || v.effectConditionText ||
        (v.roll?.formula||'')!==(k==='dnd5eactivity300'?'2d8':'') || v.formula || v.flags?.dae?.macro?.command || m?.triggeredActivityConditionText ||
        m?.useCondition || m?.effectCondition || m?.otherActivityId && m.otherActivityId!=='none' ||
        m?.triggeredActivityId && m.triggeredActivityId!==(tree?'治疗':'none') || m?.automationOnly && !extra) return;
  }
  const aimed=id==='true-strike', t=aimed?target('enemy'):target('self',0), r=range(aimed?30:'self');
  return cleanActivity(a,{type:'utility',target:t,range:r,'-=attack':null,'-=damage':null,
    '-=enchant':null,'-=restrictions':null},{'system.target':t,'system.range':r,'flags.dnd5e.-=riders':null});
}
