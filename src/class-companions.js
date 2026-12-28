import { reviewed, cleanActivity } from './abilities/authored-activity.js';

// The local 2014 Find Familiar card lists 15 entries with two duplicates.
// Only use its actual document identifiers. Do not accept a UUID from chat.
const pack='dnd5e_classpack.monsterspack', origin='Compendium.'+pack+'.Actor.';
const familiar=['hIf83RD3ZVW4Egfi','hIf83RD3ZVW4Egfi','d0prpsGSAorDadec','I2x01hzOjVN4NUjf','fnkPNfIpS62LqOu4',
  'EZgiprHXA2D7Uyb3','3UUNbGiG2Yf1ZPxM','D5rwVIxmfFrdyyxT','nkyCGJ9wXeAZkyyz','nkyCGJ9wXeAZkyyz',
  'pozQUPTnLZW8epox','LPdX5YLlwci0NDZx','WOdeacKCYVhgLDuN','28gU50HtG8Kp7uIz','FWSDiq9SZsdiBAa8'];
const variants={fey:'精类',celestial:'天界',fiend:'邪魔'};
const beasts={kind:'utility',level:3,school:'con',range:60,target:'space',time:['hour',1],focus:true};
const flock={...beasts,level:2,range:'',target:'',customSource:'LLK',action:'minute'};
const single={kind:'summon',level:1,school:'con',range:10,target:'space',action:'hour'};

export function companionProfile(game,a) {
  const id=a.item.system.identifier;
  if (id==='conjure-animals' && reviewed({game},a,beasts)) {
    const options=[2,1,.5,.25].map((cr,j)=>({
      id:'animalProfile00'+j,name:'野兽',type:['beast'],limit:()=>cr,count:n=>2**j*Math.floor((n-1)/2)
    }));
    return {id,title:'召唤动物',range:60,rounds:1,focus:true,summon:true,options,duration:600,visible:true,
      prompt:'请选可见空地。所选野兽同时视为精类，额外身份、集体先攻和指令由 GM 处理。'};
  }
  if (id==='find-familiar' && reviewed({game},a,single) && a.profiles?.length===familiar.length &&
    !a.summon?.mode && [...a.creatureTypes??[]].join()===Object.keys(variants).join() &&
    !Object.values(a.bonuses??{}).some(Boolean) && a.profiles.every((p,i)=>p.uuid===origin+familiar[i] &&
      !p.cr && !p.count && !p.level?.min && !p.level?.max && ![...p.types??[]].length)) {
    return {id,title:'获得魔宠',range:10,rounds:600,summon:true,variants,familiar:true,
      prompt:'仅支持消耗法术位获得第一只魔宠。请核对没有已有魔宠、材料和空地。魔宠不得攻击，感官、传递法术与遣返由 GM 处理。'};
  }
  if (id!=='flock-of-familiars' || !reviewed({game},a,flock)) return;
  const options=[],index=game.packs?.get(pack)?.index;
  for (const uuid of new Set(familiar)) {
    const name=index?.get(uuid)?.name??'魔宠形态 '+(options.length/2+1);
    for (const owned of [false,true]) options.push({id:'familiarProfile'+options.length.toString(36),uuid:origin+uuid,
      name:name+(owned?' · 已有魔宠':' · 没有魔宠'),owned,count:n=>n+1-Number(owned)});
  }
  return {id,title:'魔宠群',range:10,rounds:10,focus:true,summon:true,options,duration:600,variants,
    prompt:'选一种外形与种类。已有魔宠须少召一只。旧卡未填射程，按获得魔宠限 10 尺内。核对材料、空地、不得攻击及每回合只传递一次触及法术。'};
}

// The old utility items have no summon activity. Only a transient copy
// gets a native SummonActivity. The original owns consumption and focus.
export function companionActivity(a,card,level) {
  if (a.type==='summon') return a;
  const animals=card.id==='conjure-animals';
  const profiles=card.options.map(o=>({_id:o.id,count:String(o.count(level)),level:{min:level,max:level},
    ...(animals?{cr:String(o.limit(level)),types:['beast']}:{uuid:o.uuid,types:[]})}));
  const copy=cleanActivity(a,{type:'summon',summon:{mode:animals?'cr':'',prompt:true},profiles,
    creatureTypes:animals?[]:Object.keys(variants),match:{disposition:true}});
  if (copy.item.uuid!==a.item.uuid || copy.id!==a.id || copy.profiles.length!==profiles.length ||
    copy.profiles.some((p,i)=>p._id!==profiles[i]._id || p.count!==profiles[i].count ||
      (animals?p.cr!==profiles[i].cr || [...p.types].join()!=='beast':p.uuid!==profiles[i].uuid)))
    throw Error('原生召唤活动未确认');
  return copy;
}
