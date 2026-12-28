// A range of challenge ratings is not a set of trusted actor UUIDs.
// The native compendium picker chooses the actual creature. Check its
// prepared attributes again before accepting each placement.
const group={
  'conjure-minor-elementals':[4,90,10,'elemental','最低环阶召唤 1、2、4 或 8 个元素。'],
  'conjure-woodland-beings':[4,60,1,'fey','最低环阶召唤 1、2、4 或 8 个精类。'],
  'conjure-elemental':[5,90,10,'elemental','核对范围内充满风、土、火或水的十尺立方区域与元素对应。失去专注可能失控，切勿自动删除。'],
  'conjure-celestial':[7,90,10,'celestial','选择一名符合挑战等级的天界生物。'],
  'conjure-fey':[6,90,10,'fey,beast','选择精类或野兽外形。精类身份和失去专注后的失控由 GM 处理。'],
  'summon-greater-demon':[4,60,1,'fiend','只选恶魔。每回合的控制豁免、失控与退场延迟由 GM 处理。'],
  'summon-lesser-demon':[3,60,1,'fiend','掷 1d6 决定数量与挑战等级。只选恶魔，敌对、血圈与行动交给 GM。'],
  'infernal-calling':[5,90,10,'fiend','只选魔鬼。核对敌对态度、交涉控制和专注结束后的滞留。'],
  'giant-insect':[4,30,1,'','核对原有昆虫数量与对应种类，替换、复原及指令由 GM 管理。'],
  'danse-macabre':[5,60,1,'','此旧卡只有僵尸资料。核对可见尸体、攻击与伤害加值、命令和原遗体。'],
  'create-undead':[6,10,10,'','此旧卡只放置一只食尸鬼。请核对夜间与小型、中型类人生物的遗体。']
};
const types={elemental:'元素',fey:'精类',beast:'野兽',celestial:'天界',fiend:'邪魔'};
const same=(v,n)=>n==null?v==null || v==='':Number(v)===n;
const actors='Compendium.dnd5e_classpack.monsterspack.Actor.';
function shapes(id,level) {
  const rows=[], add=(cr,count='',min,max)=>rows.push({cr,count,min,max});
  if (id==='conjure-celestial') {add('4','',7,8);add('5','',9,9);}
  if (id==='conjure-elemental') add('@item.level');
  if (id==='conjure-fey') add('9','1',6,9);
  if (id==='summon-greater-demon' || id==='infernal-calling') add('@item.level+1');
  const lesser=id==='summon-lesser-demon';
  if (lesser || level===4 && id.startsWith('conjure-')) {
    for (let i=0;i<3;i++) for (let j=lesser?1:0;j<4;j++) {
      const broken=id==='conjure-woodland-beings' && i===0 && j===2;
      add(['2','1','1/2','1/4'][j],String((i+1)*2**j),i===0?level:4+2*i,broken?3:5+2*i);
    }
  }
  return rows;
}
function fixed(id,list) {
  const known=id==='giant-insect'?[
    ['Hn8FFLEzscgT7azz','10','巨型蜈蚣'],['GxgIVRX5GbVTifiF','1','巨蝎'],
    ['4tl0s2SnaLjkoDiI','5','巨黄蜂'],['v99wOosUJjUgcUNF','3','巨蜘蛛']
  ]:id==='danse-macabre'?Array(2).fill(['nU8GN8La8DCt8SDb','2*@item.level-5','僵尸']):
    Array(3).fill(['OBujQLLPSmlJiZnL','','食尸鬼']);
  if (known.length!==list.length || known.some(([uuid,count],i)=>list[i].uuid!==actors+uuid ||
    (list[i].count||'')!==count || list[i].level?.min || list[i].level?.max || list[i].cr)) return;
  const allowed=id==='giant-insect'?list:list.slice(0,1);
  return allowed.map((p,i)=>({id:p._id,name:known[i][2],count:level=>id==='danse-macabre'?2*level-5:Number(p.count||1)}));
}
export function conjureCard(a) {
  const s=a.item.system,id=s.identifier, list=a.profiles;
  if (!Object.hasOwn(group,id) || !list?.length) return;
  const [level,range,rounds,type,prompt]=group[id];
  const focus=id!=='create-undead', lesser=id==='summon-lesser-demon', wrong=id==='infernal-calling';
  const book=id.startsWith('summon-') || wrong || id==='danse-macabre'?'XGE':'PHB';
  const school=id==='giant-insect'?'trs':['danse-macabre','create-undead'].includes(id)?'nec':'con';
  const condition=id==='conjure-elemental'?'an area of air, earth, fire, or water that fills a 10-foot cube within range':
    id==='create-undead'?'You can cast this spell only at night.':'';
  if ((a.activation.condition||'')!==condition || [...a.creatureTypes??[]].join()!==(id==='conjure-fey'?'fey':'') ||
    s.source?.rules!=='2014' || s.source.book!==book || s.level!==level || s.school!==school ||
    a.activation.type!==(rounds===10 && !wrong?'minute':'action') || (a.activation.value??1)!==1 ||
    a.range.units!=='ft' || Number(a.range.value)!==range || a.range.special || !!a.requiresConcentration!==focus ||
    a.duration.units!==(!focus?'inst':id==='giant-insect'?'minute':'hour') ||
    focus && Number(a.duration.value)!==(id==='giant-insect'?10:1) ||
    (a.summon.mode||'')!==(type?'cr':'') || a.target?.template?.type || a.uses?.max || a.formula ||
    new Set(list.map(p=>p._id)).size!==list.length || list.some(p=>!p._id) ||
    Object.values(a.bonuses??{}).some(v=>typeof v==='string' && v)) return;
  let options;
  if (type) {
    const expected=shapes(id,level);
    if (expected.length!==list.length || list.some((p,i)=>{
      const row=expected[i], raw=lesser && [1,2].includes(i)?'':type;
      return p.uuid || p.cr!==row.cr || (p.count||'')!==row.count || [...p.types??[]].join(',')!==raw ||
        !same(p.level?.min,row.min) || !same(p.level?.max,row.max);
    })) return;
    options=list.map((p,i)=>{
      const {min,max,count,cr}=expected[i];
      const limit=n=>cr==='@item.level' || id==='conjure-fey'?n:cr==='@item.level+1'?n+1:
        cr==='1/2'?.5:cr==='1/4'?.25:Number(cr);
      const name=type.split(',').map(k=>types[k]).join('或');
      return {id:p._id,name,type:type.split(','),limit,count:()=>Number(count||1),min,max};
    }).filter(o=>!(o.max<o.min));
  } else options=fixed(id,list);
  if (!options?.length) return;
  return {id,title:a.item.name,range,rounds,focus,summon:true,options,random:lesser,prompt,visible:focus,condition,
    duration:focus?id==='giant-insect'?100:600:0,
    corrected:wrong?'旧卡误写为动作，按一分钟施法。主 GM 核对魔鬼与控制条件。':undefined};
}

export function optionLabel(o,level) {
  return o.name+' × '+o.count(level)+(o.limit?' · 挑战等级 ≤ '+o.limit(level):'');
}
export function matchesCreature(actor,opt) {
  if (!opt?.type) return true;
  const d=actor?.system?.details;
  return opt.type.includes(d?.type?.value) && Number.isFinite(d.cr) && d.cr>=0 && d.cr<=opt.maxCR;
}
